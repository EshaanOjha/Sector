import { useEffect, useRef, useState } from 'react'
import { addDays, fromDay } from '../../shared/dates.js'
import { useApp } from './app-context.js'
import TaskList from './TaskList.jsx'

export default function DayPage({ day, onClose }) {
  const { state, openDay } = useApp()
  const courseName = (id) => state.courses.find((c) => c.id === id)?.name ?? 'No course'
  const sessions = state.sessions.filter((s) => s.date === day)
  const topics = state.courses.flatMap((c) =>
    c.topics.filter((t) => t.doneOn === day).map((t) => ({ ...t, course: c.name }))
  )

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <main className="day-page">
      <header>
        <button onClick={onClose}>back</button>
        <h2>
          {fromDay(day).toLocaleDateString('en-GB', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric'
          })}
        </h2>
        <div className="actions">
          <button onClick={() => openDay(addDays(day, -1))}>&lt; previous</button>
          <button onClick={() => openDay(addDays(day, 1))}>next &gt;</button>
        </div>
      </header>
      <Notes day={day} />
      <aside>
        <h3>Tasks</h3>
        <TaskList day={day} />
        <h3>Topics completed</h3>
        <ul className="facts">
          {topics.map((t) => (
            <li key={t.id}>
              {t.title} <span className="dim">{t.course}</span>
            </li>
          ))}
          {!topics.length && <li className="dim">None</li>}
        </ul>
        <h3>Focus</h3>
        <ul className="facts">
          {sessions.map((s) => (
            <li key={s.id}>
              {s.minutes} min <span className="dim">{courseName(s.courseId)}</span>
            </li>
          ))}
          {!sessions.length && <li className="dim">None</li>}
        </ul>
      </aside>
    </main>
  )
}

function Notes({ day }) {
  const { state, run } = useApp()
  const saved = state.notes[day] ?? ''
  const [text, setText] = useState(saved)
  const unsaved = useRef(0)

  // Pick up changes made elsewhere (the assistant), but never while our own
  // keystrokes are still on their way.
  useEffect(() => {
    if (unsaved.current === 0) setText(saved)
  }, [saved])

  async function change(next) {
    setText(next)
    unsaved.current += 1
    await run('write_notes', { date: day, text: next, mode: 'replace' })
    unsaved.current -= 1
  }

  return (
    <textarea
      className="notes"
      value={text}
      autoFocus
      aria-label="Notes"
      placeholder="What did you study? Notes save as you type."
      onChange={(e) => change(e.target.value)}
    />
  )
}
