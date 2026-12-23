import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CELL, WALL_H, ROOM_H, ROOM_R, DOOR_W, DOOR_H, CIRCUIT_TAGS } from './level2.js'
import { smilerTexture } from './buildLevel1.js'
import { DustShader } from '../../shaders/dustShader.js'
import { ConeShader } from '../../shaders/volumetricLight.js'
import { SteamShader, STEAM_VENTS } from '../../shaders/steam.js'
import { FLOOR_MARKS } from '../textures.js'
import { createKit, machine, prop, roomItem, doorFrame, doorLeaf } from '../props/utilityKit.js'
import { signUV, wallQuad, ceilingPoly, stripHousing, stripTubes, lampCage, flywheel, sectionMap, windowView, windowFigure } from '../props/level2Decor.js'
import { createClumps } from '../entities/Clump.js'
import { thermosMesh, energyBarMesh, batteryMesh, flashlightPropMesh, silenceMesh } from '../props/propBuilders.js'

// Builds Level 2 "Abandoned Utility Halls": 45° maintenance tunnels choked
// with pipes and half-dead machinery, the derailed B.N.T.G. tramway, EL3A
// (the safe room), three browned-out circuits under violet emergency lamps,
// doors that mostly refuse you, and the powered door to Level 3. Owns the
// steam, the voltage sags, the Clumps, the Smiler of the dark blocks and the
// Windows. Consequences (sanity, toasts, sound) belong to main.js, which reads
// `events` and `playerEffect`.

const LIGHT = { // fixture colours: [tube emissive, point light]
  white: [new THREE.Color(1.34, 1.42, 1.44), new THREE.Color(0xdfeaec)],
  orange: [new THREE.Color(1.75, 0.98, 0.42), new THREE.Color(0xff9a4a)],
  warm: [new THREE.Color(1.62, 1.28, 0.82), new THREE.Color(0xffcd92)],
  violet: [new THREE.Color(1.0, 0.52, 1.9), new THREE.Color(0x9360ff)],
  exit: [new THREE.Color(1.3, 1.6, 2.1), new THREE.Color(0xbcd6ff)],
  window: [new THREE.Color(1.5, 1.1, 0.6), new THREE.Color(0xffb862)]
}
const LOCKED_LINES = [
  'Locked.',
  'Locked. Something on the other side stops moving.',
  'The handle turns. The door doesn\'t.',
  'Locked. The paint around the handle is worn off by hands.',
  'Locked. The steel is warm.'
]
const STRANGE_LINES = {
  pink: 'Pink. There is music behind it, and the handle is warm. You let go.',
  blue: 'Blue. Waves on the other side, and very slow breathing. Locked. Good.',
  rainbow: 'It smiles at you. It is a door. You leave it alone.'
}
const SECTION = 20 // m: static geometry is merged and culled in squares this big
const SIGHT = 43 // m: past this the fog has eaten everything
const PIPE_TINT = { rust: 0xb7ab9c, paint: 0x6d7f78, lag: 0xb9b19d, copper: 0xa8643c }

