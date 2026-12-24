import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CELL, WALL_H } from './level4.js'
import { DustShader } from '../../shaders/dustShader.js'
import { thermosMesh, energyBarMesh, batteryMesh, flashlightPropMesh, camcorderPropMesh, keycardMesh, silenceMesh } from '../props/propBuilders.js'
import { createKit, roomItem } from '../props/utilityKit.js'

// Builds Level 4 "Abandoned Office": a safe, secure, almost empty office
// floor — pale drywall halls, cubicle fields, dead server wing, blacked-out
// windows (and three that should have stayed blacked). Almond Water is
// everywhere; wanderers gather at Base Omega. The way down is the locked
// staff stairwell in the south wall: find the keycard in the Security
// Office, swipe, descend. Two Dullers stand in the far cubicles and do not
// move. The elevator you arrived on still goes back up to Level 3.

const ZONE_LIGHT = { // [panel glow, pooled point tint] per fixture zone
  hall: [new THREE.Color(1.3, 1.38, 1.5), new THREE.Color(0xe8f0f4)],
  baseomega: [new THREE.Color(1.55, 1.35, 0.95), new THREE.Color(0xffdfae)],
  security: [new THREE.Color(1.2, 1.35, 1.5), new THREE.Color(0xcfe0ee)],
  executive: [new THREE.Color(1.4, 1.3, 1.05), new THREE.Color(0xf4e2bc)],
  meetinga: [new THREE.Color(1.3, 1.36, 1.42), new THREE.Color(0xeef2f0)],
  meetingb: [new THREE.Color(1.3, 1.36, 1.42), new THREE.Color(0xeef2f0)],
  breakroom: [new THREE.Color(1.35, 1.4, 1.3), new THREE.Color(0xf0f4e2)],
  serverroom: [new THREE.Color(0.7, 0.85, 1.1), new THREE.Color(0x9fc4e8)]
}

// ---------- local canvas art ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}
function signTexture(lines, { bg = '#cfc9b4', ink = '#201d16', border = true, fs = 58, font = 'Arial, sans-serif' } = {}) {
  return canvasTex(512, 256, (g, W, H) => {
    g.fillStyle = bg; g.fillRect(0, 0, W, H)
    if (border) { g.strokeStyle = ink; g.lineWidth = 7; g.strokeRect(14, 14, W - 28, H - 28) }
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'
    const arr = [].concat(lines)
    arr.forEach((l, i) => {
      let f = fs
      g.font = `bold ${f}px ${font}`
      while (f > 16 && g.measureText(l).width > W - 70) { f -= 3; g.font = `bold ${f}px ${font}` }
      g.fillText(l, W / 2, H / 2 + (i - (arr.length - 1) / 2) * (f + 10))
    })
    for (const [x, y] of [[26, 26], [W - 26, 26], [26, H - 26], [W - 26, H - 26]]) {
      g.fillStyle = 'rgba(40,34,24,0.8)'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill()
    }
    for (let i = 0; i < 200; i++) {
      g.fillStyle = 'rgba(60,48,30,0.10)'
      g.fillRect(Math.random() * W, Math.random() * H, 2, 2)
    }
  })
}
function screenTexture(kind) { // the monitors that were left on
  return canvasTex(384, 256, (g, W, H) => {
    if (kind === 0) { // spreadsheet, quarters missed
      g.fillStyle = '#dfe3da'; g.fillRect(0, 0, W, H)
      g.fillStyle = '#3f6b4f'; g.fillRect(0, 0, W, 26)
      g.fillStyle = '#dfe3da'; g.font = 'bold 15px Arial'; g.fillText('Q3 TARGETS — FINAL_v9', 10, 18)
      for (let r = 0; r < 11; r++) {
        g.fillStyle = r % 2 ? '#eef1ea' : '#e2e7de'; g.fillRect(0, 26 + r * 20, W, 20)
        for (let c = 0; c < 5; c++) {
          g.fillStyle = 'rgba(70,80,70,0.55)'
          g.fillRect(10 + c * 74, 32 + r * 20, 20 + Math.random() * 44, 5)
        }
      }
      g.strokeStyle = 'rgba(120,40,40,0.8)'; g.lineWidth = 2
      g.beginPath(); g.moveTo(196, 116); g.lineTo(270, 116); g.stroke()
    } else if (kind === 1) { // code, one function repeated
      g.fillStyle = '#14181d'; g.fillRect(0, 0, W, H)
      const cols = ['#7fb069', '#6aa6d8', '#d8b62c', '#b8c4cc']
      for (let r = 0; r < 14; r++) {
        let x = 14 + (r % 3) * 22
        const segs = 2 + (Math.random() * 3 | 0)
        for (let s2 = 0; s2 < segs; s2++) {
          const w = 26 + Math.random() * 60
          g.fillStyle = cols[(Math.random() * cols.length) | 0]
          g.fillRect(x, 18 + r * 16, w, 6); x += w + 10
        }
      }
      g.fillStyle = '#d8b62c'; g.font = 'bold 13px monospace'
      g.fillText('// TODO: remember to answer the phone', 14, H - 14)
    } else { // inbox, 214 unread
      g.fillStyle = '#e8eae4'; g.fillRect(0, 0, W, H)
      g.fillStyle = '#33506b'; g.fillRect(0, 0, W, 30)
      g.fillStyle = '#fff'; g.font = 'bold 15px Arial'; g.fillText('Inbox (214)', 10, 20)
      for (let r = 0; r < 9; r++) {
        g.fillStyle = r === 2 ? '#f2e2d8' : '#f5f6f2'; g.fillRect(0, 30 + r * 24, W, 24)
        if (r === 2) { g.fillStyle = '#c0392b'; g.beginPath(); g.arc(14, 42 + r * 24, 4, 0, 7); g.fill() }
        g.fillStyle = 'rgba(66,76,72,0.7)'
        g.fillRect(26, 38 + r * 24, 80 + Math.random() * 90, 6)
        g.fillRect(26, 48 + r * 24, 50 + Math.random() * 70, 4)
      }
    }
  })
}
function trapWindowTexture() { // a warm room that is not a room
  return canvasTex(384, 512, (g, W, H) => {
    const grad = g.createLinearGradient(0, 0, 0, H)
    grad.addColorStop(0, '#caa26a'); grad.addColorStop(0.6, '#a87f4e'); grad.addColorStop(1, '#6e5130')
    g.fillStyle = grad; g.fillRect(0, 0, W, H)
    g.fillStyle = 'rgba(240,214,170,0.8)'; g.fillRect(30, 30, 130, 170) // a lit doorway, wrong
    g.fillStyle = 'rgba(80,58,34,0.9)'; g.fillRect(238, 250, 110, 12) // a desk edge
    g.fillRect(258, 262, 12, 90); g.fillRect(318, 262, 12, 90)
    // the figure: standing too straight, one arm raised in greeting
    g.fillStyle = '#241a10'
    g.beginPath(); g.ellipse(W / 2, 150, 30, 40, 0, 0, 7); g.fill() // head
    g.fillRect(W / 2 - 34, 185, 68, 190) // torso
    g.save(); g.translate(W / 2 + 34, 200); g.rotate(-0.9); g.fillRect(0, -11, 120, 22); g.restore() // raised arm
    g.fillRect(W / 2 - 40, 200, 20, 140) // other arm, hanging
    g.fillRect(W / 2 - 30, 370, 22, 130); g.fillRect(W / 2 + 8, 370, 22, 130)
  })
}
function posterTexture() {
  return canvasTex(384, 512, (g, W, H) => {
    const grad = g.createLinearGradient(0, 0, 0, H)
    grad.addColorStop(0, '#7e9bb5'); grad.addColorStop(1, '#33506b')
    g.fillStyle = grad; g.fillRect(0, 0, W, H)
    g.fillStyle = '#dfe8ee'; g.font = 'bold 44px Arial'; g.textAlign = 'center'
    g.fillText('HANG IN', W / 2, 90); g.fillText('THERE', W / 2, 140)
    g.fillStyle = '#4a3a28' // branch
    g.beginPath(); g.moveTo(0, 330); g.lineTo(W, 290); g.lineWidth = 14; g.strokeStyle = '#4a3a28'; g.stroke()
    g.fillStyle = '#6e5a40'
    g.beginPath(); g.ellipse(W / 2, 300, 42, 34, 0.4, 0, 7); g.fill() // something hanging on
    g.fillStyle = '#dfe8ee'; g.font = 'bold 22px Arial'
    g.fillText('— management', W / 2, 470)
  })
}
function whiteboardTexture() {
  return canvasTex(512, 320, (g, W, H) => {
    g.fillStyle = '#eef0ea'; g.fillRect(0, 0, W, H)
    g.strokeStyle = '#8a8f8c'; g.lineWidth = 6; g.strokeRect(4, 4, W - 8, H - 8)
    g.fillStyle = '#33506b'; g.font = 'bold 30px Arial'
    g.fillText('AGENDA', 30, 52)
    g.strokeStyle = '#33506b'; g.lineWidth = 3
    const lines = ['1. Q3 targets —', '2. coffee budget: YES', '3. cubicle row 9 ???', '4. who booked 4:47??', '5. welcome, new starter']
    lines.forEach((l, i) => g.fillText(l, 36, 108 + i * 42))
    g.strokeStyle = '#c0392b'; g.lineWidth = 4
    g.beginPath(); g.moveTo(300, 190); g.lineTo(430, 190); g.stroke() // underlined, hard
    g.fillStyle = '#c0392b'; g.font = 'bold 26px Arial'
    g.fillText('adjourned 4:47', 300, 178)
  })
}
function vendingTexture() {
  return canvasTex(256, 512, (g, W, H) => {
    g.fillStyle = '#20262c'; g.fillRect(0, 0, W, H)
    g.fillStyle = '#9fd8e8'; g.font = 'bold 34px Arial'; g.textAlign = 'center'
    g.fillText('ALMOND', W / 2, 52); g.fillText('WATER', W / 2, 90)
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const x = 24 + c * 56, y = 120 + r * 72
      g.fillStyle = '#d8cfb8'; g.fillRect(x, y, 26, 52)
      g.fillStyle = '#8a3324'; g.fillRect(x, y, 26, 12)
      g.fillStyle = '#c96a3a'; g.beginPath(); g.arc(x + 13, y + 32, 6, 0, 7); g.fill()
    }
    g.fillStyle = '#10141a'; g.fillRect(24, 420, W - 48, 60)
    g.fillStyle = '#e8e2c8'; g.font = 'bold 20px Arial'; g.fillText('FREE', W / 2, 458)
  })
}

