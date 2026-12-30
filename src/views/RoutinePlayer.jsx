import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import { useStore } from '../store.js'
import { live, todayISO } from '../lib/util.js'
import { buildPhases, stepsFor, prepBefore, doseText, estimateMin, hasQuick } from '../lib/routines.js'
import { unlockAudio, beep, say, hush, buzz, wakeLock } from '../lib/cues.js'
import { Icon, Sheet, Segmented } from '../components/ui.jsx'
import { WeekDots, ProgressLine, routineProgress } from '../components/RoutineWeek.jsx'

// Follow a routine along: an overview, then a guided timer (holds count down on their own,
// with a "get ready" lead-in and side switches; reps are ticked off), then a summary that
// logs it toward the weekly target.

/** Exercises done: each exercise in each round counts once, when all its sets and sides are done. */
function tally(phases, done) {
  const units = new Map()
  phases.forEach((p, i) => { const k = `${p.step}:${p.round}`; units.set(k, (units.get(k) ?? true) && done.has(i)) })
  return { stepsDone: [...units.values()].filter(Boolean).length, stepsTotal: units.size }
}

const clock = s => (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s))
const sideLabel = (p, s) => [
  s.sets > 1 ? `Set ${p.set} of ${s.sets}` : null,
  p.side ? (p.side === 1 ? 'First side' : 'Other side') : s.sides === 2 && p.kind === 'reps' ? 'Each side' : null
].filter(Boolean).join(' · ')

export default function RoutinePlayer() {
  const { id } = useParams()
  const nav = useNavigate()
  const routine = useStore(s => live(s.routines).find(r => r.id === id))
  const logs = useStore(s => s.routineLogs)
  const logRoutine = useStore(s => s.logRoutine)
  const [quick, setQuick] = useState(false)
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState(null)   // { log, before } after finishing

  if (!routine) {
    return (
      <div className="page">
        <header className="top"><button className="iconbtn" aria-label="Back" onClick={() => nav('/')}><Icon name="back" /></button><h1 className="h-sm grow">Routine</h1></header>
        <p className="empty">This routine no longer exists.</p>
      </div>
    )
  }

  const finish = ({ stepsDone, stepsTotal, minutes }) => {
    const before = routineProgress(logs, routine)
    const log = logRoutine({ routineId: routine.id, name: routine.name, quick, stepsDone, stepsTotal, minutes })
    setRunning(false)
    setResult({ log, before })
  }

  if (result) return <Summary routine={routine} result={result} onDone={() => nav('/')} />
  if (running) return <Player routine={routine} quick={quick} onFinish={finish} onQuit={() => setRunning(false)} />
  return <Overview routine={routine} logs={logs} quick={quick} setQuick={setQuick}
    onStart={() => { unlockAudio(); setRunning(true) }}
    onMarkDone={() => finish({ stepsDone: null, stepsTotal: null, minutes: null })} />
}

