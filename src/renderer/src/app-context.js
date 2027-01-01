import { createContext, useContext, useEffect, useState } from 'react'
import { toDay } from '../../shared/dates.js'

// { state, run, openDay, openCourse } for every sector.
export const AppContext = createContext(null)
export const useApp = () => useContext(AppContext)

// Today's date, kept right across midnight.
export function useToday() {
  const [today, setToday] = useState(() => toDay(new Date()))
  useEffect(() => {
    const t = setInterval(() => setToday(toDay(new Date())), 15_000)
    return () => clearInterval(t)
  }, [])
  return today
}
