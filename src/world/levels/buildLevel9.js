import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ROAD, WORLD, AVENUE_X, EXIT_Z, FOG_SPAWN, LOT, NB, PITCH } from './level9.js'
import { mulberry32 } from './level0.js'
import { thermosMesh, energyBarMesh, batteryMesh } from '../props/propBuilders.js'

// Builds Level 9 "The Suburbs": the grid, the houses with their dead lights
// and their dark windows, the dead street lamps, the arrow signs leading north,
// and the mist patches that are where the Mangled comes from.
//
// You arrive at the front door of the arrival house, having stepped out of a
// dark oak door in Level 5. Nothing in this level has power. The streets are
// wet because it rained once and stopped. What you can see, you see with the
// torch — and what you cannot see is mostly lampposts.
//
// The rule of the level: the mist is the danger. Standing in a patch builds
// `inFog`; at FOG_SPAWN seconds the Mangled has a shape, closes, and touches
// you — a sanity cost and a shove, never a death. A lit porch, a lit lamp, or
// any house interior is a place the mist does not follow you into.
//
// The way out is the avenue: follow the arrow boards north, past the last
// intersection, until the road leaves the grid. Consequences (sanity, toasts,
// sound) belong to main.js via `events` and `playerEffect`.

const _col = new THREE.Color()
const _m4 = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _v = new THREE.Vector3()
const _s = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)

const GREY = 0x2a2c2b

