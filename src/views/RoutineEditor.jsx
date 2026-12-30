import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../store.js'
import { live, uid } from '../lib/util.js'
import { normalizeRoutine, doseText, estimateMin, MAX_STEPS } from '../lib/routines.js'
import { Icon, Sheet, Stepper, Segmented } from '../components/ui.jsx'
import { SortableList, DragHandle, moveItem } from '../components/Sortable.jsx'
const BLANK = { name: '', perWeek: 3, rounds: 1, prep: 10, steps: [], tips: [] }

const NEW_STEP = { name: '', kind: 'hold', sets: 1, sides: 1, seconds: 30, reps: 10, dose: '', tag: '', cue: '', quick: false }

// Editor copy: tips as one text block, steps as they are (normalizeRoutine fills defaults).
const toDraft = r => ({
  ...r,
  steps: (r.steps || []).map(s => ({ ...NEW_STEP, ...s, id: s.id || uid() })),
  tipsText: (r.tips || []).join('\n')
})

const summary = s => [doseText(s), s.tag, s.quick ? 'quick' : null].filter(Boolean).join(' · ')

export default function RoutineEditor() {
  const { id } = useParams()
  const nav = useNavigate()
  const existing = useStore(s => live(s.routines).find(r => r.id === id))
  const { saveRoutine, deleteRoutine } = useStore.getState()
  const [draft, setDraft] = useState(() => {
    return toDraft(existing || { ...BLANK, id: uid() })
  })
  const [dirty, setDirty] = useState(!existing)
  const [editing, setEditing] = useState(null)   // step id
  const [errors, setErrors] = useState([])

  const update = fn => { setDraft(d => { const c = structuredClone(d); fn(c); return c }); setDirty(true) }
  const cancel = () => { if (!dirty || confirm('Discard your changes?')) nav(-1) }

  const save = () => {
    const { tipsText, ...rest } = draft
    const res = normalizeRoutine({ ...rest, tips: tipsText })
    if (!res.routine) { setErrors(res.errors); window.scrollTo(0, 0); return }
    saveRoutine(res.routine)
    nav(-1)
  }

  const addStep = () => {
    const sid = uid()
    update(d => { d.steps.push({ ...NEW_STEP, id: sid }) })
    setEditing(sid)
  }

  const step = draft.steps.find(s => s.id === editing)
  const preview = normalizeRoutine({ ...draft, steps: draft.steps.map(s => ({ ...s, name: s.name || 'x' })), name: 'x' }).routine

  return (
    <div className="page">
      <header className="top sticky">
        <button className="iconbtn" aria-label="Cancel" onClick={cancel}><Icon name="back" /></button>
        <h1 className="h-sm grow">{existing ? 'Edit routine' : 'New routine'}</h1>
        <button className="btn primary" onClick={save}>Save</button>
      </header>

      {errors.length > 0 && <ul className="msgs err">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}

      <section className="card">
        <label className="field">
          <span>Name</span>
          <input value={draft.name} placeholder="e.g. Mobility, Hip prehab" onChange={e => update(d => { d.name = e.target.value })} />
        </label>
        <label className="field">
          <span>About (optional)</span>
          <input value={draft.about || ''} placeholder="e.g. after runs or in the evening" onChange={e => update(d => { d.about = e.target.value })} />
        </label>
        <div className="form-grid">
          <label>Times a week<Stepper label="times a week" value={draft.perWeek} min={1} max={7} onChange={v => update(d => { d.perWeek = v })} /></label>
          <label>Rounds<Stepper label="rounds" value={draft.rounds} min={1} max={5} onChange={v => update(d => { d.rounds = v })} /></label>
          <label className="span2">Get-ready time before each exercise (s)<Stepper label="get-ready seconds" value={draft.prep} min={0} max={30} step={5} onChange={v => update(d => { d.prep = v })} /></label>
        </div>
        {preview && preview.steps.length > 0 && <p className="small muted">About {estimateMin(preview)} min{preview.steps.some(s => s.quick) ? `, quick version about ${estimateMin(preview, true)} min` : ''}.</p>}
      </section>

      <p className="small muted">Drag <Icon name="grip" size={13} stroke={3} /> to reorder; tap a step to change it. Holds are timed; reps you tick off.</p>

      <section className="card">
        {draft.steps.length ? (
          <SortableList className="ed-list" items={draft.steps} getKey={s => s.id}
            onMove={(from, to) => update(d => { d.steps = moveItem(d.steps, from, to) })}>
            {(s, i, handle) => (
              <div className="row ed-row">
                <DragHandle {...handle(s.id, s.name || `step ${i + 1}`)} />
                <button className="ed-ex" onClick={() => setEditing(s.id)}>
                  <span className="ed-name">{i + 1}. {s.name || <span className="muted">Unnamed</span>}</span>
                  <span className="ed-sum">{summary(s)}</span>
                </button>
              </div>
            )}
          </SortableList>
        ) : <p className="empty small">No steps yet</p>}
        <button className="btn primary small" disabled={draft.steps.length >= MAX_STEPS} onClick={addStep}><Icon name="plus" size={16} /> Step</button>
      </section>

      <section className="card">
        <label className="field">
          <span>Tips (one per line, optional)</span>
          <textarea rows={4} value={draft.tipsText} placeholder="e.g. Pain stays ≤ 3/10" onChange={e => update(d => { d.tipsText = e.target.value })} />
        </label>
      </section>

      <button className="btn primary big" onClick={save}>Save routine</button>
      {existing && (
        <button className="btn ghost danger" onClick={() => {
          if (confirm(`Delete ${existing.name}? Logged days stay in History.`)) { deleteRoutine(existing.id); nav('/settings') }
        }}><Icon name="trash" size={16} /> Delete routine</button>
      )}

      {step && <StepSheet step={step} onChange={fn => update(d => fn(d.steps.find(s => s.id === step.id)))}
        onRemove={() => { update(d => { d.steps = d.steps.filter(s => s.id !== step.id) }); setEditing(null) }}
        onClose={() => setEditing(null)} />}
    </div>
  )
}

