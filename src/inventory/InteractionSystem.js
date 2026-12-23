import * as THREE from 'three'

// Center-screen raycast targeting for pickups and the noclip wall:
// drives the "[E] Pick up …" prompt, the pickup ring highlight and the
// mobile Interact-button glow. Returns {type:'pickup',rec} |
// {type:'exit'} | null via this.targeted.

const PROMPTS = {
  almond: 'Pick up <b>Almond Water</b>', energy: 'Pick up <b>Energy Bar</b>',
  battery: 'Pick up <b>Battery</b>', flashlight: 'Pick up <b>Flashlight</b>',
  camcorder: 'Pick up <b>VHS Camcorder</b>', note: 'Read the <b>note</b>',
  crate: 'Pry open the <b>supply crate</b>'
}

export class InteractionSystem {
  constructor({ roots, camera, promptEl, glowEl = null, isTouch = false }) {
    this.roots = roots
    this.camera = camera
    this.promptEl = promptEl
    this.glowEl = glowEl
    this.isTouch = isTouch
    this.targeted = null
    this.raycaster = new THREE.Raycaster()
    this.raycaster.far = 4
  }

  findTarget() {
    this.raycaster.setFromCamera({ x: 0, y: 0 }, this.camera)
    const hits = this.raycaster.intersectObjects(this.roots, true)
    for (const h of hits) {
      let obj = h.object
      while (obj && !obj.userData.pickup && obj.name !== 'exitWall') obj = obj.parent
      if (!obj) continue
      if (obj.name === 'exitWall') {
        if (h.distance <= 3.2) return { type: 'exit', dist: h.distance }
        continue
      }
      const rec = obj.userData.pickup
      if (rec && !rec.taken) return { type: 'pickup', rec, dist: h.distance }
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
        this.promptEl.innerHTML = t.type === 'exit'
          ? '[<b>E</b>] step through — <b>NOCLIP</b>'
          : `[<b>E</b>] ${PROMPTS[t.rec.type] || ''}`
        this.promptEl.classList.toggle('hidden', this.isTouch)
      } else {
        this.promptEl.classList.add('hidden')
      }
    }
    if (this.glowEl) this.glowEl.classList.toggle('glow', !!t && this.isTouch)
    return t
  }
}
