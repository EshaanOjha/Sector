import { useCallback, useEffect, useState } from 'react'
import { PROVIDERS, providerInfo } from '../../shared/providers.js'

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
  const [provider, setProvider] = useState(chat.provider)
  const info = providerInfo(provider)

  return (
    <Group title="Assistant">
      <div className="stack">
        <label>
          Service
          <select value={provider} onChange={(e) => setProvider(e.target.value)}>
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <p className="dim">{info.about}</p>
        <ProviderForm key={provider} info={info} chat={chat} />
      </div>
    </Group>
  )
}

function ProviderForm({ info, chat }) {
  const { hasKey, model: savedModel } = chat.saved[info.id]
  const inUse = chat.provider === info.id && chat.ready
  const [apiKey, setApiKey] = useState('')
  const [models, setModels] = useState(null) // null while loading
  const [model, setModel] = useState(savedModel)
  const [status, setStatus] = useState(null)

  const loadModels = useCallback(async () => {
    setModels(null)
    setStatus(null)
    try {
      const list = await api.models(info.id)
      setModels(list)
      // The saved model may be gone: free lists change and local models get deleted.
      setModel((m) => (list.some((x) => x.id === m) ? m : (list[0]?.id ?? null)))
    } catch (error) {
      setModels([])
      setStatus(error.message)
    }
  }, [info.id])

  useEffect(() => {
    loadModels()
  }, [loadModels])

  async function save(event) {
    event.preventDefault()
    setStatus('Checking…')
    try {
      await api.configure({ provider: info.id, apiKey: apiKey.trim(), model })
      setApiKey('')
      setStatus('Saved.')
    } catch (error) {
      setStatus(error.message)
    }
  }

  async function removeKey() {
    await api.removeKey(info.id)
    setStatus('Key removed.')
  }

  const restarts = chat.entries.length > 0 && (apiKey || chat.provider !== info.id)

  return (
    <form onSubmit={save}>
      {info.needsKey && (
        <label>
          API key
          <input
            type="password"
            value={apiKey}
            required={!hasKey}
            autoComplete="off"
            placeholder={hasKey ? 'Saved. Enter a new one to replace it' : 'Paste your key'}
            onChange={(e) => setApiKey(e.target.value)}
          />
        </label>
      )}
      {info.id === 'ollama' && models?.length === 0 && !status && (
        <p>
          No model that can control the app is installed. To get DeepSeek (a 5 GB download), run{' '}
          <code>ollama pull deepseek-r1:8b</code> in Terminal, then reload this list.
        </p>
      )}
      <label>
        Model
        <select
          value={model ?? ''}
          disabled={!models?.length}
          onChange={(e) => setModel(e.target.value)}
        >
          {models === null && <option>Loading…</option>}
          {models?.length === 0 && <option>None available</option>}
          {models?.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </label>
      {restarts && <p className="dim">Saving this starts a new conversation.</p>}
      <div className="row">
        <button className="boxed primary" disabled={!models?.length}>
          {inUse ? 'Save' : 'Use this'}
        </button>
        {info.needsKey && hasKey && (
          <button type="button" className="boxed" onClick={removeKey}>
            Remove key
          </button>
        )}
        {models?.length === 0 && (
          <button type="button" className="boxed" onClick={loadModels}>
            Reload list
          </button>
        )}
        <a href={info.link.url} target="_blank" rel="noreferrer">
          {info.link.label}
        </a>
      </div>
      {status && <p role="status">{status}</p>}
    </form>
  )
}
