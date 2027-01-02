import { useEffect, useRef, useState } from 'react'
import Sector from './Sector.jsx'

const { chat: api } = window.sector

export default function Assistant({ chat, onOpenSettings }) {
  return (
    <Sector
      n={5}
      title="Assistant"
      area="assistant"
      actions={
        <>
          {chat.canUndo && <button onClick={() => api.undo().catch(() => {})}>undo changes</button>}
          {chat.entries.length > 0 && <button onClick={() => api.clear()}>clear</button>}
        </>
      }
    >
      {chat.ready ? (
        <Conversation chat={chat} />
      ) : (
        <div className="empty">
          <p>Choose an AI service to use the assistant. It can change your courses, tasks and notes for you. There are free options, including DeepSeek on this computer.</p>
          <button className="boxed" data-autofocus onClick={onOpenSettings}>
            Open settings
          </button>
        </div>
      )}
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
