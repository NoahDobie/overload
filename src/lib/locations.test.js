import { describe, it, expect, beforeEach } from 'vitest'
import { historyFor, targetAt } from './progression.js'
import { knownLocations, untaggedCount } from './locations.js'
import { normalizeProgram, programFromRows, programToRows } from './import.js'

globalThis.localStorage ??= { _m: new Map(), getItem(k) { return this._m.get(k) ?? null }, setItem(k, v) { this._m.set(k, String(v)) }, removeItem(k) { this._m.delete(k) } }
const { useStore } = await import('../store.js')

const ex = { name: 'Lat Pulldown', sets: 2, repMin: 8, repMax: 10, rir: 2, increment: 5, startWeight: 0, hitsToProgress: 1 }
const sess = (id, date, w, reps, location, dayId = 'A1') => ({
  id, date, dayId, updatedAt: 1, ...(location ? { location } : {}),
  entries: [{ name: 'Lat Pulldown', sets: reps.map(r => ({ w, r, done: true })) }]
})

describe('history per location', () => {
  const sessions = [
    sess('1', '2026-10-01', 100, [10, 10], 'Home'),
    sess('2', '2026-10-02', 50, [9, 8], 'Fit4less'),
    sess('3', '2026-09-01', 90, [10, 10])                       // before locations: counts everywhere
  ]

  it('reads only sessions at that place, plus ones with no location', () => {
    expect(historyFor(sessions, 'Lat Pulldown', { location: 'home' }).map(h => h.date)).toEqual(['2026-09-01', '2026-10-01'])
    expect(historyFor(sessions, 'Lat Pulldown', { location: 'Fit4less' }).map(h => h.date)).toEqual(['2026-09-01', '2026-10-02'])
    expect(historyFor(sessions, 'Lat Pulldown')).toHaveLength(3)
  })

  it('progresses each place on its own', () => {
    expect(targetAt(ex, sessions, 'Home').weight).toBe(105)          // hit 10/10 at home → up
    expect(targetAt(ex, sessions, 'Fit4less')).toMatchObject({ weight: 50, kind: 'hold' })
  })

  it('starts a new place from the last weight elsewhere, flagged', () => {
    const t = targetAt(ex, [sess('1', '2026-10-01', 100, [10, 10], 'Home')], 'Fit4less')
    expect(t).toMatchObject({ weight: 100, kind: 'start', elsewhere: 'Home', reps: [8, 8] })
    expect(t.reason).toMatch(/First time here.*Home/)
  })

  it('ignores location for shared-weight exercises', () => {
    expect(targetAt({ ...ex, sharedWeights: true }, [sess('1', '2026-10-01', 100, [10, 10], 'Home')], 'Fit4less')).toMatchObject({ weight: 105, kind: 'up' })
  })

  it('lists locations and counts untagged sessions', () => {
    const program = { days: [{ id: 'A1', location: 'Fit4less' }, { id: 'A2', location: 'fit4less' }, { id: 'A3' }] }
    expect(knownLocations(program, sessions)).toEqual(['Fit4less', 'Home'])
    expect(untaggedCount(sessions, { A1: 'Home' })).toBe(1)
  })
})

describe('locations in import and export', () => {
  it('keeps day locations and shared weights in JSON', () => {
    const { program } = normalizeProgram({ days: [{ name: 'LPP', location: ' Home ', exercises: [{ name: 'Bench', reps: 8, sharedWeights: true }, { name: 'Row', reps: 8 }] }] })
    expect(program.days[0].location).toBe('Home')
    expect(program.days[0].exercises.map(e => !!e.sharedWeights)).toEqual([true, false])
  })

  it('round-trips through spreadsheet rows', () => {
    const { program } = normalizeProgram({ days: [{ id: 'A1', name: 'Upper', location: 'Gym', exercises: [{ name: 'Bench', reps: 8, sharedWeights: true }, { name: 'Pec Deck', reps: 12 }] }] })
    const back = programFromRows(programToRows(program)).program
    expect(back.days[0].location).toBe('Gym')
    expect(back.days[0].exercises.map(e => !!e.sharedWeights)).toEqual([true, false])
  })
})

describe('workout location', () => {
  const program = { name: 'P', days: [{ id: 'A1', week: 'A', name: 'Upper', location: 'Fit4less', exercises: [{ ...ex, id: 'lat' }] }] }
  beforeEach(() => {
    useStore.getState().resetAll()
    useStore.getState().setProgram(program)
    useStore.setState({ sessions: [sess('1', '2026-10-01', 100, [10, 10], 'Home'), sess('2', '2026-10-02', 50, [9, 8], 'Fit4less')] })
  })

  it("starts at the day's location, saves it, and re-targets when changed", () => {
    const S = useStore.getState()
    S.startWorkout('A1')
    expect(useStore.getState().active).toMatchObject({ location: 'Fit4less' })
    expect(useStore.getState().active.entries[0].target.weight).toBe(50)
    useStore.getState().setActiveLocation('Home')
    expect(useStore.getState().active.entries[0].target.weight).toBe(105)
    useStore.getState().updateSet(0, 0, { done: true })
    useStore.getState().finishWorkout()
    expect(useStore.getState().sessions.at(-1).location).toBe('Home')
  })

  it('tags past sessions of a day that has none', () => {
    useStore.setState({ sessions: [sess('a', '2026-09-01', 90, [10]), sess('b', '2026-09-02', 90, [10], 'Home'), sess('c', '2026-09-03', 90, [10], null, 'B1')] })
    useStore.getState().tagSessionLocations({ A1: 'Fit4less' })
    expect(useStore.getState().sessions.map(s => s.location ?? null)).toEqual(['Fit4less', 'Home', null])
  })
})
