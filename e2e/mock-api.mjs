import { createServer } from 'node:http'

// Stand-in for every AI service, each under its own path. It plays back scripted
// replies and rejects requests the real one would reject for shape: bad keys,
// unanswered tool calls, edited history, missing DeepSeek reasoning.
export async function startMock() {
  const mock = { script: [], requests: [], problems: [], ollamaModels: [] }
  const server = createServer(async (req, res) => {
    const json = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(body))
    }
const service = req.url.split('/')[1]
    if (service !== 'claude') return other(mock, service, req, res, json)
    if (req.headers.authorization !== 'Bearer test-key')
      return json(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid API key' } })
    if (req.url.startsWith('/claude/v1/models')) return json(200, { data: [], has_more: false })

    let raw = ''
    for await (const chunk of req) raw += chunk
    const body = JSON.parse(raw)
    check(mock, body)
    mock.requests.push(body)

    const reply = mock.script.shift() ?? { text: 'out of script' }
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const emit = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
    emit('message_start', {
      message: {
        id: `msg_${mock.requests.length}`, type: 'message', role: 'assistant', model: body.model,
        content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }
      }
    })
    let index = 0
    const block = (content_block, deltas) => {
      emit('content_block_start', { index, content_block })
      for (const delta of deltas) emit('content_block_delta', { index, delta })
      emit('content_block_stop', { index: index++ })
    }
    block({ type: 'thinking', thinking: '', signature: '' }, [{ type: 'signature_delta', signature: 'sig' }])
    if (reply.text)
      block({ type: 'text', text: '' }, reply.text.match(/.{1,8}/gs).map((text) => ({ type: 'text_delta', text })))
    if (reply.hang) return // leave the stream open until the client gives up
    ;(reply.tools ?? []).forEach(([name, input], i) =>
      block({ type: 'tool_use', id: `tool_${mock.requests.length}_${i}`, name, input: {} }, [
        { type: 'input_json_delta', partial_json: JSON.stringify(input) }
      ])
    )
    emit('message_delta', {
      delta: { stop_reason: reply.stop ?? (reply.tools ? 'tool_use' : 'end_turn'), stop_sequence: null },
      usage: { output_tokens: 5 }
    })
    emit('message_stop', {})
    res.end()
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  mock.url = `http://127.0.0.1:${server.address().port}`
  mock.close = () => (server.closeAllConnections(), server.close())
  return mock
}

function check(mock, body) {
  body.messages.forEach((m, i) => {
    if (m.role !== 'assistant') return
    const calls = m.content.filter((b) => b.type === 'tool_use').map((b) => b.id)
    const next = body.messages[i + 1]?.content ?? []
    const answered = next.filter?.((b) => b.type === 'tool_result').map((b) => b.tool_use_id) ?? []
    if (calls.join() !== answered.join()) mock.problems.push(`unanswered tool calls in message ${i}`)
  })
  const previous = mock.requests.at(-1)?.messages ?? []
  const prefix = body.messages.slice(0, previous.length)
  const strip = (v) => JSON.stringify(v)
  if (strip(prefix) !== strip(previous)) mock.problems.push('history was edited, not appended to')
}

const OPENROUTER_MODELS = [
  { id: 'acme/free-1:free', name: 'Acme One (free)', supported_parameters: ['tools'], pricing: { prompt: '0', completion: '0' } },
  { id: 'openrouter/free', name: 'Free Router', supported_parameters: ['tools'], pricing: { prompt: '0', completion: '0' } },
  { id: 'deepseek/deepseek-v9', name: 'DeepSeek V9', supported_parameters: ['tools'], pricing: { prompt: '0.00000015', completion: '0.0000006' } }
]

async function other(mock, service, req, res, json) {
  const path = req.url.slice(service.length + 1)
  let raw = ''
  for await (const chunk of req) raw += chunk
  const body = raw ? JSON.parse(raw) : null

  if (service === 'ollama') {
    if (path === '/api/tags') return json(200, { models: mock.ollamaModels.map((name) => ({ name, ...(name.endsWith('cloud') && { remote_host: 'https://ollama.com' }) })) })
    if (path === '/api/show')
      return json(200, { capabilities: body.model.startsWith('chat-only') ? ['completion'] : ['completion', 'tools'] })
  } else {
    if (service === 'openrouter' && path === '/models') return json(200, { data: OPENROUTER_MODELS })
    if (req.headers.authorization !== 'Bearer test-key')
      return json(401, { error: { message: 'bad key', code: 401 } })
    if (path === '/key' || path === '/models') return json(200, { data: {} })
  }

  const reasoningField = { ollama: 'thinking', deepseek: 'reasoning_content', openrouter: 'reasoning' }[service]
  body.messages.forEach((m, i) => {
    if (m.role !== 'assistant') return
    if (!m[reasoningField]) mock.problems.push(`${service}: reasoning missing from message ${i}`)
    const count = m.tool_calls?.length ?? 0
    const answers = body.messages.slice(i + 1, i + 1 + count)
    if (answers.some((a) => a.role !== 'tool')) mock.problems.push(`${service}: unanswered tool call`)
    if (service !== 'ollama')
      m.tool_calls?.forEach((t, j) => {
        if (answers[j].tool_call_id !== t.id) mock.problems.push(`${service}: tool call answered out of order`)
        JSON.parse(t.function.arguments)
      })
  })
  mock.requests.push(body)
  const reply = mock.script.shift() ?? { text: 'out of script' }
  if (reply.status) return json(reply.status, { error: { message: 'scripted error', code: reply.status } })

  if (service === 'ollama') {
    const emit = (v) => res.write(JSON.stringify(v) + '\n')
    emit({ message: { role: 'assistant', content: '', thinking: 'hmm' }, done: false })
    for (const content of reply.text?.match(/.{1,8}/gs) ?? []) emit({ message: { role: 'assistant', content }, done: false })
    if (reply.tools)
      emit({ message: { role: 'assistant', content: '', tool_calls: reply.tools.map(([name, args]) => ({ function: { name, arguments: args } })) }, done: false })
    emit({ message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop' })
    return res.end()
  }

  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const emit = (delta, finish_reason = null) =>
    res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] })}\n\n`)
  res.write(': keep-alive\n\n')
  emit({ role: 'assistant', [reasoningField]: 'hmm' })
  for (const content of reply.text?.match(/.{1,8}/gs) ?? []) emit({ content })
  if (reply.hang) return
  reply.tools?.forEach(([name, args], index) => {
    emit({ tool_calls: [{ index, id: `call_${mock.requests.length}_${index}`, type: 'function', function: { name, arguments: '' } }] })
    const text = typeof args === 'string' ? args : JSON.stringify(args)
    for (const part of text.match(/.{1,9}/gs)) emit({ tool_calls: [{ index, function: { arguments: part } }] })
  })
  emit({}, reply.tools ? 'tool_calls' : 'stop')
  res.end('data: [DONE]\n\n')
}
