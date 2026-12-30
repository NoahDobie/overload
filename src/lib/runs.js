import { live, dateOf, isoOf, addDays, uid } from './util.js'

// Weekly cardio (stored as "runs" for compatibility): the program's plan is up to MAX_RUNS
// named sessions, each with a type (run, bike, …), an optional planned distance (km) and/or
// time (min), and notes. A logged session records which planned one it was (planId) plus what
// was actually done. One logged with no planId is an unplanned extra for that week.

export const MAX_RUNS = 7
export const KM_PER_MILE = 1.609344

/** Kinds of cardio. Records without a type are runs (everything was a run before). */
export const CARDIO_TYPES = [
  { id: 'run', label: 'Run' },
  { id: 'bike', label: 'Bike' },
  { id: 'swim', label: 'Swim' },
  { id: 'row', label: 'Row' },
  { id: 'walk', label: 'Walk / hike' },
  { id: 'other', label: 'Other' }
]
const TYPE_ALIASES = { spin: 'bike', cycle: 'bike', cycling: 'bike', ride: 'bike', bicycle: 'bike', rowing: 'row', erg: 'row', swimming: 'swim', running: 'run', jog: 'run', hike: 'walk', walking: 'walk', hiking: 'walk' }
/** A known type id from a type or alias ("Spin" → "bike"); unknown text → "other", blank → "run". */
export function cardioType(t) {
  const k = String(t ?? '').trim().toLowerCase()
  if (!k) return 'run'
  if (CARDIO_TYPES.some(x => x.id === k)) return k
  return TYPE_ALIASES[k] || (CARDIO_TYPES.find(x => x.label.toLowerCase() === k)?.id ?? 'other')
}
export const typeLabel = t => CARDIO_TYPES.find(x => x.id === cardioType(t))?.label || 'Run'

const km1 = n => Math.round(n * 10) / 10
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const numOrNull = v => (v === '' || v == null || !isFinite(Number(v)) || Number(v) < 0 ? null : Number(v))

/** A run plan from a program file: { enabled, plan: [{ id, name, km, notes }] }, off when missing. */
export function normalizeRuns(runs) {
  if (!Array.isArray(runs?.plan)) return { enabled: false, plan: [] }
  const ids = new Set()
  const plan = runs.plan.slice(0, MAX_RUNS).map((r, i) => {
    const name = String(r.name || '').trim() || `Run ${i + 1}`
    let id = String(r.id || slug(name) || uid())          // readable ids from the name, e.g. "easy"
    while (ids.has(id)) id = uid()
    ids.add(id)
    const min = numOrNull(r.min ?? r.minutes)
    return { id, name, type: cardioType(r.type), km: numOrNull(r.km), ...(min ? { min } : {}), notes: String(r.notes || '') }
  })
  return { enabled: runs.enabled !== false, plan }
}

/** Give runs in next the ids of same-named runs in current, so logged runs stay attached. */
export function keepRunIds(next, current) {
  if (!next || !current) return next
  const byName = new Map(current.plan.map(p => [p.name.trim().toLowerCase(), p.id]))
  const used = new Set()
  const plan = next.plan.map(p => {
    const id = byName.get(p.name.trim().toLowerCase())
    if (!id || used.has(id)) return p
    used.add(id)
    return { ...p, id }
  })
  return { ...next, plan }
}

/** The run plan of a stored program. */
export const programRuns = program => program?.runs || { enabled: false, plan: [] }

/** Display name of a logged session. */
export const runName = (r, plan = []) => r.name || plan.find(p => p.id === r.planId)?.name || typeLabel(r.type)

// Distances are stored in km; runUnit ('km' or 'mi', a setting) only changes how they are shown
// and typed.
const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d

/** km → the run unit, one decimal. */
export const toDist = (km, unit = 'km') => (km == null ? null : unit === 'mi' ? round(km / KM_PER_MILE, 1) : round(km, 1))

/** A typed distance in the run unit → km (null when blank or not a number). */
export function fromDist(v, unit = 'km') {
  const n = numOrNull(typeof v === 'string' ? v.replace(',', '.') : v)
  return n == null ? null : unit === 'mi' ? round(n * KM_PER_MILE, 3) : n
}

const trim = n => String(round(n, 1))

/** "6.4 km" / "4 mi" */
export const fmtDist = (km, unit = 'km') => (km == null ? '' : `${trim(toDist(km, unit))} ${unit}`)

/** Short form for the run chips: "5k", "3.1mi". */
export const shortDist = (km, unit = 'km') => (km == null ? '' : `${trim(toDist(km, unit))}${unit === 'mi' ? 'mi' : 'k'}`)

/** Short duration for the run chips: "30m", "1.5h". */
export const shortTime = min => (min == null ? '' : Math.round(min) < 60 ? `${Math.round(min)}m` : `${trim(min / 60)}h`)

/** Monday of the week containing iso. */
export function weekStart(iso) {
  const d = dateOf(iso)
  d.setDate(d.getDate() - (d.getDay() + 6) % 7)
  return isoOf(d)
}

/**
 * The Mon–Sun week of iso: { done: { [planId]: session }, count, extra, km, minutes }.
 * extra lists the week's sessions that aren't a planned one (unplanned, or their plan entry
 * was removed), oldest first. km and minutes total every session in the week.
 */
export function runsForWeek(runs, iso, plan) {
  const from = weekStart(iso), to = addDays(from, 6)
  const ids = new Set(plan.map(p => p.id))
  const done = {}
  const extra = []
  let km = 0, minutes = 0
  for (const r of live(runs)) {
    if (r.date < from || r.date > to) continue
    km += r.km || 0
    minutes += r.minutes || 0
    const id = r.planId
    if (!ids.has(id)) { extra.push(r); continue }
    if (!done[id] || r.date > done[id].date) done[id] = r
  }
  extra.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.updatedAt || 0) - (b.updatedAt || 0)))
  return { done, count: Object.keys(done).length, extra, km: km1(km), minutes: Math.round(minutes) }
}

/** A planned session for this week: distance and time scaled down in a deload week. */
export function runTarget(item, isDeload, deloadFactor = 0.7) {
  const km = item.km != null ? (isDeload ? km1(item.km * deloadFactor) : item.km) : null
  const min = item.min ? (isDeload ? Math.round(item.min * deloadFactor + 1e-9) : item.min) : null
  return { km, ...(min ? { min } : {}), notes: item.notes || '' }
}
