import Anthropic from '@anthropic-ai/sdk'
import { ProviderError } from './error.js'

// fallback: whether the API can retry a declined request on another model.
const MODELS = [
  { id: 'claude-opus-5-6', label: 'Opus 5.6 (most capable)', fallback: true },
  { id: 'claude-sonnet-5-6', label: 'Sonnet 5.6 (half the price)', fallback: true },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5 (cheapest)', fallback: false }
]

function explain(error) {
  if (error instanceof Anthropic.APIUserAbortError) return error
  if (error instanceof Anthropic.AuthenticationError)
    return new ProviderError('The API key was rejected. Check that it is complete and still active.')
  if (error instanceof Anthropic.PermissionDeniedError || error instanceof Anthropic.NotFoundError)
    return new ProviderError('This API key cannot use that model. Pick another in settings.')
  if (error instanceof Anthropic.RateLimitError)
    return new ProviderError('Rate limit reached. Wait a minute and send again.')
  if (error instanceof Anthropic.APIConnectionError)
    return new ProviderError('Could not reach the Claude API. Check your connection.')
  if (error instanceof Anthropic.APIError)
    return new ProviderError(`The Claude API returned an error: ${error.message}`)
  return error
}

export function claude(baseURL = 'https://api.anthropic.com') {
  // authToken: null stops the SDK picking up other credentials from the environment.
  const client = (apiKey) => new Anthropic({ apiKey, authToken: null, baseURL })

  return {
    models: async () => MODELS.map(({ id, label }) => ({ id, label })),

    async check({ apiKey }) {
      try {
        await client(apiKey).models.list({ limit: 1 })
      } catch (error) {
        throw explain(error)
      }
    },

    userMessage: (context, text) => ({
      role: 'user',
      content: [
        { type: 'text', text: context },
        { type: 'text', text }
      ]
    }),

    async step({ apiKey, model, system, tools, messages, signal, onText }) {
      let reply
      try {
        const stream = client(apiKey).beta.messages.stream(
          {
            model,
            max_tokens: 64000,
            thinking: { type: 'adaptive' },
            output_config: { effort: 'medium' },
            cache_control: { type: 'ephemeral' },
            system,
            tools: tools.map(({ name, description, schema }) => ({
              name,
              description,
              input_schema: schema,
              eager_input_streaming: true
            })),
            messages,
            // If a safety check declines a request, let the API retry it on another model.
            ...(MODELS.find((m) => m.id === model)?.fallback && {
              betas: ['server-side-fallback-2026-07-01'],
              fallbacks: 'default'
            })
          },
          { signal }
        )
        for await (const event of stream)
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta')
            onText(event.delta.text)
        reply = await stream.finalMessage()
      } catch (error) {
        throw explain(error)
      }

      const reason = reply.stop_reason
      if (reason === 'refusal') return { problem: 'refusal' }
      if (reason === 'max_tokens') return { problem: 'The reply was too long and got cut off.' }
      if (reason !== 'tool_use' && reason !== 'end_turn')
        return { problem: `The reply ended early (${reason}).` }

      return {
        // Kept whole: Claude needs its own reasoning blocks back unchanged.
        message: reply.content.length ? { role: 'assistant', content: reply.content } : null,
        calls:
          reason === 'tool_use'
            ? reply.content
                .filter((b) => b.type === 'tool_use')
                .map(({ id, name, input }) => ({ id, name, input }))
            : []
      }
    },

    toolResults: (results) => [
      {
        role: 'user',
        content: results.map(({ call, content, isError }) => ({
          type: 'tool_result',
          tool_use_id: call.id,
          content,
          ...(isError && { is_error: true })
        }))
      }
    ]
  }
}
