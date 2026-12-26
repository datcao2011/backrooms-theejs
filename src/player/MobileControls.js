// Touch input: dynamic left joystick (analog move; drag far = full
// speed), right-side drag look, and ergonomic action buttons
// (Jump / Crouch-toggle / Sprint-toggle / DIVE / Interact / Use).
// Writes into controller.touchMove / touchSprint / touchCrouch / touchUp /
// touchDive. In water the JUMP button swims up while held and DIVE is a
// toggle, so a thumb can hold the surface or sink without fighting the pad.

const $ = (id) => document.getElementById(id)

export class MobileControls {
  constructor(controller, { onUse, onInteract, getState, sens }) {
    this.controller = controller
    this.onUse = onUse
    this.onInteract = onInteract
    this.getState = getState
    this.sens = typeof sens === 'function' ? sens : () => 1
    this.layer = $('touchLayer')
    this.joyBase = $('joyBase')
    this.joyStick = $('joyStick')
    this.btnInteract = $('btnInteract')
    this.joy = { id: null, ox: 0, oy: 0 }
    this.look = { id: null, lx: 0, ly: 0 }
    this._bindJoystick()
    this._bindLook()
    this._installZoomGuards()
    this._bindHold('btnJump', () => this.controller.queueJump(), (down) => {
      this.controller.touchUp = down
    })
    this._bindToggle('btnDive', (v) => { this.controller.touchDive = v })
    this._bindHold('btnUse', () => this.onUse())
    this._bindHold('btnInteract', () => { if (this.getState() === 'playing') this.onInteract() })
    this._bindToggle('btnCrouch', (v) => { this.controller.touchCrouch = v })
    this._bindToggle('btnSprint', (v) => { this.controller.touchSprint = v })
  }

  show() { this.layer.classList.remove('hidden') }
  hide() {
    this.layer.classList.add('hidden')
    this.reset()
  }

  reset() {
    this.controller.touchMove.x = 0
    this.controller.touchMove.z = 0
    this.controller.touchCrouch = false
    this.controller.touchSprint = false
    this.controller.touchDive = false
    this.controller.touchUp = false
    this.joy.id = null
    this.look.id = null
    this.joyBase.classList.add('hidden')
    for (const id of ['btnCrouch', 'btnSprint', 'btnJump', 'btnUse', 'btnInteract', 'btnDive']) {
      $(id).classList.remove('on')
    }
    this.setInteractGlow(false)
  }

  setInteractGlow(active) {
    this.btnInteract.classList.toggle('glow', !!active)
  }

  // iOS Safari zoom guards. `user-scalable=no` is unreliable there, and
  // two simultaneous touches (joystick + look, or finger + button tap)
  // look like a pinch to Safari. While playing we therefore:
  //  - swallow gesturestart/gesturechange (pinch zoom),
  //  - preventDefault touchmove (scroll / rubber-band / zoom drift),
  //  - preventDefault a second touchend within 350ms (double-tap zoom).
  // All game actions run on pointerdown/pointermove, which are
  // unaffected by touchend/touchmove default prevention.
  _installZoomGuards() {
    const active = () => {
      const s = this.getState()
      return s === 'playing' || s === 'reading' || s === 'ending'
    }
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
      document.addEventListener(type, (e) => { if (active()) e.preventDefault() }, { passive: false })
    }
    document.addEventListener('touchmove', (e) => {
      if (!active()) return
      // The note reader must stay scrollable on touch screens — the
      // Manila note is long and its close button sits below the text.
      // Blocking touchmove here (previous bug) trapped the player.
      if (e.target && e.target.closest && e.target.closest('#notePaper')) return
      e.preventDefault()
    }, { passive: false })
    let lastTouchEnd = 0
    document.addEventListener('touchend', (e) => {
      if (!active()) return
      const now = Date.now()
      if (now - lastTouchEnd < 350) e.preventDefault()
      lastTouchEnd = now
    }, { passive: false })
    document.addEventListener('dblclick', (e) => { if (active()) e.preventDefault() })
  }

  _bindJoystick() {
    const zone = $('joyZone')
    zone.addEventListener('pointerdown', (e) => {
      if (this.getState() !== 'playing') return
      this.joy.id = e.pointerId; this.joy.ox = e.clientX; this.joy.oy = e.clientY
      this.joyBase.classList.remove('hidden')
      this.joyBase.style.left = `${e.clientX}px`; this.joyBase.style.top = `${e.clientY}px`
      this.joyStick.style.transform = 'translate(0,0)'
      try { zone.setPointerCapture(e.pointerId) } catch (_) {}
      e.preventDefault()
    })
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joy.id) return
      let dx = e.clientX - this.joy.ox, dy = e.clientY - this.joy.oy
      const len = Math.hypot(dx, dy), max = 52
      if (len > max) { dx *= max / len; dy *= max / len }
      this.joyStick.style.transform = `translate(${dx}px,${dy}px)`
      let mx = dx / max, mz = -dy / max
      if (Math.hypot(mx, mz) < 0.14) { mx = 0; mz = 0 }
      this.controller.touchMove.x = mx
      this.controller.touchMove.z = mz
      e.preventDefault()
    })
    const end = (e) => {
      if (e.pointerId !== this.joy.id) return
      this.joy.id = null
      this.controller.touchMove.x = 0
      this.controller.touchMove.z = 0
      this.joyBase.classList.add('hidden')
    }
    zone.addEventListener('pointerup', end)
    zone.addEventListener('pointercancel', end)
  }

  _bindLook() {
    const area = $('lookArea')
    area.addEventListener('pointerdown', (e) => {
      if (this.getState() !== 'playing' || this.look.id !== null) return
      this.look.id = e.pointerId; this.look.lx = e.clientX; this.look.ly = e.clientY
      try { area.setPointerCapture(e.pointerId) } catch (_) {}
      e.preventDefault()
    })
    area.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.look.id) return
      this.controller.lookDelta(e.clientX - this.look.lx, e.clientY - this.look.ly, 0.0044 * this.sens())
      this.look.lx = e.clientX; this.look.ly = e.clientY
      e.preventDefault()
    })
    const end = (e) => { if (e.pointerId === this.look.id) this.look.id = null }
    area.addEventListener('pointerup', end)
    area.addEventListener('pointercancel', end)
  }

  _bindHold(id, down, onChange = null) {
    const el = $(id)
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation()
      el.classList.add('on')
      if (onChange) onChange(true)
      down()
    })
    const release = (e) => {
      e.preventDefault(); el.classList.remove('on')
      if (onChange) onChange(false)
    }
    el.addEventListener('pointerup', release)
    el.addEventListener('pointercancel', release)
    el.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  _bindToggle(id, apply) {
    const el = $(id)
    let state = false
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation()
      state = !state
      apply(state)
      el.classList.toggle('on', state)
    })
    el.addEventListener('contextmenu', (e) => e.preventDefault())
  }
}
