import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CELL, WALL_H } from './level3.js'
import { DustShader } from '../../shaders/dustShader.js'
import { ConeShader } from '../../shaders/volumetricLight.js'
import { SteamShader, STEAM_VENTS } from '../../shaders/steam.js'
import { thermosMesh, energyBarMesh, batteryMesh, flashlightPropMesh, silenceMesh, firesaltMesh } from '../props/propBuilders.js'
import { createKit, machine, prop, roomItem } from '../props/utilityKit.js'
import { stripHousing, stripTubes, flywheel } from '../props/level2Decor.js'

// Builds Level 3 "Electrical Station": inconsistent brick halls (narrow
// crawls, dead dark hotspots), the four documented room types, indestructible
// barred vistas, black-sludge pools, boiler steam, Base Gamma checkpoint
// (the safe room), and the elevator that runs on main power. The power chain
// is Boiler valve -> pressure -> Generator Hall main breaker -> elevator.
// Hounds hunt the halls by BFS over the cell graph; consequences (sanity,
// toasts, sound) belong to main.js via `events` and `playerEffect`.

const V3 = (x, y, z) => new THREE.Vector3(x, y, z)
const ZONE_LIGHT = { // [tube emissive, point light tint] per fixture zone
  hall: [new THREE.Color(1.25, 1.35, 1.45), new THREE.Color(0xdfe8f2)],
  generator: [new THREE.Color(1.3, 1.42, 1.15), new THREE.Color(0xe2eed8)],
  boiler: [new THREE.Color(1.75, 1.0, 0.45), new THREE.Color(0xff9a4a)],
  assembly: [new THREE.Color(1.35, 1.5, 1.3), new THREE.Color(0xdcead2)],
  sanctum: [new THREE.Color(0.55, 0.48, 0.95), new THREE.Color(0x8f7dff)],
  basegamma: [new THREE.Color(1.65, 1.38, 0.88), new THREE.Color(0xffd9a0)],
  elevator: [new THREE.Color(1.2, 1.32, 1.5), new THREE.Color(0xbcd6ff)]
}
const HEAR = { still: 0, crouch: 1.5, walk: 5.6, sprint: 13 }

// ---------- local canvas art: signs, murals, statue paint ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}
function signTexture(lines, { bg = '#cfc9b4', ink = '#201d16', border = true, fs = 58 } = {}) {
  return canvasTex(512, 256, (g, W, H) => {
    g.fillStyle = bg; g.fillRect(0, 0, W, H)
    if (border) { g.strokeStyle = ink; g.lineWidth = 7; g.strokeRect(14, 14, W - 28, H - 28) }
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'
    const arr = [].concat(lines)
    arr.forEach((l, i) => {
      let f = fs
      g.font = `bold ${f}px Arial, sans-serif`
      while (f > 16 && g.measureText(l).width > W - 70) { f -= 3; g.font = `bold ${f}px Arial, sans-serif` }
      g.fillText(l, W / 2, H / 2 + (i - (arr.length - 1) / 2) * (f + 10))
    })
    for (const [x, y] of [[26, 26], [W - 26, 26], [26, H - 26], [W - 26, H - 26]]) {
      g.fillStyle = 'rgba(40,34,24,0.8)'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill()
    }
    for (let i = 0; i < 240; i++) {
      g.fillStyle = `rgba(60,48,30,${Math.random() * 0.16})`
      g.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 4, 1 + Math.random() * 3)
    }
  })
}
function scratchTexture(text) {
  return canvasTex(256, 256, (g, W, H) => {
    g.clearRect(0, 0, W, H)
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.font = 'bold 150px Arial, sans-serif'
    for (let p = 0; p < 3; p++) {
      g.strokeStyle = 'rgba(232,228,218,0.75)'; g.lineWidth = 6
      g.strokeText(text, W / 2 + (Math.random() - 0.5) * 5, H / 2 + (Math.random() - 0.5) * 5)
    }
  })
}
function angelMural() { // the face is always scribbled out
  return canvasTex(512, 640, (g, W, H) => {
    g.fillStyle = '#d8d0ba'; g.fillRect(0, 0, W, H)
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(120,100,70,${Math.random() * 0.12})`; g.fillRect(Math.random() * W, Math.random() * H, 2, 2) }
    g.strokeStyle = '#575046'; g.lineWidth = 6; g.lineCap = 'round'
    for (const s of [-1, 1]) { // wings
      for (let i = 0; i < 5; i++) {
        g.beginPath()
        g.moveTo(W / 2 + s * 30, 230)
        g.quadraticCurveTo(W / 2 + s * (130 + i * 26), 120 + i * 46, W / 2 + s * (190 - i * 8), 330 + i * 30)
        g.stroke()
      }
    }
    g.fillStyle = '#6d6455' // robe
    g.beginPath(); g.moveTo(W / 2 - 52, 210); g.lineTo(W / 2 + 52, 210); g.lineTo(W / 2 + 118, 560); g.lineTo(W / 2 - 118, 560); g.closePath(); g.fill()
    g.strokeStyle = 'rgba(30,26,20,0.5)'; g.lineWidth = 3
    for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(W / 2 + i * 26, 230); g.lineTo(W / 2 + i * 40, 545); g.stroke() }
    g.fillStyle = '#c9b295'; g.beginPath(); g.arc(W / 2, 168, 46, 0, 7); g.fill() // head
    g.strokeStyle = '#8a6f30'; g.lineWidth = 6 // broken halo
    g.beginPath(); g.arc(W / 2, 108, 42, 0.4, 4.6); g.stroke()
    g.strokeStyle = 'rgba(12,10,8,0.92)'; g.lineWidth = 3 // the face, ended
    for (let i = 0; i < 46; i++) {
      const x = W / 2 + (Math.random() - 0.5) * 62, y = 168 + (Math.random() - 0.5) * 62
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 44, y + (Math.random() - 0.5) * 44); g.stroke()
    }
    g.strokeStyle = 'rgba(80,66,44,0.55)'; g.lineWidth = 2 // cracks in the canvas
    for (let i = 0; i < 5; i++) { let x = Math.random() * W, y = 0; g.beginPath(); g.moveTo(x, y); while (y < H) { y += 30 + Math.random() * 40; x += (Math.random() - 0.5) * 40; g.lineTo(x, y) } g.stroke() }
  })
}
function skeletonMural() {
  return canvasTex(512, 640, (g, W, H) => {
    g.fillStyle = '#ddd4be'; g.fillRect(0, 0, W, H)
    for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(110,92,64,${Math.random() * 0.12})`; g.fillRect(Math.random() * W, Math.random() * H, 2, 2) }
    const bone = '#efe8d4', ink = '#3a352c'
    g.lineCap = 'round'
    for (const s of [-1, 1]) { // skeletal wings: bone spars with fingers of bone
      g.strokeStyle = bone; g.lineWidth = 9
      g.beginPath(); g.moveTo(W / 2 + s * 24, 220); g.quadraticCurveTo(W / 2 + s * 150, 110, W / 2 + s * 205, 250); g.stroke()
      g.lineWidth = 5
      for (let i = 1; i <= 4; i++) {
        g.beginPath(); g.moveTo(W / 2 + s * (40 + i * 34), 190 + i * 16)
        g.lineTo(W / 2 + s * (120 + i * 30), 300 + i * 34); g.stroke()
      }
    }
    g.fillStyle = bone; g.beginPath(); g.ellipse(W / 2, 152, 40, 48, 0, 0, 7); g.fill() // skull
    g.fillStyle = ink
    g.beginPath(); g.ellipse(W / 2 - 15, 150, 9, 12, 0, 0, 7); g.fill()
    g.beginPath(); g.ellipse(W / 2 + 15, 150, 9, 12, 0, 0, 7); g.fill()
    g.beginPath(); g.moveTo(W / 2, 162); g.lineTo(W / 2 - 5, 176); g.lineTo(W / 2 + 5, 176); g.closePath(); g.fill()
    g.strokeStyle = ink; g.lineWidth = 3
    for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(W / 2 - 16 + i * 8, 186); g.lineTo(W / 2 - 16 + i * 8, 196); g.stroke() }
    g.strokeStyle = bone; g.lineWidth = 10
    g.beginPath(); g.moveTo(W / 2, 200); g.lineTo(W / 2, 380); g.stroke() // spine
    g.lineWidth = 6
    for (let i = 0; i < 5; i++) { const y = 230 + i * 30; g.beginPath(); g.arc(W / 2, y, 44 - i * 3, 0.15, Math.PI - 0.15); g.stroke() } // ribs
    for (const s of [-1, 1]) { // arms; the right one holds a page
      g.beginPath(); g.moveTo(W / 2 + s * 40, 225); g.lineTo(W / 2 + s * 86, 300); g.lineTo(W / 2 + s * 70, 372); g.stroke()
    }
    g.fillStyle = '#f2ecd8'; g.fillRect(W / 2 + 40, 352, 62, 80) // the drawing it holds
    g.strokeStyle = 'rgba(60,52,40,0.7)'; g.lineWidth = 2
    for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(W / 2 + 50, 368 + i * 13); g.lineTo(W / 2 + 92 - Math.random() * 16, 368 + i * 13); g.stroke() }
    g.strokeStyle = bone; g.lineWidth = 9
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(W / 2 + s * 26, 382); g.lineTo(W / 2 + s * 52, 470); g.lineTo(W / 2 + s * 34, 552); g.stroke() }
    g.lineWidth = 4
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(W / 2 + s * 34, 552); g.lineTo(W / 2 + s * 62, 558); g.stroke() }
  })
}
function tvTexture() {
  return canvasTex(256, 192, (g, W, H) => {
    g.fillStyle = '#5a6058'; g.fillRect(0, 0, W, H)
    for (let i = 0; i < 2600; i++) {
      const v = 70 + Math.random() * 120 | 0
      g.fillStyle = `rgb(${v},${v + 6},${v})`
      g.fillRect(Math.random() * W, Math.random() * H, 3, 2)
    }
    g.fillStyle = 'rgba(20,22,20,0.35)'
    for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1)
  })
}

