import { describe, it, expect } from 'vitest'
import { normalizeRoutine, doseText, buildPhases, prepBefore, stepsFor, estimateMin, routineWeek, weekStreak } from './routines.js'
import { mergeDocs } from './merge.js'

// Fixtures shaped like a real mobility routine (with a quick version) and a 2-round circuit.
const mobility = {
  name: 'Mobility', perWeek: 5, prep: 10,
  steps: [
    { name: 'Heel sit', kind: 'hold', sets: 3, seconds: 30, quick: true },
    { name: 'Tib stretch', kind: 'hold', sides: 2, seconds: 30 },
    { name: 'Ankle circles', kind: 'reps', sides: 2, reps: 5, dose: '5 each way / side' },
    { name: 'Couch stretch', kind: 'hold', sides: 2, seconds: 45, quick: true },
    { name: '90/90 switches', kind: 'reps', sides: 2, reps: 8 },
    { name: 'Nerve floss', kind: 'reps', sides: 2, reps: 10 },
    { name: 'Adductor rock-back', kind: 'reps', sides: 2, reps: 10 },
    { name: 'Open books', kind: 'reps', sides: 2, reps: 8 },
    { name: 'Wall slides', kind: 'reps', reps: 10, quick: true },
    { name: 'Pec stretch', kind: 'hold', sides: 2, seconds: 30 },
    { name: 'Pull-aparts', kind: 'reps', reps: 15 }
  ]
}
const lower = {
  name: 'Lower strength', perWeek: 2, rounds: 2,
  steps: [{ name: 'Spanish squat', kind: 'hold', sets: 3, seconds: 30 }, { name: 'Step-up', kind: 'reps', sides: 2, reps: 12 }, { name: 'Balance', kind: 'hold', sides: 2, seconds: 30 }]
}

const R = (over = {}) => normalizeRoutine({ name: 'R', perWeek: 3, prep: 10, steps: [{ name: 'A', kind: 'hold', seconds: 30 }], ...over }).routine

describe('normalizeRoutine', () => {
  it('accepts a full routine', () => {
    for (const t of [mobility, lower]) expect(normalizeRoutine(t).errors).toEqual([])
    expect(normalizeRoutine(lower).routine.rounds).toBe(2)
  })
  it('fills defaults, infers the kind and clamps numbers', () => {
    const r = normalizeRoutine({ name: ' Hips ', perWeek: 12, steps: [{ name: 'x', seconds: '45', sides: 2 }, { name: 'y', reps: 8 }], tips: 'a\n\nb' }).routine
    expect(r).toMatchObject({ name: 'Hips', perWeek: 7, rounds: 1, prep: 10, tips: ['a', 'b'] })
    expect(r.steps[0]).toMatchObject({ kind: 'hold', seconds: 45, sides: 2, sets: 1 })
    expect(r.steps[1]).toMatchObject({ kind: 'reps', reps: 8, sides: 1 })
  })
  it('lists every problem and returns no routine', () => {
    expect(normalizeRoutine({ name: '', steps: [{ name: '' }] }).errors).toEqual(['The routine needs a name.', 'Step 1 has no name.'])
    expect(normalizeRoutine({ name: 'x', steps: [] }).routine).toBeNull()
    expect(normalizeRoutine([]).routine).toBeNull()
  })
  it('keeps the id so logs stay attached', () => {
    expect(normalizeRoutine({ id: 'abc', name: 'x', steps: [{ name: 'a' }] }).routine.id).toBe('abc')
  })
})

describe('doseText', () => {
  it('describes holds and reps, or uses the override', () => {
    expect(doseText({ kind: 'hold', sets: 3, seconds: 30, sides: 1 })).toBe('3 × 30 s')
    expect(doseText({ kind: 'hold', sets: 1, seconds: 30, sides: 2 })).toBe('30 s / side')
    expect(doseText({ kind: 'reps', sets: 1, reps: 10, sides: 2 })).toBe('10 / side')
    expect(doseText({ kind: 'reps', sets: 2, reps: 10, sides: 2, dose: '10 / leg, 2 s hold' })).toBe('10 / leg, 2 s hold')
  })
})

