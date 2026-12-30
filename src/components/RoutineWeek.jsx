import { routineWeek, weekStreak } from '../lib/routines.js'
import { todayISO } from '../lib/util.js'
import { Icon } from './ui.jsx'

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

/** Mon–Sun dots for one routine: filled when done (half when only the quick version was). */
export function WeekDots({ days }) {
  const today = todayISO()
  return (
    <span className="rw-dots" aria-hidden="true">
      {days.map((d, i) => (
        <span key={d.date} className={'rw-dot' + (d.done ? (d.quick ? ' quick' : ' done') : '') + (d.date === today ? ' today' : '') + (d.future ? ' future' : '')}>{LETTERS[i]}</span>
      ))}
    </span>
  )
}

/** "3 of 5 this week · 2-week streak", from the logs. */
export function routineProgress(logs, routine, iso = todayISO()) {
  const week = routineWeek(logs, routine, iso)
  const streak = weekStreak(logs, routine, iso)
  return { ...week, streak, met: week.count >= routine.perWeek }
}

export function ProgressLine({ p, perWeek }) {
  return (
    <span className="rw-line">
      <span className={'rw-count' + (p.met ? ' met' : '')}>{p.count}/{perWeek} this week</span>
      {p.streak > 0 && <span className="rw-streak"><Icon name="flame" size={14} stroke={2.2} />{p.streak} wk</span>}
    </span>
  )
}
