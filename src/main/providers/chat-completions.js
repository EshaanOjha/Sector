import OpenAI from 'openai'
import { ProviderError } from './error.js'

// DeepSeek and OpenRouter both speak the OpenAI chat format, so they share this
// code. They differ in the field their reasoning arrives in, and in how keys are
// checked and models listed.

function explain(error, service) {
  if (error instanceof OpenAI.APIUserAbortError) return error
  if (error instanceof OpenAI.APIConnectionError)
    return new ProviderError(`Could not reach ${service}. Check your connection.`)
  if (error instanceof OpenAI.APIError) {
    // An error part-way through a reply carries its code in the body, not the status.
    const status = error.status ?? Number(error.code)
    if (status === 401)
      return new ProviderError('The API key was rejected. Check that it is complete and still active.')
    if (status === 402)
      return new ProviderError(`Your ${service} balance is empty. Top it up, or pick a free model in settings.`)
    if (status === 404)
      return new ProviderError(`${service} does not offer that model to you right now. Pick another in settings.`)
    if (status === 429)
      return new ProviderError(
        `${service} is limiting requests. Wait a minute and try again. Free models also have a daily limit.`
      )
    return new ProviderError(`${service} returned an error: ${error.message}`)
  }
  return error
}

function parseCall({ id, name, args }) {
  try {
    return { id, name, input: JSON.parse(args || '{}') }
  } catch {
    return { id, name, invalid: args }
  }
}

function chatCompletions({ service, baseURL, reasoningField, headers, checkPath, models }) {
  const client = (apiKey) =>
    new OpenAI({ apiKey, baseURL, organization: null, project: null, defaultHeaders: headers })

  return {
    models,

    async check({ apiKey }) {
      try {
        await client(apiKey).get(checkPath)
      } catch (error) {
        throw explain(error, service)
      }
    },

    userMessage: (context, text) => ({ role: 'user', content: `${context}\n\n${text}` }),

    async step({ apiKey, model, system, tools, messages, signal, onText }) {
      let content = ''
      let reasoning = ''
      let finish = null
      const parts = []
      try {
        const stream = await client(apiKey).chat.completions.create(
          {
            model,
            stream: true,
            messages: [{ role: 'system', content: system }, ...messages],
            tools: tools.map(({ name, description, schema }) => ({
              type: 'function',
              function: { name, description, parameters: schema }
            }))
          },
          { signal }
        )
        for await (const chunk of stream) {
          const choice = chunk.choices?.[0]
          if (!choice) continue
          finish = choice.finish_reason ?? finish
          const delta = choice.delta ?? {}
          if (delta[reasoningField]) reasoning += delta[reasoningField]
          if (delta.content) {
            content += delta.content
            onText(delta.content)
          }
          for (const t of delta.tool_calls ?? []) {
            const part = (parts[t.index ?? 0] ??= { id: '', name: '', args: '' })
            if (t.id) part.id = t.id
            if (t.function?.name) part.name = t.function.name
            part.args += t.function?.arguments ?? ''
          }
        }
      } catch (error) {
        throw explain(error, service)
      }
      // The SDK ends the stream quietly on abort. What arrived may be half a call.
      if (signal.aborted) return { message: null, calls: [] }

      if (finish === 'content_filter') return { problem: 'refusal' }
      if (finish === 'length') return { problem: 'The reply was too long and got cut off.' }
      if (finish !== 'stop' && finish !== 'tool_calls')
        return { problem: `The reply ended early (${finish ?? 'connection closed'}).` }

      const calls = parts.filter(Boolean).map(parseCall)
      if (!content && !calls.length)
        return { problem: 'The model sent an empty reply. Try again, or pick another model in settings.' }
      return {
        calls,
        message: {
          role: 'assistant',
          content,
          // DeepSeek rejects later requests unless its reasoning is sent back.
          ...(reasoning && { [reasoningField]: reasoning }),
          ...(calls.length && {
            tool_calls: calls.map((c) => ({
              id: c.id,
              type: 'function',
              // Broken arguments are replaced, as some hosts refuse history holding them.
              function: { name: c.name, arguments: JSON.stringify(c.input ?? {}) }
            }))
          })
        }
      }
    },

    toolResults: (results) =>
      results.map(({ call, content, isError }) => ({
        role: 'tool',
        tool_call_id: call.id,
        content: isError ? `Error: ${content}` : content
      }))
  }
}

export const deepseek = (baseURL = 'https://api.deepseek.com') =>
  chatCompletions({
    service: 'DeepSeek',
    baseURL,
    reasoningField: 'reasoning_content',
    checkPath: '/models',
    models: async () => [
      { id: 'deepseek-flash', label: 'DeepSeek Flash (cheapest)' },
      { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro (most capable)' }
    ]
  })

// Free models that can use tools, then DeepSeek's paid ones. Read live, because
// the free list changes often; a free DeepSeek model goes to the top if there is one.
export function pickOpenRouterModels(list, now = Date.now()) {
  const perMillion = (price) => `$${Number((Number(price) * 1e6).toFixed(3))}`
  const usable = list.filter(
    (m) =>
      m.supported_parameters?.includes('tools') &&
      !m.id.startsWith('~') &&
      !(m.expiration_date && Date.parse(m.expiration_date) < now)
  )
  const isFree = (m) => Number(m.pricing.prompt) === 0 && Number(m.pricing.completion) === 0
  const isDeepSeek = (m) => m.id.startsWith('deepseek/')
  const rank = (m) => (m.id === 'openrouter/free' ? 1 : isDeepSeek(m) ? 0 : 2)
  return [
    ...usable
      .filter(isFree)
      .sort((a, b) => rank(a) - rank(b))
      .map((m) => ({
        id: m.id,
        label:
          m.id === 'openrouter/free'
            ? 'Any free model (picked for you)'
            : `${m.name.replace(/\s*\(free\)$/i, '')} (free)`
      })),
    ...usable
      .filter((m) => isDeepSeek(m) && !isFree(m) && !m.id.includes(':'))
      .map((m) => ({
        id: m.id,
        label: `${m.name} (paid: ${perMillion(m.pricing.prompt)} in, ${perMillion(m.pricing.completion)} out per 1M tokens)`
      }))
  ]
}

export const openrouter = (baseURL = 'https://openrouter.ai/api/v1') =>
  chatCompletions({
    service: 'OpenRouter',
    baseURL,
    reasoningField: 'reasoning',
    checkPath: '/key', // the model list is public, so it would accept any key
    headers: { 'X-Title': 'Sector' },
    async models() {
      let response
      try {
        response = await fetch(`${baseURL}/models`, { signal: AbortSignal.timeout(20_000) })
      } catch {
        throw new ProviderError('Could not load the OpenRouter model list. Check your connection.')
      }
      if (!response.ok) throw new ProviderError('OpenRouter did not return its model list. Try again.')
      return pickOpenRouterModels((await response.json()).data)
    }
  })
