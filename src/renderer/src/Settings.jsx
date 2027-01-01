import { useEffect, useState } from 'react'
import { MODELS } from '../../shared/models.js'

const { chat: api } = window.sector

// The settings page. To add a group of settings, write a component that returns
// a <Group> and list it here.
export default function Settings({ chat, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <main className="settings-page">
      <header>
        <button onClick={onClose}>back</button>
        <h2>Settings</h2>
      </header>
      <div className="scroll">
        <AssistantSettings chat={chat} />
      </div>
    </main>
  )
}

function Group({ title, children }) {
  return (
    <section className="group" aria-label={title}>
      <h3>{title}</h3>
      {children}
    </section>
  )
}

function AssistantSettings({ chat }) {
  const [apiKey, setApiKey] = useState('')
  const [model, setModel] = useState(chat.model)
  const [status, setStatus] = useState(null)

  async function save(event) {
    event.preventDefault()
    setStatus('Checking…')
    try {
      await api.configure({ apiKey: apiKey.trim(), model })
      setApiKey('')
      setStatus('Saved.')
    } catch (error) {
      setStatus(error.message)
    }
  }

  async function removeKey() {
    await api.removeKey()
    setStatus('Key removed.')
  }

  return (
    <Group title="Assistant">
      <form onSubmit={save}>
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
            autoFocus={!chat.hasKey}
            autoComplete="off"
            placeholder={chat.hasKey ? 'Saved. Enter a new one to replace it' : 'sk-ant-…'}
            onChange={(e) => setApiKey(e.target.value)}
          />
        </label>
        {chat.hasKey && apiKey && <p className="dim">A new key starts a new conversation.</p>}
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
            <button type="button" className="boxed" onClick={removeKey}>
              Remove key
            </button>
          )}
          <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">
            get a key
          </a>
        </div>
        {status && <p role="status">{status}</p>}
      </form>
    </Group>
  )
}
