import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CELL, WALL_H } from './level5.js'
import { createKit, machine, roomItem, prop } from '../props/utilityKit.js'
import { SteamShader, STEAM_VENTS } from '../../shaders/steam.js'

// Builds Level 5 "Terror Hotel": an infinite 1930s hotel floor. Mahogany-and-
// gold Main Hall corridors of numbered guest doors, the Beverly Room (the
// Eternal Ballroom — chandelier, Mahjong table, drinks), and the hot, steamy
// Boiler Room of vintage machinery and Almond-Water pipes. Smooth jazz drifts
// from vintage turntables (the level_5_hotel_song.mp3 loop, swelled by
// proximity to the speakers). Deathmoths nest in the dark corners and fray
// your sanity when you get close. You arrive by the stairway from Level 4; the
// way down is the deep door at the end of the Boiler Room (toward Level 6).

// ---------- local canvas art ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}
function placardTexture(num) { // a gold guest-door room-number plate
  return canvasTex(256, 128, (g, W, H) => {
    g.fillStyle = '#c8a050'; g.fillRect(0, 0, W, H)
    g.fillStyle = '#8a6a2a'; g.fillRect(5, 5, W - 10, H - 10)
    g.fillStyle = '#1a1206'; g.fillRect(12, 12, W - 24, H - 24)
    g.fillStyle = '#e8c878'; g.font = 'bold 62px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText(num, W / 2, H / 2 + 2)
    g.fillStyle = 'rgba(40,30,10,0.85)'
    for (const [x, y] of [[15, 15], [W - 15, 15], [15, H - 15], [W - 15, H - 15]]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill() }
  })
}
function paintingTexture() { // an aged portrait whose eyes watch you
  return canvasTex(256, 320, (g, W, H) => {
    g.fillStyle = '#8a6a2a'; g.fillRect(0, 0, W, H) // gilt frame
    g.fillStyle = '#3a2a10'; g.fillRect(10, 10, W - 20, H - 20)
    const grad = g.createLinearGradient(0, 0, 0, H)
    grad.addColorStop(0, '#2a2018'); grad.addColorStop(1, '#120c08')
    g.fillStyle = grad; g.fillRect(18, 18, W - 36, H - 36)
    g.fillStyle = '#0a0604' // the sitter, in shadow
    g.beginPath(); g.ellipse(W / 2, H * 0.42, 34, 44, 0, 0, 7); g.fill()
    g.fillRect(W / 2 - 48, H * 0.55, 96, H * 0.42)
    g.fillStyle = '#d8d0b8' // pale watching eyes
    for (const s of [-1, 1]) { g.beginPath(); g.ellipse(W / 2 + s * 13, H * 0.4, 6, 4, 0, 0, 7); g.fill() }
    g.fillStyle = '#1a0a04'
    for (const s of [-1, 1]) { g.beginPath(); g.arc(W / 2 + s * 13, H * 0.4, 2.2, 0, 7); g.fill() }
    for (let i = 0; i < 240; i++) { g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(Math.random() * W, Math.random() * H, 2, 2) } // varnish grime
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
  const { W, H, rng, rooms, guestDoors, speakers, nests, paintings, lamps, steamVents, furnaces, exit, stairUp, cellCenter, roomTypeAtCell, boilerRoom, beverlyRoom } = level
  const worldX = W * CELL, worldZ = H * CELL
  const group = new THREE.Group()
  const colliders = []
  const events = []
  const playerEffect = { sanity: 0, slow: 1, heat: 0, steam: false }
  const disposables = { geo: [], mat: [], tex: [] }
  const track = (o, k) => { disposables[k].push(o); return o }
  const std = (o) => track(new THREE.MeshStandardMaterial(o), 'mat')
  const uses = []
  const cellOf = (x, z) => ({ x: Math.max(0, Math.min(W - 1, Math.floor(x / CELL))), z: Math.max(0, Math.min(H - 1, Math.floor(z / CELL))) })
  const roomAtWorld = (x, z) => { const c = cellOf(x, z); return roomTypeAtCell(c.x, c.z) }

  // boiler room world bounds (for wall classification + heat)
  const bw = { x0: boilerRoom.x0 * CELL, x1: (boilerRoom.x1 + 1) * CELL, z0: boilerRoom.z0 * CELL, z1: (boilerRoom.z1 + 1) * CELL }
  const isBoilerWall = (wx, wz) => wx >= bw.x0 - 0.4 && wx <= bw.x1 + 0.4 && wz >= bw.z0 - 0.4 && wz <= bw.z1 + 0.4

  // ---------- materials ----------
  const hallWallMat = std({ map: tex.hotelWall.map, bumpMap: tex.hotelWall.bump, bumpScale: 0.02, roughness: 0.72, metalness: 0.04 })
  const boilerWallMat = std({ map: tex.boilerWall.map, bumpMap: tex.boilerWall.bump, bumpScale: 0.03, roughness: 0.85, metalness: 0.12 })
  const woodFloorMat = std({ map: tex.hotelWood, roughness: 0.55, metalness: 0.06 })
  const carpetMat = std({ map: tex.hotelCarpet.map, bumpMap: tex.hotelCarpet.bump, bumpScale: 0.02, roughness: 0.96 })
  const marbleMat = std({ map: tex.hotelMarble, roughness: 0.22, metalness: 0.06 })
  const concreteFloorMat = std({ map: tex.concreteFloorMap, roughness: 0.9, metalness: 0.05 })
  const ceilMat = std({ color: 0x241a12, roughness: 0.95 })
  const goldMat = std({ color: 0xc8a050, metalness: 0.85, roughness: 0.32, emissive: 0x2a1c08, emissiveIntensity: 0.25 })
  const darkWoodMat = std({ color: 0x2a1a10, roughness: 0.7, metalness: 0.05 })
  const copperMat = std({ color: 0xb06a3a, metalness: 0.85, roughness: 0.35, emissive: 0x2a1004, emissiveIntensity: 0.15 })

  // ---------- walls (merged, split hall / boiler) ----------
  const hallWallGeos = [], boilerWallGeos = []
  const addWallBox = (cx, cz, sx, sz) => {
    const g = new THREE.BoxGeometry(sx, WALL_H, sz); g.translate(cx, WALL_H / 2, cz)
    if (isBoilerWall(cx, cz)) boilerWallGeos.push(g); else hallWallGeos.push(g)
    colliders.push({ minX: cx - sx / 2, maxX: cx + sx / 2, minZ: cz - sz / 2, maxZ: cz + sz / 2 })
  }
  for (let z = 0; z < H; z++) for (let x = 0; x <= W; x++) if (level.vWall[x] && level.vWall[x][z]) addWallBox(x * CELL, (z + 0.5) * CELL, 0.28, CELL)
  for (let x = 0; x < W; x++) for (let z = 0; z <= H; z++) if (level.hWall[x] && level.hWall[x][z]) addWallBox((x + 0.5) * CELL, z * CELL, CELL, 0.28)
  for (const [geos, mat] of [[hallWallGeos, hallWallMat], [boilerWallGeos, boilerWallMat]]) {
    if (!geos.length) continue
    const merged = mergeGeometries(geos, false); geos.forEach((g) => g.dispose())
    const m = new THREE.Mesh(track(merged, 'geo'), mat); m.castShadow = true; m.receiveShadow = true; group.add(m)
  }

  // ---------- floors (merged per finish) ----------
  const woodGeos = [], carpetGeos = [], concreteGeos = []
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const rt = roomTypeAtCell(x, z)
    const g = new THREE.PlaneGeometry(CELL, CELL); g.rotateX(-Math.PI / 2); g.translate((x + 0.5) * CELL, 0.001, (z + 0.5) * CELL)
    if (rt === 'beverly') carpetGeos.push(g)
    else if (rt === 'boiler') concreteGeos.push(g)
    else woodGeos.push(g)
  }
  for (const [geos, mat] of [[woodGeos, woodFloorMat], [carpetGeos, carpetMat], [concreteGeos, concreteFloorMat]]) {
    if (!geos.length) continue
    const merged = mergeGeometries(geos, false); geos.forEach((g) => g.dispose())
    const m = new THREE.Mesh(track(merged, 'geo'), mat); m.receiveShadow = true; group.add(m)
  }
  // ceiling
  const ceil = new THREE.Mesh(track(new THREE.PlaneGeometry(worldX, worldZ), 'geo'), ceilMat)
  ceil.rotation.x = Math.PI / 2; ceil.position.set(worldX / 2, WALL_H, worldZ / 2); group.add(ceil)

  // ---------- fixtures: buzzing electric lamps + candle holders ----------
  const fixtures = []
  const lampGlowMat = track(new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), 'mat')
  const candleMat = track(new THREE.MeshBasicMaterial({ color: 0xffb060 }), 'mat')
  lamps.forEach((lp, i) => {
    const y = WALL_H - 0.12
    if (lp.candle) { // a wall candle sconce: warm steady flame
      const flame = new THREE.Mesh(track(new THREE.SphereGeometry(0.05, 6, 5), 'geo'), candleMat)
      flame.position.set(lp.x, 1.7, lp.z); group.add(flame)
      fixtures.push({ x: lp.x, z: lp.z, state: 'on', flame, candle: true })
    } else { // an electric lamp: a glowing globe that buzzes and sometimes flickers
      const globe = new THREE.Mesh(track(new THREE.SphereGeometry(0.11, 10, 8), 'geo'), lampGlowMat)
      globe.position.set(lp.x, y, lp.z); group.add(globe)
      fixtures.push({ x: lp.x, z: lp.z, state: rng() < 0.25 ? 'flicker' : 'on', globe, flicker: rng() < 0.25, seed: rng() * 10 })
    }
  })
  // a few real point lights for warmth (keep the count low; the overhead light
  // in main.js carries the baseline via litNear)
  const hallLightSpots = fixtures.filter((f) => !f.candle).slice(0, 5)
  hallLightSpots.forEach((f) => {
    const L = new THREE.PointLight(0xffcf90, 1.1, 9, 1.8); L.position.set(f.x, WALL_H - 0.3, f.z); group.add(L); f.light = L
  })

  // ---------- guest room doors (dark wood panels + gold placards) ----------
  guestDoors.forEach((d) => {
    const ry = Math.atan2(d.nx, d.nz)
    const panel = new THREE.Mesh(track(new THREE.BoxGeometry(1.25, 2.3, 0.1), 'geo'), darkWoodMat)
    panel.position.set(d.x - d.nx * 0.16, 1.15, d.z - d.nz * 0.16); panel.rotation.y = ry; group.add(panel)
    // embossed panels + a brass handle
    for (const yy of [0.55, 1.55]) {
      const emb = new THREE.Mesh(track(new THREE.BoxGeometry(0.85, 0.7, 0.02), 'geo'), goldMat)
      emb.position.set(d.x - d.nx * 0.22, yy, d.z - d.nz * 0.22); emb.rotation.y = ry; group.add(emb)
    }
    const knob = new THREE.Mesh(track(new THREE.SphereGeometry(0.04, 8, 6), 'geo'), goldMat)
    knob.position.set(d.x - d.nx * 0.24 + (d.axis === 'v' ? 0 : 0.45), 1.02, d.z - d.nz * 0.24 + (d.axis === 'h' ? 0 : 0.45)); group.add(knob)
    const placard = new THREE.Mesh(track(new THREE.PlaneGeometry(0.5, 0.25), 'geo'),
      track(new THREE.MeshBasicMaterial({ map: track(placardTexture(d.num), 'tex') }), 'mat'))
    placard.position.set(d.x - d.nx * 0.23, 2.05, d.z - d.nz * 0.23); placard.rotation.y = ry; group.add(placard)
  })

  // ---------- paintings (watching eyes) ----------
  const paintTex = track(paintingTexture(), 'tex')
  paintings.forEach((p) => {
    const ry = Math.atan2(p.nx, p.nz)
    const frame = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 1.4, 0.08), 'geo'), goldMat)
    frame.position.set(p.x - p.nx * 0.16, 1.9, p.z - p.nz * 0.16); frame.rotation.y = ry; group.add(frame)
    const art = new THREE.Mesh(track(new THREE.PlaneGeometry(0.92, 1.2), 'geo'),
      track(new THREE.MeshBasicMaterial({ map: paintTex }), 'mat'))
    art.position.set(p.x - p.nx * 0.21, 1.9, p.z - p.nz * 0.21); art.rotation.y = ry; group.add(art)
  })

  // ---------- jazz speakers (vintage turntables) ----------
  speakers.forEach((s) => {
    const cab = new THREE.Mesh(track(new THREE.BoxGeometry(0.6, 0.9, 0.4), 'geo'), darkWoodMat)
    cab.position.set(s.x, 0.45, s.z); cab.castShadow = true; group.add(cab)
    const cone = new THREE.Mesh(track(new THREE.CircleGeometry(0.16, 16), 'geo'),
      track(new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 0.8 }), 'mat'))
    cone.position.set(s.x, 0.6, s.z + 0.21); group.add(cone)
    const platter = new THREE.Mesh(track(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 20), 'geo'), goldMat)
    platter.position.set(s.x, 0.92, s.z); group.add(platter)
    // no real PointLight per speaker (keep the light count low) — the gold
    // platter + the overhead light carry it; the jazz swell does the rest
    colliders.push({ minX: s.x - 0.35, maxX: s.x + 0.35, minZ: s.z - 0.25, maxZ: s.z + 0.25 })
  })

  // ---------- Beverly Room: chandelier + Mahjong table + drinks ----------
  const bevC = { x: ((beverlyRoom.x0 + beverlyRoom.x1 + 1) / 2) * CELL, z: ((beverlyRoom.z0 + beverlyRoom.z1 + 1) / 2) * CELL }
  {
    // marble medallion under the chandelier
    const med = new THREE.Mesh(track(new THREE.CircleGeometry(2.4, 32), 'geo'), marbleMat)
    med.rotation.x = -Math.PI / 2; med.position.set(bevC.x, 0.004, bevC.z); group.add(med)
    // the chandelier: stem, arms, candle-lights, crystal drops, warm light
    const stem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 8), 'geo'), goldMat)
    stem.position.set(bevC.x, WALL_H - 0.45, bevC.z); group.add(stem)
    const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.7, 0.04, 8, 24), 'geo'), goldMat)
    ring.rotation.x = Math.PI / 2; ring.position.set(bevC.x, WALL_H - 0.95, bevC.z); group.add(ring)
    const flameMat = track(new THREE.MeshBasicMaterial({ color: 0xffe0a0 }), 'mat')
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const fx = bevC.x + Math.cos(a) * 0.7, fz = bevC.z + Math.sin(a) * 0.7
      const arm = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.015, 0.5, 6), 'geo'), goldMat)
      arm.position.set(bevC.x + Math.cos(a) * 0.35, WALL_H - 1.05, bevC.z + Math.sin(a) * 0.35); arm.rotation.z = Math.cos(a) * 0.9; arm.rotation.x = -Math.sin(a) * 0.9; group.add(arm)
      const fl = new THREE.Mesh(track(new THREE.SphereGeometry(0.05, 6, 5), 'geo'), flameMat)
      fl.position.set(fx, WALL_H - 1.2, fz); group.add(fl)
    }
    const chandLight = new THREE.PointLight(0xffdca0, 2.6, 16, 1.7); chandLight.position.set(bevC.x, WALL_H - 1.4, bevC.z); group.add(chandLight)
    // the Mahjong table: round wood top, green felt, scattered tiles, drinks
    const top = new THREE.Mesh(track(new THREE.CylinderGeometry(0.95, 0.95, 0.06, 24), 'geo'), darkWoodMat)
    top.position.set(bevC.x, 0.74, bevC.z); top.castShadow = true; group.add(top)
    const ped = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.2, 0.72, 12), 'geo'), darkWoodMat)
    ped.position.set(bevC.x, 0.36, bevC.z); group.add(ped)
    const felt = new THREE.Mesh(track(new THREE.CircleGeometry(0.9, 24), 'geo'), std({ color: 0x1f4d2e, roughness: 0.95 }))
    felt.rotation.x = -Math.PI / 2; felt.position.set(bevC.x, 0.775, bevC.z); group.add(felt)
    const tileGeo = track(new THREE.BoxGeometry(0.05, 0.03, 0.07), 'geo')
    const tileMat = std({ color: 0xe8dcc0, roughness: 0.5 })
    for (let i = 0; i < 26; i++) { // the unfinished game: some in rows, some scattered
      const inRow = i < 14
      const tx = bevC.x + (inRow ? (i - 7) * 0.09 : (rng() - 0.5) * 1.3)
      const tz = bevC.z + (inRow ? 0.1 + (i % 2) * 0.09 : (rng() - 0.5) * 1.3)
      const tile = new THREE.Mesh(tileGeo, tileMat); tile.position.set(tx, 0.8, tz); tile.rotation.y = inRow ? 0 : rng() * 3; group.add(tile)
    }
    const glassGeo = track(new THREE.CylinderGeometry(0.035, 0.03, 0.1, 10), 'geo')
    const glassMat = std({ color: 0x88aabb, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.55 })
    for (let i = 0; i < 6; i++) {
      const a = rng() * Math.PI * 2, r = 0.5 + rng() * 0.35
      const glass = new THREE.Mesh(glassGeo, glassMat); glass.position.set(bevC.x + Math.cos(a) * r, 0.82, bevC.z + Math.sin(a) * r); group.add(glass)
    }
    colliders.push({ minX: bevC.x - 1.0, maxX: bevC.x + 1.0, minZ: bevC.z - 1.0, maxZ: bevC.z + 1.0 })
  }

  // ---------- Boiler Room: machinery, pipes, furnace glow, Almond Water ----------
  const kit = createKit((x, z) => Math.floor(x / 20) + Math.floor(z / 20) * 100)
  const kitMaterials = {
    paint: { mat: std({ map: tex.paintMetal, roughness: 0.6, metalness: 0.3 }), cast: true },
    rust: { mat: std({ map: tex.rust, roughness: 0.7, metalness: 0.5 }), cast: true },
    matte: { mat: std({ roughness: 0.92 }), cast: true },
    concreteBase: { mat: std({ map: tex.concreteFloorMap, roughness: 0.95 }), cast: true },
    gauge: { mat: std({ map: tex.dials, roughness: 0.4 }) },
    wood: { mat: std({ map: tex.wood, roughness: 0.9 }), cast: true },
    paperM: { mat: std({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide }) },
    glow: { mat: track(new THREE.MeshBasicMaterial({ vertexColors: true }), 'mat'), receive: false }
  }
  {
    // machinery hugs the room CORNERS (clear of the N/W doors and the E exit);
    // the middle stays open so the crossing path to the exit is never blocked.
    // two boilers on the north-wall corners = the heat sources (furnaces)
    roomItem(kit, { item: 'boiler', x: bw.x0 + 1.5, z: bw.z0, nx: 0, nz: 1 }, rng, WALL_H)
    roomItem(kit, { item: 'boiler', x: bw.x1 - 1.5, z: bw.z0, nx: 0, nz: 1 }, rng, WALL_H)
    colliders.push({ minX: bw.x0 + 0.5, maxX: bw.x0 + 2.5, minZ: bw.z0 - 0.05, maxZ: bw.z0 + 1.7 })
    colliders.push({ minX: bw.x1 - 2.5, maxX: bw.x1 - 0.5, minZ: bw.z0 - 0.05, maxZ: bw.z0 + 1.7 })
    // turbine (west-north corner) + cabinet (west-south corner), clear of the W door
    roomItem(kit, { item: 'turbine', x: bw.x0 + 0.2, z: bw.z0 + 1.5, nx: 1, nz: 0 }, rng, WALL_H)
    roomItem(kit, { item: 'cabinet', x: bw.x0 + 0.2, z: bw.z1 - 1.5, nx: 1, nz: 0 }, rng, WALL_H)
    colliders.push({ minX: bw.x0 - 0.05, maxX: bw.x0 + 1.5, minZ: bw.z0 + 0.2, maxZ: bw.z0 + 2.8 })
    colliders.push({ minX: bw.x0 - 0.05, maxX: bw.x0 + 0.7, minZ: bw.z1 - 2.8, maxZ: bw.z1 - 0.2 })
    // switchgear on the east wall, north & south of the exit (clear of the door)
    for (const mz of [bw.z0 + 1.5, bw.z1 - 1.5]) {
      machine(kit, { x: bw.x1 - 0.2, z: mz, nx: -1, nz: 0, h: WALL_H, type: (rng() * 4) | 0 }, rng)
      colliders.push({ minX: bw.x1 - 0.7, maxX: bw.x1 + 0.05, minZ: mz - 1.3, maxZ: mz + 1.3 })
    }
    // wall + ceiling pipes, intertwined (the claustrophobic industrial look)
    for (const wall of [{ x: bw.x0, z0: bw.z0, z1: bw.z1 }, { x: bw.x1, z0: bw.z0, z1: bw.z1 }]) {
      for (let i = 0; i < 4; i++) {
        const y = 0.6 + i * 0.7
        kit.at(0, 0, 0, 1)
        kit.cyl('rust', 0x9d9385, 0.06 + (i % 2) * 0.03, wall.z1 - wall.z0 - 0.6, 'z', wall.x + (wall.x < worldX / 2 ? 0.12 : -0.12), y, (wall.z0 + wall.z1) / 2, 8)
      }
    }
    // an Almond-Water main across the ceiling with a leak
    kit.at(0, 0, 0, 1)
    kit.cyl('rust', 0xb0a698, 0.09, bw.x1 - bw.x0 - 0.6, 'x', (bw.x0 + bw.x1) / 2, WALL_H - 0.5, bw.z0 + 2.0, 10)
    kit.cyl('rust', 0xb0a698, 0.09, bw.x1 - bw.x0 - 0.6, 'x', (bw.x0 + bw.x1) / 2, WALL_H - 0.7, bw.z0 + 2.4, 10)
    for (let i = 0; i < 5; i++) kit.torus('rust', 0x8f877b, 0.1, 0.02, 'x', bw.x0 + 2 + i * 5, WALL_H - 0.5, bw.z0 + 2.0, 12)
    // drums + a cart along the south wall (no door there), clutter
    prop(kit, { type: 'drum', x: bw.x0 + 4.0, z: bw.z1 - 1.2, nx: 0, nz: -1 }, rng)
    prop(kit, { type: 'drum', x: bw.x0 + 4.8, z: bw.z1 - 1.2, nx: 0, nz: -1 }, rng)
    prop(kit, { type: 'trolley', x: bw.x1 - 4.0, z: bw.z1 - 1.2, nx: 0, nz: -1 }, rng)
    colliders.push({ minX: bw.x0 + 3.5, maxX: bw.x0 + 5.3, minZ: bw.z1 - 1.6, maxZ: bw.z1 - 0.8 })
    colliders.push({ minX: bw.x1 - 4.6, maxX: bw.x1 - 3.4, minZ: bw.z1 - 1.6, maxZ: bw.z1 - 0.8 })
    kit.flush(group, kitMaterials, track)
    // furnace glow + heat lights at the furnace anchors (the corner boilers)
    const furnaceMat = track(new THREE.MeshBasicMaterial({ color: 0xff6a1a }), 'mat')
    furnaces.forEach((f) => {
      const glowBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.7, 0.5, 0.06), 'geo'), furnaceMat)
      glowBox.position.set(f.x, 0.7, f.z + 0.1); group.add(glowBox)
      const L = new THREE.PointLight(0xff5a1a, 2.2, 9, 1.8); L.position.set(f.x, 1.0, f.z + 0.6); group.add(L)
    })
  }

  // ---------- boiler steam vents (pressurised steam shader) ----------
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

  // ---------- deathmoths (instanced, fluttering around the nests) ----------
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
  // title-screen drift never calls world.update, and the first frame would
  // otherwise show them piled at the origin)
  moths.forEach((m, i) => {
    const nest = nests[m.nest]
    mothP.set(nest.x + Math.cos(m.angle) * m.radius, m.y, nest.z + Math.sin(m.angle) * m.radius)
    mothQ.setFromAxisAngle(mothUp, 0); mothS.set(m.size, m.size, 1)
    mothM4.compose(mothP, mothQ, mothS); mothInst.setMatrixAt(i, mothM4)
  })
  mothInst.instanceMatrix.needsUpdate = true

  // ---------- elevator (copper cage landmark, against the spawn cell's west wall) ----------
  {
    const ex = level.spawn.x * CELL, ez = level.spawn.z * CELL + 0.85 // north of the stairway
    const back = new THREE.Mesh(track(new THREE.BoxGeometry(0.15, 2.4, 1.6), 'geo'), copperMat)
    back.position.set(ex + 0.1, 1.2, ez); group.add(back)
    for (let i = 0; i < 5; i++) { // copper cage bars
      const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.02, 2.3, 6), 'geo'), copperMat)
      bar.position.set(ex + 0.6, 1.15, ez - 0.7 + i * 0.35); group.add(bar)
    }
    const top = new THREE.Mesh(track(new THREE.BoxGeometry(1.5, 0.12, 1.5), 'geo'), copperMat)
    top.position.set(ex + 0.2, 2.35, ez); group.add(top)
    const floorSign = new THREE.Mesh(track(new THREE.PlaneGeometry(0.7, 0.35), 'geo'),
      track(new THREE.MeshBasicMaterial({ map: track(canvasTex(256, 128, (g, w, h) => {
        g.fillStyle = '#1a1206'; g.fillRect(0, 0, w, h)
        g.fillStyle = '#e8c878'; g.font = 'bold 40px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
        g.fillText('1 – 12', w / 2, h / 2 - 18); g.font = 'bold 22px Georgia, serif'; g.fillStyle = '#c0392b'; g.fillText('13+  ☠', w / 2, h / 2 + 22)
      }), 'tex') }), 'mat'))
    floorSign.position.set(ex + 0.62, 1.9, ez - 0.5); floorSign.rotation.y = Math.PI / 2; group.add(floorSign)
    colliders.push({ minX: ex - 0.05, maxX: ex + 0.75, minZ: ez - 0.8, maxZ: ez + 0.8 })
  }

  // ---------- stairway up (back to Level 4) ----------
  {
    const s = stairUp
    for (let i = 0; i < 6; i++) { // steps climbing the west wall
      const step = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 0.18, 1.4 - i * 0.05), 'geo'), darkWoodMat)
      step.position.set(s.x + 0.2 + i * 0.02, 0.09 + i * 0.18, s.z); group.add(step)
    }
    const dark = new THREE.Mesh(track(new THREE.PlaneGeometry(1.4, 2.3), 'geo'), track(new THREE.MeshBasicMaterial({ color: 0x050505 }), 'mat'))
    dark.position.set(s.x + 0.05, 1.15, s.z); dark.rotation.y = Math.PI / 2; group.add(dark)
    const sign = new THREE.Mesh(track(new THREE.PlaneGeometry(0.9, 0.3), 'geo'),
      track(new THREE.MeshBasicMaterial({ map: track(canvasTex(256, 96, (g, w, h) => {
        g.fillStyle = '#1a1206'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8c878'; g.font = 'bold 40px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
        g.fillText('▲ LEVEL 4', w / 2, h / 2)
      }), 'tex') }), 'mat'))
    sign.position.set(s.x + 0.1, 2.2, s.z); sign.rotation.y = Math.PI / 2; group.add(sign)
    const useBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.8, 2.0, 1.6), 'geo'), track(new THREE.MeshBasicMaterial(), 'mat'))
    useBox.visible = false; useBox.position.set(s.x + 0.4, 1.1, s.z)
    useBox.userData.use = { kind: 'stairUp', prompt: 'Climb the stairs to <b>Level 4</b>', range: 2.6 }
    group.add(useBox); uses.push(useBox)
  }

  // ---------- exit: the deep door at the end of the Boiler Room (down to Level 6) ----------
  let exitCross = null
  {
    const e = exit
    const ry = Math.atan2(e.nx, e.nz)
    const frame = new THREE.Mesh(track(new THREE.BoxGeometry(2.2, 2.7, 0.2), 'geo'), copperMat)
    frame.position.set(e.x + 0.05, 1.35, e.z); frame.rotation.y = ry; group.add(frame)
    const dark = new THREE.Mesh(track(new THREE.PlaneGeometry(1.7, 2.4), 'geo'), track(new THREE.MeshBasicMaterial({ color: 0x0a0503 }), 'mat'))
    dark.position.set(e.x - 0.06, 1.2, e.z); dark.rotation.y = ry + Math.PI; group.add(dark)
    // warm glow rising from below (the heat of Level 6)
    const below = new THREE.PointLight(0xff4a10, 1.6, 6, 2); below.position.set(e.x - 0.6, 0.4, e.z); group.add(below)
    const sign = new THREE.Mesh(track(new THREE.PlaneGeometry(0.9, 0.3), 'geo'),
      track(new THREE.MeshBasicMaterial({ map: track(canvasTex(256, 96, (g, w, h) => {
        g.fillStyle = '#1a0a04'; g.fillRect(0, 0, w, h); g.fillStyle = '#ff7a3a'; g.font = 'bold 40px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
        g.fillText('▼ LEVEL 6', w / 2, h / 2)
      }), 'tex') }), 'mat'))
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

  // ---------- world interface helpers ----------
  function nearestOnFixture(px, pz) {
    let best = null, bd = Infinity
    for (const f of fixtures) { const d = Math.hypot(f.x - px, f.z - pz); if (d < bd) { bd = d; best = f } }
    return best ? { fixture: { value: 0.85 }, dist: bd } : null
  }
  function litNear(px, pz) {
    // warm baseline so the hotel glows; lamps and the chandelier brighten it
    let v = 0.62
    for (const f of fixtures) if (Math.hypot(f.x - px, f.z - pz) < 6) { v = Math.max(v, 1); break }
    if (Math.hypot(bevC.x - px, bevC.z - pz) < 9) v = 1
    return v
  }
  const inSafe = (px, pz) => roomAtWorld(px, pz) === 'beverly' // the ballroom is the calm hub

  // ---------- per-frame update ----------
  let lastRoom = null
  function update(dt, t, px, pz, camPos, opts = {}) {
    playerEffect.sanity = 0; playerEffect.slow = 1; playerEffect.heat = 0; playerEffect.steam = false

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
      // flashlight looking at the nest scatters them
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
    world.mothNear = mothDrain > 0.5
    if (mothDrain > 0.5) playerEffect.sanity = Math.max(playerEffect.sanity, mothDrain)

    // lamp buzz/flicker
    for (const f of fixtures) {
      if (f.candle && f.flame) f.flame.scale.setScalar(0.85 + Math.sin(t * 9 + f.x) * 0.15)
      else if (f.flicker) {
        const on = Math.sin(t * 23 + f.seed) > -0.7 && Math.sin(t * 7.3 + f.seed * 2) > -0.4
        if (f.globe) f.globe.visible = on
        if (f.light) f.light.intensity = on ? 1.1 : 0.05
      } else if (f.globe) {
        f.globe.scale.setScalar(0.95 + Math.sin(t * 2 + f.seed || 0) * 0.05)
      }
    }

    // jazz proximity (nearest turntable) — main.js swells the loop by this
    let jd = Infinity
    for (const s of speakers) jd = Math.min(jd, Math.hypot(s.x - px, s.z - pz))
    world.jazzProx = THREE.MathUtils.clamp(1 - jd / 7, 0, 1)
    world.machinery = inBoiler ? 1 : THREE.MathUtils.clamp(1 - Math.hypot((bw.x0 + bw.x1) / 2 - px, (bw.z0 + bw.z1) / 2 - pz) / 24, 0, 1)

    // room entry events
    const rt = roomAtWorld(px, pz)
    if (rt && rt !== lastRoom) { events.push({ type: 'roomEnter', room: rt }); }
    lastRoom = rt
  }

  function interact(rec) {
    if (rec.kind === 'stairUp') events.push({ type: 'back' })
  }

  function dispose() {
    for (const g of disposables.geo) g.dispose()
    for (const m of disposables.mat) m.dispose()
    for (const tx of disposables.tex) tx.dispose()
    if (mothInst.dispose) mothInst.dispose()
  }

  const world = {
    group, colliders, fixtures, pickups: [], uses, interact,
    figure: null, smiler: { active: false, dist: 999 }, flicker: { active: false },
    events, playerEffect, machinery: 0, jazzProx: 0, speakers,
    update, nearestOnFixture, gazeIntensity: () => 0, litNear,
    inSafe, inManila: inSafe, crossedExit, exitProximity,
    exitPush, exitPlane: null,
    dispose
  }
  return world
}

export { buildLevel5 as buildWorld }
