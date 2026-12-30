import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore, unitOf, runUnitOf, sessionName } from '../store.js'
import { live, fmtDate, fmtNum, byDate } from '../lib/util.js'
import { exKey } from '../lib/progression.js'
import { runName, programRuns, fmtDist, typeLabel } from '../lib/runs.js'
import Heatmap from '../components/Heatmap.jsx'
import { Icon, Segmented } from '../components/ui.jsx'

function SessionRow({ s, dayName, unit }) {
  const [open, setOpen] = useState(false)
  const del = useStore(x => x.deleteSession)
  const sets = s.entries.reduce((n, e) => n + e.sets.filter(x => x.done).length, 0)
  return (
    <li className="lrow">
      <button className="lrow-h" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>
          <b>{dayName}</b>{s.deload && <span className="badge deload sm">Deload</span>}
          <br /><span className="muted small">{fmtDate(s.date, true)} · {sets} sets{s.durationMin ? ` · ${s.durationMin} min` : ''}{s.location ? ` · ${s.location}` : ''}</span>
        </span>
        <Icon name="chev" size={16} />
      </button>
      {open && (
        <div className="lrow-b">
          {s.entries.map((e, i) => (
            <p key={i} className="small">
              <Link className="link" to={`/exercise/${encodeURIComponent(exKey(e.name))}`}>{e.name}</Link>{' '}
              <span className="muted">{e.sets.filter(x => x.done).map(x => `${fmtNum(x.w)}×${x.r}`).join(', ') || '—'} {unit}</span>
            </p>
          ))}
          <div className="row gap">
            <Link className="btn ghost small" to={`/session/${s.id}`}>Edit</Link>
            <button className="btn ghost danger small" onClick={() => { if (confirm('Delete this session?')) del(s.id) }}><Icon name="trash" size={14} /> Delete</button>
          </div>
        </div>
      )}
    </li>
  )
}

export default function History() {
  const S = useStore()
  const [tab, setTab] = useState('lifts')
  const unit = unitOf(S)
  const sessions = live(S.sessions).sort(byDate).reverse()
  const runs = live(S.runs).sort(byDate).reverse()
  const { plan } = programRuns(S.program)
  const deleteRun = S.deleteRun
  const routineLogs = live(S.routineLogs).sort(byDate).reverse()
  const showRoutines = routineLogs.length > 0 || live(S.routines).length > 0

  const exercises = new Map()
  for (const s of sessions) for (const e of s.entries) if (!exercises.has(exKey(e.name))) exercises.set(exKey(e.name), e.name)

  return (
    <div className="page">
      <header className="top"><h1>History</h1></header>
      <section className="card">
        <Heatmap sessions={S.sessions} runs={S.runs} routineLogs={S.routineLogs} block={S.program?.block} blockStart={S.settings?.blockStart} />
      </section>

      <Segmented value={tab} onChange={setTab} options={[{ value: 'lifts', label: 'Sessions' }, { value: 'ex', label: 'Exercises' }, { value: 'runs', label: 'Cardio' }, ...(showRoutines ? [{ value: 'routines', label: 'Routines' }] : [])]} />

      {tab === 'lifts' && (sessions.length
        ? <ul className="list card">{sessions.map(s => <SessionRow key={s.id} s={s} dayName={sessionName(S, s)} unit={unit} />)}</ul>
        : <p className="empty">No workouts logged yet.</p>)}

      {tab === 'ex' && (exercises.size
        ? <ul className="list card">{[...exercises].sort((a, b) => a[1].localeCompare(b[1])).map(([k, name]) => (
          <li key={k} className="lrow"><Link className="lrow-h" to={`/exercise/${encodeURIComponent(k)}`}><b>{name}</b><Icon name="chev" size={16} /></Link></li>
        ))}</ul>
        : <p className="empty">No exercises logged yet.</p>)}

      {tab === 'runs' && (runs.length
        ? <ul className="list card">{runs.map(r => (
          <li key={r.id} className="lrow">
            <div className="lrow-h">
              <span><b>{runName(r, plan)}</b>{!r.planId && <span className="badge sm">Extra</span>}<br />
                <span className="muted small">{fmtDate(r.date, true)}{runName(r, plan) !== typeLabel(r.type) ? ` · ${typeLabel(r.type)}` : ''}{r.km != null ? ` · ${fmtDist(r.km, runUnitOf(S))}` : ''}{r.minutes != null ? ` · ${fmtNum(r.minutes)} min` : ''}{r.notes ? ` · ${r.notes}` : ''}</span></span>
              <button className="iconbtn" aria-label="Delete cardio session" onClick={() => { if (confirm('Delete this session?')) deleteRun(r.id) }}><Icon name="trash" size={16} /></button>
            </div>
          </li>
        ))}</ul>
        : <p className="empty">No cardio logged yet.</p>)}

      {tab === 'routines' && (routineLogs.length
        ? <ul className="list card">{routineLogs.map(l => (
          <li key={l.id} className="lrow">
            <div className="lrow-h">
              <span><b>{live(S.routines).find(r => r.id === l.routineId)?.name || l.name}</b>{l.quick && <span className="badge sm">Quick</span>}<br />
                <span className="muted small">{fmtDate(l.date, true)}{l.stepsTotal && l.stepsDone < l.stepsTotal ? ` · ${l.stepsDone} of ${l.stepsTotal} exercises` : ''}{l.minutes ? ` · ${l.minutes} min` : ''}</span></span>
              <button className="iconbtn" aria-label="Delete routine log" onClick={() => { if (confirm('Delete this entry?')) S.deleteRoutineLog(l.id) }}><Icon name="trash" size={16} /></button>
            </div>
          </li>
        ))}</ul>
        : <p className="empty">No routines logged yet.</p>)}
    </div>
  )
}
