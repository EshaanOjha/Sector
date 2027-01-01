export default function Sector({ n, title, area, actions, children }) {
  return (
    <section className={`sector ${area}`} data-sector={n} tabIndex={-1} aria-label={title}>
      <header>
        <span className="n">{n}</span>
        <h2>{title}</h2>
        <div className="actions">{actions}</div>
      </header>
      {children}
    </section>
  )
}

const CELLS = 20

export function Progress({ done, total, label }) {
  // Floor, but show one cell as soon as anything is done.
  const filled = done ? Math.max(1, Math.floor((done / total) * CELLS)) : 0
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuenow={done} aria-valuemin={0} aria-valuemax={total}>
      {Array.from({ length: CELLS }, (_, i) => (
        <i key={i} className={i < filled ? 'on' : ''} />
      ))}
    </div>
  )
}
