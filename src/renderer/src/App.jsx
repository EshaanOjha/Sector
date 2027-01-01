import { useCallback, useEffect, useRef, useState } from 'react'
import { fromDay } from '../../shared/dates.js'
import { AppContext, useToday } from './app-context.js'
import Assistant from './Assistant.jsx'
import Calendar from './Calendar.jsx'
import Courses from './Courses.jsx'
import DayPage from './DayPage.jsx'
import Timer from './Timer.jsx'
import Today from './Today.jsx'

const api = window.sector

export default function App() {
  const [state, setState] = useState(null)
  const [chat, setChat] = useState(null)
  const [courseId, setCourseId] = useState(null)
  const [day, setDay] = useState(null)
  const [problem, setProblem] = useState(null)
  const grid = useRef(null)
  const today = useToday()

  useEffect(() => {
    const stops = [
      api.onState(setState),
      api.onChat(setChat),
      api.onOpenView((v) => {
        setDay(v.view === 'day' ? v.date : null)
        if (v.view !== 'day') setCourseId(v.view === 'course' ? v.courseId : null)
      }),
      api.onFocusSector((n) => {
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
        </header>
        {/* The dashboard stays mounted under a day page so half-typed text survives. */}
        <main className="grid" ref={grid} hidden={Boolean(day)}>
          <Courses openId={courseId} />
          <Calendar />
          <Today />
          <Timer />
          <Assistant chat={chat} />
        </main>
        {day && <DayPage key={day} day={day} onClose={() => setDay(null)} />}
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
