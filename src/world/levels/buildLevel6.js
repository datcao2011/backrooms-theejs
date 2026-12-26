// Builds Level 6 "Lights Out": tight, cold, smooth-concrete corridors in
// total darkness. Nothing lights this level in play — no hemi, no fixtures,
// no flashlight — the only illumination is the title-screen preview lamp
// (menuLight, a single shadow-casting cold SpotLight at the arrival that
// flickers, dies over ~1 s when ENTER is pressed, and is disposed; see
// AGENTS.md / README "Level 6").
//
// Everything static is merged per material through BinBuilder bins (walls,
// floor slabs, board-formed ceiling, trim, cold painted steel, dark dead
// fixtures) — a handful of draw calls. The playable information layer is
// SoundWaves (pale-blue double ring = exit water, dark-red serrated ring =
// whisper dead-ends, faint white ring = footsteps).

import * as THREE from 'three'
import { COLS, ROWS, CELL, WALL_H, HALF_T } from './level6.js'
import { BinBuilder, setTransform, box, plane, slab, cylinder } from '../geom/BinBuilder.js'
import { SoundWaves } from '../SoundWaves.js'
import { thermosMesh } from '../props/propBuilders.js'

// ---------- deterministic noise for seed-driven dressing ----------
function hash3(a, b, c) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function makeCanvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  return c
}

