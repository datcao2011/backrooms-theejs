import * as THREE from 'three'
import {
  BinBuilder, setTransform, box, cylinder, blob, frameInto
} from '../geom/BinBuilder.js'
import {
  CELL, ROAD, SIDEWALK, BLOCK, NEAR_R, FAR_R, EXIT_FIRST, EXIT_EVERY, EXIT_HALF,
  buildCell, isExitRow
} from './level11.js'

const GROUND_CELLS = 7
const _m = new THREE.Matrix4()
const _c = new THREE.Color()
const _q = new THREE.Quaternion()
const _v = new THREE.Vector3()
const _s = new THREE.Vector3(1, 1, 1)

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
    stripe: new THREE.MeshStandardMaterial({ color: 0xd8d6cc, roughness: 0.85, metalness: 0.0 })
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

  // Center lane dash markings along west road (x = ROAD * 0.5)
  const dashGeo = new THREE.BoxGeometry(0.18, 0.02, 3.2)
  const dashInst = new THREE.InstancedMesh(dashGeo, mats.stripe, count * 3)

  // Center lane dash markings along south road (z = ROAD * 0.5)
  const dashZGeo = new THREE.BoxGeometry(3.2, 0.02, 0.18)
  const dashZInst = new THREE.InstancedMesh(dashZGeo, mats.stripe, count * 3)

  const mat = new THREE.Matrix4()
  const half = (GROUND_CELLS - 1) * 0.5
  let i = 0, di = 0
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
      i++
    }
  }
  roadInst.instanceMatrix.needsUpdate = true
  swInst.instanceMatrix.needsUpdate = true
  dashInst.instanceMatrix.needsUpdate = true
  dashZInst.instanceMatrix.needsUpdate = true
  group.add(roadInst, swInst, dashInst, dashZInst)
  return group
}

