import { getKeybind } from '../ui/Settings.js'

// PC input: Pointer-Lock mouse look, WASD/arrows, Space jump, Shift
// sprint, Ctrl/C crouch, E/LMB interact, F/RMB use item, 1–9 + wheel
// hotbar. All game-state decisions stay in main via callbacks; this
// class only translates raw input events. Movement keys are pushed
// into controller.keys (the shared Set PlayerController reads).
//
// Anything typed into a text field (the START panel's level search, settings
// inputs) is NOT game input: those events are dropped before the movement
// keys, the hotbar digits and the Space/arrow preventDefault run, so "level 2"
// can be typed with a space and the arrow keys still move the caret.

// real text entry surfaces — a focused <input type=range> is not one
function isTextEntry(target) {
  if (!target) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag !== 'INPUT') return false
  const type = (target.getAttribute('type') || 'text').toLowerCase()
  return !['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file'].includes(type)
}

export class PCControls {
  constructor({ canvas, controller, isTouch, getState, onUse, onInteract, onCloseNote, onSelectDigit, onCycle, sens }) {
    this.canvas = canvas
    this.controller = controller
    this.isTouch = !!isTouch
    this.getState = getState
    this.onUse = onUse
    this.onInteract = onInteract
    this.onCloseNote = onCloseNote
    this.onSelectDigit = onSelectDigit
    this.onCycle = onCycle
    this.sens = typeof sens === 'function' ? sens : () => 1
    const matches = (code, action) => getKeybind(action).includes(code)

    document.addEventListener('contextmenu', (e) => e.preventDefault())
    if (this.isTouch) return

    document.addEventListener('mousemove', (e) => {
      if (this.locked && this.getState() === 'playing') {
        this.controller.lookDelta(e.movementX, e.movementY, 0.0023 * this.sens())
      }
    })
    canvas.addEventListener('mousedown', () => {
      if (this.getState() === 'playing' && !this.locked) this.lockPointer()
    })
    document.addEventListener('mousedown', (e) => {
      if (this.getState() !== 'playing' || !this.locked) return
      if (e.button === 0) this.onInteract() // left click: pick up / interact
      else if (e.button === 2) this.onUse() // right click: use held item
    })
    document.addEventListener('wheel', (e) => {
      if (this.getState() !== 'playing' || !e.deltaY) return
      this.onCycle(e.deltaY > 0 ? 1 : -1) // middle mouse wheel: change hotbar slot
    }, { passive: true })

    document.addEventListener('keydown', (e) => {
      if (isTextEntry(e.target)) return
      const state = this.getState()
      const jump = matches(e.code, 'jump')
      const interact = matches(e.code, 'interact')
      const use = matches(e.code, 'use')
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) || jump) e.preventDefault()
      if (state === 'reading') {
        if (interact || use || e.code === 'Enter' || e.code === 'Escape') this.onCloseNote()
        return
      }
      if (state !== 'playing') return
      this.controller.keys.add(e.code)
      if (jump && !e.repeat) this.controller.queueJump()
      if (interact && !e.repeat) this.onInteract()
      if (use && !e.repeat) this.onUse()
      if (e.code.startsWith('Digit')) {
        const n = parseInt(e.code.slice(5), 10)
        if (n >= 1 && n <= 9) this.onSelectDigit(n)
      }
    })
    document.addEventListener('keyup', (e) => this.controller.keys.delete(e.code))
  }

  get locked() {
    return document.pointerLockElement === this.canvas
  }

  lockPointer() {
    if (this.isTouch) return
    try {
      const p = this.canvas.requestPointerLock()
      if (p && p.catch) p.catch(() => {})
    } catch (e) { /* user-gesture cooldown — next click retries */ }
  }
}
