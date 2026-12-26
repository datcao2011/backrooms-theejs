import * as THREE from 'three'
import {
  BinBuilder, setTransform, box, cylinder, blob, frameInto
} from '../geom/BinBuilder.js'
import { thermosMesh, energyBarMesh, batteryMesh, flashlightPropMesh } from '../props/propBuilders.js'
import {
  CELL, ROAD, SIDEWALK, BLOCK, NEAR_R, FAR_R, EXIT_FIRST, EXIT_EVERY,
  buildCell, isExitRow, mulberry32, hash2
} from './level11.js'

const GROUND_CELLS = 7
const LOBBY_H = 3.2   // ground-floor lobby ceiling
const LOBBY_WT = 0.3  // lobby wall thickness
const DOOR_W = 2.6    // doorway width
const DOOR_H = 2.7    // doorway height
const FLOOR_H = 3.2   // tower storey pitch (slab top to slab top)
const SLAB_T = 0.3    // tower slab thickness
const STAIR_W = 1.3   // stair run width
const N_RISERS = 9    // risers per storey (0.356 m each — walkable)
const _m = new THREE.Matrix4()
const _c = new THREE.Color()

function rgb(hex) {
  _c.setHex(hex)
  return [_c.r, _c.g, _c.b]
}

function addBox(bin, x, y, z, w, h, d, hex, ry = 0, uvPer = 4) {
  frameInto(_m, x, y, z, ry)
  setTransform(bin, _m)
  const [r, g, b] = rgb(hex)
  box(bin, w, h, d, r, g, b, uvPer)
}

function addCyl(bin, x, y, z, r0, r1, len, seg, hex, ry = 0) {
  frameInto(_m, x, y, z, ry)
  setTransform(bin, _m)
  const [r, g, b] = rgb(hex)
  cylinder(bin, r0, r1, len, seg, r, g, b, true)
}

function addBlob(bin, x, y, z, radius, hex) {
  frameInto(_m, x, y, z, 0)
  setTransform(bin, _m)
  const [r, g, b] = rgb(hex)
  blob(bin, radius, r, g, b)
}

function makeMaterials() {
  const std = (opts = {}) => new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    metalness: 0.05,
    ...opts
  })
  return {
    wall: std({ roughness: 0.82, metalness: 0.08 }),
    trim: std({ roughness: 0.72, metalness: 0.15 }),
    glass: std({ roughness: 0.18, metalness: 0.75 }),
    metal: std({ roughness: 0.45, metalness: 0.65 }),
    bark: std({ roughness: 0.92, metalness: 0.0 }),
    canopy: std({ roughness: 0.88, metalness: 0.0 }),
    car: std({ roughness: 0.35, metalness: 0.55 }),
    emit: new THREE.MeshBasicMaterial({ vertexColors: true }),
    barricade: std({ roughness: 0.65, metalness: 0.2 }),
    sign: new THREE.MeshBasicMaterial({ vertexColors: true }),
    road: new THREE.MeshStandardMaterial({ color: 0x35393f, roughness: 0.88, metalness: 0.04 }),
    sidewalk: new THREE.MeshStandardMaterial({ color: 0x8f9296, roughness: 0.9, metalness: 0.02 }),
    park: new THREE.MeshStandardMaterial({ color: 0x4b6343, roughness: 0.95, metalness: 0.0 }),
    stripe: new THREE.MeshStandardMaterial({ color: 0xd8d6cc, roughness: 0.85, metalness: 0.0 }),
    stripeYellow: new THREE.MeshStandardMaterial({ color: 0xb9a45c, roughness: 0.85, metalness: 0.0 })
  }
}

function makeTileBins() {
  const names = ['wall', 'trim', 'glass', 'metal', 'bark', 'canopy', 'car', 'emit', 'barricade', 'sign']
  const bins = {}
  for (const n of names) bins[n] = new BinBuilder(`l11:${n}`)
  return bins
}

function buildGroundPatch(mats) {
  const group = new THREE.Group()
  group.name = 'l11:ground'
  const count = GROUND_CELLS * GROUND_CELLS

  // Road base slab (covers whole cell at y = 0)
  const roadGeo = new THREE.BoxGeometry(CELL, 0.2, CELL)
  const roadInst = new THREE.InstancedMesh(roadGeo, mats.road, count)
  roadInst.receiveShadow = true

  // Block raised sidewalk slab
  const swGeo = new THREE.BoxGeometry(BLOCK, 0.16, BLOCK)
  const swInst = new THREE.InstancedMesh(swGeo, mats.sidewalk, count)
  swInst.receiveShadow = true

  // Center lane dash markings along west road (x = ROAD * 0.5) — pale yellow
  const dashGeo = new THREE.BoxGeometry(0.18, 0.02, 3.2)
  const dashInst = new THREE.InstancedMesh(dashGeo, mats.stripeYellow, count * 3)

  // Center lane dash markings along south road (z = ROAD * 0.5)
  const dashZGeo = new THREE.BoxGeometry(3.2, 0.02, 0.18)
  const dashZInst = new THREE.InstancedMesh(dashZGeo, mats.stripeYellow, count * 3)

  // Zebra crosswalks on the two approaches this cell owns (west road, just
  // north of the intersection; south road, just east of it) — the four
  // neighbouring cells fill in the other arms
  const zebraZGeo = new THREE.BoxGeometry(0.55, 0.02, 2.7)
  const zebraZInst = new THREE.InstancedMesh(zebraZGeo, mats.stripe, count * 11)
  const zebraXGeo = new THREE.BoxGeometry(2.7, 0.02, 0.55)
  const zebraXInst = new THREE.InstancedMesh(zebraXGeo, mats.stripe, count * 11)

  const mat = new THREE.Matrix4()
  const half = (GROUND_CELLS - 1) * 0.5
  let i = 0, di = 0, zi = 0
  for (let gz = -half; gz <= half; gz++) {
    for (let gx = -half; gx <= half; gx++) {
      const ox = gx * CELL
      const oz = gz * CELL
      mat.makeTranslation(ox + CELL * 0.5, -0.1, oz + CELL * 0.5)
      roadInst.setMatrixAt(i, mat)
      mat.makeTranslation(ox + ROAD + BLOCK * 0.5, 0.08, oz + ROAD + BLOCK * 0.5)
      swInst.setMatrixAt(i, mat)
      for (let d = 0; d < 3; d++) {
        mat.makeTranslation(ox + ROAD * 0.5, 0.01, oz + ROAD + 6 + d * 11)
        dashInst.setMatrixAt(di, mat)
        mat.makeTranslation(ox + ROAD + 6 + d * 11, 0.01, oz + ROAD * 0.5)
        dashZInst.setMatrixAt(di, mat)
        di++
      }
      for (let k = 0; k < 11; k++) {
        mat.makeTranslation(ox + 0.8 + k * 1.15, 0.012, oz + ROAD + 1.6)
        zebraZInst.setMatrixAt(zi, mat)
        mat.makeTranslation(ox + ROAD + 1.6, 0.012, oz + 0.8 + k * 1.15)
        zebraXInst.setMatrixAt(zi, mat)
        zi++
      }
      i++
    }
  }
  roadInst.instanceMatrix.needsUpdate = true
  swInst.instanceMatrix.needsUpdate = true
  dashInst.instanceMatrix.needsUpdate = true
  dashZInst.instanceMatrix.needsUpdate = true
  zebraZInst.instanceMatrix.needsUpdate = true
  zebraXInst.instanceMatrix.needsUpdate = true
  group.add(roadInst, swInst, dashInst, dashZInst, zebraZInst, zebraXInst)
  return group
}

