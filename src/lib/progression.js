// What to lift next: double progression, derived purely from the log.
//
// Ported in spirit from openGym's lib/progression.js: nothing is stored, the next target is
// recomputed from history every time, so fixing a mistyped set immediately fixes the next
// prescription. Reading a session honestly:
//   · a set checked off with at least repMax reps → hit
//   · fewer reps, unchecked, or fewer sets than prescribed → not a hit
// so a session that fell apart can never advance the load. Planned deload sessions are
// skipped entirely: a light week says nothing about what you can lift.

import { live, byDate } from './util.js'
import { locKey } from './locations.js'

export const DELOAD_FACTOR = 0.9
export const DELOAD_AFTER = 2

export const exKey = name => String(name || '').trim().toLowerCase().replace(/\s+/g, ' ')

/**
 * Completed appearances of an exercise, oldest first: [{ date, sets: [{ w, r }], deload, location }].
 * With `location`, only sessions done there (or with no location recorded) count.
 */
export function historyFor(sessions, name, { includeDeload = false, location = null } = {}) {
  const key = exKey(name)
  const here = locKey(location)
  const out = []
  for (const s of live(sessions).sort(byDate)) {
    if (s.deload && !includeDeload) continue
    if (here && s.location && locKey(s.location) !== here) continue
    for (const e of s.entries || []) {
      if (exKey(e.name) !== key) continue
      const sets = (e.sets || []).filter(x => x.done).map(x => ({ w: Number(x.w) || 0, r: Number(x.r) || 0 }))
      if (sets.length) out.push({ date: s.date, sets, deload: !!s.deload, location: s.location || null })
    }
  }
  return out
}

export const topWeight = h => Math.max(...h.sets.map(s => s.w))

export const roundTo = (w, step) => (step > 0 ? Math.round(w / step) * step : Math.round(w * 10) / 10)

/** Every prescribed set done at ≥ repMax, at (at least) weight w. */
const isHit = (h, ex, w) => {
  const work = h.sets.filter(s => s.w >= w)
  return work.length >= ex.sets && work.slice(0, ex.sets).every(s => s.r >= ex.repMax)
}

/** Every set short of repMin, with the top set at weight w. */
const isMiss = (h, ex, w) => topWeight(h) === w && h.sets.every(s => s.r < ex.repMin)

/**
 * One more rep in total, working across the sets: the first set behind the best set catches up,
 * and once they're all level the first set leads again (5/5/5 → 6/5/5 → 6/6/5 → 6/6/6 → 7/6/6).
 * Never past `ceiling`; unchanged if every set is already there.
 */
const addOneRep = (reps, ceiling = Infinity) => {
  const out = reps.slice()
  const top = Math.max(...out)
  const cap = Math.min(ceiling, out.every(r => r === top) ? top + 1 : top)
  const i = out.findIndex(r => r < cap)
  if (i >= 0) out[i]++
  return out
}

/**
 * The next prescription for one exercise (build week).
 * Returns { weight, reps: number[], rir, kind: 'start'|'up'|'hold'|'deload'|'reps', reason, last }
 */
export function nextTarget(ex, history, unit = 'lb') {
  const inc = Number(ex.increment) || 0
  const sets = ex.sets
  const rir = ex.rir
  const fill = n => Array(sets).fill(n)

  if (!history.length) {
    return { weight: Number(ex.startWeight) || 0, reps: fill(ex.repMin), rir, kind: 'start', reason: 'First session: starting weight from your program', last: null }
  }

  const last = history[history.length - 1]
  const w = topWeight(last)
  const lastReps = last.sets.filter(s => s.w >= w).map(s => s.r)
  const repsTxt = last.sets.map(s => s.r).join('/')

  // Consecutive hits at this weight, newest backwards.
  let streak = 0
  for (let i = history.length - 1; i >= 0 && isHit(history[i], ex, w); i--) streak++
  const need = Math.max(1, Number(ex.hitsToProgress) || 1)

  if (streak >= need) {
    if (inc > 0) {
      return { weight: roundTo(w + inc, inc), reps: fill(ex.repMin), rir, kind: 'up', reason: `Hit ${repsTxt} @ ${w} → +${inc} ${unit}`, last }
    }
    // Bodyweight / no load: keep climbing past the range, still one rep per session, evening the
    // sets out before the first set goes up again (10/10/10 → 11/10/10 → 11/11/10 → 11/11/11 → 12/11/11).
    const base = Array.from({ length: sets }, (_, i) => Math.max(ex.repMax, lastReps[i] ?? ex.repMax))
    const reps = addOneRep(base)
    return { weight: w, reps, rir, kind: 'reps', reason: `Top of range (${repsTxt}): add a rep or make it harder`, last }
  }

  const recent = history.slice(-DELOAD_AFTER)
  if (inc > 0 && recent.length === DELOAD_AFTER && recent.every(h => isMiss(h, ex, w))) {
    const dw = Math.max(0, roundTo(w * DELOAD_FACTOR, inc))
    return { weight: dw, reps: fill(ex.repMin), rir, kind: 'deload', reason: `Under ${ex.repMin} reps ${DELOAD_AFTER}× at ${w}: drop 10% and rebuild`, last }
  }

  // One rep more than last time for the whole exercise, not per set, worked across the sets:
  // 5/4/4 → 5/5/4 → 5/5/5 → 6/5/5 → 6/6/5, up to repMax. repMin plays no part: going heavier
  // for fewer reps is fine, you just build back up from there. A missing set is filled in with
  // the reps of the last set done; that already asks for more, so no extra rep is added on top.
  const fillTo = lastReps[lastReps.length - 1]
  const base = Array.from({ length: sets }, (_, i) => Math.min(ex.repMax, lastReps[i] ?? fillTo))
  const reps = lastReps.length < sets ? base : addOneRep(base, ex.repMax)
  const hint = need > 1 && streak > 0 ? ` (${streak}/${need} at top)` : ''
  return { weight: w, reps, rir, kind: 'hold', reason: `Last: ${repsTxt} @ ${w}. Beat it by a rep${hint}`, last }
}

/**
 * Target for an exercise at a location. With no history there yet, but some elsewhere, it is a
 * fresh start at the weight last used elsewhere, flagged so the lifter checks it against this
 * place's equipment. sharedWeights exercises (and no location) read all history.
 */
export function targetAt(ex, sessions, location, unit = 'lb') {
  const at = ex.sharedWeights ? null : location
  const hist = historyFor(sessions, ex.name, { location: at })
  if (!at || hist.length) return nextTarget(ex, hist, unit)
  const all = historyFor(sessions, ex.name)
  if (!all.length) return nextTarget(ex, hist, unit)
  const last = all[all.length - 1]
  const w = topWeight(last)
  const where = last.location ? ` at ${last.location}` : ''
  return {
    weight: w, reps: Array(ex.sets).fill(ex.repMin), rir: ex.rir, kind: 'start', last: null, elsewhere: last.location || true,
    reason: `First time here. Last${where}: ${last.sets.map(s => s.r).join('/')} @ ${w}. Set what this equipment needs`
  }
}
