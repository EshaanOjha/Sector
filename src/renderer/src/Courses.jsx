import { useState } from 'react'
import { currentTopic, progress } from '../../shared/model.js'
import { useApp } from './app-context.js'
import Sector, { Progress } from './Sector.jsx'

const STARTERS = [
  {
    name: 'CMU 15-213 / CS:APP',
    url: 'https://www.cs.cmu.edu/~213/',
    topics: [
      'A Tour of Computer Systems',
      'Representing and Manipulating Information',
      'Machine-Level Representation of Programs',
      'Processor Architecture',
      'Optimizing Program Performance',
      'The Memory Hierarchy',
      'Linking',
      'Exceptional Control Flow',
      'Virtual Memory',
      'System-Level I/O',
      'Network Programming',
      'Concurrent Programming'
    ]
  },
  { name: 'OST2 Architecture 1001', url: 'https://ost2.fyi/Arch1001', topics: [] }
]

const lines = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean)

export default function Courses({ openId }) {
  const { state, openCourse } = useApp()
  const [form, setForm] = useState(null) // null | 'new' | course id being edited
  const course = state.courses.find((c) => c.id === openId)

  if (form === 'new' || (course && form === course.id))
    return (
      <CourseForm
        key={form}
        course={form === 'new' ? null : course}
        onDone={(id) => {
          setForm(null)
          if (id !== undefined) openCourse(id)
        }}
      />
    )
  if (course) return <CourseDetail course={course} onEdit={() => setForm(course.id)} />
  return <CourseList onNew={() => setForm('new')} />
}

function CourseList({ onNew }) {
  const { state, run, openCourse } = useApp()
  const order = { active: 0, paused: 1, done: 2 }
  const courses = [...state.courses].sort((a, b) => order[a.status] - order[b.status])

  return (
    <Sector n={1} title="Courses" area="courses" actions={<button onClick={onNew}>add course</button>}>
      <div className="scroll">
        {courses.map((c) => {
          const p = progress(c)
          const topic = currentTopic(c)
          return (
            <button key={c.id} className={`course ${c.status}`} onClick={() => openCourse(c.id)}>
              <span className="name">{c.name}</span>
              <span className="pct">{c.status === 'active' ? `${p.percent}%` : c.status}</span>
              <Progress {...p} label={`${c.name} progress`} />
              <span className="topic">
                {topic ? topic.title : p.total ? 'All topics done' : 'No topics yet'}
              </span>
            </button>
          )
        })}
        {!courses.length && (
          <div className="empty">
            <p>Add a course with its syllabus to track how far you are. Or start with one of these:</p>
            {STARTERS.map((s) => (
              <button key={s.name} className="boxed" onClick={() => run('create_course', s)}>
                {s.name}
              </button>
            ))}
          </div>
        )}
      </div>
    </Sector>
  )
}

function CourseDetail({ course, onEdit }) {
  const { run, openCourse } = useApp()
  const p = progress(course)
  const now = currentTopic(course)
  const update = (topic, fields) =>
    run('update_topics', { courseId: course.id, topics: [{ id: topic.id, ...fields }] })

  return (
    <Sector
      n={1}
      title={course.name}
      area="courses"
      actions={
        <>
          {course.url && (
            <a href={course.url} target="_blank" rel="noreferrer">
              open site
            </a>
          )}
          <button onClick={onEdit}>edit</button>
          <button onClick={() => openCourse(null)}>back</button>
        </>
      }
    >
      <div className="summary">
        <Progress {...p} label="Course progress" />
        <span className="pct">
          {p.done}/{p.total} &nbsp;{p.percent}%
        </span>
        <p>
          {now ? (
            <>
              <span className="dim">Now</span> {now.title}
            </>
          ) : p.total ? (
            'All topics done.'
          ) : (
            'No topics yet. Choose edit and paste the syllabus, one topic per line.'
          )}
        </p>
      </div>
      <ul className="scroll list">
        {course.topics.map((t) => (
          <li key={t.id} className={t.doneOn ? 'done' : t.id === now?.id ? 'now' : ''}>
            <input
              type="checkbox"
              checked={Boolean(t.doneOn)}
              aria-label={`${t.title} done`}
              onChange={(e) => update(t, { done: e.target.checked })}
            />
            <button
              className="text"
              disabled={Boolean(t.doneOn)}
              title={t.doneOn ? `Done ${t.doneOn}` : 'Make this the current topic'}
              onClick={() => run('update_course', { courseId: course.id, currentTopicId: t.id })}
            >
              {t.title}
            </button>
          </li>
        ))}
      </ul>
    </Sector>
  )
}

function CourseForm({ course, onDone }) {
  const { run } = useApp()
  const [name, setName] = useState(course?.name ?? '')
  const [url, setUrl] = useState(course?.url ?? '')
  const [status, setStatus] = useState(course?.status ?? 'active')
  const [topics, setTopics] = useState(course?.topics.map((t) => t.title).join('\n') ?? '')
  const [confirming, setConfirming] = useState(false)

  async function save(event) {
    event.preventDefault()
    if (!course) {
      const made = await run('create_course', { name, url, topics: lines(topics) })
      if (made) onDone(made.courseId)
      return
    }
    const courseId = course.id
    if (!(await run('update_course', { courseId, name, url, status }))) return
    if (await run('set_syllabus', { courseId, topics: lines(topics) })) onDone()
  }

  async function remove() {
    if (!confirming) return setConfirming(true)
    if (await run('delete_course', { courseId: course.id })) onDone(null)
  }

  return (
    <Sector n={1} title={course ? 'Edit course' : 'New course'} area="courses">
      <form className="course-form" onSubmit={save}>
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus required maxLength={120} />
        </label>
        <label>
          Link
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
        </label>
        <label className="grow">
          Syllabus, one topic per line
          <textarea value={topics} onChange={(e) => setTopics(e.target.value)} />
        </label>
        <div className="row">
          <button className="boxed primary">{course ? 'Save' : 'Add course'}</button>
          <button type="button" className="boxed" onClick={() => onDone()}>
            Cancel
          </button>
          {course && (
            <>
              <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="done">Done</option>
              </select>
              <button type="button" className="boxed danger" onClick={remove} onBlur={() => setConfirming(false)}>
                {confirming ? 'Really delete?' : 'Delete'}
              </button>
            </>
          )}
        </div>
      </form>
    </Sector>
  )
}