// Ground-floor lobby: the wall box is raised to LOBBY_H, the ground floor is
// built from four wall segments with a real doorway on the street face, and
// the interior gets columns, a desk, a bench and warm ceiling panels. Only the
// door face differs between 'S' (door on -z, the south road) and 'W' (door on
// -x, the west road) — colliders are split around the doorway so you can
// actually walk in.
function buildLobby(b, bins, colliders, tower) {
  const B = 0.16
  const cx = b.cx, cz = b.cz
  const w = b.w, d = b.d
  const x0 = cx - w * 0.5, x1 = cx + w * 0.5
  const z0 = cz - d * 0.5, z1 = cz + d * 0.5
  const face = b.lobby.face
  const wallHex = 0x6e7276, trimHex = b.trim
  const segW = (face === 'S' ? w : d) - DOOR_W

  // Upper mass from LOBBY_H up (the mass's underside is the lobby ceiling) —
  // towers build storey rings instead, so they skip the monolithic shell
  if (!tower) {
    addBox(bins.wall, cx, B + LOBBY_H + (b.h - LOBBY_H) * 0.5, cz, w, b.h - LOBBY_H, d, b.wall, 0, 5)
  }

  // Ground walls. Door wall split around the gap, the rest solid.
  const wy = B + LOBBY_H * 0.5
  if (face === 'S') {
    addBox(bins.wall, x0 + segW * 0.25, wy, z0 + LOBBY_WT * 0.5, segW * 0.5, LOBBY_H, LOBBY_WT, wallHex, 0, 5)
    addBox(bins.wall, x1 - segW * 0.25, wy, z0 + LOBBY_WT * 0.5, segW * 0.5, LOBBY_H, LOBBY_WT, wallHex, 0, 5)
    addBox(bins.wall, cx, wy, z1 - LOBBY_WT * 0.5, w, LOBBY_H, LOBBY_WT, wallHex, 0, 5)
    addBox(bins.wall, x0 + LOBBY_WT * 0.5, wy, cz, LOBBY_WT, LOBBY_H, d - LOBBY_WT * 2, wallHex, 0, 5)
    addBox(bins.wall, x1 - LOBBY_WT * 0.5, wy, cz, LOBBY_WT, LOBBY_H, d - LOBBY_WT * 2, wallHex, 0, 5)
    colliders.push(
      { minX: x0, maxX: x0 + segW * 0.5, minZ: z0, maxZ: z0 + LOBBY_WT },
      { minX: x1 - segW * 0.5, maxX: x1, minZ: z0, maxZ: z0 + LOBBY_WT },
      { minX: x0, maxX: x1, minZ: z1 - LOBBY_WT, maxZ: z1 },
      { minX: x0, maxX: x0 + LOBBY_WT, minZ: z0, maxZ: z1 },
      { minX: x1 - LOBBY_WT, maxX: x1, minZ: z0, maxZ: z1 }
    )
  } else {
    addBox(bins.wall, x0 + LOBBY_WT * 0.5, wy, z0 + segW * 0.25, LOBBY_WT, LOBBY_H, segW * 0.5, wallHex, 0, 5)
    addBox(bins.wall, x0 + LOBBY_WT * 0.5, wy, z1 - segW * 0.25, LOBBY_WT, LOBBY_H, segW * 0.5, wallHex, 0, 5)
    addBox(bins.wall, x1 - LOBBY_WT * 0.5, wy, cz, LOBBY_WT, LOBBY_H, d, wallHex, 0, 5)
    addBox(bins.wall, cx, wy, z0 + LOBBY_WT * 0.5, w - LOBBY_WT * 2, LOBBY_H, LOBBY_WT, wallHex, 0, 5)
    addBox(bins.wall, cx, wy, z1 - LOBBY_WT * 0.5, w - LOBBY_WT * 2, LOBBY_H, LOBBY_WT, wallHex, 0, 5)
    colliders.push(
      { minX: x0, maxX: x0 + LOBBY_WT, minZ: z0, maxZ: z0 + segW * 0.5 },
      { minX: x0, maxX: x0 + LOBBY_WT, minZ: z1 - segW * 0.5, maxZ: z1 },
      { minX: x1 - LOBBY_WT, maxX: x1, minZ: z0, maxZ: z1 },
      { minX: x0, maxX: x1, minZ: z0, maxZ: z0 + LOBBY_WT },
      { minX: x0, maxX: x1, minZ: z1 - LOBBY_WT, maxZ: z1 }
    )
  }

  // Door dressing: lintel over the gap, dark jambs, lit sign strip outside
  const lintelH = LOBBY_H - DOOR_H
  if (face === 'S') {
    addBox(bins.trim, cx, B + DOOR_H + lintelH * 0.5, z0 + LOBBY_WT * 0.5, DOOR_W, lintelH, LOBBY_WT, trimHex, 0, 4)
    addBox(bins.trim, cx - DOOR_W * 0.5 + 0.06, B + DOOR_H * 0.5, z0 + LOBBY_WT * 0.5, 0.12, DOOR_H, LOBBY_WT + 0.08, 0x17191c, 0, 2)
    addBox(bins.trim, cx + DOOR_W * 0.5 - 0.06, B + DOOR_H * 0.5, z0 + LOBBY_WT * 0.5, 0.12, DOOR_H, LOBBY_WT + 0.08, 0x17191c, 0, 2)
    addBox(bins.emit, cx, B + LOBBY_H - 0.32, z0 - 0.07, Math.min(DOOR_W + 1.6, w * 0.6), 0.3, 0.08, 0xffe2b0, 0, 2)
  } else {
    addBox(bins.trim, x0 + LOBBY_WT * 0.5, B + DOOR_H + lintelH * 0.5, cz, LOBBY_WT, lintelH, DOOR_W, trimHex, 0, 4)
    addBox(bins.trim, x0 + LOBBY_WT * 0.5, B + DOOR_H * 0.5, cz - DOOR_W * 0.5 + 0.06, LOBBY_WT + 0.08, DOOR_H, 0.12, 0x17191c, 0, 2)
    addBox(bins.trim, x0 + LOBBY_WT * 0.5, B + DOOR_H * 0.5, cz + DOOR_W * 0.5 - 0.06, LOBBY_WT + 0.08, DOOR_H, 0.12, 0x17191c, 0, 2)
    addBox(bins.emit, x0 - 0.07, B + LOBBY_H - 0.32, cz, 0.08, 0.3, Math.min(DOOR_W + 1.6, d * 0.6), 0xffe2b0, 0, 2)
  }

  // Interior dressing: darker floor, two columns, reception desk, bench,
  // warm ceiling panels — plus their colliders
  addBox(bins.trim, cx, B + 0.02, cz, w - LOBBY_WT * 2, 0.05, d - LOBBY_WT * 2, 0x3c4045, 0, 4)
  const colXs = face === 'S' ? [cx - w * 0.2, cx + w * 0.2] : [cx, cx]
  const colZs = face === 'S' ? [cz, cz] : [cz - d * 0.2, cz + d * 0.2]
  for (let i = 0; i < 2; i++) {
    addBox(bins.wall, colXs[i], B + LOBBY_H * 0.5, colZs[i], 0.42, LOBBY_H, 0.42, wallHex, 0, 3)
    colliders.push({ minX: colXs[i] - 0.24, maxX: colXs[i] + 0.24, minZ: colZs[i] - 0.24, maxZ: colZs[i] + 0.24 })
  }
  let deskX, deskZ, deskW, deskD
  if (face === 'S') {
    deskX = cx; deskZ = z1 - LOBBY_WT - 0.5; deskW = 2.1; deskD = 0.72
  } else {
    deskX = x1 - LOBBY_WT - 0.5; deskZ = cz; deskW = 0.72; deskD = 2.1
  }
  addBox(bins.trim, deskX, B + 0.5, deskZ, deskW, 1.0, deskD, 0x4a4038, 0, 3)
  colliders.push({ minX: deskX - deskW * 0.5, maxX: deskX + deskW * 0.5, minZ: deskZ - deskD * 0.5, maxZ: deskZ + deskD * 0.5 })
  const bnx = face === 'S' ? x0 + LOBBY_WT + 0.95 : cx
  const bnz = face === 'S' ? cz + 1.4 : z0 + LOBBY_WT + 0.95
  const alongZ = face === 'W'
  addBox(bins.trim, bnx, B + 0.44, bnz, alongZ ? 0.55 : 1.8, 0.1, alongZ ? 1.8 : 0.55, 0x5c4a38, 0, 2)
  addBox(bins.trim, bnx, B + 0.72, bnz, alongZ ? 0.12 : 1.8, 0.36, alongZ ? 1.8 : 0.12, 0x5c4a38, 0, 2)
  colliders.push({
    minX: bnx - (alongZ ? 0.32 : 0.95), maxX: bnx + (alongZ ? 0.32 : 0.95),
    minZ: bnz - (alongZ ? 0.95 : 0.32), maxZ: bnz + (alongZ ? 0.95 : 0.32)
  })
  for (let i = 0; i < 2; i++) {
    addBox(bins.emit, colXs[i], B + LOBBY_H - 0.14, colZs[i], 1.3, 0.06, 1.0, 0xffe9c8, 0, 2)
  }
}

