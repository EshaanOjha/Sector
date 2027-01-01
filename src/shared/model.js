// Plain functions over the app's data. No zod here: the interface imports this file.

export const MIN = 60_000

export function emptyState() {
  return {
    version: 1,
    courses: [],
    tasks: [],
    notes: {},
    sessions: [],
    timer: {
      phase: 'focus',
      running: false,
      endsAt: null,
      remainingMs: 25 * MIN,
      lengthMs: 25 * MIN,
      completedRounds: 0,
      courseId: null
    },
    timerSettings: { focus: 25, short: 5, long: 15, rounds: 4 }
  }
}

export const newId = (prefix) => `${prefix}_${crypto.randomUUID().slice(0, 8)}`

export function currentTopic(course) {
  const open = course.topics.filter((t) => !t.doneOn)
  return open.find((t) => t.id === course.currentTopicId) ?? open[0] ?? null
}

export function progress(course) {
  const total = course.topics.length
  const done = course.topics.filter((t) => t.doneOn).length
  // Floor, so 100% only ever means finished.
  return { done, total, percent: total ? Math.floor((done / total) * 100) : 0 }
}

// Turns an edited list of titles back into topics, keeping ids and done dates.
// Exact title matches win; a leftover line takes the leftover topic at the same
// position, so fixing a typo does not lose progress.
export function matchTopics(old, titles) {
  const unused = new Set(old)
  const result = titles.map((title) => {
    const hit = old.find((t) => unused.has(t) && t.title === title)
    if (hit) unused.delete(hit)
    return hit ?? null
  })
  return result.map((hit, i) => {
    if (hit) return hit
    const samePlace = old[i]
    if (titles.length === old.length && unused.has(samePlace)) {
      unused.delete(samePlace)
      return { ...samePlace, title: titles[i] }
    }
    return { id: newId('t'), title: titles[i], doneOn: null }
  })
}

export function setPhase(state, phase) {
  Object.assign(state.timer, {
    phase,
    running: false,
    endsAt: null,
    remainingMs: state.timerSettings[phase] * MIN,
    lengthMs: state.timerSettings[phase] * MIN
  })
}

export function startTimer(state, now) {
  const t = state.timer
  if (t.running) return
  t.running = true
  t.endsAt = now + t.remainingMs
}

export function pauseTimer(state, now) {
  const t = state.timer
  if (!t.running) return
  t.remainingMs = Math.max(0, t.endsAt - now)
  t.running = false
  t.endsAt = null
}

// A phase ran to zero. Finished focus is logged and its break starts by itself;
// the next focus waits for the user.
export function finishPhase(state, now, dayOfEnd) {
  const t = state.timer
  const ended = t.phase
  if (ended === 'focus') {
    state.sessions.push({
      id: newId('s'),
      date: dayOfEnd,
      minutes: Math.round(t.lengthMs / MIN),
      courseId: t.courseId
    })
    t.completedRounds += 1
    setPhase(state, t.completedRounds >= state.timerSettings.rounds ? 'long' : 'short')
    startTimer(state, now)
  } else {
    if (ended === 'long') t.completedRounds = 0
    setPhase(state, 'focus')
  }
  return ended
}
