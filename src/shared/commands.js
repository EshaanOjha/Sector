import { z } from 'zod'
import { toDay } from './dates.js'
import {
  currentTopic,
  matchTopics,
  newId,
  pauseTimer,
  progress,
  setPhase,
  startTimer
} from './model.js'
import { courseStatus, day } from './schema.js'

// Every change to the app goes through this table. The interface calls these
// commands, and the assistant gets the same table as its tools, so the two can
// never drift apart. `run` may mutate the draft it is given; if it throws, the
// draft is thrown away.
//
//   edits: true   changes courses, tasks or notes (covered by undo)

const text = (max) => z.string().trim().min(1).max(max)
const title = text(300)
const id = z.string().min(1)
const url = z
  .string()
  .trim()
  .max(2000)
  .refine((s) => s === '' || /^https?:\/\/\S+$/i.test(s), 'must start with http:// or https://')

function need(list, wanted, what) {
  const hit = list.find((x) => x.id === wanted)
  if (!hit) throw new Error(`No ${what} with id ${wanted}`)
  return hit
}

function needCourseOrNull(state, courseId) {
  if (courseId) need(state.courses, courseId, 'course')
  return courseId ?? null
}

const newTopic = (t) => ({ id: newId('t'), title: t, doneOn: null })

export const commands = {
  get_course: {
    description: 'Read one course in full, including every topic with its id and completion date.',
    input: z.strictObject({ courseId: id }),
    run: (s, a) => {
      const c = need(s.courses, a.courseId, 'course')
      return { ...c, currentTopic: currentTopic(c), progress: progress(c) }
    }
  },

  get_days: {
    description:
      'Read everything recorded between two dates, inclusive: notes, tasks, focus sessions and topics completed. Days with nothing on them are left out.',
    input: z.strictObject({ from: day, to: day }),
    run: (s, a) => {
      const inRange = (d) => d >= a.from && d <= a.to
      const days = {}
      const at = (d) => (days[d] ??= { notes: '', tasks: [], sessions: [], topicsCompleted: [] })
      for (const [d, n] of Object.entries(s.notes)) if (inRange(d)) at(d).notes = n
      for (const t of s.tasks) if (inRange(t.date)) at(t.date).tasks.push(t)
      for (const x of s.sessions) if (inRange(x.date)) at(x.date).sessions.push(x)
      for (const c of s.courses)
        for (const t of c.topics)
          if (t.doneOn && inRange(t.doneOn))
            at(t.doneOn).topicsCompleted.push({ course: c.name, title: t.title })
      return days
    }
  },

  create_course: {
    edits: true,
    description: 'Add a course. Topics are the syllabus in study order.',
    input: z.strictObject({
      name: text(120),
      url: url.optional(),
      topics: z.array(title).max(500).optional()
    }),
    run: (s, a) => {
      const c = {
        id: newId('c'),
        name: a.name,
        url: a.url ?? '',
        status: 'active',
        currentTopicId: null,
        topics: (a.topics ?? []).map(newTopic)
      }
      s.courses.push(c)
      return { courseId: c.id, topics: c.topics.length }
    }
  },

  update_course: {
    edits: true,
    description:
      'Change a course name, link or status, or choose which open topic is the current one. Only the fields given change.',
    input: z.strictObject({
      courseId: id,
      name: text(120).optional(),
      url: url.optional(),
      status: courseStatus.optional(),
      currentTopicId: id.nullable().optional()
    }),
    run: (s, { courseId, ...fields }) => {
      const c = need(s.courses, courseId, 'course')
      if (fields.currentTopicId && need(c.topics, fields.currentTopicId, 'topic').doneOn)
        throw new Error('That topic is already done, so it cannot be the current one')
      Object.assign(c, fields)
      return { ok: true }
    }
  },

  delete_course: {
    edits: true,
    description:
      'Delete a course and its topics. Its tasks and focus history stay. To keep a course but set it aside, use update_course with status paused.',
    input: z.strictObject({ courseId: id }),
    run: (s, a) => {
      need(s.courses, a.courseId, 'course')
      s.courses = s.courses.filter((c) => c.id !== a.courseId)
      if (s.timer.courseId === a.courseId) s.timer.courseId = null
      return { ok: true }
    }
  },

  reorder_courses: {
    edits: true,
    description: 'Put courses in a new order. Give every course id exactly once.',
    input: z.strictObject({ courseIds: z.array(id) }),
    run: (s, a) => {
      if (a.courseIds.length !== s.courses.length || new Set(a.courseIds).size !== s.courses.length)
        throw new Error('Give every course id exactly once')
      s.courses = a.courseIds.map((c) => need(s.courses, c, 'course'))
      return { ok: true }
    }
  },

  set_syllabus: {
    edits: true,
    description:
      'Replace the whole syllabus of a course with this ordered list of titles. Use it to reorder or restructure. Topics whose title is unchanged keep their progress; topics left out are deleted.',
    input: z.strictObject({ courseId: id, topics: z.array(title).max(500) }),
    run: (s, a) => {
      const c = need(s.courses, a.courseId, 'course')
      c.topics = matchTopics(c.topics, a.topics)
      return { topics: c.topics }
    }
  },

  add_topics: {
    edits: true,
    description: 'Add topics to a course, at the end or before an existing topic.',
    input: z.strictObject({
      courseId: id,
      topics: z.array(title).min(1).max(500),
      beforeTopicId: id.optional()
    }),
    run: (s, a) => {
      const c = need(s.courses, a.courseId, 'course')
      const at = a.beforeTopicId
        ? c.topics.indexOf(need(c.topics, a.beforeTopicId, 'topic'))
        : c.topics.length
      const added = a.topics.map(newTopic)
      c.topics.splice(at, 0, ...added)
      return { added }
    }
  },

  update_topics: {
    edits: true,
    description: 'Rename topics or mark them done or not done.',
    input: z.strictObject({
      courseId: id,
      topics: z
        .array(z.strictObject({ id, title: title.optional(), done: z.boolean().optional() }))
        .min(1)
    }),
    run: (s, a, ctx) => {
      const c = need(s.courses, a.courseId, 'course')
      for (const u of a.topics) {
        const t = need(c.topics, u.id, 'topic')
        if (u.title) t.title = u.title
        if (u.done === true) t.doneOn ??= toDay(ctx.now)
        if (u.done === false) t.doneOn = null
      }
      return { progress: progress(c), currentTopic: currentTopic(c) }
    }
  },

  delete_topics: {
    edits: true,
    description: 'Delete topics from a course.',
    input: z.strictObject({ courseId: id, topicIds: z.array(id).min(1) }),
    run: (s, a) => {
      const c = need(s.courses, a.courseId, 'course')
      for (const t of a.topicIds) need(c.topics, t, 'topic')
      c.topics = c.topics.filter((t) => !a.topicIds.includes(t.id))
      return { ok: true }
    }
  },

  add_tasks: {
    edits: true,
    description: 'Add tasks to a day. Without a date they go on today.',
    input: z.strictObject({
      tasks: z
        .array(
          z.strictObject({
            title,
            date: day.optional(),
            courseId: id.nullable().optional()
          })
        )
        .min(1)
        .max(200)
    }),
    run: (s, a, ctx) => {
      const added = a.tasks.map((t) => ({
        id: newId('k'),
        date: t.date ?? toDay(ctx.now),
        title: t.title,
        done: false,
        courseId: needCourseOrNull(s, t.courseId)
      }))
      s.tasks.push(...added)
      return { added }
    }
  },

  update_tasks: {
    edits: true,
    description: 'Edit tasks: rename, tick or untick, move to another day, or link to a course.',
    input: z.strictObject({
      tasks: z
        .array(
          z.strictObject({
            id,
            title: title.optional(),
            done: z.boolean().optional(),
            date: day.optional(),
            courseId: id.nullable().optional()
          })
        )
        .min(1)
    }),
    run: (s, a) => {
      for (const { id: taskId, ...fields } of a.tasks) {
        if (fields.courseId) need(s.courses, fields.courseId, 'course')
        Object.assign(need(s.tasks, taskId, 'task'), fields)
      }
      return { ok: true }
    }
  },

  delete_tasks: {
    edits: true,
    description: 'Delete tasks.',
    input: z.strictObject({ taskIds: z.array(id).min(1) }),
    run: (s, a) => {
      for (const t of a.taskIds) need(s.tasks, t, 'task')
      s.tasks = s.tasks.filter((t) => !a.taskIds.includes(t.id))
      return { ok: true }
    }
  },

  write_notes: {
    edits: true,
    description:
      "Write a day's notes. 'append' adds below what is there. 'replace' overwrites it, so read the day first.",
    input: z.strictObject({
      date: day,
      text: z.string().max(200_000),
      mode: z.enum(['append', 'replace'])
    }),
    run: (s, a) => {
      const old = s.notes[a.date] ?? ''
      const next = a.mode === 'append' && old ? `${old.trimEnd()}\n\n${a.text}` : a.text
      if (next) s.notes[a.date] = next
      else delete s.notes[a.date]
      return { ok: true }
    }
  },

  control_timer: {
    description:
      'Operate the pomodoro timer. reset restarts the current phase from full, paused. skip moves to the next phase without logging anything.',
    input: z.strictObject({ action: z.enum(['start', 'pause', 'reset', 'skip']) }),
    run: (s, a, ctx) => {
      const now = ctx.now.getTime()
      if (a.action === 'start') startTimer(s, now)
      if (a.action === 'pause') pauseTimer(s, now)
      if (a.action === 'reset') setPhase(s, s.timer.phase)
      if (a.action === 'skip') {
        if (s.timer.phase === 'long') s.timer.completedRounds = 0
        setPhase(s, s.timer.phase === 'focus' ? 'short' : 'focus')
      }
      return { timer: s.timer }
    }
  },

  configure_timer: {
    description:
      'Set phase lengths in minutes, the number of focus rounds before a long break, or the course that focus time counts towards. New lengths apply from the next phase, or at once if the timer has not been started.',
    input: z.strictObject({
      focus: z.int().min(1).max(180).optional(),
      short: z.int().min(1).max(60).optional(),
      long: z.int().min(1).max(120).optional(),
      rounds: z.int().min(1).max(12).optional(),
      courseId: id.nullable().optional()
    }),
    run: (s, { courseId, ...lengths }) => {
      const t = s.timer
      const untouched = !t.running && t.remainingMs === t.lengthMs
      if (courseId !== undefined) t.courseId = needCourseOrNull(s, courseId)
      Object.assign(s.timerSettings, lengths)
      if (untouched) setPhase(s, t.phase)
      return { timer: t, timerSettings: s.timerSettings }
    }
  },

  open_view: {
    description:
      "Change what is on screen: 'dashboard' shows the five sectors, 'course' opens a course in sector 1, 'day' opens a calendar day as a full page.",
    input: z.strictObject({
      view: z.enum(['dashboard', 'course', 'day']),
      courseId: id.optional().describe('Required for course'),
      date: day.optional().describe('Required for day')
    }),
    run: (s, a, ctx) => {
      if (a.view === 'course') need(s.courses, a.courseId, 'course')
      if (a.view === 'day' && !a.date) throw new Error('Give the date to open')
      ctx.openView(a)
      return { ok: true }
    }
  }
}

// Runs a command against a copy, so a failure part-way leaves no trace.
export function runCommand(state, name, input, ctx) {
  const command = Object.hasOwn(commands, name) ? commands[name] : null
  if (!command) throw new Error(`Unknown command ${name}`)
  const parsed = command.input.safeParse(input)
  if (!parsed.success) throw new Error(z.prettifyError(parsed.error))
  const draft = structuredClone(state)
  const result = command.run(draft, parsed.data, ctx)
  return { state: draft, result: structuredClone(result), edits: Boolean(command.edits) }
}
