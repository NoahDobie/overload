import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore } from '../../store.js'
import { live } from '../../lib/util.js'
import { normalizeRoutine, estimateMin } from '../../lib/routines.js'
import { Icon, Sheet } from '../../components/ui.jsx'

/** Paste one routine or a list of them as JSON (the format in the README). */
export function parseRoutines(text) {
  let data
  try { data = JSON.parse(text) } catch { return { routines: [], errors: ['That isn\'t valid JSON.'] } }
  const list = Array.isArray(data) ? data : Array.isArray(data?.routines) ? data.routines : [data]
  const routines = [], errors = []
  list.forEach((r, i) => {
    const res = normalizeRoutine({ ...r, id: undefined })
    if (res.routine) routines.push(res.routine)
    else errors.push(...res.errors.map(e => (list.length > 1 ? `Routine ${i + 1}: ${e}` : e)))
  })
  return errors.length ? { routines: [], errors } : { routines, errors }
}

export default function RoutinesSection() {
  const routines = live(useStore(s => s.routines))
  const saveRoutine = useStore(s => s.saveRoutine)
  const nav = useNavigate()
  const [pasting, setPasting] = useState(false)
  const [text, setText] = useState('')
  const [errors, setErrors] = useState([])

  const importPasted = () => {
    const res = parseRoutines(text)
    if (res.errors.length) return setErrors(res.errors)
    res.routines.forEach(saveRoutine)
    setPasting(false); setText(''); setErrors([])
  }

  return (
    <section className="card">
      <div className="card-h"><h2><Icon name="stretch" size={18} /> Routines</h2></div>
      <p className="small muted">Stretching, mobility or prehab you follow along with a timer and tick off on Today, with a weekly target.</p>
      {routines.length > 0 && (
        <ul className="ed-list">
          {routines.map(r => (
            <li key={r.id}>
              <Link className="ed-ex" to={`/routine/${r.id}/edit`}>
                <span className="ed-name">{r.name}</span>
                <span className="ed-sum">{r.steps.length} steps · ~{estimateMin(r)} min · {r.perWeek}× a week</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="row gap">
        <button className="btn primary small grow" onClick={() => nav('/routine/new/edit')}><Icon name="plus" size={16} /> New routine</button>
        <button className="btn small grow" onClick={() => setPasting(true)}>Paste JSON</button>
      </div>

      {pasting && (
        <Sheet open onClose={() => setPasting(false)} title="Paste routine JSON">
          <p className="small muted">One routine, or a list of them: name, perWeek, rounds, steps (name, kind "hold" or "reps", seconds or reps, sets, sides, dose, tag, cue, quick) and tips.</p>
          <textarea rows={8} value={text} onChange={e => { setText(e.target.value); setErrors([]) }} placeholder='{ "name": "Mobility", "perWeek": 5, "steps": [ … ] }' />
          {errors.length > 0 && <ul className="msgs err">{errors.slice(0, 8).map((e, i) => <li key={i}>{e}</li>)}</ul>}
          <button className="btn primary full" disabled={!text.trim()} onClick={importPasted}>Add routine</button>
        </Sheet>
      )}
    </section>
  )
}
