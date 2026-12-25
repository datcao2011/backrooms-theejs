import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ROAD_HALF, WALL_H, LEN, MEDIAN_HALF, SAFE_R, TUNNEL } from './level69.js'
import { thermosMesh, energyBarMesh, batteryMesh } from '../props/propBuilders.js'

// Builds Level 69 "The Road Trip of Affliction": the road, the walls, the
// cars nobody came back for, the fog that will not come near them, and the
// service tunnel at the far end. Entities are the Beings From Above (legs out
// of the dark the moment you leave a car's bubble), the Whispers (sanity),
// and the things you only ever hear in the other lane.
//
// The level's one rule, and everything else follows from it: the road is safe
// where a car is, and nowhere else. Staying out of the bubbles builds
// `danger`; at the far end of it the legs come down and put you back in a
// seat. Consequences (sanity, toasts, sound, teleporting the player) belong
// to main.js via `events` and `playerEffect`.

const UP = new THREE.Vector3(0, 1, 0)
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _sc = new THREE.Vector3()
const _col = new THREE.Color()

const ROAD_Z0 = -40, ROAD_Z1 = LEN + 40  // drawn well past the playable ends; fog eats the difference
const END_Z = LEN - 2                    // the barrier line you cannot walk past

const CAR_SPEC = {
  0: { L: 4.52, W: 1.84, bodyH: 0.62, bodyY: 0.68, cabL: 2.20, cabH: 0.58, cabY: 1.26, bed: false },
  1: { L: 4.88, W: 1.90, bodyH: 0.68, bodyY: 0.72, cabL: 2.92, cabH: 0.64, cabY: 1.32, bed: false },
  2: { L: 5.32, W: 1.96, bodyH: 0.60, bodyY: 0.80, cabL: 1.90, cabH: 0.74, cabY: 1.36, bed: true }
}