// Climbable tower: the lobby ground floor (from buildLobby, minus the solid
// upper mass) plus per-storey wall rings, slab floors that are real platforms,
// a 9-riser stair core up the east side and office furniture on every storey.
// Only the GROUND walls get colliders — the level's colliders are 2D and block
// at every height, so upper rings are dressing and the stair core stays clear.
// The roof slab is walkable; anything of the building above it is a sealed
// shell box (visual, from the generic band loop).
function buildTower(b, bins, colliders, platforms, level, cell) {
  buildLobby(b, bins, colliders, true)
  const B = 0.16
  const n = b.tower
  const x0 = b.cx - b.w * 0.5, x1 = b.cx + b.w * 0.5
  const z0 = b.cz - b.d * 0.5, z1 = b.cz + b.d * 0.5
  const sx0 = x1 - STAIR_W - 0.3, sx1 = x1 - 0.3          // shaft strip (east)
  const hz0 = z0 + 0.6, hz1 = hz0 + (N_RISERS - 1) * 0.3  // slab hole (stair run)
  const rise = FLOOR_H / N_RISERS
  const trng = mulberry32(hash2(level.seed ^ 0x9e37, cell.kx * 3 + 1, cell.kz * 5 + 2))

  // slab plate minus the shaft hole → three platform rects + their meshes
  const slab = (Y) => {
    const segs = [
      [x0, sx0, z0, z1],
      [sx0, x1, z0, hz0],
      [sx0, x1, hz1, z1]
    ]
    for (const [a, c, e, g] of segs) {
      if (c - a < 0.2 || g - e < 0.2) continue
      addBox(bins.trim, (a + c) * 0.5, Y - SLAB_T * 0.5, (e + g) * 0.5, c - a, SLAB_T, g - e, 0x4b5056, 0, 4)
      platforms.push({ x0: a, x1: c, z0: e, z1: g, y: Y })
    }
  }

  for (let i = 1; i <= n; i++) {
    const Y = B + FLOOR_H * i          // this storey's floor surface
    const yPrev = Y - FLOOR_H
    const wallH = FLOOR_H - SLAB_T

    // storey wall ring (visual only — 2D colliders here would seal the lobby)
    addBox(bins.wall, b.cx, Y + wallH * 0.5, z0 + 0.125, b.w, wallH, 0.25, 0x6e7276, 0, 5)
    addBox(bins.wall, b.cx, Y + wallH * 0.5, z1 - 0.125, b.w, wallH, 0.25, 0x6e7276, 0, 5)
    addBox(bins.wall, x0 + 0.125, Y + wallH * 0.5, b.cz, 0.25, wallH, b.d - 0.5, 0x6e7276, 0, 5)
    addBox(bins.wall, x1 - 0.125, Y + wallH * 0.5, b.cz, 0.25, wallH, b.d - 0.5, 0x6e7276, 0, 5)

    // slab floor with the stair hole
    slab(Y)

    // the stair: N_RISERS steps up the shaft, top riser lands at slab level
    for (let k = 0; k < N_RISERS; k++) {
      const top = yPrev + rise * (k + 1)
      const zc = hz0 + 0.3 * (k + 0.5)
      addBox(bins.trim, (sx0 + sx1) * 0.5, (yPrev + top) * 0.5, zc, STAIR_W, top - yPrev, 0.32, 0x565b60, 0, 3)
      platforms.push({ x0: sx0, x1: sx1, z0: hz0 + 0.3 * k, z1: hz0 + 0.3 * (k + 1), y: top })
    }

    // landing rail along the hole's west edge (dressing, not a wall)
    addBox(bins.metal, sx0, Y + 0.55, (hz0 + hz1) * 0.5, 0.07, 1.1, hz1 - hz0, 0x3a3f45, 0, 2)

    // furniture: two desks against the west wall, chairs, a filing cabinet,
    // cold ceiling panels — x kept clear of the stair shaft
    const fy = Y + 0.4
    for (let d2 = 0; d2 < 2; d2++) {
      const dz = z0 + 1.6 + d2 * (b.d - 3.6) * 0.7 + trng() * 0.8
      const dx = x0 + 1.0 + trng() * 1.2
      if (dz < hz1 + 1.2 && dz > hz0 - 1.2) continue // never under the stair
      addBox(bins.trim, dx, fy, dz, 0.8, 0.72, 1.5, 0x585048, 0, 2)
      addBox(bins.trim, dx + 0.75, fy, dz + (trng() - 0.5), 0.5, 0.5, 0.5, 0x3c4045, 0, 1)
      colliders.push({ minX: dx - 0.4, maxX: dx + 1.0, minZ: dz - 0.75, maxZ: dz + 0.75 })
    }
    const cabZ = z0 + 1.2 + trng() * Math.max(0.5, b.d - 2.4)
    if (cabZ > hz1 + 1.0 || cabZ < hz0 - 1.0) {
      addBox(bins.trim, x0 + 0.45, Y + 0.9, cabZ, 0.5, 1.8, 0.6, 0x494f55, 0, 2)
    }
    addBox(bins.emit, b.cx - b.w * 0.2, Y + wallH - 0.12, b.cz, 1.6, 0.05, 1.2, 0xdfe8f0, 0, 2)
  }

  // roof slab (walkable, no hole) + parapet dressing
  const Yroof = B + FLOOR_H * (n + 1)
  addBox(bins.trim, b.cx, Yroof - SLAB_T * 0.5, b.cz, b.w, SLAB_T, b.d, 0x4b5056, 0, 4)
  platforms.push({ x0, x1, z0, z1, y: Yroof })

  // sealed shell for any height above the roof (the tower still reads as its
  // full b.h; the generic window bands wrap it)
  if (b.h > Yroof - B + 1) {
    const shellH = B + b.h - Yroof
    addBox(bins.wall, b.cx, Yroof + shellH * 0.5, b.cz, b.w, shellH, b.d, b.wall, 0, 5)
  }
}