function Overview({ routine, logs, quick, setQuick, onStart, onMarkDone }) {
  const nav = useNavigate()
  const steps = stepsFor(routine, quick)
  const p = routineProgress(logs, routine)
  return (
    <div className="page routine">
      <header className="top">
        <button className="iconbtn" aria-label="Back" onClick={() => nav(-1)}><Icon name="back" /></button>
        <h1 className="h-sm grow">{routine.name}</h1>
        <Link className="link small" to={`/routine/${routine.id}/edit`}>Edit</Link>
      </header>
      {routine.about && <p className="muted">{routine.about}</p>}
      <section className="card rw-card">
        <WeekDots days={p.days} />
        <ProgressLine p={p} perWeek={routine.perWeek} />
      </section>
      {hasQuick(routine) && (
        <Segmented value={quick ? 'quick' : 'full'} onChange={v => setQuick(v === 'quick')}
          options={[{ value: 'full', label: `Full · ~${estimateMin(routine)} min` }, { value: 'quick', label: `Quick · ~${estimateMin(routine, true)} min` }]} />
      )}
      <ol className="rt-steps">
        {steps.map((s, i) => (
          <li key={s.id} className="rt-step">
            <span className="rt-n">{i + 1}</span>
            <span className="grow">
              <b>{s.name}</b>
              <span className="rt-dose">{doseText(s)}{s.tag && <span className="rt-tag">{s.tag}</span>}</span>
              {s.cue && <span className="muted small">{s.cue}</span>}
            </span>
          </li>
        ))}
      </ol>
      {!quick && routine.rounds > 1 && <p className="small muted center">{routine.rounds} rounds, as a circuit</p>}
      {routine.tips.length > 0 && <ul className="msgs info">{routine.tips.map((t, i) => <li key={i}>{t}</li>)}</ul>}
      <div className="rt-start">
        <button className="btn primary big full" onClick={onStart}><Icon name="play" size={20} /> Start {quick ? 'quick version' : 'routine'}</button>
        <button className="link small center" onClick={() => { if (confirm(`Mark ${routine.name}${quick ? ' (quick)' : ''} as done today without the timer?`)) onMarkDone() }}>Already did it? Mark done</button>
      </div>
    </div>
  )
}

