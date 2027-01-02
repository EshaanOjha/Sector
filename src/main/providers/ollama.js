import { ProviderError } from './error.js'

// Ollama's own API, not its OpenAI-compatible one: only this one can set the
// context size. The default on most laptops is 4k tokens, which our tool list
// alone nearly fills, and Ollama drops the overflow without saying so.
const CONTEXT = 16384

export function ollama(baseURL = 'http://127.0.0.1:11434') {
  async function request(path, body, signal) {
    let response
    try {
      response = await fetch(`${baseURL}${path}`, {
        signal,
        ...(body && { method: 'POST', body: JSON.stringify(body) })
      })
    } catch (error) {
      if (signal?.aborted) throw error
      throw new ProviderError('Ollama is not running. Open the Ollama app, then try again.')
    }
    if (response.ok) return response
    const { error = `status ${response.status}` } = await response.json().catch(() => ({}))
    throw new ProviderError(`Ollama returned an error: ${error}`)
  }

  return {
    // Installed models that can use tools. Others could chat but not change the app.
    // Ollama's cloud models are left out: they cost money and run elsewhere, and the
    // settings page promises neither.
    async models() {
      const { models } = await (await request('/api/tags')).json()
      const checked = await Promise.all(
        models.filter((m) => !m.remote_host).map(async ({ name }) => {
          const { capabilities = [] } = await (await request('/api/show', { model: name })).json()
          return capabilities.includes('tools') && { id: name, label: name }
        })
      )
      const isDeepSeek = (m) => m.id.startsWith('deepseek')
      return checked.filter(Boolean).sort((a, b) => isDeepSeek(b) - isDeepSeek(a))
    },

    check: async () => {},

    userMessage: (context, text) => ({ role: 'user', content: `${context}\n\n${text}` }),

    async step({ model, system, tools, messages, signal, onText }) {
      const response = await request(
        '/api/chat',
        {
          model,
          messages: [{ role: 'system', content: system }, ...messages],
          tools: tools.map(({ name, description, schema }) => ({
            type: 'function',
            function: { name, description, parameters: schema }
          })),
          options: { num_ctx: CONTEXT }
        },
        signal
      )

      const message = { role: 'assistant', content: '' }
      const toolCalls = []
      let done = null
      let buffer = ''
      const decoder = new TextDecoder()
      const read = (line) => {
        if (!line.trim()) return
        const part = JSON.parse(line)
        if (part.error) throw new ProviderError(`Ollama returned an error: ${part.error}`)
        if (part.message?.thinking) message.thinking = (message.thinking ?? '') + part.message.thinking
        if (part.message?.content) {
          message.content += part.message.content
          onText(part.message.content)
        }
        toolCalls.push(...(part.message?.tool_calls ?? []))
        if (part.done) done = part.done_reason ?? 'stop'
      }
      for await (const bytes of response.body) {
        buffer += decoder.decode(bytes, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop()
        lines.forEach(read)
      }
      read(buffer)

      if (done === 'length') return { problem: 'The reply was too long and got cut off.' }
      if (!done) return { problem: 'Ollama stopped before finishing the reply.' }
      if (!message.content && !toolCalls.length)
        return { problem: 'The model sent an empty reply. Try again, or pick another model in settings.' }
      if (toolCalls.length) message.tool_calls = toolCalls
      return {
        message,
        calls: toolCalls.map((t, i) => ({
          id: t.id ?? String(i),
          name: t.function.name,
          input: t.function.arguments ?? {}
        }))
      }
    },

    toolResults: (results) =>
      results.map(({ call, content, isError }) => ({
        role: 'tool',
        tool_name: call.name,
        content: isError ? `Error: ${content}` : content
      }))
  }
}