export function buildLevel69(level, tex) {
  const group = new THREE.Group()
  group.name = 'level69'
  const colliders = [], fixtures = [], pickups = [], uses = [], events = []
  const blockers = []   // car / wreck boxes: line of sight + canReach
  const playerEffect = { sanity: 0, slow: 1, exposure: 0 }
  const disposables = { geo: [], mat: [], tex: [] }
  const track = (o, k) => { disposables[k].push(o); return o }
  const std = (o) => track(new THREE.MeshStandardMaterial(o), 'mat')
  const stdVC = (o) => std({ vertexColors: true, ...o })
  const basic = (o) => track(new THREE.MeshBasicMaterial(o), 'mat')
  const rng = level.rng
  const { cars, lamps, wrecks, cones, barrels, tyres, puddles, litter, tunnelLights } = level

  // ============================ merged bins ============================
  // Everything static is baked into one mesh per material: the whole road is a
  // handful of draw calls, and the fog does the culling anyway.
  const bins = new Map()
  function bin(name, mat, opt = {}) {
    let b = bins.get(name)
    if (!b) { b = { mat, geos: [], cast: true, receive: true, ...opt }; bins.set(name, b) }
    return b
  }
  bin('road', stdVC({ map: tex.highwayAsphalt.map, bumpMap: tex.highwayAsphalt.bump, bumpScale: 0.7, roughness: 0.88, metalness: 0.04 }), { cast: false })
  bin('wet', stdVC({ map: tex.highwayAsphalt.map, roughness: 0.06, metalness: 0.62, color: 0x6a7278, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { cast: false })
  bin('paint', stdVC({ roughness: 0.6, metalness: 0, emissive: 0x0b0b09, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), { cast: false })
  bin('conc', stdVC({ map: tex.highwayWall.map, bumpMap: tex.highwayWall.bump, bumpScale: 0.45, roughness: 0.95, metalness: 0.02 }))
  bin('metal', stdVC({ map: tex.rust, roughness: 0.44, metalness: 0.78 }))
  bin('rust', stdVC({ map: tex.rust, roughness: 0.86, metalness: 0.34 }))
  bin('body', stdVC({ roughness: 0.26, metalness: 0.52, envMapIntensity: 0.3 }))
  bin('glass', stdVC({ roughness: 0.08, metalness: 0.55, transparent: true, opacity: 0.52, side: THREE.DoubleSide }), { cast: false })
  bin('rubber', stdVC({ roughness: 0.95, metalness: 0.02 }))
  bin('paper', stdVC({ map: tex.paper, roughness: 0.92, metalness: 0 }), { cast: false })
  bin('emit', basic({ vertexColors: true, toneMapped: false }), { cast: false, receive: false })
  bin('glow', basic({ map: tex.glowSpot, vertexColors: true, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide }), { cast: false, receive: false })
  bin('beam', basic({ vertexColors: true, transparent: true, opacity: 0.045, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), { cast: false, receive: false })
  bin('dark', basic({ color: 0x020203, fog: false }), { cast: false, receive: false })
  let FRAME = null // world transform applied to everything pushed (car / wreck local space)
  function push(name, geo, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    if (rx) geo.rotateX(rx)
    if (rz) geo.rotateZ(rz)
    if (ry) geo.rotateY(ry)
    geo.translate(x, y, z)
    if (FRAME) geo.applyMatrix4(FRAME)
    bins.get(name).geos.push(geo)
    return geo
  }
  function tintRGB(geo, r, g, b) {
    const n = geo.attributes.position.count
    const a = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { a[i * 3] = r; a[i * 3 + 1] = g; a[i * 3 + 2] = b }
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3))
    return geo
  }
  const tint = (geo, hex) => { _col.set(hex); return tintRGB(geo, _col.r, _col.g, _col.b) }
  // vertex colours fading along local Y (0 at the base, 1 at the apex) — light
  // cones and shafts die out with distance instead of ending on a hard edge
  function tintGradY(geo, cApex, cBase) {
    const p = geo.attributes.position
    const a = new Float32Array(p.count * 3)
    const h = geo.parameters.height || 1
    _col.set(cApex); const ar = _col.r, ag = _col.g, ab = _col.b
    _col.set(cBase); const br = _col.r, bg = _col.g, bb = _col.b
    for (let i = 0; i < p.count; i++) {
      const t = Math.min(1, Math.max(0, (p.getY(i) + h / 2) / h))
      a[i * 3] = br + (ar - br) * t
      a[i * 3 + 1] = bg + (ag - bg) * t
      a[i * 3 + 2] = bb + (ab - bb) * t
    }
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3))
    return geo
  }
  // Box with UVs measured in world metres, per face, so a 340 m wall and a
  // 0.4 m bumper both get a `uvPer`-metre texture tile instead of a smear.
  function bgeo(w, h, d, uvPer = 2.4) {
    const g = new THREE.BoxGeometry(w, h, d)
    const uv = g.attributes.uv
    const faceDims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]] // +x -x +y -y +z -z
    for (let f = 0; f < 6; f++) {
      const [su, sv] = faceDims[f]
      for (let i = 0; i < 4; i++) {
        const k = f * 4 + i
        uv.setXY(k, uv.getX(k) * su / uvPer, uv.getY(k) * sv / uvPer)
      }
    }
    return g
  }
  function box(name, hex, w, h, d, x = 0, y = 0, z = 0, ry = 0, uvPer = 2.4) {
    return push(name, tint(bgeo(w, h, d, uvPer), hex), x, y, z, ry)
  }
  function cyl(name, hex, r, r2, len, x = 0, y = 0, z = 0, axis = 'y', seg = 10) {
    const g = new THREE.CylinderGeometry(r2, r, len, seg, 1)
    if (axis === 'x') g.rotateZ(Math.PI / 2)
    else if (axis === 'z') g.rotateX(Math.PI / 2)
    return push(name, tint(g, hex), x, y, z)
  }

  // ============================ the road ============================
  // slab, shoulders, lane paint, the poured centre barrier (with the gaps the
  // road crews left), guard rails, and the walls that make the level a corridor.
  push('road', tint(bgeo(ROAD_HALF * 2, 0.6, ROAD_Z1 - ROAD_Z0, 7.5), 0xffffff), 0, -0.3, (ROAD_Z0 + ROAD_Z1) / 2)
  // concrete shoulder strip along each wall, a touch proud of the asphalt
  for (const s of [-1, 1]) {
    push('conc', tint(bgeo(1.0, 0.14, ROAD_Z1 - ROAD_Z0, 3), 0x8d8a80), s * (ROAD_HALF - 0.5), -0.06, (ROAD_Z0 + ROAD_Z1) / 2)
  }
  // lane paint: double yellow at the median, white edge lines, dashed centres
  for (const s of [-1, 1]) {
    for (const off of [0.62, 0.84]) box('paint', 0xb09a44, 0.14, 0.03, END_Z - 4, s * off, 0.03, END_Z / 2)
    box('paint', 0xb8b3a4, 0.16, 0.03, END_Z - 4, s * (ROAD_HALF - 1.05), 0.03, END_Z / 2)
    for (let z = 8; z < END_Z - 4; z += 9.5) box('paint', 0xb8b3a4, 0.15, 0.03, 3.0, s * (ROAD_HALF * 0.55), 0.03, z)
  }
  // the median: 34 m of barrier, 6 m of gap, all the way down
  const medianSegs = []
  for (let z = 2; z < END_Z - 4; z += 40) medianSegs.push({ z0: z, z1: Math.min(END_Z - 4, z + 34) })
  for (const seg of medianSegs) {
    const len = seg.z1 - seg.z0, cz = (seg.z0 + seg.z1) / 2
    push('conc', tint(bgeo(0.86, 0.42, len, 2.4), 0x8a877c), 0, 0.21, cz)
    push('conc', tint(bgeo(0.52, 0.62, len, 2.4), 0x939085), 0, 0.72, cz)
    push('metal', tint(new THREE.BoxGeometry(0.6, 0.06, len), 0x8e959a), 0, 1.05, cz)
    // reflectors every 8 m, both faces, catching the headlights
    for (let z = seg.z0 + 3; z < seg.z1 - 1; z += 8) {
      for (const s of [-1, 1]) push('emit', tintRGB(new THREE.BoxGeometry(0.02, 0.09, 0.16), 1.5, 0.34, 0.16), s * 0.44, 0.9, z)
    }
    colliders.push({ minX: -MEDIAN_HALF - 0.06, maxX: MEDIAN_HALF + 0.06, minZ: seg.z0, maxZ: seg.z1 })
  }
  // guard rails: a run of posts and a beam on both sides, skipping the tunnel
  function guardRail(side) {
    const x = side * (ROAD_HALF - 0.55)
    const runs = []
    if (side > 0) runs.push([ROAD_Z0, TUNNEL.z0], [TUNNEL.z1, ROAD_Z1])
    else runs.push([ROAD_Z0, ROAD_Z1])
    for (const [z0, z1] of runs) {
      for (let z = z0; z < z1; z += 4.2) {
        push('metal', tint(new THREE.BoxGeometry(0.09, 0.78, 0.09), 0x6f7276), x, 0.39, z)
      }
      push('metal', tint(bgeo(0.07, 0.34, z1 - z0, 3), 0x878b8e), x + side * 0.03, 0.66, (z0 + z1) / 2)
      push('metal', tint(bgeo(0.05, 0.16, z1 - z0, 3), 0x74777a), x + side * 0.03, 0.34, (z0 + z1) / 2)
    }
  }
  guardRail(-1); guardRail(1)

  // the walls: form-board concrete, a proud cap, pilasters every 12 m
  function wallRun(side, z0, z1) {
    if (z1 - z0 < 0.2) return
    const cx = side * (ROAD_HALF + 0.32)
    push('conc', tint(bgeo(0.64, WALL_H, z1 - z0, 3.2), 0x9a978c), cx, WALL_H / 2, (z0 + z1) / 2)
    push('conc', tint(bgeo(1.02, 0.16, z1 - z0, 3.2), 0x8b887e), cx, WALL_H + 0.06, (z0 + z1) / 2)
    for (let z = z0; z < z1; z += 12) {
      push('conc', tint(bgeo(0.24, WALL_H, 0.62, 3.2), 0xa29f93), side * (ROAD_HALF - 0.02), WALL_H / 2, z)
    }
  }
  wallRun(-1, ROAD_Z0, ROAD_Z1)
  wallRun(1, ROAD_Z0, TUNNEL.z0)
  wallRun(1, TUNNEL.z1, ROAD_Z1)
  colliders.push({ minX: -ROAD_HALF - 0.65, maxX: -ROAD_HALF + 0.42, minZ: ROAD_Z0, maxZ: ROAD_Z1 })
  colliders.push({ minX: ROAD_HALF - 0.42, maxX: ROAD_HALF + 0.65, minZ: ROAD_Z0, maxZ: TUNNEL.z0 })
  colliders.push({ minX: ROAD_HALF - 0.42, maxX: ROAD_HALF + 0.65, minZ: TUNNEL.z1, maxZ: ROAD_Z1 })

  // ---------- roadworks at both ends: this is as far as the road goes ----------
  function barrierLine(z, dir) {
    for (let x = -ROAD_HALF + 1.1; x < ROAD_HALF - 0.6; x += 2.1) {
      // striped plastic barrier, the kind that stops a car and not a person
      push('body', tint(new THREE.BoxGeometry(1.9, 0.62, 0.42), 0xa8541c), x, 0.34, z, dir * 0.02)
      push('paint', tint(new THREE.BoxGeometry(1.9, 0.2, 0.44), 0xd8d2c0), x, 0.5, z)
      push('metal', tint(new THREE.BoxGeometry(0.1, 0.1, 0.7), 0x6a6d70), x - 0.7, 0.1, z)
      push('metal', tint(new THREE.BoxGeometry(0.1, 0.1, 0.7), 0x6a6d70), x + 0.7, 0.1, z)
    }
    push('paint', tint(new THREE.BoxGeometry(3.2, 0.9, 0.08), 0xd9d3bf), 0, 1.6, z, 0)
    push('emit', tintRGB(new THREE.BoxGeometry(2.6, 0.16, 0.1), 1.6, 0.5, 0.12), 0, 1.1, z)
  }
  barrierLine(2.5, 1)
  barrierLine(END_Z, -1)
  colliders.push({ minX: -ROAD_HALF, maxX: ROAD_HALF, minZ: 1.6, maxZ: 3.4 })
  colliders.push({ minX: -ROAD_HALF, maxX: ROAD_HALF, minZ: END_Z - 0.7, maxZ: END_Z + 0.7 })

  // ============================ lamp standards ============================
  const dyingLamps = []
  for (const L of lamps) {
    const px = L.x, pz = L.z
    push('conc', tint(new THREE.BoxGeometry(0.54, 0.34, 0.54), 0x8b887e), px, 0.17, pz)
    push('metal', tint(new THREE.CylinderGeometry(0.11, 0.17, L.h, 8), 0x767a7d), px, L.h / 2, pz)
    const armEnd = px - L.side * L.arm
    cyl('metal', 0x767a7d, 0.085, 0.085, L.arm, px - L.side * L.arm * 0.5, L.h - 0.2, pz, 'x', 8)
    push('metal', tint(new THREE.BoxGeometry(0.72, 0.2, 0.4), 0x5f6366), armEnd, L.h - 0.34, pz)
    push('glass', tint(new THREE.BoxGeometry(0.6, 0.06, 0.32), 0x1a1a18), armEnd, L.h - 0.44, pz)
    colliders.push({ minX: px - 0.3, maxX: px + 0.3, minZ: pz - 0.3, maxZ: pz + 0.3 })
    fixtures.push({ x: armEnd, z: pz, state: L.dying ? 'flicker' : 'on', value: L.dying ? 1 : 0.1, seed: L.flicker })
    if (L.dying) dyingLamps.push({ x: armEnd, z: pz, y: L.h - 0.46, seed: L.flicker })
  }
  // two sodium heads that have not finished dying: animated emissive + real light
  const dyingHeads = []
  for (const D of dyingLamps) {
    const m = new THREE.Mesh(track(new THREE.BoxGeometry(0.58, 0.08, 0.3), 'geo'),
      basic({ color: 0xffffff, toneMapped: false }))
    m.position.set(D.x, D.y, D.z)
    group.add(m)
    const light = new THREE.PointLight(0xffa74a, 0, 20, 2)
    light.position.set(D.x, D.y - 0.2, D.z)
    group.add(light)
    dyingHeads.push({ mesh: m, light, seed: D.seed })
  }

  // ============================ cars ============================
  // Built in local space (origin on the ground, front toward +z) and pushed
  // through FRAME, so a car can be turned, or rolled onto its side, for free.
  function carFrame(car, spec) {
    const m = new THREE.Matrix4().makeRotationY(car.rot)
    if (car.tipped) {
      m.multiply(new THREE.Matrix4().makeRotationZ(car.i % 2 ? Math.PI / 2 : -Math.PI / 2))
      m.setPosition(car.x, spec.W * 0.52, car.z)
    } else {
      m.setPosition(car.x, 0, car.z)
    }
    return m
  }
  const hazardSpots = []
  function buildCar(car) {
    const S = CAR_SPEC[car.model]
    const burnt = !!car.burnt
    const paint = burnt ? 0x2a2422 : car.paint
    FRAME = carFrame(car, S)
    const L = S.L, W = S.W
    // chassis, body, bumpers
    box('metal', 0x24262a, W * 0.94, 0.2, L * 0.96, 0, 0.4)
    box('body', paint, W, S.bodyH, L, 0, S.bodyY)
    box('body', paint, W * 0.99, 0.2, L * 0.99, 0, S.bodyY - S.bodyH * 0.52) // rocker shadow
    for (const s of [-1, 1]) {
      box('metal', 0x8f9497, W * 0.96, 0.16, 0.2, 0, 0.52, s * (L / 2 - 0.02))
      box('glass', 0x0a0d10, W * 0.62, 0.16, 0.05, 0, 0.86, s * (L / 2 + 0.03))  // grille glass / plate recess
      box('paper', 0xb9b6ab, 0.42, 0.13, 0.03, 0, 0.62, s * (L / 2 + 0.05))     // plate
    }
    // cabin: dark glass box, painted roof, pillars
    const cabZ = S.bed ? -L * 0.16 : 0
    box('glass', 0x0b0f12, W * 0.84, S.cabH, S.cabL, 0, S.cabY, cabZ)
    box('body', paint, W * 0.82, 0.11, S.cabL * 0.94, 0, S.cabY + S.cabH / 2, cabZ)
    for (const s of [-1, 1]) box('body', paint, 0.08, S.cabH, 0.1, s * W * 0.41, S.cabY, cabZ + S.cabL / 2 - 0.06)
    // interior: two seat backs, a dash — enough to read through the glass
    box('rust', 0x1d1a18, W * 0.7, 0.34, 0.14, 0, S.cabY - 0.06, cabZ - 0.28)
    box('rust', 0x14120f, W * 0.76, 0.2, 0.3, 0, S.cabY - 0.14, cabZ + S.cabL / 2 - 0.2)
    // open bed for the pickup
    if (S.bed) {
      for (const s of [-1, 1]) box('body', paint, 0.08, 0.4, L * 0.42, s * W * 0.48, S.bodyY + 0.26, -L * 0.26)
      box('body', paint, W, 0.4, 0.08, 0, S.bodyY + 0.26, -L / 2 + 0.06)
      box('rust', 0x211d1a, W * 0.9, 0.06, L * 0.4, 0, S.bodyY + 0.16, -L * 0.26)
    }
    // wheels
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      cyl('rubber', 0x141416, 0.35, 0.35, 0.25, sx * (W / 2 - 0.06), 0.35, sz * L * 0.31, 'x', 12)
      cyl('metal', 0x9aa0a3, 0.16, 0.16, 0.27, sx * (W / 2 - 0.06), 0.35, sz * L * 0.31, 'x', 10)
    }
    // lights: headlights forward, tail lights back
    const lampTint = car.headlights ? [2.6, 2.45, 2.1] : [0.1, 0.1, 0.09]
    for (const s of [-1, 1]) {
      push('emit', tintRGB(new THREE.BoxGeometry(0.36, 0.15, 0.08), ...lampTint), s * (W / 2 - 0.36), S.bodyY + 0.06, L / 2 + 0.03)
      push('emit', tintRGB(new THREE.BoxGeometry(0.3, 0.14, 0.07), 0.85, 0.09, 0.06), s * (W / 2 - 0.32), S.bodyY + 0.06, -L / 2 - 0.03)
      // mirror on a stalk
      box('metal', 0x3a3d3f, 0.12, 0.1, 0.16, s * (W / 2 + 0.08), S.cabY + 0.06, cabZ + S.cabL / 2 - 0.2)
    }
    // the driver's door, hanging open, on the side the player is standing
    if (car.doorOpen) {
      const ds = car.doorSide
      push('body', tint(new THREE.BoxGeometry(0.07, S.cabH + 0.5, S.cabL * 0.62), paint),
        ds * (W / 2 + 0.42), S.bodyY + 0.28, cabZ + S.cabL * 0.28, ds * 0.95)
      push('glass', tint(new THREE.BoxGeometry(0.05, S.cabH * 0.8, S.cabL * 0.5), 0x0b0f12),
        ds * (W / 2 + 0.52), S.bodyY + 0.5, cabZ + S.cabL * 0.3, ds * 0.95)
    }
    // hazard lamp positions (instanced + blinking, painted in update)
    for (const s of [-1, 1]) {
      _v.set(s * (W / 2 - 0.12), S.bodyY + 0.14, L / 2 + 0.02).applyMatrix4(FRAME)
      hazardSpots.push({ car: car.i, x: _v.x, y: _v.y, z: _v.z })
      _v.set(s * (W / 2 - 0.12), S.bodyY + 0.14, -L / 2 - 0.02).applyMatrix4(FRAME)
      hazardSpots.push({ car: car.i, x: _v.x, y: _v.y, z: _v.z })
    }
    // footprint
    const hx = car.tipped ? 1.15 : W / 2 + 0.12
    const c = { minX: car.x - hx, maxX: car.x + hx, minZ: car.z - L / 2 - 0.1, maxZ: car.z + L / 2 + 0.1 }
    colliders.push(c); blockers.push(c)
    FRAME = null
  }
  for (const car of cars) {
    car.doorSide = car.dir === 0 ? -1 : 1
    buildCar(car)
  }

  // headlights: two real spot lights on the cars whose battery held
  for (const car of cars) {
    if (!car.headlights) continue
    const S = CAR_SPEC[car.model]
    FRAME = carFrame(car, S)
    _v.set(0, S.bodyY + 0.1, S.L / 2 + 0.3).applyMatrix4(FRAME)
    const sl = new THREE.SpotLight(0xd8e4ec, 62, 42, 0.5, 0.62, 1.4)
    sl.position.copy(_v)
    _v.set(0, 0.2, S.L / 2 + 22).applyMatrix4(FRAME)
    sl.target.position.copy(_v)
    group.add(sl, sl.target)
    fixtures.push({ x: sl.position.x, z: sl.position.z, state: 'on', value: 1 })
    // the visible cone in the fog: bright at the lens, gone by the far end
    const cone = new THREE.ConeGeometry(1.7, 15, 10, 1, true)
    tintGradY(cone, 0xffffff, 0x030305)
    cone.rotateX(-Math.PI / 2)
    push('beam', cone, 0, S.bodyY + 0.1, S.L / 2 + 7.6)
    // and a soft halo on each lens (two crossed quads, so it reads from any side)
    for (const s of [-1, 1]) {
      const gx = s * (S.W / 2 - 0.36), gy = S.bodyY + 0.06, gz = S.L / 2 + 0.1
      for (const ry of [0, Math.PI / 2]) {
        push('glow', tintRGB(new THREE.PlaneGeometry(1.15, 1.15), 0.5, 0.54, 0.58), gx, gy, gz, ry)
      }
    }
    FRAME = null
  }

  // ============================ wrecks ============================
  for (const w of wrecks) {
    FRAME = new THREE.Matrix4().makeRotationY(w.rot).setPosition(w.x, 0, w.z)
    if (w.kind === 'coach') {
      const L = 12.4, W = 2.56, H = 2.9
      box('rust', 0x2b2320, W, H * 0.72, L, 0, 0.9)
      box('rust', 0x241d1a, W * 0.94, H * 0.34, L * 0.92, 0, H * 0.5 + 1.2)
      box('dark', 0x000000, W * 0.86, 0.06, L * 0.9, 0, H * 0.5 + 1.38)
      for (let z = -L / 2 + 1.2; z < L / 2; z += 1.7) for (const s of [-1, 1]) { // ribs
        push('rust', tint(new THREE.BoxGeometry(0.09, 0.9, 0.09), 0x1e1815), s * (W / 2 - 0.03), H * 0.5 + 0.9, z)
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl('rubber', 0x121213, 0.52, 0.52, 0.3, sx * (W / 2 - 0.1), 0.52, sz * L * 0.33, 'x', 10)
      for (let i = 0; i < 5; i++) box('rust', 0x141110, W * 0.9, 0.06, 1.4, 0, H * 0.5 + 1.5, -L / 2 + 1 + i * 2.2, rng() * 0.1)
      const c = { minX: w.x - W / 2 - 0.3, maxX: w.x + W / 2 + 0.3, minZ: w.z - L / 2 - 0.2, maxZ: w.z + L / 2 + 0.2 }
      colliders.push(c); blockers.push(c)
    } else if (w.kind === 'truck') {
      const W = 2.36
      box('rust', 0x33291f, W, 2.0, 2.2, 0, 1.35, 3.2)                     // cab
      box('glass', 0x0a0c0e, W * 0.9, 0.7, 0.06, 0, 1.85, 4.28)
      box('rust', 0x2c2620, W * 1.04, 2.5, 5.4, 0, 1.75, -0.6)             // cargo box
      box('metal', 0x3d4144, W * 1.02, 0.14, 5.4, 0, 3.02, -0.6)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl('rubber', 0x121213, 0.46, 0.46, 0.28, sx * (W / 2 - 0.06), 0.46, sz * 3.0, 'x', 10)
      const c = { minX: w.x - W / 2 - 0.25, maxX: w.x + W / 2 + 0.25, minZ: w.z - 3.4, maxZ: w.z + 3.6 }
      colliders.push(c); blockers.push(c)
    } else {
      const S = CAR_SPEC[1]
      box('rust', 0x241f1c, S.W, S.bodyH, S.L, 0, S.bodyY)
      box('dark', 0x000000, S.W * 0.84, S.cabH, S.cabL, 0, S.cabY)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl('rubber', 0x121213, 0.35, 0.35, 0.24, sx * (S.W / 2 - 0.06), 0.35, sz * S.L * 0.31, 'x', 10)
      const c = { minX: w.x - S.W / 2 - 0.2, maxX: w.x + S.W / 2 + 0.2, minZ: w.z - S.L / 2, maxZ: w.z + S.L / 2 }
      colliders.push(c); blockers.push(c)
    }
    FRAME = null
  }

  // ============================ roadside litter ============================
  for (const c of cones) {
    // narrow end up — cyl() takes (bottom radius, top radius)
    cyl('body', 0xb1501c, 0.17, 0.022, 0.66, c.x, 0.33, c.z, 'y', 8)
    cyl('paint', 0xd6d0bd, 0.112, 0.078, 0.13, c.x, 0.34, c.z, 'y', 8)
    push('body', tint(new THREE.BoxGeometry(0.36, 0.04, 0.36), 0x8e4016), c.x, 0.02, c.z, c.rot)
  }
  for (const b of barrels) {
    if (b.tipped) cyl('rust', 0x6a4322, 0.29, 0.29, 0.92, b.x, 0.29, b.z, 'x', 10)
    else cyl('rust', 0x6a4322, 0.29, 0.29, 0.92, b.x, 0.46, b.z, 'y', 10)
  }
  for (const t of tyres) {
    const g = new THREE.TorusGeometry(0.32, 0.11, 6, 12)
    g.rotateX(Math.PI / 2)
    push('rubber', tint(g, 0x17171a), t.x, t.y, t.z, rng() * 3)
  }
  for (const p of puddles) {
    const g = new THREE.CircleGeometry(1, 12)
    g.rotateX(-Math.PI / 2)
    g.scale(p.rx, 1, p.rz)
    push('wet', tint(g, 0x6d757b), p.x, 0.02, p.z, p.rot)
  }
  for (const l of litter) {
    push('paper', tint(new THREE.PlaneGeometry(l.s * 1.6, l.s), rng() < 0.5 ? 0x8d8a7e : 0x6e6a60), l.x, 0.03, l.z, l.rot, -Math.PI / 2)
  }

  // ============================ the service tunnel ============================
  // Perpendicular to the road, cut into the east wall, lights on a dead-man's
  // timer that brings them up as you walk in.
  const T = TUNNEL
  push('conc', tint(bgeo(T.x1 - ROAD_HALF, T.h + 0.4, 0.42, 3), 0x9c988c), (ROAD_HALF + T.x1) / 2, (T.h + 0.4) / 2, T.z0 - 0.21)
  push('conc', tint(bgeo(T.x1 - ROAD_HALF, T.h + 0.4, 0.42, 3), 0x9c988c), (ROAD_HALF + T.x1) / 2, (T.h + 0.4) / 2, T.z1 + 0.21)
  push('conc', tint(bgeo(T.x1 - ROAD_HALF, 0.3, T.z1 - T.z0 + 0.9, 3), 0x8f8b80), (ROAD_HALF + T.x1) / 2, T.h + 0.15, (T.z0 + T.z1) / 2)
  push('road', tint(bgeo(T.x1 - ROAD_HALF, 0.5, T.z1 - T.z0, 7.5), 0xd8d6d0), (ROAD_HALF + T.x1) / 2, -0.26, (T.z0 + T.z1) / 2)
  // white tile dado + a dark vanishing end
  for (const s of [-1, 1]) {
    push('conc', tint(bgeo(T.x1 - ROAD_HALF, 1.5, 0.06, 2), 0xd9d6c8), (ROAD_HALF + T.x1) / 2, 0.75, (T.z0 + T.z1) / 2 + s * (T.z1 - T.z0) / 2 - s * 0.02)
  }
  push('dark', tintRGB(new THREE.BoxGeometry(0.2, T.h, T.z1 - T.z0), 1, 1, 1), T.x1 - 0.1, T.h / 2, (T.z0 + T.z1) / 2)
  // the lintel over the mouth + jambs, so the opening reads as built, not broken
  push('conc', tint(bgeo(0.8, WALL_H - T.h, T.z1 - T.z0 + 1.4, 3), 0x9a968a), ROAD_HALF + 0.1, T.h + (WALL_H - T.h) / 2, (T.z0 + T.z1) / 2)
  for (const s of [-1, 1]) push('conc', tint(bgeo(1.0, WALL_H, 0.5, 3), 0xa19d91), ROAD_HALF - 0.3, WALL_H / 2, s > 0 ? T.z1 + 0.3 : T.z0 - 0.3)
  colliders.push({ minX: ROAD_HALF - 0.6, maxX: T.x1, minZ: T.z0 - 0.5, maxZ: T.z0 })
  colliders.push({ minX: ROAD_HALF - 0.6, maxX: T.x1, minZ: T.z1, maxZ: T.z1 + 0.5 })
  colliders.push({ minX: T.x1 - 0.4, maxX: T.x1 + 0.4, minZ: T.z0, maxZ: T.z1 })
  // tunnel sign, the only green for 250 metres
  push('emit', tintRGB(new THREE.BoxGeometry(0.06, 0.62, 2.1), 0.18, 1.35, 0.42), ROAD_HALF - 0.35, T.h - 0.55, (T.z0 + T.z1) / 2)
  push('emit', tintRGB(new THREE.BoxGeometry(0.07, 0.4, 1.85), 0.05, 0.5, 0.16), ROAD_HALF - 0.34, T.h - 0.55, (T.z0 + T.z1) / 2)

  // tunnel ceiling strips, lit as you walk in
  const stripGeo = track(new THREE.BoxGeometry(0.5, 0.07, 1.5), 'geo')
  const stripInst = new THREE.InstancedMesh(stripGeo, basic({ color: 0xffffff, toneMapped: false }), tunnelLights.length)
  stripInst.frustumCulled = false
  group.add(stripInst)
  tunnelLights.forEach((L, i) => {
    _m4.makeTranslation(L.x, T.h - 0.09, (T.z0 + T.z1) / 2)
    stripInst.setMatrixAt(i, _m4)
    stripInst.setColorAt(i, _col.setRGB(0.02, 0.02, 0.02))
  })
  stripInst.instanceColor && (stripInst.instanceColor.needsUpdate = true)
  const tunnelLight = new THREE.PointLight(0xd6ecdc, 0, 16, 2)
  tunnelLight.position.set(ROAD_HALF + 2.5, T.h - 0.5, (T.z0 + T.z1) / 2)
  group.add(tunnelLight)

  // ============================ hazard blinkers ============================
  const hazardInst = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(0.17, 0.12, 0.11), 'geo'),
    basic({ color: 0xffffff, toneMapped: false }), hazardSpots.length)
  hazardInst.frustumCulled = false
  group.add(hazardInst)
  hazardSpots.forEach((h, i) => {
    _m4.makeTranslation(h.x, h.y, h.z)
    hazardInst.setMatrixAt(i, _m4)
    hazardInst.setColorAt(i, _col.setRGB(1.6, 0.72, 0.12))
  })
  hazardInst.instanceColor && (hazardInst.instanceColor.needsUpdate = true)

  // ============================ the Beings From Above ============================
  // Legs, out of nothing, straight down on whoever is between cars. No body to
  // shoot at — the joints just keep coming until they close on you.
  const LEGS = 8
  const legs = new THREE.InstancedMesh(
    track(new THREE.CylinderGeometry(0.045, 0.14, 1, 5), 'geo'),
    basic({ color: 0x050508, toneMapped: false }), LEGS + 1)
  legs.frustumCulled = false
  legs.visible = false
  group.add(legs)
  const legQ = new THREE.Quaternion(), legP = new THREE.Vector3(), legD = new THREE.Vector3(), legS = new THREE.Vector3()

  // ============================ pickups & uses ============================
  const noteGeo = track(new THREE.PlaneGeometry(0.24, 0.32), 'geo')
  const noteMat = std({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide })
  const ringGeo = track(new THREE.RingGeometry(0.2, 0.28, 24), 'geo'); ringGeo.rotateX(-Math.PI / 2)
  const ringMat = basic({ color: 0xffe9b0, transparent: true, opacity: 0.5, depthWrite: false })
  function addPickup(type, x, y, z, noteId = null) {
    let mesh
    if (type === 'note') {
      mesh = new THREE.Group()
      const p = new THREE.Mesh(noteGeo, noteMat)
      p.rotation.set(-Math.PI / 2, 0, rng() * 3)
      mesh.add(p)
    } else if (type === 'energy') mesh = energyBarMesh()
    else if (type === 'battery') mesh = batteryMesh()
    else mesh = thermosMesh(rng)
    mesh.position.set(x, y, z)
    const rec = { type, mesh, x, z, baseY: y, phase: rng() * 10, taken: false, spin: type !== 'note', noteId }
    const ring = rec.ring = new THREE.Mesh(ringGeo, ringMat)
    ring.position.set(x, y + 0.02, z)
    ring.renderOrder = 5
    mesh.userData.pickup = rec
    group.add(mesh, ring)
    pickups.push(rec)
    return rec
  }
  const useBox = track(new THREE.BoxGeometry(1, 1, 1), 'geo')
  const useMat = basic({ color: 0xffffff })
  function addUse(rec, x, y, z, w = 1, h = 1, d = 1) {
    const m = new THREE.Mesh(useBox, useMat)
    m.visible = false
    m.scale.set(w, h, d)
    m.position.set(x, y, z)
    m.userData.use = rec
    group.add(m)
    uses.push(m)
    return rec
  }
  for (const car of cars) {
    const S = CAR_SPEC[car.model]
    const fx = Math.sin(car.rot), fz = Math.cos(car.rot)   // the car's nose
    // supplies on the roof — somebody left this car in a hurry — and a note
    // under the wiper, where anybody walking past can read it
    if (car.pickup && !car.tipped) addPickup(car.pickup, car.x - fx * 0.2, S.cabY + S.cabH / 2 + 0.1, car.z - fz * 0.2)
    if (car.note && !car.tipped) addPickup('note', car.x + fx * (S.L / 2 - 0.55), S.bodyY + 0.34, car.z + fz * (S.L / 2 - 0.55), car.note)
  }
  // a Fragment Of Destivinatia, still in its slot under the first car's seat
  addUse({ kind: 'fragment', prompt: 'Feel under the <b>seat</b>' },
    cars[0].x - cars[0].doorSide * 0.35, 0.55, cars[0].z - 0.35, 0.9, 0.6, 0.9)
  addUse({ kind: 'exit', prompt: 'Walk into the <b>service tunnel</b>' },
    T.x0 + 0.6, 1.2, (T.z0 + T.z1) / 2, 1.2, 2.4, T.z1 - T.z0 - 0.6)
  const exitPlane = uses[uses.length - 1]

  // ============================ block out the meshes ============================
  for (const [, b] of bins) {
    if (!b.geos.length) continue
    const merged = mergeGeometries(b.geos, false)
    for (const g of b.geos) g.dispose()
    if (!merged) continue
    const mesh = new THREE.Mesh(merged, b.mat)
    mesh.castShadow = b.cast
    mesh.receiveShadow = b.receive
    mesh.frustumCulled = false
    group.add(mesh)
    b.geos = []
  }

  // ============================ state ============================
  const STATE = {
    danger: 0,        // 0 → 1: how far out of the bubbles you are
    above: 0,         // 0 → 1: how far down the legs have come
    exposed: false,
    cp: null,         // { x, z, yaw, car } — where a grab puts you back
    cpCar: -1,
    whisperT: 6,
    stirTold: false,
    near: null,
    nearD: Infinity,
    wantExit: false,
    fragmentTold: false,
    sinceGrab: 0
  }
  const spawnCar = cars[0]
  STATE.cp = { x: level.spawn.x, z: level.spawn.z, yaw: level.spawn.yaw, car: 0 }

  const nearCar = (x, z) => {
    let best = null, bd = Infinity
    for (const c of cars) { const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c } }
    return { car: best, d: bd }
  }
  const inTunnel = (x, z) => x > ROAD_HALF - 0.2 && z > T.z0 && z < T.z1

  // ---------- line of sight: never offer a pickup through a car ----------
  const eyeP = { x: level.spawn.x, z: level.spawn.z }
  // A pickup sitting *on* a car is inside that car's blocker box, so the box it
  // belongs to has to be excused — otherwise every rooftop water bottle and
  // every note under a wiper counts as "through the car" and the whole level
  // refuses to hand you anything.
  function blockedTo(ax, az, bx, bz) {
    let own = null
    for (const c of blockers) {
      if (bx > c.minX && bx < c.maxX && bz > c.minZ && bz < c.maxZ) { own = c; break }
    }
    const d = Math.hypot(bx - ax, bz - az)
    const steps = Math.max(1, Math.ceil(d / 0.3))
    // stop a step short of the target: you are allowed to reach the last hand's
    // width into whatever the thing is resting on
    for (let i = 1; i < steps - 1; i++) {
      const x = ax + (bx - ax) * i / steps, z = az + (bz - az) * i / steps
      for (const c of blockers) {
        if (c === own) continue
        if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ) return true
      }
    }
    return false
  }
  const canReach = (rec) => !!rec.kind || !blockedTo(eyeP.x, eyeP.z, rec.x, rec.z)

  // ---------- interaction ----------
  function interact(rec) {
    if (rec.kind === 'fragment') {
      if (STATE.fragmentTold) { events.push({ type: 'fragmentTaken' }); return }
      STATE.fragmentTold = true
      events.push({ type: 'fragment' })
      return
    }
    if (rec.kind === 'exit') {
      STATE.wantExit = true
      events.push({ type: 'exit' })
    }
  }

  // ---------- fixtures / light probes ----------
  function nearestOnFixture(px, pz) {
    let best = null, bd = Infinity
    for (const f of fixtures) { const d = Math.hypot(f.x - px, f.z - pz); if (d < bd) { bd = d; best = f } }
    return best ? { fixture: { value: best.value ?? 1 }, dist: bd } : null
  }
  function litNear(px, pz) {
    let v = 0.16
    const nc = nearCar(px, pz)
    if (nc.car && nc.car.headlights) v = Math.max(v, THREE.MathUtils.clamp(1.05 - nc.d / 11, 0.16, 1))
    else if (nc.d < SAFE_R) v = Math.max(v, 0.42)
    for (const d of dyingLamps) v = Math.max(v, THREE.MathUtils.clamp(0.85 - Math.hypot(d.x - px, d.z - pz) / 14, 0.16, 0.85))
    if (inTunnel(px, pz)) v = Math.max(v, THREE.MathUtils.clamp(1.0 - Math.abs(px - ROAD_HALF - 3) / 12, 0.16, 1))
    return v
  }

  // ---------- per-frame ----------
  let blinkTick = 0, tunnelTick = 0, lampTick = 0
  const _ic = new THREE.Color()
  function update(dt, t, px, pz, camPos, opts = {}) {
    playerEffect.sanity = 0
    playerEffect.slow = 1
    eyeP.x = px; eyeP.z = pz

    // -------- the rule of the road: cars are safe, the spaces are not --------
    const nc = nearCar(px, pz)
    STATE.near = nc.car
    STATE.nearD = nc.d
    const inT = inTunnel(px, pz)
    const safe = nc.d < SAFE_R || inT
    playerEffect.exposure = safe ? 0 : STATE.danger
    STATE.sinceGrab += dt

    if (safe) {
      STATE.danger = Math.max(0, STATE.danger - dt * 1.5)
      if (nc.d < SAFE_R && nc.car.i !== STATE.cpCar) {
        STATE.cpCar = nc.car.i
        const ds = nc.car.x > 0 ? -1 : 1
        STATE.cp = { x: nc.car.x + ds * 2.0, z: nc.car.z - 1.5, yaw: Math.PI, car: nc.car.i }
        events.push({ type: 'checkpoint', i: nc.car.i + 1, total: cars.length })
      }
      if (STATE.exposed && nc.d < SAFE_R) events.push({ type: 'backInCar', i: (nc.car.i + 1) })
      STATE.exposed = false
    } else {
      if (!STATE.exposed) { STATE.exposed = true; events.push({ type: 'exposed' }) }
      STATE.danger = Math.min(1, STATE.danger + dt / 6.4)
      playerEffect.sanity = 2.4 + STATE.danger * 8.5
      playerEffect.slow = 1 - STATE.danger * 0.12
      STATE.whisperT -= dt
      if (STATE.whisperT <= 0) { STATE.whisperT = 7 + Math.random() * 6; events.push({ type: 'whisper' }) }
    }
    // the legs come down before they take you
    STATE.above = Math.max(0, Math.min(1, (STATE.danger - 0.26) / 0.74))
    if (STATE.danger > 0.42 && !STATE.stirTold) { STATE.stirTold = true; events.push({ type: 'aboveStir' }) }
    if (STATE.danger < 0.2) STATE.stirTold = false
    if (STATE.danger >= 1 && STATE.sinceGrab > 1.2) {
      STATE.sinceGrab = 0
      STATE.danger = 0.22
      STATE.above = 0
      STATE.stirTold = false
      events.push({ type: 'grabbed', x: STATE.cp.x, z: STATE.cp.z, yaw: STATE.cp.yaw, car: STATE.cp.car + 1 })
    }

    // -------- legs: eight of them, out of the dark, on the player --------
    if (STATE.above > 0.02) {
      legs.visible = true
      const down = 11.5 - STATE.above * 8.2
      for (let i = 0; i < LEGS; i++) {
        const a = (i / LEGS) * Math.PI * 2 + t * 0.22 + Math.sin(t * 0.7 + i) * 0.07
        const r = 2.9 - STATE.above * 1.35
        legD.set(Math.cos(a), 0, Math.sin(a))
        legP.set(px + legD.x * r, 0.05, pz + legD.z * r)
        legS.set(px + legD.x * r * 0.24, down, pz + legD.z * r * 0.24)
        _v.copy(legS).sub(legP)
        const len = _v.length()
        legQ.setFromUnitVectors(UP, _v.normalize())
        legP.addScaledVector(_v, len * 0.5)
        _sc.set(1, len, 1)
        _m4.compose(legP, legQ, _sc)
        legs.setMatrixAt(i, _m4)
      }
      // the mass the legs come out of
      _m4.makeScale(2.6, 0.55, 2.6)
      _m4.setPosition(px, down + 0.4, pz)
      legs.setMatrixAt(LEGS, _m4)
      legs.instanceMatrix.needsUpdate = true
    } else if (legs.visible) legs.visible = false

    // -------- hazard blinkers: the only road signs left --------
    blinkTick -= dt
    if (blinkTick <= 0) {
      blinkTick = 0.12
      const on = (t % 1.1) < 0.55
      for (let i = 0; i < hazardSpots.length; i++) {
        const h = hazardSpots[i]
        const k = on ? 1 : 0.06
        // the nearest car's lamps are stronger: you can see the next stop
        const d = Math.hypot(h.x - px, h.z - pz)
        const boost = 1 + Math.max(0, 1 - d / 26) * 1.6
        _ic.setRGB(1.55 * k * boost, 0.68 * k * boost, 0.1 * k * boost)
        hazardInst.setColorAt(i, _ic)
      }
      hazardInst.instanceColor && (hazardInst.instanceColor.needsUpdate = true)
    }

    // -------- sodium lamps: two of them are still dying --------
    lampTick -= dt
    if (lampTick <= 0) {
      lampTick = 0.1
      for (const H of dyingHeads) {
        const h = Math.abs(Math.sin((t + H.seed) * 3.1) * 43758.5453) % 1
        const on = h > 0.34
        const f = on ? 0.55 + h * 0.45 : 0.03
        H.mesh.material.color.setRGB(2.3 * f, 1.35 * f, 0.42 * f)
        H.light.intensity = 26 * f
      }
    }

    // -------- tunnel lights come up as you walk in --------
    tunnelTick -= dt
    if (tunnelTick <= 0) {
      tunnelTick = 0.12
      let lit = 0
      tunnelLights.forEach((L, i) => {
        const k = THREE.MathUtils.clamp(1 - (L.x - px - 1.2) / 7, 0, 1)
        if (k > 0.5) lit++
        _ic.setRGB(1.5 * k + 0.02, 1.75 * k + 0.02, 1.55 * k + 0.02)
        stripInst.setColorAt(i, _ic)
      })
      stripInst.instanceColor && (stripInst.instanceColor.needsUpdate = true)
      const target = inT ? 14 + lit * 2.5 : 0
      tunnelLight.intensity += (target - tunnelLight.intensity) * 0.5
    }

    // -------- pickups bob --------
    for (const p of pickups) {
      if (p.taken || !p.spin) continue
      p.mesh.rotation.y += dt * 0.9
      p.mesh.position.y = p.baseY + Math.sin(t * 1.7 + p.phase) * 0.05
    }

  }

  // ---------- exits ----------
  const crossedExit = (x, z) => !!STATE.wantExit || (x > T.crossX && z > T.z0 && z < T.z1)
  function exitProximity(x, z) {
    const d = Math.hypot(x - (T.x0 + 0.6), z - (T.z0 + T.z1) / 2)
    return THREE.MathUtils.clamp(1 - d / 17, 0, 1)
  }
  const inSafe = (x, z) => nearCar(x, z).d < SAFE_R
  const isSafe = inSafe

  // ============================ dispose ============================
  function dispose() {
    for (const g of disposables.geo) g.dispose()
    for (const m of disposables.mat) m.dispose()
    for (const tx of disposables.tex) tx.dispose()
    for (const inst of [legs, hazardInst, stripInst]) if (inst.dispose) inst.dispose()
  }

  const world = {
    group, colliders, fixtures, pickups, uses, interact, canReach,
    figure: null, smiler: { active: false, dist: 999 }, flicker: { active: false },
    events, playerEffect, machinery: 0, jazzProx: 0, mothNear: false,
    update, nearestOnFixture, gazeIntensity: () => 0, litNear,
    inSafe: isSafe, inManila: isSafe, crossedExit, exitProximity, exitPlane,
    exit: level.exit, exitPush: { x: 1, z: 0 }, exitState: null,
    cars, near: STATE, spawnCar,
    dispose, tex
  }
  return world
}

export { buildLevel69 as buildWorld }
