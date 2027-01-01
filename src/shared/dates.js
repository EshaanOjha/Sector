// Days are local-time 'YYYY-MM-DD' strings everywhere in the app.
export function toDay(date) {
  const p = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}

export function fromDay(day) {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(day, n) {
  const d = fromDay(day)
  d.setDate(d.getDate() + n)
  return toDay(d)
}

export function isDay(s) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && toDay(fromDay(s)) === s
}

// Weeks (Monday first) covering the month that contains `day`.
export function monthWeeks(day) {
  const first = fromDay(day.slice(0, 8) + '01')
  const offset = (first.getDay() + 6) % 7
  const start = addDays(toDay(first), -offset)
  const inMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const weeks = Math.ceil((offset + inMonth) / 7)
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d))
  )
}

export function addMonths(day, n) {
  const d = fromDay(day.slice(0, 8) + '01')
  d.setMonth(d.getMonth() + n)
  return toDay(d)
}
