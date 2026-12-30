import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useStore, unitOf, runUnitOf, blockOf, targetFor } from '../store.js'
import { nextDayIndex, dayNumber } from '../lib/rotation.js'
import { runsForWeek, programRuns, runTarget, runName, toDist, fromDist, fmtDist, shortDist, shortTime, CARDIO_TYPES, cardioType, typeLabel } from '../lib/runs.js'
import { normalizeBlock } from '../lib/block.js'
import { avg7, weeklyChange, sortedWeights } from '../lib/bodyweight.js'
import { todayISO, fmtDate, fmtNum, live } from '../lib/util.js'
import { WeekDots, ProgressLine, routineProgress } from '../components/RoutineWeek.jsx'
import { Icon, Sheet } from '../components/ui.jsx'

export const fmtReps = reps => (reps.every(r => r === reps[0]) ? `${reps.length}×${reps[0]}` : reps.join('/'))

function BlockBadge({ pos }) {
  if (!pos.enabled) return null
  return (
    <span className={'badge' + (pos.isDeload ? ' deload' : '')}>
      {pos.isDeload ? 'Deload week' : `Block ${pos.block} · Week ${pos.week}/${pos.length}`}
    </span>
  )
}

const planText = (t, unit) => [t.km != null && fmtDist(t.km, unit), t.min && `${t.min} min`, t.notes].filter(Boolean).join(' · ')

/**
 * Log a cardio session, or change/undo a logged one. `item` is the planned session it is for;
 * without one it's an unplanned extra, so its type and name are asked for here.
 */
