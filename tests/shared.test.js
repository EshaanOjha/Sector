import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { commands, runCommand } from '../src/shared/commands.js'
import { addDays, addMonths, isDay, monthWeeks } from '../src/shared/dates.js'
import { currentTopic, emptyState, finishPhase, matchTopics, MIN, progress } from '../src/shared/model.js'
import { stateSchema } from '../src/shared/schema.js'

const now = new Date(2027, 0, 1, 10, 0)
const ctx = { now, openView: () => {} }
const run = (state, name, input) => runCommand(state, name, input, ctx)
const withCourse = (topics = ['a', 'b', 'c']) =>
  run(emptyState(), 'create_course', { name: 'X', topics }).state

describe('dates', () => {
  it('rejects days that do not exist', () => {
    expect(isDay('2027-02-28')).toBe(true)
    expect(isDay('2027-02-29')).toBe(false)
    expect(isDay('2027-1-1')).toBe(false)
  })
  it('lays out months in whole weeks from Monday', () => {
    const jan = monthWeeks('2027-01-15')
    expect(jan[0][0]).toBe('2026-12-28')
    expect(jan.at(-1)[6]).toBe('2027-01-31')
    expect(monthWeeks('2027-02-10')).toHaveLength(4)
  })
  it('crosses month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-01')
  })
})

describe('courses', () => {
  it('moves the current topic on as topics are finished', () => {
    let s = withCourse()
    const [a, b, c] = s.courses[0].topics
    const courseId = s.courses[0].id
    expect(currentTopic(s.courses[0]).title).toBe('a')
    s = run(s, 'update_course', { courseId, currentTopicId: c.id }).state
    expect(currentTopic(s.courses[0]).title).toBe('c')
    s = run(s, 'update_topics', { courseId, topics: [{ id: c.id, done: true }] }).state
    expect(currentTopic(s.courses[0]).title).toBe('a')
    expect(progress(s.courses[0])).toEqual({ done: 1, total: 3, percent: 33 })
    expect(s.courses[0].topics[2].doneOn).toBe('2027-01-01')
    expect(b.doneOn).toBeNull()
  })
  it('keeps progress through reordering, a typo fix and an insertion', () => {
    const old = [
      { id: '1', title: 'a', doneOn: '2027-01-01' },
      { id: '2', title: 'b', doneOn: null }
    ]
    expect(matchTopics(old, ['b', 'a']).map((t) => t.id)).toEqual(['2', '1'])
    expect(matchTopics(old, ['A!', 'b'])[0]).toEqual({ id: '1', title: 'A!', doneOn: '2027-01-01' })
    const grown = matchTopics(old, ['new', 'a', 'b'])
    expect(grown[0].doneOn).toBeNull()
    expect(grown[1].id).toBe('1')
  })
})

describe('commands', () => {
  it('leaves the state alone when part of a command fails', () => {
    const s = run(emptyState(), 'add_tasks', { tasks: [{ title: 'one' }] }).state
    const before = structuredClone(s)
    const tasks = [{ id: s.tasks[0].id, done: true }, { id: 'missing', done: true }]
    expect(() => run(s, 'update_tasks', { tasks })).toThrow('No task with id missing')
    expect(s).toEqual(before)
  })
  it('rejects bad input, unknown commands and unsafe links', () => {
    const s = emptyState()
    expect(() => run(s, 'add_tasks', { tasks: [{ title: 'x', date: '2027-02-30' }] })).toThrow()
    expect(() => run(s, 'constructor', {})).toThrow('Unknown command')
    expect(() => run(s, 'create_course', { name: 'x', url: 'javascript:alert(1)' })).toThrow()
  })
  it('appends to notes without losing what was there', () => {
    let s = run(emptyState(), 'write_notes', { date: '2027-01-01', text: 'one', mode: 'append' }).state
    s = run(s, 'write_notes', { date: '2027-01-01', text: 'two', mode: 'append' }).state
    expect(s.notes['2027-01-01']).toBe('one\n\ntwo')
  })
  it('gives every command an object schema the API accepts', () => {
    for (const c of Object.values(commands)) {
      const schema = z.toJSONSchema(c.input, { io: 'input' })
      expect(schema.type).toBe('object')
      expect(schema).not.toHaveProperty('oneOf')
      expect(schema).not.toHaveProperty('anyOf')
    }
  })
  it('always produces state that can be loaded again', () => {
    const s = run(withCourse(), 'control_timer', { action: 'start' }).state
    expect(() => stateSchema.parse(JSON.parse(JSON.stringify(s)))).not.toThrow()
  })
})

describe('timer', () => {
  it('pauses with the time left and resumes from it', () => {
    let s = run(emptyState(), 'control_timer', { action: 'start' }).state
    const later = { ...ctx, now: new Date(now.getTime() + 10 * MIN) }
    s = runCommand(s, 'control_timer', { action: 'pause' }, later).state
    expect(s.timer.remainingMs).toBe(15 * MIN)
  })
  it('logs focus, takes a long break after the last round, then starts over', () => {
    const s = emptyState()
    const phases = []
    for (let i = 0; i < 8; i++) {
      finishPhase(s, 0, '2027-01-01')
      phases.push(s.timer.phase)
    }
    expect(phases).toEqual(['short', 'focus', 'short', 'focus', 'short', 'focus', 'long', 'focus'])
    expect(s.sessions).toHaveLength(4)
    expect(s.timer.completedRounds).toBe(0)
  })
  it('logs the length that was actually run, not one set part-way', () => {
    let s = run(emptyState(), 'control_timer', { action: 'start' }).state
    s = run(s, 'configure_timer', { focus: 50 }).state
    finishPhase(s, 0, '2027-01-01')
    expect(s.sessions[0].minutes).toBe(25)
  })
})
