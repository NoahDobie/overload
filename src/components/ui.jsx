import { useEffect } from 'react'

const PATHS = {
  today: 'M4 5h16v15H4zM4 9h16M9 3v4M15 3v4',
  history: 'M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4z',
  body: 'M12 3a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM6 10h12M12 10v5M9 21l3-6 3 6',
  settings: 'M4 7h10M18 7h2M4 17h4M12 17h8M14 5v4M8 15v4',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M15 5l-7 7 7 7',
  run: 'M13 4a1.6 1.6 0 1 0 0 .1M9 20l2.5-5 3 2V21M7 11l3-3 3 1.5 2 3 3 .5M11.5 15L10 10',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  chev: 'M9 6l6 6-6 6',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  search: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM20 20l-4-4',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  flame: 'M12 3c.8 3.6 5 5.2 5 10a5 5 0 0 1-10 0c0-2.4 1.3-3.7 2-5.2.9 1.4 1.6 2 2.6 2.1C11.9 8 11.3 5.6 12 3z',
  stretch: 'M14 4.2a1.6 1.6 0 1 0 0 .1M4 20l5-3 2-5 3 2 3 6M11 12l1-4 5 2 3-1',
  play: 'M8 5.5v13l10.5-6.5z',
  pause: 'M9 5v14M15 5v14',
  next: 'M6 5.5l9 6.5-9 6.5zM18 5v14',
  prev: 'M18 5.5l-9 6.5 9 6.5zM6 5v14',
  sound: 'M4 9.5h3.5L12 6v12l-4.5-3.5H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11',
  mute: 'M4 9.5h3.5L12 6v12l-4.5-3.5H4zM16 10l5 5M21 10l-5 5',
  cardio: 'M12 20s-7.5-4.4-7.5-10.2A4.2 4.2 0 0 1 12 7.3a4.2 4.2 0 0 1 7.5 2.5C19.5 15.6 12 20 12 20zM3 12.5h4.5l1.5-3 3 6 1.5-3H21'
}

export function Icon({ name, size = 22, stroke = 2 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}

/** Bottom sheet. Tap the backdrop or press Escape to close. */
export function Sheet({ open, onClose, title, children }) {
  useEffect(() => {
    if (!open) return
    const k = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
        <div className="sheet-grab" />
        {title && <h2 className="sheet-title">{title}</h2>}
        {children}
      </div>
    </div>
  )
}

/**
 * Pick a location: one of `options`, none, or a new one typed in. Locations are plain names
 * (see lib/locations.js).
 */
export function LocationSelect({ value, options, onChange, noneLabel = 'No location', label = 'Location', className = '' }) {
  const list = value && !options.some(o => o.toLowerCase() === value.toLowerCase()) ? [value, ...options] : options
  const pick = v => {
    if (v !== '+new') return onChange(v || null)
    const name = (prompt('Location name, e.g. Home or your gym') || '').trim()
    if (name) onChange(list.find(o => o.toLowerCase() === name.toLowerCase()) || name)
  }
  return (
    <select className={className} aria-label={label} value={value || ''} onChange={e => pick(e.target.value)}>
      <option value="">{noneLabel}</option>
      {list.map(o => <option key={o} value={o}>{o}</option>)}
      <option value={'+new'}>New location…</option>
    </select>
  )
}

export function Segmented({ value, onChange, options }) {
  return (
    <div className="seg" role="radiogroup">
      {options.map(o => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value}
          className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  )
}

/** Numeric input with − / + buttons, kept within min..max. compact: narrow, for 2-digit values. */
export function Stepper({ value, onChange, step = 1, min = 0, max = Infinity, label, width = 64, compact = false }) {
  const n = Number(value) || 0
  const set = v => onChange(Math.min(max, Math.max(min, Math.round(v * 100) / 100)))
  const typed = raw => {
    const v = raw.replace(',', '.').replace(/[^0-9.]/g, '')
    onChange(Number(v) > max ? String(max) : v)
  }
  return (
    <div className={'stp' + (compact ? ' compact' : '')}>
      <button type="button" aria-label={`Less ${label}`} onClick={() => set(n - step)}><Icon name="minus" size={16} /></button>
      <input inputMode="decimal" aria-label={label} style={{ width }} value={value}
        onChange={e => typed(e.target.value)}
        onBlur={e => set(Number(e.target.value) || 0)} />
      <button type="button" aria-label={`More ${label}`} onClick={() => set(n + step)}><Icon name="plus" size={16} /></button>
    </div>
  )
}
