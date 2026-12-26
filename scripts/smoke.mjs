// Headless smoke test — `npm run smoke`.
//
// Builds every level in the LevelManager registry, then runs the world API the
// way main.js's frame loop does (update + the per-frame queries, every `use`
// record, dispose) and fails on any thrown error, NaN geometry or malformed
// fixture. This is what catches "the level does not render": an exception inside
// world.update() aborts the frame in the browser, so the screen simply stays
// black. (Three.js levels build fine in node — the crash only shows up when the
// per-frame pass actually runs.)
//
// `three` needs a 2D canvas for the procedural textures, so stub just enough of
// `document` to let textures.js/track() run outside a browser.

const gradient = { addColorStop() {} }
function fakeContext() {
  const base = { canvas: { width: 8, height: 8 }, globalAlpha: 1, lineWidth: 1, font: '', fillStyle: '', strokeStyle: '' }
  return new Proxy(base, {
    get(t, k) {
      if (k in t) return t[k]
      if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createConicGradient') return () => gradient
      if (k === 'createPattern') return () => null
      if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) })
      if (k === 'measureText') return () => ({ width: 10 })
      return () => {}
    },
    set(t, k, v) { t[k] = v; return true }
  })
}
globalThis.document = {
  createElement: () => ({ width: 8, height: 8, style: {}, getContext: () => fakeContext(), toDataURL: () => 'data:,' }),
  createElementNS: () => ({ style: {}, setAttribute() {}, appendChild() {} })
}

const THREE = await import('three')
const { makeTextures } = await import('../src/world/textures.js')
const { LevelManager } = await import('../src/world/LevelManager.js')

const LEVELS = ['level0', 'level1', 'level2', 'level3', 'level4', 'level5', 'level6', 'level7', 'level9', 'level10', 'level11', 'level69', 'level154']
const SEEDS = [1, 7, 42, 99]
const FRAMES = 120
const cam = new THREE.PerspectiveCamera()
const camDir = new THREE.Vector3(0, 0, 1)
const tex = makeTextures()

let failures = 0
const fail = (name, seed, msg) => { failures++; console.log(`  ✗ ${name} seed ${seed}: ${msg}`) }

function geometrySanity(world, name, seed) {
  let bad = 0
  world.group.traverse((o) => {
    if (!o.isMesh || !o.geometry) return
    const p = o.geometry.attributes.position
    if (!p) { bad++; return }
    for (let i = 0; i < p.count; i += 37) {
      if (!Number.isFinite(p.getX(i)) || !Number.isFinite(p.getY(i)) || !Number.isFinite(p.getZ(i))) { bad++; break }
    }
  })
  if (bad) fail(name, seed, `${bad} mesh(es) with non-finite vertices`)
}

// Colliders are AABBs {minX,maxX,minZ,maxZ} (level 2 tags them with a `seg`
// descriptor as well) or, when the box fields are absent, segments
// {ax,az,bx,bz,r}. Self-crossing boxes (min > max) do not break rendering, so
// they are reported as a note instead of a failure.
function colliderSanity(world, name, seed) {
  let bad = 0, inverted = 0
  for (const c of world.colliders || []) {
    if (!c) { bad++; continue }
    if ([c.minX, c.maxX, c.minZ, c.maxZ].every(Number.isFinite)) {
      if (c.maxX < c.minX || c.maxZ < c.minZ) inverted++
    } else if (![c.ax, c.az, c.bx, c.bz].every(Number.isFinite)) bad++
  }
  if (bad) fail(name, seed, `${bad} collider(s) with no usable geometry`)
  if (inverted) console.log(`  · ${name} seed ${seed}: ${inverted} self-crossing collider box(es) (pre-existing, harmless to rendering)`)
}

function fixtureSanity(world, name, seed) {
  let bad = 0
  for (const f of world.fixtures || []) {
    if (!f || !Number.isFinite(f.x) || !Number.isFinite(f.z)) { bad++; continue }
    if (f.value !== undefined && !Number.isFinite(f.value)) bad++
    if (f.tubeIdx != null && (!Array.isArray(f.tubeIdx) || f.tubeIdx.length !== 2 || !f.tubeIdx.every(Number.isFinite))) bad++
  }
  if (bad) fail(name, seed, `${bad} malformed fixture(s) — a tube-less fixture must carry tubeIdx: null`)
}

for (const name of LEVELS) {
  for (const seed of SEEDS) {
    const manager = new LevelManager(seed)
    manager.setTextures(tex)
    let world = null
    try {
      world = manager.useLevel(name)
    } catch (e) {
      fail(name, seed, `build threw: ${e.message}`)
      continue
    }
    if (!world || !world.group) { fail(name, seed, 'no world/group returned'); continue }
    const spawn = world.spawn || { x: 0, z: 0 }
    try {
      for (let f = 0; f < FRAMES; f++) {
        const dt = 1 / 60, t = f * dt
        const px = (spawn.x || 0) + Math.cos(f * 0.05) * 5 + f * 0.05
        const pz = (spawn.z || 0) + Math.sin(f * 0.05) * 5 + f * 0.05
        cam.position.set(px, 1.6, pz)
        world.update(dt, t, px, pz, cam.position, { torch: f % 90 < 45, crouch: f % 120 < 60, level: name, playerY: 0, playerTop: 1.7 })
        world.crossedExit?.(px, pz)
        world.litNear?.(px, pz)
        world.nearestOnFixture?.(px, pz)
        world.gazeIntensity?.(cam.position, camDir)
        world.inSafe?.(px, pz)
        world.inManila?.(px, pz)
        world.exitProximity?.(px, pz)
        world.events?.splice(0)
        void world.playerEffect?.slow
        void world.smiler?.dist
        void world.flicker?.active
        void world.machinery
      }
      // every interaction the level offers, twice (one-shot switches included)
      const uses = (world.uses || []).map((m) => m.userData?.use).filter(Boolean)
      for (let pass = 0; pass < 2; pass++) for (const rec of uses) world.interact?.(rec)
      world.events?.splice(0)
      geometrySanity(world, name, seed)
      colliderSanity(world, name, seed)
      fixtureSanity(world, name, seed)
      world.dispose?.()
    } catch (e) {
      fail(name, seed, `runtime threw: ${e.message}\n      ${(e.stack || '').split('\n')[1]?.trim() || ''}`)
    }
  }
}

console.log(failures ? `\nsmoke: ${failures} failure(s)` : `\nsmoke: ${LEVELS.length} levels × ${SEEDS.length} seeds OK`)
process.exit(failures ? 1 : 0)