function Player({ routine, quick, onFinish, onQuit }) {
  const sound = useStore(s => s.settings?.routineSound !== false)
  const setSettings = useStore(s => s.setSettings)
  const steps = useMemo(() => stepsFor(routine, quick), [routine, quick])
  const phases = useMemo(() => buildPhases(routine, quick), [routine, quick])
  const [, render] = useReducer(x => x + 1, 0)
  const [quitting, setQuitting] = useState(false)
  const pausedForQuit = useRef(false)
  const startedAt = useRef(Date.now())
  const soundRef = useRef(sound)
  soundRef.current = sound
  const st = useRef(null)          // { i, stage: 'prep' | 'work', endsAt, left (when paused), done: Set, lastTick }

  const cue = (fn, ...a) => { if (soundRef.current) fn(...a) }

  // Announce a phase as it starts: the exercise when it's a new one, else the side or set.
  const announce = (i, prev) => {
    const p = phases[i], s = steps[p.step]
    const q = prev != null ? phases[prev] : null
    if (!q || q.step !== p.step || q.round !== p.round) {
      const round = q && p.round !== q.round ? `Round ${p.round}. ` : ''
      cue(say, `${round}${s.name}. ${doseText(s).replace(/\//g, 'per').replace('×', 'times')}`)
    } else if (p.kind === 'hold') {
      cue(say, p.side === 2 ? 'Switch sides' : `Set ${p.set}`)
    }
  }

  const entry = (i, done = new Set()) => {
    const p = phases[i]
    const prep = prepBefore(phases, i, routine)
    const now = Date.now()
    if (p.kind === 'reps') return { i, stage: 'work', endsAt: null, left: null, done }
    if (prep > 0) return { i, stage: 'prep', endsAt: now + prep * 1000, left: null, done }
    return { i, stage: 'work', endsAt: now + p.seconds * 1000, left: null, done }
  }
  const enter = (i, prev) => {
    st.current = entry(i, st.current.done)
    if (st.current.stage === 'work' && phases[i].kind === 'hold') cue(beep, 1320, 260)
    announce(i, prev)
    render()
  }
  if (!st.current) st.current = entry(0)
  useEffect(() => { announce(st.current.i, null) }, [])   // eslint-disable-line react-hooks/exhaustive-deps

  const end = () => {
    const { stepsDone, stepsTotal } = tally(phases, st.current.done)
    cue(say, stepsDone === stepsTotal ? `${routine.name} done. Nice work.` : 'Done.')
    buzz([80, 60, 80, 60, 200])
    onFinish({ stepsDone, stepsTotal, minutes: Math.max(1, Math.round((Date.now() - startedAt.current) / 60000)) })
  }
  const go = i => (i >= phases.length ? end() : enter(Math.max(0, i), st.current.i))
  const complete = () => {
    st.current.done.add(st.current.i)
    go(st.current.i + 1)
  }
  const startWork = () => {
    const p = phases[st.current.i]
    st.current = { ...st.current, stage: 'work', endsAt: Date.now() + p.seconds * 1000, left: null, lastTick: null }
    cue(beep, 1320, 260)
    buzz(120)
    render()
  }

  useEffect(() => {
    const t = setInterval(() => {
      const s = st.current
      if (!s || s.left != null || s.endsAt == null) return
      const left = s.endsAt - Date.now()
      const sec = Math.ceil(left / 1000)
      if (sec >= 1 && sec <= 3 && sec !== s.lastTick) { s.lastTick = sec; cue(beep, 880, 90) }
      if (left > 0) return render()
      if (s.stage === 'prep') startWork()
      else { cue(beep, 660, 380); buzz([150, 80, 150]); complete() }
    }, 100)
    return () => clearInterval(t)
  }, [])   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => wakeLock(), [])
  useEffect(() => () => hush(), [])

  const s = st.current
  const p = phases[s.i], step = steps[p.step]
  const paused = s.left != null
  const msLeft = paused ? s.left : s.endsAt != null ? Math.max(0, s.endsAt - Date.now()) : 0
  const secLeft = Math.ceil(msLeft / 1000)
  const total = s.stage === 'prep' ? prepBefore(phases, s.i, routine) : p.seconds
  const frac = s.endsAt != null || paused ? Math.min(1, msLeft / (total * 1000)) : 1
  const next = phases.slice(s.i + 1).find(x => x.step !== p.step || x.round !== p.round)
  const counts = tally(phases, s.done)

  // These read st.current, not this render's copy, since the interval may have moved on.
  const togglePause = () => {
    const c = st.current
    if (c.left != null) st.current = { ...c, endsAt: Date.now() + c.left, left: null }
    else if (c.endsAt != null) st.current = { ...c, left: c.endsAt - Date.now() }
    render()
  }
  const addTime = () => {
    const c = st.current
    st.current = c.left != null ? { ...c, left: c.left + 15000 } : { ...c, endsAt: c.endsAt + 15000 }
    render()
  }
  // The timer pauses while the stop sheet is open, and carries on if you keep going.
  const askQuit = () => {
    const c = st.current
    if (!c.done.size) { if (confirm('Stop this routine? Nothing is logged.')) onQuit(); return }
    pausedForQuit.current = c.left == null && c.endsAt != null
    if (pausedForQuit.current) togglePause()
    setQuitting(true)
  }
  const keepGoing = () => {
    setQuitting(false)
    if (pausedForQuit.current) togglePause()
  }

  const R = 92, C = 2 * Math.PI * R
  return (
    <div className={'page player' + (s.stage === 'prep' ? ' is-prep' : '')}>
      <header className="top">
        <button className="iconbtn" aria-label="Stop" onClick={askQuit}><Icon name="close" /></button>
        <div className="grow center pl-title">
          <b>{routine.name}{quick ? ' · quick' : ''}</b>
          <span className="muted small">Exercise {p.step + 1} of {steps.length}{!quick && routine.rounds > 1 ? ` · Round ${p.round} of ${routine.rounds}` : ''}</span>
        </div>
        <button className="iconbtn" aria-label={sound ? 'Mute cues' : 'Turn cues on'} onClick={() => setSettings({ routineSound: !sound })}><Icon name={sound ? 'sound' : 'mute'} /></button>
      </header>
      <div className="progress"><div style={{ width: `${(s.i / phases.length) * 100}%` }} /></div>

      <section className="pl-step">
        {step.tag && <span className="rt-tag">{step.tag}</span>}
        <h2 className="pl-name">{step.name}</h2>
        <p className="pl-dose">{doseText(step)}</p>
        {step.cue && <p className="muted pl-cue">{step.cue}</p>}
      </section>

      <section className="pl-timer" aria-live="polite">
        {p.kind === 'hold' ? (
          <button className="pl-ring" onClick={togglePause} aria-label={paused ? 'Resume' : 'Pause'}>
            <svg viewBox="0 0 200 200" aria-hidden="true">
              <circle cx="100" cy="100" r={R} className="pl-track" />
              <circle cx="100" cy="100" r={R} className="pl-arc" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} />
            </svg>
            <span className="pl-num">{clock(secLeft)}</span>
            <span className="pl-sub">{paused ? 'Paused' : s.stage === 'prep' ? (p.side === 2 ? 'Switch sides' : 'Get ready') : 'Hold'}</span>
          </button>
        ) : (
          <div className="pl-reps">
            <span className="pl-num">{step.reps}</span>
            <span className="pl-sub">{step.sides === 2 ? 'reps each side' : 'reps'}</span>
          </div>
        )}
        <p className="pl-side">{sideLabel(p, step)}</p>
      </section>

      <div className="pl-ctrls">
        <button className="iconbtn big" aria-label="Previous" disabled={s.i === 0} onClick={() => go(s.i - 1)}><Icon name="prev" /></button>
        {p.kind === 'reps'
          ? <button className="btn primary big grow" onClick={() => { buzz(60); complete() }}><Icon name="check" size={20} stroke={3} /> Done</button>
          : s.stage === 'prep'
            ? <button className="btn primary big grow" onClick={startWork}><Icon name="play" size={20} /> Start now</button>
            : <button className="btn big grow" onClick={togglePause}><Icon name={paused ? 'play' : 'pause'} size={20} /> {paused ? 'Resume' : 'Pause'}</button>}
        {p.kind === 'hold' && <button className="iconbtn big" aria-label="Add 15 seconds" onClick={addTime}><span className="pl-plus">+15</span></button>}
        <button className="iconbtn big" aria-label="Skip" onClick={() => go(s.i + 1)}><Icon name="next" /></button>
      </div>

      <p className="pl-next muted small center">{next ? <>Next: <b>{steps[next.step].name}</b>{next.round !== p.round ? ` (round ${next.round})` : ''}</> : 'Last one'}</p>

      {quitting && (
        <Sheet open onClose={keepGoing} title="Stop here?">
          <p>You've done {counts.stepsDone} of {counts.stepsTotal} exercises{!quick && routine.rounds > 1 ? ` (${routine.rounds} rounds)` : ''}.</p>
          <button className="btn primary full" onClick={() => { setQuitting(false); end() }}>Log what I did</button>
          <button className="btn ghost danger full" onClick={() => { setQuitting(false); onQuit() }}>Discard</button>
          <button className="btn ghost full" onClick={keepGoing}>Keep going</button>
        </Sheet>
      )}
    </div>
  )
}

