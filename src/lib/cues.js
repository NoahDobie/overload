// Sound, voice and vibration cues for the guided routine timer. Browsers only allow audio after
// a tap, so unlockAudio() runs from the Start button. Everything fails silently where a browser
// lacks the API (vibration on iPhone, for one).

let ctx = null

export function unlockAudio() {
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)()
    ctx.resume?.()
  } catch { ctx = null }
}

/** A short sine beep. */
export function beep(freq = 880, ms = 120, vol = 0.25) {
  if (!ctx) return
  try {
    const t = ctx.currentTime
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.type = 'sine'
    o.frequency.value = freq
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + ms / 1000)
    o.connect(g).connect(ctx.destination)
    o.start(t)
    o.stop(t + ms / 1000 + 0.02)
  } catch { /* ignore */ }
}

/** Speak a cue, replacing any cue still being spoken. */
export function say(text) {
  try {
    const s = window.speechSynthesis
    if (!s || !text) return
    s.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.rate = 1.05
    s.speak(u)
  } catch { /* ignore */ }
}

export function hush() { try { window.speechSynthesis?.cancel() } catch { /* ignore */ } }

export const buzz = pattern => { try { navigator.vibrate?.(pattern) } catch { /* ignore */ } }

/** Keep the screen on while `on` (re-acquired after the app comes back to the foreground). */
export function wakeLock() {
  if (!('wakeLock' in navigator)) return () => {}
  let lock = null, dead = false
  const get = () => navigator.wakeLock.request('screen')
    .then(l => { if (dead) l.release(); else lock = l })
    .catch(() => {})
  const vis = () => { if (document.visibilityState === 'visible') get() }
  get()
  document.addEventListener('visibilitychange', vis)
  return () => { dead = true; document.removeEventListener('visibilitychange', vis); lock?.release().catch(() => {}) }
}
