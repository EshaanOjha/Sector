import { createServer } from 'node:http'

// Stand-in for the Claude API. It plays back scripted replies and rejects
// requests the real API would reject for shape: bad keys, unanswered tool calls,
// history that was edited.
export async function startMock() {
  const mock = { script: [], requests: [], problems: [] }
  const server = createServer(async (req, res) => {
    const json = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    if (req.headers.authorization !== 'Bearer test-key')
      return json(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid API key' } })
    if (req.url.startsWith('/v1/models')) return json(200, { data: [], has_more: false })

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