describe('phases', () => {
  it('times every set and side of a hold; a set of reps is one phase', () => {
    const r = R({ steps: [{ name: 'Heel sit', kind: 'hold', sets: 3, seconds: 30 }, { name: 'Couch', kind: 'hold', seconds: 45, sides: 2 }, { name: 'Floss', kind: 'reps', reps: 10, sides: 2 }] })
    const ph = buildPhases(r)
    expect(ph.map(p => `${p.step}:${p.kind}:${p.set}:${p.side}`)).toEqual(['0:hold:1:0', '0:hold:2:0', '0:hold:3:0', '1:hold:1:1', '1:hold:1:2', '2:reps:1:0'])
    // get ready before a new exercise, a short switch between sides/sets, nothing before reps
    expect(ph.map((_, i) => prepBefore(ph, i, r))).toEqual([10, 5, 5, 10, 5, 0])
  })
  it('repeats per round; the quick version is its quick steps, once', () => {
    const r = normalizeRoutine(lower).routine
    expect(buildPhases(r).length).toBe(2 * buildPhases({ ...r, rounds: 1 }).length)
    const m = normalizeRoutine(mobility).routine
    expect(stepsFor(m, true).map(s => s.name)).toEqual(['Heel sit', 'Couch stretch', 'Wall slides'])
    expect(buildPhases(m, true)).toHaveLength(3 + 2 + 1)
    expect(stepsFor(R(), true)).toHaveLength(1)   // no quick steps: the quick version is everything
  })
  it('estimates a 10–12 minute mobility routine at about that', () => {
    const m = normalizeRoutine(mobility).routine
    expect(estimateMin(m)).toBeGreaterThanOrEqual(9)
    expect(estimateMin(m)).toBeLessThanOrEqual(14)
    expect(estimateMin(m, true)).toBeLessThan(estimateMin(m))
  })
})

describe('weekly target and streak', () => {
  const r = R({ id: 'r1', perWeek: 2 })
  const log = (date, extra = {}) => ({ id: date + Math.random(), routineId: 'r1', date, ...extra })
  // 2026-12-28 is a Monday
  it('counts distinct days this Mon–Sun week', () => {
    const logs = [log('2026-12-28'), log('2026-12-28'), log('2026-12-30', { quick: true }), log('2026-12-27'), { ...log('2026-12-29'), deleted: true }, log('2026-12-29', { routineId: 'other' })]
    const w = routineWeek(logs, r, '2026-12-30')
    expect(w.count).toBe(2)
    expect(w.doneToday).toBe(true)
    expect(w.days.map(d => (d.done ? (d.quick ? 'q' : 'x') : '.')).join('')).toBe('x.q....')
    expect(w.days[3].future).toBe(true)
  })
  it('counts weeks in a row at target; this week only once it is hit', () => {
    const past = [log('2026-12-14'), log('2026-12-16'), log('2026-12-22'), log('2026-12-25')]
    expect(weekStreak(past, r, '2026-12-28')).toBe(2)                       // Monday: last two weeks still count
    expect(weekStreak([...past, log('2026-12-28')], r, '2026-12-29')).toBe(2)
    expect(weekStreak([...past, log('2026-12-28'), log('2026-12-29')], r, '2026-12-29')).toBe(3)
    expect(weekStreak([log('2026-12-14'), log('2026-12-16'), log('2026-12-22')], r, '2026-12-28')).toBe(0)
  })
})

describe('sync', () => {
  it('merges routines and logs by id like the other collections', () => {
    const a = { routines: [{ id: 'r', name: 'Old', updatedAt: 1 }], routineLogs: [{ id: 'l1', updatedAt: 1 }] }
    const b = { routines: [{ id: 'r', name: 'New', updatedAt: 2 }], routineLogs: [{ id: 'l1', deleted: true, updatedAt: 2 }, { id: 'l2', updatedAt: 1 }] }
    const m = mergeDocs(a, b)
    expect(m.routines).toEqual([{ id: 'r', name: 'New', updatedAt: 2 }])
    expect(m.routineLogs.map(l => l.id + (l.deleted ? '-' : ''))).toEqual(['l1-', 'l2'])
  })
})
