import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CELL, WALL_H } from './level5.js'
import { createKit, machine, roomItem, prop } from '../props/utilityKit.js'
import { hallProp, guestRoomSet, receptionDesk, frameLocal } from '../props/hotelKit.js'
import { thermosMesh } from '../props/propBuilders.js'
import { SteamShader, STEAM_VENTS } from '../../shaders/steam.js'

// Builds Level 5 "Terror Hotel": an infinite 1930s hotel floor. Mahogany-and-
// gold Main Hall corridors of numbered guest doors, the Beverly Room (the
// Eternal Ballroom — chandelier, Mahjong table, drinks), and the hot, steamy
// Boiler Room of vintage machinery and Almond-Water pipes. Smooth jazz drifts
// from vintage turntables (the level_5_hotel_song.mp3 loop, swelled by
// proximity to the speakers). Deathmoths nest in the dark corners and fray
// your sanity when you get close. You arrive by the stairway from Level 4; the
// way down is the deep door at the end of the Boiler Room (toward Level 6).
//
// The redesign: the dead-end corridor cells are real guest rooms you can walk
// into (wainscot, wallpaper, bed, wardrobe, desk, a lamp, a painting); the
// arrival lobby has a reception desk with key cubbies, a bell and the guest
// register; the corridors carry chair rails, crown molding, carpet runners,
// wall sconces, ceiling pendants, paintings, brass elevator fronts and ninety
// pieces of furniture. Everything static is merged by material into a handful
// of draw calls (see the `bins` map), and the level keeps a ~10 point-light
// budget — main.js's overhead light carries the rest through `litNear`.

// ---------- local canvas art ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}

// One atlas for every room-number plate on the floor → ONE draw call.
function placardAtlas(nums) {
  const cols = 8, cw = 128, ch = 64
  const uniq = [...new Set(nums)]
  const rows = Math.max(1, Math.ceil(uniq.length / cols))
  const canvas = document.createElement('canvas')
  canvas.width = cols * cw; canvas.height = rows * ch
  const g = canvas.getContext('2d')
  g.fillStyle = '#0a0805'; g.fillRect(0, 0, canvas.width, canvas.height)
  const uv = new Map()
  uniq.forEach((num, k) => {
    const c = k % cols, r = (k / cols) | 0
    const x = c * cw, y = r * ch
    g.fillStyle = '#c8a050'; g.fillRect(x + 1, y + 1, cw - 2, ch - 2)
    g.fillStyle = '#8a6a2a'; g.fillRect(x + 5, y + 5, cw - 10, ch - 10)
    g.fillStyle = '#1a1206'; g.fillRect(x + 10, y + 10, cw - 20, ch - 20)
    g.fillStyle = '#e8c878'; g.font = 'bold 32px Georgia, serif'
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText(num, x + cw / 2, y + ch / 2 + 2)
    g.fillStyle = 'rgba(40,30,10,0.9)'
    for (const [sx, sy] of [[13, 13], [cw - 13, 13], [13, ch - 13], [cw - 13, ch - 13]]) {
      g.beginPath(); g.arc(x + sx, y + sy, 3.2, 0, 7); g.fill()
    }
    uv.set(num, [c / cols, 1 - (r + 1) / rows, (c + 1) / cols, 1 - r / rows])
  })
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return { tex: t, uv }
}

// 0 / 2: portraits whose eyes watch you. 1: a ploughed landscape.
function paintingTexture(variant) {
  return canvasTex(256, 320, (g, W, H) => {
    g.fillStyle = variant === 1 ? '#7a5a28' : '#8a6a2a'; g.fillRect(0, 0, W, H) // gilt frame
    g.fillStyle = '#3a2a10'; g.fillRect(10, 10, W - 20, H - 20)
    const grad = g.createLinearGradient(0, 0, 0, H)
    if (variant === 1) {
      grad.addColorStop(0, '#4a5a5e'); grad.addColorStop(0.55, '#7a6a44'); grad.addColorStop(1, '#2a2214')
    } else if (variant === 2) {
      grad.addColorStop(0, '#1e2a22'); grad.addColorStop(1, '#0c120c')
    } else {
      grad.addColorStop(0, '#2a2018'); grad.addColorStop(1, '#120c08')
    }
    g.fillStyle = grad; g.fillRect(18, 18, W - 36, H - 36)
    if (variant === 1) {
      // a flat, wet country under a low moon
      g.fillStyle = '#5a6a4a'; g.fillRect(18, H * 0.58, W - 36, H * 0.42)
      for (let i = 0; i < 9; i++) {
        g.strokeStyle = 'rgba(28,34,22,0.55)'; g.lineWidth = 2
        g.beginPath(); g.moveTo(18, H * 0.6 + i * 14); g.lineTo(W - 18, H * 0.6 + i * 14); g.stroke()
      }
      g.fillStyle = '#221c12'
      g.beginPath(); g.moveTo(W * 0.62, H * 0.58); g.lineTo(W * 0.62, H * 0.42); g.lineTo(W * 0.7, H * 0.5); g.closePath(); g.fill()
      g.fillRect(W * 0.66, H * 0.5, 26, 22)
      g.fillStyle = 'rgba(232,224,196,0.75)'
      g.beginPath(); g.arc(W * 0.3, H * 0.28, 17, 0, 7); g.fill()
    } else {
      g.fillStyle = '#0a0604' // the sitter, in shadow
      g.beginPath(); g.ellipse(W / 2, H * 0.42, 34, 44, 0, 0, 7); g.fill()
      g.fillRect(W / 2 - 48, H * 0.55, 96, H * 0.42)
      if (variant === 2) { // a high collar
        g.fillStyle = 'rgba(200,190,150,0.5)'
        g.beginPath(); g.ellipse(W / 2, H * 0.62, 30, 12, 0, 0, 7); g.fill()
      }
      g.fillStyle = '#d8d0b8' // pale watching eyes
      for (const s of [-1, 1]) { g.beginPath(); g.ellipse(W / 2 + s * 13, H * 0.4, 6, 4, 0, 0, 7); g.fill() }
      g.fillStyle = '#1a0a04'
      for (const s of [-1, 1]) { g.beginPath(); g.arc(W / 2 + s * 13, H * 0.4, 2.2, 0, 7); g.fill() }
      g.fillStyle = 'rgba(160,30,20,0.25)'
      g.beginPath(); g.ellipse(W / 2 + 13, H * 0.4, 9, 5, 0, 0, 7); g.fill()
    }
    for (let i = 0; i < 260; i++) { // varnish grime + crazing
      g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(Math.random() * W, Math.random() * H, 2, 2)
    }
  })
}

function elevatorIndicatorTexture() { // "the numbers follow no pattern"
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#0d0a06'; g.fillRect(0, 0, w, h)
    g.strokeStyle = '#c8a050'; g.lineWidth = 4; g.strokeRect(4, 4, w - 8, h - 8)
    g.fillStyle = '#e8c878'; g.font = 'bold 46px Georgia, serif'
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText('12', w * 0.28, h * 0.5)
    g.fillText('13', w * 0.56, h * 0.5)
    g.strokeStyle = '#c0392b'; g.lineWidth = 6
    g.beginPath(); g.moveTo(w * 0.44, h * 0.72); g.lineTo(w * 0.68, h * 0.28); g.stroke()
    g.fillStyle = '#8a2a1e'; g.font = 'bold 30px Georgia, serif'
    g.fillText('☠', w * 0.84, h * 0.52)
  })
}

function receptionSignTexture() {
  return canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = '#1a1206'; g.fillRect(0, 0, w, h)
    g.strokeStyle = '#c8a050'; g.lineWidth = 5; g.strokeRect(8, 8, w - 16, h - 16)
    g.fillStyle = '#e8c878'; g.font = 'bold 62px Georgia, serif'
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText('RECEPTION', w / 2, h / 2 + 2)
  })
}

function dndTexture() {
  return canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = '#e8e2d0'; g.fillRect(0, 0, w, h)
    g.strokeStyle = '#a82218'; g.lineWidth = 4; g.strokeRect(3, 3, w - 6, h - 6)
    g.fillStyle = '#a82218'; g.font = 'bold 19px Georgia, serif'
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText('DO NOT', w / 2, h * 0.34)
    g.fillText('DISTURB', w / 2, h * 0.68)
  })
}

function mothTexture() { // a dusty deathmoth silhouette on transparency
  return canvasTex(64, 64, (g, S) => {
    g.clearRect(0, 0, S, S)
    g.fillStyle = 'rgba(214,200,172,0.96)'
    for (const s of [-1, 1]) {
      g.beginPath(); g.ellipse(S / 2 + s * 11, S / 2 - 3, 12, 9, s * 0.5, 0, 7); g.fill()
      g.beginPath(); g.ellipse(S / 2 + s * 9, S / 2 + 10, 8, 6, s * 0.4, 0, 7); g.fill()
    }
    g.beginPath(); g.ellipse(S / 2, S / 2, 3, 11, 0, 0, 7); g.fill() // body
    g.fillStyle = 'rgba(120,90,60,0.9)'
    for (const s of [-1, 1]) { g.beginPath(); g.arc(S / 2 + s * 13, S / 2 - 4, 2.6, 0, 7); g.fill() } // eyespots
  })
}