export function buildLevel3(level, tex) {
  const { rng, W, H } = level
  const spanX = W * CELL, spanZ = H * CELL
  const margin = CELL * 1.8
  const group = new THREE.Group()
  const colliders = []
  const disposables = { geo: [], mat: [], tex: [] }
  const track = (o, kind) => { disposables[kind].push(o); return o }
  const events = []
  const dummy = new THREE.Object3D()
  const roomOf = (t) => level.rooms.find((r) => r.type === t)
  const rectW = (r) => ({ x0: r.x0 * CELL, z0: r.z0 * CELL, x1: (r.x1 + 1) * CELL, z1: (r.z1 + 1) * CELL })
  const cellOf = (x, z) => ({
    x: Math.max(0, Math.min(W - 1, Math.floor(x / CELL))),
    z: Math.max(0, Math.min(H - 1, Math.floor(z / CELL)))
  })
  const doorPts = []
  const doorMap = new Map()
  for (const r of level.rooms) for (const d of r.doors) {
    doorPts.push(d)
    doorMap.set(`${d.axis}:${d.i},${d.j}`, d)
  }

  // ---------- wall materials: one brick, inconsistent colour per district ----------
  const brickMap = track(tex.stationBrick.map.clone(), 'tex'); brickMap.needsUpdate = true; brickMap.repeat.set(2, 1.35)
  const brickBump = track(tex.stationBrick.bump.clone(), 'tex'); brickBump.needsUpdate = true; brickBump.repeat.copy(brickMap.repeat)
  const wallMatFor = (tint) => track(new THREE.MeshStandardMaterial({ map: brickMap, bumpMap: brickBump, bumpScale: 1.1, roughness: 0.95, color: tint }), 'mat')
  const wallMats = {}
  for (const [k, tint] of Object.entries({
    hallNW: 0xffffff, hallNE: 0x8f8a96, hallSW: 0xc49a7a, hallSE: 0xa89074,
    generator: 0x9a8d80, boiler: 0x8a6a58, assembly: 0xd8cfc0, sanctum: 0x7d7488,
    basegamma: 0xece2cc, elevator: 0xcfc8b8
  })) wallMats[k] = wallMatFor(tint)

  // ---------- floor & ceiling ----------
  const spanFx = spanX + margin * 2, spanFz = spanZ + margin * 2
  {
    const fMap = track(tex.concreteFloorMap.clone(), 'tex'); fMap.needsUpdate = true; fMap.repeat.set(spanFx / 5, spanFz / 5)
    const fBump = track(tex.concreteFloorBump.clone(), 'tex'); fBump.needsUpdate = true; fBump.repeat.copy(fMap.repeat)
    const floor = new THREE.Mesh(track(new THREE.PlaneGeometry(spanFx, spanFz), 'geo'),
      track(new THREE.MeshStandardMaterial({ map: fMap, bumpMap: fBump, bumpScale: 0.6, roughness: 0.94, color: 0xcbbda6 }), 'mat'))
    floor.rotation.x = -Math.PI / 2
    floor.position.set(spanX / 2, 0, spanZ / 2)
    floor.receiveShadow = true
    group.add(floor)
    const cMap = track(tex.utilWall.map.clone(), 'tex'); cMap.needsUpdate = true; cMap.repeat.set(spanFx / 6, spanFz / 6)
    const ceil = new THREE.Mesh(track(new THREE.PlaneGeometry(spanFx, spanFz), 'geo'),
      track(new THREE.MeshStandardMaterial({ map: cMap, roughness: 0.97, color: 0x6f675c }), 'mat'))
    ceil.rotation.x = Math.PI / 2
    ceil.position.set(spanX / 2, WALL_H, spanZ / 2)
    group.add(ceil)
  }

  // ---------- walls (instanced per district) + face spots for dressing ----------
  const faceSpots = []
  const segXform = {}
  const segGeo = track(new THREE.BoxGeometry(CELL + 0.26, WALL_H, 0.24), 'geo')
  const pushSeg = (cls, x, z, rotY) => { (segXform[cls] = segXform[cls] || []).push({ x, z, rotY }) }
  for (let xi = 0; xi <= W; xi++) for (let z = 0; z < H; z++) {
    if (!level.vWall[xi][z]) continue
    const cx = xi * CELL, cz = (z + 0.5) * CELL
    pushSeg(level.classifyV(xi, z), cx, cz, Math.PI / 2)
    colliders.push({ minX: cx - 0.13, maxX: cx + 0.13, minZ: cz - CELL / 2 - 0.13, maxZ: cz + CELL / 2 + 0.13 })
    if (xi > 0 && level.dist[z * W + xi - 1] >= 0) faceSpots.push({ x: cx - 0.15, z: cz, nx: -1, nz: 0, room: level.roomTypeAtCell(xi - 1, z) })
    if (xi < W && level.dist[z * W + xi] >= 0) faceSpots.push({ x: cx + 0.15, z: cz, nx: 1, nz: 0, room: level.roomTypeAtCell(xi, z) })
  }
  for (let x = 0; x < W; x++) for (let zi = 0; zi <= H; zi++) {
    if (!level.hWall[x][zi]) continue
    const cx = (x + 0.5) * CELL, cz = zi * CELL
    pushSeg(level.classifyH(x, zi), cx, cz, 0)
    colliders.push({ minX: cx - CELL / 2 - 0.13, maxX: cx + CELL / 2 + 0.13, minZ: cz - 0.13, maxZ: cz + 0.13 })
    if (zi > 0 && level.dist[(zi - 1) * W + x] >= 0) faceSpots.push({ x: cx, z: cz - 0.15, nx: 0, nz: -1, room: level.roomTypeAtCell(x, zi - 1) })
    if (zi < H && level.dist[zi * W + x] >= 0) faceSpots.push({ x: cx, z: cz + 0.15, nx: 0, nz: 1, room: level.roomTypeAtCell(x, zi) })
  }
  for (const cls of Object.keys(segXform)) {
    const list = segXform[cls]
    const inst = new THREE.InstancedMesh(segGeo, wallMats[cls], list.length)
    list.forEach((sg, i) => {
      dummy.position.set(sg.x, WALL_H / 2, sg.z); dummy.rotation.set(0, sg.rotY, 0); dummy.scale.set(1, 1, 1)
      dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix)
    })
    inst.castShadow = inst.receiveShadow = true
    group.add(inst)
  }

  // ---------- kit (merged static dressing, section-culled) ----------
  const std = (o) => track(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), 'mat')
  const materials = {
    paint: { mat: std({ map: tex.paintMetal, roughness: 0.55, metalness: 0.28 }), cast: true },
    rust: { mat: std({ map: tex.rust, roughness: 0.66, metalness: 0.5 }), cast: true },
    matte: { mat: std({ roughness: 0.92 }), cast: true },
    concreteBase: { mat: std({ map: tex.concreteFloorMap, roughness: 0.95 }), cast: true },
    gauge: { mat: std({ map: tex.dials, roughness: 0.4 }) },
    wood: { mat: std({ map: tex.wood, roughness: 0.9 }), cast: true },
    paperM: { mat: std({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide }) },
    glow: { mat: track(new THREE.MeshBasicMaterial({ vertexColors: true }), 'mat'), receive: false },
    goo: { mat: track(new THREE.MeshPhysicalMaterial({ color: 0x030304, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.2 }), 'mat') }
  }
  materials.rustHi = { mat: materials.rust.mat }
  materials.paintHi = { mat: materials.paint.mat }
  materials.matteHi = { mat: materials.matte.mat }
  const kit = createKit((x, z) => Math.floor(x / 20) + Math.floor(z / 20) * 100)
  const framePoint = (x, z, nx, nz, lx, lz) => ({ x: x + nz * lx + nx * lz, z: z - nx * lx + nz * lz })

  // ---------- helpers: signs, uses, doorway fill ----------
  const uses = []
  const useBox = track(new THREE.BoxGeometry(1, 1, 1), 'geo')
  const useMat = track(new THREE.MeshBasicMaterial(), 'mat')
  function addUse(rec, at, w, h, y, depth = 0.3) {
    const m = new THREE.Mesh(useBox, useMat)
    m.visible = false
    m.scale.set(w, h, depth)
    m.position.set(at.x + (at.nx || 0) * depth * 0.4, y, at.z + (at.nz || 0) * depth * 0.4)
    m.rotation.y = Math.atan2(at.nx || 0, at.nz || 1)
    m.userData.use = rec
    group.add(m)
    uses.push(m)
    return rec
  }
  function signPlane(texS, w, h, x, y, z, nx, nz, { transparent = false, double = false } = {}) {
    const t = track(texS, 'tex')
    const m = new THREE.Mesh(track(new THREE.PlaneGeometry(w, h), 'geo'),
      track(new THREE.MeshStandardMaterial({ map: t, transparent, roughness: 0.85, side: double ? THREE.DoubleSide : THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'mat'))
    m.position.set(x, y, z)
    m.rotation.y = Math.atan2(nx, nz)
    group.add(m)
    return m
  }
  const DOOR_W = 1.5, DOOR_H = 2.42
  function buildDoorway(d, { leaf = 'open', tint = 0x7d8380, mat = null } = {}) {
    const vertical = d.axis === 'v' // wall runs along z
    const stubLen = CELL / 2 - DOOR_W / 2 - 0.02 + 0.13
    const stubOff = DOOR_W / 2 + 0.02 + stubLen / 2
    const wallMaterial = mat || wallMats[level.classifyV(d.i, d.j)] || wallMats.hallNW
    for (const s of [-1, 1]) {
      const stub = new THREE.Mesh(track(new THREE.BoxGeometry(vertical ? 0.26 : stubLen, WALL_H, vertical ? stubLen : 0.26), 'geo'), wallMaterial)
      stub.position.set(vertical ? d.x : d.x + s * stubOff, WALL_H / 2, vertical ? d.z + s * stubOff : d.z)
      stub.castShadow = stub.receiveShadow = true
      group.add(stub)
      colliders.push(vertical
        ? { minX: d.x - 0.13, maxX: d.x + 0.13, minZ: d.z + s * stubOff - stubLen / 2, maxZ: d.z + s * stubOff + stubLen / 2 }
        : { minX: d.x + s * stubOff - stubLen / 2, maxX: d.x + s * stubOff + stubLen / 2, minZ: d.z - 0.13, maxZ: d.z + 0.13 })
    }
    for (const js of [-1, 1]) { // door jambs
      const jamb = new THREE.Mesh(track(new THREE.BoxGeometry(vertical ? 0.42 : 0.2, DOOR_H + 0.04, vertical ? 0.2 : 0.42), 'geo'),
        track(new THREE.MeshStandardMaterial({ color: 0x5c564c, roughness: 0.6, metalness: 0.5 }), 'mat'))
      const px = vertical ? d.x : d.x + js * (DOOR_W / 2 + 0.03)
      const pz = vertical ? d.z + js * (DOOR_W / 2 + 0.03) : d.z
      jamb.position.set(px, (DOOR_H + 0.04) / 2, pz)
      jamb.castShadow = true
      group.add(jamb)
      colliders.push({ minX: px - (vertical ? 0.21 : 0.1), maxX: px + (vertical ? 0.21 : 0.1), minZ: pz - (vertical ? 0.1 : 0.21), maxZ: pz + (vertical ? 0.1 : 0.21) })
    }
    // header over the opening
    const header = new THREE.Mesh(track(new THREE.BoxGeometry(vertical ? 0.42 : DOOR_W + 0.5, WALL_H - DOOR_H, vertical ? DOOR_W + 0.5 : 0.42), 'geo'), wallMaterial)
    header.position.set(d.x, (WALL_H + DOOR_H) / 2, d.z)
    group.add(header)
    const leafMat = track(new THREE.MeshStandardMaterial({ map: tex.paintMetal, color: tint, roughness: 0.5, metalness: 0.45 }), 'mat')
    if (leaf === 'closed') {
      const lf = new THREE.Mesh(track(new THREE.BoxGeometry(vertical ? 0.07 : DOOR_W - 0.04, DOOR_H - 0.06, vertical ? DOOR_W - 0.04 : 0.07), 'geo'), leafMat)
      lf.position.set(d.x, (DOOR_H - 0.06) / 2, d.z)
      lf.castShadow = true
      group.add(lf)
      colliders.push({ minX: d.x - (vertical ? 0.1 : DOOR_W / 2), maxX: d.x + (vertical ? 0.1 : DOOR_W / 2), minZ: d.z - (vertical ? DOOR_W / 2 : 0.1), maxZ: d.z + (vertical ? DOOR_W / 2 : 0.1) })
      const handle = new THREE.Mesh(track(new THREE.BoxGeometry(vertical ? 0.16 : 0.05, 0.05, vertical ? 0.05 : 0.16), 'geo'),
        track(new THREE.MeshStandardMaterial({ color: 0xb8b0a2, roughness: 0.35, metalness: 0.8 }), 'mat'))
      handle.position.set(d.x + d.nx * 0.1, 1.05, d.z + d.nz * 0.1)
      handle.position.x += vertical ? 0 : (DOOR_W / 2 - 0.18)
      handle.position.z += vertical ? (DOOR_W / 2 - 0.18) : 0
      group.add(handle)
    } else if (leaf === 'open') {
      // leaf folded flat against the interior wall beside the opening (-normal side)
      const lw = DOOR_W - 0.08
      const off = DOOR_W / 2 + 0.06 + lw / 2
      const tx = -d.nz, tz = d.nx
      const cxp = d.x - d.nx * 0.24 + tx * off
      const czp = d.z - d.nz * 0.24 + tz * off
      const lf = new THREE.Mesh(track(new THREE.BoxGeometry(vertical ? 0.06 : lw, DOOR_H - 0.14, vertical ? lw : 0.06), 'geo'), leafMat)
      lf.position.set(cxp, (DOOR_H - 0.14) / 2, czp)
      lf.castShadow = true
      group.add(lf)
      colliders.push({ minX: cxp - (vertical ? 0.09 : lw / 2), maxX: cxp + (vertical ? 0.09 : lw / 2), minZ: czp - (vertical ? lw / 2 : 0.09), maxZ: czp + (vertical ? lw / 2 : 0.09) })
      const handle = new THREE.Mesh(track(new THREE.BoxGeometry(vertical ? 0.14 : 0.05, 0.05, vertical ? 0.05 : 0.14), 'geo'), leafMat)
      handle.position.set(cxp + tx * (lw / 2 - 0.16) + d.nx * 0.08, 1.05, czp + tz * (lw / 2 - 0.16) + d.nz * 0.08)
      group.add(handle)
    }
  }
  // every room doorway (shared base<->elevator door built once)
  {
    const seen = new Set()
    for (const d of doorPts) {
      const k = `${d.axis}:${d.i},${d.j}`
      if (seen.has(k)) continue
      seen.add(k)
      const roomHere = d.nx === 1 ? 'elevator' : null
      buildDoorway(d, { leaf: 'open', tint: roomHere ? 0x9aa4a8 : 0x7d8380, mat: d.i >= 14 && d.i <= 25 && d.j >= 21 ? wallMats.basegamma : null })
    }
  }

  // ---------- the way back: steel leaf scratched "2" ----------
  {
    const bd = level.backDoor
    buildDoorway(bd, { leaf: 'closed', tint: 0x8d9aa2, mat: wallMats.hallNW })
    signPlane(scratchTexture('2'), 0.85, 0.85, bd.x + bd.nx * 0.09, 1.5, bd.z, bd.nx, bd.nz, { transparent: true })
    addUse({ kind: 'back', prompt: 'Go back to <b>LEVEL 2</b>' }, bd, DOOR_W, DOOR_H, DOOR_H / 2)
  }

  // ---------- elevator (south perimeter of the lobby): powered doors over a shaft ----------
  const ex = level.exit
  const elevatorState = { powered: false, opening: false, open: 0, strikeT: 0 }
  let elevatorCollider = null, shaftLight = null, doorLampMat = null, callLampMat = null, panelL = null, panelR = null
  {
    const cxp = ex.x, line = ex.z, halfW = ex.width / 2
    const stubLen = CELL / 2 - halfW + 0.13
    for (const s of [-1, 1]) {
      const stub = new THREE.Mesh(track(new THREE.BoxGeometry(stubLen, WALL_H, 0.26), 'geo'), wallMats.elevator)
      stub.position.set(cxp + s * (halfW + stubLen / 2 - 0.02), WALL_H / 2, line)
      stub.castShadow = stub.receiveShadow = true
      group.add(stub)
      colliders.push({ minX: stub.position.x - stubLen / 2, maxX: stub.position.x + stubLen / 2, minZ: line - 0.13, maxZ: line + 0.13 })
    }
    const shaftMat = track(new THREE.MeshStandardMaterial({ map: tex.paintMetal, color: 0x6a6d68, roughness: 0.6, metalness: 0.4 }), 'mat')
    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, WALL_H, ex.depth), 'geo'), shaftMat)
      side.position.set(cxp + s * halfW, WALL_H / 2, line + ex.depth / 2)
      group.add(side)
      colliders.push({ minX: side.position.x - 0.12, maxX: side.position.x + 0.12, minZ: line, maxZ: line + ex.depth })
    }
    const back = new THREE.Mesh(track(new THREE.BoxGeometry(ex.width + 0.3, WALL_H, 0.24), 'geo'), shaftMat)
    back.position.set(cxp, WALL_H / 2, line + ex.depth)
    group.add(back)
    const ceilS = new THREE.Mesh(track(new THREE.BoxGeometry(ex.width + 0.3, 0.18, ex.depth), 'geo'), shaftMat)
    ceilS.position.set(cxp, 2.95, line + ex.depth / 2)
    group.add(ceilS)
    const plate = new THREE.Mesh(track(new THREE.BoxGeometry(ex.width, 0.04, ex.depth), 'geo'),
      track(new THREE.MeshStandardMaterial({ color: 0x4a4d4a, roughness: 0.35, metalness: 0.7 }), 'mat'))
    plate.position.set(cxp, 0.02, line + ex.depth / 2)
    plate.receiveShadow = true
    group.add(plate)
    const dialMat = track(new THREE.MeshStandardMaterial({ map: tex.dials, roughness: 0.5, metalness: 0.3 }), 'mat')
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(track(new THREE.PlaneGeometry(1.5, 1.5), 'geo'), dialMat)
      p.position.set(cxp + s * (halfW - 0.14), 1.55, line + ex.depth * 0.55)
      p.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2
      group.add(p)
    }
    // frame, lamp, sign
    const frameMat = track(new THREE.MeshStandardMaterial({ color: 0x54524c, roughness: 0.45, metalness: 0.6 }), 'mat')
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, ex.doorH + 0.25, 0.34), 'geo'), frameMat)
      post.position.set(cxp + s * (ex.doorW / 2 + 0.11), (ex.doorH + 0.25) / 2, line - 0.02)
      post.castShadow = true
      group.add(post)
    }
    const beam = new THREE.Mesh(track(new THREE.BoxGeometry(ex.doorW + 0.5, 0.3, 0.34), 'geo'), frameMat)
    beam.position.set(cxp, ex.doorH + 0.28, line - 0.02)
    group.add(beam)
    const headerWall = new THREE.Mesh(track(new THREE.BoxGeometry(ex.doorW + 0.4, WALL_H - ex.doorH - 0.1, 0.3), 'geo'), wallMats.elevator)
    headerWall.position.set(cxp, (WALL_H + ex.doorH + 0.1) / 2, line)
    group.add(headerWall)
    doorLampMat = track(new THREE.MeshBasicMaterial({ color: 0x571410 }), 'mat')
    const lamp = new THREE.Mesh(track(new THREE.SphereGeometry(0.07, 12, 8), 'geo'), doorLampMat)
    lamp.position.set(cxp, ex.doorH + 0.28, line - 0.22)
    group.add(lamp)
    signPlane(signTexture(['ELEVATOR', 'MAIN POWER'], { bg: '#26324a', ink: '#e9d9a0', fs: 52 }), 1.5, 0.6, cxp, ex.doorH + 0.72, line - 0.16, 0, -1)
    // call button
    const callBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.3, 0.08), 'geo'), frameMat)
    callBox.position.set(cxp + ex.doorW / 2 + 0.42, 1.25, line - 0.18)
    group.add(callBox)
    callLampMat = track(new THREE.MeshBasicMaterial({ color: 0x40100c }), 'mat')
    const callLamp = new THREE.Mesh(track(new THREE.SphereGeometry(0.032, 10, 8), 'geo'), callLampMat)
    callLamp.position.set(cxp + ex.doorW / 2 + 0.42, 1.32, line - 0.24)
    group.add(callLamp)
    // sliding leaves
    const mkPanel = (side) => {
      const g = new THREE.Group()
      const k2 = createKit().at(0, 0, 0, 1)
      k2.box('paint', 0x8b9092, ex.doorW / 2, ex.doorH, 0.08, 0, ex.doorH / 2, 0)
      for (let y = 0.25; y < ex.doorH - 0.1; y += 0.32) k2.box('rust', 0x7e7a72, ex.doorW / 2, 0.045, 0.02, 0, y, 0.05)
      k2.flush(g, materials, null)
      g.position.set(cxp + side * ex.doorW / 4, 0, line - 0.04)
      group.add(g)
      return g
    }
    panelL = mkPanel(-1); panelR = mkPanel(1)
    elevatorCollider = { minX: cxp - ex.doorW / 2, maxX: cxp + ex.doorW / 2, minZ: line - 0.16, maxZ: line + 0.16 }
    colliders.push(elevatorCollider)
    shaftLight = new THREE.PointLight(0xcfe0ff, 0, 9, 1.6)
    shaftLight.position.set(cxp, 2.6, line + ex.depth * 0.55)
    group.add(shaftLight)
    // hazard chevrons at the threshold
    kit.at(cxp, line - 0.55, 0, -1)
    for (let i = 0; i < 7; i++) kit.box('matte', i % 2 ? 0xc9a21c : 0x171512, 0.34, 0.012, 0.3, -1.02 + i * 0.34, 0.008, 0)
  }
  const exitRec = addUse({ kind: 'elevator', prompt: 'Try the <b>elevator</b>', range: 3.2 }, { x: ex.x, z: ex.z, nx: 0, nz: -1 }, ex.doorW, ex.doorH, ex.doorH / 2, 0.4)

  // ---------- indestructible bars: vistas into rooms you can never enter ----------
  const blobGeo = track(new THREE.CircleGeometry(1, 26), 'geo')
  {
    const p = blobGeo.attributes.position
    for (let i = 1; i < p.count; i++) {
      const a = Math.atan2(p.getY(i), p.getX(i)), k = 0.8 + 0.13 * Math.sin(a * 3 + 1) + 0.09 * Math.sin(a * 5 + 2)
      p.setXY(i, p.getX(i) * k, p.getY(i) * k)
    }
    blobGeo.rotateX(-Math.PI / 2)
  }
  const gooMat = materials.goo.mat
  const stoneMat = track(new THREE.MeshStandardMaterial({ map: tex.concrete.map, bumpMap: tex.concrete.bump, bumpScale: 0.5, color: 0x9b968c, roughness: 0.9 }), 'mat')
  function makeStatue() {
    const g = new THREE.Group()
    const add = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(track(geo, 'geo'), stoneMat)
      m.position.set(x, y, z); m.rotation.set(rx, ry, rz)
      m.castShadow = m.receiveShadow = true
      g.add(m); return m
    }
    add(new THREE.BoxGeometry(1.0, 0.42, 1.0), 0, 0.21, 0)
    add(new THREE.BoxGeometry(0.8, 0.16, 0.8), 0, 0.5, 0)
    add(new THREE.CylinderGeometry(0.3, 0.46, 1.15, 12), 0.02, 1.16, 0, 0, 0, 0.05) // robed torso, no head, no arms
    add(new THREE.CylinderGeometry(0.09, 0.11, 0.22, 8), 0.05, 1.82, 0, 0, 0, 0.12) // neck stub
    add(new THREE.CylinderGeometry(0.07, 0.1, 0.85, 8), 0.72, 0.62, 0.28, Math.PI / 2.3, 0, 0.5) // a fallen arm
    const head = add(new THREE.SphereGeometry(0.21, 14, 10), 0.78, 0.2, 0.62) // the head, at her side
    head.scale.set(0.9, 1.08, 0.95)
    add(new THREE.CylinderGeometry(0.05, 0.08, 0.5, 8), -0.55, 0.1, 0.5, Math.PI / 2, 0, -0.4)
    return g
  }
  const vistaShadows = []
  function buildVista(v) {
    const nx = v.nx, nz = v.nz, px = -nz, pz = nx
    const VW = 3.2, VD = 2.8
    const G = { x: v.cx, z: v.cz }
    const at = (along, out) => ({ x: G.x + px * along + nx * out, z: G.z + pz * along + nz * out })
    const alongZ = Math.abs(nx) > 0.5 // wall runs along z
    const box = (cxp, czp, wX, dZ, hgt, mat2, y0 = 0) => {
      const m = new THREE.Mesh(track(new THREE.BoxGeometry(wX, hgt, dZ), 'geo'), mat2)
      m.position.set(cxp, y0 + hgt / 2, czp)
      m.castShadow = m.receiveShadow = true
      group.add(m); return m
    }
    const wallFor = alongZ ? wallMats.hallNW : wallMats.hallSW
    // stubs filling the rest of the cell-wide gap
    const stubLen = CELL / 2 - VW / 2 + 0.13
    for (const s of [-1, 1]) {
      const c = at(s * (VW / 2 + stubLen / 2 - 0.02), 0)
      box(c.x, c.z, alongZ ? 0.26 : stubLen, alongZ ? stubLen : 0.26, WALL_H, wallFor)
      colliders.push(alongZ
        ? { minX: c.x - 0.13, maxX: c.x + 0.13, minZ: c.z - stubLen / 2, maxZ: c.z + stubLen / 2 }
        : { minX: c.x - stubLen / 2, maxX: c.x + stubLen / 2, minZ: c.z - 0.13, maxZ: c.z + 0.13 })
    }
    // niche shell
    for (const s of [-1, 1]) {
      const c = at(s * VW / 2, VD / 2)
      box(c.x, c.z, alongZ ? 0.24 : VD, alongZ ? VD : 0.24, WALL_H, wallFor)
      colliders.push(alongZ
        ? { minX: c.x - 0.12, maxX: c.x + 0.12, minZ: c.z - VD / 2, maxZ: c.z + VD / 2 }
        : { minX: c.x - VD / 2, maxX: c.x + VD / 2, minZ: c.z - 0.12, maxZ: c.z + 0.12 })
    }
    {
      const c = at(0, VD)
      box(c.x, c.z, alongZ ? 0.24 : VW + 0.3, alongZ ? VW + 0.3 : 0.24, WALL_H, wallFor)
      colliders.push(alongZ
        ? { minX: c.x - 0.12, maxX: c.x + 0.12, minZ: c.z - VW / 2, maxZ: c.z + VW / 2 }
        : { minX: c.x - VW / 2, maxX: c.x + VW / 2, minZ: c.z - 0.12, maxZ: c.z + 0.12 })
      const mid = at(0, VD / 2)
      box(mid.x, mid.z, alongZ ? VW + 0.3 : VD + 0.3, alongZ ? VD + 0.3 : VW + 0.3, 0.18, wallFor, 2.72)
    }
    // the bars themselves: indestructible, unbothered
    const barMat = track(new THREE.MeshStandardMaterial({ color: 0x8f9296, roughness: 0.35, metalness: 0.85 }), 'mat')
    kit.at(0, 0, 0, 1)
    for (let tOff = -VW / 2 + 0.12; tOff <= VW / 2 - 0.1; tOff += 0.19) {
      const c = at(tOff, 0.02)
      kit.cyl('rust', 0x9aa0a4, 0.042, 2.72, 'y', c.x, 1.36, c.z, 8)
    }
    for (const y of [0.45, 1.35, 2.25]) {
      const a = at(-VW / 2, 0.02), b = at(VW / 2, 0.02)
      kit.rod('rust', 0x8f959a, 0.05, a.x, y, a.z, b.x, y, b.z, 8)
    }
    for (const s of [-1, 1]) {
      const c = at(s * VW / 2, 0.02)
      box(c.x, c.z, 0.2, 0.2, 2.85, barMat)
    }
    colliders.push(alongZ
      ? { minX: G.x - 0.2, maxX: G.x + 0.2, minZ: G.z - VW / 2, maxZ: G.z + VW / 2 }
      : { minX: G.x - VW / 2, maxX: G.x + VW / 2, minZ: G.z - 0.2, maxZ: G.z + 0.2 })
    const backC = at(0, VD - 0.15)
    if (v.kind === 'statue') {
      const st = makeStatue()
      st.position.set(backC.x, 0, backC.z)
      st.rotation.y = Math.atan2(-nx, -nz) + 0.4
      group.add(st)
      // something tall crosses the back of the niche now and then
      const fig = new THREE.Group()
      const figMat = track(new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.9 }), 'mat')
      const body = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.21, 1.25, 4, 10), 'geo'), figMat)
      body.position.y = 1.05
      const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.17, 12, 9), 'geo'), figMat)
      head.position.y = 1.92
      fig.add(body, head)
      fig.position.set(backC.x, 0, backC.z)
      fig.visible = false
      group.add(fig)
      vistaShadows.push({ fig, base: { x: backC.x, z: backC.z }, px, pz, phase: rng() * 10 })
      signPlane(signTexture(['OUT OF', 'BOUNDS'], { bg: '#1c1a17', ink: '#d8d2c0', fs: 64 }), 1.1, 0.55, G.x - nx * 0.12, 2.15, G.z - nz * 0.12, -nx, -nz)
    } else if (v.kind === 'sludge') {
      const pool = new THREE.Mesh(blobGeo, gooMat)
      pool.position.set(backC.x, 0.015, backC.z)
      pool.scale.set(1.25, 1, 0.85)
      pool.rotation.y = rng() * 3
      pool.receiveShadow = true
      group.add(pool)
      for (const tOff of [-0.85, 0.15, 0.95]) {
        const c = at(tOff, VD - 0.5)
        kit.cyl('paint', 0x5c5648, 0.24, 0.78, 'y', c.x, 0.39, c.z, 14)
        kit.cyl('rust', 0x8a8174, 0.26, 0.05, 'y', c.x, 0.8, c.z, 14)
      }
      const dripC = at(0.2, VD - 0.45)
      kit.cyl('rust', 0x9a8f80, 0.07, 1.1, 'y', dripC.x, 2.2, dripC.z, 10)
      const stream = new THREE.Mesh(track(new THREE.CylinderGeometry(0.028, 0.04, 1.65, 8), 'geo'), gooMat)
      stream.position.set(dripC.x, 0.85, dripC.z)
      group.add(stream)
      signPlane(signTexture(['CAUTION', 'BLACK SLUDGE'], { bg: '#c9a21c', ink: '#17130a', fs: 50 }), 1.25, 0.55, G.x - nx * 0.12, 2.15, G.z - nz * 0.12, -nx, -nz)
    } else { // purpified
      buildVistaPurpur(backC, nx, nz, px, pz)
    }
  }

  // ---------- the Hound (Entity 8, something the station taught to plan) ----------
  function makeHound(skinMat, darkMat) {
    const g = new THREE.Group()
    const legs = []
    const part = (geo, mat, x, y, z, parent = g) => {
      const m = new THREE.Mesh(track(geo, 'geo'), mat)
      m.position.set(x, y, z)
      m.castShadow = true
      parent.add(m)
      return m
    }
    const body = new THREE.Group()
    body.position.y = 0.8
    g.add(body)
    const torso = part(new THREE.SphereGeometry(0.34, 18, 13), skinMat, 0, 0, 0, body)
    torso.scale.set(0.76, 0.86, 2.05)
    const chest = part(new THREE.SphereGeometry(0.3, 16, 12), skinMat, 0, -0.05, 0.42, body)
    chest.scale.set(0.82, 0.9, 0.9)
    const hips = part(new THREE.SphereGeometry(0.28, 16, 12), skinMat, 0, 0.02, -0.46, body)
    hips.scale.set(0.8, 0.84, 0.9)
    const neck = part(new THREE.CylinderGeometry(0.13, 0.19, 0.5, 10), skinMat, 0, 0.08, 0.68, body)
    neck.rotation.x = 1.05
    const head = new THREE.Group()
    head.position.set(0, -0.06, 0.92)
    body.add(head)
    const skull = part(new THREE.SphereGeometry(0.21, 16, 12), skinMat, 0, 0.02, 0, head)
    skull.scale.set(0.82, 0.9, 1.25)
    const snout = part(new THREE.CylinderGeometry(0.065, 0.12, 0.44, 8), darkMat, 0, -0.05, 0.3, head)
    snout.rotation.x = Math.PI / 2
    const nose = part(new THREE.SphereGeometry(0.055, 10, 8), darkMat, 0, -0.02, 0.53, head)
    nose.scale.set(1.1, 0.8, 0.7)
    const jaw = new THREE.Group()
    jaw.position.set(0, -0.12, -0.02)
    head.add(jaw)
    const jawMesh = part(new THREE.BoxGeometry(0.15, 0.045, 0.42), darkMat, 0, -0.03, 0.22, jaw)
    jawMesh.rotation.x = 0.06
    for (const s of [-1, 1]) {
      const ear = part(new THREE.ConeGeometry(0.07, 0.3, 8), darkMat, s * 0.14, 0.2, -0.1, head)
      ear.rotation.set(-0.5, 0, s * 0.25)
      const eye = new THREE.Mesh(track(new THREE.SphereGeometry(0.03, 10, 8), 'geo'),
        track(new THREE.MeshBasicMaterial({ color: 0xd8e2bc }), 'mat'))
      eye.position.set(s * 0.115, 0.07, 0.2)
      head.add(eye)
    }
    // tail: two links, hanging like a wet rope
    const tail1 = new THREE.Group(); tail1.position.set(0, 0.14, -0.72); tail1.rotation.x = 0.85; body.add(tail1)
    part(new THREE.CylinderGeometry(0.045, 0.03, 0.5, 8), skinMat, 0, -0.25, 0, tail1)
    const tail2 = new THREE.Group(); tail2.position.set(0, -0.5, 0); tail2.rotation.x = 0.5; tail1.add(tail2)
    part(new THREE.CylinderGeometry(0.03, 0.014, 0.42, 8), darkMat, 0, -0.2, 0, tail2)
    // legs on shoulder pivots
    for (const [sx, sz, front] of [[-0.24, 0.44, 1], [0.24, 0.44, 1], [-0.25, -0.46, 0], [0.25, -0.46, 0]]) {
      const pivot = new THREE.Group()
      pivot.position.set(sx, 0.68, sz)
      g.add(pivot)
      const leg = part(new THREE.CylinderGeometry(front ? 0.062 : 0.075, 0.04, 0.66, 9), skinMat, 0, -0.33, 0, pivot)
      part(new THREE.BoxGeometry(0.11, 0.055, 0.2), darkMat, 0, -0.66, 0.05, pivot)
      legs.push({ pivot, front: !!front, side: Math.sign(sx), phase: 0 })
    }
    g.userData.parts = { body, head, jaw, legs }
    return g
  }
  const houndSkin = track(new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: 0.58, metalness: 0.12 }), 'mat')
  const houndDark = track(new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.72, metalness: 0.08 }), 'mat')
  const houndPurple = track(new THREE.MeshStandardMaterial({ color: 0x2a1a3e, roughness: 0.7, emissive: 0x5a2bd0, emissiveIntensity: 0.28 }), 'mat')

  // Purpified brick patch + half a hound coming out of the wall through it
  const purpurMap = track(tex.purpur.map.clone(), 'tex'); purpurMap.needsUpdate = true
  const purpurBump = track(tex.purpur.bump.clone(), 'tex'); purpurBump.needsUpdate = true
  const purpurMat = track(new THREE.MeshStandardMaterial({
    map: purpurMap, bumpMap: purpurBump, bumpScale: 1.0, roughness: 0.9,
    emissiveMap: purpurMap, emissive: 0xa64dff, emissiveIntensity: 0.32
  }), 'mat')
  const purpurLights = []
  function purpurPatch(cx, cy, cz, w, h, nx, nz, withHound) {
    const m = new THREE.Mesh(track(new THREE.BoxGeometry(Math.abs(nx) > 0.5 ? 0.1 : w, h, Math.abs(nx) > 0.5 ? w : 0.1), 'geo'), purpurMat)
    m.position.set(cx, cy, cz)
    m.receiveShadow = true
    group.add(m)
    let houndG = null
    if (withHound) {
      const outer = new THREE.Group()
      outer.position.set(cx - nx * 0.42, 0.32, cz - nz * 0.42)
      outer.rotation.y = Math.atan2(nx, nz) // facing out of the wall, into the room
      const inner = new THREE.Group()
      inner.rotation.x = 0.38 // slumped, head down
      outer.add(inner)
      houndG = makeHound(houndPurple, houndDark)
      houndG.scale.setScalar(0.92)
      inner.add(houndG)
      for (const L of houndG.userData.parts.legs) L.pivot.rotation.x = L.front ? 0.55 : -0.4
      group.add(outer)
    }
    const L = new THREE.PointLight(0x9a4dff, 1.6, 6.5, 2)
    L.position.set(cx + nx * 0.9, cy + 0.3, cz + nz * 0.9)
    group.add(L)
    purpurLights.push(L)
    return { mesh: m, hound: houndG }
  }
  function buildVistaPurpur(backC, nx, nz, px, pz) {
    const c = { x: backC.x, z: backC.z }
    purpurPatch(c.x, 1.35, c.z, 2.2, 2.5, -nx, -nz, true)
  }
  for (const v of level.vistas) buildVista(v)

  // ---------- crawl ducts: the passages that are five feet tall ----------
  for (const c of level.crawls) {
    const vertical = c.axis === 'v'
    const len = CELL + 0.5
    const bandMat = track(new THREE.MeshStandardMaterial({ map: tex.paintMetal, color: 0x7d7f78, roughness: 0.6, metalness: 0.45 }), 'mat')
    const band = new THREE.Mesh(track(new THREE.BoxGeometry(vertical ? 0.55 : len, 0.5, vertical ? len : 0.55), 'geo'), bandMat)
    band.position.set(c.cx, 1.28, c.cz)
    band.castShadow = band.receiveShadow = true
    group.add(band)
    for (const off of [-0.16, 0, 0.16]) {
      const pipe = new THREE.Mesh(track(new THREE.CylinderGeometry(0.045, 0.045, len, 8), 'geo'), bandMat)
      if (vertical) { pipe.rotation.x = Math.PI / 2; pipe.position.set(c.cx + off, 1.06, c.cz) }
      else { pipe.rotation.z = Math.PI / 2; pipe.position.set(c.cx, 1.06, c.cz + off) }
      group.add(pipe)
    }
    for (const s of [-1, 1]) {
      const strap = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, WALL_H - 1.53, 0.06), 'geo'), bandMat)
      strap.position.set(vertical ? c.cx : c.cx + s * (len / 2 - 0.3), (WALL_H + 1.53) / 2, vertical ? c.cz + s * (len / 2 - 0.3) : c.cz)
      group.add(strap)
    }
    colliders.push(vertical
      ? { minX: c.cx - 0.3, maxX: c.cx + 0.3, minZ: c.cz - CELL / 2 - 0.2, maxZ: c.cz + CELL / 2 + 0.2, crouchGate: true }
      : { minX: c.cx - CELL / 2 - 0.2, maxX: c.cx + CELL / 2 + 0.2, minZ: c.cz - 0.3, maxZ: c.cz + 0.3, crouchGate: true })
  }

  // ---------- wall dressing: machinery, junction boxes, conduits, stains ----------
  const wheels = []
  const machineSpots = []
  {
    const nearDoor = (x, z, d2) => doorPts.some((d) => (d.x - x) ** 2 + (d.z - z) ** 2 < d2)
    const cleanRoom = (rm) => rm === 'sanctum' || rm === 'basegamma' || rm === 'elevator'
    const spots = [...faceSpots].sort(() => rng() - 0.5)
    for (const s of spots) {
      if (machineSpots.length >= 40) break
      if (cleanRoom(s.room) || nearDoor(s.x, s.z, 2.4 * 2.4)) continue
      if (Math.hypot(s.x - level.spawnWorld.x, s.z - level.spawnWorld.z) < 4) continue
      if (machineSpots.some((m) => Math.hypot(m.x - s.x, m.z - s.z) < 3.4)) continue
      const m = { x: s.x, z: s.z, nx: s.nx, nz: s.nz, type: (rng() * 4) | 0, len: 2.2, h: WALL_H }
      machineSpots.push(m)
      for (const w of machine(kit, m, rng)) {
        wheels.push({
          x: m.x + m.nx * w.z + m.nz * w.x, y: w.y, z: m.z + m.nz * w.z - m.nx * w.x,
          rot: Math.atan2(m.nx, m.nz), r: w.r, spin: w.spin, a: rng() * 6
        })
      }
      const cxp = s.x + s.nx * 0.27, czp = s.z + s.nz * 0.27
      colliders.push(Math.abs(s.nx) > 0.5
        ? { minX: cxp - 0.3, maxX: cxp + 0.3, minZ: czp - 1.15, maxZ: czp + 1.15 }
        : { minX: cxp - 1.15, maxX: cxp + 1.15, minZ: czp - 0.3, maxZ: czp + 0.3 })
    }
    // junction boxes + drops of conduit (instanced boxes, kit rods)
    const boxGeo = track(new THREE.BoxGeometry(0.78, 0.98, 0.17), 'geo')
    const boxMat = track(new THREE.MeshStandardMaterial({ map: tex.paintMetal, roughness: 0.55, metalness: 0.35 }), 'mat')
    const boxSpots = []
    for (const s of spots) {
      if (boxSpots.length >= 80) break
      if (cleanRoom(s.room) || nearDoor(s.x, s.z, 1.6 * 1.6)) continue
      if (machineSpots.some((m) => Math.hypot(m.x - s.x, m.z - s.z) < 2.2)) continue
      if (boxSpots.some((b) => Math.hypot(b.x - s.x, b.z - s.z) < 2.4)) continue
      boxSpots.push(s)
    }
    const boxInst = new THREE.InstancedMesh(boxGeo, boxMat, boxSpots.length)
    const boxTints = [0x8a8f88, 0x6f7a6e, 0x9a8a72, 0x5f6a72, 0x7a6a58]
    boxSpots.forEach((s, i) => {
      const y = 1.35 + rng() * 0.5
      dummy.position.set(s.x + s.nx * 0.08, y, s.z + s.nz * 0.08)
      dummy.rotation.set(0, Math.atan2(s.nx, s.nz), 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      boxInst.setMatrixAt(i, dummy.matrix)
      boxInst.setColorAt(i, new THREE.Color(boxTints[(rng() * boxTints.length) | 0]))
      if (rng() < 0.4) { // conduit dropping past the box to the floor
        const tx = -s.nz, tz = s.nx
        const pxp = s.x + tx * 0.55 + s.nx * 0.1, pzp = s.z + tz * 0.55 + s.nz * 0.1
        kit.at(0, 0, 0, 1)
        kit.rod('rust', 0x8f887c, 0.028, pxp, 0.1, pzp, pxp, WALL_H - 0.05, pzp, 7)
        kit.rod('rust', 0x776e60, 0.02, pxp, y + 0.3, pzp, s.x + s.nx * 0.12, y, s.z + s.nz * 0.12, 6)
      }
    })
    boxInst.castShadow = boxInst.receiveShadow = true
    group.add(boxInst)
    // damp stains
    const stainMat = track(new THREE.MeshStandardMaterial({ map: tex.stain, transparent: true, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }), 'mat')
    const stains = new THREE.InstancedMesh(track(new THREE.PlaneGeometry(1, 1), 'geo'), stainMat, 60)
    for (let i = 0; i < 60; i++) {
      const s = faceSpots[(rng() * faceSpots.length) | 0]
      if (!s) break
      dummy.position.set(s.x + s.nx * 0.02, 0.6 + rng() * 1.7, s.z + s.nz * 0.02)
      dummy.rotation.set(0, Math.atan2(s.nx, s.nz), (rng() - 0.5) * 0.4)
      dummy.scale.set(1.4 + rng() * 2.4, 1.2 + rng() * 1.8, 1)
      dummy.updateMatrix()
      stains.setMatrixAt(i, dummy.matrix)
    }
    stains.renderOrder = 2
    group.add(stains)
  }
  // overhead pipe runs the length of the halls
  const pipeMat = track(new THREE.MeshStandardMaterial({ map: tex.rust, roughness: 0.66, metalness: 0.5 }), 'mat')
  for (let i = 0; i < 16; i++) {
    const alongX = rng() < 0.55
    const r = 0.06 + rng() * 0.055
    const y = WALL_H - 0.32 - rng() * 0.25
    const off = CELL * 1.5 + rng() * (spanX - CELL * 3)
    const geo = track(new THREE.CylinderGeometry(r, r, spanX, 9), 'geo')
    const m = new THREE.Mesh(geo, pipeMat)
    if (alongX) { m.rotation.z = Math.PI / 2; m.position.set(spanX / 2, y, off) }
    else { m.rotation.x = Math.PI / 2; m.position.set(off, y, spanZ / 2) }
    group.add(m)
    for (let k = 0; k < 4; k++) {
      const t = CELL * 2 + rng() * (spanX - CELL * 4)
      const hanger = new THREE.Mesh(track(new THREE.BoxGeometry(0.045, WALL_H - y, 0.045), 'geo'), pipeMat)
      hanger.position.set(alongX ? t : off, (WALL_H + y) / 2, alongX ? off : t)
      group.add(hanger)
    }
  }
  // loose hall props in corners (drums, toolboxes, chairs…): kit prop() + small colliders
  {
    const PROP_R = { toolbox: 0.24, drum: 0.32, boxes: 0.4, ladder: 0.3, chair: 0.28, planks: 0.24, trolley: 0.42, parts: 0.3, cord: 0 }
    const kinds = Object.keys(PROP_R)
    let placed = 0
    for (let t = 0; t < 220 && placed < 26; t++) {
      const c = level.reachableCells[(rng() * level.reachableCells.length) | 0]
      if (level.roomTypeAtCell(c.x, c.z) || level.inHotspot(c.x, c.z)) continue
      if (level.dist[c.z * W + c.x] < 4) continue
      const cc = level.cellCenter(c.x, c.z)
      const x = cc.x + (rng() < 0.5 ? -1 : 1) * (1.2 + rng() * 0.6)
      const z = cc.z + (rng() < 0.5 ? -1 : 1) * (1.2 + rng() * 0.6)
      if (doorPts.some((d) => Math.hypot(d.x - x, d.z - z) < 2)) continue
      const type = kinds[(rng() * kinds.length) | 0]
      const ang2 = rng() * Math.PI * 2
      prop(kit, { type, x, z, nx: Math.sin(ang2), nz: Math.cos(ang2), seed: rng() }, rng)
      if (PROP_R[type]) colliders.push({ minX: x - PROP_R[type], maxX: x + PROP_R[type], minZ: z - PROP_R[type], maxZ: z + PROP_R[type] })
      placed++
    }
  }

  // ---------- fixtures: dim tubes, dead in the hotspots, warm in Base Gamma ----------
  const fixtures = []
  const fixturesByCell = new Map()
  const housingGeo = track(new THREE.BoxGeometry(2.1, 0.09, 0.5), 'geo')
  const tubeGeo = track(new THREE.BoxGeometry(1.9, 0.035, 0.15), 'geo')
  const housingMat = track(new THREE.MeshStandardMaterial({ color: 0x777d7d, metalness: 0.5, roughness: 0.55 }), 'mat')
  const tubeMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }), 'mat')
  const housingX = [], tubeX = []
  const DEAD = new THREE.Color(0.07, 0.07, 0.07)
  function addFixture(x, z, state, zone) {
    const f = {
      x, z, y: WALL_H - 0.14, state, zone, value: state === 'dead' ? 0 : 1,
      phase: rng() * 100, gated: zone === 'elevator',
      base: ZONE_LIGHT[zone] ? ZONE_LIGHT[zone][0] : ZONE_LIGHT.hall[0],
      tubeIdx: [tubeX.length, tubeX.length + 1]
    }
    const rotY = (fixtures.length % 2) * Math.PI / 2
    housingX.push({ x, y: f.y + 0.05, z, rotY })
    const cos = Math.cos(rotY), sin = Math.sin(rotY)
    for (const off of [-0.12, 0.12]) tubeX.push({ x: x - sin * off, y: f.y - 0.02, z: z + cos * off, rotY })
    fixtures.push(f)
    fixturesByCell.set(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`, f)
    return f
  }
  for (const c of level.reachableCells) {
    const rt = level.roomTypeAtCell(c.x, c.z)
    const zone = rt || 'hall'
    const nearSpawn = Math.abs(c.x - level.spawn.x) + Math.abs(c.z - level.spawn.z) <= 2
    const density = rt === 'basegamma' ? 0.9 : rt === 'assembly' ? 0.82 : rt === 'generator' ? 0.55
      : rt === 'boiler' ? 0.5 : rt === 'sanctum' ? 0.3 : rt === 'elevator' ? 0.45 : 0.42
    if (!nearSpawn && rng() > density) continue
    let state = 'steady'
    const r = rng()
    if (nearSpawn) state = r < 0.15 ? 'flicker' : 'steady'
    else if (level.inHotspot(c.x, c.z)) state = r < 0.74 ? 'dead' : 'flicker'
    else if (rt === 'basegamma') state = r < 0.06 ? 'flicker' : 'steady'
    else if (r < 0.15) state = 'dead'
    else if (r < 0.38) state = 'flicker'
    const cc = level.cellCenter(c.x, c.z)
    addFixture(cc.x + (rng() - 0.5) * 0.8, cc.z + (rng() - 0.5) * 0.8, state, zone)
  }
  const housingInst = new THREE.InstancedMesh(housingGeo, housingMat, housingX.length)
  housingX.forEach((t2, i) => {
    dummy.position.set(t2.x, t2.y, t2.z); dummy.rotation.set(0, t2.rotY, 0); dummy.scale.set(1, 1, 1)
    dummy.updateMatrix(); housingInst.setMatrixAt(i, dummy.matrix)
  })
  group.add(housingInst)
  const tubeInst = new THREE.InstancedMesh(tubeGeo, tubeMat, tubeX.length)
  tubeX.forEach((t2, i) => {
    dummy.position.set(t2.x, t2.y, t2.z); dummy.rotation.set(0, t2.rotY, 0); dummy.scale.set(1, 1, 1)
    dummy.updateMatrix(); tubeInst.setColorAt(i, DEAD)
  })
  group.add(tubeInst)

  // volumetric cones + dust
  let coneMat = null
  {
    const geos = []
    for (const f of fixtures) {
      if (f.state === 'dead' || f.zone === 'elevator' || rng() < 0.66) continue
      const hgt = f.y - 0.05
      const g = track(new THREE.CylinderGeometry(0.5, 1.55, hgt, 12, 1, true), 'geo')
      g.translate(f.x, hgt / 2 + 0.04, f.z)
      const n2 = g.attributes.position.count
      const tint = new Float32Array(n2 * 3)
      const c = ZONE_LIGHT[f.zone][1]
      for (let i = 0; i < n2; i++) { tint[i * 3] = c.r; tint[i * 3 + 1] = c.g; tint[i * 3 + 2] = c.b }
      g.setAttribute('aTint', new THREE.BufferAttribute(tint, 3))
      geos.push(g)
    }
    if (geos.length) {
      coneMat = track(new THREE.ShaderMaterial({
        ...ConeShader, uniforms: THREE.UniformsUtils.clone(ConeShader.uniforms),
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
      }), 'mat')
      const cones = new THREE.Mesh(track(mergeGeometries(geos), 'geo'), coneMat)
      geos.forEach((g) => g.dispose())
      cones.renderOrder = 6
      cones.frustumCulled = false
      group.add(cones)
    }
    const DUST_N = 700
    const pos = new Float32Array(DUST_N * 3), seedA = new Float32Array(DUST_N)
    for (let i = 0; i < DUST_N; i++) {
      pos[i * 3] = rng() * spanFx - margin; pos[i * 3 + 1] = rng() * WALL_H; pos[i * 3 + 2] = rng() * spanFz - margin
      seedA[i] = rng()
    }
    const dg = track(new THREE.BufferGeometry(), 'geo')
    dg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    dg.setAttribute('aSeed', new THREE.BufferAttribute(seedA, 1))
    const dustMat = track(new THREE.ShaderMaterial({
      ...DustShader, uniforms: THREE.UniformsUtils.clone(DustShader.uniforms),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    }), 'mat')
    dustMat.uniforms.uCamPos.value = V3(0, 0, 0)
    const dust = new THREE.Points(dg, dustMat)
    dust.renderOrder = 7
    dust.frustumCulled = false
    group.add(dust)
    group.userData.dustMat = dustMat
  }
  // pool of real point lights that follow the nearest live fixtures
  const poolLights = []
  for (let i = 0; i < 6; i++) {
    const L = new THREE.PointLight(0xffffff, 0, 12, 1.9)
    L.position.set(-50, -10, -50)
    group.add(L)
    poolLights.push({ light: L, fixture: null })
  }
  // ---------- Generator Hall: autonomous machines + the main breaker ----------
  const spinners = [] // {mesh, speed} flywheel children spinning on their local z
  const genR = rectW(roomOf('generator'))
  function generatorUnit(x, z, nx, nz) {
    kit.at(x, z, nx, nz)
    kit.box('concreteBase', 0x8f8a80, 2.4, 0.28, 0.85, 0, 0.14, 0.42)
    kit.cyl('paint', 0x5f6a63, 0.48, 1.7, 'x', -0.15, 0.85, 0.5, 20)
    for (const lx of [-0.85, 0.55]) kit.cyl('rust', 0xb0a696, 0.53, 0.07, 'x', lx, 0.85, 0.5, 20)
    kit.box('paint', 0x3a3d3a, 0.5, 0.55, 0.5, 0.85, 0.9, 0.45)
    kit.box('glow', new THREE.Color(1.4, 0.25, 0.1), 0.05, 0.05, 0.02, 0.85, 1.05, 0.71)
    kit.cyl('rust', 0xb8ae9e, 0.09, 1.6, 'y', -0.7, 1.95, 0.35, 12)
    kit.cyl('rust', 0x9d958a, 0.06, 1.6, 'y', 0.35, 1.95, 0.3, 10)
    kit.box('paint', 0x77683f, 0.7, 0.5, 0.1, -0.1, 1.5, 0.08)
    kit.plane('gauge', 0xffffff, 0.62, 0.44, -0.1, 1.5, 0.135)
    kit.cyl('rust', 0xa89c8c, 0.07, 2.36, 'x', 0, WALL_H - 0.4, 0.2, 10)
    const fp = framePoint(x, z, nx, nz, -0.85, 1.02)
    const pivot = new THREE.Group()
    pivot.position.set(fp.x, 0.85, fp.z)
    pivot.rotation.y = Math.atan2(nx, nz)
    const wheel = new THREE.Mesh(track(flywheel(), 'geo'),
      track(new THREE.MeshStandardMaterial({ map: tex.rust, color: 0xa89c8a, roughness: 0.55, metalness: 0.55 }), 'mat'))
    wheel.scale.setScalar(0.82)
    wheel.castShadow = true
    pivot.add(wheel)
    group.add(pivot)
    spinners.push({ mesh: wheel, speed: 0.7 + rng() * 1.1 })
  }
  for (const dz of [3.4, 10.2, 17.0]) generatorUnit(genR.x0, genR.z0 + dz, 1, 0)
  {
    kit.at(0, 0, 0, 1)
    for (const [x, z] of [[genR.x0 + 2.2, genR.z1 - 2], [genR.x1 - 1.6, genR.z0 + 3], [genR.x1 - 2.4, genR.z1 - 3.4]]) {
      kit.torus('matte', 0x241f1a, 0.42, 0.09, 'x', x, 0.46, z, 18)
      kit.box('wood', 0x8f7e66, 0.9, 0.1, 0.7, x, 0.05, z)
      colliders.push({ minX: x - 0.5, maxX: x + 0.5, minZ: z - 0.5, maxZ: z + 0.5 })
    }
    prop(kit, { type: 'drum', x: genR.x1 - 1.4, z: genR.z0 + 1.6, nx: 0, nz: 1, seed: rng() }, rng)
    prop(kit, { type: 'toolbox', x: genR.x0 + 2.6, z: genR.z1 - 1.8, nx: 1, nz: 0, seed: rng() }, rng)
  }
  // main breaker panel on the south wall
  const bp = level.breakerPanel
  let leverPivot = null, breakerLampMat = null, sparkLight = null
  const breakerRec = { kind: 'breaker', prompt: 'Throw the <b>MAIN BREAKER</b>', range: 2.8, disabled: false }
  {
    const panelMat = track(new THREE.MeshStandardMaterial({ map: tex.paintMetal, color: 0x66726a, roughness: 0.5, metalness: 0.4 }), 'mat')
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(1.45, 1.95, 0.32), 'geo'), panelMat)
    body.position.set(bp.x, 1.22, bp.z - 0.18); body.castShadow = true
    const face = new THREE.Mesh(track(new THREE.BoxGeometry(1.3, 1.8, 0.03), 'geo'),
      track(new THREE.MeshStandardMaterial({ map: tex.paintMetal, color: 0x76817b, roughness: 0.55, metalness: 0.35 }), 'mat'))
    face.position.set(bp.x, 1.22, bp.z - 0.355)
    const slot = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.66, 0.03), 'geo'),
      track(new THREE.MeshStandardMaterial({ color: 0x141310, roughness: 0.9 }), 'mat'))
    slot.position.set(bp.x + 0.3, 1.2, bp.z - 0.375)
    const gauge = new THREE.Mesh(track(new THREE.PlaneGeometry(0.56, 0.5), 'geo'),
      track(new THREE.MeshStandardMaterial({ map: tex.dials, roughness: 0.45 }), 'mat'))
    gauge.position.set(bp.x - 0.32, 1.52, bp.z - 0.375); gauge.rotation.y = Math.PI
    group.add(body, face, slot, gauge)
    const swGeo = track(new THREE.BoxGeometry(0.07, 0.12, 0.04), 'geo')
    const swMat = track(new THREE.MeshStandardMaterial({ color: 0x1d1b17, roughness: 0.7 }), 'mat')
    for (let i = 0; i < 6; i++) {
      const sw = new THREE.Mesh(swGeo, swMat)
      sw.position.set(bp.x - 0.55 + i * 0.11, 0.72, bp.z - 0.38)
      group.add(sw)
    }
    leverPivot = new THREE.Group()
    leverPivot.position.set(bp.x + 0.3, 1.2, bp.z - 0.4)
    leverPivot.rotation.order = 'YXZ'
    leverPivot.rotation.y = Math.atan2(bp.nx, bp.nz)
    leverPivot.rotation.x = 0.95
    const armGeo = track(new THREE.BoxGeometry(0.05, 0.05, 0.3), 'geo'); armGeo.translate(0, 0, 0.15)
    const arm = new THREE.Mesh(armGeo, track(new THREE.MeshStandardMaterial({ color: 0xb9b1a4, roughness: 0.4, metalness: 0.6 }), 'mat'))
    const grip = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 0.07, 0.07), 'geo'),
      track(new THREE.MeshStandardMaterial({ color: 0xc23a22, roughness: 0.5 }), 'mat'))
    grip.position.z = 0.32
    leverPivot.add(arm, grip)
    group.add(leverPivot)
    breakerLampMat = track(new THREE.MeshBasicMaterial({ color: 0x6a3cff }), 'mat')
    const lamp = new THREE.Mesh(track(new THREE.SphereGeometry(0.045, 12, 8), 'geo'), breakerLampMat)
    lamp.position.set(bp.x + 0.3, 2.0, bp.z - 0.42)
    group.add(lamp)
    signPlane(signTexture(['MAIN BREAKER'], { bg: '#c9a21c', ink: '#17130a', fs: 62 }), 1.35, 0.42, bp.x, 2.5, bp.z - 0.18, 0, -1)
    sparkLight = new THREE.PointLight(0xbfdcff, 0, 9, 1.8)
    sparkLight.position.set(bp.x, 1.7, bp.z - 0.8)
    group.add(sparkLight)
    colliders.push({ minX: bp.x - 0.75, maxX: bp.x + 0.75, minZ: bp.z - 0.38, maxZ: bp.z + 0.06 })
    addUse(breakerRec, { x: bp.x, z: bp.z - 0.3, nx: 0, nz: -1 }, 1.5, 1.9, 1.22, 0.5)
  }

  // ---------- Boiler Room: sludge valve, steam vents, heat ----------
  const boiR = rectW(roomOf('boiler'))
  let valveWheel = null, dripMat = null, valveSpinVel = 0, valveAngle = 0
  const valveRec = { kind: 'valve', prompt: 'Open the <b>sludge valve</b>', range: 2.8, disabled: false }
  const vents = level.steamVents.slice(0, STEAM_VENTS).map((s) => ({ ...s, dur: s.on, gap: s.off, clock: s.phase, on: 0, live: false }))
  let steamU = null
  {
    roomItem(kit, { item: 'boiler', x: boiR.x0 + 3.4, z: boiR.z0, nx: 0, nz: 1 }, rng, WALL_H)
    roomItem(kit, { item: 'boiler', x: boiR.x0 + 7.2, z: boiR.z0, nx: 0, nz: 1 }, rng, WALL_H)
    roomItem(kit, { item: 'boiler', x: boiR.x0, z: boiR.z0 + 3.6, nx: 1, nz: 0 }, rng, WALL_H)
    colliders.push({ minX: boiR.x0 + 2.5, maxX: boiR.x0 + 4.3, minZ: boiR.z0 - 0.05, maxZ: boiR.z0 + 1.6 })
    colliders.push({ minX: boiR.x0 + 6.3, maxX: boiR.x0 + 8.1, minZ: boiR.z0 - 0.05, maxZ: boiR.z0 + 1.6 })
    colliders.push({ minX: boiR.x0 - 0.05, maxX: boiR.x0 + 1.6, minZ: boiR.z0 + 2.7, maxZ: boiR.z0 + 4.5 })
    const v = level.valve
    kit.at(v.x, v.z, 0, -1)
    kit.cyl('rust', 0xa89c8c, 0.1, 2.6, 'x', 0, 1.15, 0.35, 12)
    kit.cyl('rust', 0xa89c8c, 0.085, 1.25, 'z', 0, 1.15, 0.95, 12)
    kit.cyl('rust', 0x9d958a, 0.06, 1.7, 'y', 1.05, 1.9, 0.3, 10)
    for (const sx of [-0.9, 0.9]) kit.torus('rust', 0x8f877b, 0.12, 0.03, 'x', sx, 1.15, 0.35, 14)
    kit.valve(0, 1.15, 1.45, 0.16, 0x8f2a1e)
    // the big wheel at the end of the jutting pipe
    valveWheel = new THREE.Group()
    valveWheel.position.set(v.x, 1.15, v.z - 1.62)
    const wheelMat = track(new THREE.MeshStandardMaterial({ map: tex.paintMetal, color: 0x9a2f1e, roughness: 0.5, metalness: 0.4 }), 'mat')
    const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.27, 0.032, 8, 24), 'geo'), wheelMat)
    rim.castShadow = true
    valveWheel.add(rim)
    for (let i = 0; i < 3; i++) {
      const spoke = new THREE.Mesh(track(new THREE.BoxGeometry(0.52, 0.035, 0.03), 'geo'), wheelMat)
      spoke.rotation.z = i * Math.PI / 3
      valveWheel.add(spoke)
    }
    const hub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 12), 'geo'), wheelMat)
    hub.rotation.x = Math.PI / 2
    valveWheel.add(hub)
    group.add(valveWheel)
    dripMat = track(new THREE.MeshPhysicalMaterial({ color: 0x050505, roughness: 0.15, clearcoat: 1, transparent: true, opacity: 0 }), 'mat')
    const stream = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.046, 1.12, 10), 'geo'), dripMat)
    stream.position.set(v.x, 0.57, v.z - 1.6)
    group.add(stream)
    colliders.push({ minX: v.x - 1.3, maxX: v.x + 1.3, minZ: v.z - 0.52, maxZ: v.z - 0.04 })
    colliders.push({ minX: v.x - 0.13, maxX: v.x + 0.13, minZ: v.z - 1.65, maxZ: v.z - 0.4 })
    addUse(valveRec, { x: v.x, z: v.z - 0.9, nx: 0, nz: -1 }, 1.3, 1.5, 1.15, 0.8)
    signPlane(signTexture(['SLUDGE VALVE'], { bg: '#8e1f18', ink: '#ece3d2', fs: 60 }), 1.3, 0.42, v.x, 2.42, v.z - 0.18, 0, -1)
    // floor main the vents blow from
    const vcx = vents[0] ? vents[0].x : (boiR.x0 + boiR.x1) / 2
    kit.at(0, 0, 0, 1)
    kit.cyl('rust', 0x9a8f80, 0.09, boiR.z1 - boiR.z0 - 0.6, 'z', vcx, 0.35, (boiR.z0 + boiR.z1) / 2, 12)
    for (const vn of vents) {
      kit.at(vn.x, vn.z, vn.dirX, vn.dirZ)
      kit.cyl('rust', 0x9d9385, 0.1, 0.16, 'z', 0, vn.y, -0.08, 12)
      kit.torus('rust', 0x6b4a2c, 0.11, 0.025, 'z', 0, vn.y, 0.01, 14)
      kit.at(0, 0, 0, 1)
      kit.cyl('rust', 0x8f877b, 0.035, vn.y - 0.3, 'y', vn.x, (vn.y + 0.35) / 2, vn.z, 8)
    }
    prop(kit, { type: 'drum', x: boiR.x1 - 1.5, z: boiR.z0 + 2.2, nx: -1, nz: 0, seed: rng() }, rng)
    prop(kit, { type: 'drum', x: boiR.x1 - 2.1, z: boiR.z0 + 2.9, nx: -1, nz: 0, seed: rng() }, rng)
    colliders.push({ minX: boiR.x1 - 2.4, maxX: boiR.x1 - 1.1, minZ: boiR.z0 + 1.7, maxZ: boiR.z0 + 3.3 })
    if (vents.length) {
      const PER = 46, n = vents.length * PER
      const pos = new Float32Array(n * 3), dir = new Float32Array(n * 3), seed = new Float32Array(n), vi = new Float32Array(n)
      vents.forEach((vn, i) => {
        for (let k = 0; k < PER; k++) {
          const j = i * PER + k
          pos.set([vn.x, vn.y, vn.z], j * 3); dir.set([vn.dirX, 0.05, vn.dirZ], j * 3); seed[j] = rng(); vi[j] = i
        }
      })
      const g = track(new THREE.BufferGeometry(), 'geo')
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aDir', new THREE.BufferAttribute(dir, 3))
      g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1)); g.setAttribute('aVent', new THREE.BufferAttribute(vi, 1))
      steamU = { uTime: { value: 0 }, uScale: { value: 400 }, uOn: { value: new Float32Array(STEAM_VENTS) }, uLit: { value: new Float32Array(STEAM_VENTS).fill(0.55) } }
      const pts = new THREE.Points(g, track(new THREE.ShaderMaterial({ ...SteamShader, uniforms: steamU, transparent: true, depthWrite: false }), 'mat'))
      pts.frustumCulled = false
      pts.renderOrder = 7
      group.add(pts)
    }
  }

  // ---------- Assembly Line: the belt that never stops, bottles everywhere ----------
  const asmR = rectW(roomOf('assembly'))
  const beltZ = (asmR.z0 + asmR.z1) / 2
  const beltX0 = asmR.x0 + 1.6, beltX1 = asmR.x1 - 1.6, beltMidX = (beltX0 + beltX1) / 2
  const beltItems = []
  let rollerInst = null, rollerAngle = 0, rollerPts = []
  {
    kit.at(0, 0, 0, 1)
    for (let x = beltX0; x <= beltX1; x += 2.2) {
      for (const s of [-1, 1]) kit.box('rust', 0x6d665b, 0.08, 0.85, 0.08, x, 0.42, beltZ + s * 0.46)
    }
    for (const s of [-1, 1]) kit.box('paint', 0x5f6a63, beltX1 - beltX0, 0.1, 0.06, beltMidX, 0.9, beltZ + s * 0.57)
    const beltMat = track(new THREE.MeshStandardMaterial({ color: 0x161514, roughness: 0.94 }), 'mat')
    const belt = new THREE.Mesh(track(new THREE.BoxGeometry(beltX1 - beltX0, 0.07, 1.06), 'geo'), beltMat)
    belt.position.set(beltMidX, 0.94, beltZ)
    belt.receiveShadow = true
    group.add(belt)
    { // rollers under the belt edge, turning
      const rGeo = track(new THREE.CylinderGeometry(0.07, 0.07, 1.18, 12), 'geo')
      rGeo.rotateX(Math.PI / 2)
      const rMat = track(new THREE.MeshStandardMaterial({ map: tex.rust, roughness: 0.5, metalness: 0.6 }), 'mat')
      for (let x = beltX0 + 0.3; x < beltX1; x += 0.55) rollerPts.push(x)
      rollerInst = new THREE.InstancedMesh(rGeo, rMat, rollerPts.length)
      rollerInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      group.add(rollerInst)
    }
    const crateMat2 = track(new THREE.MeshStandardMaterial({ map: tex.crate, roughness: 0.88 }), 'mat')
    const partMat = track(new THREE.MeshStandardMaterial({ color: 0x6a655c, roughness: 0.6, metalness: 0.4 }), 'mat')
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group()
      const kind = i % 3
      if (kind === 0) {
        const b = new THREE.Mesh(track(new THREE.BoxGeometry(0.44, 0.34, 0.44), 'geo'), crateMat2)
        b.position.y = 0.17; b.castShadow = true; g.add(b)
      } else if (kind === 1) {
        for (let k = 0; k < 3; k++) { const t = thermosMesh(rng); t.position.set((k - 1) * 0.17, 0, (k % 2) * 0.14 - 0.07); t.scale.setScalar(0.92); g.add(t) }
      } else {
        const b = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 0.26, 0.34), 'geo'), partMat)
        b.position.y = 0.13; b.castShadow = true; g.add(b)
        const c = new THREE.Mesh(track(new THREE.CylinderGeometry(0.09, 0.09, 0.3, 12), 'geo'), partMat)
        c.rotation.z = Math.PI / 2; c.position.y = 0.32; g.add(c)
      }
      const x = beltX0 + (i / 9) * (beltX1 - beltX0) + rng() * 1.5
      const z = beltZ + (rng() - 0.5) * 0.4
      g.position.set(x, 0.975, z)
      g.rotation.y = rng() * 3
      group.add(g)
      beltItems.push({ g, x, z })
    }
    // gantry frames + hanging shades over the belt
    const shadeMat = track(new THREE.MeshStandardMaterial({ color: 0x2f4a3a, roughness: 0.45, metalness: 0.5, side: THREE.DoubleSide }), 'mat')
    const glowDiscMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.45, 1.05) }), 'mat')
    for (const gx of [beltX0 + 1.2, beltMidX, beltX1 - 1.2]) {
      for (const s of [-1, 1]) kit.box('rust', 0x776e60, 0.09, 2.72, 0.09, gx, 1.36, beltZ + s * 0.98)
      kit.box('rust', 0x776e60, 0.09, 0.09, 2.05, gx, 2.7, beltZ)
      const shade = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.24, 0.2, 14, 1, true), 'geo'), shadeMat)
      shade.position.set(gx, 2.52, beltZ)
      group.add(shade)
      const disc = new THREE.Mesh(track(new THREE.CircleGeometry(0.17, 16), 'geo'), glowDiscMat)
      disc.rotation.x = Math.PI / 2
      disc.position.set(gx, 2.44, beltZ)
      group.add(disc)
      colliders.push({ minX: gx - 0.12, maxX: gx + 0.12, minZ: beltZ - 1.05, maxZ: beltZ - 0.88 })
      colliders.push({ minX: gx - 0.12, maxX: gx + 0.12, minZ: beltZ + 0.88, maxZ: beltZ + 1.05 })
    }
    signPlane(signTexture(['ASSEMBLY LINE'], { bg: '#26324a', ink: '#e9d9a0', fs: 54 }), 2.1, 0.62, beltMidX, 2.18, beltZ, 0, 1, { double: true })
    // side tables
    const tableAt = (x, z) => {
      kit.box('wood', 0x8f7e66, 3.0, 0.06, 0.85, x, 0.84, z)
      for (const sx of [-1.35, 1.35]) for (const sz of [-0.32, 0.32]) kit.box('rust', 0x6d665b, 0.06, 0.82, 0.06, x + sx, 0.41, z + sz)
      colliders.push({ minX: x - 1.5, maxX: x + 1.5, minZ: z - 0.45, maxZ: z + 0.45 })
      return { x, z }
    }
    const tables = [
      tableAt(asmR.x0 + 4.5, asmR.z0 + 0.55), tableAt(asmR.x0 + 9.5, asmR.z0 + 0.55), tableAt(asmR.x0 + 14.5, asmR.z0 + 0.55),
      tableAt(asmR.x0 + 7, asmR.z1 - 0.55), tableAt(asmR.x0 + 12, asmR.z1 - 0.55)
    ]
    // instanced bottle piles: on the tables, heaped at the belt ends, spilled along the walls
    const bottleGeo = track(mergeGeometries([
      (() => { const g2 = new THREE.CylinderGeometry(0.052, 0.056, 0.24, 10); g2.translate(0, 0.12, 0); return g2 })(),
      (() => { const g2 = new THREE.CylinderGeometry(0.028, 0.052, 0.05, 10); g2.translate(0, 0.26, 0); return g2 })(),
      (() => { const g2 = new THREE.CylinderGeometry(0.03, 0.03, 0.045, 10); g2.translate(0, 0.305, 0); return g2 })()
    ]), 'geo')
    const bottleMat = track(new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.55 }), 'mat')
    const bottlePts = []
    for (const t2 of tables) for (let i = 0; i < 10; i++) bottlePts.push({ x: t2.x + (rng() - 0.5) * 2.6, y: 0.87, z: t2.z + (rng() - 0.5) * 0.55 })
    for (const [cxp2, czp2] of [[beltX0 + 0.4, asmR.z0 + 1.2], [beltX1 - 0.4, asmR.z1 - 1.2], [asmR.x0 + 1.2, asmR.z1 - 1.4], [asmR.x1 - 1.2, asmR.z0 + 1.4]]) {
      for (let i = 0; i < 7; i++) bottlePts.push({ x: cxp2 + (rng() - 0.5) * 1.1, y: 0, z: czp2 + (rng() - 0.5) * 1.1 })
    }
    for (let i = 0; i < 8; i++) bottlePts.push({ x: genR.x0 + 2.4 + rng() * 2, y: 0, z: genR.z0 + 2 + rng() * 3 })
    const bottles = new THREE.InstancedMesh(bottleGeo, bottleMat, bottlePts.length)
    const bottleCols = [0xd8cfb8, 0xc96a3a, 0x5f8a8b, 0xb8a888, 0x9ab87a]
    bottlePts.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z)
      dummy.rotation.set(0, rng() * 6, 0)
      dummy.scale.setScalar(1)
      dummy.updateMatrix()
      bottles.setMatrixAt(i, dummy.matrix)
      bottles.setColorAt(i, new THREE.Color(bottleCols[(rng() * bottleCols.length) | 0]))
    })
    bottles.receiveShadow = true
    group.add(bottles)
  }

  // ---------- Sanctum: murals, the broken statue, candles, purpification ----------
  const sanR = rectW(roomOf('sanctum'))
  const flames = []
  let candleLight = null
  {
    const scx = (sanR.x0 + sanR.x1) / 2, scz = (sanR.z0 + sanR.z1) / 2
    signPlane(angelMural(), 2.3, 2.75, scx, 1.62, sanR.z0 + 0.06, 0, 1)
    signPlane(skeletonMural(), 2.0, 2.5, sanR.x1 - 0.06, 1.6, scz + 2.2, -1, 0)
    const statue = makeStatue()
    statue.position.set(scx + 1.1, 0, scz + 0.6)
    statue.rotation.y = -0.6
    group.add(statue)
    colliders.push({ minX: scx + 0.2, maxX: scx + 2.0, minZ: scz - 0.3, maxZ: scz + 1.5 })
    const bowlMat = track(new THREE.MeshStandardMaterial({ color: 0x3a352c, roughness: 0.5, metalness: 0.5 }), 'mat')
    const flameMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.05, 0.32) }), 'mat')
    for (const [fx, fz] of [[scx + 0.3, scz + 1.7], [scx + 1.8, scz + 1.9], [scx - 0.6, scz - 1.9], [scx - 2.4, sanR.z0 + 1.2]]) {
      const bowl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.17, 0.11, 0.1, 12), 'geo'), bowlMat)
      bowl.position.set(fx, 0.05, fz)
      group.add(bowl)
      const flame = new THREE.Mesh(track(new THREE.ConeGeometry(0.045, 0.17, 8), 'geo'), flameMat)
      flame.position.set(fx, 0.18, fz)
      group.add(flame)
      flames.push({ mesh: flame, phase: rng() * 9 })
    }
    candleLight = new THREE.PointLight(0xffa050, 2.0, 8.5, 2)
    candleLight.position.set(scx + 1.1, 0.85, scz + 1.6)
    group.add(candleLight)
    // NE corner: brick gone purple around something that came through it
    purpurPatch(sanR.x1 - 0.06, 1.35, sanR.z0 + 1.9, 2.1, 2.5, -1, 0, true)
  }

  // ---------- Base Gamma checkpoint: the one lit room that behaves ----------
  const bgR = rectW(roomOf('basegamma'))
  let camPivot = null, camLedMat = null, tvMat = null
  {
    const bcx = (bgR.x0 + bgR.x1) / 2, bcz = (bgR.z0 + bgR.z1) / 2
    const panelMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.65, 1.42, 1.0) }), 'mat')
    for (const [px2, pz2] of [[bcx - 5, bcz - 3], [bcx + 5, bcz - 3], [bcx - 5, bcz + 3], [bcx + 5, bcz + 3], [bcx, bcz]]) {
      const p = new THREE.Mesh(track(new THREE.PlaneGeometry(2.5, 1.25), 'geo'), panelMat)
      p.rotation.x = Math.PI / 2
      p.position.set(px2, WALL_H - 0.03, pz2)
      group.add(p)
    }
    kit.at(0, 0, 0, 1)
    roomItem(kit, { item: 'cabinet', x: bgR.x0, z: bcz - 2.2, nx: 1, nz: 0 }, rng, WALL_H)
    roomItem(kit, { item: 'sofa', x: bcx - 3.4, z: bgR.z1, nx: 0, nz: -1 }, rng, WALL_H)
    roomItem(kit, { item: 'desk', x: bgR.x1, z: bgR.z0 + 2.4, nx: -1, nz: 0 }, rng, WALL_H)
    roomItem(kit, { item: 'rack', x: bcx + 5.2, z: bgR.z1, nx: 0, nz: -1 }, rng, WALL_H)
    roomItem(kit, { item: 'rack', x: bcx + 8.4, z: bgR.z1, nx: 0, nz: -1 }, rng, WALL_H)
    colliders.push({ minX: bgR.x0 - 0.05, maxX: bgR.x0 + 0.75, minZ: bcz - 3.6, maxZ: bcz + 3.6 })
    colliders.push({ minX: bcx - 4.6, maxX: bcx - 2.2, minZ: bgR.z1 - 0.95, maxZ: bgR.z1 + 0.05 })
    colliders.push({ minX: bgR.x1 - 0.85, maxX: bgR.x1 + 0.05, minZ: bgR.z0 + 1.4, maxZ: bgR.z0 + 3.4 })
    colliders.push({ minX: bcx + 3.8, maxX: bcx + 9.8, minZ: bgR.z1 - 0.75, maxZ: bgR.z1 + 0.05 })
    // counter
    const counterX = bcx - 0.6, counterZ = bgR.z0 + 2.3
    kit.box('paint', 0x6d7a68, 3.5, 0.95, 0.72, counterX, 0.48, counterZ)
    kit.box('wood', 0x9a8768, 3.7, 0.06, 0.88, counterX, 0.99, counterZ)
    colliders.push({ minX: counterX - 1.8, maxX: counterX + 1.8, minZ: counterZ - 0.45, maxZ: counterZ + 0.45 })
    // TV, permanently on a channel that stopped broadcasting years ago
    tvMat = track(new THREE.MeshBasicMaterial({ map: track(tvTexture(), 'tex') }), 'mat')
    const tvFrame = new THREE.Mesh(track(new THREE.BoxGeometry(1.34, 0.92, 0.1), 'geo'),
      track(new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.6 }), 'mat'))
    tvFrame.position.set(bgR.x0 + 4.6, 1.75, bgR.z1 - 0.05)
    const tv = new THREE.Mesh(track(new THREE.PlaneGeometry(1.16, 0.78), 'geo'), tvMat)
    tv.position.set(bgR.x0 + 4.6, 1.75, bgR.z1 - 0.11); tv.rotation.y = Math.PI
    group.add(tvFrame, tv)
    colliders.push({ minX: bgR.x0 + 3.9, maxX: bgR.x0 + 5.3, minZ: bgR.z1 - 0.2, maxZ: bgR.z1 + 0.05 })
    // security camera that watches the door — and, slowly, everything else
    camPivot = new THREE.Group()
    camPivot.position.set(bgR.x0 + 0.4, WALL_H - 0.42, bgR.z0 + 0.4)
    const camRod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 8), 'geo'),
      track(new THREE.MeshStandardMaterial({ color: 0x55585a, roughness: 0.4, metalness: 0.6 }), 'mat'))
    camRod.position.y = 0.21
    const camBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.14, 0.22), 'geo'),
      track(new THREE.MeshStandardMaterial({ color: 0x8a8d88, roughness: 0.4, metalness: 0.5 }), 'mat'))
    camBody.position.set(0, -0.05, 0.08); camBody.castShadow = true
    const camLens = new THREE.Mesh(track(new THREE.CylinderGeometry(0.045, 0.055, 0.08, 12), 'geo'), camBody.material)
    camLens.rotation.x = Math.PI / 2; camLens.position.set(0, -0.05, 0.22)
    camLedMat = track(new THREE.MeshBasicMaterial({ color: 0x330000 }), 'mat')
    const camLed = new THREE.Mesh(track(new THREE.SphereGeometry(0.022, 8, 6), 'geo'), camLedMat)
    camLed.position.set(0.13, 0.0, 0.19)
    camPivot.add(camRod, camBody, camLens, camLed)
    group.add(camPivot)
    // finger-prick scanner arch on the elevator side of the checkpoint
    const chkDoor = roomOf('basegamma').doors.find((d) => d.i === 20)
    if (chkDoor) {
      const archMat = track(new THREE.MeshStandardMaterial({ map: tex.paintMetal, color: 0x9aa4a8, roughness: 0.45, metalness: 0.5 }), 'mat')
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 2.42, 0.16), 'geo'), archMat)
        post.position.set(chkDoor.x - 0.42, 1.21, chkDoor.z + s * 0.95)
        post.castShadow = true
        group.add(post)
        colliders.push({ minX: chkDoor.x - 0.5, maxX: chkDoor.x - 0.34, minZ: chkDoor.z + s * 0.95 - 0.09, maxZ: chkDoor.z + s * 0.95 + 0.09 })
      }
      const beamA = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 0.2, 2.06), 'geo'), archMat)
      beamA.position.set(chkDoor.x - 0.42, 2.5, chkDoor.z)
      group.add(beamA)
      const greenM = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 1.7, 0.5) }), 'mat')
      const redM = track(new THREE.MeshBasicMaterial({ color: 0x3d0d0a }), 'mat')
      for (const [zz, mm] of [[-0.35, greenM], [0.35, redM]]) {
        const bulb = new THREE.Mesh(track(new THREE.SphereGeometry(0.045, 10, 8), 'geo'), mm)
        bulb.position.set(chkDoor.x - 0.55, 2.5, chkDoor.z + zz)
        group.add(bulb)
      }
      signPlane(signTexture(['CHECKPOINT'], { bg: '#26324a', ink: '#e9d9a0', fs: 66 }), 1.35, 0.4, chkDoor.x - 0.44, 2.18, chkDoor.z, -1, 0)
    }
    // museum pedestal: the copy of Object 56, under glass, behind nothing
    const pedX = bcx - 5.4, pedZ = bgR.z0 + 2.6
    const ped = new THREE.Mesh(track(new THREE.BoxGeometry(0.58, 1.0, 0.58), 'geo'),
      track(new THREE.MeshStandardMaterial({ map: tex.wood, color: 0x6e5a40, roughness: 0.8 }), 'mat'))
    ped.position.set(pedX, 0.5, pedZ); ped.castShadow = true
    const glassM = track(new THREE.MeshPhysicalMaterial({ color: 0xcfe0e2, transparent: true, opacity: 0.16, roughness: 0.06, metalness: 0, depthWrite: false }), 'mat')
    const glass = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 0.42, 0.5), 'geo'), glassM)
    glass.position.set(pedX, 1.23, pedZ)
    const book = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.07, 0.48), 'geo'),
      track(new THREE.MeshStandardMaterial({ color: 0x6e3a2a, roughness: 0.75 }), 'mat'))
    book.position.set(pedX, 1.05, pedZ); book.rotation.y = 0.5
    const pages = new THREE.Mesh(track(new THREE.BoxGeometry(0.33, 0.045, 0.45), 'geo'),
      track(new THREE.MeshStandardMaterial({ color: 0xe2d7b8, roughness: 0.95 }), 'mat'))
    pages.position.set(pedX, 1.075, pedZ); pages.rotation.y = 0.5
    group.add(ped, glass, book, pages)
    colliders.push({ minX: pedX - 0.32, maxX: pedX + 0.32, minZ: pedZ - 0.32, maxZ: pedZ + 0.32 })
    signPlane(signTexture('BASE GAMMA', { bg: '#26324a', ink: '#e9d9a0', fs: 64 }), 2.3, 0.66, bcx, 2.5, bgR.z1 - 0.06, 0, -1)
    signPlane(signTexture(['FINGER PRICK', 'AT DESK'], { bg: '#d8d2c0', ink: '#8e1f18', fs: 56 }), 1.15, 0.55, bgR.x0 + 2.1, 1.95, bgR.z0 + 0.06, 0, 1)
    // kettle and mugs on the counter — someone is expected back any minute
    kit.at(0, 0, 0, 1)
    kit.cyl('paint', 0xb8b4a8, 0.09, 0.17, 'y', counterX - 1.3, 1.11, counterZ, 14)
    kit.cyl('matte', 0xd8d2c0, 0.035, 0.07, 'y', counterX - 0.9, 1.06, counterZ + 0.15, 10)
    kit.cyl('matte', 0xa84a3a, 0.035, 0.07, 'y', counterX - 0.75, 1.06, counterZ - 0.12, 10)
  }
  // elevator lobby bench + wayfinding; arrival stencil
  {
    const elR = rectW(roomOf('elevator'))
    const chkDoor = roomOf('basegamma').doors.find((d) => d.i === 20)
    kit.at(0, 0, 0, 1)
    if (chkDoor) {
      kit.box('wood', 0x8f7e66, 0.5, 0.07, 2.3, elR.x0 + 0.32, 0.46, chkDoor.z + 3.1)
      kit.box('rust', 0x6d665b, 0.44, 0.42, 0.08, elR.x0 + 0.32, 0.21, chkDoor.z + 2.25)
      kit.box('rust', 0x6d665b, 0.44, 0.42, 0.08, elR.x0 + 0.32, 0.21, chkDoor.z + 3.95)
      colliders.push({ minX: elR.x0 + 0.05, maxX: elR.x0 + 0.6, minZ: chkDoor.z + 1.9, maxZ: chkDoor.z + 4.3 })
      signPlane(signTexture(['TO ELEVATOR'], { bg: '#26324a', ink: '#e9d9a0', fs: 60 }), 1.3, 0.4, elR.x0 + 0.06, 2.25, chkDoor.z + 3.1, 1, 0)
    }
    // station name stencilled by the arrival door, on the nearest wall face
    let best = null, bd2 = Infinity
    for (const s of faceSpots) {
      const d2 = (s.x - level.spawnWorld.x) ** 2 + (s.z - level.spawnWorld.z) ** 2
      if (d2 < bd2) { bd2 = d2; best = s }
    }
    if (best) signPlane(signTexture(['ELECTRICAL', 'STATION'], { bg: '#3a352c', ink: '#d8cba0', fs: 58 }), 1.7, 0.75, best.x + best.nx * 0.05, 2.0, best.z + best.nz * 0.05, best.nx, best.nz)
  }
  // room name signs inside each doorway + MEG hotspot warnings
  {
    const names = { generator: 'GENERATOR HALL', boiler: 'BOILER ROOM', assembly: 'ASSEMBLY LINE', sanctum: 'SANCTUM', basegamma: 'BASE GAMMA' }
    const seen = new Set()
    for (const r of level.rooms) {
      if (!names[r.type]) continue
      const d = r.doors.find((dd) => !(r.type === 'basegamma' && dd.i === 20)) || r.doors[0]
      const k = `${d.axis}:${d.i},${d.j}`
      if (seen.has(k)) continue
      seen.add(k)
      const tx = -d.nz, tz = d.nx
      signPlane(signTexture(names[r.type], { bg: '#2c2620', ink: '#d8cba0', fs: 56 }), 1.6, 0.46,
        d.x + tx * 1.75 - d.nx * 0.2, 2.12, d.z + tz * 1.75 - d.nz * 0.2, -d.nx, -d.nz)
    }
    const warnTex = signTexture(['M.E.G. WARNING', 'HOTSPOT — KEEP WALKING'], { bg: '#c9a21c', ink: '#17130a', fs: 46 })
    for (const hs of level.hotspots) {
      const entry = level.cellCenter(hs.x0, (hs.z0 + hs.z1) >> 1)
      let best = null, bd3 = Infinity
      for (const s of faceSpots) {
        const d2 = (s.x - entry.x) ** 2 + (s.z - entry.z) ** 2
        if (d2 < bd3) { bd3 = d2; best = s }
      }
      if (best) signPlane(warnTex, 1.5, 0.68, best.x + best.nx * 0.05, 1.8, best.z + best.nz * 0.05, best.nx, best.nz)
    }
  }

  // ---------- sludge pools & plain puddles ----------
  const sludgeState = { valvePool: null, valveR: 0 }
  {
    const pools = level.sludgePools
    const mkPool = (p) => {
      const m = new THREE.Mesh(blobGeo, gooMat)
      m.position.set(p.x, 0.016, p.z)
      m.rotation.y = rng() * 3
      m.scale.set(p.r, 1, p.r * 0.82)
      m.receiveShadow = true
      group.add(m)
      return m
    }
    mkPool(pools[0]) // the boiler's big standing pool
    sludgeState.valvePool = mkPool(pools[1])
    sludgeState.valveR = pools[1].r
    sludgeState.valvePool.position.y = 0.02
    const rest = pools.slice(2)
    const inst = new THREE.InstancedMesh(blobGeo, gooMat, rest.length)
    rest.forEach((p, i) => {
      dummy.position.set(p.x, 0.012 + i * 0.0005, p.z)
      dummy.rotation.set(0, rng() * 6, 0)
      dummy.scale.set(p.r, 1, p.r * (0.6 + rng() * 0.5))
      dummy.updateMatrix()
      inst.setMatrixAt(i, dummy.matrix)
    })
    inst.receiveShadow = true
    group.add(inst)
    const pudMat = track(new THREE.MeshPhysicalMaterial({
      color: 0x232729, transparent: true, opacity: 0.82, roughness: 0.06, clearcoat: 1,
      bumpMap: tex.ripple, bumpScale: 0.4, envMapIntensity: 1.3, depthWrite: false
    }), 'mat')
    const puds = new THREE.InstancedMesh(blobGeo, pudMat, 22)
    for (let i = 0; i < 22; i++) {
      const c = level.reachableCells[(rng() * level.reachableCells.length) | 0]
      const cc = level.cellCenter(c.x, c.z)
      dummy.position.set(cc.x + (rng() - 0.5) * 2.4, 0.01 + i * 0.0004, cc.z + (rng() - 0.5) * 2.4)
      dummy.rotation.set(0, rng() * 6, 0)
      const s = 0.7 + rng() * 1.3
      dummy.scale.set(s, 1, s * (0.6 + rng() * 0.5))
      dummy.updateMatrix()
      puds.setMatrixAt(i, dummy.matrix)
    }
    puds.receiveShadow = true
    puds.renderOrder = 1
    group.add(puds)
  }

  // ---------- the unmarked door: a dead end, an octagonal room, one car ----------
  // Level 69's own entrance, exactly as its page tells it: an unmarked door in
  // a dead hall, a small octagonal room, and one small car of no recognisable
  // brand that could not have fitted through that door. Get in, and the car is
  // gone from Level 3 seven seconds after you pass out in it.
  if (level.carRoom) {
    const cr = level.carRoom
    const d = cr.door
    const c = cr.centre
    const car = cr.car
    const half = CELL / 2 - 0.14
    // the doorway is cut into bare concrete, not brick: the first thing wrong here
    const octaMat = track(new THREE.MeshStandardMaterial({
      map: tex.highwayWall.map, bumpMap: tex.highwayWall.bump, bumpScale: 0.4,
      color: 0x9d9a90, roughness: 0.96, metalness: 0.02
    }), 'mat')
    buildDoorway(d, { leaf: 'open', tint: 0x878c8a, mat: octaMat })
    addUse({ kind: 'carDoor', prompt: 'The <b>unmarked door</b>, standing open' }, d, 1.5, 2.42, 1.21)
    // four faces and four chamfers of the same concrete the highway is made of
    kit.at(c.x, c.z, 0, 1)
    for (const s of [-1, 1]) {
      kit.box('concreteBase', 0x9d9a90, half * 2, WALL_H, 0.05, 0, WALL_H / 2, s * (half - 0.03))
      kit.box('concreteBase', 0x9d9a90, 0.05, WALL_H, half * 2, s * (half - 0.03), WALL_H / 2, 0)
      for (const t of [-1, 1]) {
        kit.box('concreteBase', 0x9d9a90, 1.62, WALL_H, 0.05,
          s * (half - 0.36), WALL_H / 2, t * (half - 0.36), 0, Math.atan2(-s, -t), 0)
        // keep the player out of the cut corners
        const x0 = c.x + (s > 0 ? half - 0.92 : -half), x1 = c.x + (s > 0 ? half : -half + 0.92)
        const z0 = c.z + (t > 0 ? half - 0.92 : -half), z1 = c.z + (t > 0 ? half : -half + 0.92)
        colliders.push({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1) })
      }
    }
    // one bare bulb, still burning, and the flex it hangs from
    kit.cyl('matte', 0x24211d, 0.012, 0.3, 'y', 0, WALL_H - 0.17, 0, 6)
    kit.cyl('glow', 0xfff0cd, 0.062, 0.11, 'y', 0, WALL_H - 0.4, 0, 8)
    kit.box('matte', 0x1e1c19, 0.2, 0.09, 0.2, 0, WALL_H - 0.045, 0)
    const bulbLight = new THREE.PointLight(0xffeccb, 7.5, 6.5, 2)
    bulbLight.position.set(c.x, WALL_H - 0.5, c.z)
    group.add(bulbLight)
    // the bulb is a fixture too (it feeds litNear and the pooled lights) but it
    // owns no fluorescent tube instances, so tubeIdx stays null
    fixtures.push({
      x: c.x, z: c.z, y: WALL_H - 0.42, state: 'steady', zone: 'hall', value: 1,
      phase: rng() * 100, gated: false, base: ZONE_LIGHT.hall[0], tubeIdx: null, bulb: true
    })

    // the car: brandless, beige, parked broadside to the door
    const CL = car.len, CW = car.wid
    const paintCol = 0x8d8a7c
    kit.at(car.x, car.z, cr.tangent.x, cr.tangent.z)
    kit.box('paint', paintCol, CW, 0.4, CL, 0, 0.62, 0)                        // body
    kit.box('paint', paintCol, CW * 0.99, 0.2, CL * 0.97, 0, 0.4, 0)          // rocker
    kit.box('paint', paintCol, CW * 0.97, 0.26, CL * 0.94, 0, 0.92, 0)        // shoulder
    kit.box('goo', 0x08090b, CW * 0.82, 0.48, CL * 0.44, 0, 1.14, -0.12)      // glasshouse
    kit.box('paint', paintCol, CW * 0.78, 0.08, CL * 0.42, 0, 1.4, -0.12)     // roof
    kit.box('matte', 0x191a1b, CW * 0.7, 0.1, CL * 0.34, 0, 0.98, -0.12)      // dash shadow
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      kit.cyl('matte', 0x121213, 0.3, 0.2, 'x', sx * (CW / 2 - 0.04), 0.3, sz * CL * 0.31, 10)
      kit.box('matte', 0x1c1d1e, 0.34, 0.9, 0.34, sx * (CW / 2 - 0.14), 0.52, sz * CL * 0.31) // arch
    }
    for (const s of [-1, 1]) {
      kit.box('glow', 0xf4e9c8, 0.3, 0.13, 0.06, s * (CW / 2 - 0.32), 0.8, CL / 2 - 0.02) // headlight
      kit.box('glow', 0x7a1410, 0.26, 0.12, 0.06, s * (CW / 2 - 0.3), 0.8, -CL / 2 + 0.02) // tail light
      kit.box('paint', 0xb9b5a6, CW * 0.9, 0.1, 0.12, 0, 0.48, s * (CL / 2 - 0.03))       // bumper
      kit.box('paperM', 0xd8d4c4, 0.34, 0.11, 0.02, 0, 0.62, s * (CL / 2 + 0.02))         // blank plate
      kit.box('matte', 0x2a2b2c, 0.09, 0.09, 0.14, s * (CW / 2 + 0.06), 1.02, -CL * 0.1)  // mirror
    }
    // it has been parked here a while: oil under it, dust on the roof
    kit.box('goo', 0x000000, 1.5, 0.02, 1.1, 0, 0.012, 0.18, 0, 0.5, 0)
    kit.box('matte', 0x6a6355, CW * 0.7, 0.004, CL * 0.36, 0, 1.443, -0.12)
    // and the way in
    const ux = car.x + d.nx * 1.02, uz = car.z + d.nz * 1.02
    addUse({ kind: 'car', prompt: 'Get in the <b>car</b>' }, { x: ux, z: uz, nx: -d.nx, nz: -d.nz }, 2.7, 1.7, 0.8, 1.5)
  }

  // flush the kit: thousands of parts become a few sectioned meshes
  kit.flush(group, materials, track)
  let wheelInst = null
  if (wheels.length) {
    wheelInst = new THREE.InstancedMesh(track(flywheel(), 'geo'),
      track(new THREE.MeshStandardMaterial({ map: tex.rust, color: 0xb8ad9d, roughness: 0.6, metalness: 0.55 }), 'mat'), wheels.length)
    wheelInst.castShadow = wheelInst.receiveShadow = true
    group.add(wheelInst)
  }
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _Y = new THREE.Vector3(0, 1, 0), _Z = new THREE.Vector3(0, 0, 1)
  const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _m4 = new THREE.Matrix4()
  const setWheel = (i) => {
    const w = wheels[i]
    _q.setFromAxisAngle(_Y, w.rot).multiply(_q2.setFromAxisAngle(_Z, w.a))
    if (wheelInst) wheelInst.setMatrixAt(i, _m4.compose(_p.set(w.x, w.y, w.z), _q, _s.setScalar(w.r / 0.52)))
  }
  wheels.forEach((_, i) => setWheel(i))
  // deathmoths around the lamps (they were here before the station was)
  const MOTHS = 12
  const mothGeo = track(new THREE.BufferGeometry(), 'geo')
  mothGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.02, 0.05, 0.028, -0.03, 0.035, 0.022, 0.03, 0, 0, -0.02, -0.05, 0.028, -0.03, -0.035, 0.022, 0.03], 3))
  mothGeo.computeVertexNormals()
  const mothInst = new THREE.InstancedMesh(mothGeo,
    track(new THREE.MeshStandardMaterial({ color: 0x8c8378, roughness: 1, side: THREE.DoubleSide }), 'mat'), MOTHS)
  mothInst.frustumCulled = false
  group.add(mothInst)
  // ---------- quest state: valve -> pressure -> main breaker -> elevator ----------
  const state = { valveOpen: false, pressure: 0, breakerOn: false, powered: false }
  const playerEffect = { sanity: 0, steam: false, heat: 0, slow: 1 }
  const smiler = { active: false, dist: 999 } // nearest Hound, through the fields main.js reads
  const flickerObj = { active: false } // "the lights are wrong here" (hotspots)
  const eye = { x: level.spawnWorld.x, z: level.spawnWorld.z }
  let surgeT = 0, sparkT = 0, maimT = 0, hushT = 0, shockT = 0
  const elevatorR = rectW(roomOf('elevator'))

  // line of sight for pickup vetoes (crouch gates don't block sight: you can see under)
  function blocked(ax, az, bx, bz) {
    const rx = bx - ax, rz = bz - az
    for (const c of colliders) {
      if (c.crouchGate) continue
      // never veto by the box the eye or the target is standing in/on (desk-top pickups)
      if (ax >= c.minX && ax <= c.maxX && az >= c.minZ && az <= c.maxZ) continue
      if (bx >= c.minX && bx <= c.maxX && bz >= c.minZ && bz <= c.maxZ) continue
      let tmin = 0.03, tmax = 0.97
      if (Math.abs(rx) < 1e-9) { if (ax < c.minX || ax > c.maxX) continue }
      else {
        let t1 = (c.minX - ax) / rx, t2 = (c.maxX - ax) / rx
        if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt }
        tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2)
        if (tmin > tmax) continue
      }
      if (Math.abs(rz) < 1e-9) { if (az < c.minZ || az > c.maxZ) continue }
      else {
        let t1 = (c.minZ - az) / rz, t2 = (c.maxZ - az) / rz
        if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt }
        tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2)
        if (tmin > tmax) continue
      }
      return true
    }
    return false
  }
  const canReach = (rec) => !!rec.kind || !blocked(eye.x, eye.z, rec.x, rec.z)

  // ---------- electrified pools: snapped live wires breathing into the sludge ----------
  const electrified = []
  {
    const chosen = []
    const cand = level.sludgePools.map((p, i) => ({ p, i })).filter((c) => c.i !== 1).sort((a, b) => b.p.r - a.p.r)
    for (const c of cand) {
      if (chosen.length >= 4) break
      if (chosen.some((o) => Math.hypot(o.p.x - c.p.x, o.p.z - c.p.z) < 13)) continue
      chosen.push(c)
    }
    const wireMat = track(new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.85 }), 'mat')
    const jboxMat = track(new THREE.MeshStandardMaterial({ map: tex.paintMetal, color: 0x77726a, roughness: 0.55, metalness: 0.55 }), 'mat')
    const nearestWall = (px, pz) => {
      let best = null, bd = 1e9
      for (let xi = 0; xi <= W; xi++) for (let z = 0; z < H; z++) {
        if (!level.vWall[xi][z]) continue
        const cx = xi * CELL, cz = Math.max(z * CELL, Math.min((z + 1) * CELL, pz))
        const d = Math.hypot(cx - px, cz - pz)
        if (d < bd) { bd = d; best = { x: cx, z: cz } }
      }
      for (let x = 0; x < W; x++) for (let zi = 0; zi <= H; zi++) {
        if (!level.hWall[x][zi]) continue
        const cz = zi * CELL, cx = Math.max(x * CELL, Math.min((x + 1) * CELL, px))
        const d = Math.hypot(cx - px, cz - pz)
        if (d < bd) { bd = d; best = { x: cx, z: cz } }
      }
      return bd < 7 ? best : null
    }
    const hangCable = (from, to, sag) => {
      const m1 = from.clone().lerp(to, 0.35); m1.y -= sag
      const m2 = from.clone().lerp(to, 0.72); m2.y -= sag * 0.45
      const curve = new THREE.CatmullRomCurve3([from.clone(), m1, m2, to.clone()])
      const m = new THREE.Mesh(track(new THREE.TubeGeometry(curve, 22, 0.021, 6), 'geo'), wireMat)
      m.castShadow = true
      group.add(m)
    }
    for (const { p } of chosen) {
      const tip = new THREE.Vector3(p.x + (rng() - 0.5) * p.r * 0.5, 0.3, p.z + (rng() - 0.5) * p.r * 0.5)
      const wallPt = nearestWall(p.x, p.z)
      let mountP
      if (wallPt) {
        const nx2 = p.x - wallPt.x, nz2 = p.z - wallPt.z
        const nl = Math.hypot(nx2, nz2) || 1
        mountP = new THREE.Vector3(wallPt.x + nx2 / nl * 0.17, WALL_H - 0.55, wallPt.z + nz2 / nl * 0.17)
        const jbox = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.32, 0.13), 'geo'), jboxMat)
        jbox.position.copy(mountP)
        jbox.rotation.y = Math.atan2(nx2 / nl, nz2 / nl)
        jbox.castShadow = true
        group.add(jbox)
      } else {
        mountP = new THREE.Vector3(tip.x, WALL_H - 0.06, tip.z)
        const conduit = new THREE.Mesh(track(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 8), 'geo'), jboxMat)
        conduit.position.set(tip.x, WALL_H - 0.2, tip.z)
        group.add(conduit)
      }
      hangCable(mountP, tip, 0.5)
      // the other conductor of the snapped pair, dead, hanging shorter beside it
      const stubEnd = mountP.clone()
      stubEnd.y -= 0.8 + rng() * 0.4
      stubEnd.x += (rng() - 0.5) * 0.3; stubEnd.z += (rng() - 0.5) * 0.3
      hangCable(mountP, stubEnd, 0.12)
      // frayed copper strands at the live tip
      const tipMat = track(new THREE.MeshStandardMaterial({ color: 0x9a7440, roughness: 0.35, metalness: 0.85, emissive: 0x88bbff, emissiveIntensity: 0.06 }), 'mat')
      for (let i = 0; i < 3; i++) {
        const sMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.004, 0.002, 0.16, 5), 'geo'), tipMat)
        const a = rng() * 6.28
        sMesh.position.set(tip.x + Math.cos(a) * 0.045, tip.y - 0.06, tip.z + Math.sin(a) * 0.045)
        sMesh.rotation.set(Math.sin(a) * 0.7, 0, Math.cos(a) * 0.7)
        group.add(sMesh)
      }
      // spark particles + arc line + strobe light
      const SN = 48
      const sPos = new Float32Array(SN * 3).fill(-10)
      const sGeo = track(new THREE.BufferGeometry(), 'geo')
      sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3))
      const sMat = track(new THREE.PointsMaterial({ color: 0xffc873, size: 0.045, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }), 'mat')
      const sparks = new THREE.Points(sGeo, sMat)
      sparks.frustumCulled = false
      sparks.renderOrder = 8
      group.add(sparks)
      const lGeo = track(new THREE.BufferGeometry(), 'geo')
      lGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18), 3))
      const lMat = track(new THREE.LineBasicMaterial({ color: 0xa8d4ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), 'mat')
      const arc = new THREE.Line(lGeo, lMat)
      arc.frustumCulled = false
      arc.renderOrder = 8
      group.add(arc)
      const bolt = new THREE.PointLight(0xbfd9ff, 0, 8.5, 1.8)
      bolt.position.set(tip.x, 0.55, tip.z)
      group.add(bolt)
      electrified.push({
        pool: p, tip, phase: 'quiet', phaseT: 0.8 + rng() * 3.5, burstT: 0, evT: 0, shockCd: 0, arcLife: 0,
        posAttr: sGeo.attributes.position, vel: new Float32Array(SN * 3), life: new Float32Array(SN),
        lineGeo: lGeo, lineMat: lMat, light: bolt, tipMat
      })
    }
  }
  function spawnSparks(ep, count, power) {
    const pos = ep.posAttr.array
    for (let n = 0; n < count; n++) {
      let idx = -1
      for (let j = 0; j < ep.life.length; j++) if (ep.life[j] <= 0) { idx = j; break }
      if (idx < 0) break
      ep.life[idx] = 0.16 + Math.random() * 0.3
      const k = idx * 3
      pos[k] = ep.tip.x; pos[k + 1] = ep.tip.y; pos[k + 2] = ep.tip.z
      const a = Math.random() * 6.283, sp = (0.5 + Math.random() * 1.9) * power
      ep.vel[k] = Math.cos(a) * sp
      ep.vel[k + 1] = (Math.random() * 1.5 - 0.35) * power
      ep.vel[k + 2] = Math.sin(a) * sp
    }
    ep.posAttr.needsUpdate = true
    const lp = ep.lineGeo.attributes.position.array
    const hx = ep.tip.x + (Math.random() - 0.5) * 0.55, hz = ep.tip.z + (Math.random() - 0.5) * 0.55
    for (let i = 0; i < 6; i++) {
      const f = i / 5, jag = i > 0 && i < 5
      lp[i * 3] = ep.tip.x + (hx - ep.tip.x) * f + (jag ? (Math.random() - 0.5) * 0.15 : 0)
      lp[i * 3 + 1] = ep.tip.y + (0.03 - ep.tip.y) * f
      lp[i * 3 + 2] = ep.tip.z + (hz - ep.tip.z) * f + (jag ? (Math.random() - 0.5) * 0.15 : 0)
    }
    ep.lineGeo.attributes.position.needsUpdate = true
    ep.arcLife = 0.09
  }

  // ---------- pickups: the station restocks itself (abundance anomaly) ----------
  const pickups = [], crates = []
  const ringMat = track(new THREE.MeshBasicMaterial({ color: 0xffdf8a, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), 'mat')
  const ringGeo = track(new THREE.RingGeometry(0.16, 0.21, 24), 'geo')
  const noteGeo = track(new THREE.PlaneGeometry(0.3, 0.42), 'geo')
  const noteMat = track(new THREE.MeshStandardMaterial({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide }), 'mat')
  const crateMatP = track(new THREE.MeshStandardMaterial({ map: tex.crate, roughness: 0.88 }), 'mat')
  const crateDarkP = track(new THREE.MeshStandardMaterial({ color: 0x17110a, roughness: 1 }), 'mat')
  const crateGeoP = [new THREE.BoxGeometry(0.62, 0.46, 0.62), new THREE.BoxGeometry(0.56, 0.02, 0.56), new THREE.BoxGeometry(0.67, 0.06, 0.67)].map((g) => track(g, 'geo'))
  const PROP = { almond: () => thermosMesh(rng), energy: energyBarMesh, battery: batteryMesh, flashlight: flashlightPropMesh, firesalt: firesaltMesh }
  function addPickup(type, x, y, z, noteId = null) {
    let mesh
    if (type === 'note') {
      mesh = new THREE.Group()
      const p = new THREE.Mesh(noteGeo, noteMat)
      p.rotation.set(-Math.PI / 2, 0, rng() * 3); p.position.y = 0.024
      mesh.add(p)
    } else if (type === 'crate') {
      mesh = new THREE.Group()
      const body = new THREE.Mesh(crateGeoP[0], crateMatP); body.position.y = 0.23; body.castShadow = body.receiveShadow = true
      const inner = new THREE.Mesh(crateGeoP[1], crateDarkP); inner.position.y = 0.455
      const lidPivot = new THREE.Group(); lidPivot.position.set(0, 0.49, -0.3)
      const lid = new THREE.Mesh(crateGeoP[2], crateMatP); lid.position.z = 0.3; lid.castShadow = true
      lidPivot.add(lid); mesh.add(body, inner, lidPivot)
      mesh.userData.lidPivot = lidPivot
      mesh.rotation.y = rng() * 6.28
    } else { mesh = PROP[type](); mesh.rotation.y = rng() * 6.28 }
    mesh.position.set(x, y, z)
    const rec = { type, mesh, x, z, baseY: y, phase: rng() * 10, taken: false, spin: type !== 'note' && type !== 'crate', noteId, opened: type === 'crate' ? false : undefined }
    if (type === 'crate') crates.push(rec)
    const ring = rec.ring = new THREE.Mesh(ringGeo, ringMat)
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, y + 0.035, z); ring.renderOrder = 5
    mesh.userData.pickup = rec
    group.add(mesh, ring)
    pickups.push(rec)
    return rec
  }
  const F = 0.32 // floating loot height
  // notes, in the order a wanderer finds them
  addPickup('note', level.spawnWorld.x + 1.2, 0.03, level.spawnWorld.z + 1.2, 'l3-arrival')
  addPickup('note', genR.x0 + 2.6, 0.03, genR.z1 - 2.2, 'l3-generator')
  addPickup('note', boiR.x1 - 2.2, 0.03, boiR.z0 + 2.2, 'l3-boiler')
  addPickup('note', asmR.x0 + 4.5, 0.9, asmR.z0 + 0.55, 'l3-assembly')
  {
    const bcx = (bgR.x0 + bgR.x1) / 2
    addPickup('note', bcx - 0.6, 1.05, bgR.z0 + 2.3, 'l3-basegamma')
    addPickup('note', bcx - 4.6, 0.03, bgR.z0 + 2.9, 'cookbook')
    addPickup('note', (sanR.x0 + sanR.x1) / 2 - 1.4, 0.03, (sanR.z0 + sanR.z1) / 2 + 1.6, 'l3-sanctum')
  }
  {
    const pv = level.vistas.find((v) => v.kind === 'purpified')
    if (pv) { const cc = level.cellCenter(pv.cell.x, pv.cell.z); addPickup('note', cc.x, 0.03, cc.z, 'l3-purpified') }
    const sv = level.vistas.find((v) => v.kind === 'statue')
    if (sv) { const cc = level.cellCenter(sv.cell.x, sv.cell.z); addPickup('note', cc.x + 1, 0.03, cc.z, 'l3-bars') }
    const hs = level.hotspots[0]
    if (hs) { const cc = level.cellCenter(hs.x0, (hs.z0 + hs.z1) >> 1); addPickup('note', cc.x, 0.03, cc.z, 'l3-hotspot') }
    const chk = roomOf('basegamma').doors.find((d) => d.i === 20)
    if (chk) addPickup('note', chk.x + 1.4, 0.03, chk.z + 1.7, 'l3-hounds')
  }
  // loose supplies — this level is the M.E.G.'s farm; it shows
  addPickup('almond', genR.x0 + 3.4, F, genR.z0 + 4.4)
  addPickup('almond', genR.x1 - 2.6, F, genR.z1 - 4.2)
  addPickup('almond', asmR.x0 + 2.2, F, asmR.z1 - 1.2)
  addPickup('almond', asmR.x1 - 2.4, F, asmR.z0 + 1.3)
  addPickup('almond', boiR.x0 + 2.2, F, boiR.z1 - 1.6)
  addPickup('almond', (bgR.x0 + bgR.x1) / 2 + 2.4, F, (bgR.z0 + bgR.z1) / 2)
  addPickup('energy', genR.x0 + 5.4, F, genR.z0 + 8.4)
  addPickup('energy', asmR.x0 + 9.5, 1.2, asmR.z0 + 0.55)
  addPickup('battery', genR.x1 - 4.4, F, genR.z0 + 6.4)
  addPickup('battery', (bgR.x0 + bgR.x1) / 2 - 6.4, F, bgR.z1 - 2.4)
  addPickup('firesalt', genR.x0 + 4.4, F, genR.z1 - 6.2, 'l3-firesalt')
  addPickup('firesalt', genR.x1 - 3.2, F, genR.z0 + 12.4)
  addPickup('firesalt', level.valve.x + 1.9, F, level.valve.z - 2.1)
  addPickup('flashlight', (bgR.x0 + bgR.x1) / 2 - 1.6, 1.35, bgR.z0 + 2.3)
  // crates along the route (loot rolled in main.js)
  addPickup('crate', genR.x1 - 2.2, 0, genR.z0 + 2.2)
  addPickup('crate', boiR.x0 + 2.2, 0, boiR.z1 - 1.8)
  addPickup('crate', asmR.x0 + 1.3, 0, asmR.z1 - 1.4)
  addPickup('crate', bgR.x0 + 1.8, 0, bgR.z1 - 1.8)
  addPickup('crate', sanR.x0 + 1.6, 0, sanR.z0 + 1.6)
  addPickup('crate', elevatorR.x0 + 1.6, 0, elevatorR.z1 - 1.8)
  for (let i = 0; i < 4; i++) {
    const c = level.reachableCells[(rng() * level.reachableCells.length) | 0]
    if (level.dist[c.z * W + c.x] < 10 || level.roomTypeAtCell(c.x, c.z)) { i--; continue }
    const cc = level.cellCenter(c.x, c.z)
    addPickup('crate', cc.x + (rng() < 0.5 ? -1.3 : 1.3), 0, cc.z + (rng() < 0.5 ? -1.3 : 1.3))
  }

  // ---------- fixtures helpers ----------
  const _tc = new THREE.Color()
  function fixtureValue(f, t) {
    const phase = f.phase || 0
    if (f.zone === 'elevator' && !state.powered) return 0
    if (f.state === 'dead') return f.zone === 'elevator' && state.powered ? 0.8 : 0
    if (f.state === 'steady') return 0.97 + 0.03 * Math.sin(t * 3.1 + phase)
    if (surgeT > 0) return 1.15 // the breaker throws, everything strikes at once
    const n = Math.sin(Math.floor(t * 18) + phase * 39.7) * 43758.5453
    const r = n - Math.floor(n)
    return r < 0.14 ? 0.05 : r < 0.3 ? 0.35 : 0.85
  }
  function nearestOnFixture(px, pz) {
    let best = null, bd = Infinity
    for (const f of fixtures) {
      const d2 = (f.x - px) ** 2 + (f.z - pz) ** 2
      if (d2 < bd) { bd = d2; best = f }
    }
    return best ? { fixture: best, dist: Math.sqrt(bd) } : null
  }
  function litNear(px, pz) {
    const n = nearestOnFixture(px, pz)
    return n && n.dist < 14 ? n.fixture.value : 0
  }
  const inSafe = (x, z) => {
    const c = cellOf(x, z)
    return level.roomTypeAtCell(c.x, c.z) === 'basegamma'
  }
  function gazeIntensity(camPos, camDir) {
    let g = 0
    const targets = [...purpurLights]
    if (candleLight) targets.push(candleLight)
    for (const L of targets) {
      const dx = L.position.x - camPos.x, dy = L.position.y - camPos.y, dz = L.position.z - camPos.z
      const d = Math.hypot(dx, dy, dz)
      if (d < 0.5 || d > 9) continue
      const dot = (dx * camDir.x + dy * camDir.y + dz * camDir.z) / d
      if (dot > 0.9) g = Math.max(g, (dot - 0.9) * 10 * (1 - d / 9))
    }
    return Math.min(1, g)
  }
  const crossedExit = (px, pz) => state.powered && elevatorState.open > 0.7 &&
    pz > ex.z + 0.25 && pz < ex.z + ex.depth + 1 && Math.abs(px - ex.x) < ex.width / 2
  function exitProximity(px, pz) {
    const d = Math.hypot(px - ex.x, pz - (ex.z - 0.8))
    return Math.max(0, Math.min(1, 1 - d / 16))
  }

  // ---------- Hounds: they plan. BFS over the cell graph, ears first ----------
  function edgeKey(x, z, n) {
    return n.x === x + 1 ? `v:${x + 1},${z}` : n.x === x - 1 ? `v:${x},${z}` : n.z === z + 1 ? `h:${x},${z + 1}` : `h:${x},${z}`
  }
  function houndPassable(x, z, n) {
    if (level.crawlKeys.has(edgeKey(x, z, n))) return false // too big for the ducts
    if (level.roomTypeAtCell(n.x, n.z) === 'basegamma') return false // Gamma's doors stay shut
    return true
  }
  function bfsField(tx, tz) {
    const f = new Int32Array(W * H).fill(-1)
    const q = [tz * W + tx]
    f[tz * W + tx] = 0
    for (let qi = 0; qi < q.length; qi++) {
      const c = q[qi], cx = c % W, cz = (c / W) | 0
      for (const n of level.neighborsOpen(cx, cz)) {
        if (!houndPassable(cx, cz, n)) continue
        const ni = n.z * W + n.x
        if (f[ni] < 0) { f[ni] = f[c] + 1; q.push(ni) }
      }
    }
    return f
  }
  function pathTo(field, sx, sz) {
    const path = []
    let x = sx, z = sz, guard = 0
    while (field[z * W + x] > 0 && guard++ < 500) {
      const cur = field[z * W + x]
      let stepped = false
      for (const n of level.neighborsOpen(x, z)) {
        if (field[n.z * W + n.x] === cur - 1 && houndPassable(x, z, n)) {
          path.push({ ...n }); x = n.x; z = n.z; stepped = true; break
        }
      }
      if (!stepped) break
    }
    return path
  }
  const packAlert = (x, z, tx, tz) => {
    for (const h of hounds) {
      if (h.state !== 'hunt' && Math.hypot(h.x - x, h.z - z) < 30) {
        h.lastKnown = { x: tx, z: tz }; h.lastStimT = perfNow; h.state = 'stalk'; h.repathT = 0
      }
    }
  }
  let perfNow = 0
  const hounds = []
  {
    const spots = []
    const cands = level.junctions.filter((c) => level.dist[c.z * W + c.x] > 34).sort(() => rng() - 0.5)
    for (const c of cands) {
      if (spots.length >= 3) break
      if (spots.some((s) => Math.abs(s.x - c.x) + Math.abs(s.z - c.z) < 11)) continue
      spots.push(c)
    }
    let guard = 0
    while (spots.length < 3 && guard++ < 300) {
      const c = level.reachableCells[(rng() * level.reachableCells.length) | 0]
      if (level.dist[c.z * W + c.x] < 28 || level.roomTypeAtCell(c.x, c.z)) continue
      if (spots.some((s) => Math.abs(s.x - c.x) + Math.abs(s.z - c.z) < 8)) continue
      spots.push(c)
    }
    for (const c of spots) {
      const cc = level.cellCenter(c.x, c.z)
      const mesh = makeHound(houndSkin, houndDark)
      mesh.position.set(cc.x, 0, cc.z)
      group.add(mesh)
      hounds.push({
        mesh, parts: mesh.userData.parts, x: cc.x, z: cc.z, yaw: rng() * 6.28,
        cx: c.x, cz: c.z, state: 'lurk', path: [], pathI: 0, repathT: rng() * 2,
        lastKnown: null, lastStimT: -99, barkT: 4 + rng() * 6, barkAnim: 0,
        cooldown: 0, pauseT: 0, wanderT: 0, phase: rng() * 9, woke: false
      })
    }
  }
  function setHoundPath(h, tx, tz) {
    const field = bfsField(tx, tz)
    h.path = pathTo(field, h.cx, h.cz)
    h.pathI = 0
  }
  function updateHound(h, dt, px, pz, gait, hearR, safe, t) {
    const distP = Math.hypot(px - h.x, pz - h.z)
    const pc = cellOf(px, pz)
    const heard = !safe && distP < hearR
    const seen = !safe && distP < 10 && !blocked(h.x, h.z, px, pz)
    if (heard || seen) { h.lastKnown = { x: pc.x, z: pc.z }; h.lastStimT = t; h.woke = true }
    if (safe && h.state !== 'lurk') { h.state = 'lurk'; h.path = []; events.push({ type: 'houndLost', safe: true, dist: distP }) }
    if ((heard || seen) && h.state === 'lurk') {
      h.state = 'stalk'; h.repathT = 0
      events.push({ type: 'houndWake', dist: distP, x: h.x, z: h.z })
    }
    if (seen && h.state === 'stalk') {
      h.state = 'hunt'; h.barkT = 5 + rng() * 5
      events.push({ type: 'houndBark', dist: distP, x: h.x, z: h.z })
      packAlert(h.x, h.z, pc.x, pc.z)
    }
    if (h.state === 'hunt') {
      const deadEnd = level.neighborsOpen(pc.x, pc.z).length <= 1
      h.barkT -= dt * (deadEnd ? 2.2 : 1) // they talk faster near your wrong turns
      if (h.barkT <= 0) {
        h.barkT = 6 + rng() * 7; h.barkAnim = 0.7
        events.push({ type: 'houndBark', dist: distP, x: h.x, z: h.z })
        packAlert(h.x, h.z, pc.x, pc.z)
      }
      if (t - h.lastStimT > 6) { h.state = 'stalk'; events.push({ type: 'houndLost', safe: false, dist: distP }) }
    } else if (h.state === 'stalk' && t - h.lastStimT > 9) {
      h.state = 'lurk'; h.path = []
    }
    // maiming: slow, thorough, and it works on limbs and vocal cords
    h.cooldown -= dt
    if (distP < 1.15 && h.cooldown <= 0 && !safe) {
      h.cooldown = 6; h.pauseT = 1.4; maimT = 2.4
      events.push({ type: 'houndHit', dist: distP, x: h.x, z: h.z })
    }
    // steering
    let speed = 0
    const target = h.state === 'hunt' ? (h.lastKnown || pc) : h.state === 'stalk' ? h.lastKnown : null
    if (h.pauseT > 0) h.pauseT -= dt
    else if (target) {
      h.repathT -= dt
      const interval = h.state === 'hunt' ? 0.45 : 1.2
      if (h.repathT <= 0 || h.cx === target.x && h.cz === target.z) {
        h.repathT = interval
        setHoundPath(h, target.x, target.z)
      }
      speed = h.state === 'hunt' ? 4.0 : 2.3
    } else { // lurk: wander the near halls, nose down
      h.wanderT -= dt
      if (h.pathI >= h.path.length && h.wanderT <= 0) {
        h.wanderT = 3 + rng() * 4
        const ns = level.neighborsOpen(h.cx, h.cz).filter((n) => houndPassable(h.cx, h.cz, n))
        if (ns.length) { const n = ns[(rng() * ns.length) | 0]; h.path = [n]; h.pathI = 0 }
      }
      speed = 0.7
    }
    for (const p of level.sludgePools) if (Math.hypot(h.x - p.x, h.z - p.z) < p.r * 0.85) { speed *= 0.55; break }
    if (speed > 0 && h.pathI < h.path.length) {
      const wp = level.cellCenter(h.path[h.pathI].x, h.path[h.pathI].z)
      const dx = wp.x - h.x, dz = wp.z - h.z, d = Math.hypot(dx, dz)
      if (d < 0.35) { h.cx = h.path[h.pathI].x; h.cz = h.path[h.pathI].z; h.pathI++ }
      else {
        h.x += (dx / d) * speed * dt; h.z += (dz / d) * speed * dt
        const want = Math.atan2(dx, dz)
        let dy = want - h.yaw
        while (dy > Math.PI) dy -= 2 * Math.PI
        while (dy < -Math.PI) dy += 2 * Math.PI
        h.yaw += dy * Math.min(1, dt * 6)
        const c2 = cellOf(h.x, h.z)
        if (c2.x !== h.cx || c2.z !== h.cz) { h.cx = c2.x; h.cz = c2.z }
      }
    }
    h.phase += dt * (1 + speed * 1.7)
    h.barkAnim -= dt
    const P = h.parts
    const swing = Math.min(1, speed / 2) * 0.55
    for (const L of P.legs) {
      const ph = h.phase + (L.front ? 0 : Math.PI) + (L.side > 0 ? 0 : Math.PI)
      L.pivot.rotation.x = Math.sin(ph) * swing
    }
    P.body.position.y = 0.8 + Math.abs(Math.sin(h.phase)) * 0.03 * Math.min(1, speed)
    P.head.rotation.x = h.state === 'hunt' ? 0.38 : h.state === 'stalk' ? 0.22 : 0.08
    P.jaw.rotation.x = h.barkAnim > 0 ? 0.45 + 0.25 * Math.sin(t * 40) : h.state === 'hunt' ? 0.16 : 0.03
    h.mesh.position.set(h.x, 0, h.z)
    h.mesh.rotation.y = h.yaw
  }
  // section culling for the merged kit meshes (they sit at the origin, world-baked)
  const kitMeshes = []
  group.traverse((o) => { if (o.isMesh && o.matrixAutoUpdate === false) kitMeshes.push(o) })
  let cullT = 0
  function cullKit(px, pz) {
    for (const m of kitMeshes) {
      const g = m.geometry
      if (!g.boundingSphere) g.computeBoundingSphere()
      const s = g.boundingSphere
      const d = Math.hypot(s.center.x - px, s.center.z - pz)
      m.visible = d < 54 + s.radius
    }
  }
  cullKit(level.spawnWorld.x, level.spawnWorld.z)
  if (tvMat?.map) { tvMat.map.wrapS = tvMat.map.wrapT = THREE.RepeatWrapping }
  // ---------- interaction: the power chain ----------
  function interact(rec) {
    if (rec.kind === 'back') { events.push({ type: 'back' }); return }
    if (rec.kind === 'carDoor') { events.push({ type: 'carDoor' }); return }
    if (rec.kind === 'car') { events.push({ type: 'toLevel69' }); return }
    if (rec.kind === 'valve') {
      if (state.valveOpen) return
      state.valveOpen = true; valveSpinVel = 8
      valveRec.disabled = true; valveRec.prompt = 'The <b>valve</b> is open'
      events.push({ type: 'valveOpen' })
      return
    }
    if (rec.kind === 'breaker') {
      if (state.breakerOn) return
      const dist = Math.hypot(eye.x - bp.x, eye.z - bp.z)
      if (!state.valveOpen) { sparkT = 0.9; events.push({ type: 'breakerDead', dist }); return }
      if (state.pressure < 1) { sparkT = 0.55; events.push({ type: 'breakerWeak', dist, pressure: state.pressure }); return }
      state.breakerOn = true; state.powered = true
      breakerRec.disabled = true; breakerRec.prompt = 'The <b>MAIN BREAKER</b> is on'
      elevatorState.opening = true; surgeT = 1.6; sparkT = 0.35
      events.push({ type: 'breakerOn', dist })
      events.push({ type: 'elevatorPower', dist: Math.hypot(eye.x - ex.x, eye.z - ex.z) })
      return
    }
    if (rec.kind === 'elevator') {
      const dist = Math.hypot(eye.x - ex.x, eye.z - ex.z)
      if (!state.powered) { events.push({ type: 'elevatorDead', dist }); return }
      if (elevatorState.open < 0.7) elevatorState.opening = true
      events.push({ type: 'elevatorCall', dist })
    }
  }

  // ---------- animation & simulation ----------
  let lastRoom = null, wasHotspot = false, hotspotAmbT = 0, sludgeEvT = 0
  let poolT = 0, machineryT = 0, elevatorFreed = false, pressureAnnounced = false
  let camYaw = Math.PI / 4
  const BELT_SPEED = 0.5
  function update(dt, t, px, pz, camPos, opts = {}) {
    perfNow = t
    const live = !!opts.playing
    eye.x = px; eye.z = pz
    const pc = cellOf(px, pz)
    const roomHere = level.roomTypeAtCell(pc.x, pc.z)
    const safe = roomHere === 'basegamma'
    if (live && roomHere && roomHere !== lastRoom) events.push({ type: 'roomEnter', room: roomHere })
    lastRoom = roomHere

    // player effects: soaked-up sanity drains and slows, decided here, felt in main
    const fx = playerEffect
    fx.sanity = 0; fx.steam = false; fx.heat = 0; fx.slow = 1
    if (roomHere === 'boiler') fx.heat = 0.65
    maimT -= dt
    if (maimT > 0) fx.slow = Math.min(fx.slow, 0.45)
    sludgeEvT -= dt
    for (const p of level.sludgePools) {
      if (Math.hypot(px - p.x, pz - p.z) < p.r * 0.82) {
        fx.sanity += 2.4; fx.slow = Math.min(fx.slow, 0.55)
        if (live && sludgeEvT <= 0) { sludgeEvT = 5; events.push({ type: 'sludge', x: p.x, z: p.z, dist: Math.hypot(px - p.x, pz - p.z) }) }
        break
      }
    }
    // electrified pools: quiet -> crackling charge -> discharge. Standing in
    // the pool while it discharges puts the current through you.
    shockT -= dt
    for (const ep of electrified) {
      ep.evT -= dt; ep.shockCd -= dt; ep.phaseT -= dt
      if (ep.phaseT <= 0) {
        if (ep.phase === 'quiet') { ep.phase = 'charge'; ep.phaseT = 0.85 + Math.random() * 0.45 }
        else if (ep.phase === 'charge') {
          ep.phase = 'discharge'; ep.phaseT = 1.1 + Math.random() * 0.8; ep.burstT = 0
          spawnSparks(ep, 16, 1.15)
          if (live && ep.evT <= 0) { events.push({ type: 'sparkArc', x: ep.tip.x, z: ep.tip.z, dist: Math.hypot(px - ep.tip.x, pz - ep.tip.z), level: 1 }); ep.evT = 0.7 }
        } else { ep.phase = 'quiet'; ep.phaseT = 2.2 + Math.random() * 3.8 }
      }
      if (ep.phase === 'discharge') {
        ep.burstT -= dt
        if (ep.burstT <= 0) {
          ep.burstT = 0.05 + Math.random() * 0.11
          spawnSparks(ep, 10 + ((Math.random() * 8) | 0), 1.1)
          if (live && ep.evT <= 0 && Math.random() < 0.55) { events.push({ type: 'sparkArc', x: ep.tip.x, z: ep.tip.z, dist: Math.hypot(px - ep.tip.x, pz - ep.tip.z), level: 0.7 }); ep.evT = 0.7 }
        }
        ep.light.intensity = 13 + Math.random() * 21
        ep.tipMat.emissiveIntensity = 2.4
        if (ep.shockCd <= 0 && Math.hypot(px - ep.pool.x, pz - ep.pool.z) < ep.pool.r * 0.85) {
          ep.shockCd = ep.phaseT + 1.4
          shockT = 0.85
          spawnSparks(ep, 22, 1.5)
          if (live) events.push({ type: 'shock', x: ep.tip.x, z: ep.tip.z, dist: Math.hypot(px - ep.tip.x, pz - ep.tip.z) })
        }
      } else if (ep.phase === 'charge') {
        ep.burstT -= dt
        if (ep.burstT <= 0) {
          ep.burstT = 0.16 + Math.random() * 0.26
          spawnSparks(ep, 3, 0.55)
          if (live && ep.evT <= 0) { events.push({ type: 'sparkArc', x: ep.tip.x, z: ep.tip.z, dist: Math.hypot(px - ep.tip.x, pz - ep.tip.z), level: 0.3 }); ep.evT = 1.3 }
        }
        ep.light.intensity = Math.random() < 0.4 ? 3.2 : 0.4
        ep.tipMat.emissiveIntensity = 0.6 + Math.random() * 0.5
      } else {
        ep.burstT -= dt
        if (ep.burstT <= 0) { ep.burstT = 1.1 + Math.random() * 1.7; spawnSparks(ep, 1, 0.4) }
        ep.light.intensity = 0
        ep.tipMat.emissiveIntensity = 0.06
      }
      const pos = ep.posAttr.array
      for (let j = 0; j < ep.life.length; j++) {
        if (ep.life[j] <= 0) continue
        ep.life[j] -= dt
        const k = j * 3
        if (ep.life[j] <= 0) { pos[k + 1] = -10; continue }
        ep.vel[k + 1] -= 5.5 * dt
        pos[k] += ep.vel[k] * dt; pos[k + 1] += ep.vel[k + 1] * dt; pos[k + 2] += ep.vel[k + 2] * dt
        if (pos[k + 1] < 0.03) { pos[k + 1] = 0.03; ep.vel[k + 1] *= -0.25; ep.vel[k] *= 0.7; ep.vel[k + 2] *= 0.7 }
      }
      ep.posAttr.needsUpdate = true
      if (ep.arcLife > 0) { ep.arcLife -= dt; ep.lineMat.opacity = Math.max(0, ep.arcLife / 0.09) * 0.9 }
      else ep.lineMat.opacity = 0
    }
    if (shockT > 0) fx.slow = Math.min(fx.slow, 0.35)

    const inHs = level.inHotspot(pc.x, pc.z)
    flickerObj.active = inHs && !safe
    if (inHs) {
      fx.sanity += 1.15
      if (live && !wasHotspot) events.push({ type: 'hotspot', x: px, z: pz })
      hotspotAmbT -= dt
      if (live && hotspotAmbT <= 0) { hotspotAmbT = 26; events.push({ type: 'hotspotAmbient', x: px, z: pz }) }
    }
    wasHotspot = inHs

    // the power chain pressure
    surgeT -= dt
    if (state.valveOpen && state.pressure < 1) {
      state.pressure = Math.min(1, state.pressure + dt / 60)
      if (state.pressure >= 1 && !pressureAnnounced) { pressureAnnounced = true; events.push({ type: 'pressureFull' }) }
    }
    // breaker lever + lamp + spark
    if (leverPivot) {
      const target = state.breakerOn ? -0.95 : 0.95
      leverPivot.rotation.x += (target - leverPivot.rotation.x) * Math.min(1, dt * 7)
    }
    sparkT -= dt
    if (sparkLight) sparkLight.intensity = sparkT > 0 ? (Math.random() < 0.55 ? 30 : 2) : 0
    if (breakerLampMat) {
      if (state.breakerOn) breakerLampMat.color.setRGB(0.3, 2.0, 0.6)
      else if (state.valveOpen) { const k = 0.4 + state.pressure * 1.4; breakerLampMat.color.setRGB(0.45 * k, 0.2 * k, 1.3 * k) }
      else breakerLampMat.color.setRGB(0.16, 0.07, 0.4)
    }
    // elevator doors + lamps
    if (elevatorState.opening && elevatorState.open < 1) {
      elevatorState.open = Math.min(1, elevatorState.open + dt * 0.7)
      if (elevatorState.open > 0.55 && !elevatorFreed && elevatorCollider) {
        elevatorFreed = true
        elevatorCollider.minX = elevatorCollider.maxX = -1000
      }
    }
    if (panelL && panelR) {
      const off = elevatorState.open * (ex.doorW / 2 - 0.08)
      panelL.position.x = ex.x - ex.doorW / 4 - off
      panelR.position.x = ex.x + ex.doorW / 4 + off
    }
    if (doorLampMat) {
      if (state.powered) doorLampMat.color.setRGB(0.3, 2.0, 0.6).multiplyScalar(0.85 + 0.15 * Math.sin(t * 2))
      else doorLampMat.color.setRGB(0.35, 0.06, 0.04)
    }
    if (callLampMat) {
      if (state.powered) callLampMat.color.setRGB(1.8, 1.2, 0.3)
      else callLampMat.color.setRGB(0.12, 0.05, 0.02)
    }
    if (shaftLight) shaftLight.intensity = state.powered ? (5 + 3 * elevatorState.open) * (elevatorState.opening && elevatorState.open < 1 ? 0.7 + 0.3 * Math.random() : 1) : 0

    // valve wheel, drip, growing pool
    if (valveWheel) {
      valveSpinVel *= Math.exp(-dt * 1.3)
      valveAngle += valveSpinVel * dt
      valveWheel.rotation.z = valveAngle
    }
    if (dripMat) dripMat.opacity += ((state.valveOpen ? 0.95 : 0) - dripMat.opacity) * Math.min(1, dt * 3)
    if (sludgeState.valvePool) {
      const target = state.valveOpen ? sludgeState.valveR : sludgeState.valveR * 0.55
      const cur = sludgeState.valvePool.scale.x
      const nv = cur + (target - cur) * Math.min(1, dt * 0.22)
      sludgeState.valvePool.scale.set(nv, 1, nv * 0.82)
    }

    // steam vents breathing in the boiler room
    if (steamU) {
      steamU.uTime.value = t
      vents.forEach((v, i) => {
        v.clock += dt
        const cyc = v.dur + v.gap
        const ph = v.clock % cyc
        const was = v.on
        v.on = ph < v.dur ? Math.min(1, ph * 3, (v.dur - ph) * 2 + 0.3) : 0
        v.live = v.on > 0.5
        steamU.uOn.value[i] = v.on
        if (was < 0.05 && v.on >= 0.05) {
          const d = Math.hypot(px - v.x, pz - v.z)
          if (live && d < 22) events.push({ type: 'steam', x: v.x, z: v.z, dist: d, dur: 1.1 })
        }
        if (v.live && Math.hypot(px - v.x, pz - v.z) < 1.7) { fx.steam = true; fx.slow = Math.min(fx.slow, 0.72) }
      })
    }

    // fixtures: values, tube colours, pooled real lights
    for (const f of fixtures) f.value = fixtureValue(f, t)
    fixtures.forEach((f, fi) => {
      if (!f.tubeIdx) return // bare bulbs and other tube-less fixtures
      _tc.copy(ZONE_LIGHT[f.zone][0]).multiplyScalar(f.value)
      const a = f.tubeIdx[0], b = f.tubeIdx[1]
      tubeInst.setColorAt(a, _tc); tubeInst.setColorAt(b, _tc)
      void fi
    })
    if (tubeInst.instanceColor) tubeInst.instanceColor.needsUpdate = true
    poolT -= dt
    if (poolT <= 0) {
      poolT = 0.2
      const lit = fixtures.filter((f) => f.value > 0.15)
        .sort((a, b) => ((a.x - px) ** 2 + (a.z - pz) ** 2) - ((b.x - px) ** 2 + (b.z - pz) ** 2))
      poolLights.forEach((p, i) => {
        const f = lit[i] || null
        p.fixture = f
        if (f) {
          p.light.position.set(f.x, f.y - 0.18, f.z)
          p.light.color.copy(ZONE_LIGHT[f.zone][1])
          p.light.intensity = 0
        } else p.light.intensity = 0
      })
    }
    for (const p of poolLights) {
      if (p.fixture) p.light.intensity = p.fixture.value * 16
    }
    if (coneMat) coneMat.uniforms.uTime.value = t
    const dustMat = group.userData.dustMat
    if (dustMat) { dustMat.uniforms.uTime.value = t; if (camPos) dustMat.uniforms.uCamPos.value.copy(camPos) }
    if (tex.ripple) tex.ripple.offset.set((t * 0.006) % 1, (t * 0.004) % 1)

    // machinery: wheels, generator flywheels, belt, rollers
    let turned = false
    wheels.forEach((w, i) => {
      if (!w.spin) return
      w.a += dt * w.spin * (state.powered ? 1.6 : 0.55)
      if (Math.abs(w.x - px) < 22 && Math.abs(w.z - pz) < 22) { setWheel(i); turned = true }
    })
    if (turned && wheelInst) wheelInst.instanceMatrix.needsUpdate = true
    for (const s of spinners) s.mesh.rotation.z -= dt * s.speed * (state.powered ? 2.4 : 0.5)
    for (const it of beltItems) {
      it.x += dt * BELT_SPEED
      if (it.x > beltX1 - 0.25) it.x = beltX0 + 0.25
      it.g.position.x = it.x
    }
    if (rollerInst) {
      rollerAngle += dt * BELT_SPEED / 0.07
      rollerPts.forEach((x, i) => {
        dummy.position.set(x, 0.82, beltZ)
        dummy.rotation.set(0, 0, -rollerAngle)
        dummy.scale.set(1, 1, 1)
        dummy.updateMatrix()
        rollerInst.setMatrixAt(i, dummy.matrix)
      })
      rollerInst.instanceMatrix.needsUpdate = true
    }

    // barred vistas: something crosses the back of the statue niche
    for (const vs of vistaShadows) {
      const cyc = (t + vs.phase) % 16
      const near = Math.hypot(px - vs.base.x, pz - vs.base.z) < 22
      vs.fig.visible = near && cyc < 1.8
      if (vs.fig.visible) {
        const lag = (cyc / 1.8 - 0.5) * 2.1
        vs.fig.position.set(vs.base.x + vs.px * lag, 0, vs.base.z + vs.pz * lag)
      }
    }
    purpurLights.forEach((L, i) => { L.intensity = 1.5 + 0.45 * Math.sin(t * 1.7 + i * 2.1) })
    if (candleLight) candleLight.intensity = 1.9 + 0.35 * Math.sin(t * 9.3) + 0.2 * Math.sin(t * 23.7)
    for (const fl of flames) fl.mesh.scale.set(1, 1 + 0.28 * Math.sin(t * 11 + fl.phase) + 0.12 * Math.sin(t * 23 + fl.phase * 2), 1)

    // Base Gamma: the camera that watches the door — and, slowly, everything
    if (camPivot) {
      const cxp = bgR.x0 + 0.4, czp = bgR.z0 + 0.4
      let want = Math.PI / 4 + Math.sin(t * 0.11) * 0.85
      if (safe) want = Math.atan2(px - cxp, pz - czp)
      let dy = want - camYaw
      while (dy > Math.PI) dy -= 2 * Math.PI
      while (dy < -Math.PI) dy += 2 * Math.PI
      camYaw += dy * Math.min(1, dt * 0.7)
      camPivot.rotation.y = camYaw
      if (camLedMat) camLedMat.color.setRGB(...(safe ? (Math.sin(t * 6) > 0 ? [2.2, 0.12, 0.1] : [0.4, 0.03, 0.03]) : [0.25, 0.02, 0.02]))
    }
    if (tvMat?.map) {
      const d = Math.hypot(px - (bgR.x0 + 4.6), pz - (bgR.z1 - 0.1))
      if (d < 17) tvMat.map.offset.set(Math.random(), Math.random())
    }

    // deathmoths around the pooled lamps
    for (let i = 0; i < MOTHS; i++) {
      const f = poolLights[i % poolLights.length].fixture
      if (!f || f.value < 0.25) dummy.scale.setScalar(0)
      else {
        const a = t * (1.3 + (i % 5) * 0.35) * (i % 2 ? 1 : -1) + i * 2.1
        const r = 0.28 + 0.16 * Math.sin(t * 2.1 + i * 1.7)
        dummy.position.set(f.x + Math.cos(a) * r, f.y - 0.05 + Math.sin(t * 3.3 + i) * 0.14, f.z + Math.sin(a) * r)
        dummy.rotation.set(0.3, -a, Math.sin(t * 5 + i) * 0.4, 'YXZ')
        dummy.scale.set(0.55 + 0.45 * Math.abs(Math.sin(t * 34 + i * 3)), 1, 1)
      }
      dummy.updateMatrix(); mothInst.setMatrixAt(i, dummy.matrix)
    }
    mothInst.instanceMatrix.needsUpdate = true

    // pickups bob; crate lids fold back
    ringMat.opacity = 0.26 + 0.12 * Math.sin(t * 2.6)
    for (const pk of pickups) {
      if (pk.taken) continue
      if (pk.spin) { pk.mesh.rotation.y += dt * 0.9; pk.mesh.position.y = pk.baseY + 0.02 + Math.sin(t * 2 + pk.phase) * 0.02 }
      if (pk.opened) { const lp = pk.mesh.userData.lidPivot; lp.rotation.x = Math.max(-1.9, lp.rotation.x - dt * 4.5); pk.ring.visible = false }
    }

    // Hounds
    hushT -= dt
    world.silenced = hushT > 0
    const gait = !live || !opts.moving ? 'still' : opts.crouching ? 'crouch' : opts.sprinting ? 'sprint' : 'walk'
    const hearR = HEAR[gait] * (hushT > 0 ? 0.12 : 1) // Liquid Silence: the station goes deaf
    let nearHound = 999, anyHunt = false
    for (const h of hounds) {
      updateHound(h, dt, px, pz, gait, hearR, safe, t)
      const d = Math.hypot(px - h.x, pz - h.z)
      if (d < nearHound) nearHound = d
      if (h.state === 'hunt') anyHunt = true
    }
    smiler.dist = nearHound
    smiler.active = anyHunt

    // throttled: section culling, machinery hum proximity, steam light levels
    cullT -= dt; machineryT -= dt
    if (cullT <= 0) { cullT = 0.5; cullKit(px, pz) }
    if (machineryT <= 0) {
      machineryT = 0.3
      let best = 1e9
      for (const m of machineSpots) best = Math.min(best, (m.x - px) ** 2 + (m.z - pz) ** 2)
      world.machinery = Math.max(0, 1 - Math.sqrt(best) / 10)
      if (steamU) vents.forEach((v, i) => {
        const n = nearestOnFixture(v.x, v.z)
        steamU.uLit.value[i] = n ? Math.max(0.12, Math.min(1, 1.25 - n.dist / 7)) : 0.12
      })
      if (Math.random() < dt * 0.4 && Math.hypot(px - bp.x, pz - bp.z) < 22) sparkT = Math.max(sparkT, 0.12)
    }

    if (!live) events.length = 0
  }

  function dispose() {
    for (const g of disposables.geo) g.dispose()
    for (const m of disposables.mat) m.dispose()
    for (const t of disposables.tex) t.dispose()
    group.traverse((o) => { if (o.isInstancedMesh) o.dispose() })
  }

  const world = {
    group, colliders, fixtures, pickups, crates, figure: null, smiler,
    flicker: flickerObj, events, playerEffect, uses,
    exit: ex, exitPlane: null, exitPush: { x: ex.nx, z: ex.nz }, exitState: elevatorState,
    state, hounds, electrified,
    update, interact, canReach, pourSilence: (x, z, seconds) => { hushT = seconds }, nearestOnFixture, gazeIntensity, litNear,
    inSafe, inManila: inSafe, crossedExit, exitProximity,
    machinery: 0, silenced: false, here: null,
    dispose, tex
  }
  return world
}

export { buildLevel3 as buildWorld }
