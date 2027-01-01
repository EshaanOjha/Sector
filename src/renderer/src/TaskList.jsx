import { useState } from 'react'
import { useApp } from './app-context.js'

// The tasks of one day. Sector 3 and the day pages both use it.
export default function TaskList({ day, autofocusTarget }) {
  const { state, run } = useApp()
  const [draft, setDraft] = useState('')
  const tasks = state.tasks.filter((t) => t.date === day)

  async function add(event) {
    event.preventDefault()
    if (!draft.trim()) return
    if (await run('add_tasks', { tasks: [{ title: draft, date: day }] })) setDraft('')
  }

  return (
    <div className="tasks">
      <ul className="scroll list">
        {tasks.map((t) => (
          <Task key={t.id} task={t} />
        ))}
        {!tasks.length && <li className="dim">No tasks for this day yet.</li>}
      </ul>
      <form onSubmit={add}>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add a task, then press Enter"
          aria-label="New task"
          maxLength={300}
          data-autofocus={autofocusTarget || undefined}
        />
      </form>
    </div>
  )
}

function Task({ task }) {
  const { run } = useApp()
  const [title, setTitle] = useState(null) // text while editing, else null
  const update = (fields) => run('update_tasks', { tasks: [{ id: task.id, ...fields }] })

  function commit() {
    if (title === null) return
    if (title.trim() && title.trim() !== task.title) update({ title })
    setTitle(null)
  }

  return (
    <li className={task.done ? 'done' : ''}>
      <input
        type="checkbox"
        checked={task.done}
        aria-label={`${task.title} done`}
        onChange={(e) => update({ done: e.target.checked })}
      />
      {title === null ? (
        <button className="text" title="Edit" onClick={() => setTitle(task.title)}>
          {task.title}
        </button>
      ) : (
        <input
          className="inline"
          value={title}
          autoFocus
          maxLength={300}
          aria-label="Edit task"
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit()
            if (e.key === 'Escape') {
              e.stopPropagation()
              setTitle(null)
            }
          }}
        />
      )}
      <button
        className="remove"
        aria-label={`Delete ${task.title}`}
        onClick={() => run('delete_tasks', { taskIds: [task.id] })}
      >
        x
      </button>
    </li>
  )
}
