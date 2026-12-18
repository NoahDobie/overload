import { describe, it, expect } from 'vitest'
import { nextTarget, historyFor } from './progression.js'

const ex = { name: 'Bench', sets: 3, repMin: 8, repMax: 10, rir: 2, increment: 5, startWeight: 135, hitsToProgress: 1 }
const sess = (date, w, reps, extra = {}) => ({
  id: date, date, updatedAt: 1, ...extra,
  entries: [{ name: 'Bench', sets: reps.map(r => ({ w, r, done: true })) }]
})

describe('nextTarget', () => {
  it('starts from the program with no history', () => {
    const t = nextTarget(ex, [])
    expect(t).toMatchObject({ weight: 135, reps: [8, 8, 8], kind: 'start' })
  })

  it('adds the increment after hitting the top of the range on every set', () => {
    const t = nextTarget(ex, historyFor([sess('2026-10-01', 135, [10, 10, 10])], 'Bench'))
    expect(t).toMatchObject({ weight: 140, reps: [8, 8, 8], kind: 'up' })
    expect(t.reason).toContain('+5 lb')
  })

  it('holds and adds one rep in total, on the first set below the top of the range', () => {
    const t = nextTarget(ex, historyFor([sess('2026-10-01', 135, [10, 9, 8])], 'Bench'))
    expect(t).toMatchObject({ weight: 135, reps: [10, 10, 8], kind: 'hold' })
  })

  it('works a rep across the sets before the first set climbs again', () => {
    const wide = { ...ex, repMin: 3, repMax: 10 }
    const next = reps => nextTarget(wide, historyFor([sess('2026-10-01', 135, reps)], 'Bench')).reps
    expect(next([5, 4, 4])).toEqual([5, 5, 4])
    expect(next([5, 5, 4])).toEqual([5, 5, 5])
    expect(next([5, 5, 5])).toEqual([6, 5, 5])
    expect(next([6, 5, 5])).toEqual([6, 6, 5])
    expect(next([6, 6, 5])).toEqual([6, 6, 6])
    expect(next([6, 6, 6])).toEqual([7, 6, 6])
    expect(next([7, 6, 6])).toEqual([7, 7, 6])
    const curls = { ...ex, sets: 2, repMin: 8, repMax: 12 }
    expect(nextTarget(curls, historyFor([sess('2026-10-01', 40, [10, 8])], 'Bench')).reps).toEqual([10, 9])
  })

  it('works through a low rep range one rep per session', () => {
    const five = { ...ex, repMin: 3, repMax: 5 }
    const next = reps => nextTarget(five, historyFor([sess('2026-10-01', 225, reps)], 'Bench')).reps
    expect(next([4, 4, 4])).toEqual([5, 4, 4])
    expect(next([5, 4, 4])).toEqual([5, 5, 4])
    expect(next([5, 5, 4])).toEqual([5, 5, 5])
    expect(next([4, 5, 4])).toEqual([5, 5, 4])
  })

  it('ignores repMin and builds up from whatever was done', () => {
    const t = nextTarget(ex, historyFor([sess('2026-10-01', 135, [9, 7, 6])], 'Bench'))
    expect(t.reps).toEqual([9, 8, 6])
    const heavy = nextTarget(ex, historyFor([sess('2026-10-01', 155, [5, 4, 4])], 'Bench'))
    expect(heavy).toMatchObject({ weight: 155, reps: [5, 5, 4], kind: 'hold' })
  })

  it('fills a missing set with the reps of the last set done, without adding another rep', () => {
    const short = nextTarget(ex, historyFor([sess('2026-10-01', 135, [9, 7])], 'Bench'))
    expect(short.reps).toEqual([9, 7, 7])
  })

  it('never targets past repMax while waiting on hitsToProgress', () => {
    const e2 = { ...ex, hitsToProgress: 2 }
    const t = nextTarget(e2, historyFor([sess('2026-10-01', 135, [10, 10, 10])], 'Bench'))
    expect(t.reps).toEqual([10, 10, 10])
  })

  it('does not progress when fewer sets were done than prescribed', () => {
    const t = nextTarget(ex, historyFor([sess('2026-10-01', 135, [10, 10])], 'Bench'))
    expect(t.kind).toBe('hold')
  })

  it('ignores unchecked sets', () => {
    const s = sess('2026-10-01', 135, [10, 10, 10])
    s.entries[0].sets[2].done = false
    expect(nextTarget(ex, historyFor([s], 'Bench')).kind).toBe('hold')
  })

  it('needs hitsToProgress sessions in a row', () => {
    const e2 = { ...ex, hitsToProgress: 2 }
    const one = historyFor([sess('2026-10-01', 135, [10, 10, 10])], 'Bench')
    expect(nextTarget(e2, one).kind).toBe('hold')
    const two = historyFor([sess('2026-10-01', 135, [10, 10, 10]), sess('2026-10-04', 135, [10, 10, 10])], 'Bench')
    expect(nextTarget(e2, two)).toMatchObject({ kind: 'up', weight: 140 })
  })

  it('deloads 10% after two sessions under repMin at the same weight', () => {
    const h = historyFor([sess('2026-10-01', 200, [7, 6, 6]), sess('2026-10-04', 200, [7, 6, 5])], 'Bench')
    expect(nextTarget(ex, h)).toMatchObject({ kind: 'deload', weight: 180 })
  })

  it('progresses reps only for bodyweight exercises', () => {
    const bw = { ...ex, increment: 0, startWeight: 0 }
    const t = nextTarget(bw, historyFor([sess('2026-10-01', 0, [10, 10, 10])], 'Bench'))
    expect(t).toMatchObject({ kind: 'reps', weight: 0, reps: [11, 10, 10] })
    const next = reps => nextTarget(bw, historyFor([sess('2026-10-01', 0, reps)], 'Bench')).reps
    expect(next([11, 10, 10])).toEqual([11, 11, 10])
    expect(next([11, 11, 11])).toEqual([12, 11, 11])
  })

  it('skips planned deload sessions', () => {
    const h = historyFor([
      sess('2026-10-01', 135, [10, 10, 10]),
      sess('2026-10-08', 135, [8], { deload: true })
    ], 'Bench')
    expect(h).toHaveLength(1)
    expect(nextTarget(ex, h)).toMatchObject({ kind: 'up', weight: 140 })
  })

  it('matches exercise names case- and space-insensitively and skips deleted sessions', () => {
    const s = sess('2026-10-01', 135, [10, 10, 10]); s.entries[0].name = '  bench '
    const gone = { ...sess('2026-10-02', 300, [1]), deleted: true }
    expect(historyFor([s, gone], 'Bench')).toHaveLength(1)
  })
})