export function buildLevel6(level, tex) {
  const group = new THREE.Group()
  group.name = 'level6'
  const colliders = [], events = [], uses = [], pickups = [], fixtures = []
  const playerEffect = { sanity: 0, slow: 1, whisper: false }
  const disposables = { geo: [], mat: [], tex: [] }
  const track = (o) => {
    if (!o) return o
    if (o.isBufferGeometry) disposables.geo.push(o)
    else if (o.isMaterial) disposables.mat.push(o)
    else disposables.tex.push(o)
    return o
  }
  const std = (o) => track(new THREE.MeshStandardMaterial(o))
  const basic = (o) => track(new THREE.MeshBasicMaterial(o))
  const seed = (level.seed | 0) || 1

  // ---------- shared materials ----------
  const wallMat = std({ map: tex.l6Wall.map, bumpMap: tex.l6Wall.bump, bumpScale: 0.035, roughness: 0.74, metalness: 0.04, color: 0xcfd8df })
  const floorMat = std({ map: tex.l6Floor.map, bumpMap: tex.l6Floor.bump, bumpScale: 0.03, roughness: 0.46, metalness: 0.08, color: 0xbfc9d1 })
  const ceilMat = std({ map: tex.l6Ceil.map, bumpMap: tex.l6Ceil.bump, bumpScale: 0.04, roughness: 0.86, metalness: 0.02, color: 0xb9c4cc })
  const steelMat = std({ map: tex.l6Steel.map, bumpMap: tex.l6Steel.bump, bumpScale: 0.018, roughness: 0.4, metalness: 0.55, color: 0xc2ccd4 })
  const darkMat = std({ color: 0x20272d, roughness: 0.62, metalness: 0.32 })
  const trimMat = std({ color: 0x161c21, roughness: 0.5, metalness: 0.12 })
  const lensMat = std({ color: 0x37424a, roughness: 0.24, metalness: 0.1 })
  const blackMat = basic({ color: 0x000000, fog: false })
  const puddleMat = track(new THREE.MeshPhysicalMaterial({
    color: 0x0c1218, roughness: 0.05, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04,
    transparent: true, opacity: 0.84, envMapIntensity: 0.8
  }))

  // ---------- merged bins (one geometry + one draw call per material) ----------
  const binDefs = {
    wall: { mat: wallMat, cast: true, receive: true },
    floor: { mat: floorMat, cast: false, receive: true },
    ceil: { mat: ceilMat, cast: false, receive: true },
    trim: { mat: trimMat, cast: false, receive: true },
    steel: { mat: steelMat, cast: true, receive: true },
    dark: { mat: darkMat, cast: true, receive: true },
    lens: { mat: lensMat, cast: false, receive: true }
  }
  const bins = {}
  for (const k of Object.keys(binDefs)) bins[k] = new BinBuilder('l6:' + k)

  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler()
  const _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1)
  function xf(bin, x, y, z, ry, rx, rz, fn, sx = 1, sy = 1, sz = 1) {
    _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz)
    _m.compose(_p, _q, _s); setTransform(bin, _m)
    fn(); setTransform(bin, null)
  }
  const boxT = (bin, w, h, d, x, y, z, ry = 0, rx = 0, rz = 0, uvPer = 2.4) =>
    xf(bin, x, y, z, ry, rx, rz, () => box(bin, w, h, d, 1, 1, 1, uvPer))
  // vertical cylinder, base at y
  const cylY = (bin, r0, r1, len, x, y, z, seg = 10) =>
    xf(bin, x, y, z, 0, 0, 0, () => cylinder(bin, r0, r1, len, seg, 1, 1, 1, true))
  // horizontal cylinder along +x ('x') or -x ('xn') from base point
  const cylX = (bin, r0, r1, len, x, y, z, seg = 8, neg = false) =>
    xf(bin, x, y, z, 0, 0, neg ? Math.PI / 2 : -Math.PI / 2, () => cylinder(bin, r0, r1, len, seg, 1, 1, 1, true))
  const cylZ = (bin, r0, r1, len, x, y, z, seg = 8) =>
    xf(bin, x, y, z, 0, Math.PI / 2, 0, () => cylinder(bin, r0, r1, len, seg, 1, 1, 1, true))

  function addMesh(geo, mat, x = 0, y = 0, z = 0, ry = 0, cast = false, receive = true) {
    const m = new THREE.Mesh(track(geo), mat)
    m.position.set(x, y, z); m.rotation.y = ry
    m.castShadow = cast; m.receiveShadow = receive
    group.add(m)
    return m
  }

  // ---------- 1. maze shell: walls + colliders + wall faces ----------
  const faces = []
  const facesByCell = new Map()
  const addFace = (cx, cz, face) => {
    if (cx < 0 || cz < 0 || cx >= COLS || cz >= ROWS) return
    const k = `${cx},${cz}`
    if (!facesByCell.has(k)) facesByCell.set(k, [])
    facesByCell.get(k).push(face)
    faces.push({ ...face, cx, cz })
  }
  for (let x = 0; x <= COLS; x++) for (let z = 0; z < ROWS; z++) {
    if (!level.vWall[x][z]) continue
    const cx = x * CELL, cz = (z + 0.5) * CELL
    boxT(bins.wall, 2 * HALF_T, WALL_H, CELL, cx, WALL_H / 2, cz, 0, 0, 0, 2.6)
    colliders.push({ minX: cx - HALF_T, maxX: cx + HALF_T, minZ: z * CELL, maxZ: (z + 1) * CELL })
    if (x > 0) {
      const f = { x: cx - HALF_T, z: cz, nx: 1, nz: 0, axis: 'z' }
      addFace(x - 1, z, f)
      boxT(bins.trim, 0.022, 0.16, CELL - 0.02, cx - HALF_T - 0.011, 0.08, cz, 0, 0, 0, 1)
    }
    if (x < COLS) {
      const f = { x: cx + HALF_T, z: cz, nx: -1, nz: 0, axis: 'z' }
      addFace(x, z, f)
      boxT(bins.trim, 0.022, 0.16, CELL - 0.02, cx + HALF_T + 0.011, 0.08, cz, 0, 0, 0, 1)
    }
  }
  for (let z = 0; z <= ROWS; z++) for (let x = 0; x < COLS; x++) {
    if (!level.hWall[x][z]) continue
    const cx = (x + 0.5) * CELL, cz = z * CELL
    boxT(bins.wall, CELL, WALL_H, 2 * HALF_T, cx, WALL_H / 2, cz, 0, 0, 0, 2.6)
    colliders.push({ minX: x * CELL, maxX: (x + 1) * CELL, minZ: cz - HALF_T, maxZ: cz + HALF_T })
    if (z > 0) {
      const f = { x: cx, z: cz - HALF_T, nx: 0, nz: 1, axis: 'x' }
      addFace(x, z - 1, f)
      boxT(bins.trim, CELL - 0.02, 0.16, 0.022, cx, 0.08, cz - HALF_T - 0.011, 0, 0, 0, 1)
    }
    if (z < ROWS) {
      const f = { x: cx, z: cz + HALF_T, nx: 0, nz: -1, axis: 'x' }
      addFace(x, z, f)
      boxT(bins.trim, CELL - 0.02, 0.16, 0.022, cx, 0.08, cz + HALF_T + 0.011, 0, 0, 0, 1)
    }
  }

  // floors + board-formed ceilings (per cell, world-scaled UVs)
  for (let cz = 0; cz < ROWS; cz++) for (let cx = 0; cx < COLS; cx++) {
    const px = (cx + 0.5) * CELL, pz = (cz + 0.5) * CELL
    boxT(bins.floor, CELL, 0.12, CELL, px, -0.06, pz, 0, 0, 0, 2.6)
    boxT(bins.ceil, CELL, 0.08, CELL, px, WALL_H + 0.04, pz, 0, 0, 0, 2.4)
  }

  // ---------- 2. ceiling services + dead fixtures (per cell, seed hashed) ----------
  for (let cz = 0; cz < ROWS; cz++) for (let cx = 0; cx < COLS; cx++) {
    const px = (cx + 0.5) * CELL, pz = (cz + 0.5) * CELL
    const dirs = level.openDirs(cx, cz)
    const openX = dirs.some((d) => d.dx !== 0)
    const openZ = dirs.some((d) => d.dz !== 0)
    const alongX = openX && !openZ
    // dead recessed troffers — a run of them, none of them alive
    if (hash3(seed + 11, cx, cz) > 0.28) {
      const w = alongX ? 0.96 : 0.28, d = alongX ? 0.28 : 0.96
      boxT(bins.dark, w, 0.06, d, px, WALL_H - 0.035, pz, 0, 0, 0, 1.2)
      boxT(bins.lens, alongX ? 0.84 : 0.2, 0.016, alongX ? 0.2 : 0.84, px, WALL_H - 0.072, pz, 0, 0, 0, 1.2)
    }
    // steel conduit run near the ceiling on one side of the corridor
    if (hash3(seed + 29, cx, cz) > 0.5) {
      if (alongX || !openZ) cylX(bins.steel, 0.03, 0.03, CELL, (cx) * CELL, WALL_H - 0.13, pz + 1.18, 8)
      else cylZ(bins.steel, 0.03, 0.03, CELL, px + 1.18, WALL_H - 0.13, cz * CELL, 8)
    }
    // floor drain grate
    if (hash3(seed + 47, cx, cz) > 0.84) {
      boxT(bins.dark, 0.36, 0.014, 0.36, px + 0.55, 0.007, pz - 0.5, 0, 0, 0, 1)
      for (let s = -1; s <= 1; s++) boxT(bins.steel, 0.3, 0.012, 0.03, px + 0.55, 0.017, pz - 0.5 + s * 0.1, 0, 0, 0, 1)
    }
    // vertical corner conduit with a junction box
    if (hash3(seed + 63, cx, cz) > 0.66) {
      const cxw = cx * CELL + 0.2, czw = cz * CELL + 0.2
      cylY(bins.steel, 0.022, 0.022, WALL_H, cxw, 0, czw, 8)
      boxT(bins.dark, 0.11, 0.15, 0.07, cxw + 0.02, 1.35, czw + 0.02, 0, 0, 0, 1)
    }
  }

  // ---------- 3. wall dressing: sealed service doors, vents, conduits ----------
  const spawnCell = level.spawnCell
  const quietCell = level.quietCell
  const exitCell = level.exitCell
  const quietOpen = level.openDirs(quietCell.x, quietCell.z)[0] || { dx: 1, dz: 0 }
  const serviceDoorFace = (f) => {
    const ox = f.x + f.nx * 0.022, oz = f.z + f.nz * 0.022
    const alongZ = f.axis === 'z'
    if (alongZ) boxT(bins.steel, 0.036, 2.02, 0.92, ox, 1.01, oz, 0, 0, 0, 1.4)
    else boxT(bins.steel, 0.92, 2.02, 0.036, ox, 1.01, oz, 0, 0, 0, 1.4)
    // frame: jambs + lintel proud of the wall
    for (const s of [-0.5, 0.5]) {
      if (alongZ) boxT(bins.dark, 0.075, 2.14, 0.085, f.x + f.nx * 0.04, 1.07, f.z + s, 0, 0, 0, 1)
      else boxT(bins.dark, 0.085, 2.14, 0.075, f.x + s, 1.07, f.z + f.nz * 0.04, 0, 0, 0, 1)
    }
    if (alongZ) boxT(bins.dark, 0.075, 0.09, 1.1, f.x + f.nx * 0.04, 2.1, f.z, 0, 0, 0, 1)
    else boxT(bins.dark, 1.1, 0.09, 0.075, f.x, 2.1, f.z + f.nz * 0.04, 0, 0, 0, 1)
    // lever handle
    if (alongZ) boxT(bins.dark, 0.06, 0.045, 0.14, f.x + f.nx * 0.06, 1.02, f.z + 0.31, 0, 0, 0, 1)
    else boxT(bins.dark, 0.14, 0.045, 0.06, f.x + 0.31, 1.02, f.z + f.nz * 0.06, 0, 0, 0, 1)
  }
  const ventFace = (f, y = 2.2) => {
    const ox = f.x + f.nx * 0.012, oz = f.z + f.nz * 0.012
    const alongZ = f.axis === 'z'
    if (alongZ) {
      boxT(bins.dark, 0.02, 0.34, 0.6, ox, y, oz, 0, 0, 0, 1)
      for (let s = -3; s <= 3; s++) boxT(bins.steel, 0.03, 0.025, 0.56, f.x + f.nx * 0.03, y + s * 0.042, oz, 0, 0, 0, 1)
      boxT(bins.steel, 0.035, 0.42, 0.03, f.x + f.nx * 0.02, y, f.z - 0.32, 0, 0, 0, 1)
      boxT(bins.steel, 0.035, 0.42, 0.03, f.x + f.nx * 0.02, y, f.z + 0.32, 0, 0, 0, 1)
    } else {
      boxT(bins.dark, 0.6, 0.34, 0.02, ox, y, oz, 0, 0, 0, 1)
      for (let s = -3; s <= 3; s++) boxT(bins.steel, 0.56, 0.025, 0.03, ox, y + s * 0.042, f.z + f.nz * 0.03, 0, 0, 0, 1)
      boxT(bins.steel, 0.03, 0.42, 0.035, f.x - 0.32, y, f.z + f.nz * 0.02, 0, 0, 0, 1)
      boxT(bins.steel, 0.03, 0.42, 0.035, f.x + 0.32, y, f.z + f.nz * 0.02, 0, 0, 0, 1)
    }
  }
  const wallConduit = (f) => {
    const alongZ = f.axis === 'z'
    const t = (hash3(seed + 901, f.cx, f.cz) > 0.5 ? 1 : -1) * 1.05
    const ox = f.x + f.nx * 0.028 + (alongZ ? 0 : t)
    const oz = f.z + f.nz * 0.028 + (alongZ ? t : 0)
    cylY(bins.steel, 0.018, 0.018, WALL_H, ox, 0, oz, 8)
    if (alongZ) boxT(bins.dark, 0.07, 0.16, 0.11, f.x + f.nx * 0.04, 1.42, oz, 0, 0, 0, 1)
    else boxT(bins.dark, 0.11, 0.16, 0.07, ox, 1.42, f.z + f.nz * 0.04, 0, 0, 0, 1)
  }
  const tableInCell = new Set([
    `${spawnCell.x},${spawnCell.z}`, `${quietCell.x},${quietCell.z}`,
    `${exitCell.x},${exitCell.z}`, ...level.whisperCells.map((c) => `${c.x},${c.z}`)
  ])
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i]
    const k = `${f.cx},${f.cz}`
    // keep the quiet room's switch wall, the stairwell wall and the spawn
    // sign wall clean
    if (tableInCell.has(k)) continue
    const r = hash3(seed + 131, f.cx * 13 + i, f.cz * 7 - i)
    if (r < 0.055) serviceDoorFace(f)
    else if (r < 0.125) ventFace(f)
    else if (r < 0.21) wallConduit(f)
  }

  // ---------- 4. signs (painted steel plates; readable under any real light) ----------
  const makeSign = (w, h, draw) => {
    const c = makeCanvas(w, h, draw)
    const t = track(new THREE.CanvasTexture(c))
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
    return std({ map: t, roughness: 0.72, metalness: 0.12 })
  }
  const worn = (g, w, h) => {
    g.strokeStyle = 'rgba(180,196,208,0.35)'; g.lineWidth = 2; g.strokeRect(5, 5, w - 10, h - 10)
    for (let i = 0; i < 24; i++) {
      g.strokeStyle = `rgba(10,14,18,${0.25 + Math.random() * 0.35})`; g.lineWidth = 1 + Math.random() * 2
      const x = Math.random() * w, y = Math.random() * h
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.random() * 40 - 20, y + Math.random() * 14 - 7); g.stroke()
    }
  }
  const spawnSignMat = makeSign(512, 192, (g, w, h) => {
    g.fillStyle = '#161d22'; g.fillRect(0, 0, w, h)
    g.fillStyle = '#c4d1db'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.font = '900 66px "Courier New", monospace'
    g.fillText('LEVEL 6', w / 2, 66)
    g.font = '700 27px "Courier New", monospace'; g.fillStyle = '#8fa6b6'
    g.fillText('LIGHTS  OUT', w / 2, 116)
    g.font = '600 18px "Courier New", monospace'; g.fillStyle = '#6f8494'
    g.fillText('FOLLOW THE WATER', w / 2, 152)
    worn(g, w, h)
  })
  const stairSignMat = makeSign(512, 112, (g, w, h) => {
    g.fillStyle = '#171e23'; g.fillRect(0, 0, w, h)
    g.fillStyle = '#bfd0dc'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.font = '800 40px "Courier New", monospace'
    g.fillText('STAIRWELL  ·  LEVEL 7', w / 2, h / 2 - 6)
    g.font = '600 16px "Courier New", monospace'; g.fillStyle = '#8198a8'
    g.fillText('WATER  BELOW', w / 2, h / 2 + 28)
    worn(g, w, h)
  })
  const quietSignMat = makeSign(512, 128, (g, w, h) => {
    g.fillStyle = '#1b2227'; g.fillRect(0, 0, w, h)
    g.fillStyle = '#c8d4dd'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.font = '800 30px Georgia, serif'
    g.fillText('THE WORLD’S QUIETEST ROOM', w / 2, 46)
    g.font = '700 21px "Courier New", monospace'; g.fillStyle = '#c9887a'
    g.fillText('DO NOT FLIP THE SWITCH', w / 2, 90)
    worn(g, w, h)
  })

  // spawn-cell stencil plate: on a closed wall the drifting title camera can see
  {
    const list = facesByCell.get(`${spawnCell.x},${spawnCell.z}`) || []
    const sd = level.openDirs(spawnCell.x, spawnCell.z)[0] || { dx: 1, dz: 0 }
    const lateral = (f) => (sd.dx !== 0 ? f.nx === 0 : f.nz === 0)
    const f = list.find((q) => lateral(q) && q.nz <= 0) || list.find(lateral) || list[0]
    if (f) {
      addMesh(new THREE.PlaneGeometry(1.46, 0.55), spawnSignMat, f.x + f.nx * 0.022, 1.86, f.z + f.nz * 0.022,
        Math.atan2(f.nx, f.nz), false, true)
    }
  }

  // ---------- 5. exit stairwell at the east wall of the bottom-right cell ----------
  const ex = level.exitFaceX, ez = level.exitZ
  // pitch-black opening (unlit basic, sunken a hair behind the frame)
  addMesh(new THREE.PlaneGeometry(1.52, 2.26), blackMat, ex - 0.006, 1.13, ez, -Math.PI / 2, false, false)
  // steel frame: jambs, lintel, threshold
  for (const s of [-0.83, 0.83]) boxT(bins.steel, 0.14, 2.44, 0.17, ex - 0.06, 1.22, ez + s, 0, 0, 0, 1)
  boxT(bins.steel, 0.16, 0.2, 1.84, ex - 0.065, 2.4, ez, 0, 0, 0, 1)
  boxT(bins.steel, 0.3, 0.055, 1.72, ex - 0.1, 0.0275, ez, 0, 0, 0, 1)
  // bolts down the jambs
  for (const s of [-0.83, 0.83]) for (const yy of [0.3, 0.85, 1.45, 2.0]) {
    boxT(bins.dark, 0.05, 0.05, 0.05, ex - 0.135, yy, ez + s, 0, 0, 0, 1)
  }
  // stairwell plate above the lintel
  addMesh(new THREE.PlaneGeometry(1.2, 0.27), stairSignMat, ex - 0.02, 2.74, ez, -Math.PI / 2, false, true)
  // standpipe + spout over the wet landing
  const pipeZ = ez + 0.78
  cylY(bins.steel, 0.038, 0.038, WALL_H, ex - 0.075, 0, pipeZ, 10)
  boxT(bins.steel, 0.1, 0.07, 0.14, ex - 0.085, 1.32, pipeZ, 0, 0, 0, 1)
  boxT(bins.steel, 0.1, 0.07, 0.14, ex - 0.085, 2.0, pipeZ, 0, 0, 0, 1)
  cylX(bins.steel, 0.03, 0.03, 0.62, ex - 0.075, 2.06, pipeZ, 8, true)
  cylY(bins.steel, 0.03, 0.026, 0.1, ex - 0.695, 1.96, pipeZ, 8)
  // valve wheel
  addMesh(new THREE.TorusGeometry(0.085, 0.016, 8, 18).rotateY(Math.PI / 2), steelMat, ex - 0.13, 1.52, pipeZ, 0, true, true)
  // wet landing: puddles (reflective physical material — only the title lamp finds them)
  const puddleGeos = []
  const addPuddle = (x, z, r, ph) => {
    const g = new THREE.CircleGeometry(r, 22)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i), py = p.getY(i)
      const a = Math.atan2(py, px), k = 0.8 + 0.16 * Math.sin(a * 3 + ph) + 0.08 * Math.sin(a * 5 - ph)
      p.setXY(i, px * k, py * k)
    }
    g.rotateX(-Math.PI / 2); g.translate(x, 0.014, z)
    const m = new THREE.Mesh(track(g), puddleMat)
    m.receiveShadow = true
    group.add(m); puddleGeos.push(g)
  }
  addPuddle(ex - 0.72, pipeZ + 0.02, 0.52, 0.4)
  addPuddle(ex - 0.95, ez - 0.18, 0.36, 2.1)
  // drain grate under the spout
  boxT(bins.dark, 0.46, 0.014, 0.46, ex - 0.68, 0.007, pipeZ + 0.02, 0, 0, 0, 1)
  for (let s = -2; s <= 2; s++) boxT(bins.steel, 0.4, 0.014, 0.035, ex - 0.68, 0.018, pipeZ + 0.02 + s * 0.08, 0, 0, 0, 1)

  // ---------- 6. The World's Quietest Room (quiet dead-end + light switch) ----------
  const qx = (quietCell.x + 0.5) * CELL, qz = (quietCell.z + 0.5) * CELL
  let qFaceX, qFaceZ, qnx, qnz
  if (quietOpen.dx === 1) { qnx = 1; qnz = 0; qFaceX = quietCell.x * CELL + HALF_T; qFaceZ = qz }
  else if (quietOpen.dx === -1) { qnx = -1; qnz = 0; qFaceX = (quietCell.x + 1) * CELL - HALF_T; qFaceZ = qz }
  else if (quietOpen.dz === 1) { qnx = 0; qnz = 1; qFaceX = qx; qFaceZ = quietCell.z * CELL + HALF_T }
  else { qnx = 0; qnz = -1; qFaceX = qx; qFaceZ = (quietCell.z + 1) * CELL - HALF_T }
  const alongZ = qnx !== 0
  // tangent (along wall) unit vector
  const tx = alongZ ? 0 : 1, tz = alongZ ? 1 : 0
  // switch plate + conduit
  {
    const sx = qFaceX + qnx * 0.014, sz = qFaceZ + qnz * 0.014
    if (alongZ) boxT(bins.steel, 0.026, 0.17, 0.12, sx, 1.22, sz, 0, 0, 0, 1)
    else boxT(bins.steel, 0.12, 0.17, 0.026, sx, 1.22, sz, 0, 0, 0, 1)
    // conduit up the wall into the ceiling
    cylY(bins.steel, 0.014, 0.014, WALL_H - 1.3, qFaceX + qnx * 0.026, 1.3, qFaceZ + qnz * 0.026, 8)
    // junction box near the ceiling
    if (alongZ) boxT(bins.dark, 0.055, 0.1, 0.13, qFaceX + qnx * 0.03, WALL_H - 0.35, qFaceZ + qnz * 0.03, 0, 0, 0, 1)
    else boxT(bins.dark, 0.13, 0.1, 0.055, qFaceX + qnx * 0.03, WALL_H - 0.35, qFaceZ + qnz * 0.03, 0, 0, 0, 1)
  }
  let switchOn = false
  const lever = new THREE.Mesh(track(new THREE.BoxGeometry(0.026, 0.062, 0.036)), darkMat)
  lever.position.set(qFaceX + qnx * 0.045, 1.225, qFaceZ + qnz * 0.045)
  lever.rotation.set(alongZ ? 0 : -0.5, 0, alongZ ? -0.5 : 0) // initial: down = off
  lever.castShadow = false; lever.receiveShadow = false
  group.add(lever)
  // plate label + room plate
  addMesh(new THREE.PlaneGeometry(1.16, 0.29), quietSignMat, qFaceX + qnx * 0.024, 1.93, qFaceZ + qnz * 0.024,
    Math.atan2(qnx, qnz), false, true)
  // small steel table off to the side, thermos of Almond Water on it
  const tabX = qFaceX + qnx * 0.34 + tx * 0.78, tabZ = qFaceZ + qnz * 0.34 + tz * 0.78
  boxT(bins.steel, alongZ ? 0.46 : 0.62, 0.045, alongZ ? 0.62 : 0.46, tabX, 0.74, tabZ, 0, 0, 0, 1)
  for (const ax of [-1, 1]) for (const az of [-1, 1]) {
    const lx = tabX + (alongZ ? ax * 0.17 : ax * 0.25), lz = tabZ + (alongZ ? az * 0.25 : az * 0.17)
    boxT(bins.steel, 0.04, 0.72, 0.04, lx, 0.36, lz, 0, 0, 0, 1)
  }
  boxT(bins.steel, alongZ ? 0.38 : 0.54, 0.025, alongZ ? 0.54 : 0.38, tabX, 0.2, tabZ, 0, 0, 0, 1)
  // wall-mounted shelf/rack beside the table
  boxT(bins.dark, alongZ ? 0.2 : 0.9, 0.035, alongZ ? 0.9 : 0.2,
    qFaceX + qnx * 0.14 - tx * 0.65, 1.42, qFaceZ + qnz * 0.14 - tz * 0.65, 0, 0, 0, 1)

  // invisible interaction volume for the switch
  {
    const ub = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 0.6, 0.5)), basic({}))
    ub.visible = false
    ub.position.set(qFaceX + qnx * 0.32, 1.22, qFaceZ + qnz * 0.32)
    ub.userData.use = { kind: 'switch', prompt: 'Flip the <b>light switch</b>', range: 2.4 }
    group.add(ub); uses.push(ub)
  }

  // ---------- 7. whisper dead ends: floor drain + wall grille each ----------
  for (const wc of level.whisperCells) {
    const wx = (wc.x + 0.5) * CELL, wz = (wc.z + 0.5) * CELL
    boxT(bins.dark, 0.52, 0.014, 0.4, wx, 0.007, wz, 0, 0, 0, 1)
    for (let s = -2; s <= 2; s++) boxT(bins.steel, 0.46, 0.014, 0.03, wx, 0.018, wz + s * 0.07, 0, 0, 0, 1)
    const list = facesByCell.get(`${wc.x},${wc.z}`) || []
    const f = list[0]
    if (f) ventFace(f, 1.58)
  }

  // ---------- 8. pickups (notes + the quiet-room Almond Water) ----------
  const noteGeo = track(new THREE.PlaneGeometry(0.24, 0.32))
  const noteMat = std({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide })
  const ringGeo = track(new THREE.RingGeometry(0.2, 0.28, 24).rotateX(-Math.PI / 2))
  const ringMat = basic({ color: 0xa9c9e2, transparent: true, opacity: 0.24, depthWrite: false })
  let pickupIdx = 0
  function addPickup(type, x, y, z, noteId = null) {
    let mesh
    if (type === 'note') {
      mesh = new THREE.Group()
      const p = new THREE.Mesh(noteGeo, noteMat)
      p.rotation.set(-Math.PI / 2, 0, hash3(seed + 733, pickupIdx, 3) * 6.28)
      p.position.y = 0.015
      mesh.add(p)
    } else {
      mesh = thermosMesh(() => hash3(seed + 751, pickupIdx, 9)); mesh.rotation.y = hash3(seed + 757, pickupIdx, 1) * 6.28
    }
    mesh.position.set(x, y, z)
    const rec = { type, mesh, x, z, baseY: y, phase: pickupIdx * 1.7, taken: false, spin: type !== 'note', noteId }
    const ring = rec.ring = new THREE.Mesh(ringGeo, ringMat)
    ring.position.set(x, y + 0.035, z); ring.renderOrder = 5
    mesh.userData.pickup = rec
    group.add(mesh, ring)
    pickups.push(rec)
    pickupIdx++
    return rec
  }
  {
    // arrival note, on the floor just off the spawn cell centre
    const sd = level.openDirs(spawnCell.x, spawnCell.z)[0] || { dx: 1, dz: 0 }
    const sx = (spawnCell.x + 0.5) * CELL, sz = (spawnCell.z + 0.5) * CELL
    addPickup('note', sx + (sd.dx !== 0 ? 0.55 : 0.75), 0, sz + (sd.dz !== 0 ? 0.55 : -0.7), 'l6-arrival')
  }
  {
    // Almond Water on the quiet-room table + the warning note on the floor
    addPickup('almond', tabX, 0.775, tabZ)
    addPickup('note', qFaceX + qnx * 0.78 + tx * 0.25, 0, qFaceZ + qnz * 0.78 + tz * 0.25, 'l6-switch')
  }
  {
    // stairwell note beside the wet landing
    addPickup('note', ex - 1.55, 0, ez - 0.35, 'l6-waves')
  }

  // ---------- 9. the title-screen preview lamp (menuLight) ----------
  // ONE cold shadow-casting SpotLight over the arrival cell, created only for
  // the title preview. Every frame: a weak, slightly unsteady cold pool with
  // soft dips and wall/floor cast shadows. On ENTER it flickers 5 times over
  // exactly 1 s and then disposes itself — the level stays fully dark.
  // enable()/disable() are idempotent; disable() removes the light and its
  // target from the group and frees the shadow map.
  const BULB_POS = { x: (spawnCell.x + 0.5) * CELL, y: WALL_H - 0.12, z: (spawnCell.z + 0.5) * CELL }
  const bulbGeo = track(new THREE.SphereGeometry(0.055, 12, 8))
  const bulbMat = basic({ color: 0x223442, toneMapped: false })
  const bulb = new THREE.Mesh(bulbGeo, bulbMat)
  bulb.position.set(BULB_POS.x, BULB_POS.y, BULB_POS.z)
  bulb.visible = false
  group.add(bulb)
  // caged bulkhead housing above the bulb (static, part of the steel bin)
  cylY(bins.steel, 0.105, 0.085, 0.07, BULB_POS.x, WALL_H - 0.075, BULB_POS.z, 12)
  for (const ang of [0, Math.PI / 2]) {
    boxT(bins.steel, 0.012, 0.13, 0.012, BULB_POS.x + Math.cos(ang) * 0.07, WALL_H - 0.17, BULB_POS.z + Math.sin(ang) * 0.07, 0, 0, 0, 1)
  }

  const menuLight = (() => {
    const sd = level.openDirs(spawnCell.x, spawnCell.z)[0] || { dx: 1, dz: 0 }
    const fx = sd.dx, fz = sd.dz
    const BASE = 34 // still a weak cold pool, but readable with no IBL behind it
    let light = null, target = null
    let enabled = false, dying = false, dieT = 0
    let bulbOn = 0

    // The preview lamp's death over exactly one second on ENTER: a handful of
    // dimming/brightening gulps fading in energy, each edge softly ramped
    // (no hard strobe), then nothing. The level is fully dark from here on.
    const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
    const DIE_SEGS = [
      [0.000, 0.080, 0.96], [0.080, 0.150, 0.00],
      [0.150, 0.240, 0.66], [0.240, 0.320, 0.00],
      [0.320, 0.405, 1.00], [0.405, 0.490, 0.00],
      [0.490, 0.580, 0.54], [0.580, 0.680, 0.00],
      [0.680, 0.790, 0.88], [0.790, 0.865, 0.00],
      [0.865, 0.935, 0.30], [0.935, 9.000, 0.00]
    ]
    function dieFactor(x) {
      for (const [a, b, v] of DIE_SEGS) {
        if (x >= a && x < b) {
          if (v <= 0) return 0
          return v * ss(a, a + 0.014, x) * (1 - ss(b - 0.02, b, x))
        }
      }
      return 0
    }
    function apply(intensity, colorK = 1) {
      if (!light) return
      light.intensity = intensity
      const k = Math.min(1.6, intensity / BASE)
      bulbMat.color.setRGB(0.38 * k, 0.52 * k, 0.66 * k)
      bulb.visible = intensity > 0.02
    }
    function enable() {
      if (enabled) return
      if (!light) {
        light = new THREE.SpotLight(0xcfe0ee, 0, 9.5, 0.98, 0.82, 1.5)
        light.position.set(BULB_POS.x, WALL_H - 0.2, BULB_POS.z)
        target = new THREE.Object3D()
        target.position.set(BULB_POS.x + fx * 2.3, 0.32, BULB_POS.z + fz * 2.3)
        light.target = target
        light.castShadow = true
        light.shadow.mapSize.set(1024, 1024)
        light.shadow.camera.near = 0.12
        light.shadow.camera.far = 9.5
        light.shadow.bias = -0.0008
        light.shadow.normalBias = 0.02
        group.add(light, target)
      }
      light.visible = true
      if (target) target.visible = true
      enabled = true; dying = false; dieT = 0; bulbOn = 1
      apply(BASE * 0.9)
    }
    function disable() {
      enabled = false; dying = false; dieT = 0; bulbOn = 0
      bulb.visible = false
      if (light) {
        group.remove(light)
        if (target) group.remove(target)
        light.dispose?.()
        if (light.shadow && light.shadow.map) { light.shadow.map.dispose(); light.shadow.map = null }
        light = null; target = null
      }
    }
    function enter() {
      if (!enabled || !light) return
      dying = true; dieT = 0
    }
    function update(dt, t) {
      if (!enabled) return
      if (dying) {
        dieT += dt
        if (dieT >= 1.0) { disable(); return }
        const f = dieFactor(dieT)
        const shimmer = f > 0 ? 1 + 0.055 * Math.sin(t * 81) : 0
        apply(BASE * f * shimmer)
        return
      }
      // title preview: weak, softly breathing, with occasional gentle dips —
      // never a hard strobe
      const breath = 0.86 + 0.09 * Math.sin(t * 7.1) + 0.045 * Math.sin(t * 17.3 + 1.1)
      const slot = t * 1.35
      const h = hash3(seed + 977, Math.floor(slot), 3)
      let dip = 0
      if (h > 0.86) dip = 0.30 * Math.pow(Math.sin((slot - Math.floor(slot)) * Math.PI), 2)
      apply(BASE * Math.max(0.42, breath - dip))
    }
    return {
      enable, disable, enter, update,
      dispose() { disable() },
      get enabled() { return enabled },
      get dying() { return dying },
      get light() { return light }
    }
  })()

  // ---------- 10. sound waves (shared material + path-distance field) ----------
  const waves = new SoundWaves({
    level,
    exitPos: { x: ex - 0.85, z: ez },
    whisperPos: level.whisperPos
  })
  group.add(waves.group)

  // ---------- 11. flush every merged bin into one mesh each ----------
  for (const k of Object.keys(bins)) {
    const geo = bins[k].toGeometry()
    if (!geo) continue
    track(geo)
    const def = binDefs[k]
    const mesh = new THREE.Mesh(geo, def.mat)
    mesh.name = 'l6-bin-' + k
    mesh.castShadow = def.cast
    mesh.receiveShadow = def.receive
    mesh.matrixAutoUpdate = false
    mesh.updateMatrix()
    group.add(mesh)
  }

  // ---------- 12. queries + interactions ----------
  const exitCross = {
    dirX: 1, dirZ: 0, perpX: 0, perpZ: 1,
    cx: level.exitCross.cx, cz: level.exitCross.cz,
    half: level.exitCross.half, depth: level.exitCross.depth, crossAt: level.exitCross.crossAt
  }
  const exitPush = { x: 1, z: 0 }

  function exitProximity(px, pz) {
    const rel = (px - exitCross.cx) * exitCross.dirX + (pz - exitCross.cz) * exitCross.dirZ
    const lat = (px - exitCross.cx) * exitCross.perpX + (pz - exitCross.cz) * exitCross.perpZ
    if (rel < -2 || rel > exitCross.depth + 1 || Math.abs(lat) > exitCross.half + 2.5) return 0
    return THREE.MathUtils.clamp(1 - Math.abs(rel - exitCross.depth * 0.5) / (exitCross.depth * 0.75), 0, 1)
  }
  function crossedExit(px, pz) {
    const rel = (px - exitCross.cx) * exitCross.dirX + (pz - exitCross.cz) * exitCross.dirZ
    const lat = (px - exitCross.cx) * exitCross.perpX + (pz - exitCross.cz) * exitCross.perpZ
    return rel > exitCross.crossAt && Math.abs(lat) < exitCross.half
  }
  function quietProx(px, pz) {
    const d = Math.hypot(px - qx, pz - qz)
    return THREE.MathUtils.clamp(1 - (d - 1.4) / 2.0, 0, 1)
  }

  // canReach: never offer a pickup through a wall (same guard as Level 5)
  function blockedTo(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az)
    const steps = Math.max(1, Math.ceil(d / 0.25))
    for (let i = 1; i < steps; i++) {
      const x = ax + (bx - ax) * i / steps, z = az + (bz - az) * i / steps
      for (const c of colliders) {
        if (ax > c.minX - 0.04 && ax < c.maxX + 0.04 && az > c.minZ - 0.04 && az < c.maxZ + 0.04) continue
        if (bx > c.minX - 0.04 && bx < c.maxX + 0.04 && bz > c.minZ - 0.04 && bz < c.maxZ + 0.04) continue
        if (x > c.minX - 0.04 && x < c.maxX + 0.04 && z > c.minZ - 0.04 && z < c.maxZ + 0.04) return true
      }
    }
    return false
  }
  function canReach(rec) {
    if (!rec || !rec.mesh) return true // wall-mounted use volumes are in reach by definition
    const m = rec.mesh
    return !blockedTo(controllerEye.x, controllerEye.z, m.position.x, m.position.z)
  }
  // main.js sets interaction.roots to pickups + uses; canReach is called with
  // the player at `controllerEye` (kept live from world.update's px/pz).
  const controllerEye = { x: level.spawnWorld.x, z: level.spawnWorld.z }

  function interact(rec) {
    if (!rec) return
    if (rec.kind === 'switch') {
      switchOn = !switchOn
      // lever throws up/down on the wall
      lever.position.y = 1.225 + (switchOn ? 0.018 : -0.018)
      lever.rotation.set(alongZ ? 0 : (switchOn ? 0.5 : -0.5), 0, alongZ ? (switchOn ? 0.5 : -0.5) : 0)
      events.push({ type: 'switch', on: switchOn })
    }
  }

  function update(dt, t, px, pz, camPos, optsIn) {
    const opts = optsIn || {}
    controllerEye.x = px; controllerEye.z = pz
    playerEffect.sanity = 0; playerEffect.slow = 1; playerEffect.whisper = false

    // title preview lamp: alive only in the title, flickers out in play
    menuLight.update(dt, t)

    // sound-wave visual layer (logic-timed; runs with audio muted)
    waves.update(dt, t, px, pz, opts)

    // whisper dead-ends: the source of the red serrated rings — close to one
    // the "breathing/whispering" is real, and it drains sanity fast
    let nearestW = -1, nearestD = Infinity
    for (let i = 0; i < level.whisperPos.length; i++) {
      const w = level.whisperPos[i]
      const d = Math.hypot(px - w.x, pz - w.z)
      if (d < nearestD) { nearestD = d; nearestW = i }
    }
    if (nearestD < 2.35) {
      playerEffect.whisper = true
      playerEffect.sanity = 0.9 + 1.9 * (1 - nearestD / 2.35)
      if (opts.playing) {
        whisperGap -= dt
        if (whisperGap <= 0) {
          whisperGap = 3.1
          const w = level.whisperPos[nearestW]
          events.push({ type: 'whisper', i: nearestW, x: w.x, z: w.z })
        }
      }
    } else {
      whisperGap = Math.min(whisperGap, 1.1)
      // the isolation itself is the only constant hazard
      playerEffect.sanity = 0.45
    }
    // labelling the quiet room on first entry
    if (opts.playing) {
      const qd = Math.hypot(px - qx, pz - qz)
      if (!quietSeen && qd < 2.0) { quietSeen = true; events.push({ type: 'quietRoom', x: qx, z: qz }) }
      // water drip / breath cues from the same logic clocks as the rings
      if (waves.justDripped || waves.dripMid) events.push({ type: 'drip', x: ex - 0.85, z: ez, mid: !waves.justDripped })
      if (waves.breathMid[0]) events.push({ type: 'breath', i: 0, x: level.whisperPos[0].x, z: level.whisperPos[0].z, mid: true })
      if (waves.justBreath[0]) events.push({ type: 'breath', i: 0, x: level.whisperPos[0].x, z: level.whisperPos[0].z })
      if (waves.breathMid[1]) events.push({ type: 'breath', i: 1, x: level.whisperPos[1].x, z: level.whisperPos[1].z, mid: true })
      if (waves.justBreath[1]) events.push({ type: 'breath', i: 1, x: level.whisperPos[1].x, z: level.whisperPos[1].z })
    }

    // pickups: a barely-there bob so the note glints under the title lamp
    for (const rec of pickups) {
      if (rec.taken) continue
      rec.mesh.position.y = rec.baseY + Math.sin(t * 1.7 + rec.phase) * 0.011
    }
  }
  let whisperGap = 0.6
  let quietSeen = false

  function dispose() {
    menuLight.dispose()
    waves.dispose()
    for (const g of disposables.geo) g.dispose?.()
    for (const m of disposables.mat) m.dispose?.()
    for (const t of disposables.tex) t.dispose?.()
  }

  const world = {
    group, colliders, fixtures, pickups, uses, interact, canReach,
    figure: null, smiler: { active: false, dist: 999 }, flicker: { active: false },
    events, playerEffect, machinery: 0,
    update, nearestOnFixture: () => null,
    gazeIntensity: () => 0, litNear: () => 0,
    inSafe: () => false, inManila: () => false,
    crossedExit, exitProximity, quietProx,
    exitPush, exitPlane: null,
    menuLight, soundWaves: waves,
    dispose
  }
  return world
}

export { buildLevel6 as buildWorld }
