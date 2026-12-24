import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CELL, WALL_H } from './level1.js'
import { DustShader } from '../../shaders/dustShader.js'
import { ConeShader } from '../../shaders/volumetricLight.js'
import { GlitchWallShader } from '../../shaders/vhsGlitch.js'
import { thermosMesh, energyBarMesh, batteryMesh, flashlightPropMesh } from '../props/propBuilders.js'
import { symbolTexture } from '../props/symbolTex.js'

// Builds Level 1 "Habitable Zone": wide concrete halls with pillar grids and
// ceiling pipe runs, three sealed corridor complexes (green EXIT doors, lower
// ceilings, dim bulbs — the safe zone), Gild shelf racks + wooden supply
// crates, M.E.G. cloth landmarks, and the smooth Level-2 exit throat where
// pipes and dials gradually appear. Owns the Flickering blackout phenomenon
// and the thing that comes out with it.

const V3 = (x, y, z) => new THREE.Vector3(x, y, z)

export function smilerTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const ctx = c.getContext('2d')
  ctx.clearRect(0, 0, 256, 256)
  ctx.fillStyle = 'rgba(255,255,240,0.95)'
  // eyes
  ctx.save(); ctx.translate(78, 96); ctx.rotate(-0.25)
  ctx.beginPath(); ctx.ellipse(0, 0, 26, 10, 0, 0, 7); ctx.fill(); ctx.restore()
  ctx.save(); ctx.translate(178, 96); ctx.rotate(0.25)
  ctx.beginPath(); ctx.ellipse(0, 0, 26, 10, 0, 0, 7); ctx.fill(); ctx.restore()
  // the grin
  ctx.beginPath()
  ctx.moveTo(40, 140)
  ctx.quadraticCurveTo(128, 236, 216, 140)
  ctx.quadraticCurveTo(128, 178, 40, 140)
  ctx.fill()
  // teeth separations
  ctx.strokeStyle = 'rgba(10,10,10,0.85)'; ctx.lineWidth = 4
  for (let i = 1; i < 8; i++) {
    const x = 40 + (176 / 8) * i
    ctx.beginPath(); ctx.moveTo(x, 143 + Math.abs(4 - i) * 4)
    ctx.lineTo(x + 8, 176 + Math.abs(4 - i) * 9); ctx.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function buildLevel1(level, tex) {
  const { W, H, rng } = level
  const worldSizeX = W * CELL, worldSizeZ = H * CELL
  const margin = CELL * 1.6
  const group = new THREE.Group()
  const colliders = []
  const disposables = { geo: [], mat: [], tex: [] }
  const faceSpots = []
  const isExitGap = (kind, i, j) => level.exit && level.exit.axis === kind && level.exit.i === i && level.exit.j === j

  const track = (o, kind) => { disposables[kind].push(o); return o }
  const wallMat = (tint, rough = 0.9) => track(new THREE.MeshStandardMaterial({ map: tex.concrete.map, bumpMap: tex.concrete.bump, bumpScale: 0.5, roughness: rough, color: tint }), 'mat')
  const wallMats = {
    aquila: wallMat(0xffffff),
    gild: wallMat(level.sectors.gild.tint),
    gothic: wallMat(level.sectors.gothic.tint),
    corridor: wallMat(0x8f9497, 0.95)
  }

  // ---------- floor & ceiling (concrete slab extends past the grid for the throat) ----------
  const spanX = worldSizeX + margin * 2, spanZ = worldSizeZ + margin * 2
  const offX = worldSizeX / 2, offZ = worldSizeZ / 2
  const floorTex = track(tex.concreteFloorMap.clone(), 'tex'); floorTex.needsUpdate = true
  floorTex.repeat.set(spanX / 4, spanZ / 4)
  const floorBump = track(tex.concreteFloorBump.clone(), 'tex'); floorBump.needsUpdate = true
  floorBump.repeat.copy(floorTex.repeat)
  const floor = new THREE.Mesh(track(new THREE.PlaneGeometry(spanX, spanZ), 'geo'),
    track(new THREE.MeshStandardMaterial({ map: floorTex, bumpMap: floorBump, bumpScale: 0.5, roughness: 0.94 }), 'mat'))
  floor.rotation.x = -Math.PI / 2
  floor.position.set(offX, 0, offZ)
  floor.receiveShadow = true
  group.add(floor)

  const ceilTex = track(tex.concrete.map.clone(), 'tex'); ceilTex.needsUpdate = true
  ceilTex.repeat.set(spanX / 6, spanZ / 6)
  const ceiling = new THREE.Mesh(track(new THREE.PlaneGeometry(spanX, spanZ), 'geo'),
    track(new THREE.MeshStandardMaterial({ map: ceilTex, color: 0x777d80, roughness: 0.97 }), 'mat'))
  ceiling.rotation.x = Math.PI / 2
  ceiling.position.set(offX, WALL_H, offZ)
  group.add(ceiling)

  // ---------- walls (instanced per sector material) ----------
  const segGeo = track(new THREE.BoxGeometry(CELL + 0.26, WALL_H, 0.24), 'geo')
  const segXform = { aquila: [], gild: [], gothic: [], corridor: [] }
  for (let xi = 0; xi <= W; xi++) for (let z = 0; z < H; z++) {
    if (!level.vWall[xi][z]) continue
    const cx = xi * CELL, cz = (z + 0.5) * CELL
    if (isExitGap('v', xi, z)) continue
    segXform[level.classifyV(xi, z)].push({ x: cx, y: WALL_H / 2, z: cz, rotY: Math.PI / 2 })
    colliders.push({ minX: cx - 0.13, maxX: cx + 0.13, minZ: cz - CELL / 2 - 0.13, maxZ: cz + CELL / 2 + 0.13 })
    if (xi > 0 && level.dist[z * W + xi - 1] >= 0) faceSpots.push({ x: cx - 0.15, z: cz, nx: -1, nz: 0, rotY: -Math.PI / 2 })
    if (xi < W && level.dist[z * W + xi] >= 0) faceSpots.push({ x: cx + 0.15, z: cz, nx: 1, nz: 0, rotY: Math.PI / 2 })
  }
  for (let x = 0; x < W; x++) for (let zi = 0; zi <= H; zi++) {
    if (!level.hWall[x][zi]) continue
    const cx = (x + 0.5) * CELL, cz = zi * CELL
    if (isExitGap('h', x, zi)) continue
    segXform[level.classifyH(x, zi)].push({ x: cx, y: WALL_H / 2, z: cz, rotY: 0 })
    colliders.push({ minX: cx - CELL / 2 - 0.13, maxX: cx + CELL / 2 + 0.13, minZ: cz - 0.13, maxZ: cz + 0.13 })
    if (zi > 0 && level.dist[(zi - 1) * W + x] >= 0) faceSpots.push({ x: cx, z: cz - 0.15, nx: 0, nz: -1, rotY: Math.PI })
    if (zi < H && level.dist[zi * W + x] >= 0) faceSpots.push({ x: cx, z: cz + 0.15, nx: 0, nz: 1, rotY: 0 })
  }
  const dummy = new THREE.Object3D()
  for (const cls of Object.keys(segXform)) {
    const list = segXform[cls]
    if (!list.length) continue
    const inst = new THREE.InstancedMesh(segGeo, wallMats[cls], list.length)
    list.forEach((t, i) => {
      dummy.position.set(t.x, t.y, t.z); dummy.rotation.set(0, t.rotY, 0); dummy.scale.set(1, 1, 1)
      dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix)
    })
    inst.castShadow = true; inst.receiveShadow = true
    group.add(inst)
  }

  // ---------- pillars ----------
  {
    const squareGeo = track(mergeGeometries([
      new THREE.BoxGeometry(0.92, WALL_H, 0.92),
      (() => { const g = new THREE.BoxGeometry(1.14, 0.18, 1.14); g.translate(0, WALL_H / 2 - 0.09, 0); return g })(),
      (() => { const g = new THREE.BoxGeometry(1.14, 0.24, 1.14); g.translate(0, -WALL_H / 2 + 0.12, 0); return g })()
    ]), 'geo')
    const roundGeo = track(new THREE.CylinderGeometry(0.52, 0.56, WALL_H, 14), 'geo')
    const sq = level.pillars.filter((p) => !p.round)
    const rd = level.pillars.filter((p) => p.round)
    for (const [list, geo, pad] of [[sq, squareGeo, 0.5], [rd, roundGeo, 0.56]]) {
      if (!list.length) continue
      const inst = new THREE.InstancedMesh(geo, wallMats.aquila, list.length)
      list.forEach((p, i) => {
        const c = level.cellCenter(p.x, p.z)
        const wx = c.x + p.jx, wz = c.z + p.jz
        dummy.position.set(wx, WALL_H / 2, wz); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1)
        dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix)
        colliders.push({ minX: wx - pad, maxX: wx + pad, minZ: wz - pad, maxZ: wz + pad })
      })
      inst.castShadow = true; inst.receiveShadow = true
      group.add(inst)
    }
  }

  // ---------- Gothic arches ----------
  {
    const s = new THREE.Shape()
    s.moveTo(-CELL / 2, 0); s.lineTo(-0.95, 0); s.lineTo(-0.95, 2.1)
    s.absarc(0, 2.1, 0.95, Math.PI, 0, true)
    s.lineTo(0.95, 0); s.lineTo(CELL / 2, 0); s.lineTo(CELL / 2, WALL_H); s.lineTo(-CELL / 2, WALL_H); s.closePath()
    const aGeo = track(new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false }), 'geo')
    aGeo.translate(0, 0, -0.15)
    const archMat = wallMats.gothic
    for (const a of level.arches) {
      const c = level.cellCenter(a.x, a.z)
      const m = new THREE.Mesh(aGeo, archMat)
      m.position.set(c.x, 0, c.z)
      m.rotation.y = a.alongX ? 0 : Math.PI / 2
      m.castShadow = true; m.receiveShadow = true
      group.add(m)
      const hw = CELL / 2, gap = 0.95
      if (a.alongX) {
        colliders.push({ minX: c.x - hw, maxX: c.x - gap, minZ: c.z - 0.18, maxZ: c.z + 0.18 })
        colliders.push({ minX: c.x + gap, maxX: c.x + hw, minZ: c.z - 0.18, maxZ: c.z + 0.18 })
      } else {
        colliders.push({ minX: c.x - 0.18, maxX: c.x + 0.18, minZ: c.z - hw, maxZ: c.z - gap })
        colliders.push({ minX: c.x - 0.18, maxX: c.x + 0.18, minZ: c.z + gap, maxZ: c.z + hw })
      }
    }
  }

  // ---------- ceiling pipe runs ----------
  const rustMat = track(new THREE.MeshStandardMaterial({ map: tex.rust, roughness: 0.72, metalness: 0.55 }), 'mat')
  const leakSpots = []
  {
    const pipeXform = []
    for (const run of level.pipeRuns) {
      const len = run.axis === 'x' ? spanX : spanZ
      const px = run.axis === 'x' ? offX : run.x
      const pz = run.axis === 'x' ? run.z : offZ
      pipeXform.push({ x: px, y: run.y, z: pz, len, axis: run.axis, r: run.r })
      if (rng() < 0.4) leakSpots.push({ x: px + (rng() - 0.5) * len * 0.7, z: pz + (rng() - 0.5) * 0.6 })
    }
    for (const p of pipeXform) {
      const g = track(new THREE.CylinderGeometry(p.r, p.r, p.len, 10), 'geo')
      const m = new THREE.Mesh(g, rustMat)
      m.position.set(p.x, p.y, p.z)
      if (p.axis === 'x') m.rotation.z = Math.PI / 2
      group.add(m)
      // brackets every few metres
      const n = Math.max(2, (p.len / 7) | 0)
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n
        const bx = p.axis === 'x' ? p.x - p.len / 2 + p.len * t : p.x
        const bz = p.axis === 'x' ? p.z : p.z - p.len / 2 + p.len * t
        const hanger = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, WALL_H - p.y, 0.05), 'geo'), rustMat)
        hanger.position.set(bx, p.y + (WALL_H - p.y) / 2, bz)
        group.add(hanger)
      }
    }
  }

  // ---------- fluorescent strips + corridor bulbs ----------
  const fixtures = []
  const fixturesByCell = new Map()
  const housingGeo = track(new THREE.BoxGeometry(2.1, 0.09, 0.5), 'geo')
  const tubeGeo = track(new THREE.BoxGeometry(1.9, 0.035, 0.15), 'geo')
  const housingMat = track(new THREE.MeshStandardMaterial({ color: 0x9aa0a4, metalness: 0.5, roughness: 0.5 }), 'mat')
  const tubeMat = new THREE.MeshBasicMaterial({ color: 0xffffff })
  const housingXforms = [], tubeXforms = []
  const baseCool = new THREE.Color(1.3, 1.42, 1.6)
  const baseWarm = new THREE.Color(1.55, 1.25, 0.7)
  const baseViolet = new THREE.Color(1.28, 1.2, 1.55)
  const deadCol = new THREE.Color(0.08, 0.09, 0.09)

  function addFixture(x, z, state, zone, emergency = false, y = WALL_H - 0.12) {
    const f = {
      x, z, y, state, zone: zone || 'norm', emergency,
      value: state === 'dead' ? 0 : 1,
      phase: rng() * 100,
      base: zone === 'gild' ? baseWarm : zone === 'gothic' ? baseViolet : baseCool,
      tubeIdx: [tubeXforms.length, tubeXforms.length + 1]
    }
    housingXforms.push({ x, y: y + 0.04, z, rotY: (fixtures.length % 2) * Math.PI / 2 })
    const rotY = (fixtures.length % 2) * Math.PI / 2
    const cos = Math.cos(rotY), sin = Math.sin(rotY)
    for (const off of [-0.12, 0.12]) {
      tubeXforms.push({ x: x + (-sin) * off, y: y - 0.02, z: z + cos * off, rotY })
    }
    fixtures.push(f)
    fixturesByCell.set(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`, f)
    return f
  }
  // hall strips: sparse industrial lighting, denser + warmer in Gild
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    if (level.inCorridorRect(x, z)) continue
    const sec = level.sectorAt(x, z)
    const nearSpawn = Math.abs(x - level.spawn.x) + Math.abs(z - level.spawn.z) <= 2
    if (!nearSpawn && rng() > (sec === 'gild' ? 0.78 : 0.5)) continue
    const c = level.cellCenter(x, z)
    let state = 'steady'
    const r = rng()
    if (nearSpawn) state = r < 0.2 ? 'flicker' : 'steady'
    else if (r < 0.16) state = 'dead'
    else if (r < 0.34) state = 'flicker'
    addFixture(c.x + (rng() - 0.5) * 0.8, c.z + (rng() - 0.5) * 0.8, state, sec)
  }
  // corridor bulbs: dim warm, emergency circuit (survive the Flickering)
  for (const cor of level.corridors) {
    for (let z = cor.z0; z <= cor.z1; z++) for (let x = cor.x0; x <= cor.x1; x++) {
      if (rng() < 0.45) continue
      const c = level.cellCenter(x, z)
      addFixture(c.x, c.z, rng() < 0.25 ? 'flicker' : 'steady', 'corridor', true, 2.35)
    }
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
  // corridor lower false ceiling + bulbs
  const corCeilMat = track(new THREE.MeshStandardMaterial({ map: tex.concrete.map, color: 0x6d7276, roughness: 0.96 }), 'mat')
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe9b8 })
  const bulbGeo = track(new THREE.SphereGeometry(0.05, 8, 6), 'geo')
  const bulbXforms = []
  for (const cor of level.corridors) {
    const w = (cor.x1 - cor.x0 + 1) * CELL, d = (cor.z1 - cor.z0 + 1) * CELL
    const cxx = (cor.x0 + (cor.x1 - cor.x0 + 1) / 2) * CELL, czz = (cor.z0 + (cor.z1 - cor.z0 + 1) / 2) * CELL
    const cc = new THREE.Mesh(track(new THREE.PlaneGeometry(w, d), 'geo'), corCeilMat)
    cc.rotation.x = Math.PI / 2
    cc.position.set(cxx, 2.55, czz)
    group.add(cc)
    // side walls up to the false ceiling (gap between 2.55 and WALL_H reads as ducting)
    const filler = new THREE.Mesh(track(new THREE.BoxGeometry(w, WALL_H - 2.55, d), 'geo'), corCeilMat)
    filler.position.set(cxx, 2.55 + (WALL_H - 2.55) / 2, czz)
    group.add(filler)
  }
  for (const f of fixtures) {
    if (!f.emergency) continue
    bulbXforms.push({ x: f.x, y: f.y - 0.05, z: f.z })
  }
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbXforms.length)
  bulbXforms.forEach((t, i) => {
    dummy.position.set(t.x, t.y, t.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1)
    dummy.updateMatrix(); bulbInst.setMatrixAt(i, dummy.matrix)
  })
  group.add(bulbInst)

  // ---------- corridor green EXIT doors (the safe path) ----------
  // The generator carves a full wall segment out for each door; we fill the
  // gap back in with stub walls either side of a door-sized (1.7 m) opening,
  // jambs + header around it, the steel leaf hinged propped-open into the
  // hall, and the glowing EXIT sign proud of the header's hall face.
  const exitSignMat = track(new THREE.MeshBasicMaterial({ map: tex.exitSign }), 'mat')
  const leafMat = track(new THREE.MeshStandardMaterial({ color: 0x51565a, metalness: 0.6, roughness: 0.45 }), 'mat')
  const doorLights = []
  const DOOR_W = 1.7, DOOR_HALF = DOOR_W / 2
  for (const cor of level.corridors) {
    for (const d of cor.doors) {
      const vertical = d.axis === 'v'
      // stub walls: from the jamb outer edge to the gap end (+0.13 overlap
      // into the neighbouring wall segment so there's no visible seam)
      const stubLen = CELL / 2 - DOOR_HALF - 0.5 + 0.13
      const stubOff = DOOR_HALF + 0.5 + stubLen / 2
      for (const s of [-1, 1]) {
        const stub = new THREE.Mesh(track(new THREE.BoxGeometry(vertical ? 0.24 : stubLen, WALL_H, vertical ? stubLen : 0.24), 'geo'), wallMats.corridor)
        stub.position.set(vertical ? d.x : d.x + s * stubOff, WALL_H / 2, vertical ? d.z + s * stubOff : d.z)
        stub.castShadow = true; stub.receiveShadow = true
        group.add(stub)
        colliders.push(vertical
          ? { minX: d.x - 0.13, maxX: d.x + 0.13, minZ: d.z + s * (DOOR_HALF + 0.5), maxZ: d.z + s * (CELL / 2 + 0.13) }
          : { minX: d.x + s * (DOOR_HALF + 0.5), maxX: d.x + s * (CELL / 2 + 0.13), minZ: d.z - 0.13, maxZ: d.z + 0.13 })
        for (const e of [-1, 1]) {
          faceSpots.push({
            x: stub.position.x + (vertical ? e * 0.15 : 0), z: stub.position.z + (vertical ? 0 : e * 0.15),
            nx: vertical ? e : 0, nz: vertical ? 0 : e, rotY: vertical ? (e > 0 ? Math.PI / 2 : -Math.PI / 2) : (e > 0 ? 0 : Math.PI)
          })
        }
      }
      // jambs flanking the opening (fill 0.85..1.35 outside the doorway)
      for (const s of [-1, 1]) {
        const jamb = new THREE.Mesh(track(new THREE.BoxGeometry(vertical ? 0.36 : 0.5, 2.6, vertical ? 0.5 : 0.36), 'geo'), rustMat)
        const px = vertical ? d.x : d.x + s * (DOOR_HALF + 0.25)
        const pz = vertical ? d.z + s * (DOOR_HALF + 0.25) : d.z
        jamb.position.set(px, 1.3, pz)
        jamb.castShadow = true
        group.add(jamb)
        colliders.push({
          minX: px - (vertical ? 0.18 : 0.25), maxX: px + (vertical ? 0.18 : 0.25),
          minZ: pz - (vertical ? 0.25 : 0.18), maxZ: pz + (vertical ? 0.25 : 0.18)
        })
      }
      // header over the doorway only (pure overhead — no collider, walk under it)
      const header = new THREE.Mesh(track(new THREE.BoxGeometry(vertical ? 0.4 : DOOR_W + 1.0, 0.8, vertical ? DOOR_W + 1.0 : 0.4), 'geo'), rustMat)
      header.position.set(d.x, 3.0, d.z)
      group.add(header)
      // steel leaf, hinged at one jamb and propped open into the hall
      const leafGeo = track(new THREE.BoxGeometry(vertical ? 0.06 : DOOR_W - 0.06, 2.5, vertical ? DOOR_W - 0.06 : 0.06), 'geo')
      leafGeo.translate(vertical ? 0 : -(DOOR_W - 0.06) / 2, 0, vertical ? -(DOOR_W - 0.06) / 2 : 0)
      const leaf = new THREE.Mesh(leafGeo, leafMat)
      const swing = vertical ? -d.nx * 1.72 : d.nz * 1.72
      if (vertical) {
        leaf.position.set(d.x, 1.25, d.z + DOOR_HALF - 0.02)
      } else {
        leaf.position.set(d.x + DOOR_HALF - 0.02, 1.25, d.z)
      }
      leaf.rotation.y = swing
      leaf.castShadow = true
      group.add(leaf)
      // keep the propped leaf feelable without blocking the doorway
      // (the leaf swings ~98°, so it stands almost perpendicular to the wall)
      for (const t of [0.35, 0.85]) {
        const ext = (DOOR_W - 0.06) * t
        const bx = vertical ? d.x + d.nx * ext * 0.95 : d.x + DOOR_HALF - 0.02
        const bz = vertical ? d.z + DOOR_HALF - 0.02 : d.z + d.nz * ext * 0.95
        colliders.push({ minX: bx - 0.28, maxX: bx + 0.28, minZ: bz - 0.28, maxZ: bz + 0.28 })
      }
      // glowing EXIT sign, proud of the header's hall face
      const sign = new THREE.Mesh(track(new THREE.PlaneGeometry(0.62, 0.62), 'geo'), exitSignMat)
      sign.position.set(d.x + d.nx * 0.24, 3.0, d.z + d.nz * 0.24)
      sign.rotation.y = vertical ? (d.nx > 0 ? Math.PI / 2 : -Math.PI / 2) : (d.nz > 0 ? 0 : Math.PI)
      group.add(sign)
      const L = new THREE.PointLight(0x39ff88, 3.2, 5.5, 2.0)
      L.position.set(d.x + d.nx * 0.6, 2.4, d.z + d.nz * 0.6)
      group.add(L)
      doorLights.push({ light: L, base: 3.2 })
    }
  }

  // ---------- exit throat: pipes & dials, then Level 2 ----------
  let exitWallUniforms = null, exitLight = null
  const exit = level.exit
  if (exit) {
    const n = { x: exit.nx, z: exit.nz }
    const along = exit.along, w = exit.width, depth = exit.depth
    const c0 = along + CELL / 2 // world centre of the gap span
    const dirX = n.x, dirZ = n.z
    const perpX = -dirZ, perpZ = dirX
    const wallThick = 0.26
    const sideWallGeo = track(new THREE.BoxGeometry(depth + 0.4, WALL_H, wallThick), 'geo')
    for (const s of [-1, 1]) {
      const wx = exit.cx + dirX * (depth / 2) + perpX * s * (w / 2)
      const wz = exit.cz + dirZ * (depth / 2) + perpZ * s * (w / 2)
      const sw = new THREE.Mesh(sideWallGeo, wallMats.corridor)
      sw.position.set(wx, WALL_H / 2, wz)
      sw.rotation.y = Math.atan2(perpX, perpZ)
      sw.castShadow = true; sw.receiveShadow = true
      group.add(sw)
      colliders.push({
        minX: wx - (Math.abs(perpX) * wallThick / 2 + Math.abs(dirX) * depth / 2),
        maxX: wx + (Math.abs(perpX) * wallThick / 2 + Math.abs(dirX) * depth / 2),
        minZ: wz - (Math.abs(perpZ) * wallThick / 2 + Math.abs(dirZ) * depth / 2),
        maxZ: wz + (Math.abs(perpZ) * wallThick / 2 + Math.abs(dirZ) * depth / 2)
      })
      faceSpots.push({ x: wx - perpX * s * 0.15, z: wz - perpZ * s * 0.15, nx: -perpX * s, nz: -perpZ * s, rotY: Math.atan2(-perpX * s, -perpZ * s) })
    }
    const endX = exit.cx + dirX * depth, endZ = exit.cz + dirZ * depth
    const endWall = new THREE.Mesh(track(new THREE.BoxGeometry(Math.abs(perpX) * w + wallThick, WALL_H, Math.abs(perpZ) * w + wallThick), 'geo'), wallMats.corridor)
    endWall.position.set(endX + dirX * wallThick / 2, WALL_H / 2, endZ + dirZ * wallThick / 2)
    group.add(endWall)
    colliders.push({
      minX: endX - Math.abs(perpX) * w / 2 - wallThick, maxX: endX + Math.abs(perpX) * w / 2 + wallThick,
      minZ: endZ - Math.abs(perpZ) * w / 2 - wallThick, maxZ: endZ + Math.abs(perpZ) * w / 2 + wallThick
    })
    // lower duct ceiling of the throat
    const throatCeil = new THREE.Mesh(track(new THREE.BoxGeometry(Math.abs(perpX) * w, 0.2, Math.abs(perpZ) * w), 'geo'), corCeilMat)
    throatCeil.position.set(exit.cx + dirX * (depth / 2), 2.7, exit.cz + dirZ * (depth / 2))
    group.add(throatCeil)
      // dense pipes crossing overhead — this way lies Level 2
      for (let i = 0; i < 6; i++) {
      const t = 0.15 + (i / 5) * 0.75
      const px = exit.cx + dirX * depth * t, pz = exit.cz + dirZ * depth * t
      const pipe = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08 + rng() * 0.08, 0.08 + rng() * 0.08, w + 0.4, 10), 'geo'), rustMat)
      pipe.position.set(px, 2.45 + rng() * 0.2, pz)
      pipe.quaternion.setFromUnitVectors(V3(0, 1, 0), V3(perpX, 0, perpZ))
      group.add(pipe)
    }
    // dial panels bolted to the throat walls
    const dialMat = track(new THREE.MeshStandardMaterial({ map: tex.dials, roughness: 0.6, metalness: 0.3 }), 'mat')
    for (const s of [-1, 1]) for (const t of [0.35, 0.8]) {
      const px = exit.cx + dirX * depth * t + perpX * s * (w / 2 - 0.16)
      const pz = exit.cz + dirZ * depth * t + perpZ * s * (w / 2 - 0.16)
      const panel = new THREE.Mesh(track(new THREE.PlaneGeometry(1.1, 1.1), 'geo'), dialMat)
      panel.position.set(px, 1.5, pz)
      panel.rotation.y = Math.atan2(-perpX * s, -perpZ * s)
      group.add(panel)
    }
    // the threshold: a too-dark doorway at the end (interact target, same as L0's wall)
    exitWallUniforms = THREE.UniformsUtils.clone(GlitchWallShader.uniforms)
    exitWallUniforms.tMap.value = tex.concrete.map
    const mat = new THREE.ShaderMaterial({ ...GlitchWallShader, uniforms: exitWallUniforms, transparent: true, side: THREE.DoubleSide })
    const plane = new THREE.Mesh(track(new THREE.PlaneGeometry(w, 2.7), 'geo'), mat)
    plane.position.set(endX - dirX * 0.02, 1.35, endZ - dirZ * 0.02)
    plane.rotation.y = Math.atan2(perpX, perpZ)
    plane.name = 'exitWall'
    group.add(plane)
    exitLight = new THREE.PointLight(0x9fb8c8, 2.2, 7, 1.8)
    exitLight.position.set(exit.cx + dirX * depth * 0.7, 2.0, exit.cz + dirZ * depth * 0.7)
    group.add(exitLight)
    group.userData.exitPlane = plane
    // crossing bookkeeping (world-space, normal points outward)
    level.exitCross = {
      dirX, dirZ, perpX, perpZ, c0,
      line: exit.line, half: w / 2, depth,
      crossAt: depth * 0.82
    }
  }

  // ---------- puddles & leak stains ----------
  const puddleMat = track(new THREE.MeshPhysicalMaterial({
    color: 0x2c3234, transparent: true, opacity: 0.85, roughness: 0.05, metalness: 0.0,
    clearcoat: 1.0, clearcoatRoughness: 0.1, bumpMap: tex.ripple, bumpScale: 0.4,
    envMapIntensity: 1.4, depthWrite: false
  }), 'mat')
  const puddleGeo = track(new THREE.CircleGeometry(1, 24), 'geo')
  let puddleCount = 0
  const addPuddle = (x, z, scale) => {
    const p = new THREE.Mesh(puddleGeo, puddleMat)
    p.rotation.x = -Math.PI / 2; p.rotation.z = rng() * Math.PI
    p.position.set(x, 0.012 + puddleCount * 0.0004, z)
    p.scale.set(scale, scale * (0.6 + rng() * 0.5), 1)
    p.receiveShadow = true
    p.renderOrder = 1
    group.add(p)
    puddleCount++
  }
  for (const s of leakSpots) addPuddle(s.x + (rng() - 0.5) * 1.2, s.z + (rng() - 0.5) * 1.2, 0.7 + rng() * 1.1)
  for (const c of level.reachableCells) {
    if (rng() < 0.62) continue
    const cc = level.cellCenter(c.x, c.z)
    addPuddle(cc.x + (rng() - 0.5) * 2.6, cc.z + (rng() - 0.5) * 2.6, 0.8 + rng() * 1.7)
  }
  // damp wall stains
  {
    const stainMat = track(new THREE.MeshStandardMaterial({ map: tex.stain, transparent: true, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }), 'mat')
    const stains = new THREE.InstancedMesh(track(new THREE.PlaneGeometry(1, 1), 'geo'), stainMat, 60)
    for (let i = 0; i < 60; i++) {
      const s = faceSpots[(rng() * faceSpots.length) | 0]
      if (!s) break
      dummy.position.set(s.x + s.nx * 0.015, 0.6 + rng() * 1.6, s.z + s.nz * 0.015)
      dummy.rotation.set(0, s.rotY, (rng() - 0.5) * 0.4)
      dummy.scale.set(1.4 + rng() * 2.4, 1.2 + rng() * 1.8, 1)
      dummy.updateMatrix(); stains.setMatrixAt(i, dummy.matrix)
    }
    stains.renderOrder = 2
    group.add(stains)
  }

  // ---------- shelf racks (Gild) + crates ----------
  const shelfMat = track(new THREE.MeshStandardMaterial({ map: tex.rust, color: 0x8a8f93, roughness: 0.6, metalness: 0.65 }), 'mat')
  const crateMat = track(new THREE.MeshStandardMaterial({ map: tex.crate, roughness: 0.85 }), 'mat')
  const crateDarkMat = track(new THREE.MeshStandardMaterial({ color: 0x120d05, roughness: 1 }), 'mat')
  for (const spot of level.shelfSpots) {
    const c = level.cellCenter(spot.x, spot.z)
    const g = new THREE.Group()
    g.position.set(c.x, 0, c.z)
    g.rotation.y = spot.rot
    const lw = 2.6, dp = 0.9, hgt = 2.0
    for (const sx of [-lw / 2, lw / 2]) for (const sz of [-dp / 2, dp / 2]) {
      const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, hgt, 0.08), 'geo'), shelfMat)
      post.position.set(sx, hgt / 2, sz)
      g.add(post)
    }
    for (const y of [0.55, 1.15, 1.75]) {
      const shelf = new THREE.Mesh(track(new THREE.BoxGeometry(lw, 0.05, dp), 'geo'), shelfMat)
      shelf.position.set(0, y, 0)
      shelf.castShadow = true; shelf.receiveShadow = true
      g.add(shelf)
    }
    group.add(g)
    const alongX = Math.abs(spot.rot) < 0.1
    colliders.push(alongX
      ? { minX: c.x - lw / 2, maxX: c.x + lw / 2, minZ: c.z - dp / 2, maxZ: c.z + dp / 2 }
      : { minX: c.x - dp / 2, maxX: c.x + dp / 2, minZ: c.z - lw / 2, maxZ: c.z + lw / 2 })
  }

  const pickups = []
  const crates = []
  const ringMat = track(new THREE.MeshBasicMaterial({ color: 0xffdf8a, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), 'mat')
  const ringGeo = track(new THREE.RingGeometry(0.16, 0.21, 24), 'geo')
  function registerPickup(rec) {
    const ring = new THREE.Mesh(ringGeo, ringMat)
    ring.rotation.x = -Math.PI / 2
    ring.position.set(rec.x, Math.max(0.02, rec.baseY + 0.012), rec.z)
    ring.renderOrder = 3
    rec.ring = ring
    rec.mesh.userData.pickup = rec
    group.add(rec.mesh); group.add(ring)
    pickups.push(rec)
    return rec
  }
  function crateMesh(rot) {
    const g = new THREE.Group()
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(0.74, 0.56, 0.74), 'geo'), crateMat)
    body.position.y = 0.28; body.castShadow = true; body.receiveShadow = true
    const inner = new THREE.Mesh(track(new THREE.BoxGeometry(0.6, 0.4, 0.6), 'geo'), crateDarkMat)
    inner.position.y = 0.24
    const lidPivot = new THREE.Group()
    lidPivot.position.set(0, 0.58, -0.36)
    const lid = new THREE.Mesh(track(new THREE.BoxGeometry(0.8, 0.07, 0.8), 'geo'), crateMat)
    lid.position.set(0, 0, 0.37)
    lid.castShadow = true
    lidPivot.add(lid)
    g.add(body, inner, lidPivot)
    g.userData.lidPivot = lidPivot
    g.rotation.y = rot
    return g
  }
  let crateSeq = 0
  function addCrate(x, y, z, rot) {
    const mesh = crateMesh(rot)
    mesh.position.set(x, y, z)
    const rec = {
      type: 'crate', mesh, x, z, baseY: y, phase: rng() * 10,
      taken: false, opened: false, spin: false, crateId: crateSeq++,
      born: 0, seen: 0, dynamic: false
    }
    crates.push(rec)
    registerPickup(rec)
    return rec
  }
  for (const c of level.crates) {
    if (c.onShelf) {
      const spot = level.shelfSpots[c.shelf]
      const cc = level.cellCenter(spot.x, spot.z)
      const y = c.stacked ? 1.18 : 0.58
      addCrate(cc.x + c.ox * 0.5, y, cc.z + c.oz * 0.5, c.rot)
    } else {
      const cc = level.cellCenter(c.x, c.z)
      addCrate(cc.x + c.ox, 0, cc.z + c.oz, c.rot)
      if (c.stacked) addCrate(cc.x + c.ox + 0.1, 0.585, cc.z + c.oz - 0.12, c.rot + 0.4)
    }
  }

  // ---------- M.E.G. landmarks: cloth on a pole + supplies ----------
  const clothMat = track(new THREE.MeshStandardMaterial({ map: tex.cloth, roughness: 0.9, side: THREE.DoubleSide }), 'mat')
  const poleMat = track(new THREE.MeshStandardMaterial({ color: 0x6a6e72, roughness: 0.6, metalness: 0.5 }), 'mat')
  const landmarks = []
  for (const lm of level.landmarks) {
    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.04, 2.3, 8), 'geo'), poleMat)
    pole.position.set(lm.x, 1.15, lm.z)
    pole.castShadow = true
    group.add(pole)
    const cloth = new THREE.Mesh(track(new THREE.PlaneGeometry(0.7, 0.5), 'geo'), clothMat)
    cloth.position.set(lm.x + 0.34, 1.95, lm.z)
    cloth.rotation.y = rng() * Math.PI * 2
    group.add(cloth)
    landmarks.push({ cloth, phase: rng() * 10, x: lm.x })
    colliders.push({ minX: lm.x - 0.1, maxX: lm.x + 0.1, minZ: lm.z - 0.1, maxZ: lm.z + 0.1 })
    const thermos = thermosMesh(rng)
    thermos.position.set(lm.x + 0.55, 0, lm.z + 0.35)
    registerPickup({ type: 'almond', mesh: thermos, x: lm.x + 0.55, z: lm.z + 0.35, baseY: 0, phase: rng() * 10, taken: false, spin: true })
    const note = new THREE.Mesh(track(new THREE.PlaneGeometry(0.3, 0.42), 'geo'),
      track(new THREE.MeshStandardMaterial({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide }), 'mat'))
    note.rotation.x = -Math.PI / 2; note.rotation.z = rng() * 3; note.position.set(lm.x + 0.2, 0.02, lm.z + 0.6)
    const noteWrap = new THREE.Group(); noteWrap.add(note)
    registerPickup({ type: 'note', mesh: noteWrap, noteId: lm.noteId, x: lm.x + 0.2, z: lm.z + 0.6, baseY: 0, phase: rng() * 10, taken: false, spin: false })
  }

  // ---------- the car dump (Aquila): dead rusted vehicles ----------
  if (level.carSpots && level.carSpots.length) {
    const bodyGeo = track(new THREE.BoxGeometry(4.3, 0.62, 1.8), 'geo')
    const cabinGeo = track(new THREE.BoxGeometry(2.15, 0.55, 1.68), 'geo')
    const roofGeo = track(new THREE.BoxGeometry(2.25, 0.07, 1.74), 'geo')
    const glassGeo = track(new THREE.BoxGeometry(1.95, 0.36, 1.56), 'geo')
    const wheelGeo = track(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10), 'geo')
    const glassMat = track(new THREE.MeshStandardMaterial({ color: 0x10161a, roughness: 0.25, metalness: 0.6 }), 'mat')
    const wheelMat = track(new THREE.MeshStandardMaterial({ color: 0x191919, roughness: 0.95 }), 'mat')
    const charMat = track(new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.98, metalness: 0.1 }), 'mat')
    const paintMats = [0x5a6b72, 0x72604a, 0x4c5a4f, 0x6e3a30].map((c) =>
      track(new THREE.MeshStandardMaterial({ map: tex.rust, color: c, roughness: 0.82, metalness: 0.35 }), 'mat'))
    const oilMat = track(new THREE.MeshStandardMaterial({ color: 0x0b0c0b, transparent: true, opacity: 0.55, roughness: 0.4, depthWrite: false }), 'mat')
    const carAabbs = []
    for (let ci = 0; ci < level.carSpots.length; ci++) {
      const s = level.carSpots[ci]
      const car = new THREE.Group()
      const paint = s.burnt ? charMat : paintMats[ci % paintMats.length]
      const body = new THREE.Mesh(bodyGeo, paint)
      body.position.y = 0.66; body.castShadow = true; body.receiveShadow = true
      const cabin = new THREE.Mesh(cabinGeo, paint)
      cabin.position.set(-0.25, 1.22, 0); cabin.castShadow = true
      car.add(body, cabin)
      if (!s.burnt) {
        const roof = new THREE.Mesh(roofGeo, paint)
        roof.position.set(-0.25, 1.5, 0); roof.castShadow = true
        const glass = new THREE.Mesh(glassGeo, glassMat)
        glass.position.set(-0.25, 1.2, 0)
        car.add(roof, glass)
      }
      const wheelSlots = [[1.4, 0.82], [1.4, -0.82], [-1.4, 0.82], [-1.4, -0.82]]
      const skip = s.missingWheel ? (rng() * 4) | 0 : -1
      wheelSlots.forEach(([wx, wz], wi) => {
        if (wi === skip) return
        const w = new THREE.Mesh(wheelGeo, wheelMat)
        w.rotation.x = Math.PI / 2
        w.position.set(wx, 0.34, wz)
        w.castShadow = true
        car.add(w)
      })
      car.position.set(s.x, -s.sink, s.z)
      car.rotation.y = s.rot
      car.rotation.z = s.tilt
      group.add(car)
      // oil shadow under the wreck
      const oil = new THREE.Mesh(puddleGeo, oilMat)
      oil.rotation.x = -Math.PI / 2; oil.rotation.z = rng() * Math.PI
      oil.position.set(s.x, 0.014 + ci * 0.0004, s.z)
      oil.scale.set(1.5 + rng() * 0.9, 0.9 + rng() * 0.5, 1)
      oil.renderOrder = 1
      group.add(oil)
      const hx = Math.abs(Math.cos(s.rot)) * 2.2 + Math.abs(Math.sin(s.rot)) * 0.95
      const hz = Math.abs(Math.sin(s.rot)) * 2.2 + Math.abs(Math.cos(s.rot)) * 0.95
      colliders.push({ minX: s.x - hx, maxX: s.x + hx, minZ: s.z - hz, maxZ: s.z + hz })
      carAabbs.push({ x: s.x, z: s.z, hx, hz })
    }
    // a M.E.G. note scrawled on the lot — on the cell no wreck covers
    let noteX = null, noteZ = null, bestClear = -1
    for (let x = level.carLot.x0; x <= level.carLot.x1; x++) for (let z = level.carLot.z0; z <= level.carLot.z1; z++) {
      if (level.dist[z * level.W + x] < 0) continue
      const wx = (x + 0.5) * CELL, wz = (z + 0.5) * CELL
      const clear = Math.min(...carAabbs.map((a) => Math.max(Math.abs(wx - a.x) - a.hx, Math.abs(wz - a.z) - a.hz)))
      if (clear > bestClear) { bestClear = clear; noteX = wx; noteZ = wz }
    }
    if (noteX !== null) {
      const lotNote = new THREE.Mesh(track(new THREE.PlaneGeometry(0.3, 0.42), 'geo'),
        track(new THREE.MeshStandardMaterial({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide }), 'mat'))
      lotNote.rotation.x = -Math.PI / 2; lotNote.rotation.z = rng() * 3
      lotNote.position.set(noteX, 0.02, noteZ)
      const lotWrap = new THREE.Group(); lotWrap.add(lotNote)
      registerPickup({ type: 'note', mesh: lotWrap, noteId: 'carlot', x: noteX, z: noteZ, baseY: 0, phase: rng() * 10, taken: false, spin: false })
    }
  }

  // ---------- scattered supplies & notes ----------
  const noteMat = track(new THREE.MeshStandardMaterial({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide }), 'mat')
  const randCellPos = (minDist = 0, avoid = []) => {
    const pick = (arr) => arr[(rng() * arr.length) | 0]
    for (let t = 0; t < 60; t++) {
      const c = pick(level.reachableCells)
      if (level.dist[c.z * W + c.x] < minDist) continue
      if (avoid.some((a) => Math.abs(a.x - c.x) + Math.abs(a.z - c.z) < 3)) continue
      const cc = level.cellCenter(c.x, c.z)
      return { x: cc.x + (rng() - 0.5) * 2.6, z: cc.z + (rng() - 0.5) * 2.6, cell: c }
    }
    return null
  }
  const usedCells = []
  const addLoose = (type, x, y, z, extra = {}) => {
    let mesh
    if (type === 'almond') mesh = thermosMesh(rng)
    else if (type === 'energy') mesh = energyBarMesh()
    else if (type === 'battery') mesh = batteryMesh()
    else if (type === 'flashlight') mesh = flashlightPropMesh()
    else if (type === 'note') {
      mesh = new THREE.Group()
      const p = new THREE.Mesh(track(new THREE.PlaneGeometry(0.3, 0.42), 'geo'), noteMat)
      p.rotation.x = -Math.PI / 2; p.rotation.z = rng() * 3
      p.position.y = 0.02
      mesh.add(p)
    } else return
    mesh.position.set(x, y, z)
    mesh.rotation.y = rng() * Math.PI * 2
    registerPickup({ type, mesh, x, z, baseY: y, phase: rng() * 10, taken: false, spin: type !== 'note', ...extra })
  }
  // arrival: an off-colour pocket of notes and a courtesy bottle
  {
    const sp = level.spawnWorld
    addLoose('almond', sp.x + 1.2, 0, sp.z - 0.8)
    addLoose('note', sp.x - 0.8, 0, sp.z + 1.0, { noteId: 'arrival1' })
    addLoose('note', sp.x + 0.4, 0, sp.z + 1.6, { noteId: 'arrival2' })
    addLoose('flashlight', sp.x + 2.0, 0.05, sp.z + 1.2)
  }
  for (let i = 0; i < 10; i++) { const p = randCellPos(2, usedCells); if (p) { addLoose('almond', p.x, 0, p.z); usedCells.push(p.cell) } }
  for (let i = 0; i < 7; i++) { const p = randCellPos(3, usedCells); if (p) { addLoose('energy', p.x, 0, p.z); usedCells.push(p.cell) } }
  for (let i = 0; i < 5; i++) { const p = randCellPos(5, usedCells); if (p) { addLoose('battery', p.x, 0, p.z); usedCells.push(p.cell) } }
  const noteIds = ['meg-crate', 'corridor-camp', 'pipes-hint', 'flicker-warning']
  noteIds.forEach((id, i) => { const p = randCellPos(6 + i * 3, usedCells); if (p) { addLoose('note', p.x, 0, p.z, { noteId: id }); usedCells.push(p.cell) } })

  // ---------- volumetric cones + dust ----------
  const coneGeos = []
  for (const f of fixtures) {
    if (f.state === 'dead') continue
    if (rng() < 0.4) {
      const g = track(new THREE.CylinderGeometry(0.5, 1.6, f.emergency ? 2.4 : WALL_H - 0.14, 12, 1, true), 'geo')
      g.translate(f.x, (f.emergency ? 2.4 : WALL_H - 0.14) / 2 + 0.06, f.z)
      const n2 = g.attributes.position.count
      const tint = new Float32Array(n2 * 3)
      const c = f.zone === 'gild' ? [1.0, 0.82, 0.5] : f.zone === 'gothic' ? [0.8, 0.82, 1.0] : f.emergency ? [0.6, 1.0, 0.8] : [0.85, 0.92, 1.0]
      for (let i = 0; i < n2; i++) { tint[i * 3] = c[0]; tint[i * 3 + 1] = c[1]; tint[i * 3 + 2] = c[2] }
      g.setAttribute('aTint', new THREE.BufferAttribute(tint, 3))
      coneGeos.push(g)
    }
  }
  let coneMat = null
  if (coneGeos.length) {
    const merged = track(mergeGeometries(coneGeos), 'geo')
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
  {
    const DUST_N = 700
    const pos = new Float32Array(DUST_N * 3), seedA = new Float32Array(DUST_N)
    for (let i = 0; i < DUST_N; i++) {
      pos[i * 3] = rng() * spanX - margin; pos[i * 3 + 1] = rng() * WALL_H; pos[i * 3 + 2] = rng() * spanZ - margin
      seedA[i] = rng()
    }
    const dg = track(new THREE.BufferGeometry(), 'geo')
    dg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    dg.setAttribute('aSeed', new THREE.BufferAttribute(seedA, 1))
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

  // ---------- the Smiler (it comes out with the Flickering) ----------
  const smiler = { active: false, dist: 999, caught: false, mesh: null, life: 0, fade: 0, x: 0, z: 0 }
  {
    const smilerTex = track(smilerTexture(), 'tex')
    const mat = track(new THREE.MeshBasicMaterial({ map: smilerTex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), 'mat')
    const mesh = new THREE.Mesh(track(new THREE.PlaneGeometry(0.85, 0.85), 'geo'), mat)
    mesh.renderOrder = 9
    mesh.visible = false
    group.add(mesh)
    smiler.mesh = mesh
    smiler.mat = mat
  }

  // ---------- light pool ----------
  const poolLights = []
  for (let i = 0; i < 6; i++) {
    const L = new THREE.PointLight(0xe8f0ff, 0, 12, 1.9)
    L.position.set(-50, -10, -50)
    group.add(L)
    poolLights.push({ light: L, fixture: null })
  }
  let poolTimer = 0
  function updatePool(px, pz) {
    const scored = []
    for (const f of fixtures) {
      if (f.state === 'dead') continue
      if (flicker.active && !f.emergency) continue
      const dx = f.x - px, dz = f.z - pz
      const d2 = dx * dx + dz * dz
      if (d2 < 240) scored.push({ f, d2 })
    }
    scored.sort((a, b) => a.d2 - b.d2)
    poolLights.forEach((p, i) => {
      const s = scored[i]
      if (s) {
        p.fixture = s.f
        p.light.position.set(s.f.x, s.f.y - 0.25, s.f.z)
        p.light.color.set(s.f.emergency ? 0xffdf9a : (s.f.zone === 'gild' ? 0xffd9a0 : s.f.zone === 'gothic' ? 0xcfd4ff : 0xdfe8ff))
      } else { p.fixture = null; p.light.intensity = 0 }
    })
  }

  // ---------- Flickering ----------
  const flicker = { active: false, timer: 46 + rng() * 30, phase: 0, duration: 0, warned: false }
  const events = []

  // ---------- per-frame ----------
  const tmpColor = new THREE.Color()
  function flickerValue(f, t, blackout) {
    if (f.state === 'dead') return 0
    if (blackout && !f.emergency) return 0
    if (f.emergency && blackout) return 0.42 + 0.05 * Math.sin(t * 30 + f.phase)
    if (f.state === 'steady') return 0.96 + 0.04 * Math.sin(t * 50 + f.phase) * Math.sin(t * 3.7 + f.phase)
    const slot = Math.floor(t * 11 + f.phase * 7)
    const h = Math.abs(Math.sin(slot * 12.9898 + f.phase) * 43758.5453) % 1
    let v = 0.8 + 0.2 * Math.sin(t * 47 + f.phase * 13)
    if (h > 0.84) v = 0.06 + h * 0.2
    else if (h > 0.78) v = 0.35 + 0.3 * Math.abs(Math.sin(t * 90 + f.phase))
    return Math.max(0.04, v)
  }
  function exitProximity(px, pz) {
    const x = level.exitCross
    if (!x) return 0
    const rel = (px - exit.cx) * x.dirX + (pz - exit.cz) * x.dirZ // along outward normal
    const lat = (px - exit.cx) * x.perpX + (pz - exit.cz) * x.perpZ
    if (rel < -2 || rel > x.depth + 1 || Math.abs(lat) > x.half + 2.5) return 0
    return THREE.MathUtils.clamp(1 - Math.abs(rel - x.depth * 0.5) / (x.depth * 0.75), 0, 1)
  }
  function crossedExit(px, pz) {
    const x = level.exitCross
    if (!x) return false
    const rel = (px - exit.cx) * x.dirX + (pz - exit.cz) * x.dirZ
    const lat = (px - exit.cx) * x.perpX + (pz - exit.cz) * x.perpZ
    return rel > x.crossAt && Math.abs(lat) < x.half
  }
  function inCorridorWorld(px, pz) {
    for (const cor of level.corridors) {
      const minX = cor.x0 * CELL, maxX = (cor.x1 + 1) * CELL
      const minZ = cor.z0 * CELL, maxZ = (cor.z1 + 1) * CELL
      if (px >= minX && px <= maxX && pz >= minZ && pz <= maxZ) return true
    }
    return false
  }
  function nearestOnFixture(px, pz) {
    let best = null, bestD2 = Infinity
    for (const f of fixtures) {
      if (f.state === 'dead') continue
      if (flicker.active && !f.emergency) continue
      const dx = f.x - px, dz = f.z - pz, d2 = dx * dx + dz * dz
      if (d2 < bestD2) { bestD2 = d2; best = f }
    }
    return best ? { fixture: best, dist: Math.sqrt(bestD2) } : null
  }
  const _dir = new THREE.Vector3(), _to = new THREE.Vector3()
  function gazeIntensity(camPos, camDir) {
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
    // staring into the Smiler is worse
    if (smiler.active && smiler.mesh.visible) {
      _to.set(smiler.mesh.position.x - camPos.x, smiler.mesh.position.y - camPos.y, smiler.mesh.position.z - camPos.z)
      const dist = _to.length()
      if (dist > 0.5) {
        _to.normalize()
        const dot = _to.dot(camDir)
        if (dot > 0.9) best = Math.max(best, THREE.MathUtils.smoothstep(dot, 0.9, 0.995) * (1 - dist / 22))
      }
    }
    return best
  }

  function pointBlocked(x, z, pad = 0.55) {
    for (const c of colliders) {
      if (c.headGate || c.crouchGate) continue
      if (x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad) return true
    }
    return false
  }
  // is there a live tube nearly overhead? gates the follow shadow light —
  // during a Flickering only the emergency corridor circuit counts
  function litNear(px, pz) {
    let best = 0
    for (const f of fixtures) {
      const v = (flicker.active && !f.emergency) ? 0 : f.value
      if (v <= best) continue
      const dx = f.x - px, dz = f.z - pz
      if (dx * dx + dz * dz < 9) best = v
    }
    return best
  }
  function spawnCrateBehind(px, pz, fwd) {
    for (let t = 0; t < 10; t++) {
      const base = Math.atan2(fwd.z, fwd.x) + Math.PI + (rng() - 0.5) * 1.2
      const d = 5 + rng() * 4
      const x = px + Math.cos(base) * d
      const z = pz + Math.sin(base) * d
      if (x < CELL || z < CELL || x > worldSizeX - CELL || z > worldSizeZ - CELL) continue
      if (inCorridorWorld(x, z)) continue
      if (pointBlocked(x, z)) continue
      const rec = addCrate(x, 0, z, rng() * Math.PI * 2)
      rec.dynamic = true
      rec.born = 0
      return rec
    }
    return null
  }

  function updateSmiler(dt, t, px, pz, opts) {
    const s = smiler
    if (!s.active) return
    s.life += dt
    const mesh = s.mesh
    if (flicker.active) {
      const safe = inCorridorWorld(px, pz)
      const dx = px - s.x, dz = pz - s.z
      const d = Math.hypot(dx, dz) || 1
      s.dist = d
      // it hunts the light you carry; it will not follow into the corridors
      let sp = 0
      if (!safe) {
        if (opts && opts.flashlightOn) sp = 1.55
        else sp = (opts && opts.sprinting ? 0.9 : 0.45)
      }
      if (sp > 0 && d > 1.1) {
        s.x += (dx / d) * sp * dt
        s.z += (dz / d) * sp * dt
      }
      mesh.position.set(s.x, 1.62 + Math.sin(t * 2.2) * 0.06, s.z)
      mesh.rotation.y = Math.atan2(px - s.x, pz - s.z)
      s.mat.opacity = Math.min(1, s.life * 1.5) * (0.75 + 0.25 * Math.sin(t * 13))
      if (d < 1.35 && !s.caught) {
        s.caught = true
        events.push('smilerCaught')
      }
    } else {
      s.fade += dt
      s.mat.opacity = Math.max(0, 0.9 - s.fade * 1.4)
      if (s.fade > 0.8) s.active = false
    }
    mesh.visible = s.active && s.mat.opacity > 0.02
  }

  function update(dt, t, px, pz, camPos, opts = {}) {
    // Flickering scheduler
    if (!flicker.active) {
      flicker.timer -= dt
      if (flicker.timer <= 0) {
        flicker.active = true
        flicker.duration = 11 + rng() * 9
        flicker.phase = t
        events.push('flickerStart')
        if (rng() < 0.85) {
          // place the Smiler somewhere ahead-ish, in the halls, out of sight
          const ang = (opts && opts.camYaw !== undefined ? opts.camYaw : 0) + (rng() - 0.5) * 3.4
          for (let tr = 0; tr < 10; tr++) {
            const d = 11 + rng() * 8
            const x = px + Math.cos(ang) * d, z = pz + Math.sin(ang) * d
            if (x < CELL || z < CELL || x > worldSizeX - CELL || z > worldSizeZ - CELL) continue
            if (inCorridorWorld(x, z) || pointBlocked(x, z)) continue
            smiler.x = x; smiler.z = z
            smiler.active = true; smiler.caught = false; smiler.life = 0; smiler.fade = 0; smiler.dist = 999
            break
          }
        }
      }
    } else {
      flicker.duration -= dt
      if (flicker.duration <= 0) {
        flicker.active = false
        flicker.timer = 55 + rng() * 45
        events.push('flickerEnd')
        if (rng() < 0.75) {
          const cy = opts.camYaw || 0
          spawnCrateBehind(px, pz, (opts.fwd && (opts.fwd.x || opts.fwd.z)) ? opts.fwd : { x: -Math.sin(cy), z: -Math.cos(cy) })
        }
      }
    }
    // fixtures
    let colorDirty = false
    for (const f of fixtures) {
      const v = flickerValue(f, t, flicker.active)
      f.value = v
      if (f.emergency) {
        tmpColor.copy(f.base).multiplyScalar(0.25 + v * 0.9)
        tubeInst.setColorAt(f.tubeIdx[0], tmpColor)
        tubeInst.setColorAt(f.tubeIdx[1], tmpColor)
        colorDirty = true
      } else if (f.state === 'flicker' || flicker.active || (f.state === 'steady' && Math.random() < 0.02)) {
        tmpColor.copy(f.base).multiplyScalar(0.12 + v * 1.05)
        if (f.state === 'dead' || (flicker.active && !f.emergency)) tmpColor.copy(deadCol)
        tubeInst.setColorAt(f.tubeIdx[0], tmpColor)
        tubeInst.setColorAt(f.tubeIdx[1], tmpColor)
        colorDirty = true
      }
    }
    if (colorDirty && tubeInst.instanceColor) tubeInst.instanceColor.needsUpdate = true
    for (const dl of doorLights) dl.light.intensity = dl.base * (flicker.active ? 1.5 : 1.0)
    // light pool
    poolTimer -= dt
    if (poolTimer <= 0) { poolTimer = 0.15; updatePool(px, pz) }
    for (const p of poolLights) {
      if (p.fixture) p.light.intensity = (flicker.active && !p.fixture.emergency ? 0 : 8.0 * p.fixture.value)
    }
    // cones + dust
    if (coneMat) {
      coneMat.uniforms.uTime.value = t
      coneMat.uniforms.uIntensity.value = 0.06 + 0.014 * Math.sin(t * 7.3)
    }
    const dustMat = group.userData.dustMat
    if (dustMat && camPos) {
      dustMat.uniforms.uTime.value = t
      dustMat.uniforms.uCamPos.value.copy(camPos)
    }
    // puddle ripple drift
    tex.ripple.offset.set((t * 0.006) % 1, (t * 0.004) % 1)
    // exit dread
    if (exitWallUniforms) {
      const prox = exitProximity(px, pz)
      exitWallUniforms.uTime.value = t
      exitWallUniforms.uNear.value = prox
      if (exitLight) exitLight.intensity = 2.2 + prox * 6 * (0.6 + 0.4 * Math.abs(Math.sin(t * 2.3)))
      group.userData.exitProximity = prox
    }
    // landmark cloth sway
    for (const lm of landmarks) {
      lm.cloth.rotation.y += Math.sin(t * 0.7 + lm.phase) * dt * 0.35
      lm.cloth.rotation.z = Math.sin(t * 1.3 + lm.phase) * 0.08
    }
    // crates: bob ring, open lids, vanish when unobserved
    ringMat.opacity = 0.26 + 0.12 * Math.sin(t * 2.6)
    for (const pk of pickups) {
      if (pk.taken) continue
      if (pk.spin) pk.mesh.rotation.y += dt * 0.9
      if (pk.type !== 'note') pk.mesh.position.y = pk.baseY + Math.sin(t * 2 + pk.phase) * 0.02
      if (pk.type === 'crate' && pk.opened && pk.mesh.userData.lidPivot) {
        const lp = pk.mesh.userData.lidPivot
        lp.rotation.x = Math.min(1.9, lp.rotation.x + dt * 4.5)
        pk.ring.visible = false
      }
    }
    for (const c of crates) {
      if (c.taken || c.opened) continue
      c.born += dt
      // "crates can disappear once not looked at" — despawn unless recently seen & near
      if (c.dynamic || c.born > 30) {
        const dx = c.x - px, dz = c.z - pz
        const d2 = dx * dx + dz * dz
        let seen = false
        if (d2 < 26 * 26 && camPos && opts.camDir) {
          _to.set(c.x - camPos.x, 0.3 - camPos.y, c.z - camPos.z).normalize()
          seen = _to.dot(opts.camDir) > 0.25
        }
        if (seen) c.seen = 0
        else c.seen += dt
        if (c.seen > 9) {
          c.taken = true
          c.mesh.visible = false
          c.ring.visible = false
          events.push('crateVanish')
        }
      }
    }
    updateSmiler(dt, t, px, pz, opts)
  }

  // initial tube colours
  for (const f of fixtures) {
    tmpColor.copy(f.state === 'dead' ? deadCol : f.base).multiplyScalar(f.state === 'dead' ? 1 : 1.05)
    tubeInst.setColorAt(f.tubeIdx[0], tmpColor)
    tubeInst.setColorAt(f.tubeIdx[1], tmpColor)
  }
  if (tubeInst.instanceColor) tubeInst.instanceColor.needsUpdate = true
  updatePool(level.spawnWorld.x, level.spawnWorld.z)

  function dispose() {
    for (const g of disposables.geo) g.dispose()
    for (const m of disposables.mat) m.dispose()
    for (const t of disposables.tex) t.dispose()
    tubeMat.dispose()
    bulbMat.dispose()
    group.traverse((o) => {
      if (o.isInstancedMesh) { o.dispose() }
    })
  }

  // ---------- Level 154 entry: a symbol door at the end of a corridor ----------
  // Wikidot: follow the colored fluorescent lights through Level 1's corridors
  // to a door painted with a symbol; entering it transports you to Level 154.
  const l154Uses = []
  {
    const inCarLot = (x, z) => level.carLot && x >= level.carLot.x0 && x <= level.carLot.x1 && z >= level.carLot.z0 && z <= level.carLot.z1
    const cand = level.reachableCells.filter((c) =>
      level.dist[c.z * W + c.x] > 16 && !level.inCorridorRect(c.x, c.z) && !inCarLot(c.x, c.z) &&
      !(level.exit && c.x === level.exit.cell.x && c.z === level.exit.cell.z))
    cand.sort((a, b) => level.dist[b.z * W + b.x] - level.dist[a.z * W + a.x])
    const cell = cand[0]
    if (cell) {
      let side = null
      if (level.hWall[cell.x][cell.z]) side = 'N'
      else if (level.hWall[cell.x][cell.z + 1]) side = 'S'
      else if (level.vWall[cell.x][cell.z]) side = 'W'
      else if (level.vWall[cell.x + 1][cell.z]) side = 'E'
      if (side) {
        const dc = level.cellCenter(cell.x, cell.z)
        let dx = dc.x, dz = dc.z, nx = 0, nz = 0, ry = 0
        if (side === 'N') { dz = cell.z * CELL; nz = 1; ry = 0 }
        else if (side === 'S') { dz = (cell.z + 1) * CELL; nz = -1; ry = Math.PI }
        else if (side === 'W') { dx = cell.x * CELL; nx = 1; ry = Math.PI / 2 }
        else { dx = (cell.x + 1) * CELL; nx = -1; ry = -Math.PI / 2 }
        const doorColor = 0x6fb7ff // the light-blue "line" door
        const doorMat = track(new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.6, metalness: 0.3, emissive: doorColor, emissiveIntensity: 0.3 }), 'mat')
        const panel = new THREE.Mesh(track(new THREE.BoxGeometry(1.3, 2.3, 0.12), 'geo'), doorMat)
        panel.position.set(dx + nx * 0.12, 1.15, dz + nz * 0.12)
        panel.rotation.y = ry
        panel.userData.use = { kind: 'l154', prompt: 'Enter the Laser Game', range: 2.8 }
        group.add(panel); l154Uses.push(panel)
        // colored frame around the doorway so the 154 door stands out
        const frameMat = track(new THREE.MeshStandardMaterial({ color: doorColor, emissive: doorColor, emissiveIntensity: 0.45, roughness: 0.5 }), 'mat')
        const horiz = (side === 'N' || side === 'S')
        const addFrame = (cx, cy, cz, sx, sy, sz) => { const m = new THREE.Mesh(track(new THREE.BoxGeometry(sx, sy, sz), 'geo'), frameMat); m.position.set(cx, cy, cz); group.add(m) }
        if (horiz) {
          addFrame(dx + nx * 0.12, WALL_H - 0.18, dz + nz * 0.12, 1.9, 0.36, 0.55)
          addFrame(dx + nx * 0.12 - 0.95, WALL_H / 2, dz + nz * 0.12, 0.36, WALL_H, 0.55)
          addFrame(dx + nx * 0.12 + 0.95, WALL_H / 2, dz + nz * 0.12, 0.36, WALL_H, 0.55)
        } else {
          addFrame(dx + nx * 0.12, WALL_H - 0.18, dz + nz * 0.12, 0.55, 0.36, 1.9)
          addFrame(dx + nx * 0.12, WALL_H / 2, dz + nz * 0.12 - 0.95, 0.55, WALL_H, 0.36)
          addFrame(dx + nx * 0.12, WALL_H / 2, dz + nz * 0.12 + 0.95, 0.55, WALL_H, 0.36)
        }
        const dl = new THREE.PointLight(doorColor, 2.0, 8, 1.8)
        dl.position.set(dc.x, 2.0, dc.z); group.add(dl)
        const sym = new THREE.Mesh(track(new THREE.PlaneGeometry(0.95, 0.95), 'geo'),
          track(new THREE.MeshBasicMaterial({ map: track(symbolTexture('line', doorColor), 'tex') }), 'mat'))
        sym.position.set(dx + nx * 0.22, 1.6, dz + nz * 0.22)
        sym.rotation.y = Math.atan2(nx, nz)
        group.add(sym)
      }
    }
  }
  const interact = (rec) => { if (rec.kind === 'l154') events.push('toLevel154') }

  return {
    group, colliders, fixtures, pickups, crates, figure: null, smiler,
    flicker, events, landmarks, uses: l154Uses, interact, canReach: () => true,
    exit, exitPlane: group.userData.exitPlane || null,
    exitPush: level.exitCross ? { x: level.exitCross.dirX, z: level.exitCross.dirZ } : null,
    update, nearestOnFixture, gazeIntensity, litNear,
    inSafe: inCorridorWorld, crossedExit,
    exitProximity: (px, pz) => group.userData.exitProximity || 0,
    spawnCrateBehind, dispose,
    tex
  }
}

export { buildLevel1 as buildWorld }
