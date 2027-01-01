import { useCallback, useEffect, useRef, useState } from 'react'
import { fromDay } from '../../shared/dates.js'
import { AppContext, useToday } from './app-context.js'
import Assistant from './Assistant.jsx'
import Calendar from './Calendar.jsx'
import Courses from './Courses.jsx'
import DayPage from './DayPage.jsx'
import Settings from './Settings.jsx'
import Timer from './Timer.jsx'
import Today from './Today.jsx'

const api = window.sector

export default function App() {
  const [state, setState] = useState(null)
  const [chat, setChat] = useState(null)
  const [courseId, setCourseId] = useState(null)
  const [day, setDay] = useState(null)
  const [settings, setSettings] = useState(false)
  const [problem, setProblem] = useState(null)
  const grid = useRef(null)
  const today = useToday()

  useEffect(() => {
    const stops = [
      api.onState(setState),
      api.onChat(setChat),
      api.onOpenSettings(() => setSettings(true)),
      api.onOpenView((v) => {
        setSettings(false)
        setDay(v.view === 'day' ? v.date : null)
        if (v.view !== 'day') setCourseId(v.view === 'course' ? v.courseId : null)
      }),
      api.onFocusSector((n) => {
        setSettings(false)
        setDay(null)
        // Wait for the dashboard to be back before moving focus into it.
        requestAnimationFrame(() => {
          const sector = grid.current?.querySelector(`[data-sector="${n}"]`)
          const target = sector?.querySelector('[data-autofocus]') ?? sector
          target?.focus()
        })
      })
    ]
    api.load().then((loaded) => {
      setState(loaded.state)
      setChat(loaded.chat)
    })
    return () => stops.forEach((stop) => stop())
  }, [])

  // Resolves to the command's result, or undefined after showing what went wrong.
  const run = useCallback(async (name, input) => {
    try {
      const result = await api.run(name, input)
      setProblem(null)
      return result
    } catch (error) {
      setProblem(error.message)
    }
  }, [])

  const closeSettings = useCallback(() => setSettings(false), [])

  if (!state || !chat) return null

  const app = { state, run, today, openDay: setDay, openCourse: setCourseId }

  return (
    <AppContext value={app}>
      <div className={`app ${api.platform}`}>
        <header className="bar">
          <h1>SECTOR</h1>
          <span>
            {fromDay(today).toLocaleDateString('en-GB', {
              weekday: 'short',
              day: '2-digit',
              month: 'short',
              year: 'numeric'
            })}
          </span>
          <button
            className="gear"
            aria-label="Settings"
            aria-pressed={settings}
            title="Settings"
            onClick={() => setSettings(!settings)}
          >
            <Gear />
          </button>
        </header>
        {/* The dashboard stays mounted under other pages so half-typed text survives. */}
        <main className="grid" ref={grid} hidden={Boolean(day) || settings}>
          <Courses openId={courseId} />
          <Calendar />
          <Today />
          <Timer />
          <Assistant chat={chat} onOpenSettings={() => setSettings(true)} />
        </main>
        {settings && <Settings chat={chat} onClose={closeSettings} />}
        {day && !settings && <DayPage key={day} day={day} onClose={() => setDay(null)} />}
        {problem && (
          <div className="problem" role="alert">
            {problem}
            <button onClick={() => setProblem(null)}>dismiss</button>
          </div>
        )}
      </div>
    </AppContext>
  )
}

function Gear() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
      <path fillRule="evenodd" d="M3 3h9v9H3zM6 6v3h3V6z" />
      <path d="M6 0h3v3H6zM6 12h3v3H6zM0 6h3v3H0zM12 6h3v3h-3zM2 2h2v2H2zM11 2h2v2h-2zM2 11h2v2H2zM11 11h2v2h-2z" />
    </svg>
  )
}