export function buildLevel5(level, tex) {
  const {
    W, H, rng, rooms, guestRooms, guestRoomAt, reception, guestDoors, speakers, nests,
    paintings, sconces, pendants, hallProps, elevators, steamVents, furnaces, exit,
    stairUp, roomTypeAtCell, boilerRoom, boilerBounds, beverlyRoom, nextRoomNum
  } = level
  const worldX = W * CELL, worldZ = H * CELL
  const group = new THREE.Group()
  const colliders = []
  const events = []
  const playerEffect = { sanity: 0, slow: 1, heat: 0, steam: false }
  const disposables = { geo: [], mat: [], tex: [] }
  const track = (o, k) => { disposables[k].push(o); return o }
  const std = (o) => track(new THREE.MeshStandardMaterial(o), 'mat')
  // kit geometry ALWAYS carries a colour attribute — the material must read it
  const stdVC = (o) => std({ vertexColors: true, ...o })
  const basic = (o) => track(new THREE.MeshBasicMaterial(o), 'mat')
  const uses = []
  const pickups = []
  const cellOf = (x, z) => ({ x: Math.max(0, Math.min(W - 1, Math.floor(x / CELL))), z: Math.max(0, Math.min(H - 1, Math.floor(z / CELL))) })
  const roomAtWorld = (x, z) => { const c = cellOf(x, z); return roomTypeAtCell(c.x, c.z) }

  const bw = boilerBounds
  const isBoilerWall = (wx, wz) => wx >= bw.x0 - 0.4 && wx <= bw.x1 + 0.4 && wz >= bw.z0 - 0.4 && wz <= bw.z1 + 0.4

  // ============================ merged bins ============================
  // One mesh per material. Everything static goes in here.
  const bins = new Map()
  function bin(mat, { cast = true, receive = true, order = 0, name } = {}) {
    const key = name || mat.uuid
    let b = bins.get(key)
    if (!b) { b = { mat, name: key, geos: [], cast, receive, order }; bins.set(key, b) }
    return b
  }
  const push = (arr, geo, x, y, z, ry = 0, rx = 0) => {
    if (rx) geo.rotateX(rx)
    if (ry) geo.rotateY(ry)
    geo.translate(x, y, z)
    arr.push(geo)
    return geo
  }
  const addBox = (b, w, h, d, x, y, z, ry = 0, rx = 0) => push(b.geos, new THREE.BoxGeometry(w, h, d), x, y, z, ry, rx)
  const addPlane = (b, w, h, x, y, z, ry = 0, rx = 0) => push(b.geos, new THREE.PlaneGeometry(w, h), x, y, z, ry, rx)
  const addCyl = (b, rTop, rBot, h, x, y, z, ry = 0, rx = 0, seg = 14, open = false) => push(b.geos, new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open), x, y, z, ry, rx)
  // Keep the wallpaper at the same world-space scale on pieces that are not a
  // full 4.2 × 3.6 wall face (the guest-room doorway infill).
  const addWallBox = (b, len, h, yBottom, x, y, z, ry) => {
    const geo = new THREE.BoxGeometry(len, h, 0.28)
    const uv = geo.attributes.uv
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * (len / CELL), yBottom / WALL_H + uv.getY(i) * (h / WALL_H))
    }
    push(b.geos, geo, x, y, z, ry)
  }
  const addSphere = (b, r, x, y, z, seg = 10, sy = 1) => {
    const g = new THREE.SphereGeometry(r, seg, Math.max(4, seg >> 1))
    if (sy !== 1) g.scale(1, sy, 1)
    return push(b.geos, g, x, y, z)
  }

  // ---------- shared textures ----------
  // The Beverly Room's wall of doors is laid out below, but its numbers have to
  // exist before the atlas is baked — reserve them now.
  const bevDoorNums = Array.from({ length: 40 }, () => nextRoomNum())
  const atlas = placardAtlas([
    ...guestRooms.map((r) => r.num), ...guestDoors.map((d) => d.num), ...bevDoorNums
  ])
  const placardTex = track(atlas.tex, 'tex')
  const dndTex = track(dndTexture(), 'tex')
  const indicatorTex = track(elevatorIndicatorTexture(), 'tex')
  const receptionSignTex = track(receptionSignTexture(), 'tex')
  const artTex = [track(paintingTexture(0), 'tex'), track(paintingTexture(1), 'tex'), track(paintingTexture(2), 'tex')]

  // ---------- materials ----------
  const M = {
    hallWall: std({ map: tex.hotelWall.map, bumpMap: tex.hotelWall.bump, bumpScale: 0.02, roughness: 0.72, metalness: 0.04 }),
    boilerWall: std({ map: tex.boilerWall.map, bumpMap: tex.boilerWall.bump, bumpScale: 0.03, roughness: 0.85, metalness: 0.12 }),
    greenWall: std({ map: tex.hotelWallGreen.map, bumpMap: tex.hotelWallGreen.bump, bumpScale: 0.02, roughness: 0.74, metalness: 0.04 }),
    blueWall: std({ map: tex.hotelWallBlue.map, bumpMap: tex.hotelWallBlue.bump, bumpScale: 0.02, roughness: 0.74, metalness: 0.04 }),
    woodFloor: std({ map: tex.hotelWood, roughness: 0.5, metalness: 0.07 }),
    marble: std({ map: tex.hotelMarble, roughness: 0.2, metalness: 0.07 }),
    carpet: std({ map: tex.hotelCarpet.map, bumpMap: tex.hotelCarpet.bump, bumpScale: 0.02, roughness: 0.96 }),
    concrete: std({ map: tex.concreteFloorMap, roughness: 0.9, metalness: 0.05 }),
    ceil: std({ color: 0x241a12, roughness: 0.95 }),
    wainscot: std({ color: 0x4a2f1a, roughness: 0.62, metalness: 0.05 }),
    rail: std({ color: 0x6a4224, roughness: 0.55, metalness: 0.06 }),
    crown: std({ color: 0x60381f, roughness: 0.6, metalness: 0.05 }),
    doorWood: std({ color: 0x3a2214, roughness: 0.55, metalness: 0.08 }),
    brass: std({ color: 0xc8a050, metalness: 0.85, roughness: 0.32, emissive: 0x2a1c08, emissiveIntensity: 0.25 }),
    copper: std({ color: 0xb06a3a, metalness: 0.8, roughness: 0.38, emissive: 0x2a1004, emissiveIntensity: 0.15 }),
    white: std({ color: 0xf0e6d2, roughness: 0.72 }),
    matteDark: std({ color: 0x171310, roughness: 0.86 }),
    felt: std({ color: 0x1f4d2e, roughness: 0.95 }),
    drinkGlass: std({ color: 0x88aabb, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.55 }),
    glassWarm: basic({ color: 0xe8b878, side: THREE.DoubleSide }),
    shade: std({ color: 0xf2e0c0, emissive: 0xffca80, emissiveIntensity: 0.62, roughness: 0.9, side: THREE.DoubleSide }),
    bulb: basic({ color: 0xffe6b0 }),
    flame: basic({ color: 0xffb060 }),
    crystal: basic({ color: 0xfff0c8 }),
    fire: basic({ color: 0xff6a1a }),
    web: basic({ color: 0xd8cdb4, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
    placard: basic({ map: placardTex }),
    dnd: basic({ map: dndTex, transparent: true }),
    indicator: basic({ map: indicatorTex }),
    receptionSign: basic({ map: receptionSignTex }),
    art0: basic({ map: artTex[0] }),
    art1: basic({ map: artTex[1] }),
    art2: basic({ map: artTex[2] })
  }
  const B = {
    hall: bin(M.hallWall, { name: 'hallWall' }),
    boilerWall: bin(M.boilerWall, { name: 'boilerWall' }),
    green: bin(M.greenWall, { name: 'greenWall', cast: false }),
    blue: bin(M.blueWall, { name: 'blueWall', cast: false }),
    woodFloor: bin(M.woodFloor, { name: 'woodFloor', cast: false }),
    marble: bin(M.marble, { name: 'marble', cast: false }),
    carpet: bin(M.carpet, { name: 'carpet', cast: false }),
    concrete: bin(M.concrete, { name: 'concrete', cast: false }),
    wainscot: bin(M.wainscot, { name: 'wainscot', cast: false }),
    rail: bin(M.rail, { name: 'rail', cast: false }),
    crown: bin(M.crown, { name: 'crown', cast: false }),
    doorWood: bin(M.doorWood, { name: 'doorWood' }),
    brass: bin(M.brass, { name: 'brass' }),
    copper: bin(M.copper, { name: 'copper' }),
    white: bin(M.white, { name: 'white' }),
    matteDark: bin(M.matteDark, { name: 'matteDark', cast: false }),
    felt: bin(M.felt, { name: 'felt', cast: false }),
    drinkGlass: bin(M.drinkGlass, { name: 'drinkGlass', cast: false }),
    glassWarm: bin(M.glassWarm, { name: 'glassWarm', cast: false, receive: false }),
    shade: bin(M.shade, { name: 'shade', cast: false }),
    bulb: bin(M.bulb, { name: 'bulb', cast: false, receive: false }),
    flame: bin(M.flame, { name: 'flame', cast: false, receive: false }),
    crystal: bin(M.crystal, { name: 'crystal', cast: false, receive: false }),
    fire: bin(M.fire, { name: 'fire', cast: false, receive: false }),
    web: bin(M.web, { name: 'web', cast: false, receive: false, order: 5 }),
    placard: bin(M.placard, { name: 'placard', cast: false, receive: false }),
    dnd: bin(M.dnd, { name: 'dnd', cast: false, receive: false }),
    indicator: bin(M.indicator, { name: 'indicator', cast: false, receive: false }),
    receptionSign: bin(M.receptionSign, { name: 'receptionSign', cast: false, receive: false }),
    art0: bin(M.art0, { name: 'art0', cast: false, receive: false }),
    art1: bin(M.art1, { name: 'art1', cast: false, receive: false }),
    art2: bin(M.art2, { name: 'art2', cast: false, receive: false })
  }
  const artBinFor = (variant) => (variant === 1 ? B.art1 : variant === 2 ? B.art2 : B.art0)

  function flushBins() {
    for (const b of bins.values()) {
      if (!b.geos.length) continue
      const geo = mergeGeometries(b.geos, false)
      b.geos.forEach((g) => g.dispose())
      b.geos.length = 0
      if (!geo) continue
      const mesh = new THREE.Mesh(track(geo, 'geo'), b.mat)
      if (b.name) mesh.name = b.name
      mesh.castShadow = b.cast
      mesh.receiveShadow = b.receive
      if (b.order) mesh.renderOrder = b.order
      mesh.matrixAutoUpdate = false
      group.add(mesh)
    }
  }

  function addPlacard(num, w, h, x, y, z, ry) {
    const geo = new THREE.PlaneGeometry(w, h)
    const uv = atlas.uv.get(num)
    if (uv) {
      const a = geo.attributes.uv
      for (let i = 0; i < a.count; i++) a.setXY(i, uv[0] + a.getX(i) * (uv[2] - uv[0]), uv[1] + a.getY(i) * (uv[3] - uv[1]))
    }
    push(B.placard.geos, geo, x, y, z, ry)
  }

  // ============================ walls ============================
  function addWall(cx, cz, sx, sz) {
    const b = isBoilerWall(cx, cz) ? B.boilerWall : B.hall
    addBox(b, sx, WALL_H, sz, cx, WALL_H / 2, cz)
    colliders.push({ minX: cx - sx / 2, maxX: cx + sx / 2, minZ: cz - sz / 2, maxZ: cz + sz / 2 })
  }
  for (let z = 0; z < H; z++) for (let x = 0; x <= W; x++) if (level.vWall[x][z]) addWall(x * CELL, (z + 0.5) * CELL, 0.28, CELL)
  for (let x = 0; x < W; x++) for (let z = 0; z <= H; z++) if (level.hWall[x][z]) addWall((x + 0.5) * CELL, z * CELL, CELL, 0.28)

  // ---------- architectural molding on every wall face ----------
  // Wainscot field 0 → 1.02, chair rail 1.02 → 1.10, crown 3.40 → 3.60.
  function faceTrim(fx, fz, nx, nz, len) {
    const ry = Math.atan2(nx, nz)
    addBox(B.wainscot, len, 0.13, 0.05, fx + nx * 0.025, 0.065, fz + nz * 0.025, ry)   // skirting
    addBox(B.wainscot, len, 0.92, 0.035, fx + nx * 0.0175, 0.59, fz + nz * 0.0175, ry)  // field
    addBox(B.rail, len, 0.08, 0.055, fx + nx * 0.0275, 1.06, fz + nz * 0.0275, ry)      // chair rail
    addBox(B.crown, len, 0.20, 0.07, fx + nx * 0.035, 3.50, fz + nz * 0.035, ry)        // crown
  }
  for (let z = 0; z < H; z++) for (let x = 0; x <= W; x++) {
    if (!level.vWall[x][z]) continue
    const cx = x * CELL, cz = (z + 0.5) * CELL
    if (isBoilerWall(cx, cz)) continue
    if (x > 0) faceTrim(cx - 0.14, cz, -1, 0, CELL)
    if (x < W) faceTrim(cx + 0.14, cz, 1, 0, CELL)
  }
  for (let x = 0; x < W; x++) for (let z = 0; z <= H; z++) {
    if (!level.hWall[x][z]) continue
    const cx = (x + 0.5) * CELL, cz = z * CELL
    if (isBoilerWall(cx, cz)) continue
    if (z > 0) faceTrim(cx, cz - 0.14, 0, -1, CELL)
    if (z < H) faceTrim(cx, cz + 0.14, 0, 1, CELL)
  }

  // ---------- guest room doorways: infill the 4.2 m opening down to 1.3 m ----------
  // side pieces 1.45 m each, a glazed transom over the leaf, then a lintel.
  for (const r of guestRooms) {
    const d = r.door
    const n = { x: d.nx, z: d.nz }
    const xe = { x: d.nz, z: -d.nx }
    const ry = Math.atan2(n.x, n.z)
    for (const s of [-1, 1]) {
      const px = d.x + xe.x * s * 1.375, pz = d.z + xe.z * s * 1.375
      addWallBox(B.hall, 1.45, WALL_H, 0, px, WALL_H / 2, pz, ry)
      const htx = Math.abs(xe.x) * 0.725 + Math.abs(n.x) * 0.14
      const htz = Math.abs(xe.z) * 0.725 + Math.abs(n.z) * 0.14
      colliders.push({ minX: px - htx, maxX: px + htx, minZ: pz - htz, maxZ: pz + htz })
      for (const fd of [-1, 1]) {
        faceTrim(px + n.x * fd * 0.14, pz + n.z * fd * 0.14, n.x * fd, n.z * fd, 1.45)
      }
    }
    addBox(B.brass, 1.3, 0.12, 0.34, d.x, 2.36, d.z, ry)                       // rail between leaf and glass
    addBox(B.glassWarm, 1.3, 0.56, 0.03, d.x, 2.70, d.z, ry)                   // warm transom glass
    for (const s of [-1, 1]) addBox(B.brass, 0.05, 0.56, 0.05, d.x + xe.x * s * 0.25, 2.70, d.z + xe.z * s * 0.25, ry)
    addBox(B.brass, 1.3, 0.07, 0.30, d.x, 3.015, d.z, ry)
    addWallBox(B.hall, 1.3, 0.55, 3.05, d.x, 3.325, d.z, ry)                   // lintel
    for (const fd of [-1, 1]) addBox(B.crown, 1.3, 0.20, 0.07, d.x + n.x * fd * 0.175, 3.50, d.z + n.z * fd * 0.175, Math.atan2(n.x * fd, n.z * fd))
  }

  // ============================ floors ============================
  const spawn = level.spawn
  const isLobbyCell = (x, z) => Math.abs(x - spawn.x) <= 1 && Math.abs(z - spawn.z) <= 1
  const isGuestRoomCell = (x, z) => guestRoomAt.has(`${x},${z}`)
  const scaleUV = (geo, u, v) => {
    const a = geo.attributes.uv
    for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * u, a.getY(i) * v)
    return geo
  }
  {
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const rt = roomTypeAtCell(x, z)
      const cx = (x + 0.5) * CELL, cz = (z + 0.5) * CELL
      const base = new THREE.PlaneGeometry(CELL, CELL)
      base.rotateX(-Math.PI / 2)
      base.translate(cx, 0.001, cz)
      let b = B.woodFloor
      if (rt === 'boiler') b = B.concrete
      else if (rt === 'beverly' || isGuestRoomCell(x, z)) b = B.carpet
      else if (isLobbyCell(x, z)) b = B.marble
      b.geos.push(base)
    }
    // ---------- carpet runners down every corridor ----------
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      if (roomTypeAtCell(x, z) || isLobbyCell(x, z) || isGuestRoomCell(x, z)) continue
      const openEW = !level.vWall[x][z] || !level.vWall[x + 1][z]
      const openNS = !level.hWall[x][z] || !level.hWall[x][z + 1]
      const cx = (x + 0.5) * CELL, cz = (z + 0.5) * CELL
      if (openEW && !openNS) {
        const g = scaleUV(new THREE.PlaneGeometry(CELL, 2.1), CELL / 2.1, 1)
        g.rotateX(-Math.PI / 2); g.translate(cx, 0.006, cz); B.carpet.geos.push(g)
      } else if (openNS && !openEW) {
        const g = scaleUV(new THREE.PlaneGeometry(2.1, CELL), 1, CELL / 2.1)
        g.rotateX(-Math.PI / 2); g.translate(cx, 0.0075, cz); B.carpet.geos.push(g)
      } else if (openEW && openNS) {
        // a corner: a square patch so the two runs meet
        const g = scaleUV(new THREE.PlaneGeometry(2.1, 2.1), 1, 1)
        g.rotateX(-Math.PI / 2); g.translate(cx, 0.006, cz); B.carpet.geos.push(g)
      } else if (!openEW && !openNS) {
        const g = scaleUV(new THREE.PlaneGeometry(2.4, 2.4), 1.3, 1.3) // a dead end (not a guest room)
        g.rotateX(-Math.PI / 2); g.translate(cx, 0.006, cz); B.carpet.geos.push(g)
      }
    }
    // ---------- lobby: round medallion + gold ring ----------
    const lx = (spawn.x + 0.5) * CELL, lz = (spawn.z + 0.5) * CELL
    const med = scaleUV(new THREE.CircleGeometry(1.05, 40), 2, 2)
    med.rotateX(-Math.PI / 2); med.translate(lx, 0.006, lz); B.carpet.geos.push(med)
    const ring = new THREE.RingGeometry(1.05, 1.18, 48)
    ring.rotateX(-Math.PI / 2); ring.translate(lx, 0.007, lz); B.brass.geos.push(ring)
  }
  // ceiling
  {
    const ceil = new THREE.Mesh(track(new THREE.PlaneGeometry(worldX, worldZ), 'geo'), M.ceil)
    ceil.rotation.x = Math.PI / 2; ceil.position.set(worldX / 2, WALL_H, worldZ / 2)
    group.add(ceil)
  }

  // ============================ shared furniture kit ============================
  // One kit for the guest rooms + reception + corridor furniture + the Beverly
  // Room; merged per material bin (≈8 meshes total).
  const hk = createKit(() => 0)
  const hotelKitMaterials = {
    wood: { mat: stdVC({ roughness: 0.62, metalness: 0.07 }), cast: true },
    fabric: { mat: stdVC({ roughness: 0.94 }), cast: true },
    brass: { mat: stdVC({ metalness: 0.85, roughness: 0.34 }), cast: true },
    matte: { mat: stdVC({ roughness: 0.9 }), cast: true },
    paper: { mat: stdVC({ roughness: 0.95, side: THREE.DoubleSide }) },
    glass: { mat: stdVC({ roughness: 0.12, metalness: 0.2, transparent: true, opacity: 0.5 }) },
    mirror: { mat: stdVC({ metalness: 0.6, roughness: 0.08 }), cast: false },
    glow: { mat: track(new THREE.MeshBasicMaterial({ vertexColors: true }), 'mat'), receive: false }
  }

  // ============================ guest rooms ============================
  const fixtures = []
  const glowGeo = track(new THREE.SphereGeometry(0.055, 10, 8), 'geo')
  const flameGeo = track(new THREE.SphereGeometry(0.028, 8, 6), 'geo')
  const ROOM_RECTS = {
    bed: [-1.37, -1.96, -0.07, 0.03],
    nightstand: [0.07, -1.91, 0.49, -1.49],
    wardrobe: [-1.96, 0.7, -1.41, 1.7],
    desk: [1.41, -1.75, 1.96, -0.65],
    chair: [0.825, -1.375, 1.275, -0.925],
    trunk: [-1.095, 0.125, -0.345, 0.575]
  }
  const EMPTY_RECTS = {
    suitcase: [-0.85, -1.85, -0.15, -1.5],
    chair: [0.65, -1.45, 1.15, -0.95]
  }
  function localRectCollider(r, rect) {
    const [x0, z0] = frameLocal(r.cx, r.cz, r.door.nx, r.door.nz, rect[0], rect[1])
    const [x1, z1] = frameLocal(r.cx, r.cz, r.door.nx, r.door.nz, rect[2], rect[3])
    colliders.push({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1) })
  }
  const furnishedRooms = guestRooms.filter((r) => r.furnished)

  guestRooms.forEach((r, ri) => {
    const d = r.door
    const n = { x: d.nx, z: d.nz }
    const xe = { x: d.nz, z: -d.nx }
    const ry = Math.atan2(n.x, n.z)

    // ---- architrave on both faces ----
    for (const fd of [-1, 1]) {
      const ar = Math.atan2(n.x * fd, n.z * fd)
      for (const s of [-1, 1]) {
        addBox(B.doorWood, 0.1, 3.06, 0.14,
          d.x + xe.x * s * 0.7 + n.x * fd * 0.17, 1.53,
          d.z + xe.z * s * 0.7 + n.z * fd * 0.17, ar)
      }
      addBox(B.doorWood, 1.5, 0.1, 0.14, d.x + n.x * fd * 0.17, 3.11, d.z + n.z * fd * 0.17, ar)
      addBox(B.brass, 0.12, 0.04, 0.16, d.x + n.x * fd * 0.19, 2.36, d.z + n.z * fd * 0.19, ar)
    }

    // ---- the leaf, swung open into the room ----
    const side = rng() < 0.5 ? 1 : -1
    const a = 1.38 + rng() * 0.14
    const ca = Math.cos(a), sa = Math.sin(a)
    const hinge = { x: d.x + xe.x * side * 0.62, z: d.z + xe.z * side * 0.62 }
    const dir = { x: xe.x * side * ca - n.x * sa, z: xe.z * side * ca - n.z * sa }
    const lry = Math.atan2(dir.x, dir.z)
    const L = (lx, ly, lz) => [hinge.x + dir.z * lx + dir.x * lz, ly, hinge.z - dir.x * lx + dir.z * lz]
    {
      const [lx, ly, lz] = L(0, 1.15, 0.57)
      addBox(B.doorWood, 0.05, 2.3, 1.14, lx, ly, lz, lry)
      for (const px of [-0.055, 0.055]) for (const pz of [0.32, 0.82]) {
        const [qx, qy, qz] = L(px, pz === 0.32 ? 0.72 : 1.7, pz)
        addBox(B.doorWood, 0.014, 0.8, 0.34, qx, qy, qz, lry)
      }
      for (const k of [-1, 1]) {
        const [qx, qy, qz] = L(k * 0.055, 1.0, 1.04)
        addSphere(B.brass, 0.035, qx, qy, qz)
      }
      const ex = hinge.x + dir.x * 1.14, ez = hinge.z + dir.z * 1.14
      colliders.push({
        minX: Math.min(hinge.x, ex) - 0.07, maxX: Math.max(hinge.x, ex) + 0.07,
        minZ: Math.min(hinge.z, ez) - 0.07, maxZ: Math.max(hinge.z, ez) + 0.07
      })
    }

    // ---- room number + the occasional DO NOT DISTURB ----
    addPlacard(r.num, 0.5, 0.25,
      d.x + xe.x * -side * 1.0 + n.x * 0.155, 2.05,
      d.z + xe.z * -side * 1.0 + n.z * 0.155, ry)
    if (r.dnd) {
      addBox(B.dnd, 0.2, 0.11, 0.01, d.x + xe.x * side * 0.95 + n.x * 0.15, 2.2, d.z + xe.z * side * 0.95 + n.z * 0.15, ry)
    }

    // ---- alternate wallpaper on the three closed sides ----
    if (r.variant !== 0) {
      const wallB = r.variant === 1 ? B.green : B.blue
      const sides = [
        { axis: 'v', i: r.x, j: r.z, x: r.x * CELL, z: (r.z + 0.5) * CELL, ix: 1, iz: 0 },
        { axis: 'v', i: r.x + 1, j: r.z, x: (r.x + 1) * CELL, z: (r.z + 0.5) * CELL, ix: -1, iz: 0 },
        { axis: 'h', i: r.x, j: r.z, x: (r.x + 0.5) * CELL, z: r.z * CELL, ix: 0, iz: 1 },
        { axis: 'h', i: r.x, j: r.z + 1, x: (r.x + 0.5) * CELL, z: (r.z + 1) * CELL, ix: 0, iz: -1 }
      ].filter((s) => !(s.axis === d.axis && s.i === d.i && s.j === d.j))
      for (const s of sides) {
        addPlane(wallB, CELL - 0.04, WALL_H, s.x + s.ix * 0.145, WALL_H / 2, s.z + s.iz * 0.145, Math.atan2(s.ix, s.iz))
      }
    }

    // ---- furniture ----
    guestRoomSet(hk, { cx: r.cx, cz: r.cz, nx: n.x, nz: n.z, variant: r.variant, furnished: r.furnished }, rng)
    if (r.furnished) {
      for (const key of ['bed', 'nightstand', 'wardrobe', 'desk', 'chair', 'trunk']) localRectCollider(r, ROOM_RECTS[key])
      // table lamp (the kit leaves the shade and the bulb to us)
      const [lampX, lampZ] = frameLocal(r.cx, r.cz, n.x, n.z, 0.28, -1.7)
      addCyl(B.shade, 0.085, 0.15, 0.2, lampX, 0.83, lampZ, 0, 0, 14, true)
      addSphere(B.bulb, 0.05, lampX, 0.78, lampZ, 10)
      const f = { x: lampX, z: lampZ, state: 'on', seed: rng() * 10 }
      if (r === furnishedRooms[0]) {
        const Lp = new THREE.PointLight(0xffcf90, 0.7, 5, 1.8)
        Lp.position.set(lampX, 0.85, lampZ)
        group.add(Lp)
        f.light = Lp; f.baseI = 0.7
      }
      fixtures.push(f)
      // painting over the bed
      const [pax, paz] = frameLocal(r.cx, r.cz, n.x, n.z, -0.72, -1.94)
      addBox(B.brass, 0.9, 1.1, 0.06, pax, 2.2, paz, ry)
      addPlane(artBinFor(r.variant), 0.74, 0.94, pax + n.x * 0.05, 2.2, paz + n.z * 0.05, ry)
    } else {
      for (const key of ['suitcase', 'chair']) localRectCollider(r, EMPTY_RECTS[key])
    }
  })

  // ============================ reception desk ============================
  if (reception) {
    const n = { x: reception.nx, z: reception.nz }
    const ry = Math.atan2(n.x, n.z)
    // the data anchor is on the wall LINE; the desk stands in front of the surface
    const rx = reception.x + n.x * 0.14, rz = reception.z + n.z * 0.14
    const desk = { x: rx, z: rz, nx: n.x, nz: n.z }
    receptionDesk(hk, desk, rng)
    // sign on the wall above the cubbies
    addPlane(B.receptionSign, 1.6, 0.36, rx + n.x * 0.02, 2.78, rz + n.z * 0.02, ry)
    // warm glow over the desk (1 real light)
    const [lx, lz] = frameLocal(rx, rz, n.x, n.z, 0, 0.6)
    const L = new THREE.PointLight(0xffcf90, 1.0, 8, 1.8)
    L.position.set(lx, 2.7, lz); group.add(L)
    // bell (interactable) + collider + register pickup
    const [bellX, bellZ] = frameLocal(rx, rz, n.x, n.z, -0.5, 0.36)
    const useBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.36, 0.42), 'geo'), basic({}))
    useBox.visible = false
    useBox.position.set(bellX, 1.1, bellZ)
    useBox.userData.use = { kind: 'bell', prompt: 'Ring the <b>desk bell</b>', range: 2.6 }
    group.add(useBox); uses.push(useBox)
    const dcx = rx + n.x * 0.36, dcz = rz + n.z * 0.36
    colliders.push({
      minX: dcx - (Math.abs(n.z) * 1.25 + Math.abs(n.x) * 0.36),
      maxX: dcx + (Math.abs(n.z) * 1.25 + Math.abs(n.x) * 0.36),
      minZ: dcz - (Math.abs(n.x) * 1.25 + Math.abs(n.z) * 0.36),
      maxZ: dcz + (Math.abs(n.x) * 1.25 + Math.abs(n.z) * 0.36)
    })
    fixtures.push({ x: bellX, z: bellZ, state: 'on', seed: rng() * 10 })
  }

  // ============================ the dark oak door ============================
  // Level 9's way in. An old dark-wood door set into a corridor wall that has
  // no room behind it, no number beside it and no keyhole; the hotel does not
  // know it is here. Cold air leaks under it. Open it and the corridor is gone.
  let oakPivot = null
  let oakBaseYaw = 0
  const oakState = { open: false, angle: 0 }
  if (level.oakDoor) {
    const od = level.oakDoor
    const n = { x: od.wall.nx, z: od.wall.nz }
    const t = { x: -n.z, z: n.x }
    const ry = Math.atan2(n.x, n.z)
    // the anchor is on the wall LINE; the casing sits proud of the wall face
    const bx = od.wall.x + n.x * 0.15
    const bz = od.wall.z + n.z * 0.15
    const oak = std({ map: tex.hotelWood, color: 0x4a2c18, roughness: 0.58, metalness: 0.06 })
    const oakDark = std({ map: tex.hotelWood, color: 0x2a1709, roughness: 0.62, metalness: 0.05 })
    const brass = std({ color: 0x8a6a34, roughness: 0.32, metalness: 0.9 })
    const coldGlow = basic({ color: 0xb9d2df, toneMapped: false })
    const voidMat = basic({ color: 0x05080b })
    const place = (m, ox, oy, oz) => {
      m.position.set(bx + t.x * ox + n.x * oz, oy, bz + t.z * ox + n.z * oz)
      m.rotation.y = ry
      return m
    }
    const addOak = (mat, w, h, d, ox, oy, oz) => {
      const m = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d), 'geo'), mat)
      m.castShadow = true; m.receiveShadow = true
      group.add(place(m, ox, oy, oz))
      return m
    }
    // casing
    for (const sgn of [-1, 1]) addOak(oakDark, 0.13, 2.34, 0.18, sgn * 0.6, 1.17, 0)
    addOak(oakDark, 1.33, 0.16, 0.18, 0, 2.42, 0)
    addOak(oakDark, 1.46, 0.09, 0.24, 0, 2.53, 0.01)
    // the doorway itself: black, and it stays black when the leaf swings
    addOak(voidMat, 1.06, 2.18, 0.05, 0, 1.09, -0.04)
    // the leaf, hinged on the left jamb
    oakPivot = new THREE.Group()
    oakPivot.position.set(bx - t.x * 0.53, 0, bz - t.z * 0.53)
    oakBaseYaw = ry
    oakPivot.rotation.y = ry
    group.add(oakPivot)
    const leaf = new THREE.Mesh(track(new THREE.BoxGeometry(1.04, 2.14, 0.085), 'geo'), oak)
    leaf.position.set(0.53, 1.07, 0)
    leaf.castShadow = true; leaf.receiveShadow = true
    oakPivot.add(leaf)
    for (const [py, ph] of [[0.62, 0.66], [1.55, 0.78]]) {
      const pnl = new THREE.Mesh(track(new THREE.BoxGeometry(0.7, ph, 0.028), 'geo'), oakDark)
      pnl.position.set(0.53, py, 0.056)
      oakPivot.add(pnl)
    }
    const knob = new THREE.Mesh(track(new THREE.SphereGeometry(0.052, 10, 8), 'geo'), brass)
    knob.position.set(0.93, 1.04, 0.08)
    oakPivot.add(knob)
    // the cold sliver under the door: whatever is behind it is not this hotel
    const sliver = new THREE.Mesh(track(new THREE.BoxGeometry(1.0, 0.022, 0.05), 'geo'), coldGlow)
    place(sliver, 0, 0.03, 0.06)
    group.add(sliver)
    const spill = new THREE.Mesh(track(new THREE.PlaneGeometry(1.5, 0.5), 'geo'), basic({
      color: 0x2c3b44, transparent: true, opacity: 0.5, depthWrite: false
    }))
    spill.rotation.set(-Math.PI / 2, 0, 0)
    place(spill, 0, 0.012, 0.34)
    group.add(spill)
    // interactable
    const useBox = new THREE.Mesh(track(new THREE.BoxGeometry(1.34, 2.3, 0.72), 'geo'), basic({}))
    useBox.visible = false
    useBox.position.set(bx + n.x * 0.5, 1.15, bz + n.z * 0.5)
    useBox.userData.use = { kind: 'oakDoor', prompt: 'Open the <b>dark oak door</b>', range: 3.0 }
    group.add(useBox); uses.push(useBox)
  }

  // ============================ corridor furniture ============================
  const PROP_HALF = {
    bookshelf: [0.70, 0.24], sofa: [0.95, 0.45], console: [0.68, 0.26], plant: [0.30, 0.28],
    luggage: [0.42, 0.30], clock: [0.28, 0.24], sideboard: [0.86, 0.30], armchair: [0.46, 0.45],
    umbrella: [0.17, 0.26], hatrack: [0.20, 0.24]
  }
  function addPropCollider(p) {
    const [hw, hd] = PROP_HALF[p.type] || [0.4, 0.3]
    const tx = p.nz, tz = -p.nx
    const cx = p.x + p.nx * hd, cz = p.z + p.nz * hd
    const hx = Math.abs(tx) * hw + Math.abs(p.nx) * hd
    const hz = Math.abs(tz) * hw + Math.abs(p.nz) * hd
    colliders.push({ minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz })
  }
  for (const p of hallProps) {
    hallProp(hk, p, rng)
    addPropCollider(p)
  }

  // ============================ the Beverly Room ============================
  const bev = beverlyRoom
  const bevC = { x: ((bev.x0 + bev.x1 + 1) / 2) * CELL, z: ((bev.z0 + bev.z1 + 1) / 2) * CELL }
  const bevB = { x0: bev.x0 * CELL, x1: (bev.x1 + 1) * CELL, z0: bev.z0 * CELL, z1: (bev.z1 + 1) * CELL }
  let chandelierLight = null
  {
    // ---- marble medallion under the chandelier ----
    const med = new THREE.CircleGeometry(2.4, 40)
    med.rotateX(-Math.PI / 2); med.translate(bevC.x, 0.004, bevC.z)
    push(B.marble.geos, med, 0, 0, 0)
    // ---- chandelier ----
    addCyl(B.brass, 0.05, 0.05, 0.9, bevC.x, WALL_H - 0.45, bevC.z, 0, 0, 10)
    addCyl(B.brass, 0.16, 0.16, 0.04, bevC.x, WALL_H - 0.02, bevC.z, 0, 0, 16)
    const ringGeo = new THREE.TorusGeometry(0.7, 0.035, 8, 28)
    ringGeo.rotateX(Math.PI / 2); ringGeo.translate(bevC.x, WALL_H - 0.95, bevC.z)
    B.brass.geos.push(ringGeo)
    const upGeo = new THREE.TorusGeometry(0.38, 0.026, 6, 22)
    upGeo.rotateX(Math.PI / 2); upGeo.translate(bevC.x, WALL_H - 0.55, bevC.z)
    B.brass.geos.push(upGeo)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const cx = bevC.x + Math.cos(a) * 0.35, cz = bevC.z + Math.sin(a) * 0.35
      const arm = new THREE.CylinderGeometry(0.014, 0.014, 0.5, 6)
      arm.rotateZ(Math.cos(a) * 0.9); arm.rotateX(-Math.sin(a) * 0.9)
      arm.translate(cx, WALL_H - 1.05, cz)
      B.brass.geos.push(arm)
      addSphere(B.brass, 0.075, bevC.x + Math.cos(a) * 0.7, WALL_H - 1.19, bevC.z + Math.sin(a) * 0.7)
      addSphere(B.crystal, 0.05, bevC.x + Math.cos(a) * 0.7, WALL_H - 1.06, bevC.z + Math.sin(a) * 0.7, 8)
    }
    // crystal drops on threads from the ring
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + rng() * 0.1
      const rr = i % 3 === 0 ? 0.38 : 0.7
      const len = 0.14 + rng() * 0.16
      const dx = bevC.x + Math.cos(a) * rr, dz = bevC.z + Math.sin(a) * rr
      addCyl(B.brass, 0.005, 0.005, len, dx, WALL_H - (i % 3 === 0 ? 0.55 : 0.95) - len / 2, dz, 0, 0, 4)
      addSphere(B.crystal, 0.028 + rng() * 0.02, dx, WALL_H - (i % 3 === 0 ? 0.55 : 0.95) - len, dz, 8, 1.6)
    }
    chandelierLight = new THREE.PointLight(0xffdca0, 2.6, 16, 1.7)
    chandelierLight.position.set(bevC.x, WALL_H - 1.4, bevC.z)
    group.add(chandelierLight)

    // ---- the Mahjong table ----
    addCyl(B.doorWood, 0.95, 0.95, 0.06, bevC.x, 0.74, bevC.z, 0, 0, 28)
    addCyl(B.doorWood, 0.14, 0.2, 0.72, bevC.x, 0.36, bevC.z, 0, 0, 14)
    const felt = new THREE.CircleGeometry(0.9, 28)
    felt.rotateX(-Math.PI / 2); felt.translate(bevC.x, 0.775, bevC.z)
    B.felt.geos.push(felt)
    for (let i = 0; i < 30; i++) {
      const inRow = i < 16
      const tx = bevC.x + (inRow ? (i - 8) * 0.088 : (rng() - 0.5) * 1.35)
      const tz = bevC.z + (inRow ? 0.09 + (i % 2) * 0.085 : (rng() - 0.5) * 1.35)
      addBox(B.white, 0.05, 0.028, 0.068, tx, 0.804, tz, inRow ? 0 : rng() * 3)
    }
    for (let i = 0; i < 6; i++) { // drinks, set down and left
      const a = rng() * Math.PI * 2, rr = 0.5 + rng() * 0.35
      addCyl(B.drinkGlass, 0.035, 0.03, 0.1, bevC.x + Math.cos(a) * rr, 0.82, bevC.z + Math.sin(a) * rr, 0, 0, 10)
    }
    addCyl(B.brass, 0.16, 0.16, 0.02, bevC.x + 0.45, 0.78, bevC.z - 0.4, 0, 0, 16) // a brass ashtray
    colliders.push({ minX: bevC.x - 1.0, maxX: bevC.x + 1.0, minZ: bevC.z - 1.0, maxZ: bevC.z + 1.0 })

    // ---- furniture around the walls ----
    const bevFurn = [
      { type: 'sideboard', x: bevB.x0 + 0.14, z: (bev.z0 + 0.5) * CELL, nx: 1, nz: 0 },
      { type: 'sofa', x: bevB.x1 - 0.14, z: (bev.z0 + 1.5) * CELL, nx: -1, nz: 0 },
      { type: 'sofa', x: bevB.x1 - 0.14, z: (bev.z1 - 0.5) * CELL, nx: -1, nz: 0 },
      { type: 'armchair', x: bevC.x - 5.5, z: bevB.z1 - 0.14, nx: 0, nz: -1 },
      { type: 'armchair', x: bevC.x + 5.5, z: bevB.z1 - 0.14, nx: 0, nz: -1 },
      { type: 'plant', x: bevB.x0 + 0.9, z: bevB.z0 + 0.9, nx: 0.707, nz: 0.707 },
      { type: 'plant', x: bevB.x1 - 0.9, z: bevB.z0 + 0.9, nx: -0.707, nz: 0.707 },
      { type: 'plant', x: bevB.x0 + 0.9, z: bevB.z1 - 0.9, nx: 0.707, nz: -0.707 },
      { type: 'plant', x: bevB.x1 - 0.9, z: bevB.z1 - 0.9, nx: -0.707, nz: -0.707 }
    ]
    for (const p of bevFurn) { hallProp(hk, p, rng); addPropCollider(p) }

    // ---- a wall of doors on all four sides (every one of them locked) ----
    const bevDoors = []
    const bevSpk = speakers[0]
    const doorSegs = rooms.find((r) => r.type === 'beverly').doors
    const step = CELL * 0.85
    const walls = [
      { x0: bevB.x0 + 0.14, z0: bevB.z0 + 0.6, x1: bevB.x0 + 0.14, z1: bevB.z1 - 0.6, nx: 1, nz: 0, horiz: false },
      { x0: bevB.x1 - 0.14, z0: bevB.z0 + 0.6, x1: bevB.x1 - 0.14, z1: bevB.z1 - 0.6, nx: -1, nz: 0, horiz: false },
      { x0: bevB.x0 + 0.6, z0: bevB.z0 + 0.14, x1: bevB.x1 - 0.6, z1: bevB.z0 + 0.14, nx: 0, nz: 1, horiz: true },
      { x0: bevB.x0 + 0.6, z0: bevB.z1 - 0.14, x1: bevB.x1 - 0.6, z1: bevB.z1 - 0.14, nx: 0, nz: -1, horiz: true }
    ]
    for (const wl of walls) {
      const len = wl.horiz ? wl.x1 - wl.x0 : wl.z1 - wl.z0
      const n = Math.floor(len / step)
      for (let i = 0; i <= n; i++) {
        if (rng() > 0.8) continue
        const t = n === 0 ? 0.5 : i / n
        const x = wl.horiz ? wl.x0 + len * t : wl.x0
        const z = wl.horiz ? wl.z0 : wl.z0 + len * t
        // keep the two real doors, the turntable and the furniture clear
        let ok = true
        for (const dd of doorSegs) if (Math.hypot(dd.x - x, dd.z - z) < 1.6) ok = false
        if (Math.hypot(bevSpk.x - x, bevSpk.z - z) < 1.6) ok = false
        for (const p of bevFurn) if (Math.hypot(p.x - x, p.z - z) < 1.5) ok = false
        for (const d of bevDoors) if (Math.hypot(d.x - x, d.z - z) < 0.75 * CELL) ok = false
        if (!ok) continue
        bevDoors.push({ x, z, nx: wl.nx, nz: wl.nz })
      }
    }
    bevDoors.forEach((d, i) => faceDoor(d.x, d.z, d.nx, d.nz, bevDoorNums[i] || d.num))
  }

  // ---------- flush the shared furniture kit ----------
  hk.flush(group, hotelKitMaterials, track)

  // ============================ wall doors, paintings, elevator fronts ============================
  function faceDoor(px, pz, nx, nz, num) {
    const ry = Math.atan2(nx, nz)
    const xe = { x: nz, z: -nx }
    const at = (lx, off) => [px + xe.x * lx + nx * off, pz + xe.z * lx + nz * off]
    let p
    p = at(0, 0.02); addBox(B.matteDark, 1.36, 2.54, 0.04, p[0], 1.27, p[1], ry)     // recess
    p = at(0, 0.075); addBox(B.doorWood, 1.25, 2.4, 0.09, p[0], 1.2, p[1], ry)      // leaf
    for (const y of [0.66, 1.66]) {
      p = at(0, 0.13); addBox(B.doorWood, 0.85, 0.66, 0.02, p[0], y, p[1], ry)       // raised panels
    }
    p = at(0.42, 0.14); addSphere(B.brass, 0.045, p[0], 1.02, p[1])
    p = at(0.42, 0.145); addBox(B.brass, 0.2, 0.03, 0.03, p[0], 1.02, p[1], ry)      // backplate
    // architrave
    for (const s of [-1, 1]) {
      p = at(s * 0.68, 0.16); addBox(B.doorWood, 0.1, 2.52, 0.13, p[0], 1.26, p[1], ry)
    }
    p = at(0, 0.16); addBox(B.doorWood, 1.5, 0.1, 0.13, p[0], 2.52, p[1], ry)
    p = at(0, 0.17); addBox(B.brass, 1.56, 0.03, 0.14, p[0], 2.58, p[1], ry)
    // a lit transom over the door: somebody is still paying the electric bill
    p = at(0, 0.125); addBox(B.glassWarm, 1.05, 0.3, 0.02, p[0], 2.72, p[1], ry)
    p = at(0, 0.13); addBox(B.brass, 1.12, 0.04, 0.05, p[0], 2.55, p[1], ry)
    p = at(0, 0.13); addBox(B.brass, 1.12, 0.04, 0.05, p[0], 2.89, p[1], ry)
    p = at(0, 0.14); addBox(B.brass, 0.03, 0.3, 0.05, p[0], 2.72, p[1], ry)
    // number plate beside the frame
    p = at(-1.0, 0.16); addPlacard(num, 0.44, 0.22, p[0], 2.05, p[1], ry)
  }
  for (const d of guestDoors) faceDoor(d.x, d.z, d.nx, d.nz, d.num)

  // ---------- paintings along the corridors ----------
  for (const p of paintings) {
    const ry = Math.atan2(p.nx, p.nz)
    addBox(B.brass, 1.1, 1.4, 0.08, p.x + p.nx * 0.04, 1.9, p.z + p.nz * 0.04, ry)
    addPlane(artBinFor(p.variant), 0.92, 1.2, p.x + p.nx * 0.085, 1.9, p.z + p.nz * 0.085, ry)
  }

  // ---------- brass elevator fronts (decorative; the deep ones go to 13+) ----------
  for (const e of elevators) {
    const ry = Math.atan2(e.nx, e.nz)
    const xe = { x: e.nz, z: -e.nx }
    const at = (lx, off) => [e.x + xe.x * lx + e.nx * off, e.z + xe.z * lx + e.nz * off]
    let p = at(0, 0.02)
    addBox(B.matteDark, 2.5, 2.62, 0.04, p[0], 1.31, p[1], ry)
    for (const s of [-1, 1]) {
      p = at(s * 1.24, 0.14); addBox(B.copper, 0.18, 2.7, 0.3, p[0], 1.35, p[1], ry)
      p = at(s * 0.54, 0.175); addBox(B.copper, 1.06, 2.5, 0.06, p[0], 1.25, p[1], ry)
      // the two leaves of each door
      p = at(s * 0.54, 0.215); addBox(B.brass, 0.98, 2.34, 0.02, p[0], 1.22, p[1], ry)
      p = at(s * 0.54 + s * 0.12, 0.235); addBox(B.copper, 0.62, 1.6, 0.015, p[0], 1.35, p[1], ry)
      p = at(s * 0.54 - s * 0.12, 0.235); addBox(B.copper, 0.62, 0.5, 0.015, p[0], 0.62, p[1], ry)
      p = at(s * 0.06, 0.24); addBox(B.brass, 0.16, 0.03, 0.03, p[0], 1.05, p[1], ry)
    }
    p = at(0, 0.15); addBox(B.copper, 2.66, 0.24, 0.32, p[0], 2.82, p[1], ry)
    p = at(0, 0.28); addBox(B.brass, 2.7, 0.05, 0.36, p[0], 2.96, p[1], ry)
    p = at(0, 0.17); addPlane(B.indicator, 0.52, 0.26, p[0], 3.16, p[1], ry)
    p = at(0.92, 0.19); addBox(B.brass, 0.12, 0.2, 0.04, p[0], 1.12, p[1], ry)
    p = at(0.92, 0.215); addSphere(B.fire, 0.028, p[0], 1.12, p[1], 8) // the call button, glowing red
    const hx = Math.abs(xe.x) * 1.25 + Math.abs(e.nx) * 0.22
    const hz = Math.abs(xe.z) * 1.25 + Math.abs(e.nz) * 0.22
    const cx = e.x + e.nx * 0.11, cz = e.z + e.nz * 0.11
    colliders.push({ minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz })
  }

  // ============================ jazz turntables ============================
  for (const s of speakers) {
    const ry = Math.atan2(s.nx || 0, s.nz || 1)
    const nx = s.nx || 0, nz = s.nz || 1
    const front = (off) => [s.x + nx * off, s.z + nz * off]
    let p = front(0.05)
    addBox(B.doorWood, 0.6, 0.9, 0.4, p[0], 0.45, p[1], ry)
    p = front(0.26)
    addPlane(B.matteDark, 0.34, 0.34, p[0], 0.6, p[1], ry)                // the speaker cone
    p = front(0.05)
    addCyl(B.brass, 0.2, 0.2, 0.03, p[0], 0.92, p[1], 0, 0, 18)          // turntable platter
    addCyl(B.matteDark, 0.18, 0.18, 0.008, p[0], 0.94, p[1], 0, 0, 18)   // record
    addBox(B.brass, 0.03, 0.03, 0.22, p[0] + nx * -0.14, 0.97, p[1] + nz * -0.14, ry)
    const tx = nx * 0.05, tz = nz * 0.05
    const xe = { x: nz, z: -nx }
    const cx = s.x + tx, cz = s.z + tz
    const hx = Math.abs(xe.x) * 0.35 + Math.abs(nx) * 0.25
    const hz = Math.abs(xe.z) * 0.35 + Math.abs(nz) * 0.25
    colliders.push({ minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz })
  }

  // ============================ sconces + pendants ============================
  // Sconces: candle flames and flickering bulbs stay individual meshes (they
  // animate); the brasswork, the steady bulbs and the shades are merged.
  sconces.forEach((s, i) => {
    const ry = Math.atan2(s.nx, s.nz)
    const front = (off) => [s.x + s.nx * off, s.z + s.nz * off]
    let p = front(0.02)
    addCyl(B.brass, 0.075, 0.075, 0.04, p[0], s.y, p[1], ry, Math.PI / 2, 12)   // backplate
    p = front(0.11)
    addBox(B.brass, 0.05, 0.05, 0.2, p[0], s.y - 0.02, p[1], ry)                 // arm
    const seed = rng() * 10
    if (s.candle) {
      p = front(0.2)
      addCyl(B.white, 0.022, 0.026, 0.16, p[0], s.y + 0.06, p[1], 0, 0, 8)       // taper
      addCyl(B.brass, 0.05, 0.05, 0.02, p[0], s.y - 0.02, p[1], 0, 0, 10)        // cup
      const flame = new THREE.Mesh(flameGeo, track(new THREE.MeshBasicMaterial({ color: 0xffb060 }), 'mat'))
      flame.position.set(p[0], s.y + 0.17, p[1])
      group.add(flame)
      fixtures.push({ x: s.x, z: s.z, state: 'on', flame, candle: true, seed })
    } else {
      p = front(0.19)
      addCyl(B.shade, 0.07, 0.13, 0.16, p[0], s.y + 0.07, p[1], 0, 0, 14, true) // frosted drum
      addCyl(B.brass, 0.09, 0.09, 0.015, p[0], s.y + 0.155, p[1], 0, 0, 12)
      if (s.flicker) {
        const globe = new THREE.Mesh(glowGeo, track(new THREE.MeshBasicMaterial({ color: 0xffe6b0 }), 'mat'))
        globe.position.set(p[0], s.y + 0.02, p[1])
        group.add(globe)
        fixtures.push({ x: s.x, z: s.z, state: 'flicker', globe, flicker: true, seed })
      } else {
        addSphere(B.bulb, 0.055, p[0], s.y + 0.02, p[1], 10)
        fixtures.push({ x: s.x, z: s.z, state: 'on', seed })
      }
    }
    // Sconces are dressing only now: the ceiling lamps below carry the corridor
    // light, and the four roaming lights keep the real-light budget flat.
  })

  pendants.forEach((p, i) => {
    addCyl(B.brass, 0.02, 0.02, 0.52, p.x, WALL_H - 0.26, p.z, 0, 0, 6)          // rod
    addCyl(B.brass, 0.16, 0.16, 0.03, p.x, WALL_H - 0.015, p.z, 0, 0, 16)        // ceiling medallion
    addCyl(B.shade, 0.06, 0.2, 0.22, p.x, WALL_H - 0.62, p.z, 0, 0, 18, true)    // brass shade
    addCyl(B.brass, 0.2, 0.2, 0.02, p.x, WALL_H - 0.52, p.z, 0, 0, 18)
    addSphere(B.bulb, 0.06, p.x, WALL_H - 0.66, p.z, 10)
    fixtures.push({ x: p.x, z: p.z, state: 'on', seed: rng() * 10 })
    if (p.light) {
      const L = new THREE.PointLight(0xffdcae, 0.9, 9, 1.8)
      L.position.set(p.x, 2.9, p.z)
      group.add(L)
      const f = fixtures[fixtures.length - 1]
      f.light = L; f.baseI = 0.9
    }
  })

  // ============================ ceiling lamps ============================
  // One lamp per corridor cell and per guest room; the Boiler Room hangs bare
  // bulbs. The fixtures are instanced (650 lamps → two draw calls) and the light
  // itself comes from three cheap pieces: an additive glow sprite on the ceiling
  // plus a pool on the floor (also instanced, faded by distance), four roaming
  // PointLights that hop to the nearest lamps as you walk, and `litNear`, which
  // lets main.js's overhead shadow light follow the lamps instead of guessing.
  const lamps = level.ceilingLamps || []
  let lampGlow = null, lampBowl = null, lampCollar = null
  const lampPool = []
  const lampBuckets = new Map()
  let updateLampPool = () => {}, paintLamps = () => {}, litNearLamps = () => Infinity
  {
    const LAMP_BUCKET = CELL * 2
    const live = [], bare = []
    for (const L of lamps) {
      const k = Math.floor(L.x / LAMP_BUCKET) + ',' + Math.floor(L.z / LAMP_BUCKET)
      let arr = lampBuckets.get(k)
      if (!arr) lampBuckets.set(k, arr = [])
      arr.push(L)
      ;(L.boiler ? bare : live).push(L)
    }
    function lampsNear(px, pz, r, fn) {
      const x0 = Math.floor((px - r) / LAMP_BUCKET), x1 = Math.floor((px + r) / LAMP_BUCKET)
      const z0 = Math.floor((pz - r) / LAMP_BUCKET), z1 = Math.floor((pz + r) / LAMP_BUCKET)
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
        const arr = lampBuckets.get(gx + ',' + gz)
        if (arr) for (const L of arr) fn(L)
      }
    }

    // ---- the fixture: a brass collar and a milk-glass bowl ----
    const n = Math.max(1, live.length)
    const bowlGeo = track(new THREE.SphereGeometry(0.23, 10, 6), 'geo')
    bowlGeo.scale(1, 0.56, 1)
    lampBowl = new THREE.InstancedMesh(bowlGeo, track(new THREE.MeshBasicMaterial({ color: 0xffffff }), 'mat'), n)
    lampCollar = new THREE.InstancedMesh(track(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 10), 'geo'), M.brass, n)
    const im4 = new THREE.Matrix4(), iq = new THREE.Quaternion(), ip = new THREE.Vector3(), isc = new THREE.Vector3(1, 1, 1)
    live.forEach((L, i) => {
      L.bowl = i
      ip.set(L.x, WALL_H - 0.16, L.z); im4.compose(ip, iq, isc); lampBowl.setMatrixAt(i, im4)
      ip.set(L.x, WALL_H - 0.028, L.z); im4.compose(ip, iq, isc); lampCollar.setMatrixAt(i, im4)
    })
    lampBowl.instanceMatrix.needsUpdate = true
    lampCollar.instanceMatrix.needsUpdate = true
    lampBowl.frustumCulled = false; lampCollar.frustumCulled = false
    group.add(lampBowl, lampCollar)

    // ---- bare bulbs on a flex, strung through the Boiler Room ----
    for (const L of bare) {
      addCyl(B.matteDark, 0.012, 0.012, 0.4, L.x, WALL_H - 0.2, L.z, 0, 0, 4)
      addCyl(B.brass, 0.11, 0.05, 0.09, L.x, WALL_H - 0.44, L.z, 0, 0, 10)
      addSphere(B.bulb, 0.055, L.x, WALL_H - 0.5, L.z, 8)
    }

    // ---- fake pool of light: a halo on the ceiling, a pool on the floor ----
    const glowGeo = track(new THREE.PlaneGeometry(1, 1), 'geo')
    glowGeo.rotateX(-Math.PI / 2)
    lampGlow = new THREE.InstancedMesh(glowGeo,
      track(new THREE.MeshBasicMaterial({
        map: tex.glowSpot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
      }), 'mat'), Math.max(1, lamps.length * 2))
    lamps.forEach((L, i) => {
      L.glow = i
      const r = L.boiler ? 1.1 : 1.35
      ip.set(L.x, WALL_H - 0.012, L.z); isc.set(r, 1, r); im4.compose(ip, iq, isc); lampGlow.setMatrixAt(i * 2, im4)
      ip.set(L.x, 0.03, L.z); isc.set(r * 1.45, 1, r * 1.45); im4.compose(ip, iq, isc); lampGlow.setMatrixAt(i * 2 + 1, im4)
      fixtures.push({ x: L.x, z: L.z, state: L.dead ? 'off' : (L.flicker ? 'flicker' : 'on'), seed: i * 0.77, value: L.dead ? 0.04 : 0.9 })
    })
    lampGlow.instanceMatrix.needsUpdate = true
    lampGlow.frustumCulled = false
    lampGlow.renderOrder = 4
    group.add(lampGlow)

    // ---- four real lights, hopping to the nearest lamps ----
    for (let i = 0; i < 4; i++) {
      const light = new THREE.PointLight(0xffd9a0, 0, 11, 1.8)
      light.position.set(-60, -10, -60)
      group.add(light)
      lampPool.push({ light, lamp: null })
    }
    updateLampPool = (px, pz) => {
      const near = []
      lampsNear(px, pz, 14, (L) => {
        if (L.dead) return
        const d2 = (L.x - px) ** 2 + (L.z - pz) ** 2
        if (d2 < 196) near.push([d2, L])
      })
      near.sort((a, b) => a[0] - b[0])
      lampPool.forEach((p, i) => {
        const e = near[i]
        p.lamp = e ? e[1] : null
        if (!e) { p.light.intensity = 0; return }
        p.light.position.set(e[1].x, WALL_H - 0.3, e[1].z)
        p.light.intensity = (e[1].boiler ? 1.4 : 2.2) * (1 - Math.min(1, Math.sqrt(e[0]) / 14) * 0.5)
      })
    }

    const _lc = new THREE.Color()
    paintLamps = (px, pz, t) => {
      for (const L of lamps) {
        const d = Math.hypot(L.x - px, L.z - pz)
        const fade = Math.exp(-((d * 0.042) ** 2))
        let k = L.dead ? 0.06 : 1
        if (L.flicker) k *= Math.sin(t * 19 + L.glow * 2.3) > -0.6 ? 1 : 0.22
        k *= fade * (L.boiler ? 0.6 : 1)
        _lc.setRGB(1.0, 0.84, 0.62).multiplyScalar(k * 0.19)
        lampGlow.setColorAt(L.glow * 2, _lc)
        _lc.multiplyScalar(0.8)
        lampGlow.setColorAt(L.glow * 2 + 1, _lc)
        if (L.bowl !== undefined) {
          const b = L.dead ? 0.26 : (L.flicker ? (k > 0.6 ? 1 : 0.4) : 1)
          _lc.setRGB(1, 0.9, 0.74).multiplyScalar(b)
          lampBowl.setColorAt(L.bowl, _lc)
        }
      }
      if (lampGlow.instanceColor) lampGlow.instanceColor.needsUpdate = true
      if (lampBowl.instanceColor) lampBowl.instanceColor.needsUpdate = true
      lampCollar.instanceColor && (lampCollar.instanceColor.needsUpdate = true)
    }
    updateLampPool(level.spawnWorld.x, level.spawnWorld.z)
    paintLamps(level.spawnWorld.x, level.spawnWorld.z, 0)
    // `litNear` uses the same buckets
    litNearLamps = (px, pz) => {
      let best = Infinity
      lampsNear(px, pz, 16, (L) => {
        if (L.dead) return
        const d2 = (L.x - px) ** 2 + (L.z - pz) ** 2
        if (d2 < best) best = d2
      })
      return Math.sqrt(best)
    }
  }

  // ============================ Boiler Room ============================
  const bk = createKit((x, z) => Math.floor(x / 20) + Math.floor(z / 20) * 100)
  const boilerKitMaterials = {
    paint: { mat: stdVC({ map: tex.paintMetal, roughness: 0.6, metalness: 0.3 }), cast: true },
    rust: { mat: stdVC({ map: tex.rust, roughness: 0.7, metalness: 0.5 }), cast: true },
    matte: { mat: stdVC({ roughness: 0.92 }), cast: true },
    concreteBase: { mat: stdVC({ map: tex.concreteFloorMap, roughness: 0.95 }), cast: true },
    gauge: { mat: stdVC({ map: tex.dials, roughness: 0.4 }) },
    wood: { mat: stdVC({ map: tex.wood, roughness: 0.9 }), cast: true },
    paperM: { mat: stdVC({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide }) },
    glow: { mat: track(new THREE.MeshBasicMaterial({ vertexColors: true }), 'mat'), receive: false }
  }
  {
    // machinery hugs the room CORNERS (clear of the N/W doors and the E exit);
    // the middle stays open so the crossing path to the exit is never blocked.
    // two boilers on the north-wall corners = the heat sources (furnaces)
    roomItem(bk, { item: 'boiler', x: bw.x0 + 1.5, z: bw.z0, nx: 0, nz: 1 }, rng, WALL_H)
    roomItem(bk, { item: 'boiler', x: bw.x1 - 1.5, z: bw.z0, nx: 0, nz: 1 }, rng, WALL_H)
    colliders.push({ minX: bw.x0 + 0.5, maxX: bw.x0 + 2.5, minZ: bw.z0 - 0.05, maxZ: bw.z0 + 1.7 })
    colliders.push({ minX: bw.x1 - 2.5, maxX: bw.x1 - 0.5, minZ: bw.z0 - 0.05, maxZ: bw.z0 + 1.7 })
    // turbine (west-north corner) + cabinet (west-south corner), clear of the W door
    roomItem(bk, { item: 'turbine', x: bw.x0 + 0.2, z: bw.z0 + 1.5, nx: 1, nz: 0 }, rng, WALL_H)
    roomItem(bk, { item: 'cabinet', x: bw.x0 + 0.2, z: bw.z1 - 1.5, nx: 1, nz: 0 }, rng, WALL_H)
    colliders.push({ minX: bw.x0 - 0.05, maxX: bw.x0 + 1.5, minZ: bw.z0 + 0.2, maxZ: bw.z0 + 2.8 })
    colliders.push({ minX: bw.x0 - 0.05, maxX: bw.x0 + 0.7, minZ: bw.z1 - 2.8, maxZ: bw.z1 - 0.2 })
    // switchgear on the east wall, north & south of the exit (clear of the door)
    for (const mz of [bw.z0 + 1.5, bw.z1 - 1.5]) {
      machine(bk, { x: bw.x1 - 0.2, z: mz, nx: -1, nz: 0, h: WALL_H, type: (rng() * 4) | 0 }, rng)
      colliders.push({ minX: bw.x1 - 0.7, maxX: bw.x1 + 0.05, minZ: mz - 1.3, maxZ: mz + 1.3 })
    }
    // wall + ceiling pipes, intertwined (the claustrophobic industrial look)
    for (const wall of [{ x: bw.x0, z0: bw.z0, z1: bw.z1 }, { x: bw.x1, z0: bw.z0, z1: bw.z1 }]) {
      for (let i = 0; i < 4; i++) {
        const y = 0.6 + i * 0.7
        bk.at(0, 0, 0, 1)
        bk.cyl('rust', 0x9d9385, 0.06 + (i % 2) * 0.03, wall.z1 - wall.z0 - 0.6, 'z', wall.x + (wall.x < worldX / 2 ? 0.12 : -0.12), y, (wall.z0 + wall.z1) / 2, 8)
      }
    }
    // an Almond-Water main across the ceiling with a leak
    bk.at(0, 0, 0, 1)
    bk.cyl('rust', 0xb0a698, 0.09, bw.x1 - bw.x0 - 0.6, 'x', (bw.x0 + bw.x1) / 2, WALL_H - 0.5, bw.z0 + 2.0, 10)
    bk.cyl('rust', 0xb0a698, 0.09, bw.x1 - bw.x0 - 0.6, 'x', (bw.x0 + bw.x1) / 2, WALL_H - 0.7, bw.z0 + 2.4, 10)
    for (let i = 0; i < 5; i++) bk.torus('rust', 0x8f877b, 0.1, 0.02, 'x', bw.x0 + 2 + i * 5, WALL_H - 0.5, bw.z0 + 2.0, 12)
    // drums + a cart along the south wall (no door there), clutter
    prop(bk, { type: 'drum', x: bw.x0 + 4.0, z: bw.z1 - 1.2, nx: 0, nz: -1 }, rng)
    prop(bk, { type: 'drum', x: bw.x0 + 4.8, z: bw.z1 - 1.2, nx: 0, nz: -1 }, rng)
    prop(bk, { type: 'trolley', x: bw.x1 - 4.0, z: bw.z1 - 1.2, nx: 0, nz: -1 }, rng)
    colliders.push({ minX: bw.x0 + 3.5, maxX: bw.x0 + 5.3, minZ: bw.z1 - 1.6, maxZ: bw.z1 - 0.8 })
    colliders.push({ minX: bw.x1 - 4.6, maxX: bw.x1 - 3.4, minZ: bw.z1 - 1.6, maxZ: bw.z1 - 0.8 })
    bk.flush(group, boilerKitMaterials, track)
    // furnace glow + heat lights at the furnace anchors (the corner boilers).
    // The firebox mouth is at local z 1.5 on the boiler front, so the glow quad
    // and the light both sit just in front of it.
    furnaces.forEach((f) => {
      addPlane(B.fire, 0.36, 0.36, f.x, 0.63, f.z + 1.52)
      const L = new THREE.PointLight(0xff5a1a, 2.2, 9, 1.8)
      L.position.set(f.x, 0.9, f.z + 1.8); group.add(L)
    })
  }

  // ============================ steam vents ============================
  const vents = steamVents.slice(0, STEAM_VENTS).map((s) => ({ ...s, dur: s.on, gap: s.off, clock: s.phase, on: 0, live: false }))
  let steamU = null
  if (vents.length) {
    const PER = 40, n = vents.length * PER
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
    steamU = { uTime: { value: 0 }, uScale: { value: 400 }, uOn: { value: new Float32Array(STEAM_VENTS) }, uLit: { value: new Float32Array(STEAM_VENTS).fill(0.5) } }
    const pts = new THREE.Points(g, track(new THREE.ShaderMaterial({ ...SteamShader, uniforms: steamU, transparent: true, depthWrite: false }), 'mat'))
    pts.frustumCulled = false; pts.renderOrder = 7; group.add(pts)
  }

  // ============================ deathmoths + nests ============================
  for (const nest of nests) {
    // a web on the floor, a clutch of pale egg sacs, a few threads to the ceiling
    const web = new THREE.CircleGeometry(0.55, 18)
    web.rotateX(-Math.PI / 2); web.translate(nest.x, 0.012, nest.z)
    B.web.geos.push(web)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + rng() * 0.5
      const rr = 0.15 + rng() * 0.55
      addSphere(B.white, 0.05 + rng() * 0.05, nest.x + Math.cos(a) * rr, 0.06 + rng() * 0.05, nest.z + Math.sin(a) * rr, 8, 0.8)
    }
    for (let i = 0; i < 4; i++) {
      const a = rng() * Math.PI * 2
      addCyl(B.web, 0.004, 0.004, WALL_H, nest.x + Math.cos(a) * 0.5, WALL_H / 2, nest.z + Math.sin(a) * 0.5, 0, 0, 3)
    }
  }
  const mothTex = track(mothTexture(), 'tex')
  const MOTHS_PER_NEST = 4
  const moths = []
  nests.forEach((n, ni) => {
    for (let i = 0; i < MOTHS_PER_NEST; i++) {
      moths.push({ nest: ni, angle: rng() * Math.PI * 2, radius: 0.5 + rng() * 1.4, y: 0.8 + rng() * 1.6, phase: rng() * 6, speed: 0.4 + rng() * 0.8, size: 0.16 + rng() * 0.1, scatter: 0 })
    }
  })
  const mothGeo = track(new THREE.PlaneGeometry(1, 1), 'geo')
  const mothMat = track(new THREE.MeshBasicMaterial({ map: mothTex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, color: 0xd8c8a8 }), 'mat')
  const mothInst = new THREE.InstancedMesh(mothGeo, mothMat, moths.length)
  mothInst.frustumCulled = false; group.add(mothInst)
  const mothM4 = new THREE.Matrix4(), mothQ = new THREE.Quaternion(), mothP = new THREE.Vector3(), mothS = new THREE.Vector3(), mothUp = new THREE.Vector3(0, 1, 0)
  // seed the matrices so the moths are in place before the first update (the
  // title-screen drift never calls world.update)
  moths.forEach((m, i) => {
    const nest = nests[m.nest]
    mothP.set(nest.x + Math.cos(m.angle) * m.radius, m.y, nest.z + Math.sin(m.angle) * m.radius)
    mothQ.setFromAxisAngle(mothUp, 0); mothS.set(m.size, m.size, 1)
    mothM4.compose(mothP, mothQ, mothS); mothInst.setMatrixAt(i, mothM4)
  })
  mothInst.instanceMatrix.needsUpdate = true

  // ============================ the copper cage elevator (arrival lobby) ============================
  // It stands on the SOUTH wall of the lobby, facing the reception desk across
  // the carpet medallion. Every piece is measured off the wall's inner face and
  // built into the room — nothing may poke through the wall.
  {
    const cx = (spawn.x + 0.5) * CELL             // centred on the lobby
    const faceZ = (spawn.z + 1) * CELL - 0.14     // inner face of the south wall
    const back = faceZ - 0.12                     // panel sits clear of the molding
    addBox(B.copper, 1.9, 2.45, 0.10, cx, 1.225, back)              // back panel
    addBox(B.copper, 1.9, 0.14, 1.0, cx, 2.42, faceZ - 0.5)         // roof
    addBox(B.copper, 1.9, 0.10, 1.0, cx, 0.05, faceZ - 0.5)         // brass floor plate
    for (const sg of [-1, 1]) addBox(B.copper, 0.10, 2.42, 1.0, cx + sg * 0.9, 1.21, faceZ - 0.5) // side frames
    for (let i = 0; i < 7; i++) addCyl(B.copper, 0.02, 0.02, 2.28, cx - 0.75 + i * 0.25, 1.2, faceZ - 1.0, 0, 0, 6)
    addBox(B.copper, 1.9, 0.05, 0.05, cx, 1.62, faceZ - 1.0)        // front hand rail
    addBox(B.copper, 1.9, 0.12, 0.08, cx, 2.30, faceZ - 1.0)        // front lintel
    const sign = new THREE.Mesh(track(new THREE.PlaneGeometry(0.8, 0.4), 'geo'),
      basic({
        map: track(canvasTex(256, 128, (g, w, h) => {
          g.fillStyle = '#1a1206'; g.fillRect(0, 0, w, h)
          g.fillStyle = '#e8c878'; g.font = 'bold 40px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
          g.fillText('1 – 12', w / 2, h / 2 - 18); g.font = 'bold 22px Georgia, serif'; g.fillStyle = '#c0392b'; g.fillText('13+  ☠', w / 2, h / 2 + 22)
        }), 'tex')
      }))
    sign.position.set(cx, 2.78, faceZ - 0.02); sign.rotation.y = Math.PI; group.add(sign)
    colliders.push({ minX: cx - 0.95, maxX: cx + 0.95, minZ: faceZ - 1.05, maxZ: faceZ })
  }

  // ============================ stairway up (back to Level 4) ============================
  // A dark opening in the lobby's WEST wall with five steps climbing into it.
  // The black panel sits in front of the wainscot so the molding cannot cross
  // the opening; the steps then walk out into the room.
  {
    const s = stairUp
    const faceX = spawn.x * CELL + 0.14            // inner face of the west wall
    const zc = s.z
    addBox(B.matteDark, 0.06, 2.28, 1.5, faceX + 0.08, 1.14, zc)        // the dark stairwell
    for (const sg of [-1, 1]) addBox(B.doorWood, 0.10, 2.42, 0.11, faceX + 0.10, 1.21, zc + sg * 0.78) // jambs
    addBox(B.doorWood, 0.10, 0.16, 1.67, faceX + 0.10, 2.42, zc)        // head
    for (let i = 0; i < 4; i++) {                                       // steps: lowest furthest out
      const h = 0.16 * (i + 1)
      addBox(B.doorWood, 0.22, h, 1.34 - i * 0.04, faceX + 0.10 + (3.5 - i) * 0.22, h / 2, zc)
    }
    addBox(B.doorWood, 0.05, 0.09, 1.5, faceX + 0.99, 0.045, zc)        // bottom nosing
    const sign = new THREE.Mesh(track(new THREE.PlaneGeometry(0.9, 0.3), 'geo'),
      basic({
        map: track(canvasTex(256, 96, (g, w, h) => {
          g.fillStyle = '#1a1206'; g.fillRect(0, 0, w, h)
          g.fillStyle = '#e8c878'; g.font = 'bold 40px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
          g.fillText('▲ LEVEL 4', w / 2, h / 2)
        }), 'tex')
      }))
    sign.position.set(faceX + 0.06, 2.72, zc); sign.rotation.y = Math.PI / 2; group.add(sign)
    colliders.push({ minX: faceX - 0.02, maxX: faceX + 1.0, minZ: zc - 0.7, maxZ: zc + 0.7 })
    const useBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.9, 2.0, 1.6), 'geo'), basic({}))
    useBox.visible = false; useBox.position.set(faceX + 0.55, 1.1, zc)
    useBox.userData.use = { kind: 'stairUp', prompt: 'Climb the stairs to <b>Level 4</b>', range: 2.6 }
    group.add(useBox); uses.push(useBox)
  }

  // ============================ exit: the deep door (down to Level 6) ============================
  let exitCross = null
  {
    const e = exit
    const ry = Math.atan2(e.nx, e.nz)
    addBox(B.copper, 2.2, 2.7, 0.2, e.x + 0.05, 1.35, e.z, ry)
    addBox(B.matteDark, 1.7, 2.4, 0.02, e.x - 0.06, 1.2, e.z, ry)
    const below = new THREE.PointLight(0xff4a10, 1.6, 6, 2)
    below.position.set(e.x - 0.6, 0.4, e.z); group.add(below)
    const sign = new THREE.Mesh(track(new THREE.PlaneGeometry(0.9, 0.3), 'geo'),
      basic({
        map: track(canvasTex(256, 96, (g, w, h) => {
          g.fillStyle = '#1a0a04'; g.fillRect(0, 0, w, h)
          g.fillStyle = '#ff7a3a'; g.font = 'bold 40px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
          g.fillText('▼ LEVEL 6', w / 2, h / 2)
        }), 'tex')
      }))
    sign.position.set(e.x - 0.12, 2.35, e.z); sign.rotation.y = ry + Math.PI; group.add(sign)
    exitCross = { dirX: e.nx, dirZ: e.nz, perpX: -e.nz, perpZ: e.nx, cx: e.x, cz: e.z, half: e.width / 2, depth: e.depth, crossAt: e.depth * 0.7 }
  }
  const exitPush = { x: exit.nx, z: exit.nz }
  function exitProximity(px, pz) {
    if (!exitCross) return 0
    const rel = (px - exitCross.cx) * exitCross.dirX + (pz - exitCross.cz) * exitCross.dirZ
    const lat = (px - exitCross.cx) * exitCross.perpX + (pz - exitCross.cz) * exitCross.perpZ
    if (rel < -2 || rel > exitCross.depth + 1 || Math.abs(lat) > exitCross.half + 2.5) return 0
    return THREE.MathUtils.clamp(1 - Math.abs(rel - exitCross.depth * 0.5) / (exitCross.depth * 0.75), 0, 1)
  }
  function crossedExit(px, pz) {
    if (!exitCross) return false
    const rel = (px - exitCross.cx) * exitCross.dirX + (pz - exitCross.cz) * exitCross.dirZ
    const lat = (px - exitCross.cx) * exitCross.perpX + (pz - exitCross.cz) * exitCross.perpZ
    return rel > exitCross.crossAt && Math.abs(lat) < exitCross.half
  }

  // ============================ pickups ============================
  {
    const noteGeo = track(new THREE.PlaneGeometry(0.24, 0.32), 'geo')
    const noteMat = std({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide })
    const ringGeo = track(new THREE.RingGeometry(0.2, 0.28, 24), 'geo')
    ringGeo.rotateX(-Math.PI / 2)
    const ringMat = basic({ color: 0xffe9b0, transparent: true, opacity: 0.5, depthWrite: false })
    function addPickup(type, x, y, z, noteId = null) {
      let mesh
      if (type === 'note') {
        mesh = new THREE.Group()
        const p = new THREE.Mesh(noteGeo, noteMat)
        p.rotation.set(-Math.PI / 2, 0, rng() * 3); p.position.y = 0.015
        mesh.add(p)
      } else {
        mesh = thermosMesh(rng); mesh.rotation.y = rng() * 6.28
      }
      mesh.position.set(x, y, z)
      const rec = { type, mesh, x, z, baseY: y, phase: rng() * 10, taken: false, spin: type !== 'note', noteId }
      const ring = rec.ring = new THREE.Mesh(ringGeo, ringMat)
      ring.position.set(x, y + 0.04, z); ring.renderOrder = 5
      mesh.userData.pickup = rec
      group.add(mesh, ring)
      pickups.push(rec)
      return rec
    }
    const pick = (r, lx, lz, y) => { const [x, z] = frameLocal(r.cx, r.cz, r.door.nx, r.door.nz, lx, lz); return [x, z, y] }
    if (furnishedRooms[0]) {
      const [x, z, y] = pick(furnishedRooms[0], 1.68, -1.35, 0.81)  // on the writing desk
      addPickup('almond', x, y, z)
    }
    if (furnishedRooms.length > 2) {
      const mid = furnishedRooms[(furnishedRooms.length / 2) | 0]
      const [x, z, y] = pick(mid, 0.72, -1.32, 0.03)                // standing by the nightstand
      addPickup('almond', x, y, z)
      const last = furnishedRooms[furnishedRooms.length - 1]
      const [x2, z2, y2] = pick(last, -0.72, 0.35, 0.47)            // on the steamer trunk
      addPickup('almond', x2, y2, z2)
    }
    if (reception) {
      const [x, z] = frameLocal(reception.x + reception.nx * 0.14, reception.z + reception.nz * 0.14,
        reception.nx, reception.nz, 0.55, 0.32)
      addPickup('note', x, 1.11, z, 'l5-register')
    } else if (furnishedRooms[0]) {
      const [x, z, y] = pick(furnishedRooms[0], 1.68, -1.1, 0.81)
      addPickup('note', x, y, z, 'l5-register')
    }
  }

  // ============================ flush every merged bin ============================
  flushBins()

  // ============================ world interface ============================
  function nearestOnFixture(px, pz) {
    let best = null, bd = Infinity
    for (const f of fixtures) { const d = Math.hypot(f.x - px, f.z - pz); if (d < bd) { bd = d; best = f } }
    return best ? { fixture: { value: 0.85 }, dist: bd } : null
  }
  function litNear(px, pz) {
    // how much house-light reaches this spot: driven by the ceiling lamps, so
    // the overhead shadow light in main.js is bright under a lamp and dims
    // between them instead of snapping on near any fixture
    const d = litNearLamps(px, pz)
    let v = THREE.MathUtils.clamp(1.02 - d / 9, 0.16, 1)
    if (Math.hypot(bevC.x - px, bevC.z - pz) < 12) v = 1
    if (reception && Math.hypot(reception.x - px, reception.z - pz) < 7) v = 1
    return v
  }
  const inSafe = (px, pz) => roomAtWorld(px, pz) === 'beverly' // the ballroom is the calm hub

  // ---------- canReach: never offer a pickup through a wall ----------
  const eyeP = { x: level.spawnWorld.x, z: level.spawnWorld.z }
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
  const canReach = (rec) => !!rec.kind || !blockedTo(eyeP.x, eyeP.z, rec.x, rec.z)

  // ---------- per-frame update ----------
  let lastRoom = null
  const seenRooms = new Set()
  let mothNear = false
  let lampTick = 0
  function update(dt, t, px, pz, camPos, opts = {}) {
    playerEffect.sanity = 0; playerEffect.slow = 1; playerEffect.heat = 0; playerEffect.steam = false
    eyeP.x = px; eyeP.z = pz

    // the dark oak door swings open on its own hinge once you touch it
    if (oakPivot) {
      const target = oakState.open ? -1.38 : 0
      oakState.angle += (target - oakState.angle) * Math.min(1, dt * 3.4)
      oakPivot.rotation.y = oakBaseYaw + oakState.angle
    }

    // heat: in the boiler room, rising near the furnaces
    const inBoiler = roomAtWorld(px, pz) === 'boiler'
    if (inBoiler) {
      let near = 0
      for (const f of furnaces) near = Math.max(near, 1 - Math.hypot(f.x - px, f.z - pz) / 8)
      playerEffect.heat = 0.5 + near * 0.5
      playerEffect.sanity = Math.max(playerEffect.sanity, 4 + near * 6)
      playerEffect.slow = Math.min(playerEffect.slow, 0.82)
    }

    // steam vents breathe; scald + slow if you stand in one
    if (steamU) {
      steamU.uTime.value = t
      vents.forEach((v, i) => {
        v.clock += dt
        const cyc = v.dur + v.gap
        const ph = v.clock % cyc
        const on = ph < v.dur
        v.on = on ? Math.min(1, v.on + dt * 3) : Math.max(0, v.on - dt * 2)
        v.live = on
        steamU.uOn.value[i] = v.on
        if (v.live && Math.hypot(px - v.x, pz - v.z) < 1.7) { playerEffect.steam = true; playerEffect.slow = Math.min(playerEffect.slow, 0.7); playerEffect.sanity = Math.max(playerEffect.sanity, 10) }
      })
    }

    // deathmoths: flutter around the nests; fray sanity when close, scatter in light
    const flashlightOn = opts.flashlightOn
    let mothDrain = 0
    moths.forEach((m, i) => {
      const nest = nests[m.nest]
      const dNest = Math.hypot(nest.x - px, nest.z - pz)
      const near = dNest < 5.5
      let scared = false
      if (flashlightOn && near && opts.camDir) {
        const dx = nest.x - px, dz = nest.z - pz, dl = Math.hypot(dx, dz) || 1
        if ((dx * opts.camDir.x + dz * opts.camDir.z) / dl > 0.8) scared = true
      }
      m.scatter = THREE.MathUtils.damp(m.scatter, scared ? 1.6 : 0, 4, dt)
      m.angle += m.speed * dt * (near ? 1.8 : 1)
      const r = m.radius * (near ? 0.7 : 1) + m.scatter
      const x = nest.x + Math.cos(m.angle) * r + Math.sin(t * 2 + m.phase) * 0.15
      const z = nest.z + Math.sin(m.angle) * r + Math.cos(t * 2.3 + m.phase) * 0.15
      const y = m.y + Math.sin(t * 3 + m.phase) * 0.3
      mothP.set(x, y, z)
      mothQ.setFromAxisAngle(mothUp, Math.atan2(px - x, pz - z))
      const flap = 0.75 + 0.25 * Math.sin(t * 20 + m.phase)
      mothS.set(m.size * flap, m.size, 1)
      mothM4.compose(mothP, mothQ, mothS)
      mothInst.setMatrixAt(i, mothM4)
      if (near) mothDrain = Math.max(mothDrain, (scared ? 2 : 8) * (1 - dNest / 5.5))
    })
    mothInst.instanceMatrix.needsUpdate = true
    mothNear = mothDrain > 0.5
    world.mothNear = mothNear
    if (mothDrain > 0.5) playerEffect.sanity = Math.max(playerEffect.sanity, mothDrain)

    // candles breathe, bad bulbs flicker
    for (const f of fixtures) {
      if (f.candle && f.flame) f.flame.scale.setScalar(0.85 + Math.sin(t * 9 + f.seed * 3) * 0.15)
      else if (f.flicker) {
        const on = Math.sin(t * 23 + f.seed) > -0.7 && Math.sin(t * 7.3 + f.seed * 2) > -0.4
        if (f.globe) f.globe.visible = on
        if (f.light) f.light.intensity = on ? (f.baseI || 0.95) : 0.05
      }
    }
    // ceiling lamps: the glow follows the player, the four real lights hop to
    // the nearest lamps (throttled — nothing here needs 60 Hz)
    lampTick -= dt
    if (lampTick <= 0) {
      lampTick = 0.06
      updateLampPool(px, pz)
      paintLamps(px, pz, t)
    }
    // the chandelier sways a hair; the burning furnace light breathes
    if (chandelierLight) chandelierLight.intensity = 2.5 + Math.sin(t * 1.7) * 0.12

    // pickups bob and spin
    for (const rec of pickups) {
      if (rec.taken) continue
      if (rec.spin) rec.mesh.rotation.y += dt * 0.9
      rec.mesh.position.y = rec.baseY + Math.sin(t * 2 + rec.phase) * 0.018
    }

    // jazz proximity (nearest turntable) — main.js swells the loop by this
    let jd = Infinity
    for (const s of speakers) jd = Math.min(jd, Math.hypot(s.x - px, s.z - pz))
    world.jazzProx = THREE.MathUtils.clamp(1 - jd / 7, 0, 1)
    world.machinery = inBoiler ? 1 : THREE.MathUtils.clamp(1 - Math.hypot((bw.x0 + bw.x1) / 2 - px, (bw.z0 + bw.z1) / 2 - pz) / 24, 0, 1)

    // room entry events + first entry into a guest room
    const cell = cellOf(px, pz)
    const rt = roomTypeAtCell(cell.x, cell.z)
    if (rt && rt !== lastRoom) events.push({ type: 'roomEnter', room: rt })
    lastRoom = rt
    const gr = guestRoomAt.get(`${cell.x},${cell.z}`)
    if (gr && !seenRooms.has(gr.num)) {
      seenRooms.add(gr.num)
      events.push({ type: 'guestRoom', num: gr.num, furnished: gr.furnished })
    }
  }

  function interact(rec) {
    if (rec.kind === 'stairUp') events.push({ type: 'back' })
    else if (rec.kind === 'bell') events.push({ type: 'bell' })
    else if (rec.kind === 'oakDoor') {
      if (!oakState.open) { oakState.open = true; events.push({ type: 'oakDoor' }) }
    }
  }

  function dispose() {
    for (const g of disposables.geo) g.dispose()
    for (const m of disposables.mat) m.dispose()
    for (const tx of disposables.tex) tx.dispose()
    if (mothInst.dispose) mothInst.dispose()
    if (lampBowl && lampBowl.dispose) lampBowl.dispose()
    if (lampCollar && lampCollar.dispose) lampCollar.dispose()
    if (lampGlow && lampGlow.dispose) lampGlow.dispose()
  }

  const world = {
    group, colliders, fixtures, pickups, uses, interact, canReach,
    figure: null, smiler: { active: false, dist: 999 }, flicker: { active: false },
    events, playerEffect, machinery: 0, jazzProx: 0, speakers, mothNear: false,
    update, nearestOnFixture, gazeIntensity: () => 0, litNear,
    inSafe, inManila: inSafe, crossedExit, exitProximity,
    exitPush, exitPlane: null,
    dispose
  }
  return world
}

export { buildLevel5 as buildWorld }
