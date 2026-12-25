// Keyboard actions shared by the settings store, PC input and movement.
// Each action stores one or more KeyboardEvent.code values. Keeping the
// definitions here avoids duplicating defaults in the UI and the controller.

export const KEYBIND_ACTIONS = [
  { id: 'forward', label: 'MOVE FORWARD', defaults: ['KeyW', 'ArrowUp'] },
  { id: 'back', label: 'MOVE BACK', defaults: ['KeyS', 'ArrowDown'] },
  { id: 'left', label: 'STRAFE LEFT', defaults: ['KeyA', 'ArrowLeft'] },
  { id: 'right', label: 'STRAFE RIGHT', defaults: ['KeyD', 'ArrowRight'] },
  { id: 'jump', label: 'JUMP', defaults: ['Space'] },
  { id: 'sprint', label: 'SPRINT', defaults: ['ShiftLeft', 'ShiftRight'] },
  { id: 'crouch', label: 'CROUCH', defaults: ['ControlLeft', 'ControlRight', 'KeyC'] },
  { id: 'interact', label: 'INTERACT / PICK UP', defaults: ['KeyE'] },
  { id: 'use', label: 'USE ITEM', defaults: ['KeyF'] }
]

export const KEYBIND_DEFAULTS = Object.fromEntries(
  KEYBIND_ACTIONS.map((action) => [action.id, [...action.defaults]])
)

const KEY_LABELS = {
  Space: 'SPACE',
  ShiftLeft: 'L SHIFT', ShiftRight: 'R SHIFT',
  ControlLeft: 'L CTRL', ControlRight: 'R CTRL',
  AltLeft: 'L ALT', AltRight: 'R ALT',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Enter: 'ENTER', Backspace: 'BACKSPACE', Escape: 'ESC',
  CapsLock: 'CAPS LOCK'
}

export function formatKey(code) {
  if (KEY_LABELS[code]) return KEY_LABELS[code]
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  if (code.startsWith('Numpad')) return `NUM ${code.slice(6)}`
  return code.replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase()
}

export function isReservedKey(code) {
  return code === 'Escape' || code === 'Tab' || /^F(?:[1-9]|1[0-2])$/.test(code)
}

export function normalizeKeybinds(value) {
  const source = value && typeof value === 'object' ? value : {}
  return Object.fromEntries(KEYBIND_ACTIONS.map(({ id, defaults }) => {
    const candidate = Array.isArray(source[id]) ? source[id] : defaults
    const codes = [...new Set(candidate.filter((code) => typeof code === 'string' && code.length))].slice(0, 4)
    return [id, codes.length ? codes : [...defaults]]
  }))
}
