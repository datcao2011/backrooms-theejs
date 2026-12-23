import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CELL, WALL_H } from './level0.js'
import { DustShader } from '../../shaders/dustShader.js'
import { ConeShader } from '../../shaders/volumetricLight.js'
import { GlitchWallShader } from '../../shaders/vhsGlitch.js'
import { thermosMesh, energyBarMesh, batteryMesh, flashlightPropMesh, camcorderPropMesh } from '../props/propBuilders.js'

const V3 = (x, y, z) => new THREE.Vector3(x, y, z)
export function buildLevel0(level, tex) {
  const { W, H, rng } = level
  const worldSizeX = W * CELL, worldSizeZ = H * CELL
  const group = new THREE.Group()
  const colliders = []
  const faceSpots = [] // wall faces for outlets/stains: {x,z,nx,nz,rotY}
  const isExitSeg = (kind, i, j) => level.exit && level.exit.kind === kind && level.exit.i === i && level.exit.j === j

  const wallMat = new THREE.MeshStandardMaterial({ map: tex.wall.map, bumpMap: tex.wall.bump, bumpScale: 0.6, roughness: 0.94 })
  const manilaMat = new THREE.MeshStandardMaterial({ map: tex.manila.map, bumpMap: tex.manila.bump, bumpScale: 0.6, roughness: 0.92 })
  const redMat = new THREE.MeshStandardMaterial({ map: tex.red.map, bumpMap: tex.red.bump, bumpScale: 0.6, roughness: 0.9 })

  // ---------- floor & ceiling ----------
  const floorTex = tex.carpetMap.clone(); floorTex.needsUpdate = true; floorTex.repeat.set(worldSizeX / 3, worldSizeZ / 3)
  const floorBump = tex.carpetBump.clone(); floorBump.needsUpdate = true; floorBump.repeat.copy(floorTex.repeat)
  const floorRough = tex.carpetRough.clone(); floorRough.needsUpdate = true; floorRough.repeat.copy(floorTex.repeat)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(worldSizeX, worldSizeZ),
    new THREE.MeshStandardMaterial({ map: floorTex, bumpMap: floorBump, bumpScale: 0.8, roughnessMap: floorRough, roughness: 1.0 }))
  floor.rotation.x = -Math.PI / 2
  floor.position.set(worldSizeX / 2, 0, worldSizeZ / 2)
  floor.receiveShadow = true
  group.add(floor)

  const ceilTex = tex.ceilMap.clone(); ceilTex.needsUpdate = true; ceilTex.repeat.set(worldSizeX / 2.4, worldSizeZ / 2.4)
  const ceilBump = tex.ceilBump.clone(); ceilBump.needsUpdate = true; ceilBump.repeat.copy(ceilTex.repeat)
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(worldSizeX, worldSizeZ),
    new THREE.MeshStandardMaterial({ map: ceilTex, bumpMap: ceilBump, bumpScale: 0.5, roughness: 0.96, side: THREE.DoubleSide }))
  ceiling.rotation.x = Math.PI / 2
  ceiling.position.set(worldSizeX / 2, WALL_H, worldSizeZ / 2)
  group.add(ceiling)

  // ---------- walls (instanced per wallpaper class) ----------
  const segGeo = new THREE.BoxGeometry(CELL + 0.26, WALL_H, 0.24)
  const segXform = { wall: [], manila: [], red: [] }
  const dummy = new THREE.Object3D()
  function recordWall(cls, x, y, z, rotY) { segXform[cls].push({ x, y, z, rotY }) }

  for (let xi = 0; xi <= W; xi++) for (let z = 0; z < H; z++) {
    if (!level.vWall[xi][z]) continue
    const cx = xi * CELL, cz = (z + 0.5) * CELL
    if (isExitSeg('v', xi, z)) continue
    recordWall(level.classifyV(xi, z), cx, WALL_H / 2, cz, Math.PI / 2)
    colliders.push({ minX: cx - 0.13, maxX: cx + 0.13, minZ: cz - CELL / 2 - 0.13, maxZ: cz + CELL / 2 + 0.13 })
    if (xi > 0 && level.dist[z * W + xi - 1] >= 0) faceSpots.push({ x: cx - 0.14, z: cz, nx: -1, nz: 0, rotY: -Math.PI / 2 })
    if (xi < W && level.dist[z * W + xi] >= 0) faceSpots.push({ x: cx + 0.14, z: cz, nx: 1, nz: 0, rotY: Math.PI / 2 })
  }
  for (let x = 0; x < W; x++) for (let zi = 0; zi <= H; zi++) {
    if (!level.hWall[x][zi]) continue
    const cx = (x + 0.5) * CELL, cz = zi * CELL
    if (isExitSeg('h', x, zi)) continue
    recordWall(level.classifyH(x, zi), cx, WALL_H / 2, cz, 0)
    colliders.push({ minX: cx - CELL / 2 - 0.13, maxX: cx + CELL / 2 + 0.13, minZ: cz - 0.13, maxZ: cz + 0.13 })
    if (zi > 0 && level.dist[(zi - 1) * W + x] >= 0) faceSpots.push({ x: cx, z: cz - 0.14, nx: 0, nz: -1, rotY: Math.PI })
    if (zi < H && level.dist[zi * W + x] >= 0) faceSpots.push({ x: cx, z: cz + 0.14, nx: 0, nz: 1, rotY: 0 })
  }
  const mats = { wall: wallMat, manila: manilaMat, red: redMat }
  for (const cls of ['wall', 'manila', 'red']) {
    const list = segXform[cls]
    if (!list.length) continue
    const inst = new THREE.InstancedMesh(segGeo, mats[cls], list.length)
    list.forEach((t, i) => {
      dummy.position.set(t.x, t.y, t.z); dummy.rotation.set(0, t.rotY, 0); dummy.scale.set(1, 1, 1)
      dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix)
    })
    inst.castShadow = true; inst.receiveShadow = true
    group.add(inst)
  }

  // ---------- pillars ----------
  if (level.pillars.length) {
    const shaft = new THREE.BoxGeometry(0.72, WALL_H, 0.72)
    const capT = new THREE.BoxGeometry(0.94, 0.16, 0.94); capT.translate(0, WALL_H / 2 - 0.14, 0)
    const capB = new THREE.BoxGeometry(0.94, 0.22, 0.94); capB.translate(0, -WALL_H / 2 + 0.11, 0)
    const pGeo = mergeGeometries([shaft, capT, capB])
    const inst = new THREE.InstancedMesh(pGeo, wallMat, level.pillars.length)
    level.pillars.forEach((p, i) => {
      const c = level.cellCenter(p.x, p.z)
      const wx = c.x + p.jx, wz = c.z + p.jz
      dummy.position.set(wx, WALL_H / 2, wz); dummy.rotation.set(0, rng() * 0.2, 0); dummy.scale.set(1, 1, 1)
      dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix)
      colliders.push({ minX: wx - 0.4, maxX: wx + 0.4, minZ: wz - 0.4, maxZ: wz + 0.4 })
    })
    inst.castShadow = true; inst.receiveShadow = true
    group.add(inst)
  }

  // ---------- arches (freestanding arch walls) ----------
  function archGeometry() {
    const s = new THREE.Shape()
    s.moveTo(-CELL / 2, 0); s.lineTo(-0.85, 0); s.lineTo(-0.85, 1.9)
    s.absarc(0, 1.9, 0.85, Math.PI, 0, true)
    s.lineTo(0.85, 0); s.lineTo(CELL / 2, 0); s.lineTo(CELL / 2, WALL_H); s.lineTo(-CELL / 2, WALL_H); s.closePath()
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelEnabled: false })
    g.translate(0, 0, -0.12)
    return g
  }
  const archTex = tex.wall.map.clone(); archTex.needsUpdate = true; archTex.repeat.set(0.25, 1 / WALL_H)
  const archMat = new THREE.MeshStandardMaterial({ map: archTex, roughness: 0.94 })
  const aGeo = archGeometry()
  for (const a of level.arches) {
    const c = level.cellCenter(a.x, a.z)
    const m = new THREE.Mesh(aGeo, archMat)
    m.position.set(c.x, 0, c.z)
    m.rotation.y = a.alongX ? 0 : Math.PI / 2
    m.castShadow = true; m.receiveShadow = true
    group.add(m)
    const hw = CELL / 2, gap = 0.85
    if (a.alongX) {
      colliders.push({ minX: c.x - hw, maxX: c.x - gap, minZ: c.z - 0.16, maxZ: c.z + 0.16 })
      colliders.push({ minX: c.x + gap, maxX: c.x + hw, minZ: c.z - 0.16, maxZ: c.z + 0.16 })
    } else {
      colliders.push({ minX: c.x - 0.16, maxX: c.x + 0.16, minZ: c.z - hw, maxZ: c.z - gap })
      colliders.push({ minX: c.x - 0.16, maxX: c.x + 0.16, minZ: c.z + gap, maxZ: c.z + hw })
    }
  }

  // ---------- Manila Room: crouch slab, table, chairs ----------
  const man = level.manila
  const manRect = {
    minX: man.x0 * CELL, maxX: (man.x1 + 1) * CELL,
    minZ: man.z0 * CELL, maxZ: (man.z1 + 1) * CELL
  }
  const woodMat = new THREE.MeshStandardMaterial({ map: tex.wood, roughness: 0.72 })
  {
    const e = man.entrance
    const slab = new THREE.Mesh(new THREE.BoxGeometry(CELL + 0.15, 2.05, 0.18), manilaMat)
    slab.position.set(e.x, 0.95 + 2.05 / 2, e.z)
    slab.rotation.x = 0.06
    slab.castShadow = true; slab.receiveShadow = true
    group.add(slab)
    colliders.push({ minX: e.x - CELL / 2, maxX: e.x + CELL / 2, minZ: e.z - 0.16, maxZ: e.z + 0.16, crouchGate: true })
    // jamb blocks sealing the corners
    for (const s of [-1, 1]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.3, WALL_H, 0.34), manilaMat)
      jamb.position.set(e.x + s * (CELL / 2 - 0.05), WALL_H / 2, e.z)
      jamb.castShadow = true; jamb.receiveShadow = true
      group.add(jamb)
    }

    const cx = (manRect.minX + manRect.maxX) / 2, cz = (manRect.minZ + manRect.maxZ) / 2
    // table
    const table = new THREE.Group()
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.07, 0.95), woodMat)
    top.position.y = 0.74; top.castShadow = true; top.receiveShadow = true
    table.add(top)
    for (const sx of [-0.85, 0.85]) for (const sz of [-0.38, 0.38]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.74, 0.07), woodMat)
      leg.position.set(sx, 0.37, sz); leg.castShadow = true
      table.add(leg)
    }
    table.position.set(cx, 0, cz - 0.4)
    table.rotation.y = 0.04
    group.add(table)
    colliders.push({ minX: cx - 0.98, maxX: cx + 0.98, minZ: cz - 0.9, maxZ: cz + 0.1 })
    // chairs
    const chairAt = (x, z, ry) => {
      const ch = new THREE.Group()
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.44), woodMat)
      seat.position.y = 0.46; seat.castShadow = true
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.55, 0.05), woodMat)
      back.position.set(0, 0.78, -0.2); back.castShadow = true
      ch.add(seat, back)
      for (const sx of [-0.19, 0.19]) for (const sz of [-0.18, 0.18]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.46, 0.04), woodMat)
        leg.position.set(sx, 0.23, sz); ch.add(leg)
      }
      ch.position.set(x, 0, z); ch.rotation.y = ry
      group.add(ch)
      colliders.push({ minX: x - 0.26, maxX: x + 0.26, minZ: z - 0.26, maxZ: z + 0.26 })
      return ch
    }
    chairAt(cx - 0.45, cz + 0.55, Math.PI + 0.15)
    chairAt(cx + 0.5, cz - 1.35, -0.2)
    // pinned note on the manila wall + small framed nothing (just a frame)
    const pinned = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.46),
      new THREE.MeshStandardMaterial({ map: tex.paper, roughness: 0.9 }))
    pinned.position.set(cx - 2.2, 1.9, manRect.minZ + 0.16)
    pinned.rotation.z = 0.05
    group.add(pinned)
  }

  // ---------- fluorescent fixtures (instanced, per-instance colour) ----------
  const fixtures = []
  const fixturesByCell = new Map()
  const housingGeo = new THREE.BoxGeometry(1.75, 0.08, 0.62)
  const tubeGeo = new THREE.BoxGeometry(1.55, 0.035, 0.17)
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x8f8672, metalness: 0.45, roughness: 0.55 })
  const tubeMat = new THREE.MeshBasicMaterial({ color: 0xffffff })
  const housingXforms = []
  const tubeXforms = [] // per fixture: two matrices
  const baseWarm = new THREE.Color(1.45, 1.18, 0.68)
  const baseRed = new THREE.Color(1.55, 0.24, 0.14)
  const deadCol = new THREE.Color(0.10, 0.10, 0.09)

  function addFixture(x, z, state, zone) {
    const f = {
      x, z, y: WALL_H - 0.06, state, zone: zone || 'norm',
      value: state === 'dead' ? 0 : 1,
      phase: rng() * 100,
      base: zone === 'red' ? baseRed : baseWarm,
      tubeIdx: [tubeXforms.length, tubeXforms.length + 1]
    }
    const rotY = (fixtures.length % 2 === 0) ? 0 : Math.PI / 2
    housingXforms.push({ x, y: f.y + 0.03, z, rotY })
    const cos = Math.cos(rotY), sin = Math.sin(rotY)
    for (const off of [-0.15, 0.15]) {
      tubeXforms.push({
        x: x + (-sin) * off, y: f.y - 0.015, z: z + cos * off, rotY
      })
    }
    fixtures.push(f)
    const cellX = Math.floor(x / CELL), cellZ = Math.floor(z / CELL)
    fixturesByCell.set(`${cellX},${cellZ}`, f)
    return f
  }
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    if (level.inManilaRect(x, z)) continue
    const nearSpawn = Math.abs(x - level.spawn.x) + Math.abs(z - level.spawn.z) <= 2
    // Dark stretches: ~30% of cells have no fixture at all, so whole
    // corridors fall black between pools of light (the spawn pocket
    // always has one so the opening beats stay readable).
    if (!nearSpawn && rng() < 0.30) continue
    const c = level.cellCenter(x, z)
    let state = 'steady'
    const r = rng()
    if (level.inBlackout(x, z)) state = r < 0.94 ? 'dead' : (r < 0.98 ? 'flicker' : 'steady')
    else if (level.inRedRect(x, z)) state = r < 0.3 ? 'flicker' : 'steady'
    else if (nearSpawn) state = r < 0.25 ? 'flicker' : 'steady'
    else if (r < 0.30) state = 'dead'
    else if (r < 0.47) state = 'flicker'
    addFixture(c.x + (rng() - 0.5) * 0.5, c.z + (rng() - 0.5) * 0.5, state, level.inRedRect(x, z) ? 'red' : 'norm')
  }
  // Manila Room: two calm, steady fixtures (the room feels safe)
  {
    const c1x = (man.x0 + 0.5) * CELL, c2x = (man.x1 + 0.5) * CELL
    const czw = (manRect.minZ + manRect.maxZ) / 2
    addFixture(c1x, czw, 'steady', 'manila')
    addFixture(c2x, czw, 'steady', 'manila')
  }
  const housingInst = new THREE.InstancedMesh(housingGeo, housingMat, housingXforms.length)
  housingXforms.forEach((t, i) => {
    dummy.position.set(t.x, t.y, t.z); dummy.rotation.set(0, t.rotY, 0); dummy.scale.set(1, 1, 1)
    dummy.updateMatrix(); housingInst.setMatrixAt(i, dummy.matrix)
  })
  group.add(housingInst)
  const tubeInst = new THREE.InstancedMesh(tubeGeo, tubeMat, tubeXforms.length)
  tubeXforms.forEach((t, i) => {
    dummy.position.set(t.x, t.y, t.z); dummy.rotation.set(0, t.rotY, 0); dummy.scale.set(1, 1, 1)
    dummy.updateMatrix(); tubeInst.setMatrixAt(i, dummy.matrix)
    tubeInst.setColorAt(i, deadCol)
  })
  group.add(tubeInst)

  // ---------- light pool (few real lights following the nearest tubes) ----------
  const poolLights = []
  for (let i = 0; i < 6; i++) {
    const L = new THREE.PointLight(0xffd9a0, 0, 11, 1.9)
    L.position.set(-50, -10, -50)
    group.add(L)
    poolLights.push({ light: L, fixture: null })
  }
  const manilaLight = new THREE.PointLight(0xffd9a0, 9, 10, 1.8)
  manilaLight.position.set((manRect.minX + manRect.maxX) / 2, WALL_H - 0.35, (manRect.minZ + manRect.maxZ) / 2)
  group.add(manilaLight)
  let poolTimer = 0
  function updatePool(px, pz) {
    const scored = []
    for (const f of fixtures) {
      if (f.state === 'dead' || f.zone === 'manila') continue
      const dx = f.x - px, dz = f.z - pz
      const d2 = dx * dx + dz * dz
      if (d2 < 200) scored.push({ f, d2 })
    }
    scored.sort((a, b) => a.d2 - b.d2)
    poolLights.forEach((p, i) => {
      const s = scored[i]
      if (s) {
        p.fixture = s.f
        p.light.position.set(s.f.x, WALL_H - 0.3, s.f.z)
        p.light.color.set(s.f.zone === 'red' ? 0xff5040 : 0xffd9a0)
      } else { p.fixture = null; p.light.intensity = 0 }
    })
  }

  // ---------- volumetric cones (merged) + dust ----------
  const coneGeos = []
  for (const f of fixtures) {
    if (f.state === 'dead') continue
    if (f.zone === 'manila' || rng() < 0.5) {
      const g = new THREE.CylinderGeometry(0.55, 1.55, WALL_H - 0.08, 14, 1, true)
      g.translate(f.x, (WALL_H - 0.08) / 2 + 0.04, f.z)
      const n = g.attributes.position.count
      const tint = new Float32Array(n * 3)
      const c = f.zone === 'red' ? [1.0, 0.3, 0.22] : [1.0, 0.85, 0.55]
      for (let i = 0; i < n; i++) { tint[i * 3] = c[0]; tint[i * 3 + 1] = c[1]; tint[i * 3 + 2] = c[2] }
      g.setAttribute('aTint', new THREE.BufferAttribute(tint, 3))
      coneGeos.push(g)
    }
  }
  let coneMat = null
  if (coneGeos.length) {
    const merged = mergeGeometries(coneGeos)
    coneMat = new THREE.ShaderMaterial({
      ...ConeShader,
      uniforms: THREE.UniformsUtils.clone(ConeShader.uniforms),
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
    })
    const cones = new THREE.Mesh(merged, coneMat)
    cones.renderOrder = 6
    cones.frustumCulled = false
    group.add(cones)
  }
  const DUST_N = 900
  {
    const pos = new Float32Array(DUST_N * 3), seed = new Float32Array(DUST_N)
    for (let i = 0; i < DUST_N; i++) {
      pos[i * 3] = rng() * worldSizeX; pos[i * 3 + 1] = rng() * WALL_H; pos[i * 3 + 2] = rng() * worldSizeZ
      seed[i] = rng()
    }
    const dg = new THREE.BufferGeometry()
    dg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    dg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
    const dustMat = new THREE.ShaderMaterial({
      ...DustShader,
      uniforms: THREE.UniformsUtils.clone(DustShader.uniforms),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    })
    dustMat.uniforms.uCamPos.value = V3(0, 0, 0)
    const dust = new THREE.Points(dg, dustMat)
    dust.renderOrder = 7
    dust.frustumCulled = false
    dust.userData.mat = dustMat
    group.add(dust)
    group.userData.dustMat = dustMat
  }

  // ---------- exit glitch wall ----------
  let exitWallUniforms = null, exitLight = null
  const exit = level.exit
  if (exit) {
    exitWallUniforms = THREE.UniformsUtils.clone(GlitchWallShader.uniforms)
    exitWallUniforms.tMap.value = tex.wall.map
    const mat = new THREE.ShaderMaterial({
      ...GlitchWallShader, uniforms: exitWallUniforms, transparent: true, side: THREE.DoubleSide
    })
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(CELL + 0.26, WALL_H), mat)
    if (exit.kind === 'v') { plane.rotation.y = Math.PI / 2; plane.position.set(exit.cx, WALL_H / 2, exit.cz) }
    else plane.position.set(exit.cx, WALL_H / 2, exit.cz)
    plane.name = 'exitWall'
    group.add(plane)
    // dark void pocket behind the wall
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(CELL - 0.1, WALL_H - 0.05, 0.85),
      new THREE.MeshBasicMaterial({ color: 0x02030a, side: THREE.BackSide }))
    const out = exit.cellSide // cell is on +side along normal; void is opposite
    if (exit.kind === 'v') pocket.position.set(exit.cx - out * 0.45, WALL_H / 2, exit.cz)
    else pocket.position.set(exit.cx, WALL_H / 2, exit.cz - out * 0.45)
    group.add(pocket)
    // scratched warning marks beside the exit
    if (exit.kind === 'v') colliders.push({ minX: exit.cx - out * 0.8 - 0.12, maxX: exit.cx - out * 0.8 + 0.12, minZ: exit.cz - CELL / 2, maxZ: exit.cz + CELL / 2 })
    else colliders.push({ minX: exit.cx - CELL / 2, maxX: exit.cx + CELL / 2, minZ: exit.cz - out * 0.8 - 0.12, maxZ: exit.cz - out * 0.8 + 0.12 })
    exitLight = new THREE.PointLight(0xbfe0ff, 0, 8, 1.8)
    exitLight.position.set(exit.cx + (exit.kind === 'v' ? out * 0.7 : 0), 1.7, exit.cz + (exit.kind === 'h' ? out * 0.7 : 0))
    group.add(exitLight)
    group.userData.exitPlane = plane
  }

  // ---------- outlets & stains on walls ----------
  const pick = (arr) => arr[(rng() * arr.length) | 0]
  if (faceSpots.length) {
    const outletGeo = new THREE.BoxGeometry(0.13, 0.19, 0.035)
    const outletMat = new THREE.MeshStandardMaterial({ color: 0xb8ab84, roughness: 0.6 })
    const outlets = new THREE.InstancedMesh(outletGeo, outletMat, 80)
    for (let i = 0; i < 80; i++) {
      const s = pick(faceSpots)
      dummy.position.set(s.x + s.nx * 0.02, 0.34, s.z + s.nz * 0.02)
      dummy.rotation.set(0, s.rotY, 0); dummy.scale.set(1, 1, 1)
      dummy.updateMatrix(); outlets.setMatrixAt(i, dummy.matrix)
    }
    group.add(outlets)

    const stainMat = new THREE.MeshStandardMaterial({ map: tex.stain, transparent: true, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 })
    const stains = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), stainMat, 54)
    for (let i = 0; i < 54; i++) {
      const s = pick(faceSpots)
      const wdt = 1.4 + rng() * 2.2, hgt = 1.2 + rng() * 1.8
      dummy.position.set(s.x + s.nx * 0.015, 0.6 + rng() * 1.4, s.z + s.nz * 0.015)
      dummy.rotation.set(0, s.rotY, (rng() - 0.5) * 0.4)
      dummy.scale.set(wdt, hgt, 1)
      dummy.updateMatrix(); stains.setMatrixAt(i, dummy.matrix)
    }
    stains.renderOrder = 2
    group.add(stains)
  }

  // ---------- puddles ----------
  const puddleMat = new THREE.MeshPhysicalMaterial({
    color: 0x77653a, transparent: true, opacity: 0.82, roughness: 0.06, metalness: 0.0,
    clearcoat: 1.0, clearcoatRoughness: 0.12, bumpMap: tex.ripple, bumpScale: 0.5,
    envMapIntensity: 1.4, depthWrite: false
  })
  tex.ripple.repeat.set(3, 3)
  const puddleGeo = new THREE.CircleGeometry(1, 26)
  let puddleCount = 0
  for (const c of level.reachableCells) {
    if (rng() < 0.55) continue
    if (level.inManilaRect(c.x, c.z) && rng() < 0.7) continue
    const cc = level.cellCenter(c.x, c.z)
    const p = new THREE.Mesh(puddleGeo, puddleMat)
    p.rotation.x = -Math.PI / 2; p.rotation.z = rng() * Math.PI
    p.position.set(cc.x + (rng() - 0.5) * 2.4, 0.012 + puddleCount * 0.0004, cc.z + (rng() - 0.5) * 2.4)
    p.scale.set(0.8 + rng() * 1.6, 0.6 + rng() * 1.1, 1)
    p.receiveShadow = true
    p.renderOrder = 1
    group.add(p)
    puddleCount++
  }

  // ---------- drooping ceiling tiles + exposed wires ----------
  const droopMat = new THREE.MeshStandardMaterial({ map: tex.ceilMap, bumpMap: tex.ceilBump, roughness: 0.96, side: THREE.DoubleSide })
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x060503 })
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.7 })
  const droopSpots = []
  for (let i = 0; i < 30; i++) {
    const c = pick(level.reachableCells)
    const cc = level.cellCenter(c.x, c.z)
    const x = cc.x + (rng() - 0.5) * 2, z = cc.z + (rng() - 0.5) * 2
    const ry = rng() * Math.PI * 2
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.6), holeMat)
    hole.rotation.x = Math.PI / 2; hole.rotation.z = ry
    hole.position.set(x, WALL_H - 0.012, z)
    group.add(hole)
    const geo = new THREE.PlaneGeometry(1.2, 0.6)
    geo.translate(0, -0.3, 0)
    const tile = new THREE.Mesh(geo, droopMat)
    tile.position.set(x, WALL_H - 0.02, z)
    tile.rotation.order = 'YXZ'
    tile.rotation.y = ry
    tile.rotation.x = 0.45 + rng() * 0.75
    tile.castShadow = true
    group.add(tile)
    droopSpots.push({ x, z, ry })
  }
  for (let i = 0; i < 10; i++) {
    const s = droopSpots[(rng() * droopSpots.length) | 0]
    const x2 = s.x + (rng() - 0.5) * 3, z2 = s.z + (rng() - 0.5) * 3
    const curve = new THREE.CatmullRomCurve3([
      V3(s.x, WALL_H - 0.03, s.z),
      V3((s.x + x2) / 2, WALL_H - 0.5 - rng() * 0.5, (s.z + z2) / 2),
      V3(x2, WALL_H - 0.03, z2)
    ])
    const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.014, 5), wireMat)
    group.add(wire)
  }

  // scattered floor papers
  {
    const paperMat = new THREE.MeshStandardMaterial({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide })
    const inst = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.3, 0.42), paperMat, 70)
    for (let i = 0; i < 70; i++) {
      const c = pick(level.reachableCells); const cc = level.cellCenter(c.x, c.z)
      dummy.position.set(cc.x + (rng() - 0.5) * 3, 0.013, cc.z + (rng() - 0.5) * 3)
      dummy.rotation.set(-Math.PI / 2, 0, rng() * Math.PI * 2)
      dummy.scale.set(1, 1, 1); dummy.updateMatrix()
      inst.setMatrixAt(i, dummy.matrix)
    }
    inst.receiveShadow = true
    group.add(inst)
  }

  // ---------- hallucination figure (unconfirmed entity — never confirmed) ----------
  const figure = new THREE.Group()
  {
    const m = new THREE.MeshStandardMaterial({ color: 0x030304, roughness: 1 })
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.55, 10), m)
    body.position.y = 0.95
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), m)
    head.position.y = 1.92; head.scale.y = 1.25
    const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 1.15, 8), m)
    armL.position.set(-0.26, 1.05, 0); armL.rotation.z = 0.12
    const armR = armL.clone(); armR.position.x = 0.26; armR.rotation.z = -0.12
    figure.add(body, head, armL, armR)
    figure.visible = false
  }
  group.add(figure)

  // ---------- pickups ----------
  const pickups = []
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffdf8a, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
  const ringGeo = new THREE.RingGeometry(0.16, 0.21, 24)
  function addPickup(type, x, y, z, extra = {}) {
    let mesh
    if (type === 'almond') mesh = thermosMesh(rng)
    else if (type === 'energy') mesh = energyBarMesh()
    else if (type === 'battery') mesh = batteryMesh()
    else if (type === 'flashlight') mesh = flashlightPropMesh()
    else if (type === 'camcorder') mesh = camcorderPropMesh()
    else if (type === 'note') {
      mesh = new THREE.Group()
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.42),
        new THREE.MeshStandardMaterial({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide }))
      p.rotation.x = -Math.PI / 2; p.rotation.z = rng() * 3
      p.position.y = 0.02
      mesh.add(p)
    } else return null
    mesh.position.set(x, y, z)
    mesh.rotation.y = rng() * Math.PI * 2
    const ring = new THREE.Mesh(ringGeo, ringMat)
    ring.rotation.x = -Math.PI / 2
    ring.position.set(x, Math.max(0.02, y + 0.012), z)
    ring.renderOrder = 3
    const rec = { type, mesh, ring, baseY: y, x, z, phase: rng() * 10, taken: false, spin: type !== 'note', ...extra }
    mesh.userData.pickup = rec
    group.add(mesh); group.add(ring)
    pickups.push(rec)
    return rec
  }
  const randCellPos = (minDist = 0, avoid = []) => {
    for (let t = 0; t < 60; t++) {
      const c = pick(level.reachableCells)
      if (level.dist[c.z * W + c.x] < minDist) continue
      if (avoid.some((a) => Math.abs(a.x - c.x) + Math.abs(a.z - c.z) < 3)) continue
      const cc = level.cellCenter(c.x, c.z)
      return { x: cc.x + (rng() - 0.5) * 2.2, z: cc.z + (rng() - 0.5) * 2.2, cell: c }
    }
    return null
  }
  // spawn teaching items
  {
    const sp = level.spawnWorld
    const d = sp.openDirs[0] || { x: 1, z: 0 }
    addPickup('flashlight', sp.x + d.x * 1.7, 0.05, sp.z + d.z * 1.7)
    addPickup('almond', sp.x - d.z * 1.2 + d.x * 0.4, 0, sp.z + d.x * 1.2 + d.z * 0.4)
    addPickup('almond', sp.x + d.x * 0.8 - d.z * 1.1, 0, sp.z + d.z * 0.8 + d.x * 1.1)
    addPickup('note', sp.x - d.x * 1.3, 0, sp.z - d.z * 1.3, { noteId: 'intro' })
  }
  // scattered survival items
  const usedCells = []
  for (let i = 0; i < 13; i++) { const p = randCellPos(2, usedCells); if (p) { addPickup('almond', p.x, 0, p.z); usedCells.push(p.cell) } }
  for (let i = 0; i < 8; i++) { const p = randCellPos(3, usedCells); if (p) { addPickup('energy', p.x, 0, p.z); usedCells.push(p.cell) } }
  for (let i = 0; i < 4; i++) { const p = randCellPos(5, usedCells); if (p) { addPickup('battery', p.x, 0, p.z); usedCells.push(p.cell) } }
  const scrapIds = ['scrap1', 'scrap2', 'scrap3', 'scrap4']
  scrapIds.forEach((id, i) => { const p = randCellPos(6 + i * 3, usedCells); if (p) { addPickup('note', p.x, 0, p.z, { noteId: id }); usedCells.push(p.cell) } })
  // red room reward
  {
    const c = level.cellCenter(level.redRect.x0, level.redRect.z0)
    addPickup('almond', c.x + 0.7, 0, c.z + 0.5)
    addPickup('battery', c.x - 0.8, 0, c.z - 0.4)
  }
  // Manila Room treasures: camcorder on chair, almond water on table, the note
  {
    const cx = (manRect.minX + manRect.maxX) / 2, cz = (manRect.minZ + manRect.maxZ) / 2
    addPickup('camcorder', cx - 0.45, 0.49, cz + 0.55)
    addPickup('almond', cx + 0.55, 0.775, cz - 0.55)
    addPickup('almond', cx - 0.5, 0.775, cz - 0.2)
    addPickup('note', cx + 0.15, 0.78, cz - 0.35, { noteId: 'manila' })
  }

  // env reflections source: tiny gradient room for puddles/glass/metal
  // (built + disposed in main via PMREM from a clone of this group? No:
  //  main builds its own env scene; see main.js)

  // ---------- per-frame world animation ----------
  const tmpColor = new THREE.Color()
  function flickerValue(f, t) {
    if (f.state === 'dead') return 0
    if (f.state === 'steady') return 0.96 + 0.04 * Math.sin(t * 50 + f.phase) * Math.sin(t * 3.7 + f.phase)
    // flicker: mostly on, with random dropouts + buzz bursts
    const slot = Math.floor(t * 11 + f.phase * 7)
    const h = Math.abs(Math.sin(slot * 12.9898 + f.phase) * 43758.5453) % 1
    let v = 0.8 + 0.2 * Math.sin(t * 47 + f.phase * 13)
    if (h > 0.84) v = 0.06 + h * 0.2
    else if (h > 0.78) v = 0.35 + 0.3 * Math.abs(Math.sin(t * 90 + f.phase))
    return Math.max(0.04, v)
  }
  function exitProximity(px, pz) {
    if (!exit) return 0
    // distance to segment
    let d
    if (exit.kind === 'v') {
      const along = Math.max(exit.alongStart, Math.min(exit.alongEnd, pz))
      d = Math.hypot(px - exit.cx, along - pz)
    } else {
      const along = Math.max(exit.alongStart, Math.min(exit.alongEnd, px))
      d = Math.hypot(along - px, pz - exit.cz)
    }
    return THREE.MathUtils.smoothstep(9 - d, 0, 7.5) // 1 close .. 0 far (note inverted smoothstep arg order handled below)
  }
  function update(dt, t, px, pz, camPos) {
    // fixtures
    let colorDirty = false
    for (const f of fixtures) {
      const v = flickerValue(f, t)
      f.value = v
      if (f.state === 'flicker' || (f.state === 'steady' && Math.random() < 0.02)) {
        tmpColor.copy(f.base).multiplyScalar(0.12 + v * 1.05)
        if (f.state === 'dead') tmpColor.copy(deadCol)
        tubeInst.setColorAt(f.tubeIdx[0], tmpColor)
        tubeInst.setColorAt(f.tubeIdx[1], tmpColor)
        colorDirty = true
      }
    }
    if (colorDirty && tubeInst.instanceColor) tubeInst.instanceColor.needsUpdate = true
    // light pool (throttled reassignment, per-frame intensity)
    poolTimer -= dt
    if (poolTimer <= 0) { poolTimer = 0.15; updatePool(px, pz) }
    for (const p of poolLights) {
      if (p.fixture) p.light.intensity = 7.5 * p.fixture.value
    }
    manilaLight.intensity = 9 + Math.sin(t * 9.3) * 0.3
    // cones + dust
    if (coneMat) {
      coneMat.uniforms.uTime.value = t
      coneMat.uniforms.uIntensity.value = 0.07 + 0.015 * Math.sin(t * 7.3)
    }
    const dustMat = group.userData.dustMat
    if (dustMat && camPos) {
      dustMat.uniforms.uTime.value = t
      dustMat.uniforms.uCamPos.value.copy(camPos)
    }
    // puddle ripple drift
    tex.ripple.offset.set((t * 0.006) % 1, (t * 0.004) % 1)
    // exit wall
    if (exitWallUniforms) {
      const prox = exitProximity(px, pz)
      exitWallUniforms.uTime.value = t
      exitWallUniforms.uNear.value = prox
      if (exitLight) exitLight.intensity = prox * prox * 26 * (0.5 + 0.5 * Math.abs(Math.sin(t * 13.7))) + prox * 4
      group.userData.exitProximity = prox
    }
    // pickups bob/spin + ring pulse
    ringMat.opacity = 0.26 + 0.12 * Math.sin(t * 2.6)
    for (const pk of pickups) {
      if (pk.taken) continue
      if (pk.spin) pk.mesh.rotation.y += dt * 0.9
      if (pk.type !== 'note') pk.mesh.position.y = pk.baseY + Math.sin(t * 2 + pk.phase) * 0.025
    }
  }
  // initial tube colours
  for (const f of fixtures) {
    tmpColor.copy(f.state === 'dead' ? deadCol : f.base).multiplyScalar(f.state === 'dead' ? 1 : 1.05)
    tubeInst.setColorAt(f.tubeIdx[0], tmpColor)
    tubeInst.setColorAt(f.tubeIdx[1], tmpColor)
  }
  if (tubeInst.instanceColor) tubeInst.instanceColor.needsUpdate = true
  updatePool(level.spawnWorld.x, level.spawnWorld.z)

  function nearestOnFixture(px, pz) {
    let best = null, bestD2 = Infinity
    for (const f of fixtures) {
      if (f.state === 'dead') continue
      const dx = f.x - px, dz = f.z - pz, d2 = dx * dx + dz * dz
      if (d2 < bestD2) { bestD2 = d2; best = f }
    }
    return best ? { fixture: best, dist: Math.sqrt(bestD2) } : null
  }
  const _dir = new THREE.Vector3(), _to = new THREE.Vector3()
  function gazeIntensity(camPos, camDir) {
    // fixtures in the 5x5 cells around the camera
    const cx = Math.floor(camPos.x / CELL), cz = Math.floor(camPos.z / CELL)
    let best = 0
    for (let ix = cx - 2; ix <= cx + 2; ix++) for (let iz = cz - 2; iz <= cz + 2; iz++) {
      const f = fixturesByCell.get(`${ix},${iz}`)
      if (!f || f.state === 'dead' || f.value < 0.25) continue
      _to.set(f.x - camPos.x, f.y - camPos.y, f.z - camPos.z)
      const dist = _to.length()
      if (dist > 24 || dist < 1) continue
      _to.normalize()
      const dot = _to.dot(camDir)
      if (dot > 0.93) {
        const ang = THREE.MathUtils.smoothstep(dot, 0.93, 0.995)
        best = Math.max(best, ang * (1 - dist / 26) * Math.min(1, f.value + 0.25))
      }
    }
    return best
  }
  function inManila(px, pz) {
    return px >= manRect.minX && px <= manRect.maxX && pz >= manRect.minZ && pz <= manRect.maxZ
  }
  // is there a live tube nearly overhead? gates the follow shadow light so
  // dead stretches stay dark
  function litNear(px, pz) {
    let best = 0
    for (const f of fixtures) {
      if (f.value <= best) continue
      const dx = f.x - px, dz = f.z - pz
      if (dx * dx + dz * dz < 9) best = f.value
    }
    return best
  }
  function crossedExit(px, pz) {
    if (!exit) return false
    if (exit.kind === 'v') {
      if (pz < exit.alongStart + 0.08 || pz > exit.alongEnd - 0.08) return false
      const signed = (px - exit.line) * exit.cellSide // >0 on cell side
      return signed < -0.42
    } else {
      if (px < exit.alongStart + 0.08 || px > exit.alongEnd - 0.08) return false
      const signed = (pz - exit.line) * exit.cellSide
      return signed < -0.42
    }
  }

  return {
    group, colliders, fixtures, pickups, figure,
    manilaRect: manRect, exit, exitPlane: group.userData.exitPlane || null,
    exitPush: exit ? { x: exit.kind === 'v' ? -exit.cellSide : 0, z: exit.kind === 'h' ? -exit.cellSide : 0 } : null,
    update, nearestOnFixture, gazeIntensity, inManila, crossedExit, litNear,
    exitProximity: (px, pz) => group.userData.exitProximity || 0,
    tex
  }
}

export { buildLevel0 as buildWorld }
