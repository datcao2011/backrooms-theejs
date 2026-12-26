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

console.log(fails ? `\n${fails} FAILURE(S)` : '\nALL CHECKS PASSED')
process.exit(fails ? 1 : 0)