function CardioSheet({ item, target, existing, unit, onClose }) {
  const logRun = useStore(s => s.logRun)
  const deleteRun = useStore(s => s.deleteRun)
  const planned = !!item
  const [type, setType] = useState(cardioType(existing?.type ?? item?.type))
  const [name, setName] = useState(planned ? item.name : existing?.name && existing.name !== typeLabel(existing.type) ? existing.name : '')
  const [dist, setDist] = useState(existing?.km != null ? String(toDist(existing.km, unit) ?? '') : '')
  // Time as hours + minutes; stored as total minutes.
  const [hrs, setHrs] = useState(existing?.minutes >= 60 ? String(Math.floor(existing.minutes / 60)) : '')
  const [mins, setMins] = useState(existing?.minutes != null ? String(Math.round(existing.minutes % 60)) : '')
  const digits = v => v.replace(/[^0-9]/g, '')
  const [notes, setNotes] = useState(existing?.notes ?? '')
  const [date, setDate] = useState(existing?.date ?? todayISO())
  const minutes = hrs === '' && mins === '' ? null : Number(hrs || 0) * 60 + Number(mins || 0)
  const ok = Number(dist) > 0 || minutes > 0
  const save = e => {
    e.preventDefault()
    if (!ok) return
    logRun({
      id: existing?.id, planId: planned ? item.id : null, type,
      name: planned ? item.name : name.trim() || typeLabel(type),
      date, km: fromDist(dist, unit), minutes, notes
    })
    onClose()
  }
  const plan = target ? planText(target, unit) : ''
  return (
    <Sheet open onClose={onClose} title={planned ? item.name : existing ? 'Cardio session' : 'Add cardio'}>
      {plan && <p className="muted small">Plan: {plan}</p>}
      {!planned && <p className="muted small">An extra session this week, on top of your plan.</p>}
      <form className="form-grid" onSubmit={save}>
        {!planned && <>
          <label>Type
            <select value={type} onChange={e => setType(e.target.value)}>
              {CARDIO_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </label>
          <label>Name<input value={name} onChange={e => setName(e.target.value)} placeholder={typeLabel(type)} /></label>
        </>}
        <label>Distance ({unit})<input autoFocus={planned} inputMode="decimal" value={dist} onChange={e => setDist(e.target.value.replace(',', '.'))} placeholder={target?.km != null ? `plan ${fmtNum(toDist(target.km, unit))}` : 'optional'} /></label>
        <div className="fld">Time
          <div className="row time-in">
            <input inputMode="numeric" aria-label="Hours" value={hrs} onChange={e => setHrs(digits(e.target.value))} placeholder="0" /><span>h</span>
            <input inputMode="numeric" aria-label="Minutes" value={mins} onChange={e => setMins(digits(e.target.value))} placeholder={target?.min ? String(target.min % 60).padStart(2, '0') : '00'} /><span>m</span>
          </div>
        </div>
        <label className="span2">Date<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
        <label className="span2">Notes<input value={notes} onChange={e => setNotes(e.target.value)} placeholder="optional, e.g. felt easy, hilly" /></label>
        <p className="small muted span2">Enter a distance, a time or both.</p>
        <div className="row gap span2">
          {existing && <button type="button" className="btn ghost danger" onClick={() => { deleteRun(existing.id); onClose() }}>{planned ? 'Undo' : 'Delete'}</button>}
          <button className="btn primary grow" disabled={!ok}>{existing ? 'Save' : planned ? 'Mark done' : 'Add'}</button>
        </div>
      </form>
    </Sheet>
  )
}

const doneText = (r, unit) => [shortDist(r.km, unit), shortTime(r.minutes)].filter(Boolean).join(' · ') || 'Done'

function CardioCard({ S, pos }) {
  const [open, setOpen] = useState(null)   // { planId } | { extraId } | { add: true }
  const { enabled, plan } = programRuns(S.program)
  if (!S.program || !enabled) return null
  const factor = normalizeBlock(S.program.block).runDeloadFactor
  const week = runsForWeek(S.runs, todayISO(), plan)
  const unit = runUnitOf(S)
  const item = open?.planId && plan.find(p => p.id === open.planId)
  const extra = open?.extraId && week.extra.find(r => r.id === open.extraId)
  const total = [week.km ? fmtDist(week.km, unit) : null, !week.km && week.minutes ? shortTime(week.minutes) : null].filter(Boolean)
  return (
    <section className="card">
      <div className="card-h">
        <h2><Icon name="cardio" size={18} /> Cardio this week</h2>
        <span className="row gap-s">
          <span className={'count' + (plan.length && week.count >= plan.length ? ' full' : '')}>
            {[plan.length ? `${week.count}/${plan.length}` : week.extra.length ? `${week.extra.length} done` : null, total[0]].filter(Boolean).join(' · ')}
          </span>
          <button className="iconbtn add-btn" aria-label="Add cardio session" onClick={() => setOpen({ add: true })}><Icon name="plus" size={18} stroke={2.5} /></button>
        </span>
      </div>
      {(plan.length > 0 || week.extra.length > 0) && (
        <div className="runs">
          {plan.map(p => {
            const r = week.done[p.id]
            const t = runTarget(p, pos.isDeload, factor)
            return (
              <button key={p.id} className={'run-pill' + (r ? ' done' : '')} onClick={() => setOpen({ planId: p.id })}>
                <span className="run-check">{r ? <Icon name="check" size={16} stroke={3} /> : null}</span>
                <span className="run-l">{p.name}</span>
                <span className="run-s">{r ? doneText(r, unit) : shortDist(t.km, unit) || shortTime(t.min)}</span>
              </button>
            )
          })}
          {week.extra.map(r => (
            <button key={r.id} className="run-pill done extra" onClick={() => setOpen({ extraId: r.id })}>
              <span className="run-check"><Icon name="plus" size={14} stroke={3} /></span>
              <span className="run-l">{runName(r, plan)}</span>
              <span className="run-s">{doneText(r, unit)}</span>
            </button>
          ))}
        </div>
      )}
      {!plan.length && !week.extra.length && <p className="muted small">Nothing planned. Tap + to log a session.</p>}
      {pos.isDeload && plan.length > 0 && <p className="muted small">Deload week: planned cardio at {Math.round(factor * 100)}%, keep it easy.</p>}
      {item && <CardioSheet item={item} target={runTarget(item, pos.isDeload, factor)} existing={week.done[item.id]} unit={unit} onClose={() => setOpen(null)} />}
      {extra && <CardioSheet existing={extra} unit={unit} onClose={() => setOpen(null)} />}
      {open?.add && <CardioSheet unit={unit} onClose={() => setOpen(null)} />}
    </section>
  )
}

// Routines: tick one off for today, or open it to follow along with the timer.
function RoutinesCard({ S }) {
  const nav = useNavigate()
  const logRoutine = useStore(s => s.logRoutine)
  const deleteRoutineLog = useStore(s => s.deleteRoutineLog)
  const routines = live(S.routines)
  if (!routines.length) return null
  const today = todayISO()
  const toggle = (r, p) => {
    if (!p.doneToday) return logRoutine({ routineId: r.id, name: r.name })
    if (!confirm(`Untick ${r.name} for today?`)) return
    live(S.routineLogs).filter(l => l.routineId === r.id && l.date === today).forEach(l => deleteRoutineLog(l.id))
  }
  return (
    <section className="card">
      <div className="card-h"><h2><Icon name="stretch" size={18} /> Routines</h2></div>
      <ul className="rt-list">
        {routines.map(r => {
          const p = routineProgress(S.routineLogs, r, today)
          return (
            <li key={r.id} className={'rt-row' + (p.doneToday ? ' done' : '')}>
              <button className="rt-check" aria-label={p.doneToday ? `Untick ${r.name}` : `Mark ${r.name} done today`} aria-pressed={p.doneToday} onClick={() => toggle(r, p)}>
                {p.doneToday && <Icon name="check" size={18} stroke={3} />}
              </button>
              <button className="rt-main" onClick={() => nav(`/routine/${r.id}`)}>
                <b>{r.name}</b>
                <WeekDots days={p.days} />
                <ProgressLine p={p} perWeek={r.perWeek} />
              </button>
              <button className="iconbtn rt-play" aria-label={`Start ${r.name}`} onClick={() => nav(`/routine/${r.id}`)}><Icon name="play" /></button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function WeightCard({ S }) {
  const addWeight = useStore(s => s.addWeight)
  const unit = unitOf(S)
  const today = todayISO()
  const todays = sortedWeights(S.bodyweight).find(e => e.date === today)
  const [v, setV] = useState('')
  const avg = avg7(S.bodyweight, today)
  const ch = weeklyChange(S.bodyweight, today)
  const save = e => {
    e.preventDefault()
    const n = Number(v)
    if (n > 0) { addWeight(n); setV('') }
  }
  return (
    <section className="card">
      <div className="card-h">
        <h2>Bodyweight</h2>
        <Link to="/body" className="link small">Trend <Icon name="chev" size={14} /></Link>
      </div>
      <form className="row gap" onSubmit={save}>
        <input className="grow" inputMode="decimal" placeholder={todays ? `Today: ${todays.weight} ${unit}` : `Today's weight (${unit})`} value={v} onChange={e => setV(e.target.value)} />
        <button className="btn primary" disabled={!(Number(v) > 0)}>{todays ? 'Update' : 'Log'}</button>
      </form>
      {avg != null && <p className="muted small">7-day avg {fmtNum(avg)} {unit}{ch != null ? ` · ${ch >= 0 ? '+' : ''}${fmtNum(ch)} vs last week` : ''}</p>}
    </section>
  )
}

export default function Today() {
  const S = useStore()
  const nav = useNavigate()
  const start = useStore(s => s.startWorkout)
  const pos = blockOf(S)
  const days = S.program?.days || []
  const next = nextDayIndex(days, S.sessions)
  const [pick, setPick] = useState(null)
  const idx = pick ?? next
  const day = days[idx]
  const unit = unitOf(S)
  const twoWeeks = new Set(days.map(d => d.week)).size > 1

  const begin = () => {
    if (S.active && S.active.dayId !== day.id && !confirm('Discard the workout in progress and start this one?')) return
    if (!S.active || S.active.dayId !== day.id) start(day.id)
    nav('/workout')
  }

  return (
    <div className="page">
      <header className="top">
        <div>
          <p className="eyebrow">{fmtDate(todayISO())}</p>
          <h1>Today</h1>
        </div>
        <BlockBadge pos={pos} />
      </header>

      {!S.program ? (
        <section className="card hero empty-hero">
          <h2>No program yet</h2>
          <p className="muted">Start from a template (Push/Pull/Legs, Upper/Lower or Full body) and make it yours, or import a spreadsheet in Settings.</p>
          <Link className="btn primary" to="/program">Build a program</Link>
        </section>
      ) : (
        <>
          {S.active && (
            <button className="resume" onClick={() => nav('/workout')}>
              <span>Workout in progress: <b>{days.find(d => d.id === S.active.dayId)?.name}</b></span>
              <span className="link">Resume <Icon name="chev" size={14} /></span>
            </button>
          )}
          <section className={'card hero' + (pos.isDeload ? ' is-deload' : '')}>
            <p className="eyebrow">{idx === next ? 'Up next' : 'Picked'}{twoWeeks ? ` · Week ${day.week}` : ''} · Day {dayNumber(days, idx)}{day.location ? ` · ${day.location}` : ''}</p>
            <h2 className="hero-title">{day.name}</h2>
            <ul className="preview">
              {day.exercises.map(ex => {
                const t = targetFor(S, ex, pos.isDeload, day.location)
                return (
                  <li key={ex.id}>
                    <span className="pv-name">{ex.name}</span>
                    <span className={'pv-t k-' + t.kind}>{t.weight ? `${fmtNum(t.weight)} ${unit} · ` : ''}{fmtReps(t.reps)}{t.kind === 'up' ? ' ↑' : t.kind === 'deload' ? ' ↓' : ''}</span>
                  </li>
                )
              })}
            </ul>
            <button className="btn primary big" onClick={begin}>{S.active?.dayId === day.id ? 'Resume workout' : 'Start workout'}</button>
          </section>

          <div className="chips-wrap">
            {[...new Set(days.map(d => d.week))].map(w => {
              const ds = days.map((d, i) => [d, i]).filter(([d]) => d.week === w)
              return (
                <div key={w} className="chips">
                  {twoWeeks && <span className="chips-l">{w}</span>}
                  {ds.map(([d, i]) => (
                    <button key={d.id} className={'chip' + (i === idx ? ' on' : '') + (i === next ? ' next' : '')} onClick={() => setPick(i === next ? null : i)}>{d.name}</button>
                  ))}
                </div>
              )
            })}
          </div>
        </>
      )}

      <CardioCard S={S} pos={pos} />
      <RoutinesCard S={S} />
      <WeightCard S={S} />
    </div>
  )
}
