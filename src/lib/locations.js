// Where a workout happens (home, a gym…). A location is just a name: days in the program have a
// default one, each logged session records where it was done, and an exercise's progression only
// reads sessions from the same place, because a 100 lb stack at home can be 50 lb on another
// machine. Exercises marked sharedWeights (barbells, dumbbells) ignore location.

import { live } from './util.js'

export const locKey = name => String(name || '').trim().toLowerCase().replace(/\s+/g, ' ')

export const sameLocation = (a, b) => locKey(a) === locKey(b)

/**
 * Every location in use: days of the program first (in order), then ones only found in logged
 * sessions. One entry per name, spelled as first seen. `extra` adds names (e.g. a draft's).
 */
export function knownLocations(program, sessions, extra = []) {
  const out = new Map()
  const add = n => { const k = locKey(n); if (k && !out.has(k)) out.set(k, String(n).trim()) }
  extra.forEach(add)
  for (const d of program?.days || []) add(d.location)
  for (const s of live(sessions)) add(s.location)
  return [...out.values()]
}

/** { dayId: location } → how many past sessions of those days have no location yet. */
export function untaggedCount(sessions, byDay) {
  return live(sessions).filter(s => !s.location && byDay[s.dayId]).length
}