function Summary({ routine, result, onDone }) {
  const logs = useStore(s => s.routineLogs)
  const p = routineProgress(logs, routine)
  const { log, before } = result
  const justMet = p.met && !before.met
  const full = log.stepsDone == null || log.stepsDone === log.stepsTotal
  return (
    <div className="page summary">
      <div className="sm-check"><Icon name="check" size={44} stroke={3} /></div>
      <h1 className="center">{routine.name} done</h1>
      <p className="muted center">
        {log.quick ? 'Quick version' : full ? 'Every exercise' : `${log.stepsDone} of ${log.stepsTotal} exercises`}
        {log.minutes ? ` · ${log.minutes} min` : ''} · {todayISO() === log.date ? 'today' : log.date}
      </p>
      <section className="card rw-card">
        <WeekDots days={p.days} />
        <ProgressLine p={p} perWeek={routine.perWeek} />
        {justMet && <p className="sm-goal"><Icon name="flame" size={18} /> Weekly target hit{p.streak > 1 ? ` · ${p.streak} weeks in a row` : ''}</p>}
        {!p.met && <p className="muted small">{routine.perWeek - p.count} more this week to hit your target.</p>}
      </section>
      <button className="btn primary big full" onClick={onDone}>Done</button>
    </div>
  )
}
