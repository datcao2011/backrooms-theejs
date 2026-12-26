// Deep functional check for Level 11 beyond the generic smoke test.
globalThis.document = {
  createElement: () => ({ width: 8, height: 8, style: {}, getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {} }) }), toDataURL: () => 'data:,' }),
  createElementNS: () => ({ style: {}, setAttribute() {}, appendChild() {} })
}
const THREE = await import('three')
const { makeTextures } = await import('../src/world/textures.js')
const { LevelManager } = await import('../src/world/LevelManager.js')
const { buildCell } = await import('../src/world/levels/level11.js')

const tex = makeTextures()
const manager = new LevelManager(1)
manager.setTextures(tex)
const world = manager.useLevel('level11')
const level = manager.data

let fails = 0
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${extra ? ' — ' + extra : ''}`)
  if (!ok) fails++
}
const EPS = 0.02
const covers = (minA, maxA, minB, maxB) => minA < maxB - EPS && maxA > minB + EPS

// 1. Enterable lobbies exist; built tiles' colliders leave a real doorway gap
const sp = level.arrival
const ckx = Math.floor(sp.x / 48), ckz = Math.floor(sp.z / 48)
let lobbyCount = 0, gapOK = 0
for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
  const cell = buildCell(level.seed, ckx + dx, ckz + dz)
  const tileColliders = world.colliders.filter((c) =>
    c.minX !== undefined && c.minX >= (ckx + dx) * 48 - 1 && c.maxX <= (ckx + dx + 1) * 48 + 1 &&
    c.minZ >= (ckz + dz) * 48 - 1 && c.maxZ <= (ckz + dz + 1) * 48 + 1)
  for (const b of cell.buildings) {
    if (!b.lobby) continue
    lobbyCount++
    const doorOnX = b.lobby.face === 'W'
    const line = doorOnX ? b.cx - b.w / 2 : b.cz - b.d / 2
    const blocking = tileColliders.filter((c) => doorOnX
      ? covers(c.minX, c.maxX, line - 0.05, line + 0.05) && covers(c.minZ, c.maxZ, b.cz - 1.3, b.cz + 1.3)
      : covers(c.minZ, c.maxZ, line - 0.05, line + 0.05) && covers(c.minX, c.maxX, b.cx - 1.3, b.cx + 1.3))
    if (blocking.length === 0) gapOK++
    else console.log(`    blocked door: cell ${ckx + dx}:${ckz + dz} face ${b.lobby.face}`, JSON.stringify(blocking))
  }
}
check('enterable lobbies around arrival', lobbyCount > 3, `${lobbyCount} lobbies in the built 3×3`)
check('doorway gaps walkable', gapOK === lobbyCount, `${gapOK}/${lobbyCount}`)

// 2. Interaction roots are live and contain pickup records
check('interactionRoots non-empty', world.interactionRoots.length > 0, `${world.interactionRoots.length} roots`)
const pickupRecs = world.interactionRoots.map((r) => r.userData && r.userData.pickup).filter(Boolean)
check('pickup roots carry rec with mesh+ring', pickupRecs.length > 0 && pickupRecs.every((p) => p.mesh && p.ring), `${pickupRecs.length} pickups`)
check('pickup types valid for hotbar/PROMPTS', pickupRecs.every((p) => ['almond', 'energy', 'battery', 'flashlight', 'note'].includes(p.type)), pickupRecs.map((p) => p.type).join(','))

// 3. takePickup hides mesh and persists through stream eviction
const p0 = pickupRecs[0]
const id0 = p0.id
check('takePickup accepts', world.takePickup(p0) === true)
check('taken flag set + mesh hidden', p0.taken && !p0.mesh.visible && !p0.ring.visible)
check('level.taken remembers', level.taken.has(id0))

// 4. Stream north; check the exit use mesh while its tile is live
let exitOk = false, eventOk = false, throwMsg = ''
try {
  for (let i = 0; i < 300 && !exitOk; i++) {
    world.update(1 / 60, i / 60, sp.x, 70 + i * 0.7)
    const exitUse = world.interactionRoots.find((r) => r.userData && r.userData.use && r.userData.use.kind === 'exit')
    if (exitUse) {
      exitOk = !!exitUse.userData.use.prompt
      world.interact(exitUse.userData.use)
      eventOk = world.events.some((e) => e.type === 'exit')
    }
  }
} catch (e) { throwMsg = e.message }
check('400-frame streamed walk without throw', !throwMsg, throwMsg)
check('exit use mesh reached + prompted', exitOk)
check('exit use fires the exit event', eventOk)
check('taken pickup never respawns after stream-out/in', !world.pickups.some((p) => p.id === id0))

// 5. groundAt: sidewalk block vs road
const gRoad = world.groundAt(7, 7)
const gBlock = world.groundAt(30, 30)
check('groundAt: road = 0, sidewalk = 0.16', gRoad === 0 && gBlock === 0.16, `road ${gRoad}, block ${gBlock}`)

// 6. crossedExit no longer trips from the block's east side
const zAt = 5 * 48 + 7 + 3.0 + 0.5
check('crossedExit east sidewalk refuses', world.crossedExit(30, zAt) === false)
check('crossedExit west road accepts', world.crossedExit(5, zAt) === true)

// 7. nearestOnFixture daylight shape
const fx = world.nearestOnFixture(0, 0)
check('nearestOnFixture daylight (value ≥ 0.3, dist small)', fx.fixture.value >= 0.3 && fx.dist <= 11)

// 8. Notes carry registered noteIds
const { NOTE_TEXTS } = await import('../src/inventory/ItemRegistry.js')
const noteIds = new Set()
for (let kx = 0; kx < 8; kx++) for (let kz = 0; kz < 8; kz++) {
  const cell = buildCell(level.seed, kx, kz)
  for (const l of cell.loot) if (l.kind === 'note' && l.noteId) noteIds.add(l.noteId)
}
check('every note id registered', [...noteIds].every((id) => NOTE_TEXTS[id]), [...noteIds].join(', '))

// 9. Lobby safe zones sit inside a building footprint (sidewalk fallback only
// allowed when the block has no buildings at all)
let safeInside = true
for (let kx = 0; kx < 8; kx++) for (let kz = 0; kz < 8; kz++) {
  const cell = buildCell(level.seed, kx, kz)
  for (const s of cell.safeZones) {
    const hub = cell.buildings.find((b) => b.lobby && Math.hypot(b.cx - s.x, b.cz - s.z) < 0.01)
    if (!hub && cell.buildings.length > 0) safeInside = false
  }
}
check('safe zones are inside lobby interiors', safeInside)

// 10. Determinism: the same cell builds identically twice
const a = buildCell(level.seed, 3, 4), b2 = buildCell(level.seed, 3, 4)
check('buildCell is a pure function of (seed,kx,kz)', JSON.stringify(a) === JSON.stringify(b2))

// 11. Street furniture grounding — BinBuilder.cylinder is BASE-anchored
// (y..y+len); the floating trees/lamps regression
const { BinBuilder, cylinder: cylPrim, setTransform: st, frameInto: fi } = await import('../src/world/geom/BinBuilder.js')
{
  const bin = new BinBuilder('check:cyl')
  const m = new THREE.Matrix4()
  fi(m, 0, 2, 0, 0); st(bin, m)
  cylPrim(bin, 0.5, 0.5, 4, 6, 1, 1, 1, true)
  const g = bin.toGeometry()
  g.computeBoundingBox()
  const ok = Math.abs(g.boundingBox.min.y - 2) < 0.02 && Math.abs(g.boundingBox.max.y - 6) < 0.02
  check('cylinder is base-anchored (spans y..y+len)', ok, `min ${g.boundingBox.min.y.toFixed(2)} max ${g.boundingBox.max.y.toFixed(2)}`)
}

// 12. The redesigned street: tree rows line every sidewalk, signals exist
// (arrival forced), trees never clash with lamp standards
let edgeTrees = 0, signalCells = 0, arrivalSignal = false, treeLampClash = false
let shops = 0, megs = 0
for (let kx = 0; kx < 8; kx++) for (let kz = 0; kz < 8; kz++) {
  const cell = buildCell(level.seed, kx, kz)
  for (const t of cell.trees) {
    const offW = Math.abs(t.x - (cell.ox + 14 + 1.5)) < 0.5
    const offE = Math.abs(t.x - (cell.ox + 48 - 1.5)) < 0.5
    const offS = Math.abs(t.z - (cell.oz + 14 + 1.5)) < 0.5
    const offN = Math.abs(t.z - (cell.oz + 48 - 1.5)) < 0.5
    if (offW || offE || offS || offN) edgeTrees++
    for (const l of cell.lamps) {
      if (Math.hypot(t.x - l.x, t.z - l.z) < 1.6) treeLampClash = true
    }
  }
  if (cell.signals && cell.signals.length) { signalCells++; if (cell.isArrival) arrivalSignal = true }
  for (const b of cell.buildings) {
    if (b.shop) shops++
    if (b.meg) megs++
  }
}
check('street trees line the sidewalks', edgeTrees > 40, `${edgeTrees} edge trees in 64 cells`)
check('trees never stand on a lamp post', !treeLampClash)
check('traffic signals rolled across cells', signalCells > 8, `${signalCells}/64`)
check('arrival cell carries its two signals', arrivalSignal)
check('shopfronts on sealed low buildings', shops > 5, `${shops} in 64 cells`)
check('vertical wall panels present', megs >= 1, `${megs} in 64 cells`)

// 13. Climbable towers: platforms live in the streamed tiles, groundAt lifts
// you onto slabs and stair risers but not slab edges
let towers = 0
for (let kx = 0; kx < 8; kx++) for (let kz = 0; kz < 8; kz++) {
  const cell = buildCell(level.seed, kx, kz)
  towers += cell.buildings.filter((b) => b.tower).length
}
check('towers generated across cells', towers >= 1, `${towers} in 64 cells`)
const ups = world.platforms.filter((p) => p.y > 3)
check('tower platforms are live in the built ring', ups.length > 20, `${ups.length} raised platforms`)
{
  const p = ups[0]
  const cx2 = (p.x0 + p.x1) * 0.5, cz2 = (p.z0 + p.z1) * 0.5
  const on = world.groundAt(cx2, cz2, p.y)
  const below = world.groundAt(cx2, cz2, p.y - 2)
  check('groundAt climbs onto a slab', Math.abs(on - p.y) < 0.01, `${on.toFixed(2)} vs ${p.y.toFixed(2)}`)
  check('groundAt refuses a slab from far below', below < p.y - 0.5, `${below.toFixed(2)} < ${p.y.toFixed(2)}`)
}
const stairTops = world.platforms.filter((p) => p.y > 3 && (p.x1 - p.x0) < 1.5 && (p.z1 - p.z0) < 0.35)
check('stair risers exist as step-up platforms', stairTops.length >= 9, `${stairTops.length} risers`)

console.log(fails ? `\n${fails} FAILURE(S)` : '\nALL CHECKS PASSED')
process.exit(fails ? 1 : 0)
