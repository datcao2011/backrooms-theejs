import * as THREE from 'three'

// Pickup/prop mesh builders shared by the level builders.
// ---------- small prop builders (pickup visuals) ----------
export function thermosMesh(rng) {
  const g = new THREE.Group()
  const colors = [0xd8cfb8, 0xc96a3a, 0x5f8a8b, 0xb8a888]
  const bodyMat = new THREE.MeshStandardMaterial({ color: colors[(rng() * colors.length) | 0], metalness: 0.65, roughness: 0.38 })
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.058, 0.23, 18), bodyMat)
  body.position.y = 0.115; body.castShadow = true
  const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.055, 0.045, 18), bodyMat)
  shoulder.position.y = 0.25
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.055, 18),
    new THREE.MeshStandardMaterial({ color: 0x8a3324, metalness: 0.3, roughness: 0.5 }))
  cap.position.y = 0.295; cap.castShadow = true
  const label = new THREE.Mesh(new THREE.CylinderGeometry(0.0575, 0.0575, 0.07, 18, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf2ead2, roughness: 0.8 }))
  label.position.y = 0.13
  g.add(body, shoulder, cap, label)
  return g
}
export function energyBarMesh() {
  const g = new THREE.Group()
  const wrap = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.035, 0.055),
    new THREE.MeshStandardMaterial({ color: 0xa8232a, roughness: 0.45, metalness: 0.25 }))
  wrap.position.y = 0.02; wrap.castShadow = true
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.037, 0.057),
    new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.35, metalness: 0.7 }))
  stripe.position.y = 0.02
  g.add(wrap, stripe)
  return g
}
export function batteryMesh() {
  const g = new THREE.Group()
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.1, 14),
    new THREE.MeshStandardMaterial({ color: 0x2c2c30, metalness: 0.6, roughness: 0.4 }))
  body.position.y = 0.05; body.castShadow = true
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.04, 14),
    new THREE.MeshStandardMaterial({ color: 0xe8c96a, metalness: 0.4, roughness: 0.5 }))
  band.position.y = 0.055
  const nub = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.018, 10),
    new THREE.MeshStandardMaterial({ color: 0xc0c0c0, metalness: 0.9, roughness: 0.3 }))
  nub.position.y = 0.108
  g.add(body, band, nub)
  return g
}
export function flashlightPropMesh() {
  const g = new THREE.Group()
  const dark = new THREE.MeshStandardMaterial({ color: 0x242428, metalness: 0.7, roughness: 0.4 })
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.17, 14), dark)
  body.rotation.z = Math.PI / 2
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.033, 0.06, 14), dark)
  head.rotation.z = Math.PI / 2; head.position.x = 0.11
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.04, 14),
    new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xffdf8a, emissiveIntensity: 0.7, roughness: 0.2 }))
  lens.rotation.y = Math.PI / 2; lens.position.x = 0.142
  g.add(body, head, lens)
  g.traverse((m) => { if (m.isMesh) m.castShadow = true })
  return g
}
export function camcorderPropMesh() {
  const g = new THREE.Group()
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d1d20, metalness: 0.4, roughness: 0.55 })
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.115, 0.09), dark)
  body.position.y = 0.06; body.castShadow = true
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.037, 0.05, 16), dark)
  lens.rotation.x = Math.PI / 2; lens.position.set(-0.07, 0.065, 0.065)
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.026, 16),
    new THREE.MeshStandardMaterial({ color: 0x88bbff, emissive: 0x2a4a88, emissiveIntensity: 0.8, metalness: 0.9, roughness: 0.1 }))
  glass.position.set(-0.07, 0.065, 0.092)
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0x39503c, emissiveIntensity: 0.55 }))
  screen.position.set(0.07, 0.065, 0.047)
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.03), dark)
  handle.position.set(0, 0.135, 0)
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.242, 0.018, 0.092),
    new THREE.MeshStandardMaterial({ color: 0xb03030, roughness: 0.5 }))
  stripe.position.y = 0.035
  g.add(body, lens, glass, screen, handle, stripe)
  return g
}
// Object 15 "Firesalt": a waxed pouch of orange crystals that burn cold
export function firesaltMesh() {
  const g = new THREE.Group()
  const pouch = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.062, 0.1, 12),
    new THREE.MeshStandardMaterial({ color: 0x7a5c38, roughness: 0.95 }))
  pouch.position.y = 0.05; pouch.castShadow = true
  const tie = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.008, 6, 14),
    new THREE.MeshStandardMaterial({ color: 0x4a3820, roughness: 0.9 }))
  tie.rotation.x = Math.PI / 2; tie.position.y = 0.095
  const saltMat = new THREE.MeshStandardMaterial({ color: 0xff9a3a, emissive: 0xff6a1a, emissiveIntensity: 1.4, roughness: 0.4 })
  g.add(pouch, tie)
  for (let i = 0; i < 6; i++) {
    const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.016 + (i % 3) * 0.005), saltMat)
    c.position.set(Math.cos(i * 2.4) * 0.035, 0.115 + (i % 2) * 0.012, Math.sin(i * 2.4) * 0.035)
    c.rotation.set(i, i * 1.7, 0)
    g.add(c)
  }
  return g
}
// Level 4 staff keycard: a worn plastic card with a lanyard loop
export function keycardMesh() {
  const g = new THREE.Group()
  const card = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.012, 0.105),
    new THREE.MeshStandardMaterial({ color: 0xc9a21c, roughness: 0.45, metalness: 0.1, emissive: 0x20140a, emissiveIntensity: 0.4 }))
  card.castShadow = true
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.014, 0.03),
    new THREE.MeshStandardMaterial({ color: 0x2c2c30, roughness: 0.6 }))
  stripe.position.set(0, 0.001, -0.028)
  const chip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.015, 0.035),
    new THREE.MeshStandardMaterial({ color: 0xd8b62c, roughness: 0.35, metalness: 0.6 }))
  chip.position.set(-0.045, 0.001, 0.018)
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.005, 6, 14),
    new THREE.MeshStandardMaterial({ color: 0x7a2f22, roughness: 0.9 }))
  loop.rotation.x = Math.PI / 2; loop.position.set(0.095, 0.01, 0)
  g.add(card, stripe, chip, loop)
  return g
}
// Object 17 "Liquid Silence": a glass jar of something that swallows light too
export function silenceMesh() {
  const g = new THREE.Group()
  const goo = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.054, 0.12, 16),
    new THREE.MeshStandardMaterial({ color: 0x030304, roughness: 0.16, envMapIntensity: 0.12 }))
  goo.position.y = 0.065; goo.castShadow = true
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.06, 0.18, 16, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xb9c6c8, metalness: 0.1, roughness: 0.12, transparent: true, opacity: 0.28 }))
  glass.position.y = 0.092
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.03, 16),
    new THREE.MeshStandardMaterial({ color: 0x74787c, metalness: 0.7, roughness: 0.45 }))
  lid.position.y = 0.195
  const tag = new THREE.Mesh(new THREE.CylinderGeometry(0.0605, 0.0605, 0.045, 16, 1, true, 0, 2.2),
    new THREE.MeshStandardMaterial({ color: 0xd8d2bd, roughness: 0.9 }))
  tag.position.y = 0.12
  g.add(goo, glass, lid, tag)
  return g
}