function buildNearTile(cell, mats, level, shared) {
  const bins = makeTileBins()
  const group = new THREE.Group()
  group.name = `l11:tile:${cell.kx}:${cell.kz}`
  const colliders = []
  const uses = []
  const pickups = []
  const lamps = []
  const parkMeshes = []
  const platforms = []

  // Park turf patch
  if (cell.isPark) {
    const pg = new THREE.PlaneGeometry(BLOCK - SIDEWALK * 1.4, BLOCK - SIDEWALK * 1.4)
    pg.rotateX(-Math.PI / 2)
    const pm = new THREE.Mesh(pg, mats.park)
    pm.position.set(cell.ox + ROAD + BLOCK * 0.5, 0.175, cell.oz + ROAD + BLOCK * 0.5)
    pm.receiveShadow = true
    group.add(pm)
    parkMeshes.push(pm)
  }

  // Buildings — solid monoliths stay sealed boxes; the rest open into a lobby
  const bx0 = cell.ox + ROAD, bz0 = cell.oz + ROAD
  for (const b of cell.buildings) {
    const base = 0.16
    if (b.tower) {
      buildTower(b, bins, colliders, platforms, level, cell)
    } else if (b.lobby) {
      buildLobby(b, bins, colliders)
    } else {
      addBox(bins.wall, b.cx, base + b.h * 0.5, b.cz, b.w, b.h, b.d, b.wall, 0, 5)
      // Ground-floor dark plinth band
      addBox(bins.trim, b.cx, base + 1.8, b.cz, b.w + 0.18, 3.6, b.d + 0.18, b.trim, 0, 4)
      colliders.push({
        minX: b.cx - b.w * 0.5,
        maxX: b.cx + b.w * 0.5,
        minZ: b.cz - b.d * 0.5,
        maxZ: b.cz + b.d * 0.5
      })
    }
    // Parapet / cornice trim
    addBox(bins.trim, b.cx, base + b.h + 0.25, b.cz, b.w + 0.45, 0.5, b.d + 0.45, b.trim, 0, 4)

    // Mirror-tinted horizontal window bands (fast & crisp skyscrapers!)
    const maxBands = Math.min(b.floors, 12)
    const stepY = (b.h - 4.0) / Math.max(1, maxBands)
    for (let f = 0; f < maxBands; f++) {
      const wy = base + 4.4 + f * stepY
      if (wy + 1.4 > base + b.h - 0.5) break
      addBox(bins.glass, b.cx, wy, b.cz, b.w + 0.08, 1.55, b.d + 0.08, b.glass, 0, 4)
    }

    // Rooftop penthouse / mechanical box
    if (b.penthouse) {
      const pw = b.w * 0.42
      const pd = b.d * 0.42
      const ph = 2.6 + (b.h > 36 ? 2.2 : 0)
      addBox(bins.trim, b.cx, base + b.h + ph * 0.5, b.cz, pw, ph, pd, b.trim, 0, 4)
    }

    // Awning on lower buildings
    if (b.awning) {
      addBox(bins.barricade, b.cx, base + 3.2, b.cz - b.d * 0.5 - 0.9, Math.min(b.w * 0.55, 6), 0.22, 1.8, 0x3f4c59, 0, 2)
    }

    // Ground-floor shopfront on sealed low buildings — a glass band around
    // the base plus a white lettering sign on the street-facing side
    if (b.shop) {
      const face = (b.cx - bx0) <= (b.cz - bz0) ? 'W' : 'S'
      addBox(bins.glass, b.cx, base + 1.5, b.cz, b.w + 0.14, 3.0, b.d + 0.14, 0x2a3642, 0, 4)
      if (face === 'S') {
        const sw = Math.min(b.w * 0.7, 6.5)
        addBox(bins.trim, b.cx, base + 3.9, b.cz - b.d * 0.5 - 0.06, sw + 0.3, 0.78, 0.05, 0x2f3338, 0, 2)
        addBox(bins.emit, b.cx, base + 3.9, b.cz - b.d * 0.5 - 0.1, sw, 0.55, 0.06, 0xece8dd, 0, 2)
        for (let k = 0; k < 3; k++) {
          addBox(bins.trim, b.cx + sw * (0.25 + k * 0.25), base + 3.9, b.cz - b.d * 0.5 - 0.14, 0.09, 0.4, 0.03, 0x2f3338, 0, 1)
        }
      } else {
        const sd = Math.min(b.d * 0.7, 6.5)
        addBox(bins.trim, b.cx - b.w * 0.5 - 0.06, base + 3.9, b.cz, 0.05, 0.78, sd + 0.3, 0x2f3338, 0, 2)
        addBox(bins.emit, b.cx - b.w * 0.5 - 0.1, base + 3.9, b.cz, 0.06, 0.55, sd, 0xece8dd, 0, 2)
        for (let k = 0; k < 3; k++) {
          addBox(bins.trim, b.cx - b.w * 0.5 - 0.14, base + 3.9, b.cz + sd * (0.25 + k * 0.25), 0.03, 0.4, 0.09, 0x2f3338, 0, 1)
        }
      }
    }

    // Vertical orange wall panel — the avenue's landmark advertising (white
    // letter bars on an emissive orange board, flush on the street face)
    if (b.meg) {
      const ph = Math.min(6.4, b.h - 4.5)
      const yC = base + 3.3 + ph * 0.5
      if (b.meg.face === 'W') {
        const px = b.cx - b.w * 0.5 - 0.14
        addBox(bins.trim, px + 0.06, yC, b.cz, 0.08, ph + 0.3, 1.9, 0x2f3338, 0, 2)
        addBox(bins.emit, px, yC, b.cz, 0.12, ph, 1.7, 0xd8622c, 0, 2)
        for (let k = 0; k < 3; k++) {
          addBox(bins.emit, px - 0.09, base + 3.9 + k * 1.7, b.cz, 0.05, 0.62, 1.25, 0xf2ede2, 0, 1)
        }
      } else {
        const pz = b.cz - b.d * 0.5 - 0.14
        addBox(bins.trim, b.cx, yC, pz + 0.06, 1.9, ph + 0.3, 0.08, 0x2f3338, 0, 2)
        addBox(bins.emit, b.cx, yC, pz, 1.7, ph, 0.12, 0xd8622c, 0, 2)
        for (let k = 0; k < 3; k++) {
          addBox(bins.emit, b.cx, base + 3.9 + k * 1.7, pz - 0.09, 1.25, 0.62, 0.05, 0xf2ede2, 0, 1)
        }
      }
    }
  }

  // Billboards — panel on masts down to the sidewalk. cylinder() is
  // BASE-anchored, so the mast y is the ground and its length reaches the
  // panel's bottom edge (passing the panel's centre y made every mast float)
  for (const bb of cell.billboards) {
    const mastLen = Math.max(0.5, bb.y - (bb.h + 0.3) * 0.5 - 0.16)
    for (const s of [-1, 1]) {
      addCyl(bins.metal, bb.x + s * bb.w * 0.35, 0.16, bb.z - 0.5, 0.09, 0.07, mastLen, 6, 0x2f3338)
    }
    addBox(bins.trim, bb.x, bb.y, bb.z, bb.w + 0.3, bb.h + 0.3, 0.25, 0x2f3338, 0, 2)
    addBox(bins.emit, bb.x, bb.y, bb.z + bb.facingZ * 0.16, bb.w, bb.h, 0.06, 0x8ea0ad, 0, 2)
  }

  // Trees — trunk base ON the sidewalk (0.16), canopy centred just past the
  // trunk top (again: cylinder() y is the BASE, not the centre)
  for (const t of cell.trees) {
    addCyl(bins.bark, t.x, 0.16, t.z, 0.22, 0.14, t.h * 0.64, 6, 0x4d3f32)
    addBlob(bins.canopy, t.x, 0.16 + t.h * 0.72, t.z, t.r, 0x3b5938)
    colliders.push({
      minX: t.x - 0.32, maxX: t.x + 0.32,
      minZ: t.z - 0.32, maxZ: t.z + 0.32
    })
  }

  // Traffic signals — pole from the sidewalk up, mast arm reaching over the
  // roadway, a red head hanging over the intersection (amber/green dark) and
  // an optional blue street-name plate on the pole
  for (const s of cell.signals) {
    addCyl(bins.metal, s.x, 0.16, s.z, 0.09, 0.07, 4.8, 6, 0x2c3136)
    addBox(bins.metal, s.x - 1.6, 4.85, s.z, 3.2, 0.1, 0.12, 0x2c3136, 0, 2)
    addBox(bins.metal, s.x - 3.1, 4.42, s.z, 0.34, 0.92, 0.26, 0x22262b, 0, 2)
    addBox(bins.emit, s.x - 3.1, 4.68, s.z - 0.15, 0.2, 0.2, 0.05, 0xe83b2f, 0, 1)
    addBox(bins.emit, s.x - 3.1, 4.42, s.z - 0.15, 0.2, 0.2, 0.05, 0x241d16, 0, 1)
    addBox(bins.emit, s.x - 3.1, 4.16, s.z - 0.15, 0.2, 0.2, 0.05, 0x14201a, 0, 1)
    if (s.sign) {
      addBox(bins.sign, s.x - 0.12, 3.3, s.z, 0.06, 0.3, 1.15, 0x1d5c86, 0, 2)
      addBox(bins.emit, s.x - 0.17, 3.3, s.z, 0.02, 0.12, 0.95, 0xe8ecf0, 0, 2)
    }
    colliders.push({
      minX: s.x - 0.16, maxX: s.x + 0.16,
      minZ: s.z - 0.16, maxZ: s.z + 0.16
    })
  }

  // Streetlamps — pole base on the sidewalk, arm over the road (the record's
  // ax/az says which way)
  for (const l of cell.lamps) {
    addCyl(bins.metal, l.x, 0.16, l.z, 0.1, 0.07, 6.0, 6, 0x32373d)
    addBox(bins.metal, l.x + l.ax * 0.45, 6.0, l.z + l.az * 0.45,
      l.ax ? 1.1 : 0.16, 0.12, l.az ? 1.1 : 0.16, 0x32373d, 0, 2)
    addBox(bins.emit, l.x + l.ax * 0.85, 5.9, l.z + l.az * 0.85, 0.55, 0.1, 0.28, l.on ? l.color : 0x2a2e33, 0, 2)
    colliders.push({
      minX: l.x - 0.18, maxX: l.x + 0.18,
      minZ: l.z - 0.18, maxZ: l.z + 0.18
    })
    if (l.on) lamps.push({ x: l.x + l.ax * 0.85, y: 5.7, z: l.z + l.az * 0.85, color: l.color })
  }

  // Benches (collider follows the bench's rotation)
  for (const bn of cell.benches) {
    addBox(bins.trim, bn.x, 0.62, bn.z, 1.9, 0.12, 0.55, 0x5c4a38, bn.rot, 2)
    addBox(bins.trim, bn.x, 0.92, bn.z, 1.9, 0.42, 0.1, 0x5c4a38, bn.rot, 2)
    const wide = Math.abs(Math.sin(bn.rot)) < 0.5
    colliders.push({
      minX: bn.x - (wide ? 0.95 : 0.35), maxX: bn.x + (wide ? 0.95 : 0.35),
      minZ: bn.z - (wide ? 0.35 : 0.95), maxZ: bn.z + (wide ? 0.35 : 0.95)
    })
  }

  // Parked cars (no fuel)
  for (const c of cell.cars) {
    const alongZ = Math.abs(Math.cos(c.yaw)) > 0.5
    const hw = (alongZ ? c.w : c.len) * 0.5
    const hd = (alongZ ? c.len : c.w) * 0.5
    addBox(bins.car, c.x, 0.56, c.z, c.w, 0.68, c.len, c.color, c.yaw, 2)
    addBox(bins.glass, c.x, 1.12, c.z - (alongZ ? 0.15 : 0), c.w * 0.86, 0.54, c.len * 0.52, 0x16202a, c.yaw, 2)
    addBox(bins.car, c.x, 1.41, c.z - (alongZ ? 0.15 : 0), c.w * 0.84, 0.08, c.len * 0.46, c.color, c.yaw, 2)
    // Wheels
    const wx = c.w * 0.46, wz = c.len * 0.32
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const ox = alongZ ? sx * wx : sz * wz
        const oz = alongZ ? sz * wz : sx * wx
        addBox(bins.metal, c.x + ox, 0.28, c.z + oz, 0.22, 0.52, 0.52, 0x1a1c1f, c.yaw, 1)
      }
    }
    colliders.push({
      minX: c.x - hw, maxX: c.x + hw,
      minZ: c.z - hd, maxZ: c.z + hd
    })
  }

  // Roadworks barricades
  for (const br of cell.barricades) {
    addBox(bins.barricade, br.x, 0.68, br.z, 2.4, 0.32, 0.18, 0xe87b23, br.yaw, 2)
    addBox(bins.barricade, br.x, 0.36, br.z, 2.4, 0.24, 0.18, 0xdadada, br.yaw, 2)
    colliders.push({
      minX: br.x - 1.2, maxX: br.x + 1.2,
      minZ: br.z - 0.25, maxZ: br.z + 0.25
    })
  }

  // Exit gantry / barricaded hub passage — the barricade carries a real use
  // mesh so [E] works (the walk-through band still triggers on its own)
  if (cell.exit) {
    const ex = cell.exit.x, ez = cell.exit.z
    addCyl(bins.metal, ex - 5.8, 0.16, ez, 0.18, 0.15, 6.0, 6, 0x3b4046)
    addCyl(bins.metal, ex + 5.8, 0.16, ez, 0.18, 0.15, 6.0, 6, 0x3b4046)
    addBox(bins.metal, ex, 5.7, ez, 12.2, 0.4, 0.4, 0x3b4046, 0, 2)
    addBox(bins.sign, ex, 4.9, ez - 0.28, 5.6, 1.5, 0.16, 0x208050, 0, 2)
    addBox(bins.barricade, ex, 0.85, ez + 0.2, 3.2, 0.35, 0.2, 0xe87b23, 0, 2)
    const um = new THREE.Mesh(shared.useBox, shared.useMat)
    um.name = 'l11:use'
    um.visible = false
    um.scale.set(4.6, 2.4, 1.6)
    um.position.set(ex, 1.4, ez)
    um.userData.use = {
      kind: 'exit',
      prompt: 'Cross the <b>barricade</b> — the mapped avenue ends here',
      range: 3.4
    }
    group.add(um)
    uses.push(um)
  }

  // Loot — real pickup meshes + hover rings (they used to be invisible data)
  for (const rec of cell.loot) {
    if (level.taken.has(rec.id)) continue
    const p = makePickup(rec, level, shared)
    group.add(p.mesh, p.ring)
    pickups.push(p)
  }

  // Bake non-empty bins into meshes
  for (const [name, bin] of Object.entries(bins)) {
    const geo = bin.toGeometry()
    if (!geo) continue
    const mesh = new THREE.Mesh(geo, mats[name])
    mesh.name = `l11:${name}`
    mesh.castShadow = (name === 'wall' || name === 'car' || name === 'metal')
    mesh.receiveShadow = true
    group.add(mesh)
  }

  return { group, colliders, uses, pickups, lamps, parkMeshes, platforms, cell, key: `${cell.kx}:${cell.kz}` }
}

