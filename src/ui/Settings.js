// Persistent user settings for the main menu (SETTINGS modal).
// One small store shared by the menu UI and the game systems that must
// obey it: master volume (AudioEngine), look sensitivity (PCControls /
// MobileControls), resolution scale + graphics quality (renderer &
// post-processing). Values survive reloads via localStorage and every
// change notifies subscribers so the world can react immediately.

const KEY = 'backrooms.settings.v1'

export const DEFAULTS = {
  quality: 'med',        // low | med | high  -> pixel-ratio cap, bokeh, bloom, shadows
  volume: 0.9,           // 0..1 master gain
  resolutionScale: 1.0,  // 0.5..1.0 internal render scale
  sensitivity: 1.0       // 0.4..2.0 look multiplier
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

function coerce(next) {
  const s = { ...DEFAULTS, ...next }
  s.quality = ['low', 'med', 'high'].includes(s.quality) ? s.quality : 'med'
  s.volume = clamp(Number(s.volume) || 0, 0, 1)
  s.resolutionScale = clamp(Number(s.resolutionScale) || 1, 0.5, 1)
  s.sensitivity = clamp(Number(s.sensitivity) || 1, 0.4, 2)
  return s
}

let state = { ...DEFAULTS }
try {
  const raw = localStorage.getItem(KEY)
  if (raw) state = coerce(JSON.parse(raw))
} catch (_) { /* private mode / disabled storage — defaults are fine */ }

const listeners = new Set()

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch (_) { /* ignore */ }
}

function emit(keys) {
  for (const fn of listeners) {
    try { fn(state, keys) } catch (_) { /* a broken listener must not block others */ }
  }
}

export function getSettings() { return state }

export function setSetting(key, value) {
  const next = coerce({ ...state, [key]: value })
  if (next[key] === state[key]) return state
  state = next
  persist()
  emit([key])
  return state
}

export function resetSettings() {
  state = { ...DEFAULTS }
  persist()
  emit(['reset'])
  return state
}

// Subscribe to changes. `keys` is the list of changed keys (or ['reset']).
export function onSettingsChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// Convenience: does this quality tier run the DOF bokeh pass?
export function qualityUsesBokeh(q) { return q !== 'low' }