export function buildLevel4(level, tex) {
  const { rng, W, H } = level
  const spanX = W * CELL, spanZ = H * CELL
  const margin = CELL * 1.6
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
  for (const r of level.rooms) for (const d of r.doors) doorPts.push(d)
  const nearDoor = (x, z, d2) => doorPts.some((d) => (d.x - x) ** 2 + (d.z - z) ** 2 < d2)

  // ---------- wall materials: one pale drywall, tinted per room ----------
  const wallMapBase = track(tex.officeWall.map.clone(), 'tex'); wallMapBase.needsUpdate = true; wallMapBase.repeat.set(2, 1.1)
  const wallBumpBase = track(tex.officeWall.bump.clone(), 'tex'); wallBumpBase.needsUpdate = true; wallBumpBase.repeat.copy(wallMapBase.repeat)
  const wallMats = {}
  for (const [k, tint] of Object.entries({
    hall: 0xffffff, baseomega: 0xf0deb4, security: 0xaebdc8, executive: 0xd8c2a2,
    meetinga: 0xe9e7db, meetingb: 0xe9e7db, breakroom: 0xdde8d4, serverroom: 0x767e86
  })) {
    wallMats[k] = track(new THREE.MeshStandardMaterial({ map: wallMapBase, bumpMap: wallBumpBase, bumpScale: 0.5, roughness: 0.94, color: tint }), 'mat')
  }

  // ---------- floor & ceiling ----------
  const spanFx = spanX + margin * 2, spanFz = spanZ + margin * 2
  {
    const fMap = track(tex.officeCarpet.map.clone(), 'tex'); fMap.needsUpdate = true; fMap.repeat.set(spanFx / 6, spanFz / 6)
    const fBump = track(tex.officeCarpet.bump.clone(), 'tex'); fBump.needsUpdate = true; fBump.repeat.copy(fMap.repeat)
    const floor = new THREE.Mesh(track(new THREE.PlaneGeometry(spanFx, spanFz), 'geo'),
      track(new THREE.MeshStandardMaterial({ map: fMap, bumpMap: fBump, bumpScale: 0.7, roughness: 0.98, color: 0xb8bcc0 }), 'mat'))
    floor.rotation.x = -Math.PI / 2
    floor.position.set(spanX / 2, 0, spanZ / 2)
    floor.receiveShadow = true
    group.add(floor)
    const cMap = track(tex.ceilMap.clone(), 'tex'); cMap.needsUpdate = true; cMap.repeat.set(spanFx / 5, spanFz / 5)
    const ceil = new THREE.Mesh(track(new THREE.PlaneGeometry(spanFx, spanFz), 'geo'),
      track(new THREE.MeshStandardMaterial({ map: cMap, roughness: 0.97, color: 0xa9a49a }), 'mat'))
    ceil.rotation.x = Math.PI / 2
    ceil.position.set(spanX / 2, WALL_H, spanZ / 2)
    group.add(ceil)
  }

  // ---------- walls (instanced per room class) + face spots ----------
  const faceSpots = []
  const segXform = {}
  const segGeo = track(new THREE.BoxGeometry(CELL + 0.3, WALL_H, 0.24), 'geo')
  const pushSeg = (cls, x, z, rotY) => { (segXform[cls] = segXform[cls] || []).push({ x, z, rotY }) }
  for (let xi = 0; xi <= W; xi++) for (let z = 0; z < H; z++) {
    if (!level.vWall[xi][z]) continue
    const cx = xi * CELL, cz = (z + 0.5) * CELL
    pushSeg(level.classifyV(xi, z), cx, cz, Math.PI / 2)
    colliders.push({ minX: cx - 0.13, maxX: cx + 0.13, minZ: cz - CELL / 2 - 0.15, maxZ: cz + CELL / 2 + 0.15 })
    if (xi > 0 && level.dist[z * W + xi - 1] >= 0) faceSpots.push({ x: cx - 0.15, z: cz, nx: -1, nz: 0, room: level.roomTypeAtCell(xi - 1, z) })
    if (xi < W && level.dist[z * W + xi] >= 0) faceSpots.push({ x: cx + 0.15, z: cz, nx: 1, nz: 0, room: level.roomTypeAtCell(xi, z) })
  }
  for (let x = 0; x < W; x++) for (let zi = 0; zi <= H; zi++) {
    if (!level.hWall[x][zi]) continue
    const cx = (x + 0.5) * CELL, cz = zi * CELL
    pushSeg(level.classifyH(x, zi), cx, cz, 0)
    colliders.push({ minX: cx - CELL / 2 - 0.15, maxX: cx + CELL / 2 + 0.15, minZ: cz - 0.13, maxZ: cz + 0.13 })
    if (zi > 0 && level.dist[(zi - 1) * W + x] >= 0) faceSpots.push({ x: cx, z: cz - 0.15, nx: 0, nz: -1, room: level.roomTypeAtCell(x, zi - 1) })
    if (zi < H && level.dist[zi * W + x] >= 0) faceSpots.push({ x: cx, z: cz + 0.15, nx: 0, nz: 1, room: level.roomTypeAtCell(x, zi) })
  }
  for (const cls of Object.keys(segXform)) {
    const list = segXform[cls]
    const inst = new THREE.InstancedMesh(segGeo, wallMats[cls] || wallMats.hall, list.length)
    list.forEach((sg, i) => {
      dummy.position.set(sg.x, WALL_H / 2, sg.z); dummy.rotation.set(0, sg.rotY, 0); dummy.scale.set(1, 1, 1)
      dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix)
    })
    inst.castShadow = inst.receiveShadow = true
    group.add(inst)
  }

  // ---------- cubicle partitions (half height, fabric) ----------
  {
    const pMap = track(tex.cubicleFabric.clone(), 'tex'); pMap.needsUpdate = true; pMap.repeat.set(3, 1)
    const pMat = track(new THREE.MeshStandardMaterial({ map: pMap, roughness: 0.96, color: 0xb9c0c4 }), 'mat')
    const pGeo = track(new THREE.BoxGeometry(CELL - 0.24, 1.5, 0.09), 'geo')
    const capGeo = track(new THREE.BoxGeometry(CELL - 0.24, 0.05, 0.13), 'geo')
    const capMat = track(new THREE.MeshStandardMaterial({ color: 0x5c6266, roughness: 0.5, metalness: 0.5 }), 'mat')
    const panels = new THREE.InstancedMesh(pGeo, pMat, level.partitions.length)
    const caps = new THREE.InstancedMesh(capGeo, capMat, level.partitions.length)
    level.partitions.forEach((p, i) => {
      const vertical = p.axis === 'v'
      const cx = vertical ? p.i * CELL : (p.i + 0.5) * CELL
      const cz = vertical ? (p.j + 0.5) * CELL : p.j * CELL
      const rotY = vertical ? Math.PI / 2 : 0
      dummy.rotation.set(0, rotY, 0); dummy.scale.set(1, 1, 1)
      dummy.position.set(cx, 0.77, cz); dummy.updateMatrix(); panels.setMatrixAt(i, dummy.matrix)
      dummy.position.set(cx, 1.545, cz); dummy.updateMatrix(); caps.setMatrixAt(i, dummy.matrix)
      colliders.push(vertical
        ? { minX: cx - 0.1, maxX: cx + 0.1, minZ: cz - CELL / 2 + 0.12, maxZ: cz + CELL / 2 - 0.12 }
        : { minX: cx - CELL / 2 + 0.12, maxX: cx + CELL / 2 - 0.12, minZ: cz - 0.1, maxZ: cz + 0.1 })
    })
    panels.castShadow = panels.receiveShadow = true
    group.add(panels, caps)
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
    glow: { mat: track(new THREE.MeshBasicMaterial({ vertexColors: true }), 'mat'), receive: false }
  }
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
  const DOOR_W = 1.6, DOOR_H = 2.35
  function buildDoorway(d) { // open leaf folded inside the room, office timber-and-glass
    const vertical = d.axis === 'v'
    const stubLen = CELL / 2 - DOOR_W / 2 - 0.02 + 0.15
    const stubOff = DOOR_W / 2 + 0.02 + stubLen / 2
    const wallMaterial = wallMats[level.classifyV(d.i, d.j)] || wallMats.hall
    const jambMat = track(new THREE.MeshStandardMaterial({ color: 0x6a6e68, roughness: 0.5, metalness: 0.4 }), 'mat')
    for (const s of [-1, 1]) {
      const stub = new THREE.Mesh(track(new THREE.BoxGeometry(vertical ? 0.26 : stubLen, WALL_H, vertical ? stubLen : 0.26), 'geo'), wallMaterial)
      stub.position.set(vertical ? d.x : d.x + s * stubOff, WALL_H / 2, vertical ? d.z + s * stubOff : d.z)
      stub.castShadow = stub.receiveShadow = true
      group.add(stub)
      colliders.push(vertical
        ? { minX: d.x - 0.13, maxX: d.x + 0.13, minZ: d.z + s * stubOff - stubLen / 2, maxZ: d.z + s * stubOff + stubLen / 2 }
        : { minX: d.x + s * stubOff - stubLen / 2, maxX: d.x + s * stubOff + stubLen / 2, minZ: d.z - 0.13, maxZ: d.z + 0.13 })
    }
    for (const js of [-1, 1]) {
      const jamb = new THREE.Mesh(track(new THREE.BoxGeometry(vertical ? 0.34 : 0.16, DOOR_H + 0.03, vertical ? 0.16 : 0.34), 'geo'), jambMat)
      const px = vertical ? d.x : d.x + js * (DOOR_W / 2 + 0.02)
      const pz = vertical ? d.z + js * (DOOR_W / 2 + 0.02) : d.z
      jamb.position.set(px, (DOOR_H + 0.03) / 2, pz)
      jamb.castShadow = true
      group.add(jamb)
      colliders.push({ minX: px - (vertical ? 0.17 : 0.08), maxX: px + (vertical ? 0.17 : 0.08), minZ: pz - (vertical ? 0.08 : 0.17), maxZ: pz + (vertical ? 0.08 : 0.17) })
    }
    const header = new THREE.Mesh(track(new THREE.BoxGeometry(vertical ? 0.34 : DOOR_W + 0.4, WALL_H - DOOR_H, vertical ? DOOR_W + 0.4 : 0.34), 'geo'), wallMaterial)
    header.position.set(d.x, (WALL_H + DOOR_H) / 2, d.z)
    group.add(header)
    // the leaf: pale timber with a wired-glass slit, folded flat inside (-normal side)
    const leafMat = track(new THREE.MeshStandardMaterial({ map: tex.wood, color: 0xbfae94, roughness: 0.7 }), 'mat')
    const lw = DOOR_W - 0.08
    const off = DOOR_W / 2 + 0.06 + lw / 2
    const tx = -d.nz, tz = d.nx
    const cxp = d.x - d.nx * 0.22 + tx * off
    const czp = d.z - d.nz * 0.22 + tz * off
    const lf = new THREE.Group()
    const slab = new THREE.Mesh(track(new THREE.BoxGeometry(vertical ? 0.05 : lw, DOOR_H - 0.12, vertical ? lw : 0.05), 'geo'), leafMat)
    slab.castShadow = true
    lf.add(slab)
    const slit = new THREE.Mesh(track(new THREE.BoxGeometry(vertical ? 0.056 : 0.3, 0.85, vertical ? 0.3 : 0.056), 'geo'),
      track(new THREE.MeshStandardMaterial({ color: 0x1a2024, roughness: 0.25, metalness: 0.3 }), 'mat'))
    slit.position.y = 0.32
    lf.add(slit)
    const knob = new THREE.Mesh(track(new THREE.BoxGeometry(vertical ? 0.1 : 0.16, 0.045, vertical ? 0.16 : 0.1), 'geo'),
      track(new THREE.MeshStandardMaterial({ color: 0xb8b0a2, roughness: 0.35, metalness: 0.8 }), 'mat'))
    knob.position.set((vertical ? 0 : lw / 2 - 0.18) * tx * 0 + (vertical ? 0 : 0), 0, 0)
    knob.position.set(vertical ? 0 : (lw / 2 - 0.18), -0.15, vertical ? (lw / 2 - 0.18) : 0)
    lf.add(knob)
    lf.position.set(cxp, (DOOR_H - 0.12) / 2, czp)
    group.add(lf)
    colliders.push({ minX: cxp - (vertical ? 0.09 : lw / 2), maxX: cxp + (vertical ? 0.09 : lw / 2), minZ: czp - (vertical ? lw / 2 : 0.09), maxZ: czp + (vertical ? lw / 2 : 0.09) })
  }
  {
    const seen = new Set()
    for (const d of doorPts) {
      const k = `${d.axis}:${d.i},${d.j}`
      if (seen.has(k)) continue
      seen.add(k)
      buildDoorway(d)
    }
  }

  // ---------- the way back: the elevator you arrived on (west wall of Base Omega) ----------
  {
    const bd = level.backDoor
    const doorMat = track(new THREE.MeshStandardMaterial({ map: tex.paintMetal, color: 0x9aa0a2, roughness: 0.45, metalness: 0.55 }), 'mat')
    const frameMat = track(new THREE.MeshStandardMaterial({ color: 0x54524c, roughness: 0.45, metalness: 0.6 }), 'mat')
    { // stub walls closing the perimeter gap beside the elevator frame
      const stubLen = CELL / 2 - 1.17 + 0.15
      for (const s of [-1, 1]) {
        const stub = new THREE.Mesh(track(new THREE.BoxGeometry(0.26, WALL_H, stubLen), 'geo'), wallMats.baseomega)
        stub.position.set(0, WALL_H / 2, bd.z + s * (1.17 + stubLen / 2 - 0.02))
        stub.castShadow = stub.receiveShadow = true
        group.add(stub)
        colliders.push({ minX: -0.13, maxX: 0.13, minZ: stub.position.z - stubLen / 2, maxZ: stub.position.z + stubLen / 2 })
      }
    }
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.3, 2.62, 0.22), 'geo'), frameMat)
      post.position.set(0.16, 1.31, bd.z + s * 1.06)
      post.castShadow = true
      group.add(post)
    }
    const beam = new THREE.Mesh(track(new THREE.BoxGeometry(0.3, 0.24, 2.34), 'geo'), frameMat)
    beam.position.set(0.16, 2.62, bd.z)
    group.add(beam)
    for (const s of [-1, 1]) {
      const panel = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 2.42, 0.98), 'geo'), doorMat)
      panel.position.set(0.1, 1.21, bd.z + s * 0.5)
      panel.castShadow = true
      group.add(panel)
      for (let y = 0.3; y < 2.3; y += 0.34) {
        const groove = new THREE.Mesh(track(new THREE.BoxGeometry(0.02, 0.03, 0.9), 'geo'), frameMat)
        groove.position.set(0.16, y, bd.z + s * 0.5)
        group.add(groove)
      }
    }
    colliders.push({ minX: -0.2, maxX: 0.22, minZ: bd.z - 1.05, maxZ: bd.z + 1.05 })
    signPlane(signTexture(['L'], { bg: '#26324a', ink: '#e9d9a0', fs: 120, border: false }), 0.42, 0.42, 0.34, 2.85, bd.z, 1, 0)
    const callPlate = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.24, 0.16), 'geo'), frameMat)
    callPlate.position.set(0.3, 1.3, bd.z - 1.45)
    group.add(callPlate)
    addUse({ kind: 'back', prompt: 'Ride the elevator back to <b>LEVEL 3</b>' }, { x: bd.x + 0.3, z: bd.z, nx: 1, nz: 0 }, 2.0, 2.5, 1.25, 0.4)
    signPlane(signTexture(['BASE OMEGA'], { bg: '#26324a', ink: '#e9d9a0', fs: 58 }), 2.2, 0.62, 0.16, 2.55, bd.z + 3.4, 1, 0)
  }

  // ---------- the stairwell door (south perimeter): card-locked, swings into the shaft ----------
  const ex = level.exit
  const doorState = { open: 0, opening: false }
  let doorPivot = null, readerLampMat = null, exitCollider = null
  const exitRec = { kind: 'exitdoor', prompt: 'Try the <b>stairwell door</b>', range: 3.0, disabled: false }
  {
    const cxp = ex.x, line = ex.z, halfW = ex.width / 2
    const stubLen = CELL / 2 - halfW + 0.15
    for (const s of [-1, 1]) {
      const stub = new THREE.Mesh(track(new THREE.BoxGeometry(stubLen, WALL_H, 0.26), 'geo'), wallMats.hall)
      stub.position.set(cxp + s * (halfW + stubLen / 2 - 0.02), WALL_H / 2, line)
      stub.castShadow = stub.receiveShadow = true
      group.add(stub)
      colliders.push({ minX: stub.position.x - stubLen / 2, maxX: stub.position.x + stubLen / 2, minZ: line - 0.13, maxZ: line + 0.13 })
    }
    const header = new THREE.Mesh(track(new THREE.BoxGeometry(ex.doorW + 0.5, WALL_H - ex.doorH, 0.3), 'geo'), wallMats.hall)
    header.position.set(cxp, (WALL_H + ex.doorH) / 2, line)
    group.add(header)
    // shaft: dark, with the first steps going down
    const shaftMat = track(new THREE.MeshStandardMaterial({ color: 0x3c4042, roughness: 0.85 }), 'mat')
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
    ceilS.position.set(cxp, 2.92, line + ex.depth / 2)
    group.add(ceilS)
    const stepMat = track(new THREE.MeshStandardMaterial({ color: 0x555a5c, roughness: 0.8 }), 'mat')
    for (let i = 0; i < 4; i++) {
      const step = new THREE.Mesh(track(new THREE.BoxGeometry(ex.doorW, 0.19, 0.42), 'geo'), stepMat)
      step.position.set(cxp, 0.095 - i * 0.19, line + 0.5 + i * 0.42)
      group.add(step)
    }
    const darkMat = track(new THREE.MeshBasicMaterial({ color: 0x020304 }), 'mat')
    const darkPlane = new THREE.Mesh(track(new THREE.PlaneGeometry(ex.width, WALL_H), 'geo'), darkMat)
    darkPlane.position.set(cxp, WALL_H / 2, line + ex.depth - 0.05)
    darkPlane.rotation.y = Math.PI
    group.add(darkPlane)
    // frame + EXIT sign + the swinging leaf
    const frameMat = track(new THREE.MeshStandardMaterial({ color: 0x4a4d4a, roughness: 0.45, metalness: 0.6 }), 'mat')
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, ex.doorH + 0.2, 0.32), 'geo'), frameMat)
      post.position.set(cxp + s * (ex.doorW / 2 + 0.1), (ex.doorH + 0.2) / 2, line - 0.02)
      post.castShadow = true
      group.add(post)
    }
    const beam = new THREE.Mesh(track(new THREE.BoxGeometry(ex.doorW + 0.42, 0.22, 0.32), 'geo'), frameMat)
    beam.position.set(cxp, ex.doorH + 0.11, line - 0.02)
    group.add(beam)
    signPlane(signTexture(['STAIRWELL'], { bg: '#7a1f16', ink: '#f2e4d8', fs: 62 }), 1.7, 0.5, cxp, ex.doorH + 0.48, line - 0.16, 0, -1)
    doorPivot = new THREE.Group()
    doorPivot.position.set(cxp - ex.doorW / 2, 0, line - 0.03)
    const leafMat = track(new THREE.MeshStandardMaterial({ map: tex.paintMetal, color: 0x77807e, roughness: 0.5, metalness: 0.45 }), 'mat')
    const leaf = new THREE.Mesh(track(new THREE.BoxGeometry(ex.doorW, ex.doorH, 0.07), 'geo'), leafMat)
    leaf.position.set(ex.doorW / 2, ex.doorH / 2, 0)
    leaf.castShadow = true
    doorPivot.add(leaf)
    const barMat = track(new THREE.MeshStandardMaterial({ color: 0xb8b4aa, roughness: 0.35, metalness: 0.7 }), 'mat')
    const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.025, ex.doorW - 0.3, 10), 'geo'), barMat)
    bar.rotation.z = Math.PI / 2
    bar.position.set(ex.doorW / 2, 1.02, -0.09)
    doorPivot.add(bar)
    const lite = new THREE.Mesh(track(new THREE.BoxGeometry(0.34, 0.6, 0.02), 'geo'),
      track(new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 0.2, metalness: 0.3 }), 'mat'))
    lite.position.set(ex.doorW / 2, ex.doorH - 0.55, 0.045)
    doorPivot.add(lite)
    const kick = new THREE.Mesh(track(new THREE.BoxGeometry(ex.doorW - 0.1, 0.3, 0.015), 'geo'), barMat)
    kick.position.set(ex.doorW / 2, 0.18, -0.045)
    doorPivot.add(kick)
    group.add(doorPivot)
    exitCollider = { minX: cxp - ex.doorW / 2, maxX: cxp + ex.doorW / 2, minZ: line - 0.18, maxZ: line + 0.18 }
    colliders.push(exitCollider)
    // card reader
    const reader = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.3, 0.09), 'geo'), frameMat)
    reader.position.set(cxp + ex.doorW / 2 + 0.38, 1.3, line - 0.22)
    reader.castShadow = true
    group.add(reader)
    readerLampMat = track(new THREE.MeshBasicMaterial({ color: 0x551111 }), 'mat')
    const rlamp = new THREE.Mesh(track(new THREE.SphereGeometry(0.035, 10, 8), 'geo'), readerLampMat)
    rlamp.position.set(cxp + ex.doorW / 2 + 0.38, 1.42, line - 0.28)
    group.add(rlamp)
    signPlane(signTexture(['STAFF ONLY', 'KEYCARD'], { bg: '#26324a', ink: '#e9d9a0', fs: 54 }), 0.95, 0.5, cxp + halfW + 0.4, 2.0, line - 0.15, 0, -1)
    addUse(exitRec, { x: cxp, z: line, nx: 0, nz: -1 }, ex.doorW + 0.3, ex.doorH, ex.doorH / 2, 0.4)
  }

  // ---------- windows: blacked-out glass everywhere, three still lit ----------
  const trapLights = []
  const windowRecs = []
  {
    const frameMatK = 0x6a706e
    const kitWindow = (x, z, nx, nz, paneDark) => {
      kit.at(x, z, nx, nz)
      kit.box('paint', frameMatK, 2.3, 1.62, 0.1, 0, 1.78, 0.06)
      kit.box('paint', 0x565a58, 2.06, 1.38, 0.06, 0, 1.78, 0.1)
      if (paneDark) kit.plane('matte', 0x0a0c0e, 1.98, 1.3, 0, 1.78, 0.135)
      kit.box('paint', frameMatK, 0.07, 1.38, 0.05, 0, 1.78, 0.14)
      kit.box('paint', frameMatK, 1.98, 0.07, 0.05, 0, 1.78, 0.14)
    }
    for (const w of level.windowsBlacked) kitWindow(w.x, w.z, w.nx, w.nz, true)
    const trapTex = track(trapWindowTexture(), 'tex')
    for (const w of level.windowsTrap) {
      kitWindow(w.x, w.z, w.nx, w.nz, false)
      const pane = new THREE.Mesh(track(new THREE.PlaneGeometry(1.98, 1.3), 'geo'),
        track(new THREE.MeshStandardMaterial({ map: trapTex, emissiveMap: trapTex, emissive: 0xffca8a, emissiveIntensity: 0.85, roughness: 0.4 }), 'mat'))
      pane.position.set(w.x + w.nx * 0.145, 1.78, w.z + w.nz * 0.145)
      pane.rotation.y = Math.atan2(w.nx, w.nz)
      group.add(pane)
      const L = new THREE.PointLight(0xffc98a, 1.5, 6, 2)
      L.position.set(w.x + w.nx * 0.85, 1.7, w.z + w.nz * 0.85)
      group.add(L)
      trapLights.push(L)
      const rec = { kind: 'window', prompt: 'Look through the <b>window</b>', range: 2.6, disabled: false, grabbed: false, x: w.x, z: w.z }
      windowRecs.push(rec)
      addUse(rec, { x: w.x + w.nx * 0.2, z: w.z + w.nz * 0.2, nx: w.nx, nz: w.nz }, 2.1, 1.6, 1.78, 0.3)
    }
    kit.at(0, 0, 0, 1)
  }
  // ---------- furniture: desk clusters with live monitors ----------
  const monitors = [[], [], []] // per screen-texture variant: {x,y,z,rotY}
  function addBoxCollider(x, z, w, d, rotY) {
    const c = Math.abs(Math.cos(rotY)), s = Math.abs(Math.sin(rotY))
    const hw = (w * c + d * s) / 2, hd = (w * s + d * c) / 2
    colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd })
  }
  function deskCluster(x, z, rotY) {
    const nx = Math.sin(rotY), nz = Math.cos(rotY)
    kit.at(x, z, nx, nz)
    kit.box('paint', 0x8f8a80, 1.7, 0.05, 0.82, 0, 0.74, 0)
    kit.box('paint', 0x7e7a72, 0.42, 0.68, 0.72, -0.6, 0.37, 0)
    kit.box('paint', 0x7e7a72, 0.42, 0.68, 0.72, 0.6, 0.37, 0)
    kit.box('matte', 0x5c5c60, 0.44, 0.018, 0.16, 0, 0.775, -0.16) // keyboard
    if (rng() < 0.7) kit.plane('paperM', 0xffffff, 0.24, 0.32, (rng() - 0.5) * 0.9, 0.77, -0.05 - rng() * 0.15, null, -Math.PI / 2, 0, rng() * 3)
    if (rng() < 0.4) kit.cyl('matte', 0xd8d2c0, 0.035, 0.09, 'y', (rng() - 0.5) * 1.2, 0.81, -0.1, 10) // mug
    if (rng() < 0.3) kit.box('matte', 0x2c2c30, 0.22, 0.06, 0.16, 0.62, 0.79, 0.18) // phone
    // chair, pushed in or abandoned at an angle of approach (cluster rotY does the work)
    kit.box('matte', 0x3a4148, 0.48, 0.05, 0.46, 0, 0.47, -0.88)
    kit.box('matte', 0x3a4148, 0.46, 0.55, 0.05, 0, 0.82, -1.1, -0.12)
    kit.cyl('rust', 0x8b8f94, 0.028, 0.44, 'y', 0, 0.24, -0.88, 10)
    kit.cyl('matte', 0x2c2c30, 0.27, 0.03, 'y', 0, 0.03, -0.88, 14)
    const mp = framePoint(x, z, nx, nz, (rng() - 0.5) * 0.15, 0.22)
    monitors[(rng() * 3) | 0].push({ x: mp.x, y: 0.77, z: mp.z, rotY: rotY + Math.PI + (rng() - 0.5) * 0.35 })
    addBoxCollider(x, z, 1.8, 2.0, rotY)
  }
  {
    let clusters = 0
    for (const c of level.reachableCells) {
      if (clusters >= 130) break
      if (!level.inCubicleZone(c.x, c.z) || level.roomTypeAtCell(c.x, c.z)) continue
      if (rng() > 0.52) continue
      const cc = level.cellCenter(c.x, c.z)
      const x = cc.x + (rng() - 0.5) * 2.2, z = cc.z + (rng() - 0.5) * 2.2
      if (nearDoor(x, z, 2.4 * 2.4)) continue
      const rotY = ((rng() * 4) | 0) * Math.PI / 2 + (rng() - 0.5) * 0.3
      deskCluster(x, z, rotY)
      clusters++
    }
  }
  // corridor dressing against the walls: plants, coolers, copiers, cabinets
  const serverCenter = level.cellCenter(28, 28)
  {
    const placed = []
    const spots = [...faceSpots].sort(() => rng() - 0.5)
    const plantAt = (s) => {
      kit.at(s.x, s.z, s.nx, s.nz)
      kit.cyl('matte', 0x6e4a34, 0.19, 0.34, 'y', 0, 0.17, 0.28, 12)
      kit.cyl('wood', 0x4a5a3a, 0.03, 0.8, 'y', 0, 0.7, 0.28, 8)
      for (let i = 0; i < 3; i++) kit.ball('matte', 0x3f6038, 0.3 - i * 0.05, (rng() - 0.5) * 0.3, 1.15 + i * 0.22, 0.28 + (rng() - 0.5) * 0.2, 0.8)
    }
    const coolerAt = (s) => {
      kit.at(s.x, s.z, s.nx, s.nz)
      kit.box('paint', 0xd8d8d2, 0.36, 0.95, 0.36, 0, 0.48, 0.3)
      kit.cyl('matte', 0x9fc8d8, 0.15, 0.38, 'y', 0, 1.14, 0.3, 14)
      kit.box('matte', 0x6a7076, 0.2, 0.08, 0.05, 0, 0.82, 0.5)
    }
    const copierAt = (s) => {
      kit.at(s.x, s.z, s.nx, s.nz)
      kit.box('paint', 0xb0b4b4, 0.95, 1.0, 0.62, 0, 0.5, 0.42)
      kit.box('matte', 0x3a3f42, 0.85, 0.06, 0.55, 0, 1.03, 0.42)
      kit.box('glow', new THREE.Color(0.3, 1.4, 0.5), 0.1, 0.03, 0.02, 0.3, 0.92, 0.74)
      kit.plane('paperM', 0xffffff, 0.3, 0.42, 0, 1.07, 0.42, null, -Math.PI / 2, 0, 0.2)
    }
    let made = 0
    for (const s of spots) {
      if (made >= 34) break
      if (s.room === 'serverroom') continue
      if (nearDoor(s.x, s.z, 2.2 * 2.2)) continue
      if (placed.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < 3.4)) continue
      if (Math.hypot(s.x - level.spawnWorld.x, s.z - level.spawnWorld.z) < 4) continue
      const kind = (rng() * 4) | 0
      if (kind === 0) plantAt(s)
      else if (kind === 1) coolerAt(s)
      else if (kind === 2) copierAt(s)
      else roomItem(kit, { item: 'cabinet', x: s.x, z: s.z, nx: s.nx, nz: s.nz }, rng, WALL_H)
      const cp = framePoint(s.x, s.z, s.nx, s.nz, 0, 0.35)
      addBoxCollider(cp.x, cp.z, 0.9, 0.6, Math.atan2(s.nx, s.nz))
      placed.push(s)
      made++
    }
    // posters where morale needs them
    const posterTex = track(posterTexture(), 'tex')
    let posters = 0
    for (const s of spots) {
      if (posters >= 3) break
      if (s.room || nearDoor(s.x, s.z, 2 * 2)) continue
      signPlane(posterTex, 0.85, 1.13, s.x + s.nx * 0.05, 1.8, s.z + s.nz * 0.05, s.nx, s.nz)
      posters++
    }
  }

  // ---------- room dressing ----------
  const securityScreen = { canvas: null, ctx: null, tex: null }
  function drawSecurityCam(g, W, H, t, px, pz) {
    g.fillStyle = '#0c0f12'; g.fillRect(0, 0, W, H)
    for (let i = 0; i < 500; i++) {
      const v = 20 + Math.random() * 50 | 0
      g.fillStyle = `rgb(${v},${v + 6},${v + 4})`
      g.fillRect(Math.random() * W, Math.random() * H, 3, 2)
    }
    g.fillStyle = '#39424a'
    g.fillRect(40, 60, 150, 90); g.fillRect(300, 60, 170, 90); g.fillRect(120, 130, 270, 14)
    // the desk, and — when someone is in the room — whoever is at it
    g.fillStyle = '#4a4238'; g.fillRect(180, 190, 160, 16)
    if (Math.hypot(px - 145, pz - 15) < 55) { // the wanderer is in the Security Office right now
      g.fillStyle = '#c9cfd4'
      g.beginPath(); g.ellipse(W / 2, 150, 13, 18, 0, 0, 7); g.fill()
      g.fillRect(W / 2 - 16, 165, 32, 34)
    }
    g.fillStyle = '#d8e2ea'; g.font = 'bold 22px monospace'
    g.fillText('CAM 03 — SECURITY', 14, 26)
    const d = new Date()
    g.fillText(`REC ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`, 14, H - 14)
  }
  let omegaLight = null
  {
    const boR = rectW(roomOf('baseomega'))
    const bcx = (boR.x0 + boR.x1) / 2, bcz = (boR.z0 + boR.z1) / 2
    kit.at(0, 0, 0, 1)
    // bunks along the south wall
    for (let i = 0; i < 3; i++) {
      const bx = boR.x0 + 1.6 + i * 3.1
      kit.box('rust', 0x6a7076, 2.0, 0.1, 0.95, bx, 0.32, boR.z1 - 0.75)
      kit.box('rust', 0x6a7076, 2.0, 0.08, 0.95, bx, 1.25, boR.z1 - 0.75)
      for (const sx of [-0.92, 0.92]) for (const sz of [-0.4, 0.4]) kit.box('rust', 0x6a7076, 0.06, 1.3, 0.06, bx + sx, 0.65, boR.z1 - 0.75 + sz)
      kit.box('matte', 0x5c6650, 1.9, 0.09, 0.85, bx, 0.42, boR.z1 - 0.75)
      kit.box('matte', 0x7a7f74, 1.9, 0.08, 0.85, bx, 1.34, boR.z1 - 0.75)
      kit.box('matte', 0xe2dcc8, 0.4, 0.07, 0.5, bx - 0.65, 0.5, boR.z1 - 0.75)
      colliders.push({ minX: bx - 1.05, maxX: bx + 1.05, minZ: boR.z1 - 1.3, maxZ: boR.z1 - 0.2 })
    }
    // lockers along the west wall (clear of the elevator)
    for (let i = 0; i < 4; i++) {
      const lz = boR.z0 + 1.4 + i * 2.2
      if (Math.abs(lz - (29.5 * CELL)) < 2.6) continue
      kit.box('paint', 0x5f6f7a, 0.45, 2.0, 1.9, boR.x0 + 0.25, 1.0, lz)
      colliders.push({ minX: boR.x0 - 0.05, maxX: boR.x0 + 0.5, minZ: lz - 0.95, maxZ: lz + 0.95 })
    }
    // folding tables with lanterns, noticeboard, crate stack
    for (const [tx, tz] of [[bcx - 2.2, bcz - 1], [bcx + 2.4, bcz + 1.6]]) {
      kit.box('wood', 0x8f7e66, 2.2, 0.05, 0.9, tx, 0.74, tz)
      for (const sx of [-1, 1]) for (const sz of [-0.36, 0.36]) kit.box('rust', 0x6a7076, 0.05, 0.72, 0.05, tx + sx, 0.36, tz + sz)
      kit.box('glow', new THREE.Color(1.6, 1.05, 0.42), 0.16, 0.2, 0.16, tx, 0.87, tz)
      colliders.push({ minX: tx - 1.1, maxX: tx + 1.1, minZ: tz - 0.5, maxZ: tz + 0.5 })
    }
    omegaLight = new THREE.PointLight(0xffd9a0, 2.4, 11, 2)
    omegaLight.position.set(bcx, 1.6, bcz)
    group.add(omegaLight)
    signPlane(signTexture(['BASE OMEGA'], { bg: '#26324a', ink: '#e9d9a0', fs: 58 }), 2.4, 0.66, bcx, 2.5, boR.z1 - 0.06, 0, -1)
    // directory board by the north door: where everything is
    const boardTex = track(canvasTex(512, 384, (g, W2, H2) => {
      g.fillStyle = '#dcd6c2'; g.fillRect(0, 0, W2, H2)
      g.strokeStyle = '#26324a'; g.lineWidth = 8; g.strokeRect(10, 10, W2 - 20, H2 - 20)
      g.fillStyle = '#26324a'; g.textAlign = 'center'
      g.font = 'bold 40px Arial'; g.fillText('LEVEL 4 — DIRECTORY', W2 / 2, 62)
      g.font = 'bold 30px Arial'; g.textAlign = 'left'
      const rows = [
        ['STAIRWELL (south, centre)', '↓ Level 5'],
        ['SECURITY OFFICE', 'north-east'],
        ['EXECUTIVE SUITE', 'north-west'],
        ['BREAK ROOM', 'west-centre'],
        ['SERVER WING', 'south-east — lights out'],
        ['You are here', 'BASE OMEGA']
      ]
      rows.forEach((r, i) => { g.fillText(r[0], 36, 128 + i * 42); g.fillText(r[1], 330, 128 + i * 42) })
    }), 'tex')
    signPlane(boardTex, 2.0, 1.5, boR.x1 - 0.06, 1.8, bcz, -1, 0)
  }
  {
    // Security Office: desk, phone, the four screens, keycard hook
    const secR = rectW(roomOf('security'))
    const scx = (secR.x0 + secR.x1) / 2, scz = (secR.z0 + secR.z1) / 2
    kit.at(0, 0, 0, 1)
    kit.box('wood', 0x6e5a40, 2.4, 0.06, 1.0, scx, 0.76, scz - 1.2)
    kit.box('paint', 0x4a5058, 0.7, 0.72, 0.9, scx - 0.8, 0.37, scz - 1.2)
    kit.box('paint', 0x4a5058, 0.7, 0.72, 0.9, scx + 0.8, 0.37, scz - 1.2)
    colliders.push({ minX: scx - 1.25, maxX: scx + 1.25, minZ: scz - 1.75, maxZ: scz - 0.65 })
    kit.box('matte', 0x1c1e20, 0.24, 0.07, 0.3, scx + 0.7, 0.83, scz - 1.35) // the phone
    deskCluster(secR.x0 + 2.2, secR.z0 + 2.2, Math.PI / 2)
    deskCluster(secR.x1 - 2.2, secR.z1 - 2.2, -Math.PI / 2)
    roomItem(kit, { item: 'cabinet', x: secR.x1, z: scz, nx: -1, nz: 0 }, rng, WALL_H)
    colliders.push({ minX: secR.x1 - 0.7, maxX: secR.x1 + 0.05, minZ: scz - 1.4, maxZ: scz + 1.4 })
    // wall screens: two static noise feeds + CAM 03, this room
    const camStatic = (label) => track(canvasTex(384, 224, (g, W2, H2) => {
      g.fillStyle = '#10141a'; g.fillRect(0, 0, W2, H2)
      for (let i = 0; i < 900; i++) {
        const v = 26 + Math.random() * 60 | 0
        g.fillStyle = `rgb(${v},${v + 6},${v + 6})`; g.fillRect(Math.random() * W2, Math.random() * H2, 3, 2)
      }
      g.fillStyle = 'rgba(216,226,234,0.85)'; g.font = 'bold 18px monospace'
      g.fillText(label, 10, 24)
    }), 'tex')
    for (const [sx2, lbl] of [[-2.3, 'CAM 01 — LOBBY'], [2.3, 'CAM 02 — CORRIDOR']]) {
      const m = new THREE.Mesh(track(new THREE.PlaneGeometry(1.5, 0.88), 'geo'),
        track(new THREE.MeshBasicMaterial({ map: camStatic(lbl) }), 'mat'))
      m.position.set(scx + sx2, 2.0, secR.z0 + 0.14)
      group.add(m)
      const bez = new THREE.Mesh(track(new THREE.BoxGeometry(1.6, 0.98, 0.05), 'geo'),
        track(new THREE.MeshStandardMaterial({ color: 0x22242a, roughness: 0.5 }), 'mat'))
      bez.position.set(scx + sx2, 2.0, secR.z0 + 0.1)
      group.add(bez)
    }
    {
      const c = document.createElement('canvas'); c.width = 512; c.height = 288
      securityScreen.canvas = c
      securityScreen.ctx = c.getContext('2d')
      securityScreen.tex = track(new THREE.CanvasTexture(c), 'tex')
      securityScreen.tex.colorSpace = THREE.SRGBColorSpace
      drawSecurityCam(securityScreen.ctx, 512, 288, 0, level.spawnWorld.x, level.spawnWorld.z)
      const bez = new THREE.Mesh(track(new THREE.BoxGeometry(1.9, 1.12, 0.05), 'geo'),
        track(new THREE.MeshStandardMaterial({ color: 0x22242a, roughness: 0.5 }), 'mat'))
      bez.position.set(scx, 2.05, secR.z0 + 0.1)
      const m = new THREE.Mesh(track(new THREE.PlaneGeometry(1.78, 1.0), 'geo'),
        track(new THREE.MeshBasicMaterial({ map: securityScreen.tex }), 'mat'))
      m.position.set(scx, 2.05, secR.z0 + 0.14)
      group.add(bez, m)
    }
    // duty clock, frozen at 4:47 like everything else
    kit.at(secR.x0 + 0.2, scz, 1, 0)
    kit.cyl('matte', 0xe8e4da, 0.3, 0.05, 'z', 0, 2.35, 0.03, 24)
    kit.box('matte', 0x1c1c1e, 0.03, 0.2, 0.02, 0.08, 2.42, -0.01, 0, 0, -0.7)
    kit.box('matte', 0x1c1c1e, 0.025, 0.26, 0.02, -0.05, 2.47, -0.01, 0, 0, 2.4)
    kit.at(0, 0, 0, 1)
  }
  {
    // Executive suite: big desk, sofa, lamp, good supplies
    const exR = rectW(roomOf('executive'))
    const ecx = (exR.x0 + exR.x1) / 2, ecz = (exR.z0 + exR.z1) / 2
    kit.at(0, 0, 0, 1)
    kit.box('wood', 0x5c4630, 2.6, 0.08, 1.3, ecx, 0.78, ecz - 2.4)
    kit.box('wood', 0x4e3b28, 0.8, 0.74, 1.1, ecx - 0.85, 0.38, ecz - 2.4)
    kit.box('wood', 0x4e3b28, 0.8, 0.74, 1.1, ecx + 0.85, 0.38, ecz - 2.4)
    kit.box('glow', new THREE.Color(1.5, 1.1, 0.5), 0.34, 0.05, 0.24, ecx - 0.9, 0.95, ecz - 2.6) // desk lamp
    colliders.push({ minX: ecx - 1.35, maxX: ecx + 1.35, minZ: ecz - 3.1, maxZ: ecz - 1.7 })
    roomItem(kit, { item: 'sofa', x: exR.x0 + 0.4, z: ecz, nx: 1, nz: 0 }, rng, WALL_H)
    colliders.push({ minX: exR.x0 - 0.05, maxX: exR.x0 + 1.0, minZ: ecz - 1.0, maxZ: ecz + 1.0 })
    roomItem(kit, { item: 'cabinet', x: ecx - 3.4, z: exR.z0, nx: 0, nz: 1 }, rng, WALL_H)
    colliders.push({ minX: ecx - 4.8, maxX: ecx - 2.0, minZ: exR.z0 - 0.05, maxZ: exR.z0 + 0.6 })
    const lampL = new THREE.PointLight(0xffd9a0, 1.6, 7, 2)
    lampL.position.set(ecx - 0.9, 1.3, ecz - 2.6)
    group.add(lampL)
  }
  for (const [roomType, board] of [['meetinga', true], ['meetingb', false]]) {
    const mr = rectW(roomOf(roomType))
    const mcx = (mr.x0 + mr.x1) / 2, mcz = (mr.z0 + mr.z1) / 2
    kit.at(0, 0, 0, 1)
    kit.box('wood', 0x8f7e66, 3.6, 0.06, 1.4, mcx, 0.75, mcz)
    for (const sx of [-1.6, 1.6]) for (const sz of [-0.55, 0.55]) kit.box('rust', 0x6a7076, 0.07, 0.73, 0.07, mcx + sx, 0.37, mcz + sz)
    colliders.push({ minX: mcx - 1.85, maxX: mcx + 1.85, minZ: mcz - 0.75, maxZ: mcz + 0.75 })
    for (const s of [-1, 1]) for (const off of [-1.2, 0, 1.2]) {
      kit.box('matte', 0x3a4148, 0.48, 0.05, 0.46, mcx + off, 0.47, mcz + s * 1.15)
      kit.box('matte', 0x3a4148, 0.46, 0.5, 0.05, mcx + off, 0.8, mcz + s * 1.38)
    }
    kit.box('paint', 0x22242a, 0.5, 0.18, 0.4, mcx, WALL_H - 0.5, mcz) // projector, long dark
    kit.cyl('matte', 0x101214, 0.07, 0.12, 'z', mcx, WALL_H - 0.5, mcz - 0.26, 12)
    if (board) {
      const wb = track(whiteboardTexture(), 'tex')
      signPlane(wb, 2.6, 1.62, mcx, 1.75, mr.z0 + 0.16, 0, 1)
    }
    if (roomType === 'meetingb') {
      // one chair has been pushed against the wall, facing it. nobody remembers.
      kit.box('matte', 0x3a4148, 0.48, 0.05, 0.46, mr.x0 + 0.7, 0.47, mr.z0 + 0.7)
      kit.box('matte', 0x3a4148, 0.46, 0.5, 0.05, mr.x0 + 0.7, 0.8, mr.z0 + 0.5)
    }
  }
  {
    // Break room: vending machines, cooler, counter, round tables
    const brR = rectW(roomOf('breakroom'))
    const brcx = (brR.x0 + brR.x1) / 2, brcz = (brR.z0 + brR.z1) / 2
    const vendTex = track(vendingTexture(), 'tex')
    const vendAt = (x, z, rotY) => {
      const nx = Math.sin(rotY), nz = Math.cos(rotY)
      kit.at(x, z, nx, nz)
      kit.box('paint', 0x7a2f22, 1.05, 1.9, 0.72, 0, 0.95, 0.36)
      const front = new THREE.Mesh(track(new THREE.PlaneGeometry(0.85, 1.5), 'geo'),
        track(new THREE.MeshBasicMaterial({ map: vendTex }), 'mat'))
      const fp = framePoint(x, z, nx, nz, 0, 0.02)
      front.position.set(fp.x, 1.15, fp.z)
      front.rotation.y = Math.atan2(nx, nz)
      group.add(front)
      addBoxCollider(x, z, 1.1, 0.8, rotY)
    }
    vendAt(brR.x0 + 0.75, brR.z0 + 0.7, 0)
    vendAt(brR.x0 + 2.1, brR.z0 + 0.7, 0)
    vendAt(brR.x1 - 0.75, brcz, -Math.PI / 2) // the third, against the east wall, still humming
    kit.at(0, 0, 0, 1)
    // counter with microwave along the south wall
    kit.box('paint', 0x9aa49c, 4.2, 0.9, 0.6, brcx - 2, 0.45, brR.z1 - 0.35)
    kit.box('wood', 0x8f7e66, 4.3, 0.05, 0.68, brcx - 2, 0.93, brR.z1 - 0.35)
    kit.box('matte', 0xd8d4c8, 0.55, 0.34, 0.4, brcx - 3.2, 1.13, brR.z1 - 0.35)
    kit.box('matte', 0x14161a, 0.4, 0.22, 0.02, brcx - 3.2, 1.13, brR.z1 - 0.56)
    colliders.push({ minX: brcx - 4.2, maxX: brcx + 0.2, minZ: brR.z1 - 0.7, maxZ: brR.z1 - 0.05 })
    for (const [tx, tz] of [[brcx + 2.2, brcz + 1.4], [brcx - 1.4, brcz - 2.2]]) {
      kit.cyl('paint', 0xb8bcb8, 0.55, 0.04, 'y', tx, 0.73, tz, 20)
      kit.cyl('rust', 0x6a7076, 0.05, 0.71, 'y', tx, 0.36, tz, 10)
      for (let i = 0; i < 3; i++) {
        const a = i * 2.1 + 0.6
        kit.box('matte', 0x3a4148, 0.46, 0.05, 0.44, tx + Math.cos(a) * 1.0, 0.47, tz + Math.sin(a) * 1.0)
        kit.box('matte', 0x3a4148, 0.44, 0.48, 0.05, tx + Math.cos(a) * 1.2, 0.78, tz + Math.sin(a) * 1.2)
      }
      colliders.push({ minX: tx - 0.6, maxX: tx + 0.6, minZ: tz - 0.6, maxZ: tz + 0.6 })
    }
  }
  {
    // Server room: two rows of racks that never slept
    const srR = rectW(roomOf('serverroom'))
    kit.at(0, 0, 0, 1)
    const rackGlow = [new THREE.Color(0.3, 1.6, 0.5), new THREE.Color(1.5, 1.2, 0.3), new THREE.Color(0.4, 0.9, 1.6)]
    for (const rz of [srR.z0 + 2.4, srR.z0 + 4.6]) {
      for (let i = 0; i < 4; i++) {
        const rx = srR.x0 + 1.4 + i * 1.5
        kit.box('matte', 0x1e2124, 0.9, 2.1, 0.7, rx, 1.05, rz)
        for (let d = 0; d < 5; d++) {
          if (rng() < 0.35) continue
          kit.box('glow', rackGlow[(rng() * 3) | 0], 0.05, 0.03, 0.02, rx - 0.25 + d * 0.12, 0.4 + rng() * 1.5, rz - 0.36)
        }
      }
      colliders.push({ minX: srR.x0 + 0.9, maxX: srR.x1 - 0.9, minZ: rz - 0.4, maxZ: rz + 0.4 })
    }
    kit.box('rust', 0x6a7076, srR.x1 - srR.x0 - 1, 0.08, 0.3, (srR.x0 + srR.x1) / 2, 2.5, srR.z0 + 3.5) // cable tray
  }

  // flush the kit, then build the instanced monitors
  kit.flush(group, materials, track)
  {
    const frameParts = []
    const f1 = new THREE.BoxGeometry(0.54, 0.34, 0.035); f1.translate(0, 0.32, 0); frameParts.push(f1)
    const f2 = new THREE.BoxGeometry(0.06, 0.2, 0.05); f2.translate(0, 0.08, -0.01); frameParts.push(f2)
    const f3 = new THREE.BoxGeometry(0.24, 0.02, 0.18); f3.translate(0, 0.01, 0); frameParts.push(f3)
    const frameGeo = track(mergeGeometries(frameParts), 'geo')
    frameParts.forEach((g) => g.dispose())
    const frameMat = track(new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.5 }), 'mat')
    const screenGeo = track(new THREE.PlaneGeometry(0.5, 0.3), 'geo')
    screenGeo.translate(0, 0.32, 0.021)
    const allMon = monitors.flat()
    const frames = new THREE.InstancedMesh(frameGeo, frameMat, allMon.length)
    allMon.forEach((m2, i) => {
      dummy.position.set(m2.x, m2.y, m2.z); dummy.rotation.set(-0.06, m2.rotY, 0); dummy.scale.set(1, 1, 1)
      dummy.updateMatrix(); frames.setMatrixAt(i, dummy.matrix)
    })
    frames.castShadow = true
    group.add(frames)
    const screenMats = group.userData.screenMats = [0, 1, 2].map((k) => track(new THREE.MeshBasicMaterial({ map: track(screenTexture(k), 'tex') }), 'mat'))
    monitors.forEach((list, k) => {
      if (!list.length) return
      const inst = new THREE.InstancedMesh(screenGeo, screenMats[k], list.length)
      list.forEach((m2, i) => {
        dummy.position.set(m2.x, m2.y, m2.z); dummy.rotation.set(-0.06, m2.rotY, 0); dummy.scale.set(1, 1, 1)
        dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix)
      })
      group.add(inst)
    })
  }

  // ---------- fixtures: ceiling troffers, mostly honest ----------
  const fixtures = []
  const housingGeo = track(new THREE.BoxGeometry(1.24, 0.055, 0.34), 'geo')
  const glowPanelGeo = track(new THREE.PlaneGeometry(1.12, 0.26), 'geo')
  glowPanelGeo.rotateX(Math.PI / 2)
  const housingMat = track(new THREE.MeshStandardMaterial({ color: 0x8a8f8c, metalness: 0.4, roughness: 0.6 }), 'mat')
  const glowPanelMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }), 'mat')
  const housingX = [], glowX = []
  const DEAD = new THREE.Color(0.06, 0.06, 0.06)
  function addFixture(x, z, state, zone) {
    const f = { x, z, y: WALL_H - 0.09, state, zone, value: state === 'dead' ? 0 : 1, phase: rng() * 100 }
    const rotY = (fixtures.length % 2) * Math.PI / 2
    housingX.push({ x, y: f.y + 0.03, z, rotY })
    glowX.push({ x, y: f.y - 0.005, z, rotY })
    fixtures.push(f)
    return f
  }
  for (const c of level.reachableCells) {
    const rt = level.roomTypeAtCell(c.x, c.z)
    const zone = rt || 'hall'
    const nearSpawn = Math.abs(c.x - level.spawn.x) + Math.abs(c.z - level.spawn.z) <= 2
    const dark = level.inDarkZone(c.x, c.z)
    const density = rt === 'baseomega' ? 0.85 : rt === 'serverroom' ? 0.2 : dark ? 0.08
      : rt === 'security' || rt === 'executive' ? 0.55 : level.inCubicleZone(c.x, c.z) ? 0.6 : 0.48
    if (!nearSpawn && rng() > density) continue
    let state = 'steady'
    const r = rng()
    if (dark) state = rt === 'serverroom' ? (r < 0.82 ? 'dead' : 'flicker') : (r < 0.78 ? 'dead' : 'flicker')
    else if (rt === 'baseomega') state = r < 0.06 ? 'flicker' : 'steady'
    else if (r < 0.07) state = 'dead'
    else if (r < 0.24) state = 'flicker'
    const cc = level.cellCenter(c.x, c.z)
    addFixture(cc.x + (rng() - 0.5) * 1.2, cc.z + (rng() - 0.5) * 1.2, state, zone)
  }
  const housingInst = new THREE.InstancedMesh(housingGeo, housingMat, housingX.length)
  housingX.forEach((t2, i) => {
    dummy.position.set(t2.x, t2.y, t2.z); dummy.rotation.set(0, t2.rotY, 0); dummy.scale.set(1, 1, 1)
    dummy.updateMatrix(); housingInst.setMatrixAt(i, dummy.matrix)
  })
  group.add(housingInst)
  const glowInst = new THREE.InstancedMesh(glowPanelGeo, glowPanelMat, glowX.length)
  glowX.forEach((t2, i) => {
    dummy.position.set(t2.x, t2.y, t2.z); dummy.rotation.set(0, t2.rotY, 0); dummy.scale.set(1, 1, 1)
    dummy.updateMatrix(); glowInst.setMatrixAt(i, dummy.matrix); glowInst.setColorAt(i, DEAD)
  })
  group.add(glowInst)

  // dust motes in the light
  {
    const DUST_N = 600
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
    dustMat.uniforms.uCamPos.value = new THREE.Vector3(0, 0, 0)
    const dust = new THREE.Points(dg, dustMat)
    dust.renderOrder = 7
    dust.frustumCulled = false
    group.add(dust)
    group.userData.dustMat = dustMat
  }
  const poolLights = []
  for (let i = 0; i < 6; i++) {
    const L = new THREE.PointLight(0xffffff, 0, 13, 1.8)
    L.position.set(-50, -10, -50)
    group.add(L)
    poolLights.push({ light: L, fixture: null })
  }
  // ---------- pickups: this level restocks you on purpose ----------
  const pickups = []
  const noteGeo = track(new THREE.PlaneGeometry(0.24, 0.32), 'geo')
  const noteMat = track(new THREE.MeshStandardMaterial({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide }), 'mat')
  const ringGeo = track(new THREE.RingGeometry(0.2, 0.28, 24), 'geo')
  ringGeo.rotateX(-Math.PI / 2)
  const ringMat = track(new THREE.MeshBasicMaterial({ color: 0xffe9b0, transparent: true, opacity: 0.5, depthWrite: false }), 'mat')
  const PROP = {
    almond: () => thermosMesh(rng), energy: energyBarMesh, battery: batteryMesh,
    flashlight: flashlightPropMesh, camcorder: camcorderPropMesh, silence: silenceMesh
  }
  function addPickup(type, x, y, z, noteId = null) {
    let mesh
    if (type === 'note') {
      mesh = new THREE.Group()
      const p = new THREE.Mesh(noteGeo, noteMat)
      p.rotation.set(-Math.PI / 2, 0, rng() * 3); p.position.y = 0.015
      mesh.add(p)
    } else { mesh = PROP[type](); mesh.rotation.y = rng() * 6.28 }
    mesh.position.set(x, y, z)
    const rec = { type, mesh, x, z, baseY: y, phase: rng() * 10, taken: false, spin: type !== 'note', noteId }
    const ring = rec.ring = new THREE.Mesh(ringGeo, ringMat)
    ring.position.set(x, y + 0.04, z); ring.renderOrder = 5
    mesh.userData.pickup = rec
    group.add(mesh, ring)
    pickups.push(rec)
    return rec
  }
  const boR2 = rectW(roomOf('baseomega')), secR2 = rectW(roomOf('security')), exR2 = rectW(roomOf('executive'))
  const maR2 = rectW(roomOf('meetinga')), mbR2 = rectW(roomOf('meetingb')), brR2 = rectW(roomOf('breakroom')), srR2 = rectW(roomOf('serverroom'))
  const cOf = (r) => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 })
  {
    const bc = cOf(boR2)
    addPickup('note', bc.x - 2.75, 0.77, bc.z - 1.35, 'l4-arrival')
    addPickup('almond', bc.x - 1.6, 0.77, bc.z - 0.7)
    addPickup('almond', bc.x + 2.95, 0.77, bc.z + 1.85)
    addPickup('flashlight', bc.x + 3.15, 0.77, bc.z + 1.3)
    addPickup('note', boR2.x0 + 1.6, 1.32, boR2.z1 - 0.75, 'l4-omega') // on the top bunk
    addPickup('battery', bc.x - 1.75, 0.77, bc.z - 1.3)
  }
  {
    const sc = cOf(secR2)
    addPickup('note', sc.x - 0.95, 0.8, sc.z - 1.0, 'l4-keycard')
    addPickup('battery', sc.x + 0.15, 0.8, sc.z - 1.45)
    addPickup('camcorder', sc.x - 1.05, 0.8, sc.z - 1.5)
    addPickup('almond', sc.x + 1.0, 0.8, sc.z - 0.85)
  }
  {
    const ec = cOf(exR2)
    addPickup('almond', ec.x + 0.4, 0.83, ec.z - 2.4)
    addPickup('almond', ec.x + 0.75, 0.83, ec.z - 2.2)
    addPickup('energy', ec.x - 0.2, 0.83, ec.z - 2.7)
    addPickup('note', ec.x + 0.1, 0.83, ec.z - 2.4, 'l4-windows')
    addPickup('silence', ec.x + 1.05, 0.83, ec.z - 2.75)
  }
  {
    const mc = cOf(maR2)
    addPickup('note', mc.x - 0.8, 0.79, mc.z + 0.2, 'l4-meeting')
    addPickup('almond', mc.x + 1.2, 0.79, mc.z - 0.3)
    addPickup('energy', mc.x + 0.4, 0.79, mc.z + 0.4)
    const mc2 = cOf(mbR2)
    addPickup('note', mc2.x + 0.9, 0.79, mc2.z - 0.2, 'l4-duller')
    addPickup('battery', mc2.x - 1.4, 0.79, mc2.z + 0.3)
  }
  {
    const bc = cOf(brR2)
    addPickup('almond', bc.x - 3.85, 0.97, brR2.z1 - 0.3)
    addPickup('almond', bc.x - 2.2, 0.97, brR2.z1 - 0.3)
    addPickup('almond', bc.x - 0.9, 0.97, brR2.z1 - 0.4)
    addPickup('energy', bc.x - 2.55, 0.97, brR2.z1 - 0.45)
    addPickup('note', bc.x - 1.5, 0.97, brR2.z1 - 0.35, 'l4-vending')
    addPickup('almond', bc.x + 2.2, 0.76, bc.z + 1.4)
    addPickup('energy', bc.x - 1.4, 0.76, bc.z - 2.2)
    addPickup('almond', brR2.x0 + 0.75, 0.03, brR2.z0 + 2.0)
    addPickup('almond', brR2.x0 + 2.1, 0.03, brR2.z0 + 2.0)
  }
  {
    const sc = cOf(srR2)
    addPickup('note', sc.x, 0.03, sc.z + 1.5, 'l4-late')
    addPickup('battery', sc.x - 3, 0.03, sc.z - 2.5)
    addPickup('battery', sc.x + 3.4, 0.03, sc.z + 2.2)
    addPickup('note', ex.x - 1.9, 0.03, ex.z - 1.7, 'l4-stairwell')
    // a little grace in the dark south-east, where the lights gave up
    const darkCells = level.reachableCells.filter((c) => level.inDarkZone(c.x, c.z) && !level.roomTypeAtCell(c.x, c.z))
    for (let i = 0; i < 3 && darkCells.length; i++) {
      const c = darkCells[(rng() * darkCells.length) | 0]
      const cc = level.cellCenter(c.x, c.z)
      addPickup(i === 0 ? 'almond' : 'battery', cc.x + (rng() - 0.5) * 2, 0.03, cc.z + (rng() - 0.5) * 2)
    }
  }

  // ---------- the Dullers: they stand in the far cubicles, and do not move ----------
  const dullers = level.dullerSpots.map((s) => {
    const g = new THREE.Group()
    const robeMat = track(new THREE.MeshStandardMaterial({ color: 0x83868b, roughness: 0.95 }), 'mat')
    const skinMat = track(new THREE.MeshStandardMaterial({ color: 0xc9c1b0, roughness: 0.85 }), 'mat')
    const robe = new THREE.Mesh(track(new THREE.CylinderGeometry(0.17, 0.35, 1.45, 12), 'geo'), robeMat)
    robe.position.y = 0.72; robe.castShadow = true
    const shoulders = new THREE.Mesh(track(new THREE.SphereGeometry(0.21, 14, 10), 'geo'), robeMat)
    shoulders.scale.set(1.3, 0.68, 0.82); shoulders.position.y = 1.44; shoulders.castShadow = true
    const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.145, 16, 12), 'geo'), skinMat)
    head.scale.set(0.92, 1.2, 0.98); head.position.y = 1.7; head.castShadow = true
    const armGeo = track(new THREE.CylinderGeometry(0.032, 0.026, 0.98, 8), 'geo')
    const armL = new THREE.Mesh(armGeo, robeMat)
    armL.position.set(-0.27, 0.96, 0); armL.rotation.z = 0.06; armL.castShadow = true
    const armR = new THREE.Mesh(armGeo, robeMat)
    armR.position.set(0.27, 0.96, 0); armR.rotation.z = -0.06; armR.castShadow = true
    g.add(robe, shoulders, head, armL, armR)
    g.position.set(s.x, 0, s.z)
    g.rotation.y = rng() * 6.28
    colliders.push({ minX: s.x - 0.28, maxX: s.x + 0.28, minZ: s.z - 0.28, maxZ: s.z + 0.28 })
    group.add(g)
    return { x: s.x, z: s.z, seen: false, group: g }
  })

  // ---------- quest state: keycard, phone, stairwell ----------
  const state = { hasKeycard: false }
  const playerEffect = { slow: 1, sanity: 0, duller: 0 }
  const secC = cOf(secR2)
  const phonePos = { x: secC.x + 0.7, z: secC.z - 1.35 }
  let keycardG = null
  {
    keycardG = keycardMesh()
    keycardG.position.set(secC.x - 0.55, 0.8, secC.z - 1.05)
    keycardG.rotation.y = rng() * 3
    group.add(keycardG)
    addUse({ kind: 'keycard', prompt: 'Take the <b>staff keycard</b>', range: 2.6 },
      { x: secC.x - 0.55, z: secC.z - 1.05, nx: 0, nz: 1 }, 0.55, 0.5, 0.88, 0.3)
    addUse({ kind: 'phone', prompt: 'Answer the <b>phone</b>', range: 2.4 },
      { x: phonePos.x, z: phonePos.z, nx: 0, nz: 1 }, 0.5, 0.45, 0.9, 0.3)
  }
  let phoneRingT = 16
  let denyT = 0
  let camT = 0
  let lastRoom = null
  let hereRoom = null
  const eyeP = { x: level.spawnWorld.x, z: level.spawnWorld.z }
  const trapGrabbed = windowRecs.map(() => false)

  function blockedTo(ax, az, bx, bz) {
    // Segment test that ignores any collider containing either endpoint —
    // otherwise the desk/table a pickup sits on (and a Duller's own body)
    // vetoes it forever, since the target point is inside that AABB.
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
  const canReach = (rec) => !!rec.kind || !blockedTo(eyeP.x, eyeP.z, rec.x, rec.z)

  function nearestOnFixture(x, z) {
    let best = null, bd = Infinity
    for (const f of fixtures) {
      const d = (f.x - x) ** 2 + (f.z - z) ** 2
      if (d < bd) { bd = d; best = f }
    }
    return { fixture: best, dist: Math.sqrt(bd) }
  }
  function litNear(x, z) {
    const n = nearestOnFixture(x, z)
    const v = n.fixture ? n.fixture.value : 0
    return Math.max(0.07, Math.min(1, v * Math.max(0, 1 - n.dist / 13) + 0.07))
  }
  function gazeIntensity(camPos, camDir) {
    if (!camDir) return 0
    let g = 0
    for (const d of dullers) {
      const dx = d.x - camPos.x, dz = d.z - camPos.z
      const dist = Math.hypot(dx, dz)
      if (dist > 18 || dist < 0.01) continue
      if ((dx * camDir.x + dz * camDir.z) / dist > 0.94) g = Math.max(g, 0.85 - dist / 34)
    }
    for (const r of windowRecs) {
      if (r.grabbed) continue
      const dx = r.x - camPos.x, dz = r.z - camPos.z
      const dist = Math.hypot(dx, dz)
      if (dist > 3.4 || dist < 0.01) continue
      if ((dx * camDir.x + dz * camDir.z) / dist > 0.5) g = Math.max(g, 0.6 * (1 - dist / 4.5))
    }
    return Math.min(1, Math.max(0, g))
  }
  const inSafe = (x, z) => level.roomTypeAtCell(...Object.values(cellOf(x, z))) === 'baseomega'
  function crossedExit(x, z) {
    return doorState.open > 0.6 && z > ex.z + 1.3 && Math.abs(x - ex.x) < ex.width / 2
  }
  function exitProximity(x, z) {
    const d = Math.hypot(x - ex.x, z - (ex.z - 1))
    const base = doorState.open > 0.4 ? 1 - d / 10 : (1 - d / 6) * 0.45
    return Math.max(0, Math.min(1, base))
  }

  function interact(rec) {
    if (!rec) return
    if (rec.kind === 'back') { events.push({ type: 'back' }); return }
    if (rec.kind === 'keycard') {
      if (state.hasKeycard) return
      state.hasKeycard = true
      rec.disabled = true
      if (keycardG) keycardG.visible = false
      events.push({ type: 'keycardTaken' })
      return
    }
    if (rec.kind === 'phone') {
      phoneRingT = 150 + rng() * 60
      events.push({ type: 'phoneAnswer' })
      return
    }
    if (rec.kind === 'exitdoor') {
      if (doorState.opening || doorState.open >= 1) return
      if (!state.hasKeycard) {
        denyT = 0.7
        if (readerLampMat) readerLampMat.color.set(0xff2a22)
        events.push({ type: 'keycardDenied' })
        return
      }
      doorState.opening = true
      if (readerLampMat) readerLampMat.color.set(0x2aff66)
      rec.disabled = true
      rec.prompt = 'The stairwell is open. <b>Down.</b>'
      events.push({ type: 'stairOpen' })
      return
    }
    if (rec.kind === 'window') {
      if (rec.grabbed) return
      rec.grabbed = true
      rec.disabled = true
      const wi = windowRecs.indexOf(rec)
      if (wi >= 0) trapGrabbed[wi] = true
      events.push({ type: 'trapSpring', x: rec.x, z: rec.z })
    }
  }

  // ---------- per-frame ----------
  const zoneGlowCol = {}
  for (const k in ZONE_LIGHT) zoneGlowCol[k] = ZONE_LIGHT[k][0]
  const tmpCol = new THREE.Color()
  const poolScratch = []
  const screenMats = group.userData.screenMats || []
  function update(dt, t, px, pz, camPos, opts) {
    const live = !opts || opts.playing !== false
    eyeP.x = px; eyeP.z = pz
    // troffer flicker → instance colours
    let dirty = false
    for (let i = 0; i < fixtures.length; i++) {
      const f = fixtures[i]
      let v
      if (f.state === 'dead') v = 0
      else if (f.state === 'steady') v = 1
      else {
        const n = Math.sin(t * 43.7 + f.phase * 17.3) * Math.sin(t * 11.9 + f.phase * 7.1) + 0.5 * Math.sin(t * 71.3 + f.phase * 29.7)
        v = n > 0.85 ? 0.08 : n > 0.35 ? 0.45 : 0.95
      }
      if (Math.abs(v - f.value) > 0.03) {
        f.value = v
        tmpCol.copy(zoneGlowCol[f.zone] || zoneGlowCol.hall).multiplyScalar(v)
        if (v <= 0.001) tmpCol.copy(DEAD)
        glowInst.setColorAt(i, tmpCol)
        dirty = true
      }
    }
    if (dirty && glowInst.instanceColor) glowInst.instanceColor.needsUpdate = true
    // pool lights follow the nearest lit troffers
    poolScratch.length = 0
    for (const f of fixtures) {
      if (f.value < 0.25) continue
      const d = (f.x - px) ** 2 + (f.z - pz) ** 2
      if (d < 324) poolScratch.push([d, f])
    }
    poolScratch.sort((a, b) => a[0] - b[0])
    for (let i = 0; i < poolLights.length; i++) {
      const pl = poolLights[i]
      const cand = poolScratch[i]
      if (!cand) { pl.light.intensity = 0; pl.fixture = null; continue }
      const f = cand[1]
      pl.fixture = f
      pl.light.position.set(f.x, f.y - 0.18, f.z)
      pl.light.color.copy(ZONE_LIGHT[f.zone] ? ZONE_LIGHT[f.zone][1] : ZONE_LIGHT.hall[1])
      pl.light.intensity = 3.0 * f.value
    }
    // dust + safe-room lantern breathing
    const dustMat = group.userData.dustMat
    if (dustMat) {
      dustMat.uniforms.uTime.value = t
      if (camPos) dustMat.uniforms.uCamPos.value.copy(camPos)
    }
    if (omegaLight) omegaLight.intensity = 2.4 * (0.93 + 0.07 * Math.sin(t * 7.3) * Math.sin(t * 3.1 + 1.7))
    // monitors: mostly steady, one of them dreams in glitches
    screenMats.forEach((m2, k) => {
      const glitch = k === 2 && Math.sin(t * 0.83 + 2) > 0.992
      m2.color.setScalar(glitch ? 0.35 : 0.94 + 0.06 * Math.sin(t * 13 + k * 7) * Math.sin(t * 3.7 + k))
    })
    // security camera redraws a few times a second
    camT -= dt
    if (camT <= 0 && securityScreen.ctx) {
      camT = 0.3
      drawSecurityCam(securityScreen.ctx, 512, 288, t, px, pz)
      securityScreen.tex.needsUpdate = true
    }
    // stairwell door swing + reader lamp denial decay
    if (doorState.opening && doorState.open < 1) {
      doorState.open = Math.min(1, doorState.open + dt * 0.55)
      const e = 1 - (1 - doorState.open) ** 2
      if (doorPivot) doorPivot.rotation.y = -1.85 * e
      if (doorState.open > 0.55 && exitCollider) {
        exitCollider.minX = exitCollider.maxX = 9000
        exitCollider.minZ = exitCollider.maxZ = 9000
      }
    }
    if (denyT > 0) {
      denyT -= dt
      if (denyT <= 0 && readerLampMat && !doorState.opening) readerLampMat.color.set(0x551111)
    }
    // trap windows breathe warm light until looked through
    trapLights.forEach((L, i) => {
      if (trapGrabbed[i]) L.intensity = Math.max(0, L.intensity - dt * 2.4)
      else L.intensity = 1.5 + Math.sin(t * 2.1 + i * 2.3) * 0.14
    })
    // the phone, whenever it wants to
    phoneRingT -= dt
    if (phoneRingT <= 0) {
      const d = Math.hypot(px - phonePos.x, pz - phonePos.z)
      if (d < 17) {
        if (live) events.push({ type: 'phoneRing', dist: d, x: phonePos.x, z: phonePos.z })
        phoneRingT = 26 + rng() * 24
      } else phoneRingT = 3
    }
    // pickups bob and spin
    for (const rec of pickups) {
      if (rec.taken) continue
      if (rec.spin) rec.mesh.rotation.y += dt * 0.9
      rec.mesh.position.y = rec.baseY + Math.sin(t * 2 + rec.phase) * 0.018
    }
    // room entries + first sightings
    const cell = cellOf(px, pz)
    const rt = level.roomTypeAtCell(cell.x, cell.z)
    hereRoom = rt
    if (live && rt && rt !== lastRoom) events.push({ type: 'roomEnter', room: rt })
    if (rt) lastRoom = rt
    let sanRate = 0
    const camDir = opts && opts.camDir
    if (camDir) {
      for (const d of dullers) {
        const dx = d.x - px, dz = d.z - pz
        const dist = Math.hypot(dx, dz)
        if (dist > 18 || dist < 0.01) continue
        const dot = (dx * camDir.x + dz * camDir.z) / dist
        if (dot > 0.9) {
          if (live && !d.seen) { d.seen = true; events.push({ type: 'dullerSeen', dist }) }
          if (!blockedTo(px, pz, d.x, d.z)) sanRate = Math.max(sanRate, (1 - dist / 13) * 2.6)
        }
      }
    }
    playerEffect.sanity = sanRate
    playerEffect.duller = sanRate > 0 ? 1 : 0
    playerEffect.slow = 1
    if (!live) events.length = 0
  }

  function dispose() {
    for (const g of disposables.geo) g.dispose()
    for (const m of disposables.mat) m.dispose()
    for (const t2 of disposables.tex) t2.dispose()
    group.traverse((o) => { if (o.isInstancedMesh) o.dispose() })
  }

  const world = {
    group, colliders, fixtures, pickups, crates: [], figure: null,
    smiler: { active: false, dist: 0 }, flicker: { active: false },
    events, playerEffect, uses,
    exit: { x: ex.x, y: 0, z: ex.z }, exitPlane: null, exitPush: { x: 0, z: 1 }, exitState: doorState,
    state, dullers,
    update, interact, canReach, nearestOnFixture, gazeIntensity, litNear,
    inSafe, inManila: inSafe, crossedExit, exitProximity,
    machinery: 0, silenced: false,
    get here() { return hereRoom },
    dispose, tex
  }
  return world
}

export { buildLevel4 as buildWorld }