export function buildLevel2(level, tex) {
  const { rng } = level
  const group = new THREE.Group()
  const colliders = level.colliders
  const disposables = { geo: [], mat: [], tex: [] }
  const track = (o, kind) => { disposables[kind].push(o); return o }
  const std = (o) => track(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), 'mat')
  const span = level.W * CELL
  const events = []
  const dummy = new THREE.Object3D()

  // ============================ materials ============================
  const wallCommon = { roughness: 0.93, bumpScale: 0.9, shadowSide: THREE.DoubleSide }
  const materials = {
    concrete: { mat: std({ map: tex.utilWall.map, bumpMap: tex.utilWall.bump, ...wallCommon }), cast: true },
    brick: { mat: std({ map: tex.utilBrick.map, bumpMap: tex.utilBrick.bump, ...wallCommon, bumpScale: 1.4 }), cast: true },
    ceil: { mat: std({ map: tex.utilWall.map, roughness: 0.97 }) },
    concreteBase: { mat: std({ map: tex.utilFloor.map, roughness: 0.95 }), cast: true },
    rust: { mat: std({ map: tex.rust, roughness: 0.66, metalness: 0.5 }), cast: true },
    paint: { mat: std({ map: tex.paintMetal, roughness: 0.55, metalness: 0.28 }), cast: true },
    wood: { mat: std({ map: tex.wood, roughness: 0.9 }), cast: true },
    matte: { mat: std({ roughness: 0.92 }), cast: true },
    gauge: { mat: std({ map: tex.dials, roughness: 0.4 }) },
    paperM: { mat: std({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide }) },
    glow: { mat: track(new THREE.MeshBasicMaterial({ vertexColors: true }), 'mat'), receive: false },
    void: { mat: track(new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }), 'mat'), receive: false },
    sign: { mat: std({ map: tex.signs, transparent: true, depthWrite: false, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), order: 2 }
  }
  // overhead clutter: same looks, no shadow (the overhead shadow lamp hangs above it)
  materials.rustHi = { mat: materials.rust.mat }
  materials.paintHi = { mat: materials.paint.mat }
  materials.matteHi = { mat: materials.matte.mat }
  const kit = createKit((x, z) => Math.floor(x / SECTION) + Math.floor(z / SECTION) * 100)

  // ============================ shell ============================
  const bakeWorld = (mat, geo, x, z) => { if (geo) kit.at(0, 0, 0, 1).bin(x, z).push(mat, 0xffffff, geo) }
  for (const w of level.walls) {
    const mat = w.closet === 'void' ? 'void' : w.brick && !w.closet ? 'brick' : 'concrete'
    bakeWorld(mat, wallQuad(w), (w.ax + w.bx) / 2, (w.az + w.bz) / 2)
  }
  for (const c of level.ceilings) {
    const { geo, cx, cz } = ceilingPoly(c)
    bakeWorld(c.closet === 'void' ? 'void' : 'ceil', geo, cx, cz)
  }
  let floor
  {
    const size = span + 12
    const rep = (t) => { const c = track(t.clone(), 'tex'); c.needsUpdate = true; c.repeat.set(size / 3.6, size / 3.6); return c }
    floor = new THREE.Mesh(track(new THREE.PlaneGeometry(size, size), 'geo'),
      track(new THREE.MeshStandardMaterial({ map: rep(tex.utilFloor.map), bumpMap: rep(tex.utilFloor.bump), roughnessMap: rep(tex.utilFloor.rough), bumpScale: 0.8, roughness: 1, color: 0xcfcac0 }), 'mat'))
    floor.rotation.x = -Math.PI / 2
    floor.position.set(span / 2, 0, span / 2)
    floor.receiveShadow = true
    group.add(floor)
  }

  // ============================ pipes ============================
  for (const o of level.overhead) {
    const e = o.e, len = e.len + 0.5
    kit.at((e.a.x + e.b.x) / 2, (e.a.z + e.b.z) / 2, -e.dz, e.dx) // x along the tunnel, z across
    for (const p of o.runs) {
      const mat = p.mat === 'lag' ? 'matteHi' : p.mat === 'paint' ? 'paintHi' : 'rustHi'
      kit.cyl(mat, PIPE_TINT[p.mat], p.r, len, 'x', 0, p.y, p.o, 9, undefined, true)
      const n = Math.max(2, Math.round(len / 2.6))
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5) / n * len - len / 2
        if (i % 2) kit.cyl('rustHi', 0x8d8579, p.r + 0.022, 0.05, 'x', x, p.y, p.o, 9)
        else { kit.box('rustHi', 0x6d665b, 0.03, WALL_H - p.y, 0.016, x, (WALL_H + p.y) / 2, p.o); kit.cyl('rustHi', 0x6d665b, p.r + 0.01, 0.022, 'x', x, p.y, p.o, 9, undefined, true) }
      }
    }
    if (o.duct) {
      kit.box('paintHi', 0x8d9190, len, 0.3, 0.52, 0, WALL_H - 0.24, 0.72)
      for (let x = -len / 2 + 0.6; x < len / 2; x += 1.25) kit.box('rustHi', 0x7b776f, 0.05, 0.34, 0.56, x, WALL_H - 0.24, 0.72)
    }
    for (const oz of [-0.09, 0.13]) { // exposed wiring, sagging between staples
      const n = Math.round(e.len / 1.9), color = oz < 0 ? 0x15130f : 0x4d1d14
      for (let i = 0; i < n; i++) {
        const x0 = (i / n - 0.5) * e.len, x1 = ((i + 1) / n - 0.5) * e.len, y = WALL_H - 0.1 - rng() * 0.17, z = oz + (rng() - 0.5) * 0.1
        kit.rod('matteHi', color, 0.009, x0, WALL_H - 0.03, oz, (x0 + x1) / 2, y, z, 4)
        kit.rod('matteHi', color, 0.009, (x0 + x1) / 2, y, z, x1, WALL_H - 0.03, oz, 4)
      }
    }
  }
  for (const { e, side, sa, sb } of level.bundles) { // wall-side pipe stacks
    const len = sb - sa - 0.3
    if (len < 1) continue
    const c = e.pt((sa + sb) / 2, side * 1.2)
    kit.at(c.x, c.z, e.dz * side, -e.dx * side)
    let y = 0.24
    while (y < 2.35) {
      const r = 0.045 + rng() * 0.085
      const kind = ['rust', 'rust', 'paint', 'copper', 'lag'][(rng() * 5) | 0]
      const mat = kind === 'lag' ? 'matte' : kind === 'paint' ? 'paint' : 'rust'
      const z = 0.06 + r
      y += r
      kit.cyl(mat, PIPE_TINT[kind], r, len, 'x', 0, y, z, 10, undefined, true)
      for (const s of [-1, 1]) { kit.ball(mat, PIPE_TINT[kind], r * 1.05, s * len / 2, y, z); kit.cyl(mat, PIPE_TINT[kind], r, z, 'z', s * len / 2, y, z / 2, 10, undefined, true) }
      const n = Math.max(1, Math.round(len / 2.3))
      for (let i = 0; i < n; i++) kit.cyl('rust', 0x8f8679, r + 0.028, 0.055, 'x', ((i + 0.2 + rng() * 0.6) / n - 0.5) * len, y, z, 12)
      if (rng() < 0.3) kit.valve((rng() - 0.5) * len * 0.8, y, z + r, 0.1 + rng() * 0.05, rng() < 0.7 ? 0x8f2a1e : 0x2f5f86)
      y += r + 0.06 + rng() * 0.22
    }
    for (let x = -len / 2 + 0.5; x < len / 2; x += 2.1) kit.box('rust', 0x6b6459, 0.05, 2.3, 0.05, x, 1.2, 0.03)
  }

  // ============================ machinery, props, rooms ============================
  const wheels = []
  for (const m of level.machines) {
    for (const w of machine(kit, m, rng)) {
      wheels.push({ x: m.x + m.nx * w.z + m.nz * w.x, y: w.y, z: m.z + m.nz * w.z - m.nx * w.x, rot: Math.atan2(m.nx, m.nz), r: w.r, spin: w.spin, a: rng() * 6 })
    }
  }
  for (const p of level.props) prop(kit, p, rng)
  for (const r of level.rooms) {
    for (const it of r.items) if (it.item !== 'breaker') roomItem(kit, it, rng, ROOM_H)
    kit.at(r.x, r.z, 0, 1) // ring main, just under the ceiling
    for (const [inset, rr, y] of [[0.36, 0.09, ROOM_H - 0.35], [0.62, 0.06, ROOM_H - 0.62]]) {
      const R = (ROOM_R - inset) / Math.cos(Math.PI / 8)
      for (let i = 0; i < 8; i++) {
        const a0 = (i - 0.5) * Math.PI / 4, a1 = (i + 0.5) * Math.PI / 4
        kit.rod('rustHi', 0xa99e90, rr, Math.cos(a0) * R, y, Math.sin(a0) * R, Math.cos(a1) * R, y, Math.sin(a1) * R, 9)
        kit.ball('rustHi', 0xa99e90, rr * 1.12, Math.cos(a0) * R, y, Math.sin(a0) * R)
      }
    }
  }
  // flywheels: grown back, driving nothing, still turning
  let wheelInst = null
  if (wheels.length) {
    wheelInst = new THREE.InstancedMesh(track(flywheel(), 'geo'), track(new THREE.MeshStandardMaterial({ map: tex.rust, roughness: 0.6, metalness: 0.55, color: 0xb8ad9d }), 'mat'), wheels.length)
    wheelInst.castShadow = wheelInst.receiveShadow = true
    group.add(wheelInst)
  }
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _Y = new THREE.Vector3(0, 1, 0), _Z = new THREE.Vector3(0, 0, 1)
  const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Matrix4()
  const setWheel = (i) => {
    const w = wheels[i]
    _q.setFromAxisAngle(_Y, w.rot).multiply(_q2.setFromAxisAngle(_Z, w.a))
    wheelInst.setMatrixAt(i, _m.compose(_p.set(w.x, w.y, w.z), _q, _s.setScalar(w.r / 0.52)))
  }
  wheels.forEach((_, i) => setWheel(i))

  // ============================ tramway ============================
  for (let i = 0; i + 1 < level.rails.length; i++) {
    const a = level.rails[i], b = level.rails[i + 1]
    const len = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / len, uz = (b.z - a.z) / len
    kit.at((a.x + b.x) / 2, (a.z + b.z) / 2, -uz, ux)
    for (const s of [-1, 1]) { kit.box('rust', 0xa99c8a, len + 0.24, 0.05, 0.045, 0, 0.055, s * 0.3); kit.box('rust', 0x7d7365, len + 0.24, 0.02, 0.09, 0, 0.03, s * 0.3) }
    for (let d = -len / 2 + 0.3; d < len / 2; d += 0.72) kit.box('wood', 0x5f5140, 0.15, 0.035, 0.95, d, 0.016, 0, 0, (rng() - 0.5) * 0.08)
  }
  for (const t of level.trains) {
    const g = new THREE.Group(), k2 = createKit().at(0, 0, 0, 1)
    for (const sx of [-1, 1]) for (const sz of [-0.42, 0.42]) { k2.cyl('rust', 0x8a8174, 0.13, 0.05, 'x', sx * 0.3, 0.13, sz, 14); k2.cyl('rust', 0x59534b, 0.05, 0.08, 'x', sx * 0.33, 0.13, sz, 8) }
    k2.box('rust', 0x5f584f, 0.62, 0.1, 1.5, 0, 0.27, 0)
    if (t.kind === 'loco') {
      k2.box('paint', 0xb08a2a, 0.66, 0.42, 0.86, 0, 0.53, 0.28)
      k2.box('paint', 0x3b3a37, 0.6, 0.06, 0.8, 0, 0.77, 0.28)
      k2.box('paint', 0xb08a2a, 0.66, 0.3, 0.08, 0, 0.47, -0.66)
      k2.box('matte', 0x2a241c, 0.4, 0.08, 0.34, 0, 0.42, -0.36)
      k2.cyl('rust', 0xc9c1b4, 0.075, 0.07, 'z', 0, 0.62, 0.74, 14); k2.cyl('matte', 0x151513, 0.06, 0.072, 'z', 0, 0.62, 0.745, 14)
      k2.rod('rust', 0xb8b0a3, 0.012, 0.18, 0.5, -0.12, 0.2, 0.86, -0.2)
      for (const s of [-1, 1]) k2.plane('sign', 0xffffff, 0.6, 0.3, s * 0.336, 0.55, 0.28, signUV('tram'), 0, s * Math.PI / 2)
    } else { // flatbed with drums of copper wire
      k2.box('wood', 0x8f7e66, 0.72, 0.05, 1.5, 0, 0.345, 0)
      for (const z of [-0.36, 0.34]) {
        for (const x of [-0.24, 0.24]) k2.cyl('wood', 0x9b8a70, 0.3, 0.04, 'x', x, 0.67, z, 18)
        k2.cyl('rust', 0xb06a3a, 0.22, 0.44, 'x', 0, 0.67, z, 18)
      }
    }
    k2.flush(g, materials, track)
    g.position.set(t.x, 0.015, t.z); g.rotation.set(0, t.rot, t.roll, 'YXZ')
    group.add(g)
  }

  // ============================ doors ============================
  const uses = [] // invisible proxies the InteractionSystem raycasts against
  const doors = []
  const useBox = track(new THREE.BoxGeometry(1, 1, 1), 'geo'), useMat = track(new THREE.MeshBasicMaterial(), 'mat')
  function addUse(rec, at, w, h, y, depth = 0.16) {
    const m = new THREE.Mesh(useBox, useMat)
    m.visible = false // the renderer skips it, raycasters don't
    m.scale.set(w, h, depth)
    m.position.set(at.x + at.nx * depth / 2, y, at.z + at.nz * depth / 2)
    m.rotation.y = Math.atan2(at.nx, at.nz)
    m.userData.use = rec
    group.add(m)
    uses.push(m)
    return rec
  }
  for (const d of level.doors) {
    kit.at(d.x, d.z, d.nx, d.nz)
    doorFrame(kit, d.w, d.h)
    const signY = d.window ? 1.18 : 1.52
    if (d.kind !== 'closet' && d.kind !== 'void') {
      doorLeaf(kit, d)
      if (d.sign) kit.plane('sign', 0xffffff, 0.46, 0.23, 0, signY, 0.05, signUV(d.sign))
      const q = rng() // the odd spray-painted symbol
      if (d.kind === 'locked' && q < 0.09) kit.plane('sign', 0xffffff, 0.8, 0.4, 0, q < 0.05 ? 1.05 : 0.7, 0.056, signUV(q < 0.05 ? 'eye' : 'count'))
      addUse({ kind: 'locked', style: d.kind, prompt: d.kind === 'locked' ? 'Try the <b>door</b>' : `Try the <b>${d.kind} door</b>` }, d, d.w, d.h, d.h / 2)
      continue
    }
    if (d.kind === 'void' && rng() < 0.7) kit.plane('sign', 0xffffff, 0.8, 0.4, 1.08, 1.45, 0.012, signUV('notdoor'))
    const pivot = new THREE.Group(), k2 = createKit().at(0, 0, 0, 1)
    doorLeaf(k2, d, d.w / 2, 0)
    if (d.sign) k2.plane('sign', 0xffffff, 0.46, 0.23, d.w / 2, signY, 0.05, signUV(d.sign))
    k2.flush(pivot, materials, track)
    const base = Math.atan2(d.nx, d.nz)
    pivot.position.set(d.x - d.nz * d.w / 2, 0, d.z + d.nx * d.w / 2)
    pivot.rotation.y = base
    group.add(pivot)
    d.rec = addUse({ kind: d.kind, prompt: 'Open the <b>door</b>', door: d, pivot, base, open: 0, opened: false, disabled: false }, d, d.w, d.h, d.h / 2)
    doors.push(d.rec)
    if (d.kind === 'void') { kit.box('void', 0, 1.94, 0.012, 1.72, 0, 0.006, -0.87); continue }
    const kind = (rng() * 4) | 0
    if (kind === 0) { // PC room
      kit.box('wood', 0x8a785c, 1.7, 0.04, 0.42, 0, 0.72, -1.42)
      for (const x of [-0.5, 0.3]) {
        kit.box('paint', 0xa49e8b, 0.38, 0.32, 0.32, x, 0.9, -1.46)
        kit.box('glow', x < 0 ? new THREE.Color(0.14, 0.55, 0.22) : new THREE.Color(0.1, 0.2, 0.6), 0.27, 0.2, 0.01, x, 0.91, -1.295)
      }
    } else if (kind === 1) { // filing cabinet, all drawers stuck
      kit.box('rust', 0x857d72, 0.62, 1.7, 0.4, 0.5, 0.85, -1.46)
      for (let i = 0; i < 4; i++) kit.box('rust', 0x9d9588, 0.56, 0.38, 0.02, 0.5, 0.24 + i * 0.42, -1.25)
    } else for (let i = 0; i < 4; i++) { const s = 0.3 + rng() * 0.18; kit.box('matte', [0x9c7a4c, 0x86683f, 0xa98b5e][i % 3], s, s, s * 0.9, -0.72 + i * 0.46, s / 2, -1.44, 0, rng() - 0.5) }
  }

  // ---------- the way back: "1" ----------
  kit.at(level.back.x, level.back.z, level.back.nx, level.back.nz)
  doorFrame(kit, DOOR_W, DOOR_H, 0x5a6a78)
  doorLeaf(kit, { w: DOOR_W, h: DOOR_H, tint: 0x8d9aa2, kind: 'back', embossed: true })
  kit.plane('sign', 0xffffff, 0.9, 0.45, 0, 1.45, 0.056, signUV('scratch1'))
  addUse({ kind: 'back', prompt: 'Go back to <b>LEVEL 1</b>' }, level.back, DOOR_W, DOOR_H, DOOR_H / 2)

  // ---------- the way on: "3" ----------
  const ex = level.exit
  const exitState = { powered: 0, opening: false, open: 0 }
  kit.at(ex.x, ex.z, ex.nx, ex.nz)
  doorFrame(kit, ex.w, ex.h, 0x4d4a44)
  kit.box('paint', 0xb08a2a, ex.w + 0.5, 0.1, 0.1, 0, ex.h + 0.19, 0.06)
  for (let i = 0; i < 9; i++) kit.box('matte', 0x15130f, 0.07, 0.105, 0.105, -0.76 + i * 0.19, ex.h + 0.19, 0.0605, 0, 0, 0.5)
  kit.plane('sign', 0xffffff, 0.44, 0.22, 0.93, 1.55, 0.012, signUV('HIGH VOLTAGE'))
  kit.box('paint', 0x55585a, 0.2, 0.3, 0.08, 0.95, 1.2, 0.04)
  const shutter = new THREE.Group()
  {
    const k2 = createKit().at(0, 0, 0, 1)
    k2.box('paint', 0x8b9092, ex.w + 0.02, ex.h, 0.09, 0, ex.h / 2, 0)
    for (let y = 0.2; y < ex.h - 0.1; y += 0.3) k2.box('rust', 0x7e7a72, ex.w, 0.05, 0.03, 0, y, 0.05)
    k2.plane('sign', 0xffffff, 1.5, 0.75, 0, 1.32, 0.075, signUV('scratch3'))
    k2.flush(shutter, materials, track)
    shutter.position.set(ex.x - ex.nx * 0.06, 0, ex.z - ex.nz * 0.06)
    shutter.rotation.y = Math.atan2(ex.nx, ex.nz)
    group.add(shutter)
  }
  const exitRec = addUse({ kind: 'exit', prompt: 'Try the <b>Level 3 door</b>', disabled: false }, ex, ex.w, ex.h, ex.h / 2)
  const lampGeo = track(new THREE.SphereGeometry(0.05, 12, 8), 'geo')
  const deadLamp = new THREE.Color(0.35, 0.06, 0.04), goodLamp = new THREE.Color(0.25, 2.0, 0.55), violetLamp = new THREE.Color(1.1, 0.4, 2.0)
  function lampAt(at, y, off, out) {
    const m = new THREE.Mesh(lampGeo, track(new THREE.MeshBasicMaterial({ color: deadLamp }), 'mat'))
    m.position.set(at.x + at.nx * out + at.nz * off, y, at.z + at.nz * out - at.nx * off)
    group.add(m)
    return m.material
  }
  const exitLamps = [-0.32, 0, 0.32].map((o) => lampAt(ex, ex.h + 0.4, o, 0.05))
  // cold arc-light beyond it: the Electrical Station
  const exitGlowMat = track(new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }), 'mat')
  {
    const p = new THREE.Mesh(track(new THREE.PlaneGeometry(ex.w, ex.h), 'geo'), exitGlowMat)
    p.position.set(ex.end.x, ex.h / 2, ex.end.z)
    p.rotation.y = Math.atan2(ex.nx, ex.nz)
    group.add(p)
  }

  // ============================ breakers ============================
  const circuits = level.circuits.map((c) => {
    const f = c.panel
    kit.at(f.x, f.z, f.nx, f.nz)
    kit.box('paint', 0x5f6b66, 1.5, 1.9, 0.3, 0, 1.15, 0.15)
    kit.box('paint', 0x74817b, 1.36, 1.74, 0.02, 0, 1.15, 0.305)
    kit.box('matte', 0x171512, 0.24, 0.66, 0.03, 0.3, 1.2, 0.31)
    kit.plane('gauge', 0xffffff, 0.56, 0.5, -0.32, 1.5, 0.322)
    for (let i = 0; i < 6; i++) kit.box('matte', 0x1d1b17, 0.07, 0.12, 0.04, -0.56 + i * 0.1, 0.86, 0.325)
    for (let i = 0; i < 4; i++) kit.cyl('rust', 0x8b8377, 0.045, ROOM_H - 2.1, 'y', -0.5 + i * 0.33, 2.1 + (ROOM_H - 2.1) / 2, 0.14, 8)
    kit.plane('sign', 0xffffff, 1.1, 0.55, 0, 2.42, 0.2, signUV(c.tag))
    const lever = new THREE.Group(), k2 = createKit().at(0, 0, 0, 1)
    k2.box('rust', 0xb9b1a4, 0.05, 0.05, 0.3, 0, 0, 0.15)
    k2.box('paint', 0xc23a22, 0.2, 0.07, 0.07, 0, 0, 0.32)
    k2.flush(lever, materials, track)
    lever.position.set(f.x + f.nx * 0.32 + f.nz * 0.3, 1.2, f.z + f.nz * 0.32 - f.nx * 0.3)
    lever.rotation.set(0.95, Math.atan2(f.nx, f.nz), 0, 'YXZ')
    group.add(lever)
    const lamp = lampAt(f, 1.98, 0.3, 0.33)
    lamp.color.copy(violetLamp)
    const rec = addUse({ kind: 'breaker', prompt: `Throw <b>breaker ${c.tag}</b>`, range: 2.8, disabled: false }, f, 1.5, 1.9, 1.15, 0.5)
    return { tag: c.tag, block: c.block, node: c.node, powered: false, strike: 0, lever, lamp, rec, x: f.x, z: f.z }
  })
  const circuitOf = new Map(circuits.map((c) => [c.block, c]))

  // ============================ signs, graffiti, floor marks ============================
  const hangSign = (n, id) => {
    for (const [k, e] of n.edges) {
      const ux = Math.cos(k * Math.PI / 4), uz = Math.sin(k * Math.PI / 4)
      if (e.len < ROOM_R + 2.2) continue
      kit.at(n.x + ux * (ROOM_R + 0.7), n.z + uz * (ROOM_R + 0.7), ux, uz)
      kit.box('paint', 0x55585a, 1.0, 0.5, 0.03, 0, 2.28, 0)
      kit.plane('sign', 0xffffff, 0.96, 0.48, 0, 2.28, 0.018, signUV(id))
      kit.plane('sign', 0xffffff, 0.96, 0.48, 0, 2.28, -0.018, signUV(id), 0, Math.PI)
      for (const s of [-1, 1]) kit.box('rustHi', 0x7d7568, 0.012, 0.4, 0.012, s * 0.42, 2.7, 0)
    }
  }
  hangSign(level.el3a, 'el3a')
  for (const c of circuits) hangSign(c.node, c.tag)
  {
    const spots = [...level.wallSpots]
    const inDark = (s) => s.brown
    for (const [id, w, y, test] of [
      ['jerry', 1.3, 1.5], ['crouch', 1.4, 1.35], ['wave', 1.3, 1.5], ['steam', 1.3, 1.4], ['dark', 1.3, 1.5, inDark],
      ['eta', 1.2, 1.6], ['macchina', 0.7, 1.6], ['count', 1.0, 0.9], ['eye', 0.9, 1.5], ['eta', 1.2, 1.4], ['crouch', 1.2, 1.3], ['dark', 1.1, 1.3, inDark]
    ]) {
      const i = spots.findIndex(test || (() => true))
      if (i < 0) continue
      const s = spots.splice(i, 1)[0]
      kit.at(s.x, s.z, s.nx, s.nz).plane('sign', 0xffffff, w, w / 2, 0, y, 0.012, signUV(id))
    }
  }
  if (level.decals.length) {
    const geos = level.decals.map((d) => {
      const i = FLOOR_MARKS.findIndex((m) => m.label === d.label)
      const g = new THREE.PlaneGeometry(0.42, 0.84), a = g.attributes.uv
      for (let k = 0; k < 4; k++) a.setXY(k, ((i % 4) + a.getX(k)) / 4, 1 - (((i / 4) | 0) + 1 - a.getY(k)) / 2)
      g.rotateX(-Math.PI / 2); g.rotateY(d.rot + Math.PI); g.translate(d.x, 0.012, d.z)
      return g
    })
    const m = new THREE.Mesh(track(mergeGeometries(geos), 'geo'),
      track(new THREE.MeshStandardMaterial({ map: tex.floorMarks, transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 'mat'))
    m.receiveShadow = true
    m.renderOrder = 1
    group.add(m)
  }

  // ============================ litter & leaks ============================
  const leaks = []
  for (const e of level.edges) {
    for (let i = 0; i < 3; i++) {
      const p = e.pt(e.s0 + rng() * (e.s1 - e.s0), (rng() - 0.5) * 1.9)
      kit.at(p.x, p.z, rng() - 0.5, rng() - 0.5)
      if (rng() < 0.6) kit.plane('paperM', 0xd8d2c0, 0.16 + rng() * 0.08, 0.22, 0, 0.008 + rng() * 0.004, 0, null, -Math.PI / 2 + (rng() - 0.5) * 0.1, 0, rng() * 6)
      else for (let k = 0; k < 4; k++) kit.box('matte', 0xb9c4c4, 0.02 + rng() * 0.03, 0.004, 0.015, (rng() - 0.5) * 0.3, 0.006, (rng() - 0.5) * 0.3, 0, rng() * 6)
    }
    if (rng() < 0.42) leaks.push({ ...e.pt(e.s0 + rng() * (e.s1 - e.s0), (rng() - 0.5) * 1.2), r: 0.35 + rng() * 0.6, dark: rng() < 0.3 })
  }
  if (leaks.length) {
    // irregular pools: water off the pipes, and some that isn't water
    const blob = track(new THREE.CircleGeometry(1, 26), 'geo'), p = blob.attributes.position
    for (let i = 1; i < p.count; i++) { const a = Math.atan2(p.getY(i), p.getX(i)), k = 0.8 + 0.12 * Math.sin(a * 3 + 1) + 0.08 * Math.sin(a * 5); p.setXY(i, p.getX(i) * k, p.getY(i) * k) }
    blob.rotateX(-Math.PI / 2)
    const wet = track(new THREE.MeshPhysicalMaterial({ color: 0x15140f, roughness: 0.07, clearcoat: 1, clearcoatRoughness: 0.06, bumpMap: tex.ripple, bumpScale: 0.25, transparent: true, opacity: 0.72, depthWrite: false }), 'mat')
    const goo = track(new THREE.MeshPhysicalMaterial({ color: 0x020203, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.12 }), 'mat')
    for (const [mat, list] of [[wet, leaks.filter((l) => !l.dark)], [goo, leaks.filter((l) => l.dark)]]) {
      if (!list.length) continue
      const inst = new THREE.InstancedMesh(blob, mat, list.length)
      list.forEach((l, i) => {
        dummy.position.set(l.x, 0.009 + (i % 7) * 0.0006, l.z); dummy.rotation.set(0, rng() * 6, 0); dummy.scale.set(l.r, 1, l.r * (0.6 + rng() * 0.4))
        dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix)
      })
      inst.receiveShadow = true
      inst.renderOrder = 1
      group.add(inst)
    }
  }
  for (const c of level.crawls) { // fallen duct: crouch under it
    kit.at(c.x, c.z, c.dx, c.dz)
    kit.box('paint', 0x8d9190, 2.6, 0.42, 0.62, 0, 1.36, 0, 0.1, 0, 0.13)
    for (const x of [-0.8, 0, 0.8]) kit.box('rust', 0x7b776f, 0.05, 0.47, 0.67, x, 1.36 + x * 0.13, 0, 0.1, 0, 0.13)
    kit.rod('rust', 0x8d857a, 0.05, -1.15, 1.0, 0.3, 0.7, 2.7, 0.2, 8)
    kit.rod('matte', 0x15130f, 0.012, 0.3, 1.1, 0.1, 0.34, 1.6, 0.1); kit.rod('matte', 0x4d1d14, 0.012, -0.5, 1.02, -0.15, -0.44, 1.5, -0.1)
  }

  // ============================ steam ============================
  const vents = level.steam.slice(0, STEAM_VENTS).map((s) => ({ ...s, dur: s.on, gap: s.off, clock: s.phase, on: 0, live: false }))
  let steamU = null
  if (vents.length) {
    const PER = 46, n = vents.length * PER
    const pos = new Float32Array(n * 3), dir = new Float32Array(n * 3), seed = new Float32Array(n), vi = new Float32Array(n)
    vents.forEach((v, i) => {
      kit.at(v.x, v.z, v.dirX, v.dirZ)
      kit.cyl('rust', 0x9d9385, 0.1, 0.12, 'x', 0, v.y, -0.12, 12); kit.torus('rust', 0x6b4a2c, 0.11, 0.025, 'x', 0, v.y, -0.12, 14)
      kit.box('matte', 0x0c0a08, 0.05, 0.05, 0.05, 0, v.y, -0.03)
      for (const x of [-0.5, 0.5]) kit.box('paint', 0xc9a21c, 0.05, 0.01, 2.0, x, 0.006, 1.0) // someone taped it off
      for (let k = 0; k < PER; k++) {
        const j = i * PER + k
        pos.set([v.x, v.y, v.z], j * 3); dir.set([v.dirX, 0.05, v.dirZ], j * 3); seed[j] = rng(); vi[j] = i
      }
    })
    const g = track(new THREE.BufferGeometry(), 'geo')
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aDir', new THREE.BufferAttribute(dir, 3))
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1)); g.setAttribute('aVent', new THREE.BufferAttribute(vi, 1))
    steamU = { uTime: { value: 0 }, uScale: { value: 400 }, uOn: { value: new Float32Array(STEAM_VENTS) }, uLit: { value: new Float32Array(STEAM_VENTS) } }
    const pts = new THREE.Points(g, track(new THREE.ShaderMaterial({ ...SteamShader, uniforms: steamU, transparent: true, depthWrite: false }), 'mat'))
    pts.frustumCulled = false
    pts.renderOrder = 7
    group.add(pts)
  }

  // ============================ light fixtures ============================
  const fixtures = level.fixtures.map((f) => ({ ...f, phase: rng() * 100, value: 0, circuit: circuitOf.get(f.block) || null, delay: rng() * 1.7 + 0.15, lamp: f.kind === 'lamp' }))
  const glowFix = (x, z, y, color, value) => { const f = { x, z, y, color, value, state: value ? 'steady' : 'dead', kind: 'glow', phase: rng() * 9, circuit: null }; fixtures.push(f); return f }
  const exitFix = glowFix(ex.x - ex.nx * 0.9, ex.z - ex.nz * 0.9, 2.1, 'exit', 0)
  const windows = level.windows.map((w) => ({ ...w, fx: glowFix(w.x + w.nx * 0.7, w.z + w.nz * 0.7, 1.6, 'window', 1), gone: false, fade: 1 }))
  const tubes = fixtures.filter((f) => f.kind !== 'glow')
  const strips = tubes.filter((f) => !f.lamp), lamps = tubes.filter((f) => f.lamp)
  const tubeMat = track(new THREE.MeshBasicMaterial(), 'mat')
  function fit(geo, mat, list, own = false) { // one instance per fixture
    const inst = new THREE.InstancedMesh(track(geo, 'geo'), mat, list.length)
    list.forEach((f, i) => {
      dummy.position.set(f.x, f.y, f.z); dummy.rotation.set(0, f.rot, f.tilt, 'YXZ'); dummy.scale.set(1, 1, 1)
      dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix)
      if (own) { f.idx = i; f.inst = inst }
    })
    group.add(inst)
    return inst
  }
  fit(stripHousing(), track(new THREE.MeshStandardMaterial({ map: tex.paintMetal, color: 0x8b8d88, roughness: 0.6, metalness: 0.35 }), 'mat'), strips)
  const tubeInst = fit(stripTubes(), tubeMat, strips, true)
  fit(lampCage(), track(new THREE.MeshStandardMaterial({ map: tex.rust, roughness: 0.66, metalness: 0.5 }), 'mat'), lamps)
  const lampInst = fit(new THREE.SphereGeometry(0.075, 14, 10), tubeMat, lamps, true)
  for (const f of strips) if (f.room) kit.at(f.x, f.z, 0, 1).box('rustHi', 0x6d665b, 0.014, 0.6, 0.014, 0, ROOM_H - 0.3, 0)

  // Fake pools of light: only six real lamps follow the player, but the far
  // end of a corridor should still show which tubes are alive.
  const glowGeo = track(new THREE.PlaneGeometry(1, 1), 'geo')
  glowGeo.rotateX(-Math.PI / 2)
  const glowInst = new THREE.InstancedMesh(glowGeo,
    track(new THREE.MeshBasicMaterial({ map: tex.glowSpot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 'mat'), tubes.length * 2)
  tubes.forEach((f, i) => {
    f.glow = i
    dummy.rotation.set(0, f.rot, 0, 'YXZ')
    dummy.position.set(f.x, 0.03, f.z); dummy.scale.set(f.lamp ? 2.3 : 3.6, 1, 2.3); dummy.updateMatrix(); glowInst.setMatrixAt(i * 2, dummy.matrix)
    dummy.position.y = (f.y > WALL_H ? ROOM_H : WALL_H) - 0.012; dummy.scale.set(f.lamp ? 1.8 : 2.6, 1, 1.7); dummy.updateMatrix(); glowInst.setMatrixAt(i * 2 + 1, dummy.matrix)
  })
  glowInst.renderOrder = 4
  group.add(glowInst)

  // ---------- volumetric cones: one mesh per circuit so they can go out ----------
  const cones = []
  for (const c of [null, ...circuits]) {
    const geos = []
    for (const f of strips) {
      if (f.state === 'dead' || f.circuit !== c || rng() > 0.62) continue
      const h = f.y - 0.06
      const g = new THREE.CylinderGeometry(0.16, 0.85, h, 14, 1, true)
      g.scale(1.9, 1, 1); g.rotateY(f.rot); g.translate(f.x, h / 2 + 0.03, f.z)
      const t = LIGHT[f.color][1], n = g.attributes.position.count, a = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) { a[i * 3] = t.r; a[i * 3 + 1] = t.g; a[i * 3 + 2] = t.b }
      g.setAttribute('aTint', new THREE.BufferAttribute(a, 3))
      geos.push(g)
    }
    if (!geos.length) continue
    const mat = track(new THREE.ShaderMaterial({ ...ConeShader, uniforms: THREE.UniformsUtils.clone(ConeShader.uniforms), transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), 'mat')
    const m = new THREE.Mesh(track(mergeGeometries(geos), 'geo'), mat)
    m.renderOrder = 6
    m.frustumCulled = false
    group.add(m)
    cones.push({ mat, circuit: c, level: c ? 0 : 1 })
  }

  // ---------- dust ----------
  const dustMat = track(new THREE.ShaderMaterial({ ...DustShader, uniforms: THREE.UniformsUtils.clone(DustShader.uniforms), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 'mat')
  {
    const N = 800, pos = new Float32Array(N * 3), seedA = new Float32Array(N)
    for (let i = 0; i < N; i++) { pos[i * 3] = rng() * span; pos[i * 3 + 1] = rng() * WALL_H; pos[i * 3 + 2] = rng() * span; seedA[i] = rng() }
    const g = track(new THREE.BufferGeometry(), 'geo')
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seedA, 1))
    dustMat.uniforms.uCamPos.value = new THREE.Vector3()
    dustMat.uniforms.uOpacity.value = 0.4
    const dust = new THREE.Points(g, dustMat)
    dust.renderOrder = 7
    dust.frustumCulled = false
    group.add(dust)
  }

  // ---------- deathmoths: small, grey, only interested in the light ----------
  const MOTHS = 14
  const mothGeo = track(new THREE.BufferGeometry(), 'geo') // a shallow V: two wings
  mothGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.02, 0.05, 0.028, -0.03, 0.035, 0.022, 0.03, 0, 0, -0.02, -0.05, 0.028, -0.03, -0.035, 0.022, 0.03], 3))
  mothGeo.computeVertexNormals()
  const mothInst = new THREE.InstancedMesh(mothGeo, track(new THREE.MeshStandardMaterial({ color: 0x8c8378, roughness: 1, side: THREE.DoubleSide }), 'mat'), MOTHS)
  mothInst.frustumCulled = false
  group.add(mothInst)

  // ============================ EL3A wall map ============================
  {
    const map = track(sectionMap(level), 'tex')
    const items = level.rooms.find((r) => r.type === 'el3a').items
    const f = items.find((i) => i.item === 'desk') || items[0]
    const m = new THREE.Mesh(track(new THREE.PlaneGeometry(1.75, 1.75), 'geo'), track(new THREE.MeshStandardMaterial({ map, roughness: 0.8, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.16 }), 'mat'))
    m.position.set(f.x + f.nx * 0.03, 2.2, f.z + f.nz * 0.03)
    m.rotation.y = Math.atan2(f.nx, f.nz)
    group.add(m)
    kit.at(f.x, f.z, f.nx, f.nz)
    for (const s of [-1, 1]) { kit.box('wood', 0x7d6d57, 0.05, 1.85, 0.03, s * 0.9, 2.2, 0.02); kit.box('wood', 0x7d6d57, 1.85, 0.05, 0.03, 0, 2.2 + s * 0.9, 0.02) }
  }

  // ============================ Windows (Entity 2) ============================
  const viewTex = track(windowView(), 'tex'), figureTex = track(windowFigure(), 'tex')
  for (const w of windows) {
    kit.at(w.x, w.z, w.nx, w.nz)
    for (const s of [-1, 1]) { kit.box('wood', 0xcfc6b2, 0.1, 1.42, 0.08, s * 0.62, 1.5, 0.04); kit.box('wood', 0xcfc6b2, 1.34, 0.1, 0.08, 0, 1.5 + s * 0.67, 0.04) }
    kit.box('wood', 0xcfc6b2, 1.5, 0.06, 0.2, 0, 0.78, 0.1); kit.box('wood', 0xcfc6b2, 0.04, 1.3, 0.05, 0, 1.5, 0.03); kit.box('wood', 0xcfc6b2, 1.2, 0.04, 0.05, 0, 1.5, 0.03)
    const g = new THREE.Group()
    const add = (geo, map, z, color, order) => {
      const m = new THREE.Mesh(track(geo, 'geo'), track(new THREE.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false }), 'mat'))
      m.position.z = z; m.renderOrder = order
      g.add(m)
      return m
    }
    w.pane = add(new THREE.PlaneGeometry(1.2, 1.3), viewTex, 0.006, 0xffffff, 2)
    w.figure = add(new THREE.PlaneGeometry(0.95, 1.0), figureTex, 0.012, 0xffffff, 3); w.figure.position.y = -0.14
    const armG = new THREE.PlaneGeometry(0.075, 0.5); armG.translate(0, 0.22, 0)
    w.arm = add(armG, null, 0.016, 0x0b0604, 3); w.arm.position.set(0.2, -0.12, 0.016)
    g.position.set(w.x + w.nx * 0.01, 1.5, w.z + w.nz * 0.01); g.rotation.y = Math.atan2(w.nx, w.nz)
    group.add(g)
  }

  // ============================ Liquid Silence ============================
  const hush = { t: 0, x: 0, z: 0 }
  const hushMesh = new THREE.Mesh(track(new THREE.CircleGeometry(1, 30), 'geo'), track(new THREE.MeshPhysicalMaterial({ color: 0x010102, roughness: 0.12, clearcoat: 1, transparent: true, depthWrite: false }), 'mat'))
  hushMesh.rotation.x = -Math.PI / 2; hushMesh.visible = false; hushMesh.renderOrder = 2
  group.add(hushMesh)
  function pourSilence(x, z, seconds) {
    hush.t = seconds; hush.x = x; hush.z = z
    hushMesh.position.set(x, 0.026, z); hushMesh.scale.setScalar(0.05); hushMesh.visible = true
  }

  // Everything static so far goes out with the fog: merged sections, doors, trains…
  const always = new Set(group.children.filter((o) => o.isPoints || o.isInstancedMesh || o.isLight || o.frustumCulled === false || o === floor || o === hushMesh || uses.includes(o)))
  kit.flush(group, materials, track)
  group.updateMatrixWorld(true)
  const sections = group.children.filter((o) => !always.has(o)).map((o) => ({ o, box: new THREE.Box3().setFromObject(o) }))
  function cull(px, pz) {
    for (const { o, box } of sections) {
      const dx = Math.max(box.min.x - px, 0, px - box.max.x), dz = Math.max(box.min.z - pz, 0, pz - box.max.z)
      o.visible = dx * dx + dz * dz < SIGHT * SIGHT
    }
    for (const pk of pickups) {
      if (pk.taken) continue
      pk.mesh.visible = (!pk.behind || pk.behind.opened) && (pk.x - px) ** 2 + (pk.z - pz) ** 2 < 900
      pk.ring.visible = pk.mesh.visible && !pk.opened
    }
  }

  // ============================ pickups ============================
  const pickups = [], crates = []
  const ringMat = track(new THREE.MeshBasicMaterial({ color: 0xffdf8a, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), 'mat')
  const ringGeo = track(new THREE.RingGeometry(0.16, 0.21, 24), 'geo')
  const noteGeo = track(new THREE.PlaneGeometry(0.3, 0.42), 'geo')
  const noteMat = track(new THREE.MeshStandardMaterial({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide }), 'mat')
  const crateMat = track(new THREE.MeshStandardMaterial({ map: tex.crate, roughness: 0.88 }), 'mat')
  const crateDark = track(new THREE.MeshStandardMaterial({ color: 0x17110a, roughness: 1 }), 'mat')
  const crateGeo = [new THREE.BoxGeometry(0.62, 0.46, 0.62), new THREE.BoxGeometry(0.56, 0.02, 0.56), new THREE.BoxGeometry(0.67, 0.06, 0.67)].map((g) => track(g, 'geo'))
  const PROP = { almond: () => thermosMesh(rng), energy: energyBarMesh, battery: batteryMesh, flashlight: flashlightPropMesh, silence: silenceMesh }
  for (const l of level.loot) {
    let mesh
    if (l.type === 'note') {
      mesh = new THREE.Group()
      const p = new THREE.Mesh(noteGeo, noteMat)
      p.rotation.set(-Math.PI / 2, 0, rng() * 3); p.position.y = 0.024
      mesh.add(p)
    } else if (l.type === 'crate') {
      mesh = new THREE.Group()
      const body = new THREE.Mesh(crateGeo[0], crateMat); body.position.y = 0.23; body.castShadow = body.receiveShadow = true
      const inner = new THREE.Mesh(crateGeo[1], crateDark); inner.position.y = 0.455
      const lidPivot = new THREE.Group(); lidPivot.position.set(0, 0.49, -0.3)
      const lid = new THREE.Mesh(crateGeo[2], crateMat); lid.position.z = 0.3; lid.castShadow = true
      lidPivot.add(lid); mesh.add(body, inner, lidPivot)
      mesh.userData.lidPivot = lidPivot
      mesh.rotation.y = l.rot || 0
    } else { mesh = PROP[l.type](); mesh.rotation.y = rng() * 6.28 }
    mesh.position.set(l.x, l.y, l.z)
    const rec = { type: l.type, mesh, x: l.x, z: l.z, baseY: l.y, phase: rng() * 10, taken: false, spin: l.type !== 'note' && l.type !== 'crate', noteId: l.noteId, behind: l.door ? l.door.rec : null }
    if (l.type === 'crate') { rec.opened = false; crates.push(rec) }
    const ring = rec.ring = new THREE.Mesh(ringGeo, ringMat)
    ring.rotation.x = -Math.PI / 2; ring.position.set(l.x, l.y + 0.035, l.z); ring.renderOrder = 5
    mesh.userData.pickup = rec
    group.add(mesh, ring)
    pickups.push(rec)
  }

  // ============================ line of sight ============================
  function blocked(ax, az, bx, bz) {
    const minX = Math.min(ax, bx), maxX = Math.max(ax, bx), minZ = Math.min(az, bz), maxZ = Math.max(az, bz)
    const rx = bx - ax, rz = bz - az
    for (const c of colliders) {
      if (c.crouchGate || c.maxX < minX || c.minX > maxX || c.maxZ < minZ || c.minZ > maxZ) continue
      const s = c.seg, sx = s.bx - s.ax, sz = s.bz - s.az
      const den = rx * sz - rz * sx
      if (Math.abs(den) < 1e-9) continue
      const t = ((s.ax - ax) * sz - (s.az - az) * sx) / den, u = ((s.ax - ax) * rz - (s.az - az) * rx) / den
      if (t > 0 && t < 1 && u >= 0 && u <= 1) return true
    }
    return false
  }
  // InteractionSystem veto: nothing gets picked up through walls or shut doors
  const eye = { x: 0, z: 0 }
  const canReach = (rec) => !!rec.kind || (!(rec.behind && !rec.behind.opened) && !blocked(eye.x, eye.z, rec.x, rec.z))

  // ============================ entities ============================
  const clumps = createClumps({ group, level, rng, track, blocked, count: 4 })
  const smiler = { active: false, dist: 999, caught: false, mesh: null, life: 0, fade: 0, x: 0, z: 0, wait: 9 + rng() * 6 }
  smiler.mat = track(new THREE.MeshBasicMaterial({ map: track(smilerTexture(), 'tex'), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), 'mat')
  smiler.mesh = new THREE.Mesh(track(new THREE.PlaneGeometry(0.85, 0.85), 'geo'), smiler.mat)
  smiler.mesh.renderOrder = 9; smiler.mesh.visible = false
  group.add(smiler.mesh)

  // ============================ light pool ============================
  const pool = []
  for (let i = 0; i < 6; i++) {
    const light = new THREE.PointLight(0xffffff, 0, 11, 1.7)
    light.position.set(-50, -10, -50)
    group.add(light)
    pool.push({ light, f: null })
  }
  const alive = (f) => f.state !== 'dead' && (!f.circuit || (f.lamp ? !f.circuit.powered : f.circuit.powered))
  function updatePool(px, pz) {
    const near = []
    for (const f of fixtures) {
      const dx = f.x - px, dz = f.z - pz, d2 = dx * dx + dz * dz
      if (d2 < 196 && alive(f)) near.push([d2, f])
    }
    near.sort((a, b) => a[0] - b[0])
    pool.forEach((p, i) => {
      p.f = near[i] ? near[i][1] : null
      if (!p.f) { p.light.intensity = 0; return }
      p.light.position.set(p.f.x, p.f.y - 0.14, p.f.z)
      p.light.color.copy(LIGHT[p.f.color][1])
    })
  }

  // Until all three circuits are back the mains keeps sagging.
  const sag = { active: false, timer: 38 + rng() * 25, k: 1 }
  function lightValue(f, t) {
    if (f.state === 'dead') return 0
    if (f.lamp) return f.circuit.powered ? 0 : 0.62 + 0.1 * Math.sin(t * 1.6 + f.phase) // soft, slow
    if (f.circuit) {
      if (!f.circuit.powered) return 0
      const s = f.circuit.strike - f.delay
      if (s < 0) return 0
      if (s < 0.9) return Math.sin(s * 61 + f.phase) > 0.2 ? 0.75 : 0.05 // tubes striking
    }
    let v
    if (f.state === 'steady') v = 0.95 + 0.05 * Math.sin(t * 50 + f.phase) * Math.sin(t * 3.7 + f.phase)
    else {
      const h = Math.abs(Math.sin(Math.floor(t * 11 + f.phase * 7) * 12.9898 + f.phase) * 43758.5453) % 1
      v = 0.78 + 0.2 * Math.sin(t * 47 + f.phase * 13)
      if (h > 0.82) v = 0.06 + h * 0.2
      else if (h > 0.76) v = 0.35 + 0.3 * Math.abs(Math.sin(t * 90 + f.phase))
    }
    if (f.color !== 'warm') v *= sag.k // EL3A runs off its own batteries
    return Math.max(0.03, v)
  }
  const _col = new THREE.Color()
  function paintFixture(f, px, pz) {
    const base = LIGHT[f.color]
    f.inst.setColorAt(f.idx, _col.copy(base[0]).multiplyScalar(f.value > 0 ? 0.1 + f.value * 1.05 : 0.035))
    const fade = Math.exp(-((Math.hypot(f.x - px, f.z - pz) * 0.055) ** 2)) * f.value
    glowInst.setColorAt(f.glow * 2, _col.copy(base[1]).multiplyScalar(fade * (f.lamp ? 0.10 : 0.13)))
    glowInst.setColorAt(f.glow * 2 + 1, _col.copy(base[1]).multiplyScalar(fade * 0.16))
  }
  for (const f of tubes) { f.value = lightValue(f, 0); paintFixture(f, level.spawnWorld.x, level.spawnWorld.z) }
  updatePool(level.spawnWorld.x, level.spawnWorld.z)

  // ============================ queries ============================
  const inSafe = (x, z) => Math.hypot(x - level.el3a.x, z - level.el3a.z) < ROOM_R
  function nearestOnFixture(px, pz) {
    let best = null, bd = Infinity
    for (const f of fixtures) {
      if (!alive(f)) continue
      // a violet lamp comforts you underneath it, not from down the hall
      const d = Math.hypot(f.x - px, f.z - pz) * (f.lamp ? 2.6 : 1)
      if (d < bd) { bd = d; best = f }
    }
    return best ? { fixture: best, dist: bd } : null
  }
  function litNear(px, pz) {
    let best = 0
    for (const f of strips) {
      if (f.value <= best) continue
      const dx = f.x - px, dz = f.z - pz
      if (dx * dx + dz * dz < 7.5) best = f.value
    }
    return best * 0.62
  }
  const _to = new THREE.Vector3()
  function gazeIntensity(camPos, camDir) {
    let best = 0
    for (const f of strips) {
      if (f.value < 0.25) continue
      _to.set(f.x - camPos.x, f.y - camPos.y, f.z - camPos.z)
      const dist = _to.length()
      if (dist > 14 || dist < 0.6) continue
      const dot = _to.divideScalar(dist).dot(camDir)
      if (dot > 0.95) best = Math.max(best, THREE.MathUtils.smoothstep(dot, 0.95, 0.997) * (1 - dist / 16) * Math.min(1, f.value + 0.2) * 0.8)
    }
    if (smiler.active && smiler.mesh.visible) { // staring into the Smiler is worse
      _to.copy(smiler.mesh.position).sub(camPos)
      const dist = _to.length()
      if (dist > 0.5 && dist < 22) best = Math.max(best, THREE.MathUtils.smoothstep(_to.divideScalar(dist).dot(camDir), 0.9, 0.995) * (1 - dist / 22))
    }
    return best
  }
  const exitRel = (px, pz) => ({ rel: (px - ex.x) * ex.dirX + (pz - ex.z) * ex.dirZ, lat: Math.abs((px - ex.x) * ex.dirZ - (pz - ex.z) * ex.dirX) })
  const crossedExit = (px, pz) => { const r = exitRel(px, pz); return exitState.open > 0.8 && r.rel > ex.crossAt && r.rel < ex.depth + 1 && r.lat < ex.w }
  function exitProximity(px, pz) {
    if (!exitState.opening) return 0
    const r = exitRel(px, pz)
    return r.lat < 1.6 && r.rel < ex.depth + 1 ? THREE.MathUtils.clamp(1 + r.rel / 3.5, 0, 1) * 0.6 : 0
  }

  // ============================ interactions ============================
  function removeCollider(c) { const i = colliders.indexOf(c); if (i >= 0) colliders.splice(i, 1) }
  function openDoor(rec) {
    if (rec.opened) return
    rec.opened = rec.disabled = true
    removeCollider(rec.door.collider)
    slowT = 0 // whatever was behind it shows up now (see cull)
  }
  function interact(rec) {
    if (rec.kind === 'locked') events.push({ type: 'locked', text: STRANGE_LINES[rec.style] || LOCKED_LINES[(Math.random() * LOCKED_LINES.length) | 0], strange: rec.style !== 'locked' })
    else if (rec.kind === 'closet' || rec.kind === 'void') { openDoor(rec); events.push({ type: 'doorOpen', void: rec.kind === 'void' }) }
    else if (rec.kind === 'back') events.push({ type: 'back' })
    else if (rec.kind === 'exit') events.push({ type: 'exitDead', missing: circuits.filter((c) => !c.powered).map((c) => c.tag) })
    else if (rec.kind === 'breaker') {
      const c = circuits.find((q) => q.rec === rec)
      if (c.powered) return
      c.powered = rec.disabled = true
      c.lamp.color.copy(goodLamp)
      exitState.powered++
      exitLamps[CIRCUIT_TAGS.indexOf(c.tag)].color.copy(goodLamp)
      events.push({ type: 'breaker', tag: c.tag, left: 3 - exitState.powered })
      if (smiler.active) events.push({ type: 'smilerBurn' })
      clumps.alert(c.x, c.z, 34, events) // "the bang carries down the pipes"
      if (exitState.powered === 3) { exitState.opening = exitRec.disabled = true; sag.active = false }
    }
  }

  // ============================ per-frame ============================
  const playerEffect = { slow: 1, sanity: 0, heat: 0, steam: false, window: 0 }
  const boilers = level.rooms.filter((r) => r.type === 'boiler')
  const noisy = [...level.machines, ...level.rooms.filter((r) => r.type === 'breaker' || r.type === 'boiler')]
  const voids = doors.filter((d) => d.kind === 'void')
  let poolT = 0, colorT = 0, slowT = 0, voidCool = 0

  function updateSmiler(dt, t, px, pz, opts, here) {
    const s = smiler
    if (!s.active) {
      if (!here || here.powered || (s.wait -= dt) > 0) return
      // steps out of the dark a corner or two away, inside the dead block
      s.wait = 5
      const spots = level.nodes.filter((n) => { const d = Math.hypot(n.x - px, n.z - pz); return n.block === here.block && d > 8 && d < 24 })
      if (!spots.length) return
      const n = spots[(rng() * spots.length) | 0]
      Object.assign(s, { x: n.x, z: n.z, active: true, caught: false, life: 0, fade: 0, dist: 999, block: here })
    }
    s.life += dt
    const d = s.dist = Math.hypot(px - s.x, pz - s.z)
    if (s.block.powered || here !== s.block || s.caught) {
      s.fade += dt
      s.mat.opacity = Math.max(0, 0.9 - s.fade * 1.6)
      if (s.fade > 0.7) { s.active = false; s.dist = 999; s.wait = 16 + rng() * 14 }
    } else {
      // it won't cross the light under a violet lamp, and won't fetch you from there
      let sp = opts.flashlightOn ? 1.75 : opts.sprinting ? 1.25 : 0.8
      if (lamps.some((f) => alive(f) && Math.hypot(f.x - px, f.z - pz) < 2.4)) sp = d < 5 ? -0.7 : 0
      const w = level.steer(s, px, pz), gx = w.x - s.x, gz = w.z - s.z, gl = Math.hypot(gx, gz) || 1
      if (sp && d > 0.9) { s.x += gx / gl * sp * dt; s.z += gz / gl * sp * dt }
      s.mat.opacity = Math.min(1, s.life * 0.8) * (0.75 + 0.25 * Math.sin(t * 13))
      if (d < 1.2 && !blocked(s.x, s.z, px, pz)) { s.caught = true; events.push({ type: 'smilerCaught' }) }
    }
    s.mesh.position.set(s.x, 1.6 + Math.sin(t * 2.2) * 0.06, s.z)
    s.mesh.rotation.y = Math.atan2(px - s.x, pz - s.z)
    s.mesh.visible = s.active && s.mat.opacity > 0.02
  }

  function updateMains(dt, t, px, pz, live) {
    if (live && exitState.powered < 3) {
      sag.timer -= dt
      if (sag.timer <= 0) {
        sag.active = !sag.active
        sag.timer = sag.active ? 2.6 + rng() * 2.4 : 34 + rng() * 34
        events.push({ type: sag.active ? 'sag' : 'sagEnd' })
      }
    }
    const wantK = sag.active ? 0.13 + 0.1 * Math.abs(Math.sin(t * 17)) : 1
    sag.k += (wantK - sag.k) * Math.min(1, dt * 7)
    for (const c of circuits) if (c.powered) { c.strike += dt; c.lever.rotation.x += (-0.95 - c.lever.rotation.x) * Math.min(1, dt * 16) }
    for (const f of tubes) f.value = lightValue(f, t)
    colorT -= dt
    if (colorT <= 0) {
      colorT = 1 / 30
      for (const f of tubes) paintFixture(f, px, pz)
      for (const m of [tubeInst, lampInst, glowInst]) if (m.instanceColor) m.instanceColor.needsUpdate = true
    }
    poolT -= dt
    if (poolT <= 0) { poolT = 0.15; updatePool(px, pz) }
    for (const { light, f } of pool) if (f) light.intensity = (alive(f) ? f.value : 0) * (f.lamp ? 5.5 : f.kind === 'glow' ? 7 : f.room ? 12 : 6.2)
    for (const c of cones) {
      const want = c.circuit && !(c.circuit.powered && c.circuit.strike > 1.4) ? 0 : 1
      c.level += (want - c.level) * Math.min(1, dt * 2)
      c.mat.uniforms.uTime.value = t
      c.mat.uniforms.uIntensity.value = 0.045 * c.level * sag.k
    }
    // the Level 3 door: waits for the last block to strike, then lifts
    if (exitState.opening && exitState.open < 1 && circuits.every((c) => c.strike > 1.6)) {
      if (exitState.open === 0) { events.push({ type: 'exitOpen', dist: Math.hypot(px - ex.x, pz - ex.z) }); exitFix.state = 'steady'; removeCollider(ex.collider) }
      exitState.open = Math.min(1, exitState.open + dt / 2.6)
      shutter.position.y = exitState.open * (ex.h - 0.12)
    }
    if (exitState.open > 0) {
      const arc = Math.sin(t * 71) * Math.sin(t * 13) > 0.86 ? 1.7 : 1
      exitFix.value = exitState.open * arc
      exitGlowMat.color.setRGB(0.75, 0.95, 1.35).multiplyScalar(exitState.open * arc)
    }
  }

  function updateHazards(dt, t, px, pz, opts, live) {
    Object.assign(playerEffect, { steam: false, sanity: 0, slow: 1, window: 0, heat: 0 })
    vents.forEach((v, i) => {
      v.clock += dt
      const was = v.live, dx = px - v.x, dz = pz - v.z, d = Math.hypot(dx, dz)
      v.live = v.clock % (v.dur + v.gap) < v.dur
      v.on = Math.max(0, Math.min(1, v.on + (v.live ? dt * 6 : -dt * 3)))
      steamU.uOn.value[i] = v.on
      if (v.live && !was && d < 16 && live) events.push({ type: 'steam', dist: d, x: v.x, z: v.z, dur: v.dur })
      if (v.on > 0.55 && d < 3) {
        const f = dx * v.dirX + dz * v.dirZ, l = Math.abs(dx * v.dirZ - dz * v.dirX)
        if (f > -0.2 && f < 2.2 && l < 0.34 + Math.max(0, f) * 0.12) playerEffect.steam = true
      }
    })
    if (steamU) { steamU.uTime.value = t; steamU.uScale.value = (opts.viewH || 720) * 0.72 }
    for (const b of boilers) playerEffect.heat = Math.max(playerEffect.heat, 1 - Math.max(0, Math.hypot(b.x - px, b.z - pz) - 3) / 6)
    if (playerEffect.steam) { playerEffect.sanity += 15; playerEffect.slow = 0.62 }

    for (const w of windows) { // they only wave, until you're close enough
      const d = Math.hypot(px - w.x, pz - w.z)
      if (w.gone) { w.fade = Math.max(0, w.fade - dt * 1.4); if (w.fade <= 0) w.fx.state = 'dead' }
      w.fx.value = w.fade * (0.9 + 0.1 * Math.sin(t * 2 + w.fx.phase))
      if (d < 30) {
        w.arm.rotation.z = -0.35 + Math.sin(t * (d < 5 ? 1.2 : 3.4)) * 0.55
        w.figure.position.x = Math.sin(t * 0.5) * 0.03
        w.figure.scale.setScalar(1 + Math.max(0, 1 - d / 5) * 0.28) // it leans in
        w.pane.material.color.setRGB(1.5, 1.35, 1.2).multiplyScalar(w.fade)
        w.figure.material.opacity = w.arm.material.opacity = w.fade
      }
      if (!w.gone && live && d < 7 && !blocked(px, pz, w.x + w.nx * 0.3, w.z + w.nz * 0.3)) {
        playerEffect.window = 1 - d / 7
        playerEffect.sanity += (1 - d / 7) * 4
        if (d < 1.55) { w.gone = true; events.push({ type: 'windowGrab' }) }
      }
    }

    voidCool -= dt // void rooms: walk in here, walk out there
    if (live && voidCool <= 0) for (const v of voids) {
      if (!v.opened) continue
      const d = v.door, depth = -((px - d.x) * d.nx + (pz - d.z) * d.nz), lat = Math.abs((px - d.x) * d.nz - (pz - d.z) * d.nx)
      if (depth < 0.75 || depth > 1.8 || lat > 1) continue
      voidCool = 4
      const others = voids.filter((o) => o !== v)
      const o = others.length ? others[(rng() * others.length) | 0] : v
      openDoor(o)
      events.push({ type: 'void', to: { x: o.door.x + o.door.nx * 0.75, z: o.door.z + o.door.nz * 0.75, yaw: Math.atan2(-o.door.nx, -o.door.nz) } })
      break
    }
  }

  function update(dt, t, px, pz, camPos, opts = {}) {
    const live = !!opts.playing
    eye.x = px; eye.z = pz
    const here = world.here = circuitOf.get(level.blockAt(px, pz)) || null
    updateMains(dt, t, px, pz, live)
    updateHazards(dt, t, px, pz, opts, live)
    dustMat.uniforms.uTime.value = t
    if (camPos) dustMat.uniforms.uCamPos.value.copy(camPos)
    tex.ripple.offset.set((t * 0.006) % 1, (t * 0.004) % 1)

    for (const d of doors) if (d.opened && d.open < 1) {
      d.open = Math.min(1, d.open + dt * 1.5)
      d.pivot.rotation.y = d.base + (1 - (1 - d.open) ** 3) * 1.72
    }
    let turned = false
    wheels.forEach((w, i) => {
      if (!w.spin) return
      w.a += dt * w.spin
      if (Math.abs(w.x - px) < 22 && Math.abs(w.z - pz) < 22) { setWheel(i); turned = true }
    })
    if (turned) wheelInst.instanceMatrix.needsUpdate = true

    slowT -= dt
    if (slowT <= 0) {
      slowT = 0.3
      cull(px, pz)
      let best = 1e9
      for (const m of noisy) best = Math.min(best, (m.x - px) ** 2 + (m.z - pz) ** 2)
      world.machinery = Math.max(0, 1 - Math.sqrt(best) / 9)
      vents.forEach((v, i) => { const n = nearestOnFixture(v.x, v.z); steamU.uLit.value[i] = n ? Math.max(0.12, Math.min(1, 1.25 - n.dist / 7)) : 0.12 })
    }

    for (let i = 0; i < MOTHS; i++) {
      const f = pool[i % 4].f
      if (!f || f.kind === 'glow') dummy.scale.setScalar(0)
      else {
        const a = t * (1.3 + (i % 5) * 0.35) * (i % 2 ? 1 : -1) + i * 2.1, r = 0.28 + 0.16 * Math.sin(t * 2.1 + i * 1.7)
        dummy.position.set(f.x + Math.cos(a) * r, f.y - 0.05 + Math.sin(t * 3.3 + i) * 0.14, f.z + Math.sin(a) * r)
        dummy.rotation.set(0.3, -a, Math.sin(t * 5 + i) * 0.4, 'YXZ')
        dummy.scale.set(0.55 + 0.45 * Math.abs(Math.sin(t * 34 + i * 3)), 1, 1)
      }
      dummy.updateMatrix(); mothInst.setMatrixAt(i, dummy.matrix)
    }
    mothInst.instanceMatrix.needsUpdate = true

    world.silenced = false
    if (hush.t > 0) {
      hush.t -= dt
      world.silenced = Math.hypot(px - hush.x, pz - hush.z) < 14
      hushMesh.scale.setScalar(Math.min(1.5, hushMesh.scale.x + dt * 1.4))
      hushMesh.material.opacity = Math.max(0, Math.min(1, hush.t / 2))
      if (hush.t <= 0) hushMesh.visible = false
    }

    ringMat.opacity = 0.26 + 0.12 * Math.sin(t * 2.6)
    for (const pk of pickups) {
      if (pk.taken) continue
      if (pk.spin) { pk.mesh.rotation.y += dt * 0.9; pk.mesh.position.y = pk.baseY + 0.02 + Math.sin(t * 2 + pk.phase) * 0.02 }
      if (pk.opened) { const lp = pk.mesh.userData.lidPivot; lp.rotation.x = Math.max(-1.9, lp.rotation.x - dt * 4.5); pk.ring.visible = false }
    }

    if (live) {
      const gait = !opts.moving ? 'still' : opts.crouching ? 'crouch' : opts.sprinting ? 'sprint' : 'walk'
      clumps.update(dt, t, px, pz, { gait, silenced: world.silenced, safe: inSafe(px, pz) }, events)
      updateSmiler(dt, t, px, pz, opts, here)
    }
  }

  function dispose() {
    for (const g of disposables.geo) g.dispose()
    for (const m of disposables.mat) m.dispose()
    for (const t of disposables.tex) t.dispose()
    group.traverse((o) => { if (o.isInstancedMesh) o.dispose() })
  }

  const world = {
    group, colliders, fixtures, pickups, crates, figure: null, smiler, clumps,
    flicker: sag, events, playerEffect, circuits, uses, windows, vents,
    exit: ex, exitPlane: null, exitPush: { x: ex.dirX, z: ex.dirZ }, exitState,
    update, interact, canReach, pourSilence, nearestOnFixture, gazeIntensity, litNear,
    inSafe, crossedExit, exitProximity, machinery: 0, silenced: false, here: null,
    dispose, tex
  }
  return world
}

export { buildLevel2 as buildWorld }
