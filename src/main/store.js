import { runCommand } from '../shared/commands.js'
import { toDay } from '../shared/dates.js'
import { emptyState, finishPhase, pauseTimer, setPhase } from '../shared/model.js'
import { stateSchema } from '../shared/schema.js'
import { readJson, writeJson } from './files.js'

const SAVE_DELAY = 400

// Owns the app's data: runs commands, saves to disk, and keeps the timer going
// even when no window is open.
export class Store {
  constructor({ path, onChange, onPhaseEnd, openView, onDamaged }) {
    Object.assign(this, { path, onChange, onPhaseEnd, openView })
    this.state = readJson(path, (v) => stateSchema.parse(v), onDamaged) ?? emptyState()
    // Still marked as running means the app died mid-phase. That time is unknown,
    // so start the phase over rather than log it.
    if (this.state.timer.running) setPhase(this.state, this.state.timer.phase)
    this.userEdits = 0
  }

  run(name, input, by = 'user') {
    const ctx = { now: new Date(), openView: this.openView }
    const { state, result, edits } = runCommand(this.state, name, input, ctx)
    if (edits && by === 'user') this.userEdits += 1
    this.commit(state)
    return result
  }

  // Puts courses, tasks and notes back. Focus history and the timer carry on.
  restoreContent({ courses, tasks, notes }) {
    this.commit({ ...this.state, courses, tasks, notes })
  }

  replaceAll(value) {
    const state = stateSchema.parse(value)
    setPhase(state, 'focus')
    this.userEdits += 1
    this.commit(state)
  }

  commit(state) {
    this.state = state
    this.armTimer()
    this.saveSoon()
    this.onChange(state)
  }

  armTimer() {
    clearTimeout(this.phaseTimeout)
    const { running, endsAt } = this.state.timer
    if (!running) return
    this.phaseTimeout = setTimeout(() => this.endPhase(), Math.max(0, endsAt - Date.now()))
  }

  endPhase() {
    const state = structuredClone(this.state)
    // endsAt, not now: after the computer sleeps this can fire late.
    const ended = finishPhase(state, Date.now(), toDay(new Date(state.timer.endsAt)))
    this.commit(state)
    this.onPhaseEnd(ended, state)
  }

  saveSoon() {
    clearTimeout(this.saveTimeout)
    this.saveTimeout = setTimeout(() => this.save(), SAVE_DELAY)
  }

  save() {
    clearTimeout(this.saveTimeout)
    writeJson(this.path, this.state)
  }

  close() {
    clearTimeout(this.phaseTimeout)
    pauseTimer(this.state, Date.now())
    this.save()
  }
}
