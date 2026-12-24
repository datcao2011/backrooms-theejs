// PC input: Pointer-Lock mouse look, WASD/arrows, Space jump, Shift
// sprint, Ctrl/C crouch, E interact, F/click use item, 1–9 + wheel
// hotbar. All game-state decisions stay in main via callbacks; this
// class only translates raw input events. Movement keys are pushed
// into controller.keys (the shared Set PlayerController reads).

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
      if (this.getState() === 'playing' && this.locked && e.button === 0) this.onUse()
    })
    document.addEventListener('wheel', (e) => {
      if (this.getState() !== 'playing') return
      this.onCycle(e.deltaY > 0 ? 1 : -1)
    }, { passive: true })

    document.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault()
      const state = this.getState()
      if (state === 'reading') {
        if (e.code === 'KeyE' || e.code === 'KeyF' || e.code === 'Enter' || e.code === 'Escape') this.onCloseNote()
        return
      }
      if (state !== 'playing') return
      this.controller.keys.add(e.code)
      if (e.code === 'Space') this.controller.queueJump()
      if (e.code === 'KeyE' && !e.repeat) this.onInteract()
      if (e.code === 'KeyF' && !e.repeat) this.onUse()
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
