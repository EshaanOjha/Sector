import { useEffect, useRef, useState } from 'react'
import { MODELS } from '../../shared/models.js'
import Sector from './Sector.jsx'

const { chat: api } = window.sector

export default function Assistant({ chat }) {
  const [settings, setSettings] = useState(false)

  if (settings || !chat.hasKey)
    return (
      <Sector
        n={5}
        title="Assistant settings"
        area="assistant"
        actions={chat.hasKey && <button onClick={() => setSettings(false)}>back</button>}
      >
        <Settings chat={chat} onSaved={() => setSettings(false)} />
      </Sector>
    )

  return (
    <Sector
      n={5}
      title="Assistant"
      area="assistant"
      actions={
        <>
          {chat.canUndo && <button onClick={() => api.undo().catch(() => {})}>undo changes</button>}
          {chat.entries.length > 0 && <button onClick={() => api.clear()}>clear</button>}
          <button onClick={() => setSettings(true)}>settings</button>
        </>
      }
    >
      <Conversation chat={chat} />
    </Sector>
  )
}

function Conversation({ chat }) {
  const [draft, setDraft] = useState('')
  const log = useRef(null)
  const pinned = useRef(true)

  // Follow new text unless the user has scrolled up to read.
  useEffect(() => {
    if (pinned.current) log.current.scrollTop = log.current.scrollHeight
  }, [chat])

  useEffect(() => {
    const observer = new ResizeObserver(() => {
      if (pinned.current) log.current.scrollTop = log.current.scrollHeight
    })
    observer.observe(log.current)
    return () => observer.disconnect()
  }, [])

  function submit() {
    if (!draft.trim() || chat.busy) return
    pinned.current = true
    api.send(draft.trim())
    setDraft('')
  }

  return (
    <div className="chat">
      <div
        className="scroll log"
        ref={log}
        aria-live="polite"
        onScroll={(e) => {
          const el = e.currentTarget
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
        }}
      >
        {!chat.entries.length && (
          <p className="dim">
            Ask for any change: “add a course from this syllabus”, “plan tomorrow around linking”,
            “mark chapters 1 to 3 done”.
          </p>
        )}
        {chat.entries.map((e, i) => (
          <p key={i} className={e.kind}>
            {e.text}
          </p>
        ))}
        {chat.busy && <p className="working">working</p>}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <textarea
          rows={2}
          value={draft}
          data-autofocus
          aria-label="Message the assistant"
          placeholder="Tell the assistant what to do"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit()
            }
          }}
        />
        {chat.busy ? (
          <button type="button" className="boxed" onClick={() => api.stop()}>
            Stop
          </button>
        ) : (
          <button className="boxed primary" disabled={!draft.trim()}>
            Send
          </button>
        )}
      </form>
    </div>
  )
}

function Settings({ chat, onSaved }) {
  const [apiKey, setApiKey] = useState('')
  const [model, setModel] = useState(chat.model)
  const [status, setStatus] = useState(null)

  async function save(event) {
    event.preventDefault()
    setStatus('Checking…')
    try {
      await api.configure({ apiKey: apiKey.trim(), model })
      onSaved()
    } catch (error) {
      setStatus(error.message)
    }
  }

  return (
    <form className="settings" onSubmit={save}>
      <p>
        The assistant runs on Claude with your own API key, billed to your Anthropic account. What
        you ask, and the courses, tasks and notes it reads to answer, are sent to Anthropic.
      </p>
      <label>
        API key
        <input
          type="password"
          value={apiKey}
          required={!chat.hasKey}
          autoComplete="off"
          data-autofocus
          placeholder={chat.hasKey ? 'Saved. Enter a new one to replace it' : 'sk-ant-…'}
          onChange={(e) => setApiKey(e.target.value)}
        />
      </label>
      <label>
        Model
        <select value={model} onChange={(e) => setModel(e.target.value)}>
          {MODELS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <button className="boxed primary">Save</button>
        {chat.hasKey && (
          <button type="button" className="boxed" onClick={() => api.removeKey()}>
            Remove key
          </button>
        )}
        <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">
          get a key
        </a>
      </div>
      {status && <p role="status">{status}</p>}
    </form>
  )
}