export function buildLevel9(level, tex) {
  const group = new THREE.Group()
  group.name = 'level9'
  const colliders = [], fixtures = [], pickups = [], uses = [], events = []
  const playerEffect = { sanity: 0, slow: 1, inFog: 0 }
  const disposables = { geo: [], mat: [], tex: [] }
  const track = (o, k) => { disposables[k].push(o); return o }
  const std = (o) => track(new THREE.MeshStandardMaterial(o), 'mat')
  const stdVC = (o) => std({ vertexColors: true, ...o })
  const basic = (o) => track(new THREE.MeshBasicMaterial(o), 'mat')
  const rng = level.rng
  const { houses, lots, lamps, signs, puddles, leaves, fog, hydrants, roads, blocks } = level

  // ============================ merged bins ============================
  const bins = new Map()
  function bin(name, mat, opt = {}) {
    let b = bins.get(name)
    if (!b) { b = { mat, geos: [], cast: true, receive: true, ...opt }; bins.set(name, b) }
    return b
  }
  bin('asphalt', stdVC({ map: tex.highwayAsphalt.map, bumpMap: tex.highwayAsphalt.bump, bumpScale: 0.55, roughness: 0.82, metalness: 0.06 }), { cast: false })
  bin('wet', stdVC({ map: tex.highwayAsphalt.map, roughness: 0.05, metalness: 0.66, color: 0x6b737a, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { cast: false })
  bin('walk', stdVC({ map: tex.sidewalk.map, bumpMap: tex.sidewalk.bump, bumpScale: 0.3, roughness: 0.9, metalness: 0.02 }), { cast: false })
  bin('kerb', stdVC({ map: tex.concrete.map, bumpMap: tex.concrete.bump, bumpScale: 0.3, roughness: 0.94, metalness: 0.02 }), { cast: false })
  bin('lawn', stdVC({ map: tex.lawn.map, roughness: 1, metalness: 0 }), { cast: false })
  bin('siding', stdVC({ map: tex.siding.map, bumpMap: tex.siding.bump, bumpScale: 0.28, roughness: 0.88, metalness: 0.02 }))
  bin('roof', stdVC({ map: tex.shingle.map, roughness: 0.95, metalness: 0.03 }))
  bin('trim', stdVC({ roughness: 0.62, metalness: 0.04 }))
  bin('wood', stdVC({ map: tex.hotelWood, roughness: 0.82, metalness: 0.03 }))
  bin('metal', stdVC({ map: tex.rust, roughness: 0.48, metalness: 0.72 }))
  bin('foliage', stdVC({ map: tex.lawn.map, roughness: 1, metalness: 0 }), { cast: true })
  bin('glass', stdVC({ color: 0x05070a, roughness: 0.12, metalness: 0.55, transparent: true, opacity: 0.74 }), { cast: false })
  bin('paper', stdVC({ map: tex.paper, roughness: 0.92, metalness: 0, side: THREE.DoubleSide }), { cast: false })
  bin('emit', basic({ vertexColors: true, toneMapped: false }), { cast: false, receive: false })
  bin('glow', basic({ map: tex.glowSpot, vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), { cast: false, receive: false })
  bin('sign', stdVC({ map: tex.streetSigns, roughness: 0.7, metalness: 0.2, side: THREE.DoubleSide }), { cast: false })
  // Trees: bark is a matte near-black at midnight; the canopy is faceted so the
  // silhouette reads against the sky the way a tree does in a photograph.
  bin('bark', stdVC({ roughness: 0.96, metalness: 0 }), { cast: true })
  bin('canopy', stdVC({ roughness: 1, metalness: 0, flatShading: true }), { cast: true })
  bin('soil', stdVC({ map: tex.lawn.map, roughness: 1, metalness: 0 }), { cast: false })
  bin('wire', stdVC({ roughness: 0.7, metalness: 0.4 }), { cast: false })

  function indexize(geo) {
    if (!geo.index) geo.setIndex(Array.from({ length: geo.attributes.position.count }, (_, i) => i))
    return geo
  }
  function push(name, geo, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    indexize(geo)
    if (rx) geo.rotateX(rx)
    if (rz) geo.rotateZ(rz)
    if (ry) geo.rotateY(ry)
    geo.translate(x, y, z)
    bins.get(name).geos.push(geo)
    return geo
  }
  function tintRGB(geo, r, g, b) {
    const n = geo.attributes.position.count
    const a = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { a[i * 3] = r; a[i * 3 + 1] = g; a[i * 3 + 2] = b }
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3))
    return geo
  }
  const tint = (geo, hex) => { _col.set(hex); return tintRGB(geo, _col.r, _col.g, _col.b) }
  // Box with UVs measured in world metres, per face (see buildLevel69.js).
  function bgeo(w, h, d, uvPer = 2.4) {
    const g = new THREE.BoxGeometry(w, h, d)
    const uv = g.attributes.uv
    const faceDims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]
    for (let f = 0; f < 6; f++) {
      const [su, sv] = faceDims[f]
      for (let i = 0; i < 4; i++) {
        const k = f * 4 + i
        uv.setXY(k, uv.getX(k) * su / uvPer, uv.getY(k) * sv / uvPer)
      }
    }
    return g
  }
  function box(name, hex, w, h, d, x = 0, y = 0, z = 0, ry = 0, uvPer = 2.4) {
    return push(name, tint(bgeo(w, h, d, uvPer), hex), x, y, z, ry)
  }
  // Cylinder whose radii are (bottom, top), like the rest of the project.
  function cyl(name, hex, r, r2, len, x = 0, y = 0, z = 0, axis = 'y', seg = 8) {
    const g = new THREE.CylinderGeometry(r2, r, len, seg, 1)
    if (axis === 'x') g.rotateZ(Math.PI / 2)
    else if (axis === 'z') g.rotateX(Math.PI / 2)
    return push(name, tint(g, hex), x, y, z)
  }
  // Horizontal quad (ground decals, light pools, mist).
  function quad(name, hex, w, d, x, y, z, ry = 0) {
    const g = new THREE.PlaneGeometry(w, d)
    g.rotateX(-Math.PI / 2)
    return push(name, tint(g, hex), x, y, z, ry)
  }
  // Vertical quad, facing `ry` — the only kind of glow you can see from below.
  function vquad(name, hex, w, h, x, y, z, ry = 0) {
    const g = new THREE.PlaneGeometry(w, h)
    return push(name, tint(g, hex), x, y, z, ry)
  }

  // ============================ tree kit ============================
  // A tree is a trunk plus a recursive spread of tapered limbs, then (for the
  // ones still holding leaves) a few faceted blobs sitting inside the crown.
  // Everything lands in the merged bark/canopy bins, so 150 trees cost nothing.
  const BARK_HEX = [0x2a2622, 0x241f1c, 0x322b24, 0x1e1b18]
  const LEAF_HEX = [0x1e2a1a, 0x22301d, 0x18231a, 0x26321f, 0x1a2418]
  const TAU = Math.PI * 2
  const _mtx = new THREE.Matrix4()
  const _mcy = new THREE.Matrix4()
  function limbTo(list, m, len, r0, r1, seg, hex) {
    const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true)
    g.translate(0, len / 2, 0)
    g.applyMatrix4(m)
    tint(g, hex)
    list.push(g)
  }
  // Branch budget: a tree is a silhouette at midnight, not a botanical model.
  // Six radial segments at the trunk tapering to three at the twigs keeps ~175
  // trees under 30k triangles while still reading as a crown against the sky.
  function growTree(list, m, len, r, depth, rnd, hex, maxDepth) {
    limbTo(list, m, len, r, r * 0.58, Math.max(3, 6 - depth), hex)
    if (depth >= maxDepth || len < 0.3) return
    const n = depth === 0 ? 3 + ((rnd() * 1.6) | 0) : rnd() < 0.62 ? 2 : 3
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rnd() * 1.1
      const tilt = 0.42 + rnd() * 0.62
      const child = m.clone()
        .multiply(_mtx.makeTranslation(0, len * (0.72 + rnd() * 0.26), 0))
        .multiply(_mcy.makeRotationY(a))
        .multiply(new THREE.Matrix4().makeRotationZ(tilt))
      growTree(list, child, len * (0.58 + rnd() * 0.18), r * 0.6, depth + 1, rnd, hex, maxDepth)
    }
  }
  function buildTree(tr) {
    const rnd = mulberry32(((tr.seed * 8191) | 0) ^ (level.seed || 1))
    const barkHex = BARK_HEX[(rnd() * BARK_HEX.length) | 0]
    const barkList = []
    const base = new THREE.Matrix4()
      .makeRotationY(rnd() * TAU)
      .multiply(new THREE.Matrix4().makeRotationZ(tr.lean || 0))
      .setPosition(tr.x, 0, tr.z)
    const trunkLen = tr.h * (tr.kind === 'pine' ? 0.34 : 0.42)
    const trunkR = 0.13 + tr.h * 0.016
    if (tr.kind === 'pine') {
      limbTo(barkList, base, tr.h * 0.92, trunkR, trunkR * 0.35, 6, barkHex)
      const n = 4
      for (let i = 0; i < n; i++) {
        const y = tr.h * (0.24 + i * 0.19)
        const rr = tr.spread * (1.05 - i * 0.2)
        const hh = tr.h * 0.34
        const g = new THREE.ConeGeometry(rr, hh, 8, 1)
        g.translate(tr.x, y + hh * 0.35, tr.z)
        tint(g, LEAF_HEX[(i + 1) % LEAF_HEX.length])
        bins.get('canopy').geos.push(indexize(g))
      }
    } else {
      growTree(barkList, base, trunkLen, trunkR, 0, rnd, barkHex, 3)
      if (tr.kind !== 'bare') {
        // leaf mass: a handful of faceted blobs inside the crown
        const blobs = 4 + ((rnd() * 3) | 0)
        for (let i = 0; i < blobs; i++) {
          const a = rnd() * TAU, rr = rnd() * tr.spread * 0.55
          const bx = tr.x + Math.cos(a) * rr, bz = tr.z + Math.sin(a) * rr
          const by = tr.h * (0.58 + rnd() * 0.34)
          const rad = tr.spread * (0.42 + rnd() * 0.34)
          const g = new THREE.IcosahedronGeometry(rad, 0)
          g.scale(1, 0.78, 1)
          g.translate(bx, by, bz)
          tint(g, LEAF_HEX[(rnd() * LEAF_HEX.length) | 0])
          bins.get('canopy').geos.push(indexize(g))
        }
      } else {
        // a dead one: a couple of snapped stubs, nothing else
        for (let i = 0; i < 3; i++) {
          const a = rnd() * TAU
          const g = new THREE.CylinderGeometry(0.02, 0.06, tr.h * 0.22, 3, 1)
          g.rotateZ(0.9 + rnd() * 0.5)
          g.rotateY(a)
          g.translate(tr.x + Math.cos(a) * 0.18, tr.h * (0.4 + rnd() * 0.35), tr.z + Math.sin(a) * 0.18)
          tint(g, barkHex)
          barkList.push(g)
        }
      }
    }
    for (const g of barkList) { indexize(g); bins.get('bark').geos.push(g) }
    // the trunk is a wall you walk into, not through
    colliders.push({ minX: tr.x - 0.26, maxX: tr.x + 0.26, minZ: tr.z - 0.26, maxZ: tr.z + 0.26 })
    // a pit in the sidewalk for the street trees, a patch of bare earth for the rest
    if (tr.pit) {
      box('soil', 0x2b2a22, 1.5, 0.06, 1.5, tr.x, 0.115, tr.z, 0, 1.2)
      box('kerb', 0x6e6c64, 1.66, 0.14, 0.1, tr.x, 0.1, tr.z - 0.78)
      box('kerb', 0x6e6c64, 1.66, 0.14, 0.1, tr.x, 0.1, tr.z + 0.78)
      box('kerb', 0x6e6c64, 0.1, 0.14, 1.66, tr.x - 0.78, 0.1, tr.z)
      box('kerb', 0x6e6c64, 0.1, 0.14, 1.66, tr.x + 0.78, 0.1, tr.z)
    } else {
      quad('soil', 0x2a2921, tr.spread * 0.9, tr.spread * 0.8, tr.x, 0.125, tr.z, rnd() * TAU)
    }
  }

  const useBox = track(new THREE.BoxGeometry(1, 1, 1), 'geo')
  const useMat = basic({ color: 0xffffff })
  function addUse(rec, x, y, z, w = 1, h = 1, d = 1) {
    const m = new THREE.Mesh(useBox, useMat)
    m.visible = false
    m.scale.set(w, h, d)
    m.position.set(x, y, z)
    m.userData.use = rec
    group.add(m)
    uses.push(m)
    return rec
  }

  // ============================ the ground ============================
  // One lawn slab carries the whole level; the roads and sidewalks sit on it.
  box('lawn', 0x5a6152, WORLD + 90, 0.3, WORLD + 90, WORLD / 2, -0.17, WORLD / 2, 0, 3)
  // the fields past the last sidewalk (flavour: stepping off is Level 10)
  box('lawn', 0x545a4a, 40, 0.24, WORLD + 90, WORLD + 22, -0.1, WORLD / 2, 0, 3)

  for (const r of roads) {
    if (r.axis === 'z') box('asphalt', 0x5d6062, ROAD, 0.16, WORLD + 60, r.centre, -0.06, WORLD / 2, 0, 3.2)
    else box('asphalt', 0x5d6062, WORLD + 60, 0.16, ROAD, WORLD / 2, -0.066, r.centre, 0, 3.2)
  }
  for (const b of blocks) {
    const innerX0 = b.x0 + level.SIDEWALK, innerX1 = b.x1 - level.SIDEWALK
    const innerZ0 = b.z0 + level.SIDEWALK, innerZ1 = b.z1 - level.SIDEWALK
    const sw = level.SIDEWALK
    // stone strips on all four edges
    box('walk', 0x8c8b84, b.x1 - b.x0, 0.16, sw, (b.x0 + b.x1) / 2, 0.02, b.z0 + sw / 2, 0, 2)
    box('walk', 0x8c8b84, b.x1 - b.x0, 0.16, sw, (b.x0 + b.x1) / 2, 0.02, b.z1 - sw / 2, 0, 2)
    box('walk', 0x8c8b84, sw, 0.16, innerZ1 - innerZ0, b.x0 + sw / 2, 0.02, (innerZ0 + innerZ1) / 2, 0, 2)
    box('walk', 0x8c8b84, sw, 0.16, innerZ1 - innerZ0, b.x1 - sw / 2, 0.02, (innerZ0 + innerZ1) / 2, 0, 2)
    // the block's own lawn, a touch brighter than the verge
    box('lawn', 0x646b58, innerX1 - innerX0, 0.1, innerZ1 - innerZ0, (innerX0 + innerX1) / 2, 0.06, (innerZ0 + innerZ1) / 2, 0, 3)
  }

  // Kerb faces and the gutter line: a wet street needs an edge, and the edge is
  // what the water and the leaves collect against.
  for (const r of roads) {
    for (const s2 of [-1, 1]) {
      const off = ROAD / 2 + 0.09
      for (let k = 0; k < NB; k++) {
        const z0 = k * PITCH + ROAD, z1 = (k + 1) * PITCH
        const mid = (z0 + z1) / 2, len = z1 - z0
        if (r.axis === 'z') {
          box('kerb', 0x8b8981, 0.18, 0.2, len, r.centre + s2 * off, 0.02, mid)
          box('wet', 0x596066, 0.5, 0.02, len, r.centre + s2 * (ROAD / 2 - 0.3), 0.038, mid)
        } else {
          box('kerb', 0x8b8981, len, 0.2, 0.18, mid, 0.02, r.centre + s2 * off)
          box('wet', 0x596066, len, 0.02, 0.5, mid, 0.038, r.centre + s2 * (ROAD / 2 - 0.3))
        }
      }
    }
  }

  // ============================ the sky ============================
  // A dome that follows the player: deep overcast overhead, the faintest
  // light-pollution band on the horizon where the subdivision keeps going.
  const sky = (() => {
    const geo = track(new THREE.SphereGeometry(118, 20, 12), 'geo')
    const pos = geo.attributes.position
    const cols = new Float32Array(pos.count * 3)
    const zenith = new THREE.Color(0x04070b)
    const horizon = new THREE.Color(0x131e20)
    const glow = new THREE.Color(0x1d2521)
    const c = new THREE.Color()
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 118
      if (y <= 0) c.copy(horizon).lerp(glow, Math.min(1, -y * 3))
      else {
        c.copy(horizon).lerp(glow, Math.max(0, 1 - y * 8) * 0.55)
        c.lerp(zenith, Math.min(1, y * 2.6))
      }
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3))
    const m = new THREE.Mesh(geo, basic({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }))
    m.renderOrder = -1
    m.frustumCulled = false
    group.add(m)
    return m
  })()

  // ============================ houses ============================
  function houseFrame(h) { return { h, yaw: h.yaw, cx: h.cx, cz: h.cz } }
  function localPush(name, geo, f) { // geo already in house-local space
    indexize(geo)
    geo.rotateY(f.yaw)
    geo.translate(f.cx, 0, f.cz)
    bins.get(name).geos.push(geo)
    return geo
  }
  function lbox(name, hex, sx, sy, sz, px, py, pz, f, uvPer = 2.4) {
    const g = tint(bgeo(sx, sy, sz, uvPer), hex)
    g.translate(px, py, pz)
    return localPush(name, g, f)
  }
  function lcollide(sx, sz, px, pz, f) {
    // local rect → world AABB (all houses are cardinal, so this is exact)
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw)
    const pts = [[px - sx / 2, pz - sz / 2], [px + sx / 2, pz - sz / 2], [px + sx / 2, pz + sz / 2], [px - sx / 2, pz + sz / 2]]
      .map(([x, z]) => [x * c + z * s + f.cx, -x * s + z * c + f.cz])
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1])
    colliders.push({ minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) })
  }
  // Gable prism, ridge running along local x. Apex at y = rise, eaves at y = 0.
  function gableGeo(w, d, rise, hex) {
    const hw = w / 2, hd = d / 2
    const pos = [], uvs = []
    const quad = (a, b, c, e, uScale) => {
      // a,b,c,e in CCW order seen from outside
      for (const v of [a, b, c, a, c, e]) { pos.push(v[0], v[1], v[2]); uvs.push(v[0] / uScale + v[2] / uScale, v[1] / (uScale * 0.5)) }
    }
    quad([-hw, 0, hd], [hw, 0, hd], [hw, rise, 0], [-hw, rise, 0], 1.6)   // south slope
    quad([hw, 0, -hd], [-hw, 0, -hd], [-hw, rise, 0], [hw, rise, 0], 1.6) // north slope
    for (const s of [-1, 1]) { // gable ends
      pos.push(s * hw, 0, hd, s * hw, 0, -hd, s * hw, rise, 0)
      uvs.push(0, 0, 1, 0, 0.5, 1)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    g.computeVertexNormals()
    return tint(g, hex)
  }

  const WIN = { w: 1.02, h: 1.24 }
  function windowAt(f, h, face, t, y, w = WIN.w, hh = WIN.h) {
    // frame + dark glass, mounted on the outside face of the wall
    const glass = new THREE.PlaneGeometry(w, hh)
    let px = 0, pz = 0, ry = 0
    if (face === 'front') { px = t; pz = h.d / 2 + 0.02; ry = 0 }
    else if (face === 'left') { px = -h.w / 2 - 0.02; pz = t; ry = -Math.PI / 2 }
    else { px = h.w / 2 + 0.02; pz = t; ry = Math.PI / 2 }
    const gg = tint(glass, 0x0a0d12)
    // rotate ABOUT ITS OWN ORIGIN first, then move it into place: rotating after
    // the translate swings the pane around the house centre and leaves the side
    // windows floating out in the yard
    gg.rotateY(ry); gg.translate(px, y, pz)
    localPush('glass', gg, f)
    // frame: four thin bars
    const bar = 0.09
    const bars = [
      [w + bar * 2, bar, t, y + hh / 2 + bar / 2],
      [w + bar * 2, bar, t, y - hh / 2 - bar / 2],
      [bar, hh, t - w / 2 - bar / 2, y],
      [bar, hh, t + w / 2 + bar / 2, y]
    ]
    for (const [bw, bh, bt, by] of bars) {
      if (face === 'front') lbox('trim', h.trimHex, bw, bh, 0.1, bt, by, h.d / 2 + 0.04, f)
      else {
        const sx = face === 'left' ? -1 : 1
        lbox('trim', h.trimHex, 0.1, bh, bw, sx * (h.w / 2 + 0.04), by, bt, f)
      }
    }
    // a sill
    if (face === 'front') lbox('trim', h.trimHex, w + 0.24, 0.07, 0.16, t, y - hh / 2 - 0.09, h.d / 2 + 0.06, f)
  }

  function buildHouse(h) {
    const f = houseFrame(h)
    const w = h.w, d = h.d, hh = h.h
    const wallT = 0.24
    // foundation + floor: the skirt tops out under the floorboards, not through
    // them, or you stand in the house looking at your own knees
    lbox('kerb', 0x83827a, w + 0.5, 0.24, d + 0.5, 0, 0.12, 0, f)
    // ---- shell ----
    lbox('siding', h.paint, w, hh, wallT, 0, hh / 2, -d / 2 + wallT / 2, f)                 // back
    lbox('siding', h.paint, wallT, hh, d - wallT * 2, -w / 2 + wallT / 2, hh / 2, 0, f)    // left
    lbox('siding', h.paint, wallT, hh, d - wallT * 2, w / 2 - wallT / 2, hh / 2, 0, f)     // right
    const doorX = h.doorT, doorHalf = h.doorW / 2
    if (h.enterable) {
      const lw = (doorX - doorHalf) - (-w / 2)
      const rw = (w / 2) - (doorX + doorHalf)
      if (lw > 0.1) lbox('siding', h.paint, lw, hh, wallT, -w / 2 + lw / 2, hh / 2, d / 2 - wallT / 2, f)
      if (rw > 0.1) lbox('siding', h.paint, rw, hh, wallT, w / 2 - rw / 2, hh / 2, d / 2 - wallT / 2, f)
      const lintel = hh - 2.1
      if (lintel > 0.05) lbox('siding', h.paint, doorHalf * 2, lintel, wallT, doorX, 2.1 + lintel / 2, d / 2 - wallT / 2, f)
      // interior floor + ceiling so the room reads as a room from the street
      lbox('wood', 0x2a2018, w - wallT * 2, 0.08, d - wallT * 2, 0, 0.26, 0, f, 1.6)
      lbox('trim', 0xd8d4c6, w - wallT * 2, 0.08, d - wallT * 2, 0, hh - 0.1, 0, f)
    } else {
      lbox('siding', h.paint, w, hh, wallT, 0, hh / 2, d / 2 - wallT / 2, f)
    }
    // colliders: four walls, split at the doorway when it is open
    lcollide(w, wallT, 0, -d / 2 + wallT / 2, f)
    lcollide(wallT, d, -w / 2 + wallT / 2, 0, f)
    lcollide(wallT, d, w / 2 - wallT / 2, 0, f)
    if (h.enterable) {
      const lw = (doorX - doorHalf) - (-w / 2), rw = (w / 2) - (doorX + doorHalf)
      if (lw > 0.1) lcollide(lw, wallT, -w / 2 + lw / 2, d / 2 - wallT / 2, f)
      if (rw > 0.1) lcollide(rw, wallT, w / 2 - rw / 2, d / 2 - wallT / 2, f)
    } else {
      lcollide(w, wallT, 0, d / 2 - wallT / 2, f)
    }
    // corner boards
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) lbox('trim', h.trimHex, 0.16, hh, 0.16, sx * (w / 2 - 0.04), hh / 2, sz * (d / 2 - 0.04), f)

    // ---- roof ----
    const y0 = hh
    if (h.roof === 'gable') {
      const g = gableGeo(w + 0.5, d + 0.5, h.ridge, h.roofHex)
      g.translate(0, y0, 0)
      localPush('roof', g, f)
      // fascia along the eaves
      for (const sz of [-1, 1]) lbox('trim', h.trimHex, w + 0.56, 0.14, 0.1, 0, y0 + 0.02, sz * (d / 2 + 0.25), f)
    } else if (h.roof === 'hip') {
      const g = new THREE.ConeGeometry(1, 1, 4, 1)
      // a 4-sided cone already has its corners at ±x/±z (radius 1 = half-extent),
      // so scale straight to the eaves — multiplying by √2 here (as this did)
      // hangs forty centimetres of roof out over every wall on the level
      g.scale(w / 2 + 0.3, h.ridge, d / 2 + 0.3)
      g.translate(0, y0 + h.ridge / 2, 0)
      const gg = tint(g, h.roofHex)
      localPush('roof', gg, f)
    } else {
      lbox('roof', h.roofHex, w + 0.6, 0.22, d + 0.6, 0, y0 + 0.11, 0, f)
      for (const sz of [-1, 1]) lbox('trim', h.trimHex, w + 0.6, 0.42, 0.12, 0, y0 + 0.32, sz * (d / 2 + 0.3), f)
      for (const sx of [-1, 1]) lbox('trim', h.trimHex, 0.12, 0.42, d + 0.6, sx * (w / 2 + 0.3), y0 + 0.32, 0, f)
    }
    // chimney, on the houses that have a gable
    if (h.roof !== 'flat' && h.w > 8.2) lbox('kerb', 0x6e6c64, 0.62, 1.5, 0.62, w * 0.28, y0 + h.ridge * 0.55, -d * 0.18, f)

    // ---- windows ----
    for (const win of h.windows) windowAt(f, h, win.face, win.t, win.y, win.w, win.h)
    // boarded-up windows: planks across the glass
    if (h.boarded) {
      for (const win of h.windows.filter((x) => x.face === 'front')) {
        for (let k = -1; k <= 1; k++) lbox('wood', 0x4a4238, win.w + 0.3, 0.16, 0.06, win.t, win.y + k * 0.36, d / 2 + 0.1, f)
      }
    }

    // ---- the door ----
    const stepZ = d / 2 + 0.28
    lbox('kerb', 0x7c7b74, 1.5, 0.16, 0.62, doorX, 0.14, stepZ, f)
    // frame
    lbox('trim', h.trimHex, 0.1, 2.16, 0.14, doorX - doorHalf - 0.05, 1.08, d / 2 + 0.02, f)
    lbox('trim', h.trimHex, 0.1, 2.16, 0.14, doorX + doorHalf + 0.05, 1.08, d / 2 + 0.02, f)
    lbox('trim', h.trimHex, doorHalf * 2 + 0.2, 0.12, 0.14, doorX, 2.16, d / 2 + 0.02, f)
    if (h.enterable) {
      // leaf swung inwards, hinges on the left
      const leaf = tint(bgeo(h.doorW, 2.04, 0.07), h.doorHex)
      leaf.translate(h.doorW / 2, 0, 0)
      leaf.rotateY(-1.28)
      leaf.translate(doorX - doorHalf, 1.06, d / 2 - 0.12)
      localPush('wood', leaf, f)
      // a hall runner and a coat hook, so the doorway looks lived-in
      lbox('wood', 0x33261c, 1.1, 0.02, 2.0, doorX, 0.31, d / 2 - 1.2, f)
    } else {
      lbox('wood', h.doorHex, h.doorW, 2.04, 0.07, doorX, 1.06, d / 2 + 0.01, f)
      lbox('metal', 0x8a7a4a, 0.07, 0.07, 0.07, doorX + doorHalf - 0.14, 1.04, d / 2 + 0.08, f)
    }
    // house number plate
    lbox('trim', 0xe4e0d2, 0.26, 0.18, 0.03, doorX + doorHalf + 0.3, 1.66, d / 2 + 0.06, f)

    // ---- porch ----
    if (h.porch) {
      const pw = Math.max(h.porchW, h.doorW + 1.2)
      lbox('kerb', 0x7c7b74, pw, 0.2, 1.7, doorX, 0.2, d / 2 + 0.75, f)
      for (const s of [-1, 1]) {
        lbox('trim', 0x9e9a8e, 0.14, 2.34, 0.14, doorX + s * (pw / 2 - 0.16), 1.37, d / 2 + 1.42, f)
        lbox('kerb', 0x6a6862, 0.24, 0.16, 0.24, doorX + s * (pw / 2 - 0.16), 0.1, d / 2 + 1.42, f)
      }
      lbox('roof', h.roofHex, pw, 0.16, 1.86, doorX, 2.62, d / 2 + 0.82, f)
      lbox('trim', 0x9e9a8e, pw + 0.1, 0.2, 0.1, doorX, 2.52, d / 2 + 1.72, f)
      // the porch light: dark bulb, cold shade — everything here is off
      lbox('metal', 0x2e2a24, 0.16, 0.24, 0.16, doorX, 2.28, d / 2 + 0.2, f)
    }

    // ---- interior ----
    if (h.enterable) buildInterior(f, h)
  }

  // Furniture, sized to fit through the doorway it will never have to.
  function buildInterior(f, h) {
    const w = h.w, d = h.d
    const backZ = -d / 2 + 0.7
    // sofa against the left wall, facing the television
    const sx = -w / 2 + 0.75
    lbox('trim', 0x4a4a42, 1.5, 0.36, 0.72, sx, 0.42, 0.2, f)
    lbox('trim', 0x45453d, 1.5, 0.42, 0.18, sx, 0.78, 0.52, f)
    for (const s of [-1, 1]) lbox('trim', 0x4a4a42, 0.16, 0.2, 0.72, sx + s * 0.72, 0.62, 0.2, f)
    // coffee table + a television on a stand, both dead
    lbox('wood', 0x3a2c20, 1.0, 0.06, 0.5, sx + 1.35, 0.44, 0.2, f)
    for (const a of [-1, 1]) for (const b of [-1, 1]) lbox('wood', 0x33271c, 0.06, 0.16, 0.06, sx + 1.35 + a * 0.42, 0.36, 0.2 + b * 0.18, f)
    lbox('wood', 0x241b14, 0.9, 0.46, 0.42, sx + 2.6, 0.23, 0.2, f)
    lbox('glass', 0x0b0e12, 0.62, 0.44, 0.06, sx + 2.6, 0.82, 0.2, f)
    lbox('trim', 0x241b14, 0.7, 0.1, 0.5, sx + 2.6, 0.55, 0.2, f)
    // a bed at the back, made up, nobody in it
    lbox('wood', 0x2e241a, 1.42, 0.34, 2.0, w / 2 - 1.0, 0.36, backZ - 0.2, f)
    lbox('trim', 0xb8b4a4, 1.34, 0.18, 1.9, w / 2 - 1.0, 0.6, backZ - 0.2, f)
    lbox('trim', 0xd8d4c4, 1.2, 0.12, 0.5, w / 2 - 1.0, 0.72, backZ + 0.5, f)
    lbox('wood', 0x3a2c20, 1.5, 0.7, 0.08, w / 2 - 1.0, 0.35, backZ + 0.82, f)
    // kitchen run along the back wall, with a fridge that has not hummed in years
    lbox('trim', 0x8f8a7c, 2.2, 0.86, 0.62, -w / 2 + 1.4, 0.43, backZ - 0.3, f)
    lbox('kerb', 0x6f6b60, 2.2, 0.06, 0.66, -w / 2 + 1.4, 0.89, backZ - 0.3, f)
    lbox('trim', 0xc8c4b4, 0.8, 1.9, 0.7, -w / 2 + 0.55, 0.95, backZ - 0.32, f)
    lbox('metal', 0x8a8678, 0.06, 0.5, 0.06, -w / 2 + 0.92, 1.3, backZ + 0.02, f)
    // rug
    lbox('trim', 0x5a4a3a, 2.4, 0.02, 1.8, sx + 1.4, 0.25, 0.25, f)
    // a wall clock stopped at whatever time it stopped at
    lbox('trim', 0xd8d4c4, 0.34, 0.34, 0.06, h.doorT - h.doorW / 2 - 0.55, 2.05, d / 2 - 0.4, f)
  }

  for (const h of houses) buildHouse(h)

  // ============================ yards ============================
  // Fences, hedges, mailboxes, walkways, one dead tree per yard, shrubs.
  for (const lot of lots) {
    const h = lot.house
    if (!h) {
      // a vacant lot: knee-high grass, a for-sale sign that has given up
      continue
    }
    const n = { x: lot.nx, z: lot.nz }
    const t = { x: -n.z, z: n.x }
    const frontX = lot.cx + n.x * (lot.x1 - lot.x0) / 2
    const frontZ = lot.cz + n.z * (lot.z1 - lot.z0) / 2
    // house-local +x is (−t), not t: rotateY(yaw) sends local x to −t. Get this
    // sign wrong and the walkway and its gate end up on the far side of the door.
    const doorX = h.cx - t.x * h.doorT + n.x * (h.d / 2)
    const doorZ = h.cz - t.z * h.doorT + n.z * (h.d / 2)
    // walkway from the step to the sidewalk
    const wl = Math.abs((frontX - doorX) * n.x + (frontZ - doorZ) * n.z)
    if (wl > 0.4) {
      const mx = (doorX + frontX) / 2, mz = (doorZ + frontZ) / 2
      box('walk', 0x82817a, Math.abs(t.x) * 1.1 + Math.abs(n.x) * wl, 0.12, Math.abs(t.z) * 1.1 + Math.abs(n.z) * wl, mx, 0.09, mz, 0, 2)
    }
    // front boundary: picket, chain, or hedge (never both), always with a gate
    // cut where the walkway actually meets the street — the fence and the path
    // have to agree or the yard turns into a cage
    const fenceLen = (lot.x1 - lot.x0) - 0.2
    const gate = 1.4
    const gateT = THREE.MathUtils.clamp((doorX - frontX) * t.x + (doorZ - frontZ) * t.z, -fenceLen / 2 + 0.4, fenceLen / 2 - 0.4)
    const inGate = (along) => Math.abs(along - gateT) < gate / 2
    if (lot.fence === 'picket') {
      const posts = Math.floor(fenceLen / 0.26)
      for (let i = 0; i < posts; i++) {
        const along = -fenceLen / 2 + 0.13 + i * 0.26
        if (inGate(along)) continue
        const px = frontX + t.x * along - n.x * 0.1, pz = frontZ + t.z * along - n.z * 0.1
        box('wood', 0xb8b4a4, Math.abs(t.x) * 0.07 + Math.abs(n.x) * 0.03, 1.02, Math.abs(t.z) * 0.07 + Math.abs(n.z) * 0.03, px, 0.6, pz)
      }
      // two rails, stopping at either side of the gate
      for (const side of [-1, 1]) {
        const len = Math.max(0, (side < 0 ? gateT + fenceLen / 2 : fenceLen / 2 - gateT) - gate / 2)
        if (len < 0.2) continue
        const mid = gateT + side * (gate / 2 + len / 2)
        const px = frontX + t.x * mid - n.x * 0.1, pz = frontZ + t.z * mid - n.z * 0.1
        box('wood', 0xb8b4a4, Math.abs(t.x) * len + Math.abs(n.x) * 0.03, 0.07, Math.abs(t.z) * len + Math.abs(n.z) * 0.03, px, 0.82, pz)
      }
    } else if (lot.fence === 'chain') {
      for (let along = -fenceLen / 2; along <= fenceLen / 2; along += 2.4) {
        if (inGate(along)) continue
        const px = frontX + t.x * along - n.x * 0.08, pz = frontZ + t.z * along - n.z * 0.08
        cyl('metal', 0x6a6a68, 0.04, 0.04, 1.3, px, 0.65, pz, 'y', 6)
      }
      for (const side of [-1, 1]) {
        const len = Math.max(0, (side < 0 ? gateT + fenceLen / 2 : fenceLen / 2 - gateT) - gate / 2)
        if (len < 0.2) continue
        const mid = gateT + side * (gate / 2 + len / 2)
        box('metal', 0x6a6a68, Math.abs(t.x) * len + Math.abs(n.x) * 0.03, 0.03, Math.abs(t.z) * len + Math.abs(n.z) * 0.03, frontX + t.x * mid, 1.24, frontZ + t.z * mid)
      }
    } else if (lot.hedge) {
      for (const side of [-1, 1]) {
        const len = Math.max(0, (side < 0 ? gateT + fenceLen / 2 : fenceLen / 2 - gateT) - gate / 2)
        if (len < 0.2) continue
        const mid = gateT + side * (gate / 2 + len / 2)
        box('foliage', 0x2b3a24, Math.abs(t.x) * len + Math.abs(n.x) * 0.8, 0.86, Math.abs(t.z) * len + Math.abs(n.z) * 0.8, frontX + t.x * mid, 0.5, frontZ + t.z * mid)
      }
    }
    // the driveway: a slab of concrete down one side of the front yard, empty
    if (lot.drive) {
      const side = lot.drive
      const aOff = side * (h.w / 2 - 1.15)
      const len = LOT / 2 - Math.abs((h.cx - lot.cx) * n.x + (h.cz - lot.cz) * n.z) + 0.1
      const mid = n.x === 0
        ? { x: h.cx + t.x * aOff, z: lot.cz + n.z * (LOT / 2 - len / 2) }
        : { x: lot.cx + n.x * (LOT / 2 - len / 2), z: h.cz + t.z * aOff }
      box('kerb', 0x8a8880, Math.abs(t.x) * 2.7 + Math.abs(n.x) * len, 0.1, Math.abs(t.z) * 2.7 + Math.abs(n.z) * len,
        mid.x, 0.075, mid.z, 0, 1.5)
      // tyre tracks, darker, going nowhere
      for (const s2 of [-1, 1]) {
        box('kerb', 0x5c5a54, Math.abs(t.x) * 0.34 + Math.abs(n.x) * len * 0.9, 0.02, Math.abs(t.z) * 0.34 + Math.abs(n.z) * len * 0.9,
          mid.x + t.x * s2 * 0.78, 0.13, mid.z + t.z * s2 * 0.78, 0, 1.2)
      }
    }
    // mailbox on a post at the walkway
    if (lot.mailbox) {
      const mx = frontX - t.x * 0.9, mz = frontZ - t.z * 0.9
      box('wood', 0x4a3a28, 0.09, 1.05, 0.09, mx, 0.55, mz)
      box('metal', 0x55585a, Math.abs(t.x) * 0.36 + Math.abs(n.x) * 0.2, 0.2, Math.abs(t.z) * 0.36 + Math.abs(n.z) * 0.2, mx, 1.16, mz)
    }
    // shrubs against the house
    for (const b of lot.bushes) {
      const g = tint(new THREE.IcosahedronGeometry(b.r, 0), 0x2c3b24)
      g.scale(1, 0.8, 1)
      push('foliage', g, b.x, b.r * 0.7, b.z)
    }
  }

  // every tree in the level: street trees in their pits, yard trees in the
  // grass, the dead ones standing where nothing ever took them down
  for (const tr of (level.trees || [])) buildTree(tr)
  // the leaves they have been dropping since before you got here
  for (const l of (level.drifts || [])) {
    const g = tint(new THREE.PlaneGeometry(l.s * 1.7, l.s), [0x2e2517, 0x261f14, 0x352a19, 0x201b12][(rng() * 4) | 0])
    g.rotateX(-Math.PI / 2)
    push('paper', g, l.x, 0.128, l.z, l.rot)
  }

  // ============================ the street lamps ============================
  // Posts are baked; the heads and their haloes are instanced so the flicker can
  // be re-coloured a few times a second, which is the whole point of them.
  const lampSpots = []
  for (const L of lamps) {
    const headY = L.h
    cyl('metal', 0x4a4c4c, 0.11, 0.08, L.h, L.x, L.h / 2, L.z, 'y', 7)
    // the arm reaches over the road
    const ax = L.axis === 'z' ? L.face * -1 : 0
    const az = L.axis === 'z' ? 0 : L.face * -1
    box('metal', 0x4a4c4c, Math.abs(ax) * L.arm + Math.abs(az) * 0.1 + 0.12, 0.09, Math.abs(az) * L.arm + Math.abs(ax) * 0.1 + 0.12, L.x + ax * L.arm / 2, headY + 0.06, L.z + az * L.arm / 2)
    lampSpots.push({ lamp: L, x: L.x + ax * L.arm, y: headY, z: L.z + az * L.arm })
    // the fixture record: what litNear and nearestOnFixture see
    fixtures.push({ x: lampSpots[lampSpots.length - 1].x, z: lampSpots[lampSpots.length - 1].z, y: headY, state: L.state, value: 0, tubeIdx: null, lamp: true })
  }
  const headInst = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(0.52, 0.17, 0.34), 'geo'),
    basic({ color: 0xffffff, toneMapped: false }), lampSpots.length)
  headInst.frustumCulled = false
  group.add(headInst)
  // The halo is a billboard (it faces the camera every frame) and the pool is a
  // disc of light lying on the wet asphalt underneath. The old single flat quad
  // at head height was invisible from below — which is where the player is.
  const haloGeo = track(new THREE.PlaneGeometry(4.6, 4.6), 'geo')
  const haloInst = new THREE.InstancedMesh(haloGeo, basic({
    map: tex.glowSpot, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false
  }), lampSpots.length)
  haloInst.frustumCulled = false
  group.add(haloInst)
  const poolGeo = track(new THREE.PlaneGeometry(1, 1), 'geo')
  poolGeo.rotateX(-Math.PI / 2)
  const poolInst = new THREE.InstancedMesh(poolGeo, basic({
    map: tex.glowSpot, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false
  }), lampSpots.length)
  poolInst.frustumCulled = false
  poolInst.renderOrder = 2
  group.add(poolInst)
  lampSpots.forEach((s, i) => {
    _m4.makeTranslation(s.x, s.y, s.z)
    headInst.setMatrixAt(i, _m4)
    _m4.makeTranslation(s.x, s.y - 0.55, s.z)
    haloInst.setMatrixAt(i, _m4)
    _s.set(9.5, 1, 9.5)
    _q.identity()
    _v.set(s.x, 0.055, s.z)
    _m4.compose(_v, _q, _s)
    poolInst.setMatrixAt(i, _m4)
    headInst.setColorAt(i, _col.setRGB(0.05, 0.05, 0.05))
    haloInst.setColorAt(i, _col.setRGB(0, 0, 0))
    poolInst.setColorAt(i, _col.setRGB(0, 0, 0))
  })
  headInst.instanceColor && (headInst.instanceColor.needsUpdate = true)
  haloInst.instanceColor && (haloInst.instanceColor.needsUpdate = true)
  poolInst.instanceColor && (poolInst.instanceColor.needsUpdate = true)

  // billboards: one quaternion per lamp, recomputed from the camera position
  // (the halo is a camera-facing quad, so it cannot be baked)
  function aimHalos(cx, cz) {
    for (let i = 0; i < lampSpots.length; i++) {
      const s = lampSpots[i]
      const a = Math.atan2(cx - s.x, cz - s.z)
      _q.setFromAxisAngle(UP, a)
      _v.set(s.x, s.y - 0.55, s.z)
      _s.set(1, 1, 1)
      _m4.compose(_v, _q, _s)
      haloInst.setMatrixAt(i, _m4)
    }
    haloInst.instanceMatrix.needsUpdate = true
  }

  // ---------- the overcast ----------
  // One directional light, no shadow map: hemi light alone flattens a suburb
  // into cardboard, and this is what gives roofs, kerbs and bare branches an
  // edge to read against the sky. There is no moon on this level — this is the
  // cloud itself, cold, weak, and coming from everywhere above you at once.
  const moon = new THREE.DirectionalLight(0xa4bcb2, 0.34)
  moon.position.set(-38, 62, 30)
  moon.target.position.set(0, 0, 0)
  group.add(moon)
  group.add(moon.target)

  // ---------- the four lights the level is allowed ----------
  // They hop to the nearest lit lamps every 0.18 s; everything else is glow.
  const poolLights = []
  for (let i = 0; i < 4; i++) {
    const pl = new THREE.PointLight(0xffe3b6, 0, 26, 2)
    pl.position.set(-50, 6, -50)
    group.add(pl)
    poolLights.push({ light: pl, spot: null })
  }
  // the arrival porch light — the last thing on this street with power in it
  const porch = { x: level.doorWorld.x + level.arrival.nx * 0.5, z: level.doorWorld.z + level.arrival.nz * 0.5, y: 2.3 }
  const litPorches = [porch]
  const porchLight = new THREE.PointLight(0xffe0b0, 26, 14, 2)
  porchLight.position.set(porch.x, porch.y, porch.z)
  group.add(porchLight)
  vquad('glow', 0xffe3b8, 2.3, 2.3, porch.x, porch.y - 0.1, porch.z, level.arrival.yaw)
  quad('glow', 0xffe0b2, 3.4, 3.4, porch.x, 0.14, porch.z)
  box('emit', 0xffe8c4, 0.14, 0.18, 0.14, porch.x, porch.y - 0.02, porch.z)
  fixtures.push({ x: porch.x, z: porch.z, y: porch.y, state: 'on', value: 1, tubeIdx: null, porch: true })
  // and the rest of the block: the same porch light, over and over, none of them
  // wired to anything you can find (glow only — the light budget is spoken for)
  for (const h of houses) {
    if (!h.porchLit || h === level.arrival) continue
    const c = Math.cos(h.yaw), s2 = Math.sin(h.yaw)
    const lx = h.doorT, lz = h.d / 2 + 0.42
    const gx = lx * c + lz * s2 + h.cx, gz = -lx * s2 + lz * c + h.cz
    litPorches.push({ x: gx, z: gz, y: 2.3 })
    box('emit', 0xffe6bc, 0.12, 0.16, 0.12, gx, 2.3, gz)
    vquad('glow', 0xffdfae, 1.9, 1.9, gx, 2.2, gz, h.yaw)
    quad('glow', 0xffd9a4, 2.6, 2.6, gx, 0.14, gz)
    fixtures.push({ x: gx, z: gz, y: 2.3, state: 'on', value: 1, tubeIdx: null, porch: true })
  }

  // ============================ the power line ============================
  // Poles in the verge, three wires sagging between each pair, and no one left
  // to read the meter. Follow them and the wiki says you get Level 113. You
  // will follow them as far as the fog and then think better of it.
  for (const p of (level.poles || [])) {
    cyl('bark', 0x332c25, 0.2, 0.135, p.h, p.x, p.h / 2, p.z, 'y', 6)
    const acrossZ = p.along === 'x'
    box('bark', 0x2c2620, acrossZ ? 0.12 : p.cross, 0.11, acrossZ ? p.cross : 0.12, p.x, p.h - 0.26, p.z)
    for (const k of [-1, 0, 1]) {
      box('metal', 0x7d7a6e, 0.08, 0.11, 0.08,
        p.x + (acrossZ ? 0 : k * 0.55), p.h - 0.17, p.z + (acrossZ ? k * 0.55 : 0))
    }
    colliders.push({ minX: p.x - 0.3, maxX: p.x + 0.3, minZ: p.z - 0.3, maxZ: p.z + 0.3 })
  }
  for (const w of (level.wires || [])) {
    const alongZ = !!w.z
    const len = Math.abs(alongZ ? w.z1 - w.z0 : w.x1 - w.x0)
    const segs = 9
    const segLen = len / segs
    const sag = 0.6
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs, tm = (t0 + t1) / 2
      const yMid = w.y - sag * Math.sin(Math.PI * tm)
      const zMid = alongZ ? w.z0 + (w.z1 - w.z0) * tm : w.z1
      const xMid = alongZ ? w.x0 : w.x0 + (w.x1 - w.x0) * tm
      if (alongZ) box('wire', 0x14171a, 0.045, 0.045, segLen + 0.02, w.x0 + w.off, yMid, zMid)
      else box('wire', 0x14171a, segLen + 0.02, 0.045, 0.045, xMid, yMid, w.z0 + w.off)
    }
  }

  // ============================ signs ============================
  // Face 0 = LEVEL 11 ↑, 1 = OAK ST, 2 = MAPLE AVE, 3 = 100 MILES
  const SIGN_TILE = { 'LEVEL 11': 0, 'OAK ST': 1, 'MAPLE AVE': 2, '100 MILES': 3 }
  function uvRect(geo, tile) {
    const col = tile % 2, row = (tile / 2) | 0
    const u0 = col * 0.5, v0 = row === 0 ? 0.5 : 0
    const uv = geo.attributes.uv
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, u0 + uv.getX(i) * 0.5, v0 + uv.getY(i) * 0.5)
    }
    return geo
  }
  for (const sg of signs) {
    const big = sg.kind === 'arrow'
    const postH = big ? 2.7 : 2.4
    cyl('metal', 0x53565a, 0.055, 0.05, postH, sg.x, postH / 2, sg.z, 'y', 6)
    const plateW = big ? 1.15 : 0.98
    const plateH = big ? 0.58 : 0.32
    const py = postH - plateH / 2 - 0.05
    const tile = sg.kind === 'arrow' ? (sg.final ? 3 : 0) : (SIGN_TILE[sg.label] ?? 1)
    for (const dir of [1, -1]) {
      const g = uvRect(new THREE.PlaneGeometry(plateW, plateH), tile)
      tint(g, 0xffffff)
      g.rotateY(sg.yaw + (dir < 0 ? Math.PI : 0))
      g.translate(sg.x + Math.sin(sg.yaw) * dir * 0.035, py, sg.z + Math.cos(sg.yaw) * dir * 0.035)
      bins.get('sign').geos.push(g)
    }
    box('metal', 0x3d4044, Math.abs(Math.sin(sg.yaw)) * 0.06 + Math.abs(Math.cos(sg.yaw)) * plateW, plateH, Math.abs(Math.cos(sg.yaw)) * 0.06 + Math.abs(Math.sin(sg.yaw)) * plateW, sg.x, py, sg.z)
    // you can read it, if you get close enough
    addUse({
      kind: 'sign',
      prompt: big ? 'Read the <b>arrow board</b>' : 'Read the <b>street sign</b>',
      label: sg.label, final: !!sg.final, miles: sg.label
    }, sg.x, py, sg.z, 1.2, 0.7, 1.2)
  }

  // ============================ ground detail ============================
  for (const p of puddles) quad('wet', 0x7a828a, p.rx * 2, p.rz * 2, p.x, 0.045, p.z, p.rot)
  for (const l of leaves) {
    const g = tint(new THREE.PlaneGeometry(l.s * 1.6, l.s), [0x33291a, 0x2a2316, 0x3c2f1c, 0x241f16][(rng() * 4) | 0])
    g.rotateX(-Math.PI / 2)
    push('paper', g, l.x, 0.128, l.z, l.rot)
  }
  for (const hy of hydrants) {
    cyl('metal', 0x7a2a22, 0.13, 0.13, 0.62, hy.x, 0.31, hy.z, 'y', 8)
    cyl('metal', 0x7a2a22, 0.15, 0.09, 0.12, hy.x, 0.66, hy.z, 'y', 8)
    cyl('metal', 0x7a2a22, 0.06, 0.06, 0.34, hy.x, 0.46, hy.z, 'x', 6)
  }

  // ============================ mist ============================
  // Two instances per patch: a camera-facing haze column you can see coming
  // down the street, and a flat sheet lying in the road. This is the level's
  // only real hazard — the Mangled forms inside it while you stand in it.
  const mistGeo = track(new THREE.PlaneGeometry(2, 2), 'geo')
  const mistFlat = mistGeo.clone()
  mistFlat.rotateX(-Math.PI / 2)
  const mistMat = basic({
    map: tex.mistSpot, transparent: true, opacity: 0.3, depthWrite: false,
    color: 0xa8b8bc, fog: true, side: THREE.DoubleSide
  })
  const mistInst = new THREE.InstancedMesh(mistGeo, mistMat, fog.length)
  const mistGround = new THREE.InstancedMesh(track(mistFlat, 'geo'), mistMat, fog.length)
  for (const m of [mistInst, mistGround]) { m.frustumCulled = false; m.renderOrder = 3; group.add(m) }
  const mistBase = fog.map((f) => ({ ...f }))
  function placeMist(t, cx, cz) {
    for (let i = 0; i < mistBase.length; i++) {
      const f = mistBase[i]
      const dx = Math.sin(t * 0.07 + f.drift) * 1.9
      const dz = Math.cos(t * 0.05 + f.drift * 1.7) * 1.9
      const x = f.x + dx, z = f.z + dz
      // the column of mist, turned to face whoever is looking at it
      const a = Math.atan2((cx ?? x + 1) - x, (cz ?? z) - z)
      _q.setFromAxisAngle(UP, a)
      _v.set(x, f.h + 0.75, z)
      _s.set(f.r * 0.92, f.h * 1.7 + 0.8, 1)
      _m4.compose(_v, _q, _s)
      mistInst.setMatrixAt(i, _m4)
      // and the sheet of it lying in the road
      _q.identity()
      _v.set(x, f.h * 0.55, z)
      _s.set(f.r, 1, f.r * 0.92)
      _m4.compose(_v, _q, _s)
      mistGround.setMatrixAt(i, _m4)
      if (fog[i]) { fog[i].dx = dx; fog[i].dz = dz }
    }
    mistInst.instanceMatrix.needsUpdate = true
    mistGround.instanceMatrix.needsUpdate = true
  }
  placeMist(0)

  // ============================ the Mangled ============================
  // Tall, thin, and mostly arms. Only ever visible inside a patch of mist, and
  // only for as long as it takes to close the distance.
  const mangled = new THREE.Group()
  {
    const mat = basic({ color: 0x05060a, toneMapped: false })
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(0.34, 1.5, 0.22), 'geo'), mat)
    body.position.y = 1.5
    const head = new THREE.Mesh(track(new THREE.BoxGeometry(0.26, 0.34, 0.24), 'geo'), mat)
    head.position.y = 2.42
    const armL = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 1.5, 0.09), 'geo'), mat)
    armL.position.set(-0.24, 1.35, 0.02)
    const armR = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 1.5, 0.09), 'geo'), mat)
    armR.position.set(0.24, 1.35, 0.02)
    const legL = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.9, 0.12), 'geo'), mat)
    legL.position.set(-0.11, 0.44, 0)
    const legR = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.9, 0.12), 'geo'), mat)
    legR.position.set(0.11, 0.44, 0)
    mangled.add(body, head, armL, armR, legL, legR)
    mangled.visible = false
    group.add(mangled)
  }

  // ============================ moths ============================
  // A few pale flakes turning around the lamps that are actually lit. They are
  // the only movement in the level that is not the mist.
  const MOTH_N = 96
  const mothGeo = track(new THREE.PlaneGeometry(0.11, 0.09), 'geo')
  const mothInst = new THREE.InstancedMesh(mothGeo, basic({
    color: 0xd8cfae, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, fog: true
  }), MOTH_N)
  mothInst.frustumCulled = false
  group.add(mothInst)
  const mothLamps = lampSpots.map((s2, i) => i).filter((i) => lampSpots[i].lamp.state !== 'dead')
  const moths = []
  for (let i = 0; i < MOTH_N; i++) {
    const li = mothLamps[(rng() * mothLamps.length) | 0]
    const L = lampSpots[li]
    moths.push({
      li,
      cx: L.x + (rng() - 0.5) * 1.2, cy: L.y - 0.15 - rng() * 1.1, cz: L.z + (rng() - 0.5) * 1.2,
      r: 0.18 + rng() * 0.6, sp: 0.6 + rng() * 1.4, ph: rng() * 6.28, s: 0.7 + rng() * 0.7
    })
  }

  // ============================ pickups & uses ============================
  const noteGeo = track(new THREE.PlaneGeometry(0.24, 0.32), 'geo')
  const noteMat = std({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide })
  const ringGeo = track(new THREE.RingGeometry(0.2, 0.28, 24), 'geo')
  ringGeo.rotateX(-Math.PI / 2)
  const ringMat = basic({ color: 0xffe9b0, transparent: true, opacity: 0.45, depthWrite: false })
  function addPickup(type, x, y, z, noteId = null) {
    let mesh
    if (type === 'note') {
      mesh = new THREE.Group()
      const p = new THREE.Mesh(noteGeo, noteMat)
      p.rotation.set(-Math.PI / 2, 0, rng() * 3)
      mesh.add(p)
    } else if (type === 'energy') mesh = energyBarMesh()
    else if (type === 'battery') mesh = batteryMesh()
    else mesh = thermosMesh(rng)
    mesh.position.set(x, y, z)
    const rec = { type, mesh, x, z, baseY: y, phase: rng() * 10, taken: false, spin: type !== 'note', noteId }
    const ring = rec.ring = new THREE.Mesh(ringGeo, ringMat)
    ring.position.set(x, y + 0.02, z)
    ring.renderOrder = 5
    mesh.userData.pickup = rec
    group.add(mesh, ring)
    pickups.push(rec)
    return rec
  }

  // the five enterable houses hold the level's supplies, and one note each
  const LOOT = [
    ['almond', 'l9-arrival'],
    ['energy', 'l9-pantry'],
    ['battery', 'l9-window'],
    ['almond', null],
    ['energy', 'l9-school']
  ]
  const enterable = houses.filter((h) => h.enterable)
  enterable.forEach((h, i) => {
    // on the coffee table, in local coordinates just like the furniture
    const lx = -h.w / 2 + 0.75 + 1.35, lz = 0.2
    const c = Math.cos(h.yaw), s = Math.sin(h.yaw)
    const wx = lx * c + lz * s + h.cx, wz = -lx * s + lz * c + h.cz
    const [type, note] = LOOT[i % LOOT.length]
    addPickup(type, wx, 0.62, wz)
    if (note) {
      const nx = (lx + 0.6) * c + (lz + 0.3) * s + h.cx, nz = -(lx + 0.6) * s + (lz + 0.3) * c + h.cz
      addPickup('note', nx, 0.62, nz, note)
    }
  })
  // a note in the arrival mailbox: somebody explaining the street, badly
  {
    const lot = lots[0]
    const t = { x: -lot.nz, z: lot.nx }
    addPickup('note', lot.cx + t.x * 2.2 + lot.nx * (level.LOT / 2), 1.28, lot.cz + t.z * 2.2 + lot.nz * (level.LOT / 2), 'l9-streets')
  }

  // locked front doors: every house you cannot walk into tells you so
  for (const h of houses) {
    if (h.enterable || !h.lot) continue
    if ((h.i * 7) % 10 > 4) continue // not every door needs a prompt
    const c = Math.cos(h.yaw), s = Math.sin(h.yaw)
    const lx = h.doorT, lz = h.d / 2 + 0.5
    addUse({ kind: 'lockedDoor', prompt: 'Try the <b>front door</b>' },
      lx * c + lz * s + h.cx, 1.1, -lx * s + lz * c + h.cz, 1.2, 2.2, 0.9)
  }

  // the way out: the avenue, north, past the last intersection
  addUse({ kind: 'exit', prompt: 'Walk on into the <b>dark</b> — the signs say LEVEL 11' },
    AVENUE_X, 1.2, EXIT_Z + 1.2, ROAD - 1.4, 2.4, 1.6)
  const exitPlane = uses[uses.length - 1]

  // ============================ bake ============================
  for (const [name, b] of bins) {
    if (!b.geos.length) continue
    const merged = mergeGeometries(b.geos, false)
    for (const g of b.geos) g.dispose()
    if (!merged) continue
    const mesh = new THREE.Mesh(merged, b.mat)
    mesh.name = 'l9:' + name
    mesh.castShadow = b.cast
    mesh.receiveShadow = b.receive
    mesh.frustumCulled = false
    group.add(mesh)
    b.geos = []
  }

  // anything worth a line of text: the anomaly, and the wires
  const anomaly = houses.find((h) => h.clipWith !== undefined) || null
  const poles = level.poles || []

  // ============================ state ============================
  const STATE = {
    inFog: 0,          // 0 → 1: how long the mist has been holding on to you
    patch: null,
    mangledOn: false,
    mothNear: false,
    grabT: 0,
    arrived: false,
    entered: new Set(),
    wantExit: false,
    signSeen: new Set(),
    sawAnomaly: false,
    sawWire: false
  }
  const eye = { x: level.spawn.x, z: level.spawn.z }
  const smiler = { active: false, dist: 999 }
  const flicker = { active: false }

  function inHouse(x, z) {
    for (const h of houses) {
      if (!h.enterable) continue
      const dx = x - h.cx, dz = z - h.cz
      const c = Math.cos(h.yaw), s = Math.sin(h.yaw)
      const lx = dx * c - dz * s, lz = dx * s + dz * c
      if (Math.abs(lx) < h.w / 2 - 0.3 && Math.abs(lz) < h.d / 2 - 0.3) return h
    }
    return null
  }
  const inSafe = (x, z) => !!inHouse(x, z)

  function nearestFog(px, pz) {
    let best = null, bd = Infinity
    for (const f of fog) {
      const d = Math.hypot(f.x + (f.dx || 0) - px, f.z + (f.dz || 0) - pz)
      if (d < bd) { bd = d; best = f }
    }
    return { p: best, d: bd, r: best ? best.r : 0 }
  }
  function nearestLamp(px, pz) {
    let best = -1, bd = Infinity
    for (let i = 0; i < lampSpots.length; i++) {
      const d = Math.hypot(lampSpots[i].x - px, lampSpots[i].z - pz)
      if (d < bd) { bd = d; best = i }
    }
    return best
  }

  // ---------- lamps ----------
  let lampTick = 0, poolTick = 0
  const _lc = new THREE.Color()
  function lampValue(L, t) {
    if (L.state === 'dead') return 0
    if (L.state === 'on') {
      // the ones that are simply on: steady, with a rare stutter
      const h = Math.sin((t + L.seed) * 1.7) * 43758.5453
      return h - Math.floor(h) < 0.03 ? 0.35 : 0.95
    }
    const h = Math.sin((t + L.seed) * 2.3) * 43758.5453
    const r = h - Math.floor(h)
    return r < 0.45 ? 0 : r < 0.58 ? 0.25 : 0.9
  }
  let flickerNear = false
  function updateLamps(t, px, pz) {
    let nearestFlicker = Infinity
    flickerNear = false
    for (let i = 0; i < lampSpots.length; i++) {
      const s = lampSpots[i]
      const v = lampValue(s.lamp, t)
      fixtures[i].value = v
      const d = Math.hypot(s.x - px, s.z - pz)
      if (s.lamp.state === 'flicker') {
        if (d < nearestFlicker) nearestFlicker = d
        if (d < 16 && v > 0.5) flickerNear = true
      }
      const fade = THREE.MathUtils.clamp(1 - d / 70, 0, 1)
      // the glass itself: bright enough to bloom, dark enough to read as off
      _lc.setRGB((0.22 + 2.1 * v) * fade + 0.03, (0.2 + 1.55 * v) * fade + 0.03, (0.18 + 0.95 * v) * fade + 0.03)
      headInst.setColorAt(i, _lc)
      // the halo: a cold white lamp, a little blown out in the mist (faded back
      // when you are standing under it, or it fills the screen with white)
      const hFade = fade * Math.min(1, d / 9)
      _lc.setRGB(1.35 * v * hFade, 1.24 * v * hFade, 0.98 * v * hFade)
      haloInst.setColorAt(i, _lc)
      // the pool on the wet road, warmer and lower
      _lc.setRGB(0.8 * v * fade, 0.66 * v * fade, 0.4 * v * fade)
      poolInst.setColorAt(i, _lc)
    }
    headInst.instanceColor && (headInst.instanceColor.needsUpdate = true)
    haloInst.instanceColor && (haloInst.instanceColor.needsUpdate = true)
    poolInst.instanceColor && (poolInst.instanceColor.needsUpdate = true)
    flicker.active = flickerNear
  }
  function reassignPool(px, pz) {
    const lit = []
    for (let i = 0; i < lampSpots.length; i++) {
      if (fixtures[i].value < 0.2) continue
      lit.push({ i, d: Math.hypot(lampSpots[i].x - px, lampSpots[i].z - pz) })
    }
    lit.sort((a, b) => a.d - b.d)
    poolLights.forEach((p, k) => {
      const pick = lit[k]
      if (!pick) { p.spot = null; p.light.intensity = 0; return }
      const s = lampSpots[pick.i]
      p.spot = pick.i
      p.light.position.set(s.x, s.y - 0.25, s.z)
      p.light.color.setHex(0xffe2b4)
      p.light.intensity = 46 + 40 * fixtures[pick.i].value
    })
  }

  // ============================ interaction ============================
  function blockedTo(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az)
    const steps = Math.max(1, Math.ceil(d / 0.4))
    for (let i = 1; i < steps; i++) {
      const x = ax + (bx - ax) * i / steps, z = az + (bz - az) * i / steps
      for (const c of colliders) {
        if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ) return true
      }
    }
    return false
  }
  const canReach = (rec) => !!rec.kind || !blockedTo(eye.x, eye.z, rec.x, rec.z)

  function interact(rec) {
    if (rec.kind === 'lockedDoor') {
      events.push({ type: 'lockedDoor' })
      return
    }
    if (rec.kind === 'sign') {
      events.push({ type: 'sign', label: rec.label, final: rec.final })
      return
    }
    if (rec.kind === 'exit') {
      STATE.wantExit = true
      events.push({ type: 'exit' })
    }
  }

  // ============================ per-frame ============================
  const _sc = new THREE.Vector3()
  function update(dt, t, px, pz, camPos, opts = {}) {
    playerEffect.sanity = 0
    playerEffect.slow = 1
    eye.x = px; eye.z = pz
    STATE.grabT = Math.max(0, STATE.grabT - dt)

    if (!STATE.arrived) { STATE.arrived = true; events.push({ type: 'arrive' }) }

    // the sky dome travels with you, so the horizon never gets a visible edge
    sky.position.set(px, 0, pz)

    // -------- lamps --------
    lampTick -= dt
    if (lampTick <= 0) { lampTick = 0.1; updateLamps(t, px, pz) }
    aimHalos(camPos ? camPos.x : px, camPos ? camPos.z : pz)
    poolTick -= dt
    if (poolTick <= 0) { poolTick = 0.18; reassignPool(px, pz) }

    // -------- the mist, and what it makes --------
    const nf = nearestFog(px, pz)
    const inside = nf.d < nf.r * 0.8 && !inSafe(px, pz)
    STATE.patch = nf.p
    STATE.inFog = THREE.MathUtils.clamp(STATE.inFog + (inside ? dt / FOG_SPAWN : -dt / 2.5), 0, 1)
    playerEffect.inFog = STATE.inFog
    if (inside) {
      playerEffect.sanity = 1.1 + STATE.inFog * 6.2
      playerEffect.slow = 1 - STATE.inFog * 0.08
    }
    STATE.mangledOn = STATE.inFog > 0.2 && nf.p
    mangled.visible = !!STATE.mangledOn
    if (STATE.mangledOn) {
      const p = nf.p
      const cx = p.x + (p.dx || 0), cz = p.z + (p.dz || 0)
      const dx = px - cx, dz = pz - cz
      const dist = Math.max(0.001, Math.hypot(dx, dz))
      const stand = nf.r * (1.05 - STATE.inFog * 0.45)
      mangled.position.set(cx + (dx / dist) * stand, 0, cz + (dz / dist) * stand)
      mangled.rotation.y = Math.atan2(dx, dz)
      // the closer it is, the more of it there is
      const sway = Math.sin(t * 1.1) * 0.03
      mangled.rotation.z = sway
      mangled.scale.setScalar(0.82 + STATE.inFog * 0.4)
    }
    smiler.active = !!STATE.mangledOn && STATE.inFog > 0.55
    smiler.dist = STATE.mangledOn ? nf.d : 999
    if (STATE.inFog >= 1 && STATE.grabT <= 0) {
      STATE.grabT = 14
      STATE.inFog = 0.42
      events.push({ type: 'mangled', x: px, z: pz, yaw: null })
    }

    // -------- mist drift --------
    placeMist(t, camPos ? camPos.x : px, camPos ? camPos.z : pz)

    // -------- moths: only the lit lamps get them --------
    let mothD = Infinity
    for (let i = 0; i < moths.length; i++) {
      const m = moths[i]
      const lit = fixtures[m.li] ? fixtures[m.li].value : 0
      const a = t * m.sp + m.ph
      _s.set(m.cx + Math.cos(a) * m.r, m.cy + Math.sin(a * 1.7) * 0.22, m.cz + Math.sin(a) * m.r)
      _q.setFromAxisAngle(UP, a * 0.7)
      const k = lit < 0.15 ? 0 : m.s
      _sc.set(k, k, k)
      _m4.compose(_s, _q, _sc)
      mothInst.setMatrixAt(i, _m4)
      if (lit > 0.4) {
        const dx = m.cx - px, dz = m.cz - pz
        const d = dx * dx + dz * dz
        if (d < mothD) mothD = d
      }
    }
    mothInst.instanceMatrix.needsUpdate = true
    STATE.mothNear = mothD < 64

    // -------- the two houses in each other, and the wires overhead --------
    if (anomaly && !STATE.sawAnomaly && Math.hypot(px - anomaly.cx, pz - anomaly.cz) < 15) {
      STATE.sawAnomaly = true
      events.push({ type: 'anomaly' })
    }
    if (!STATE.sawWire) {
      for (const p of poles) {
        if (Math.hypot(px - p.x, pz - p.z) < 7) { STATE.sawWire = true; events.push({ type: 'powerline' }); break }
      }
    }

    // -------- entering a house for the first time --------
    const house = inHouse(px, pz)
    if (house && !STATE.entered.has(house.i)) {
      STATE.entered.add(house.i)
      events.push({ type: 'house', i: STATE.entered.size })
    }

    // -------- pickups bob --------
    for (const p of pickups) {
      if (p.taken || !p.spin) continue
      p.mesh.rotation.y += dt * 0.7
      p.mesh.position.y = p.baseY + Math.sin(t * 1.6 + p.phase) * 0.04
    }
  }

  // ============================ exits & probes ============================
  const crossedExit = (x, z) => !!STATE.wantExit || (z > EXIT_Z && Math.abs(x - AVENUE_X) < ROAD / 2)
  const exitProximity = (x, z) => THREE.MathUtils.clamp(1 - Math.hypot(x - AVENUE_X, z - EXIT_Z) / 22, 0, 1)
  function nearestOnFixture(px, pz) {
    let best = null, bd = Infinity
    for (const f of fixtures) {
      const d = Math.hypot(f.x - px, f.z - pz)
      if (d < bd) { bd = d; best = f }
    }
    return best ? { fixture: { value: best.value ?? 0, state: best.state }, dist: bd } : null
  }
  function litNear(px, pz) {
    let v = 0.14
    for (let i = 0; i < lampSpots.length; i++) {
      const s = lampSpots[i]
      const val = fixtures[i].value
      if (val < 0.15) continue
      const d = Math.hypot(s.x - px, s.z - pz)
      v = Math.max(v, THREE.MathUtils.clamp(val * (1 - d / 15), 0.14, 1))
    }
    for (const pr of litPorches) {
      const pd = Math.hypot(pr.x - px, pr.z - pz)
      v = Math.max(v, THREE.MathUtils.clamp(1 - pd / 8, 0.14, 1))
    }
    return v
  }

  // ============================ dispose ============================
  function dispose() {
    for (const g of disposables.geo) g.dispose()
    for (const m of disposables.mat) m.dispose()
    for (const t2 of disposables.tex) t2.dispose()
    for (const inst of [headInst, haloInst, poolInst, mistInst, mothInst]) if (inst.dispose) inst.dispose()
  }

  return {
    group, colliders, fixtures, pickups, uses, interact, canReach,
    figure: null, smiler, flicker, events, playerEffect, machinery: 0, jazzProx: 0,
    get mothNear() { return STATE.mothNear },
    update, nearestOnFixture, gazeIntensity: () => 0, litNear,
    inSafe, inManila: inSafe, crossedExit, exitProximity, exitPlane,
    exit: level.exit, exitPush: { x: 0, z: 1 }, exitState: null,
    houses, lamps: lampSpots, near: STATE, doorWorld: level.doorWorld,
    dispose, tex
  }
}

export { buildLevel9 as buildWorld }