function buildNearTile(cell, mats, level) {
  const bins = makeTileBins()
  const group = new THREE.Group()
  group.name = `l11:tile:${cell.kx}:${cell.kz}`
  const colliders = []
  const uses = []
  const lamps = []
  const parkMeshes = []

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

  // Buildings
  for (const b of cell.buildings) {
    const base = 0.16
    addBox(bins.wall, b.cx, base + b.h * 0.5, b.cz, b.w, b.h, b.d, b.wall, 0, 5)
    // Parapet / cornice trim
    addBox(bins.trim, b.cx, base + b.h + 0.25, b.cz, b.w + 0.45, 0.5, b.d + 0.45, b.trim, 0, 4)
    // Ground-floor dark plinth band
    addBox(bins.trim, b.cx, base + 1.8, b.cz, b.w + 0.18, 3.6, b.d + 0.18, b.trim, 0, 4)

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

    // Building collider
    colliders.push({
      minX: b.cx - b.w * 0.5,
      maxX: b.cx + b.w * 0.5,
      minZ: b.cz - b.d * 0.5,
      maxZ: b.cz + b.d * 0.5
    })
  }

  // Billboards
  for (const bb of cell.billboards) {
    addBox(bins.trim, bb.x, bb.y, bb.z, bb.w + 0.3, bb.h + 0.3, 0.25, 0x2f3338, 0, 2)
    addBox(bins.emit, bb.x, bb.y, bb.z + bb.facingZ * 0.16, bb.w, bb.h, 0.06, 0x8ea0ad, 0, 2)
  }

  // Trees
  for (const t of cell.trees) {
    addCyl(bins.bark, t.x, 0.16 + t.h * 0.32, t.z, 0.22, 0.14, t.h * 0.64, 6, 0x4d3f32)
    addBlob(bins.canopy, t.x, 0.16 + t.h * 0.72, t.z, t.r, 0x3b5938)
    colliders.push({
      minX: t.x - 0.32, maxX: t.x + 0.32,
      minZ: t.z - 0.32, maxZ: t.z + 0.32
    })
  }

  // Streetlamps
  for (const l of cell.lamps) {
    addCyl(bins.metal, l.x, 3.1, l.z, 0.1, 0.07, 6.0, 6, 0x32373d)
    addBox(bins.metal, l.x - 0.45, 6.0, l.z, 1.1, 0.12, 0.16, 0x32373d, 0, 2)
    addBox(bins.emit, l.x - 0.85, 5.9, l.z, 0.55, 0.1, 0.28, l.on ? l.color : 0x2a2e33, 0, 2)
    colliders.push({
      minX: l.x - 0.18, maxX: l.x + 0.18,
      minZ: l.z - 0.18, maxZ: l.z + 0.18
    })
    if (l.on) lamps.push({ x: l.x - 0.85, y: 5.7, z: l.z, color: l.color })
  }

  // Benches
  for (const bn of cell.benches) {
    addBox(bins.trim, bn.x, 0.62, bn.z, 1.9, 0.12, 0.55, 0x5c4a38, bn.rot, 2)
    addBox(bins.trim, bn.x, 0.92, bn.z, 1.9, 0.42, 0.1, 0x5c4a38, bn.rot, 2)
    colliders.push({
      minX: bn.x - 0.95, maxX: bn.x + 0.95,
      minZ: bn.z - 0.35, maxZ: bn.z + 0.35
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

  // Exit gantry / barricaded hub passage
  if (cell.exit) {
    const ex = cell.exit.x, ez = cell.exit.z
    addCyl(bins.metal, ex - 5.8, 3.0, ez, 0.18, 0.15, 6.0, 6, 0x3b4046)
    addCyl(bins.metal, ex + 5.8, 3.0, ez, 0.18, 0.15, 6.0, 6, 0x3b4046)
    addBox(bins.metal, ex, 5.7, ez, 12.2, 0.4, 0.4, 0x3b4046, 0, 2)
    addBox(bins.sign, ex, 4.9, ez - 0.28, 5.6, 1.5, 0.16, 0x208050, 0, 2)
    addBox(bins.barricade, ex, 0.85, ez + 0.2, 3.2, 0.35, 0.2, 0xe87b23, 0, 2)
    uses.push({
      kind: 'exit',
      id: cell.exit.id,
      x: ex, y: 1.5, z: ez,
      label: 'EXIT BARRICADE',
      action: 'Cross'
    })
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

  return { group, colliders, uses, lamps, parkMeshes, cell, key: `${cell.kx}:${cell.kz}` }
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

function disposeTileGroup(group) {
  group.traverse((o) => {
    if (o.geometry) o.geometry.dispose()
  })
}

export function buildLevel11(level) {
  const group = new THREE.Group()
  group.name = 'level11'
  const mats = makeMaterials()
  const ground = buildGroundPatch(mats)
  group.add(ground)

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
    nearestOnFixture(x, z) {
      let best = 999
      for (const t of nearTiles.values()) {
        for (const l of t.lamps) {
          const d = Math.hypot(l.x - x, l.z - z)
          if (d < best) best = d
        }
      }
      return { dist: best, fixture: { value: best < 45 ? 1 : 0 }, state: best < 45 ? 'on' : 'off', hum: 0 }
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
      const onRoad = localX < ROAD + SIDEWALK + 0.8 || localX > CELL - SIDEWALK - 0.8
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
    canReach() { return true },
    groundAt() { return 0.16 },
    interact(u) {
      if (!u) return false
      if (u.kind === 'exit') {
        world.events.push({ type: 'exit', id: u.id })
        return true
      }
      return false
    },
    takePickup(p) {
      if (!p || level.taken.has(p.id)) return false
      level.taken.add(p.id)
      world.pickups = world.pickups.filter((it) => it.id !== p.id)
      return true
    },
    dispose() {
      for (const t of nearTiles.values()) disposeTileGroup(t.group)
      for (const t of farTiles.values()) disposeTileGroup(t.group)
      nearTiles.clear()
      farTiles.clear()
      for (const m of Object.values(mats)) m.dispose()
    }
  }

  let lastKx = null, lastKz = null
  let lampTick = 0

  function rebuildLists() {
    world.colliders = []
    world.uses = []
    const pickups = []
    for (const t of nearTiles.values()) {
      for (const c of t.colliders) world.colliders.push(c)
      for (const u of t.uses) world.uses.push(u)
      for (const l of t.cell.loot) {
        if (!level.taken.has(l.id)) {
          pickups.push({
            id: l.id,
            kind: l.kind,
            x: l.x,
            y: l.y,
            z: l.z,
            noteText: l.noteText
          })
        }
      }
    }
    world.pickups = pickups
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
        disposeTileGroup(t.group)
        nearTiles.delete(k)
      }
    }
    for (const [k, t] of farTiles) {
      if (!wantFar.has(k)) {
        group.remove(t.group)
        disposeTileGroup(t.group)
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
      const tile = buildNearTile(cell, mats, level)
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
    const safe = world.inSafe(px, pz)
    world.near.inSafe = safe
    const row = Math.max(EXIT_FIRST, Math.ceil((pz - ROAD * 0.5) / CELL / EXIT_EVERY) * EXIT_EVERY + EXIT_FIRST)
    const ez = row * CELL + ROAD * 0.5 + 3.0
    world.exit = { x: Math.floor(px / CELL) * CELL + ROAD * 0.5, z: ez }
    world.near.progress = Math.max(0, Math.min(1, 1 - Math.abs(ez - pz) / (EXIT_EVERY * CELL)))
  }

  return world
}