function makePickup(rec, level, shared) {
  const rng = mulberry32(hash2(level.seed ^ 0x5a31, rec.x | 0, rec.z | 0))
  let mesh
  if (rec.kind === 'note') {
    mesh = new THREE.Group()
    const p = new THREE.Mesh(shared.noteGeo, shared.noteMat)
    p.rotation.set(-Math.PI / 2, 0, rng() * 3)
    mesh.add(p)
  } else if (rec.kind === 'energy') mesh = energyBarMesh()
  else if (rec.kind === 'battery') mesh = batteryMesh()
  else if (rec.kind === 'flashlight') mesh = flashlightPropMesh()
  else mesh = thermosMesh(rng)
  mesh.position.set(rec.x, rec.y, rec.z)
  mesh.traverse((o) => {
    if (o.isMesh && o.material && o.material.envMapIntensity === 1) o.material.envMapIntensity = 0.03
  })
  const out = {
    type: rec.kind, mesh, x: rec.x, z: rec.z, baseY: rec.y, phase: rng() * 10,
    taken: false, spin: rec.kind !== 'note', noteId: rec.noteId || null, id: rec.id
  }
  const ring = out.ring = new THREE.Mesh(shared.ringGeo, shared.ringMat)
  ring.position.set(rec.x, rec.y + 0.02, rec.z)
  ring.renderOrder = 5
  mesh.userData.pickup = out
  return out
}

