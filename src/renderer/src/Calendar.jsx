import { useEffect, useMemo, useState } from 'react'
import { addMonths, fromDay, monthWeeks } from '../../shared/dates.js'
import { useApp } from './app-context.js'
import Sector from './Sector.jsx'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export default function Calendar() {
  const { state, today, openDay } = useApp()
  const [month, setMonth] = useState(today)
  useEffect(() => setMonth(today), [today])

  const byDay = useMemo(() => {
    const days = {}
    const at = (d) => (days[d] ??= { notes: false, tasks: 0, done: 0, minutes: 0 })
    for (const d of Object.keys(state.notes)) at(d).notes = true
    for (const t of state.tasks) {
      at(t.date).tasks += 1
      if (t.done) at(t.date).done += 1
    }
    for (const s of state.sessions) at(s.date).minutes += s.minutes
    return days
  }, [state.notes, state.tasks, state.sessions])

  const title = fromDay(month).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

  return (
    <Sector
      n={2}
      title={title}
      area="calendar"
      actions={
        <>
          <button onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">
            &lt;
          </button>
          <button onClick={() => setMonth(today)}>today</button>
          <button onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month">
            &gt;
          </button>
        </>
      }
    >
      <div className="weekdays" aria-hidden="true">
        {WEEKDAYS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="month">
        {monthWeeks(month)
          .flat()
          .map((d) => {
            const info = byDay[d]
            const facts = [
              info?.tasks && `${info.done}/${info.tasks} tasks`,
              info?.minutes && `${info.minutes} min`,
              info?.notes && 'has notes'
            ].filter(Boolean)
            const classes = [
              'day',
              d.slice(0, 7) !== month.slice(0, 7) && 'outside',
              d === today && 'is-today'
            ]
            return (
              <button
                key={d}
                className={classes.filter(Boolean).join(' ')}
                aria-label={[d, ...facts].join(', ')}
                onClick={() => openDay(d)}
              >
                <b>{Number(d.slice(8))}</b>
                {info?.notes && <i title="Has notes" />}
                {facts
                  .filter((f) => f !== 'has notes')
                  .map((f) => (
                    <small key={f}>{f}</small>
                  ))}
              </button>
            )
          })}
      </div>
    </Sector>
  )
}
