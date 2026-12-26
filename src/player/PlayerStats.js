// Wanderer survival stats: stamina (sprint/jump), sanity (monotony,
// darkness and the hum erode it; the Manila Room and Almond Water restore
// it) and flashlight battery. Pure state — main owns the consequences
// (collapse at zero sanity, dead-flashlight events).

export class PlayerStats {
  constructor() {
    this.reset()
  }

  reset() {
    this.stamina = 100
    this.sanity = 100
    this.battery = 1
    this.staminaDelay = 0 // seconds before regen resumes
  }

  spendStamina(n, delay = 1.2) {
    this.stamina = Math.max(0, this.stamina - n)
    this.staminaDelay = Math.max(this.staminaDelay, delay)
  }

  restore({ stamina = 0, sanity = 0 } = {}) {
    this.stamina = Math.min(100, this.stamina + stamina)
    this.sanity = Math.min(100, this.sanity + sanity)
  }

  // Drains flashlight battery. Returns true on the frame it dies.
  drainBattery(dt) {
    if (this.battery <= 0) return false
    this.battery = Math.max(0, this.battery - dt / 260)
    return this.battery <= 0
  }

  chargeBattery(amount) {
    this.battery = Math.min(1, this.battery + amount)
  }

  update(dt, { sprinting = false, moving = false, crouching = false, inManila = false, dark = false, figureActive = false, sanityDrain = null } = {}) {
    // stamina: sprint drains, regen after a short delay (faster crouched)
    if (sprinting && moving) {
      this.stamina = Math.max(0, this.stamina - 15 * dt)
      this.staminaDelay = 1.0
    } else {
      this.staminaDelay -= dt
      if (this.staminaDelay <= 0) {
        this.stamina = Math.min(100, this.stamina + (crouching ? 15 : 10) * dt)
      }
    }
    // sanity: the Manila Room is calm; darkness + stillness + being
    // watched by something that isn't there are not. `sanityDrain` lets a
    // level override that passive drain: 0 holds sanity still, a positive
    // number applies a fixed drain instead (and outranks safe-room regen),
    // null keeps the normal darkness/stillness/figure rules.
    const forced = typeof sanityDrain === 'number' ? sanityDrain : null
    if (inManila && !(forced > 0)) {
      this.sanity = Math.min(100, this.sanity + 4.5 * dt)
    } else {
      let drain
      if (forced !== null) drain = forced
      else {
        drain = dark ? 1.7 : 0.5
        if (!moving && dark) drain += 0.7
        if (figureActive) drain += 1.2
      }
      this.sanity = Math.max(0, this.sanity - drain * dt)
    }
  }

  get exhausted() { return this.stamina <= 1 }
}
