import { useApp } from './app-context.js'
import Sector from './Sector.jsx'
import TaskList from './TaskList.jsx'

export default function Today() {
  const { state, run, today } = useApp()
  const tasks = state.tasks.filter((t) => t.date === today)
  const late = state.tasks.filter((t) => t.date < today && !t.done)

  return (
    <Sector
      n={3}
      title="Today"
      area="today"
      actions={
        <>
          {late.length > 0 && (
            <button
              onClick={() =>
                run('update_tasks', { tasks: late.map((t) => ({ id: t.id, date: today })) })
              }
            >
              bring {late.length} unfinished to today
            </button>
          )}
          {tasks.length > 0 && (
            <span>
              {tasks.filter((t) => t.done).length}/{tasks.length}
            </span>
          )}
        </>
      }
    >
      <TaskList day={today} autofocusTarget />
    </Sector>
  )
}
