import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CELL, WALL_H } from './level154.js'
import { symbolTexture } from '../props/symbolTex.js'

// Builds Level 154 "The Laser Game": a black-stone corridor maze lit by dim
// colored bulbs, opening onto five symbol-doored laser rooms. Each room is a
// self-contained game — weave the lasers to the pedestal and take the pendant
// (E) to win, which returns the wanderer to Level 1. Touching a laser burns
// (sanity damage + glitch). Rooms: line (static + timer), circle (rotating),
// triangle (activate 7 prisms), square (moving gap), pentagon (chasing wall).

const V3 = (x, y, z) => new THREE.Vector3(x, y, z)
const segDist = (px, pz, ax, az, bx, bz) => {
  const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez
  let t = l2 ? ((px - ax) * ex + (pz - az) * ez) / l2 : 0
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(ax + ex * t - px, az + ez * t - pz)
}

export function buildLevel154(level, tex) {
  const { W, H, rng, rooms, bulbs, cellCenter } = level
  const worldX = W * CELL, worldZ = H * CELL
  const group = new THREE.Group()
  const colliders = []
  const events = []
  const playerEffect = { slow: 1, sanity: 0 }
  const disposables = { geo: [], mat: [], tex: [] }
  const track = (o, k) => { disposables[k].push(o); return o }

  // ---------- materials ----------
  const stoneMat = track(new THREE.MeshStandardMaterial({ color: 0x14140f, roughness: 0.96, metalness: 0.02 }), 'mat')
  const roomMat = track(new THREE.MeshStandardMaterial({ color: 0x0e0e0b, roughness: 0.98, metalness: 0.0 }), 'mat')
  const laserMat = track(new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff1111, emissiveIntensity: 3.2, roughness: 0.4 }), 'mat')
  const pedMat = track(new THREE.MeshStandardMaterial({ color: 0x2a2a24, roughness: 0.7, metalness: 0.4 }), 'mat')

  // ---------- corridor walls (merged) ----------
  const wallGeos = []
  const addWallBox = (cx, cz, sx, sz) => {
    const g = new THREE.BoxGeometry(sx, WALL_H, sz)
    g.translate(cx, WALL_H / 2, cz)
    wallGeos.push(g)
    colliders.push({ minX: cx - sx / 2, maxX: cx + sx / 2, minZ: cz - sz / 2, maxZ: cz + sz / 2 })
  }
  for (let z = 0; z < H; z++) for (let x = 0; x <= W; x++) {
    if (x < W + 1 && level.vWall[x] && level.vWall[x][z]) addWallBox(x * CELL, (z + 0.5) * CELL, 0.26, CELL)
  }
  for (let x = 0; x < W; x++) for (let z = 0; z <= H; z++) {
    if (level.hWall[x] && level.hWall[x][z]) addWallBox((x + 0.5) * CELL, z * CELL, CELL, 0.26)
  }
  if (wallGeos.length) {
    const merged = mergeGeometries(wallGeos, false)
    wallGeos.forEach((g) => g.dispose())
    const walls = new THREE.Mesh(track(merged, 'geo'), stoneMat)
    walls.receiveShadow = true; walls.castShadow = true
    group.add(walls)
  }
  // floor + ceiling of the maze
  const floor = new THREE.Mesh(track(new THREE.PlaneGeometry(worldX, worldZ), 'geo'), stoneMat)
  floor.rotation.x = -Math.PI / 2; floor.position.set(worldX / 2, 0, worldZ / 2)
  floor.receiveShadow = true; group.add(floor)
  const ceil = new THREE.Mesh(track(new THREE.PlaneGeometry(worldX, worldZ), 'geo'), stoneMat)
  ceil.rotation.x = Math.PI / 2; ceil.position.set(worldX / 2, WALL_H, worldZ / 2)
  group.add(ceil)

  // ---------- corridor bulbs (instanced, colored) ----------
  const bulbGeo = track(new THREE.SphereGeometry(0.07, 8, 6), 'geo')
  const bulbMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.4, roughness: 0.5 }), 'mat')
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbs.length)
  const tmpC = new THREE.Color(), m4 = new THREE.Matrix4()
  bulbs.forEach((b, i) => {
    m4.makeTranslation(b.x, WALL_H - 0.12, b.z)
    bulbInst.setMatrixAt(i, m4)
    tmpC.setHex(b.color); bulbInst.setColorAt(i, tmpC)
  })
  if (bulbInst.instanceColor) bulbInst.instanceColor.needsUpdate = true
  group.add(bulbInst)

  // ---------- rooms ----------
  const uses = []
  const runtimes = rooms.map((r) => buildRoom(r))
  function buildRoom(r) {
    const { x0, z0, x1, z1, door, entry, pedestal, def } = r
    const w = x1 - x0, d = z1 - z0
    // along-axis: 0 at the doorway, depth at the pedestal
    const along = (x, z) => {
      if (r.side === 'N') return -z
      if (r.side === 'S') return z - worldZ
      if (r.side === 'W') return -x
      return x - worldX
    }
    const depth = Math.hypot(pedestal.x - door.x, pedestal.z - door.z)

    // room shell (floor/ceiling + 4 walls, with a doorway gap on the maze side)
    const rf = new THREE.Mesh(track(new THREE.PlaneGeometry(w, d), 'geo'), roomMat)
    rf.rotation.x = -Math.PI / 2; rf.position.set(r.cx, 0.001, r.cz); rf.receiveShadow = true; group.add(rf)
    const rc = new THREE.Mesh(track(new THREE.PlaneGeometry(w, d), 'geo'), roomMat)
    rc.rotation.x = Math.PI / 2; rc.position.set(r.cx, WALL_H, r.cz); group.add(rc)

    const wallBox = (cx, cz, sx, sz) => {
      const m = new THREE.Mesh(track(new THREE.BoxGeometry(sx, WALL_H, sz), 'geo'), roomMat)
      m.position.set(cx, WALL_H / 2, cz); m.receiveShadow = true; m.castShadow = true; group.add(m)
      colliders.push({ minX: cx - sx / 2, maxX: cx + sx / 2, minZ: cz - sz / 2, maxZ: cz + sz / 2 })
    }
    const T = 0.3, GAP = 2.2
    if (r.side === 'N' || r.side === 'S') {
      // maze-facing wall, nudged 0.06 into the room so it isn't coplanar with
      // the maze's own perimeter wall (avoids z-fighting)
      const mz = r.side === 'N' ? z1 - 0.06 : z0 + 0.06
      // maze-facing wall with a doorway gap
      const leftW = (door.x - GAP / 2) - x0, rightW = x1 - (door.x + GAP / 2)
      if (leftW > 0) wallBox(x0 + leftW / 2, mz, leftW, T)
      if (rightW > 0) wallBox(x1 - rightW / 2, mz, rightW, T)
      wallBox(r.cx, r.side === 'N' ? z0 : z1, w, T) // far wall
      wallBox(x0, r.cz, T, d); wallBox(x1, r.cz, T, d)
    } else {
      const mx = r.side === 'W' ? x1 - 0.06 : x0 + 0.06 // nudged into the room
      const topW = (door.z - GAP / 2) - z0, botW = z1 - (door.z + GAP / 2)
      if (topW > 0) wallBox(mx, z0 + topW / 2, T, topW)
      if (botW > 0) wallBox(mx, z1 - botW / 2, T, botW)
      wallBox(r.side === 'W' ? x0 : x1, r.cz, T, d)
      wallBox(r.cx, z0, w, T); wallBox(r.cx, z1, w, T)
    }
    // colored accent light inside the room
    const rl = new THREE.PointLight(def.color, 2.4, 12, 1.6)
    rl.position.set(r.cx, WALL_H - 0.5, r.cz); group.add(rl)

    // a colored door FRAME around the doorway + a painted symbol plate beside
    // it, so every door is instantly distinguishable (line/circle/triangle/
    // square/pentagon), facing the maze the wanderer arrives from.
    const frameMat = track(new THREE.MeshStandardMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 0.45, roughness: 0.5 }), 'mat')
    const horiz = (r.side === 'N' || r.side === 'S')
    const dw = GAP + 0.8
    const addBox = (cx, cy, cz, sx, sy, sz) => {
      const m = new THREE.Mesh(track(new THREE.BoxGeometry(sx, sy, sz), 'geo'), frameMat)
      m.position.set(cx, cy, cz); group.add(m)
    }
    if (horiz) {
      addBox(door.x, WALL_H - 0.18, door.z, dw, 0.36, 0.55)
      addBox(door.x - (GAP / 2 + 0.2), WALL_H / 2, door.z, 0.36, WALL_H, 0.55)
      addBox(door.x + (GAP / 2 + 0.2), WALL_H / 2, door.z, 0.36, WALL_H, 0.55)
    } else {
      addBox(door.x, WALL_H - 0.18, door.z, 0.55, 0.36, dw)
      addBox(door.x, WALL_H / 2, door.z - (GAP / 2 + 0.2), 0.55, WALL_H, 0.36)
      addBox(door.x, WALL_H / 2, door.z + (GAP / 2 + 0.2), 0.55, WALL_H, 0.36)
    }
    const fdx = -door.nx, fdz = -door.nz            // toward the maze
    const ltx = fdz, ltz = -fdx                     // lateral, along the wall
    const symTex = track(symbolTexture(def.type, def.color), 'tex')
    const sym = new THREE.Mesh(track(new THREE.PlaneGeometry(0.95, 0.95), 'geo'),
      track(new THREE.MeshBasicMaterial({ map: symTex }), 'mat'))
    sym.position.set(door.x + fdx * 0.14 + ltx * (GAP / 2 + 1.15), 1.62, door.z + fdz * 0.14 + ltz * (GAP / 2 + 1.15))
    sym.rotation.y = Math.atan2(fdx, fdz)
    group.add(sym)

    // pedestal + pendant
    const ped = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.42, 0.9, 12), 'geo'), pedMat)
    ped.position.set(pedestal.x, 0.45, pedestal.z); group.add(ped)
    const pendant = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.16), 'geo'),
      track(new THREE.MeshStandardMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 2.6, roughness: 0.3 }), 'mat'))
    pendant.position.set(pedestal.x, 1.15, pedestal.z); group.add(pendant)
    const rt = { r, def, along, depth, lasers: [], prisms: [], mirrors: [], active: false, won: false, lost: false,
      timer: 60, casingOpen: false, hitCd: 0, pendant, casing: null, wall: null, doorCollider: null, timerMesh: null, timerCtx: null, timerTex: null }
    pendant.userData.use = { kind: 'pendant', room: rt, prompt: 'Take the pendant', range: 2.3 }
    uses.push(pendant)

    makeLasers(rt)
    if (def.type === 'line') makeTimer(rt)
    if (def.type === 'triangle') makeTriangle(rt)
    if (def.type === 'square') makeSquare(rt)
    if (def.type === 'pentagon') makePentagon(rt)
    return rt
  }

  // a vertical laser sheet between two world points (full room height)
  // a vertical laser sheet between two world points. y0..y1 sets its height:
  // full-height beams must be walked around; LOW beams (y1 ~0.5) are jumped
  // over; HIGH beams (y0 ~1.2) are crouched under.
  function addLaser(rt, ax, az, bx, bz, opts = {}) {
    const len = Math.hypot(bx - ax, bz - az)
    if (len < 0.4) return null
    const y0 = opts.y0 !== undefined ? opts.y0 : 0.1
    const y1 = opts.y1 !== undefined ? opts.y1 : WALL_H - 0.1
    const h = Math.max(0.05, y1 - y0)
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(len, h, 0.045), 'geo'), laserMat)
    mesh.position.set((ax + bx) / 2, (y0 + y1) / 2, (az + bz) / 2)
    mesh.rotation.y = Math.atan2(-(bz - az), bx - ax)
    group.add(mesh)
    const L = { ax, az, bx, bz, y0, y1, mesh, spin: opts.spin || 0, cx: (ax + bx) / 2, cz: (az + bz) / 2, half: len / 2, base: { ax, az, bx, bz } }
    rt.lasers.push(L)
    return L
  }

  // place a unit-length box mesh along a world segment (for dynamic walls)
  const placeBeam = (mesh, ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az)
    mesh.position.set((ax + bx) / 2, (WALL_H - 0.2) / 2 + 0.1, (az + bz) / 2)
    mesh.rotation.y = Math.atan2(-(bz - az), bx - ax)
    mesh.scale.x = len
  }

  function makeLasers(rt) {
    const { r, def } = rt
    const { x0, z0, x1, z1 } = r
    const inA = (f) => r.door.x + (r.pedestal.x - r.door.x) * f
    const inZ = (f) => r.door.z + (r.pedestal.z - r.door.z) * f
    if (def.type === 'line') {
      // alternating obstacles perpendicular to the entry axis: even = a
      // full-height fence with a gap (weave through), odd = a LOW beam across
      // the whole width (you must JUMP it).
      const N = 5
      for (let i = 0; i < N; i++) {
        const f = 0.2 + (i / N) * 0.62
        const fx = inA(f), fz = inZ(f)
        const perpX = (r.side === 'N' || r.side === 'S') ? 1 : 0
        const perpZ = (r.side === 'N' || r.side === 'S') ? 0 : 1
        const halfW = (r.side === 'N' || r.side === 'S') ? (x1 - x0) / 2 - 0.4 : (z1 - z0) / 2 - 0.4
        if (i % 2 === 1) {
          addLaser(rt, fx - perpX * halfW, fz - perpZ * halfW, fx + perpX * halfW, fz + perpZ * halfW, { y0: 0.05, y1: 0.5 })
        } else {
          const gap = (halfW * 0.45)
          const gx = fx + perpX * gap, gz = fz + perpZ * gap
          addLaser(rt, fx - perpX * halfW, fz - perpZ * halfW, gx - perpX * 1.3, gz - perpZ * 1.3)
          addLaser(rt, gx + perpX * 1.3, gz + perpZ * 1.3, fx + perpX * halfW, fz + perpZ * halfW)
        }
      }
    } else if (def.type === 'circle') {
      // LOW beams radiating through the room centre, slowly rotating — jump
      // over them as they sweep past.
      const cx = r.cx, cz = r.cz, R = Math.min(x1 - x0, z1 - z0) / 2 - 0.5
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2
        const L = addLaser(rt, cx - Math.cos(a) * R, cz - Math.sin(a) * R, cx + Math.cos(a) * R, cz + Math.sin(a) * R, { y0: 0.05, y1: 0.55, spin: (rng() < 0.5 ? 1 : -1) * 0.25 })
        if (L) L.spinAxis = { cx, cz }
      }
    } else if (def.type === 'square') {
      // wall + moving gap are built in makeSquare()
    } else if (def.type === 'pentagon') {
      rt.pent = { s: 0.05 }
    } else if (def.type === 'triangle') {
      // one sweeping beam from the wall left of the entrance
      const sx = r.side === 'W' || r.side === 'E' ? r.door.x : x0 + 0.3
      const sz = r.side === 'W' || r.side === 'E' ? z0 + 0.3 : r.door.z
      const L = addLaser(rt, sx, sz, sx + (r.cx - sx) * 1.4, sz + (r.cz - sz) * 1.4, { spin: 0.35 })
      if (L) L.spinAxis = { cx: sx, cz: sz }
    }
  }

  function makeTimer(rt) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128
    const ctx = c.getContext('2d')
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
    rt.timerCtx = ctx; rt.timerTex = track(t, 'tex')
    const mesh = new THREE.Mesh(track(new THREE.PlaneGeometry(1.6, 0.8), 'geo'),
      track(new THREE.MeshBasicMaterial({ map: t }), 'mat'))
    mesh.position.set(rt.r.pedestal.x, 2.2, rt.r.pedestal.z - 0.2)
    mesh.rotation.y = Math.atan2(rt.r.door.x - rt.r.pedestal.x, rt.r.door.z - rt.r.pedestal.z)
    group.add(mesh); rt.timerMesh = mesh
    drawTimer(rt)
  }
  function drawTimer(rt) {
    const ctx = rt.timerCtx; if (!ctx) return
    ctx.fillStyle = '#0a0a06'; ctx.fillRect(0, 0, 256, 128)
    ctx.strokeStyle = '#6fb7ff'; ctx.lineWidth = 6; ctx.strokeRect(4, 4, 248, 120)
    ctx.fillStyle = '#cfe6ff'; ctx.font = 'bold 74px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText(String(Math.max(0, Math.ceil(rt.timer))), 128, 68)
    rt.timerTex.needsUpdate = true
  }

  function makeTriangle(rt) {
    const { x0, z0, x1, z1 } = rt.r
    // 7 triangular prisms scattered in the room, each an interactable "use"
    for (let i = 0; i < 7; i++) {
      const px = x0 + 1.2 + rng() * (x1 - x0 - 2.4)
      const pz = z0 + 1.2 + rng() * (z1 - z0 - 2.4)
      const prism = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.22, 1.2, 3), 'geo'),
        track(new THREE.MeshStandardMaterial({ color: 0x332211, emissive: 0x000000, emissiveIntensity: 0, roughness: 0.5 }), 'mat'))
      prism.position.set(px, 0.6, pz); group.add(prism)
      const P = { x: px, z: pz, mesh: prism, lit: false, mat: prism.material }
      prism.userData.use = { kind: 'prism', room: rt, prism: P, prompt: 'Activate the prism', range: 2.0 }
      uses.push(prism); rt.prisms.push(P)
    }
    // transparent casing over the pendant, lifted when all prisms are lit
    const casing = new THREE.Mesh(track(new THREE.CylinderGeometry(0.4, 0.4, 1.1, 12), 'geo'),
      track(new THREE.MeshStandardMaterial({ color: 0x88bbff, transparent: true, opacity: 0.22, roughness: 0.1, metalness: 0.6 }), 'mat'))
    casing.position.set(rt.r.pedestal.x, 1.15, rt.r.pedestal.z); group.add(casing)
    rt.casing = casing
  }

  function makeSquare(rt) {
    // a solid wall across the entry axis with a moving gap; two beams rebuilt
    // each frame so the gap slides side to side
    rt.square = { f: 0.5, gap: 0, dir: 1, segs: [], off: false }
    const geo = track(new THREE.BoxGeometry(1, WALL_H - 0.2, 0.06), 'geo')
    rt.square.left = new THREE.Mesh(geo, laserMat)
    rt.square.right = new THREE.Mesh(geo, laserMat)
    group.add(rt.square.left); group.add(rt.square.right)
  }
  function makePentagon(rt) { /* chasing wall built per-frame from rt.pent */ }

  // ---------- room state ----------
  function lockDoor(rt) {
    if (rt.doorCollider) return
    const d = rt.r.door, T = 0.3, GAP = 2.2
    let c
    if (rt.r.side === 'N' || rt.r.side === 'S') c = { minX: d.x - GAP / 2, maxX: d.x + GAP / 2, minZ: d.z - T / 2, maxZ: d.z + T / 2 }
    else c = { minX: d.x - T / 2, maxX: d.x + T / 2, minZ: d.z - GAP / 2, maxZ: d.z + GAP / 2 }
    colliders.push(c); rt.doorCollider = c
  }
  function unlockDoor(rt) {
    if (!rt.doorCollider) return
    const i = colliders.indexOf(rt.doorCollider)
    if (i >= 0) colliders.splice(i, 1)
    rt.doorCollider = null
  }
  function activateRoom(rt) {
    rt.active = true; rt.won = false; rt.lost = false; rt.timer = 60; rt.hitCd = 0
    lockDoor(rt)
    events.push({ type: 'enterRoom', name: rt.def.name, color: rt.def.color })
  }
  function winRoom(rt) {
    if (rt.won) return
    rt.won = true; rt.active = false
    rt.pendant.visible = false
    events.push({ type: 'win', name: rt.def.name })
  }
  function loseRoom(rt) {
    rt.lost = true; rt.active = false
    for (const L of rt.lasers) L.mesh.visible = false
    if (rt.wall) rt.wall.visible = false
    if (rt.square) { rt.square.off = true; rt.square.left.visible = false; rt.square.right.visible = false }
    if (rt.casing) { rt.casing.visible = true; rt.casing.position.y = 1.15 }
    rt.pendant.visible = true; rt.pendant.position.y = 1.15
    unlockDoor(rt)
    events.push({ type: 'lose', name: rt.def.name })
  }

  // ---------- per-frame room logic ----------
  function updateRoom(rt, dt, t, px, pz, opts = {}) {
    const r = rt.r
    // animate lasers
    for (const L of rt.lasers) {
      if (L.spin && L.spinAxis) {
        const { cx, cz } = L.spinAxis
        const ang = t * L.spin
        const ca = Math.cos(ang), sa = Math.sin(ang)
        const rot = (x, z) => ({ x: cx + (x - cx) * ca - (z - cz) * sa, z: cz + (x - cx) * sa + (z - cz) * ca })
        const a = rot(L.base.ax, L.base.az), b = rot(L.base.bx, L.base.bz)
        L.ax = a.x; L.az = a.z; L.bx = b.x; L.bz = b.z
        const len = Math.hypot(L.bx - L.ax, L.bz - L.az)
        L.mesh.position.set((L.ax + L.bx) / 2, L.mesh.position.y, (L.az + L.bz) / 2)
        L.mesh.rotation.y = Math.atan2(-(L.bz - L.az), L.bx - L.ax)
        L.mesh.scale.x = len / (L.half * 2)
      }
    }
    // square: rebuild the wall with a moving gap
    if (rt.square && !rt.square.off) {
      rt.square.gap += rt.square.dir * dt * 2.2
      const hw = ((r.side === 'N' || r.side === 'S') ? (r.x1 - r.x0) : (r.z1 - r.z0)) / 2 - 0.5
      if (Math.abs(rt.square.gap) > hw - 1.4) rt.square.dir *= -1
      const fx = r.door.x + (r.pedestal.x - r.door.x) * rt.square.f
      const fz = r.door.z + (r.pedestal.z - r.door.z) * rt.square.f
      const perpX = (r.side === 'N' || r.side === 'S') ? 1 : 0
      const perpZ = (r.side === 'N' || r.side === 'S') ? 0 : 1
      const s0 = { ax: fx - perpX * hw, az: fz - perpZ * hw, bx: fx + perpX * (rt.square.gap - 1.3), bz: fz + perpZ * (rt.square.gap - 1.3) }
      const s1 = { ax: fx + perpX * (rt.square.gap + 1.3), az: fz + perpZ * (rt.square.gap + 1.3), bx: fx + perpX * hw, bz: fz + perpZ * hw }
      rt.square.segs = [s0, s1]
      placeBeam(rt.square.left, s0.ax, s0.az, s0.bx, s0.bz)
      placeBeam(rt.square.right, s1.ax, s1.az, s1.bx, s1.bz)
    }
    // pentagon: chasing wall advances from the entrance toward the pedestal
    if (rt.pent) {
      rt.pent.s += dt * (0.16 + 0.02 * Math.sin(t * 2))
      const s = Math.min(1, rt.pent.s)
      const fx = r.door.x + (r.pedestal.x - r.door.x) * s
      const fz = r.door.z + (r.pedestal.z - r.door.z) * s
      const perpX = (r.side === 'N' || r.side === 'S') ? 1 : 0
      const perpZ = (r.side === 'N' || r.side === 'S') ? 0 : 1
      const hw = ((r.side === 'N' || r.side === 'S') ? (r.x1 - r.x0) : (r.z1 - r.z0)) / 2 - 0.5
      if (!rt.wall) {
        rt.wall = new THREE.Mesh(track(new THREE.BoxGeometry(hw * 2, WALL_H - 0.2, 0.06), 'geo'), laserMat)
        group.add(rt.wall)
      }
      rt.wall.position.set(fx, (WALL_H - 0.2) / 2 + 0.1, fz)
      rt.wall.rotation.y = Math.atan2(-perpZ, perpX)
      rt.wall.visible = true
      rt.wallSeg = { ax: fx - perpX * hw, az: fz - perpZ * hw, bx: fx + perpX * hw, bz: fz + perpZ * hw }
    }
    // line: countdown
    if (rt.def.type === 'line') {
      rt.timer -= dt
      if (Math.floor(rt.timer) !== Math.floor(rt.timer + dt)) drawTimer(rt)
      if (rt.timer <= 0) { loseRoom(rt); return }
    }
    // triangle: lift the casing once every prism is lit
    if (rt.prisms.length) {
      const all = rt.prisms.every((p) => p.lit)
      if (all && !rt.casingOpen) { rt.casingOpen = true; events.push({ type: 'casing', name: rt.def.name }) }
      if (rt.casing) rt.casing.position.y = rt.casingOpen ? 2.6 : 1.15
      rt.pendant.userData.use.disabled = !rt.casingOpen
    }
    // laser collision -> burn (only beams that overlap the body's height band)
    rt.hitCd -= dt
    let hit = false
    const segs = rt.lasers.filter((L) => L.mesh.visible).map((L) => ({ ax: L.ax, az: L.az, bx: L.bx, bz: L.bz, y0: L.y0, y1: L.y1 }))
    if (rt.square && !rt.square.off && rt.square.segs) segs.push(...rt.square.segs.map((s) => ({ ...s, y0: 0.1, y1: WALL_H - 0.1 })))
    if (rt.wallSeg && rt.wall && rt.wall.visible) segs.push({ ...rt.wallSeg, y0: 0.1, y1: WALL_H - 0.1 })
    const bodyLo = opts.playerY !== undefined ? opts.playerY : 0
    const bodyHi = opts.playerTop !== undefined ? opts.playerTop : 1.62
    for (const s of segs) {
      if (s.y1 <= bodyLo + 0.03 || s.y0 >= bodyHi - 0.03) continue // above/below the body
      if (segDist(px, pz, s.ax, s.az, s.bx, s.bz) < 0.42) { hit = true; break }
    }
    if (hit) {
      playerEffect.sanity = Math.max(playerEffect.sanity, rt.def.type === 'circle' ? 14 : 26)
      if (rt.hitCd <= 0) { rt.hitCd = 0.6; events.push({ type: 'burn', name: rt.def.name }) }
    }
  }

  // ---------- interaction ----------
  function interact(rec) {
    if (rec.kind === 'pendant') {
      const rt = rec.room
      if (rt.active && !rt.won && !rt.lost) winRoom(rt)
    } else if (rec.kind === 'prism') {
      const P = rec.prism
      if (!P.lit) { P.lit = true; P.mat.emissive.setHex(0xffaa33); P.mat.emissiveIntensity = 2.2; events.push({ type: 'prism' }) }
    }
  }

  // ---------- world interface ----------
  const fixtures = [] // bulbs are decorative; the periodic fixture loop skips
  function nearestOnFixture(px, pz) {
    let best = null, bd = Infinity
    for (const b of bulbs) { const d = Math.hypot(b.x - px, b.z - pz); if (d < bd) { bd = d; best = b } }
    return best ? { fixture: { value: 0.8 }, dist: bd } : null
  }
  function litNear(px, pz) {
    // baseline keeps a dim pool following the player so the black corridors
    // stay navigable even without a flashlight; bulbs brighten it locally
    let v = 0.5
    for (const b of bulbs) { if (Math.hypot(b.x - px, b.z - pz) < 6) v = Math.max(v, 0.9) }
    return v
  }

  function update(dt, t, px, pz, camPos, opts = {}) {
    playerEffect.sanity = 0
    const inRoom = level.roomAt(px, pz)
    for (const rt of runtimes) {
      const inside = inRoom === rt.r
      if (inside && !rt.active && !rt.won && !rt.lost) activateRoom(rt)
      if (!inside && rt.active && rt.doorCollider === null) rt.active = false
      if (rt.active) updateRoom(rt, dt, t, px, pz, opts)
    }
    // bulb shimmer
    bulbs.forEach((b, i) => { tmpC.setHex(b.color).multiplyScalar(0.7 + 0.3 * Math.sin(t * 2 + i)); bulbInst.setColorAt(i, tmpC) })
    if (bulbInst.instanceColor) bulbInst.instanceColor.needsUpdate = true
  }

  function dispose() {
    for (const g of disposables.geo) g.dispose()
    for (const m of disposables.mat) m.dispose()
    for (const tx of disposables.tex) tx.dispose()
    if (bulbInst.dispose) bulbInst.dispose()
  }

  return {
    group, colliders, fixtures, pickups: [], uses, interact,
    figure: null,
    smiler: { active: false, dist: 999 },
    flicker: { active: false },
    events, playerEffect, machinery: 0,
    update, nearestOnFixture, gazeIntensity: () => 0, litNear,
    inSafe: () => false,
    crossedExit: () => false,
    exitProximity: () => 0,
    exitPush: null, exitPlane: null,
    dispose
  }
}

export { buildLevel154 as buildWorld }
