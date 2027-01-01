import { z } from 'zod'
import { isDay } from './dates.js'

export const day = z.string().refine(isDay, 'must be a real date as YYYY-MM-DD')
export const courseStatus = z.enum(['active', 'paused', 'done'])

const topic = z.object({ id: z.string(), title: z.string(), doneOn: day.nullable() })

const course = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  status: courseStatus,
  // Topic the user picked as current. When null or done, the first open topic is current.
  currentTopicId: z.string().nullable(),
  topics: z.array(topic)
})

const timer = z.object({
  phase: z.enum(['focus', 'short', 'long']),
  running: z.boolean(),
  endsAt: z.number().nullable(),
  remainingMs: z.number(),
  lengthMs: z.number(),
  completedRounds: z.number(),
  courseId: z.string().nullable()
})

export const stateSchema = z.object({
  version: z.literal(1),
  courses: z.array(course),
  tasks: z.array(
    z.object({
      id: z.string(),
      date: day,
      title: z.string(),
      done: z.boolean(),
      courseId: z.string().nullable()
    })
  ),
  notes: z.record(z.string(), z.string()),
  sessions: z.array(
    z.object({ id: z.string(), date: day, minutes: z.number(), courseId: z.string().nullable() })
  ),
  timer,
  timerSettings: z.object({
    focus: z.number(),
    short: z.number(),
    long: z.number(),
    rounds: z.number()
  })
})
