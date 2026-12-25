import * as THREE from 'three'
import { getKeybind } from '../ui/Settings.js'
import { formatKey } from '../ui/Keybinds.js'

// Center-screen raycast targeting for pickups, level fixtures you can use
// (doors, breakers — anything with userData.use) and the noclip wall:
// drives the current interact-key / LMB prompt, the pickup ring highlight and
// the mobile Interact-button glow. Returns {type:'pickup',rec} |
// {type:'use',rec} | {type:'exit'} | null via this.targeted.
// `use` records: { prompt: html, disabled?: bool, range?: m, … } — what they
// do is the level's business (world.interact(rec)).

const PROMPTS = {
  almond: 'Pick up <b>Almond Water</b>', energy: 'Pick up <b>Energy Bar</b>',
  battery: 'Pick up <b>Battery</b>', flashlight: 'Pick up <b>Flashlight</b>',
  camcorder: 'Pick up <b>VHS Camcorder</b>', note: 'Read the <b>note</b>',
  crate: 'Pry open the <b>supply crate</b>', silence: 'Pick up <b>Liquid Silence</b>',
  firesalt: 'Pick up <b>Firesalt</b>', keycard: 'Take the <b>staff keycard</b>'
}

export class InteractionSystem {
  constructor({ roots, camera, promptEl, glowEl = null, isTouch = false }) {
    this.roots = roots
    this.camera = camera
    this.promptEl = promptEl
    this.glowEl = glowEl
    this.isTouch = isTouch
    this.targeted = null
    this.canReach = null // optional (rec) => bool: a level can veto targets behind walls
    this.raycaster = new THREE.Raycaster()
    this.raycaster.far = 4
  }

  findTarget() {
    this.raycaster.setFromCamera({ x: 0, y: 0 }, this.camera)
    const hits = this.raycaster.intersectObjects(this.roots, true)
    for (const h of hits) {
      let obj = h.object
      while (obj && !obj.userData.pickup && !obj.userData.use && obj.name !== 'exitWall') obj = obj.parent
      if (!obj) continue
      if (obj.name === 'exitWall') {
        if (h.distance <= 3.2) return { type: 'exit', dist: h.distance }
        continue
      }
      const use = obj.userData.use
      if (use) {
        if (use.disabled || h.distance > (use.range || 2.4)) continue
        if (this.canReach && !this.canReach(use)) continue
        return { type: 'use', rec: use, dist: h.distance }
      }
      const rec = obj.userData.pickup
      if (rec && !rec.taken && (!this.canReach || this.canReach(rec))) return { type: 'pickup', rec, dist: h.distance }
    }
    return null
  }

  // enabled=false clears the target/prompt (title, reading, ending…)
  update(enabled) {
    const t = enabled ? this.findTarget() : null
    if (t !== this.targeted) {
      if (this.targeted && this.targeted.type === 'pickup') this.targeted.rec.ring.scale.set(1, 1, 1)
      this.targeted = t
      if (t && t.type === 'pickup') t.rec.ring.scale.set(1.5, 1.5, 1.5)
    }
    if (this.promptEl) {
      if (t) {
        const keys = getKeybind('interact').map(formatKey).join(' / ') || 'E'
        const interactLabel = this.isTouch ? keys : `${keys} / LMB`
        this.promptEl.innerHTML = t.type === 'exit'
          ? `[<b>${interactLabel}</b>] step through — <b>NOCLIP</b>`
          : `[<b>${interactLabel}</b>] ${(t.type === 'use' ? t.rec.prompt : PROMPTS[t.rec.type]) || ''}`
        this.promptEl.classList.toggle('hidden', this.isTouch)
      } else {
        this.promptEl.classList.add('hidden')
      }
    }
    if (this.glowEl) this.glowEl.classList.toggle('glow', !!t && this.isTouch)
    return t
  }
}
