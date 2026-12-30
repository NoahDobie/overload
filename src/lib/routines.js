import { live, uid, addDays } from './util.js'
import { weekStart } from './runs.js'

// Stretch / mobility / prehab routines, followed along with a guided timer (views/RoutinePlayer).
//
// A routine is { id, name, about, perWeek, rounds, prep, steps, tips, updatedAt }. Each step is
// either a timed hold or a set of reps:
//   { id, name, kind: 'hold' | 'reps', sets, sides: 1 | 2, seconds, reps, dose, tag, cue, quick }
// `dose` optionally overrides the shown prescription ("45–60 s / side"); the timer always uses
// `seconds`. `quick` marks the steps of the short version for busy days.
// A finished (or partly finished) run-through is a routine log:
//   { id, routineId, name, date, quick, stepsDone, stepsTotal, minutes, updatedAt }

export const MAX_STEPS = 40
export const SECONDS_PER_REP = 3    // for the time estimate only

const int = (v, min, max, dflt) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) && v !== '' && v != null ? Math.min(max, Math.max(min, n)) : dflt
}
const str = v => (v == null ? '' : String(v).trim())

/** Shown prescription for a step: "3 × 30 s", "30 s / side", "10 / side". */
export function doseText(step) {
  if (str(step.dose)) return str(step.dose)
  const side = step.sides === 2 ? ' / side' : ''
  const sets = step.sets > 1 ? `${step.sets} × ` : ''
  return step.kind === 'hold' ? `${sets}${step.seconds} s${side}` : `${sets}${step.reps}${side}`
}

function normalizeStep(s, i, errors) {
  const name = str(s?.name)
  if (!name) errors.push(`Step ${i + 1} has no name.`)
  const kind = s?.kind === 'hold' || s?.kind === 'reps' ? s.kind : Number(s?.seconds) > 0 ? 'hold' : 'reps'
  return {
    id: str(s?.id) || uid(),
    name,
    kind,
    sets: int(s?.sets, 1, 10, 1),
    sides: Number(s?.sides) === 2 || s?.sides === true || s?.eachSide === true ? 2 : 1,
    seconds: int(s?.seconds, 5, 600, 30),
    reps: int(s?.reps, 1, 200, 10),
    dose: str(s?.dose),
    tag: str(s?.tag),
    cue: str(s?.cue),
    quick: !!s?.quick
  }
}

/**
 * A routine from a template, a pasted file or the editor: { routine, errors }. routine is null
 * when anything is wrong. Keeps the id when there is one, so editing keeps the logs attached.
 */
export function normalizeRoutine(r) {
  const errors = []
  if (!r || typeof r !== 'object' || Array.isArray(r)) return { routine: null, errors: ['Not a routine.'] }
  const name = str(r.name)
  if (!name) errors.push('The routine needs a name.')
  const list = Array.isArray(r.steps) ? r.steps : []
  if (!list.length) errors.push('Add at least one step.')
  if (list.length > MAX_STEPS) errors.push(`At most ${MAX_STEPS} steps.`)
  const steps = list.slice(0, MAX_STEPS).map((s, i) => normalizeStep(s, i, errors))
  const ids = new Set()
  for (const s of steps) { while (ids.has(s.id)) s.id = uid(); ids.add(s.id) }
  const routine = {
    id: str(r.id) || uid(),
    name,
    about: str(r.about),
    perWeek: int(r.perWeek, 1, 7, 3),
    rounds: int(r.rounds, 1, 5, 1),
    prep: int(r.prep, 0, 30, 10),
    steps,
    tips: (Array.isArray(r.tips) ? r.tips : str(r.tips).split('\n')).map(str).filter(Boolean)
  }
  return errors.length ? { routine: null, errors } : { routine, errors: [] }
}

/** Steps for a full or quick run-through. A routine with no quick steps has no quick version. */
export const hasQuick = routine => routine.steps.some(s => s.quick)
export const stepsFor = (routine, quick) => (quick && hasQuick(routine) ? routine.steps.filter(s => s.quick) : routine.steps)

/**
 * The run-through as a flat list of phases, one per thing to do: every set and side of a hold
 * is its own timed phase; a set of reps is one phase, ticked off when done.
 * Each phase: { step (index into stepsFor), round, set, side (0 | 1 | 2), kind, seconds }.
 * The quick version is one round.
 */
export function buildPhases(routine, quick = false) {
  const steps = stepsFor(routine, quick)
  const rounds = quick ? 1 : routine.rounds
  const out = []
  for (let round = 1; round <= rounds; round++) {
    steps.forEach((s, step) => {
      for (let set = 1; set <= s.sets; set++) {
        if (s.kind === 'hold') {
          for (const side of s.sides === 2 ? [1, 2] : [0]) out.push({ step, round, set, side, kind: 'hold', seconds: s.seconds })
        } else {
          out.push({ step, round, set, side: 0, kind: 'reps', seconds: 0 })
        }
      }
    })
  }
  return out
}

/** Seconds of "get ready" before a phase: the routine's prep for a new exercise, 5 to switch sides or sets. */
export function prepBefore(phases, i, routine) {
  const p = phases[i]
  if (p?.kind !== 'hold') return 0
  const prev = phases[i - 1]
  return prev && prev.step === p.step && prev.round === p.round ? Math.min(5, routine.prep || 5) : routine.prep
}

/** Rough length in minutes, for the start screen. */
export function estimateMin(routine, quick = false) {
  const steps = stepsFor(routine, quick)
  const phases = buildPhases(routine, quick)
  let sec = 0
  phases.forEach((p, i) => {
    const s = steps[p.step]
    sec += p.kind === 'hold' ? p.seconds + prepBefore(phases, i, routine) : s.reps * s.sides * SECONDS_PER_REP + 5
  })
  return Math.max(1, Math.round(sec / 60))
}

/** Live logs of one routine. */
const logsOf = (logs, id) => live(logs).filter(l => l.routineId === id)

/** This Mon–Sun week for a routine: { days: [7 × { date, done, quick }], count, doneToday }. */
export function routineWeek(logs, routine, iso) {
  const mon = weekStart(iso)
  const mine = logsOf(logs, routine.id)
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(mon, i)
    const that = mine.filter(l => l.date === date)
    return { date, done: that.length > 0, quick: that.length > 0 && that.every(l => l.quick), future: date > iso }
  })
  return { days, count: days.filter(d => d.done).length, doneToday: mine.some(l => l.date === iso) }
}

/**
 * Weeks in a row the routine hit its weekly target. This week counts once it is hit; until
 * then the streak is the run up to last week, so it doesn't drop to 0 on a Monday.
 */
export function weekStreak(logs, routine, iso) {
  const dates = new Set(logsOf(logs, routine.id).map(l => l.date))
  const hit = mon => Array.from({ length: 7 }, (_, i) => addDays(mon, i)).filter(d => dates.has(d)).length >= routine.perWeek
  let mon = weekStart(iso)
  let n = 0
  if (hit(mon)) n = 1
  for (let k = 0; k < 520; k++) {
    mon = addDays(mon, -7)
    if (!hit(mon)) break
    n++
  }
  return n
}