function StepSheet({ step, onChange, onRemove, onClose }) {
  const set = (k, v) => onChange(s => { s[k] = v })
  return (
    <Sheet open onClose={onClose} title="Step">
      <label className="field">
        <span>Name</span>
        <input autoFocus={!step.name} value={step.name} placeholder="e.g. Couch stretch" onChange={e => set('name', e.target.value)} />
      </label>
      <Segmented value={step.kind} onChange={v => set('kind', v)} options={[{ value: 'hold', label: 'Timed hold' }, { value: 'reps', label: 'Reps' }]} />
      <div className="form-grid">
        {step.kind === 'hold'
          ? <label>Seconds<Stepper label="seconds" value={step.seconds} min={5} max={600} step={5} onChange={v => set('seconds', v)} /></label>
          : <label>Reps<Stepper label="reps" value={step.reps} min={1} max={200} onChange={v => set('reps', v)} /></label>}
        <label>Sets<Stepper label="sets" value={step.sets} min={1} max={10} onChange={v => set('sets', v)} /></label>
      </div>
      <label className="toggle-row">
        <span>Each side<br /><span className="muted small">{step.kind === 'hold' ? 'Times one side, then the other' : 'Shown as reps per side'}</span></span>
        <input type="checkbox" checked={step.sides === 2} onChange={e => set('sides', e.target.checked ? 2 : 1)} />
      </label>
      <label className="field">
        <span>Shown as (optional)</span>
        <input value={step.dose} placeholder={doseText({ ...step, dose: '' })} onChange={e => set('dose', e.target.value)} />
      </label>
      <label className="field">
        <span>How to</span>
        <input value={step.cue} placeholder="Optional, e.g. squeeze the glute, ribs down" onChange={e => set('cue', e.target.value)} />
      </label>
      <label className="field">
        <span>Area (optional)</span>
        <input value={step.tag} placeholder="e.g. hip flexors" onChange={e => set('tag', e.target.value)} />
      </label>
      <label className="toggle-row">
        <span>In the quick version<br /><span className="muted small">The minimum for busy days</span></span>
        <input type="checkbox" checked={!!step.quick} onChange={e => set('quick', e.target.checked)} />
      </label>
      <div className="row gap">
        <button className="btn ghost small danger grow" onClick={onRemove}><Icon name="trash" size={16} /> Remove</button>
      </div>
      <button className="btn primary full" onClick={onClose}>Done</button>
    </Sheet>
  )
}
