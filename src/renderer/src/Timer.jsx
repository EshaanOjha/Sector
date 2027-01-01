import { useEffect, useState } from 'react'
import { useApp } from './app-context.js'
import Sector from './Sector.jsx'

const PHASES = { focus: 'Focus', short: 'Short break', long: 'Long break' }

function useRemaining(timer) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!timer.running) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [timer.running, timer.endsAt])
  if (!timer.running) return timer.remainingMs
  return Math.min(timer.lengthMs, Math.max(0, timer.endsAt - now))
}

export default function Timer() {
  const { state, run, today } = useApp()
  const { timer, timerSettings } = state
  const [settings, setSettings] = useState(false)
  const seconds = Math.ceil(useRemaining(timer) / 1000)
  const clock = [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':')
  const control = (action) => run('control_timer', { action })
  const minutes = state.sessions.filter((s) => s.date === today).reduce((sum, s) => sum + s.minutes, 0)
  const fresh = !timer.running && timer.remainingMs === timer.lengthMs

  return (
    <Sector
      n={4}
      title={PHASES[timer.phase]}
      area="timer"
      actions={
        <>
          <span>{minutes} min today</span>
          <button onClick={() => setSettings(!settings)}>{settings ? 'done' : 'lengths'}</button>
        </>
      }
    >
      <div className="timer-body">
        {settings ? (
          <div className="lengths">
            {[
              ['focus', 'Focus', 180],
              ['short', 'Short break', 60],
              ['long', 'Long break', 120],
              ['rounds', 'Rounds', 12]
            ].map(([key, label, max]) => (
              <label key={key}>
                {label}
                <input
                  type="number"
                  min={1}
                  max={max}
                  defaultValue={timerSettings[key]}
                  onChange={(e) => {
                    const n = e.target.valueAsNumber
                    if (Number.isInteger(n) && n >= 1 && n <= max) run('configure_timer', { [key]: n })
                  }}
                />
              </label>
            ))}
          </div>
        ) : (
          <>
            <div className={`clock ${timer.running ? 'running' : ''}`} role="timer">
              {clock}
            </div>
            <div className="controls">
              <div className="row">
                <button
                  className="boxed primary"
                  data-autofocus
                  onClick={() => control(timer.running ? 'pause' : 'start')}
                >
                  {timer.running ? 'Pause' : fresh ? 'Start' : 'Resume'}
                </button>
                <button className="boxed" onClick={() => control('reset')} disabled={fresh}>
                  Reset
                </button>
                <button className="boxed" onClick={() => control('skip')}>
                  Skip
                </button>
              </div>
              <div className="row">
                <select
                  value={timer.courseId ?? ''}
                  aria-label="Course this focus time counts towards"
                  onChange={(e) => run('configure_timer', { courseId: e.target.value || null })}
                >
                  <option value="">No course</option>
                  {state.courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <span className="rounds" aria-label={`${timer.completedRounds} of ${timerSettings.rounds} rounds done`}>
                  {Array.from({ length: timerSettings.rounds }, (_, i) => (
                    <i key={i} className={i < timer.completedRounds ? 'on' : ''} />
                  ))}
                </span>
              </div>
            </div>
          </>
        )}
      </div>
    </Sector>
  )
}