function buildFarTile(cell, mats) {
  const wall = new BinBuilder('l11:far:wall')
  const canopy = new BinBuilder('l11:far:canopy')
  for (const b of cell.buildings) {
    addBox(wall, b.cx, b.h * 0.5, b.cz, b.w, b.h, b.d, b.wall, 0, 8)
  }
  for (const t of cell.trees) {
    addBlob(canopy, t.x, t.h * 0.72, t.z, t.r, 0x3b5938)
  }
  const group = new THREE.Group()
  group.name = `l11:far:${cell.kx}:${cell.kz}`
  const wg = wall.toGeometry()
  if (wg) group.add(new THREE.Mesh(wg, mats.wall))
  const cg = canopy.toGeometry()
  if (cg) group.add(new THREE.Mesh(cg, mats.canopy))
  return { group, key: `${cell.kx}:${cell.kz}` }
}

export function buildLevel11(level) {
  const group = new THREE.Group()
  group.name = 'level11'
  const mats = makeMaterials()
  const ground = buildGroundPatch(mats)
  group.add(ground)

  // Shared interaction/pickup resources (skipped by tile disposal, freed here)
  const useBox = new THREE.BoxGeometry(1, 1, 1)
  const useMat = new THREE.MeshBasicMaterial({ visible: false })
  const ringGeo = new THREE.RingGeometry(0.2, 0.28, 24)
  ringGeo.rotateX(-Math.PI / 2)
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffe9b0, transparent: true, opacity: 0.45, depthWrite: false })
  const noteGeo = new THREE.PlaneGeometry(0.24, 0.32)
  const noteMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c2, roughness: 0.95, side: THREE.DoubleSide })
  const shared = { useBox, useMat, ringGeo, ringMat, noteGeo, noteMat }
  const sharedGeos = new Set([useBox, ringGeo, noteGeo])
  const sharedMats = new Set([...Object.values(mats), useMat, ringMat, noteMat])

  // Roaming 4-light pool for nearby working streetlamps
  const lampLights = []
  for (let i = 0; i < 4; i++) {
    const pt = new THREE.PointLight(0xffd79e, 0, 22, 1.6)
    group.add(pt)
    lampLights.push(pt)
  }

  const nearTiles = new Map()
  const farTiles = new Map()
  const world = {
    group,
    colliders: [],
    platforms: [],
    fixtures: [],
    pickups: [],
    uses: [],
    interactionRoots: [],
    events: [],
    playerEffect: { slow: 1, sanity: 0 },
    smiler: { active: false, dist: 999 },
    flicker: { active: false },
    gazeIntensity() { return 0 },
    near: { progress: 0, inSafe: false },
    exit: level.exit,
    exitPush: level.exitPush,
    // overcast daylight city: no fixture darkness anywhere outdoors
    nearestOnFixture() {
      return { fixture: { value: 0.92, state: 'day' }, dist: 2 }
    },
    exitProximity(x, z) {
      let best = 0
      const row = Math.max(EXIT_FIRST, Math.round((z - ROAD * 0.5) / CELL / EXIT_EVERY) * EXIT_EVERY + EXIT_FIRST)
      const ez = row * CELL + ROAD * 0.5 + 3.0
      const dz = Math.abs(z - ez)
      if (dz < 28) best = Math.max(best, 1 - dz / 28)
      return best
    },
    crossedExit(x, z) {
      const kz = Math.floor(z / CELL)
      if (!isExitRow(kz)) return false
      const ez = kz * CELL + ROAD * 0.5 + 3.0
      const localX = ((x % CELL) + CELL) % CELL
      // the gantry stands on this cell's west road only — the east branch used
      // to let the line trip from the block's far sidewalk
      const onRoad = localX < ROAD + SIDEWALK + 0.8
      return onRoad && z >= ez - 1.5 && z <= ez + 3.5
    },
    inSafe(x, z) {
      const kx = Math.floor(x / CELL), kz = Math.floor(z / CELL)
      const tile = nearTiles.get(`${kx}:${kz}`)
      if (!tile) return false
      for (const s of tile.cell.safeZones) {
        const dx = x - s.x, dz = z - s.z
        if (dx * dx + dz * dz <= s.r * s.r) return true
      }
      return false
    },
    inManila() { return false },
    inFog() { return false },
    litNear() { return 0.9 },
    // The floor under your feet: road 0, sidewalk block 0.16, plus whatever
    // tower slab or stair riser you are level with (Level 10's platform
    // contract — a 0.36 m riser is walked up, a 3.2 m slab edge is not)
    groundAt(x, z, y = 0) {
      const lx = x - Math.floor(x / CELL) * CELL
      const lz = z - Math.floor(z / CELL) * CELL
      let g = (lx >= ROAD && lz >= ROAD) ? 0.16 : 0
      for (const p of world.platforms) {
        if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue
        if (y < p.y - 0.42) continue
        if (p.y > g) g = p.y
      }
      return g
    },
    canReach() { return true },
    interact(u) {
      if (!u) return false
      if (u.kind === 'exit') {
        world.events.push({ type: 'exit', id: u.id })
        return true
      }
      return false
    },
    takePickup(p) {
      if (!p || p.taken || level.taken.has(p.id)) return false
      level.taken.add(p.id)
      p.taken = true
      p.mesh.visible = false
      p.ring.visible = false
      return true
    },
    dispose() {
      for (const t of nearTiles.values()) disposeTileGroup(t.group)
      for (const t of farTiles.values()) disposeTileGroup(t.group)
      nearTiles.clear()
      farTiles.clear()
      for (const m of Object.values(mats)) m.dispose()
      for (const g of sharedGeos) g.dispose()
      for (const m of sharedMats) m.dispose()
    }
  }

  let lastKx = null, lastKz = null
  let lampTick = 0

  // Tile eviction: free per-tile geometry and per-pickup materials, but never
  // the shared bin materials (mats.*) or the shared ring/note/use resources —
  // far-tile meshes reference mats.wall/mats.canopy and would go black.
  function disposeTileGroup(groupRef) {
    groupRef.traverse((o) => {
      if (o.geometry && !sharedGeos.has(o.geometry)) o.geometry.dispose()
      if (o.material && !sharedMats.has(o.material)) {
        ;[].concat(o.material).forEach((m) => m.dispose())
      }
    })
  }

  function rebuildLists() {
    world.colliders.length = 0
    world.platforms.length = 0
    world.uses.length = 0
    world.pickups.length = 0
    world.interactionRoots.length = 0
    for (const t of nearTiles.values()) {
      for (const c of t.colliders) world.colliders.push(c)
      for (const p of t.platforms) world.platforms.push(p)
      for (const m of t.uses) { world.uses.push(m); world.interactionRoots.push(m) }
      for (const p of t.pickups) { world.pickups.push(p); world.interactionRoots.push(p.mesh) }
    }
  }

  function plan(px, pz, instant = false) {
    const ckx = Math.floor(px / CELL)
    const ckz = Math.floor(pz / CELL)
    if (!instant && ckx === lastKx && ckz === lastKz) return
    lastKx = ckx
    lastKz = ckz

    // Recentre instanced ground patch by whole cells
    ground.position.set(ckx * CELL, 0, ckz * CELL)

    // Evict out-of-range near tiles
    const wantNear = new Set()
    const wantFar = new Set()
    for (let dz = -FAR_R; dz <= FAR_R; dz++) {
      for (let dx = -FAR_R; dx <= FAR_R; dx++) {
        const kx = ckx + dx, kz = ckz + dz
        const key = `${kx}:${kz}`
        const cheb = Math.max(Math.abs(dx), Math.abs(dz))
        if (cheb <= NEAR_R) wantNear.add(key)
        else wantFar.add(key)
      }
    }

    for (const [k, t] of nearTiles) {
      if (!wantNear.has(k)) {
        group.remove(t.group)
        disposeTileGroup(t.group, shared, false)
        nearTiles.delete(k)
      }
    }
    for (const [k, t] of farTiles) {
      if (!wantFar.has(k)) {
        group.remove(t.group)
        disposeTileGroup(t.group, shared, false)
        farTiles.delete(k)
      }
    }

    // Build missing near tiles (all if instant, else 1 per frame)
    let builtNear = 0
    let changed = false
    for (const k of wantNear) {
      if (nearTiles.has(k)) continue
      if (!instant && builtNear >= 1) {
        lastKx = null // retry next frame
        break
      }
      const [kx, kz] = k.split(':').map(Number)
      const cell = buildCell(level.seed, kx, kz)
      const tile = buildNearTile(cell, mats, level, shared)
      group.add(tile.group)
      nearTiles.set(k, tile)
      builtNear++
      changed = true
    }

    // Build missing far silhouette tiles
    for (const k of wantFar) {
      if (farTiles.has(k)) continue
      const [kx, kz] = k.split(':').map(Number)
      const cell = buildCell(level.seed, kx, kz)
      const tile = buildFarTile(cell, mats)
      group.add(tile.group)
      farTiles.set(k, tile)
    }

    if (changed || instant) rebuildLists()
  }

  function updateLamps(px, pz) {
    const all = []
    for (const t of nearTiles.values()) {
      for (const l of t.lamps) {
        const dx = l.x - px, dz = l.z - pz
        all.push({ l, d2: dx * dx + dz * dz })
      }
    }
    all.sort((a, b) => a.d2 - b.d2)
    for (let i = 0; i < lampLights.length; i++) {
      const pt = lampLights[i]
      if (i < all.length && all[i].d2 < 45 * 45) {
        const l = all[i].l
        pt.position.set(l.x, l.y, l.z)
        pt.color.setHex(l.color)
        pt.intensity = 18
      } else {
        pt.intensity = 0
      }
    }
  }

  // Initial synchronous build around arrival
  plan(level.arrival.x, level.arrival.z, true)
  updateLamps(level.arrival.x, level.arrival.z)

  world.update = function (dt, t = 0, px = level.arrival.x, pz = level.arrival.z) {
    plan(px, pz, false)
    lampTick += dt
    if (lampTick > 0.12) {
      lampTick = 0
      updateLamps(px, pz)
    }
    for (const p of world.pickups) {
      if (p.taken || !p.spin) continue
      p.mesh.position.y = p.baseY + Math.sin(t * 1.6 + p.phase) * 0.04
    }
    const safe = world.inSafe(px, pz)
    world.near.inSafe = safe
    const row = Math.max(EXIT_FIRST, Math.ceil((pz - ROAD * 0.5) / CELL / EXIT_EVERY) * EXIT_EVERY + EXIT_FIRST)
    const ez = row * CELL + ROAD * 0.5 + 3.0
    world.exit = { x: Math.floor(px / CELL) * CELL + ROAD * 0.5, z: ez }
    world.near.progress = Math.max(0, Math.min(1, 1 - Math.abs(ez - pz) / (EXIT_EVERY * CELL)))
  }

  return world
}
