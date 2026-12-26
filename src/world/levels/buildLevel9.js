import * as THREE from 'three'
import { ROAD, PITCH, BLOCK, LOT, SIDEWALK, TILE, NEAR_R, FAR_R, FOG_SPAWN, EXIT_EVERY, cellKey, exitLineZ, EXIT_FIRST } from './level9.js'
import { BinBuilder, box, plane, slab, cylinder, cone, gable, blob, setTransform, frameInto } from '../geom/BinBuilder.js'
import { mulberry32 } from './level0.js'
import { thermosMesh, energyBarMesh, batteryMesh } from '../props/propBuilders.js'

// Builds Level 9 "The Suburbs" — an *infinite* midnight subdivision.
//
// The level data (level9.js) hands out one cell at a time: a block, four lots,
// the houses on them, and the road bands on the block's south and west edges.
// This file keeps a ring of cells alive around the player and drops the ones
// behind them:
//
//   ring 0–NEAR_R (3×3 tiles, 36 m each)  full detail — houses, porches, fences,
//                                         trees, lamps, poles, pickups, fog
//   ring NEAR_R–FAR_R (16 more tiles)     silhouette only: a box for each house,
//                                         a blob for each tree. At 40–110 m in
//                                         FogExp2(0.024) you cannot tell.
//   beyond                                the fog, and nothing else
//
// Everything is a pure function of the cell, so a cell that streams out and back
// in comes back identical, and the player cannot tell where the ring ends. The
// one thing that must NOT be re-rolled is what has already happened (loot taken,
// notes read, houses entered), so those live on `level.taken` / `level.entered`.
//
// The rule of the level: the mist is the danger. Standing in a patch builds
// `inFog`; at FOG_SPAWN seconds the Mangled has a shape, closes, and touches
// you — a sanity cost and a shove, never a death. A lit porch, a lit lamp, or
// any house interior is a place the mist does not follow you into.
//
// The way out is north, on any street: every north–south road gets a LEVEL 11
// gantry every EXIT_EVERY blocks, a wall of mist under it, and arrow boards
// counting the miles down along the kerb. Consequences (sanity, toasts, sound)
// belong to main.js via `events`.

// ---------- bins: one material, one draw call, per tile ----------
// `cast`/`receive` are per bin, exactly as the merged single-mesh level had them.
const BIN_DEFS = {
  siding: { cast: true, receive: true },
  roof: { cast: true, receive: true },
  trim: { cast: true, receive: true },
  wood: { cast: true, receive: true },
  metal: { cast: true, receive: true },
  bark: { cast: true, receive: true },
  canopy: { cast: true, receive: true },
  foliage: { cast: true, receive: true },
  glass: { cast: false, receive: true },
  paper: { cast: false, receive: false },
  soil: { cast: false, receive: true },
  kerb: { cast: false, receive: true },
  walk: { cast: false, receive: true },
  wet: { cast: false, receive: true },
  wire: { cast: false, receive: false },
  emit: { cast: false, receive: false },
  glow: { cast: false, receive: false },
  sign: { cast: false, receive: false },
  signArrow: { cast: false, receive: false },
  wheat: { cast: false, receive: true }
}
// Ground bins are instanced: one cell of street, repeated.
const GROUND_BINS = ['asphalt', 'lawn', 'walk', 'kerb', 'wet']
const FAR_BINS = ['siding', 'roof', 'bark', 'canopy']

const MAX_LAMPS = 140
const MAX_FOG = 48
const MAX_MOTHS = 96
const GROUND_CELLS = 7         // 7×7 cells = 252 m of seamless street around you

const GREY = 0x2a2c2b
const UP = new THREE.Vector3(0, 1, 0)
const TAU = Math.PI * 2

// tree palettes: bark is matte near-black at midnight, canopies four shades of
// dark green so a street of trees is not one silhouette repeated
const BARK_HEX = [0x2a2622, 0x241f1c, 0x322b24, 0x1e1b18]
const LEAF_HEX = [0x1e2a1a, 0x22301d, 0x18231a, 0x26321f, 0x1a2418]
const LEAF_DECAL = [0x2e2517, 0x261f14, 0x352a19, 0x201b12]
const LEAF_ROAD = [0x33291a, 0x2a2316, 0x3c2f1c, 0x241f16]

const _col = new THREE.Color()
const _m1 = new THREE.Matrix4()
const _m2 = new THREE.Matrix4()
const _m3 = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _v = new THREE.Vector3()
const _s = new THREE.Vector3()
const _sc = new THREE.Vector3()

export function buildLevel9(level, tex) {
  const group = new THREE.Group()
  group.name = 'level9'
  const disposables = { geo: [], mat: [], tex: [] }
  const track = (o, k) => { disposables[k].push(o); return o }
  const std = (o) => track(new THREE.MeshStandardMaterial(o), 'mat')
  const stdVC = (o) => std({ vertexColors: true, ...o })
  const basic = (o) => track(new THREE.MeshBasicMaterial(o), 'mat')

  // ---------- materials (created once, shared by every tile) ----------
  const MAT = {}
  MAT.asphalt = stdVC({ map: tex.highwayAsphalt.map, bumpMap: tex.highwayAsphalt.bump, bumpScale: 0.55, roughness: 0.82, metalness: 0.06 })
  MAT.wet = stdVC({ map: tex.highwayAsphalt.map, roughness: 0.05, metalness: 0.66, color: 0x6b737a, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  MAT.walk = stdVC({ map: tex.sidewalk.map, bumpMap: tex.sidewalk.bump, bumpScale: 0.3, roughness: 0.9, metalness: 0.02 })
  MAT.kerb = stdVC({ map: tex.concrete.map, bumpMap: tex.concrete.bump, bumpScale: 0.3, roughness: 0.94, metalness: 0.02 })
  MAT.lawn = stdVC({ map: tex.lawn.map, roughness: 1, metalness: 0 })
  MAT.siding = stdVC({ map: tex.siding.map, bumpMap: tex.siding.bump, bumpScale: 0.28, roughness: 0.88, metalness: 0.02 })
  MAT.roof = stdVC({ map: tex.shingle.map, roughness: 0.95, metalness: 0.03 })
  MAT.trim = stdVC({ roughness: 0.62, metalness: 0.04 })
  MAT.wood = stdVC({ map: tex.hotelWood, roughness: 0.82, metalness: 0.03 })
  MAT.metal = stdVC({ map: tex.rust, roughness: 0.48, metalness: 0.72 })
  // Trees: bark is a matte near-black at midnight, and the canopy is faceted so
  // the street reads as separate crowns instead of one smooth green mass.
  MAT.bark = stdVC({ roughness: 0.96, metalness: 0 })
  MAT.canopy = stdVC({ roughness: 1, metalness: 0, flatShading: true })
  MAT.foliage = stdVC({ map: tex.lawn.map, roughness: 1, metalness: 0 })
  MAT.glass = stdVC({ color: 0x05070a, roughness: 0.12, metalness: 0.55, transparent: true, opacity: 0.74 })
  MAT.paper = stdVC({ map: tex.paper, roughness: 0.92, metalness: 0, side: THREE.DoubleSide })
  MAT.soil = stdVC({ map: tex.lawn.map, roughness: 1, metalness: 0 })
  MAT.wire = stdVC({ roughness: 0.7, metalness: 0.4 })
  MAT.emit = basic({ vertexColors: true, toneMapped: false })
  MAT.glow = basic({ map: tex.glowSpot, vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
  MAT.sign = stdVC({ map: tex.streetSigns, roughness: 0.7, metalness: 0.2, side: THREE.DoubleSide })
  // Retroreflective arrow boards: the artwork is its own emissive map, so the
  // gantry glows the way a sign does when a headlight finds it — except nothing
  // here has a headlight, and there are a hundred of them.
  MAT.wheat = stdVC({ map: tex.cropSprig, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.94, metalness: 0 })
  MAT.signArrow = stdVC({
    map: tex.arrowSigns, emissiveMap: tex.arrowSigns, emissive: 0xffffff, emissiveIntensity: 0.34,
    roughness: 0.62, metalness: 0.16, side: THREE.DoubleSide
  })

  // ---------- the sink: whatever cell is being built right now ----------
  const warnedBins = new Set()
  let SINK = null
  function B(name) {
    let b = SINK.get(name)
    if (!b) { b = new BinBuilder(name); SINK.set(name, b) }
    return b
  }
  function tintOf(hex) { _col.set(hex); return _col }

  // ---- primitive wrappers (world space) ----
  function pbox(name, hex, w, h, d, x, y, z, ry = 0, uvPer = 2.4) {
    const b = B(name), c = tintOf(hex)
    setTransform(b, frameInto(_m1, x, y, z, ry))
    box(b, w, h, d, c.r, c.g, c.b, uvPer)
    setTransform(b, null)
  }
  function pcyl(name, hex, r0, r1, len, x, y, z, axis = 'y', seg = 8, caps = true) {
    const b = B(name), c = tintOf(hex)
    if (axis === 'y') frameInto(_m1, x, y, z, 0)
    else if (axis === 'x') { _m1.makeRotationZ(-Math.PI / 2); _m1.setPosition(x, y, z) }
    else { _m1.makeRotationX(Math.PI / 2); _m1.setPosition(x, y, z) }
    setTransform(b, _m1)
    cylinder(b, r0, r1, len, seg, c.r, c.g, c.b, caps)
    setTransform(b, null)
  }
  function pslab(name, hex, w, d, x, y, z, ry = 0) {
    const b = B(name), c = tintOf(hex)
    _m1.makeRotationY(ry)
    setTransform(b, frameInto(_m1, x, y, z, 0))
    slab(b, w, d, c.r, c.g, c.b)
    setTransform(b, null)
  }
  function pquad(name, hex, w, h, x, y, z, ry = 0) {
    const b = B(name), c = tintOf(hex)
    setTransform(b, frameInto(_m1, x, y, z, ry))
    plane(b, w, h, c.r, c.g, c.b)
    setTransform(b, null)
  }
  // House-local frame. `local` is a matrix in the house's own axes (build it
  // with localMatrix); the result is Ry(yaw)·local, moved to the house centre.
  // rotateY(yaw) sends house-local +x to −t, which is why a local x offset
  // (doorT) reads as centre − t·doorT in world space.
  function localM(f, local) {
    _m1.makeRotationY(f.yaw)
    _m1.multiply(local)
    const e = _m1.elements
    _m1.setPosition(f.cx + e[12], e[13], f.cz + e[14])
    return _m1
  }
  // T(px,py,pz)·Ry(ry) in one reusable scratch matrix (_m3)
  function localMatrix(px = 0, py = 0, pz = 0, ry = 0) {
    _m3.makeRotationY(ry)
    if (px || py || pz) _m3.premultiply(_m2.makeTranslation(px, py, pz))
    return _m3
  }
  function lbox(name, hex, sx, sy, sz, px, py, pz, f, uvPer = 2.4) {
    const b = B(name), c = tintOf(hex)
    setTransform(b, localM(f, localMatrix(px, py, pz)))
    box(b, sx, sy, sz, c.r, c.g, c.b, uvPer)
    setTransform(b, null)
  }
  function lcollide(sx, sz, px, pz, f, out) {
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw)
    const pts = [[px - sx / 2, pz - sz / 2], [px + sx / 2, pz - sz / 2], [px + sx / 2, pz + sz / 2], [px - sx / 2, pz + sz / 2]]
      .map(([x, z]) => [x * c + z * s + f.cx, -x * s + z * c + f.cz])
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1])
    out.push({ minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) })
  }

  // ---------- shared pick-up meshes ----------
  const useBox = track(new THREE.BoxGeometry(1, 1, 1), 'geo')
  // DoubleSide: standing inside a use volume (the fieldGate box leans out
  // toward the street) must still register — front-side-only culls every face
  // seen from within and blanks the prompt right at the stile
  const useMat = basic({ color: 0xffffff, side: THREE.DoubleSide })
  const ringGeo = track(new THREE.RingGeometry(0.2, 0.28, 24), 'geo')
  ringGeo.rotateX(-Math.PI / 2)
  const ringMat = basic({ color: 0xffe9b0, transparent: true, opacity: 0.45, depthWrite: false })
  const noteGeo = track(new THREE.PlaneGeometry(0.24, 0.32), 'geo')
  const noteMat = std({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide })

  // ============================ tree kit ============================
  function limb(m, len, r0, r1, seg, c) {
    setTransform(B('bark'), m)
    cylinder(B('bark'), r0, r1, len, seg, c.r, c.g, c.b, false)
    setTransform(B('bark'), null)
  }
  function growTree(m, len, r, depth, rnd, c, maxDepth) {
    limb(m, len, r, r * 0.58, Math.max(3, 6 - depth), c)
    if (depth >= maxDepth || len < 0.3) return
    const n = depth === 0 ? 3 + ((rnd() * 1.6) | 0) : rnd() < 0.62 ? 2 : 3
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rnd() * 1.1
      const tilt = 0.42 + rnd() * 0.62
      const child = m.clone()
        .multiply(_m3.makeTranslation(0, len * (0.72 + rnd() * 0.26), 0))
        .multiply(_m2.makeRotationY(a))
        .multiply(new THREE.Matrix4().makeRotationZ(tilt))
      growTree(child, len * (0.58 + rnd() * 0.18), r * 0.6, depth + 1, rnd, c, maxDepth)
    }
  }
  function buildTree(tr, colliders, detail) {
    const rnd = mulberry32((((tr.seed * 8191) | 0) ^ (level.seed | 0)) >>> 0)
    const barkC = tintOf(BARK_HEX[(rnd() * BARK_HEX.length) | 0])
    const base = new THREE.Matrix4().makeRotationY(rnd() * TAU)
    base.multiply(new THREE.Matrix4().makeRotationZ(tr.lean || 0))
    base.setPosition(tr.x, 0, tr.z)
    const trunkLen = tr.h * (tr.kind === 'pine' ? 0.34 : 0.42)
    const trunkR = 0.13 + tr.h * 0.016
    if (detail === 'far') {
      // one trunk, one blob: a silhouette is all you get through 40 m of fog
      const thin = tintOf(0x241f1c)
      setTransform(B('bark'), base)
      cylinder(B('bark'), trunkR, trunkR * 0.5, tr.h * 0.6, 4, thin.r, thin.g, thin.b, false)
      setTransform(B('bark'), null)
      if (tr.kind !== 'bare') {
        const leaf = tintOf(LEAF_HEX[0])
        _m1.makeScale(1, 0.85, 1)
        _m1.setPosition(tr.x, tr.h * 0.72, tr.z)
        setTransform(B('canopy'), _m1)
        blob(B('canopy'), tr.spread * 0.72, leaf.r, leaf.g, leaf.b)
        setTransform(B('canopy'), null)
      }
      return
    }
    if (tr.kind === 'pine') {
      limb(base, tr.h * 0.92, trunkR, trunkR * 0.35, 6, barkC)
      for (let i = 0; i < 4; i++) {
        const y = tr.h * (0.24 + i * 0.19)
        const rr = tr.spread * (1.05 - i * 0.2)
        const hh = tr.h * 0.34
        const c = tintOf(LEAF_HEX[(i + 1) % LEAF_HEX.length])
        frameInto(_m1, tr.x, y + hh * 0.35, tr.z, rnd() * TAU)
        setTransform(B('canopy'), _m1)
        cone(B('canopy'), rr, hh, 8, c.r, c.g, c.b)
        setTransform(B('canopy'), null)
      }
    } else {
      growTree(base, trunkLen, trunkR, 0, rnd, barkC, 3)
      if (tr.kind !== 'bare') {
        const blobs = 4 + ((rnd() * 3) | 0)
        for (let i = 0; i < blobs; i++) {
          const a = rnd() * TAU, rr = rnd() * tr.spread * 0.55
          const c = tintOf(LEAF_HEX[(rnd() * LEAF_HEX.length) | 0])
          _m1.makeScale(1, 0.78, 1)
          _m1.setPosition(tr.x + Math.cos(a) * rr, tr.h * (0.58 + rnd() * 0.34), tr.z + Math.sin(a) * rr)
          setTransform(B('canopy'), _m1)
          blob(B('canopy'), tr.spread * (0.42 + rnd() * 0.34), c.r, c.g, c.b)
          setTransform(B('canopy'), null)
        }
      } else {
        // a dead one: a couple of snapped stubs, nothing else
        for (let i = 0; i < 3; i++) {
          const a = rnd() * TAU
          _m1.makeRotationY(a)
          _m1.multiply(_m3.makeRotationZ(0.9 + rnd() * 0.5))
          _m1.setPosition(tr.x + Math.cos(a) * 0.18, tr.h * (0.4 + rnd() * 0.35), tr.z + Math.sin(a) * 0.18)
          setTransform(B('bark'), _m1)
          cylinder(B('bark'), 0.06, 0.02, tr.h * 0.22, 3, barkC.r, barkC.g, barkC.b, false)
          setTransform(B('bark'), null)
        }
      }
    }
    // the trunk is a wall you walk into, not through
    colliders.push({ minX: tr.x - 0.26, maxX: tr.x + 0.26, minZ: tr.z - 0.26, maxZ: tr.z + 0.26 })
    // a pit in the sidewalk for the street trees, bare earth for the rest
    if (tr.pit) {
      pbox('soil', 0x2b2a22, 1.5, 0.06, 1.5, tr.x, 0.115, tr.z, 0, 1.2)
      pbox('kerb', 0x6e6c64, 1.66, 0.14, 0.1, tr.x, 0.1, tr.z - 0.78)
      pbox('kerb', 0x6e6c64, 1.66, 0.14, 0.1, tr.x, 0.1, tr.z + 0.78)
      pbox('kerb', 0x6e6c64, 0.1, 0.14, 1.66, tr.x - 0.78, 0.1, tr.z)
      pbox('kerb', 0x6e6c64, 0.1, 0.14, 1.66, tr.x + 0.78, 0.1, tr.z)
    } else {
      pslab('soil', 0x2a2921, tr.spread * 0.9, tr.spread * 0.8, tr.x, 0.125, tr.z, rnd() * TAU)
    }
  }

  // ============================ house kit ============================
  const WIN = { w: 1.02, h: 1.24 }
  function windowAt(f, h, face, t, y, w = WIN.w, hh = WIN.h) {
    let px = 0, pz = 0, ry = 0
    if (face === 'front') { px = t; pz = h.d / 2 + 0.02; ry = 0 }
    else if (face === 'left') { px = -h.w / 2 - 0.02; pz = t; ry = -Math.PI / 2 }
    else { px = h.w / 2 + 0.02; pz = t; ry = Math.PI / 2 }
    // glass: rotate about its own origin first, then move it into place —
    // rotating after the translate swings the pane around the house centre and
    // leaves the side windows floating out in the yard
    const c = tintOf(0x0a0d12)
    setTransform(B('glass'), localM(f, localMatrix(px, y, pz, ry)))
    plane(B('glass'), w, hh, c.r, c.g, c.b)
    setTransform(B('glass'), null)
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
    if (face === 'front') lbox('trim', h.trimHex, w + 0.24, 0.07, 0.16, t, y - hh / 2 - 0.09, h.d / 2 + 0.06, f)
  }

  function buildHouse(h, ctx) {
    const f = { cx: h.cx, cz: h.cz, yaw: h.yaw }
    const { colliders, pickups } = ctx
    const w = h.w, d = h.d, hh = h.h
    const wallT = 0.24
    // foundation + floor: the skirt tops out under the floorboards, not through
    // them, or you stand in the house looking at your own knees
    lbox('kerb', 0x83827a, w + 0.5, 0.24, d + 0.5, 0, 0.12, 0, f)
    // ---- shell ----
    lbox('siding', h.paint, w, hh, wallT, 0, hh / 2, -d / 2 + wallT / 2, f)
    lbox('siding', h.paint, wallT, hh, d - wallT * 2, -w / 2 + wallT / 2, hh / 2, 0, f)
    lbox('siding', h.paint, wallT, hh, d - wallT * 2, w / 2 - wallT / 2, hh / 2, 0, f)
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
    lcollide(w, wallT, 0, -d / 2 + wallT / 2, f, colliders)
    lcollide(wallT, d, -w / 2 + wallT / 2, 0, f, colliders)
    lcollide(wallT, d, w / 2 - wallT / 2, 0, f, colliders)
    if (h.enterable) {
      const lw = (doorX - doorHalf) - (-w / 2), rw = (w / 2) - (doorX + doorHalf)
      if (lw > 0.1) lcollide(lw, wallT, -w / 2 + lw / 2, d / 2 - wallT / 2, f, colliders)
      if (rw > 0.1) lcollide(rw, wallT, w / 2 - rw / 2, d / 2 - wallT / 2, f, colliders)
    } else {
      lcollide(w, wallT, 0, d / 2 - wallT / 2, f, colliders)
    }
    // corner boards
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) lbox('trim', h.trimHex, 0.16, hh, 0.16, sx * (w / 2 - 0.04), hh / 2, sz * (d / 2 - 0.04), f)

    // ---- roof ----
    const y0 = hh
    if (h.roof === 'gable') {
      const c = tintOf(h.roofHex)
      setTransform(B('roof'), localM(f, localMatrix(0, y0, 0)))
      gable(B('roof'), w + 0.5, d + 0.5, h.ridge, c.r, c.g, c.b)
      setTransform(B('roof'), null)
      for (const sz of [-1, 1]) lbox('trim', h.trimHex, w + 0.56, 0.14, 0.1, 0, y0 + 0.02, sz * (d / 2 + 0.25), f)
    } else if (h.roof === 'hip') {
      const c = tintOf(h.roofHex)
      _m1.makeRotationY(f.yaw)
      _m1.scale(_s.set(w / 2 + 0.3, h.ridge, d / 2 + 0.3))
      _m1.setPosition(f.cx + _m1.elements[12], y0 + h.ridge / 2, f.cz + _m1.elements[14])
      setTransform(B('roof'), _m1)
      cone(B('roof'), 1, 1, 4, c.r, c.g, c.b)
      setTransform(B('roof'), null)
    } else {
      lbox('roof', h.roofHex, w + 0.6, 0.22, d + 0.6, 0, y0 + 0.11, 0, f)
      for (const sz of [-1, 1]) lbox('trim', h.trimHex, w + 0.6, 0.42, 0.12, 0, y0 + 0.32, sz * (d / 2 + 0.3), f)
      for (const sx of [-1, 1]) lbox('trim', h.trimHex, 0.12, 0.42, d + 0.6, sx * (w / 2 + 0.3), y0 + 0.32, 0, f)
    }
    if (h.roof !== 'flat' && h.w > 8.2) lbox('kerb', 0x6e6c64, 0.62, 1.5, 0.62, w * 0.28, y0 + h.ridge * 0.55, -d * 0.18, f)

    // ---- windows ----
    for (const win of h.windows) windowAt(f, h, win.face, win.t, win.y, win.w, win.h)
    if (h.boarded) {
      for (const win of h.windows.filter((x) => x.face === 'front')) {
        for (let k = -1; k <= 1; k++) lbox('wood', 0x4a4238, win.w + 0.3, 0.16, 0.06, win.t, win.y + k * 0.36, d / 2 + 0.1, f)
      }
    }

    // ---- the door ----
    const stepZ = d / 2 + 0.28
    lbox('kerb', 0x7c7b74, 1.5, 0.16, 0.62, doorX, 0.14, stepZ, f)
    lbox('trim', h.trimHex, 0.1, 2.16, 0.14, doorX - doorHalf - 0.05, 1.08, d / 2 + 0.02, f)
    lbox('trim', h.trimHex, 0.1, 2.16, 0.14, doorX + doorHalf + 0.05, 1.08, d / 2 + 0.02, f)
    lbox('trim', h.trimHex, doorHalf * 2 + 0.2, 0.12, 0.14, doorX, 2.16, d / 2 + 0.02, f)
    if (h.enterable) {
      // leaf swung inwards, hinges on the left
      const c = tintOf(h.doorHex)
      // hinges on the left: T(door)·Ry(−1.28)·T(half leaf)
      _m3.makeRotationY(-1.28).multiply(_m2.makeTranslation(h.doorW / 2, 0, 0))
      _m3.premultiply(_m2.makeTranslation(doorX - doorHalf, 1.06, d / 2 - 0.12))
      setTransform(B('wood'), localM(f, _m3))
      box(B('wood'), h.doorW, 2.04, 0.07, c.r, c.g, c.b, 2.4)
      setTransform(B('wood'), null)
      lbox('wood', 0x33261c, 1.1, 0.02, 2.0, doorX, 0.31, d / 2 - 1.2, f)
    } else {
      lbox('wood', h.doorHex, h.doorW, 2.04, 0.07, doorX, 1.06, d / 2 + 0.01, f)
      lbox('metal', 0x8a7a4a, 0.07, 0.07, 0.07, doorX + doorHalf - 0.14, 1.04, d / 2 + 0.08, f)
    }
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
      lbox('metal', 0x2e2a24, 0.16, 0.24, 0.16, doorX, 2.28, d / 2 + 0.2, f)
    }

    // ---- the porch light nobody pays for ----
    if (h.porchLit) {
      const yaw = h.yaw
      const lx = h.doorT, lz = h.d / 2 + 0.42
      const c = Math.cos(yaw), s = Math.sin(yaw)
      const gx = lx * c + lz * s + h.cx, gz = -lx * s + lz * c + h.cz
      pbox('emit', 0xffe6bc, 0.12, 0.16, 0.12, gx, 2.3, gz)
      pquad('glow', 0xffdfae, 1.9, 1.9, gx, 2.2, gz, yaw)
      pslab('glow', 0xffd9a4, 2.6, 2.6, gx, 0.14, gz)
      ctx.porches.push({ x: gx, z: gz, y: 2.3, state: 'on', value: 1, tubeIdx: null, porch: true })
    }

    // ---- interior ----
    if (h.enterable) buildInterior(f, h)
  }

  // Furniture, sized to fit through the doorway it will never have to.
  function buildInterior(f, h) {
    const w = h.w, d = h.d
    const backZ = -d / 2 + 0.7
    const sx = -w / 2 + 0.75
    lbox('trim', 0x4a4a42, 1.5, 0.36, 0.72, sx, 0.42, 0.2, f)
    lbox('trim', 0x45453d, 1.5, 0.42, 0.18, sx, 0.78, 0.52, f)
    for (const s of [-1, 1]) lbox('trim', 0x4a4a42, 0.16, 0.2, 0.72, sx + s * 0.72, 0.62, 0.2, f)
    lbox('wood', 0x3a2c20, 1.0, 0.06, 0.5, sx + 1.35, 0.44, 0.2, f)
    for (const a of [-1, 1]) for (const b of [-1, 1]) lbox('wood', 0x33271c, 0.06, 0.16, 0.06, sx + 1.35 + a * 0.42, 0.36, 0.2 + b * 0.18, f)
    lbox('wood', 0x241b14, 0.9, 0.46, 0.42, sx + 2.6, 0.23, 0.2, f)
    lbox('glass', 0x0b0e12, 0.62, 0.44, 0.06, sx + 2.6, 0.82, 0.2, f)
    lbox('trim', 0x241b14, 0.7, 0.1, 0.5, sx + 2.6, 0.55, 0.2, f)
    lbox('wood', 0x2e241a, 1.42, 0.34, 2.0, w / 2 - 1.0, 0.36, backZ - 0.2, f)
    lbox('trim', 0xb8b4a4, 1.34, 0.18, 1.9, w / 2 - 1.0, 0.6, backZ - 0.2, f)
    lbox('trim', 0xd8d4c4, 1.2, 0.12, 0.5, w / 2 - 1.0, 0.72, backZ + 0.5, f)
    lbox('wood', 0x3a2c20, 1.5, 0.7, 0.08, w / 2 - 1.0, 0.35, backZ + 0.82, f)
    lbox('trim', 0x8f8a7c, 2.2, 0.86, 0.62, -w / 2 + 1.4, 0.43, backZ - 0.3, f)
    lbox('kerb', 0x6f6b60, 2.2, 0.06, 0.66, -w / 2 + 1.4, 0.89, backZ - 0.3, f)
    lbox('trim', 0xc8c4b4, 0.8, 1.9, 0.7, -w / 2 + 0.55, 0.95, backZ - 0.32, f)
    lbox('metal', 0x8a8678, 0.06, 0.5, 0.06, -w / 2 + 0.92, 1.3, backZ + 0.02, f)
    lbox('trim', 0x5a4a3a, 2.4, 0.02, 1.8, sx + 1.4, 0.25, 0.25, f)
    lbox('trim', 0xd8d4c4, 0.34, 0.34, 0.06, h.doorT - h.doorW / 2 - 0.55, 2.05, d / 2 - 0.4, f)
  }

  // ============================ yards & signs ============================
  function buildYard(lot, rng) {
    const h = lot.house
    if (!h) return
    const n = { x: lot.nx, z: lot.nz }
    const t = { x: -n.z, z: n.x }
    const frontX = lot.cx + n.x * (lot.x1 - lot.x0) / 2
    const frontZ = lot.cz + n.z * (lot.z1 - lot.z0) / 2
    const doorX = h.cx - t.x * h.doorT + n.x * (h.d / 2)
    const doorZ = h.cz - t.z * h.doorT + n.z * (h.d / 2)
    const wl = Math.abs((frontX - doorX) * n.x + (frontZ - doorZ) * n.z)
    if (wl > 0.4) {
      const mx = (doorX + frontX) / 2, mz = (doorZ + frontZ) / 2
      pbox('walk', 0x82817a, Math.abs(t.x) * 1.1 + Math.abs(n.x) * wl, 0.12, Math.abs(t.z) * 1.1 + Math.abs(n.z) * wl, mx, 0.09, mz, 0, 2)
    }
    // front boundary: picket, chain or hedge (never both), always with a gate
    // cut where the walkway actually meets the street
    const fenceLen = (lot.x1 - lot.x0) - 0.2
    const gate = 1.4
    const gateT = THREE.MathUtils.clamp((doorX - frontX) * t.x + (doorZ - frontZ) * t.z, -fenceLen / 2 + 0.4, fenceLen / 2 - 0.4)
    const inGate = (along) => Math.abs(along - gateT) < gate / 2
    if (lot.fence === 'picket') {
      const posts = Math.floor(fenceLen / 0.26)
      for (let i = 0; i < posts; i++) {
        const along = -fenceLen / 2 + 0.13 + i * 0.26
        if (inGate(along)) continue
        pbox('wood', 0xb8b4a4, Math.abs(t.x) * 0.07 + Math.abs(n.x) * 0.03, 1.02, Math.abs(t.z) * 0.07 + Math.abs(n.z) * 0.03,
          frontX + t.x * along - n.x * 0.1, 0.6, frontZ + t.z * along - n.z * 0.1)
      }
      for (const side of [-1, 1]) {
        const len = Math.max(0, (side < 0 ? gateT + fenceLen / 2 : fenceLen / 2 - gateT) - gate / 2)
        if (len < 0.2) continue
        const mid = gateT + side * (gate / 2 + len / 2)
        pbox('wood', 0xb8b4a4, Math.abs(t.x) * len + Math.abs(n.x) * 0.03, 0.07, Math.abs(t.z) * len + Math.abs(n.z) * 0.03,
          frontX + t.x * mid - n.x * 0.1, 0.82, frontZ + t.z * mid - n.z * 0.1)
      }
    } else if (lot.fence === 'chain') {
      for (let along = -fenceLen / 2; along <= fenceLen / 2; along += 2.4) {
        if (inGate(along)) continue
        pcyl('metal', 0x6a6a68, 0.04, 0.04, 1.3, frontX + t.x * along - n.x * 0.08, 0, frontZ + t.z * along - n.z * 0.08, 'y', 6)
      }
      for (const side of [-1, 1]) {
        const len = Math.max(0, (side < 0 ? gateT + fenceLen / 2 : fenceLen / 2 - gateT) - gate / 2)
        if (len < 0.2) continue
        const mid = gateT + side * (gate / 2 + len / 2)
        pbox('metal', 0x6a6a68, Math.abs(t.x) * len + Math.abs(n.x) * 0.03, 0.03, Math.abs(t.z) * len + Math.abs(n.z) * 0.03,
          frontX + t.x * mid, 1.24, frontZ + t.z * mid)
      }
    } else if (lot.hedge) {
      for (const side of [-1, 1]) {
        const len = Math.max(0, (side < 0 ? gateT + fenceLen / 2 : fenceLen / 2 - gateT) - gate / 2)
        if (len < 0.2) continue
        const mid = gateT + side * (gate / 2 + len / 2)
        pbox('foliage', 0x2b3a24, Math.abs(t.x) * len + Math.abs(n.x) * 0.8, 0.86, Math.abs(t.z) * len + Math.abs(n.z) * 0.8,
          frontX + t.x * mid, 0.5, frontZ + t.z * mid)
      }
    }
    // the driveway: a slab of concrete down one side of the front yard, empty
    if (lot.drive) {
      const aOff = lot.drive * (h.w / 2 - 1.15)
      const len = LOT / 2 - Math.abs((h.cx - lot.cx) * n.x + (h.cz - lot.cz) * n.z) + 0.1
      const mid = n.x === 0
        ? { x: h.cx + t.x * aOff, z: lot.cz + n.z * (LOT / 2 - len / 2) }
        : { x: lot.cx + n.x * (LOT / 2 - len / 2), z: h.cz + t.z * aOff }
      pbox('kerb', 0x8a8880, Math.abs(t.x) * 2.7 + Math.abs(n.x) * len, 0.1, Math.abs(t.z) * 2.7 + Math.abs(n.z) * len, mid.x, 0.075, mid.z, 0, 1.5)
      for (const s2 of [-1, 1]) {
        pbox('kerb', 0x5c5a54, Math.abs(t.x) * 0.34 + Math.abs(n.x) * len * 0.9, 0.02, Math.abs(t.z) * 0.34 + Math.abs(n.z) * len * 0.9,
          mid.x + t.x * s2 * 0.78, 0.13, mid.z + t.z * s2 * 0.78, 0, 1.2)
      }
    }
    if (lot.mailbox) {
      const mx = frontX - t.x * 0.9, mz = frontZ - t.z * 0.9
      pbox('wood', 0x4a3a28, 0.09, 1.05, 0.09, mx, 0.55, mz)
      pbox('metal', 0x55585a, Math.abs(t.x) * 0.36 + Math.abs(n.x) * 0.2, 0.2, Math.abs(t.z) * 0.36 + Math.abs(n.z) * 0.2, mx, 1.16, mz)
    }
    for (const b of lot.bushes) {
      const c = tintOf(0x2c3b24)
      _m1.makeScale(1, 0.8, 1)
      _m1.setPosition(b.x, b.r * 0.7, b.z)
      setTransform(B('foliage'), _m1)
      blob(B('foliage'), b.r, c.r, c.g, c.b)
      setTransform(B('foliage'), null)
    }
  }

  // ---------- the field lot: the walkway out of the suburb ----------
  // On the arrival block one lot is not a yard. A gravel path runs in off the
  // sidewalk, a stile crosses it, and wheat stands on the far side — the wiki's
  // own way down into Level 10. It is also the only warm colour on the street.
  function wheatTuft(x, z, w, h, rot, hex) {
    const b = B('wheat'), c = tintOf(hex)
    const hw = w / 2
    const ax = Math.cos(rot) * hw, az = Math.sin(rot) * hw
    const bx = Math.cos(rot + Math.PI / 2) * hw, bz = Math.sin(rot + Math.PI / 2) * hw
    for (let k = 0; k < 2; k++) {
      const ux = k ? bx : ax, uz = k ? bz : az
      const v0 = b.vert(x - ux, 0.13, z - uz, 0, 1, 0, 0, 0, c.r, c.g, c.b)
      const v1 = b.vert(x + ux, 0.13, z + uz, 0, 1, 0, 1, 0, c.r, c.g, c.b)
      const v2 = b.vert(x + ux, 0.13 + h, z + uz, 0, 1, 0, 1, 1, c.r, c.g, c.b)
      const v3 = b.vert(x - ux, 0.13 + h, z - uz, 0, 1, 0, 0, 1, c.r, c.g, c.b)
      b.quad(v0, v1, v2, v3)
    }
  }
  function buildFieldLot(lot, ctx) {
    const rng2 = mulberry32(level.hash2(level.seed ^ 0x77a1, lot.lx, lot.lz) >>> 0)
    const nx = lot.nx, nz = lot.nz            // (0, 1): out toward the street
    const tx = -nz, tz = nx
    const wLot = lot.x1 - lot.x0, dLot = lot.z1 - lot.z0
    const pathW = 1.7
    // the lot itself: mown verge, then the crop standing in it
    pbox('lawn', 0x5f6a4c, wLot, 0.1, dLot, lot.cx, 0.055, lot.cz, 0, 3)
    for (let z = lot.z0 + 0.5; z < lot.z1 - 0.5; z += 0.62) {
      for (let x = lot.x0 + 0.5; x < lot.x1 - 0.5; x += 0.52) {
        if (Math.abs((x - lot.cx) * tx + (z - lot.cz) * tz) < pathW / 2 + 0.25) continue
        if ((z - lot.z0) < 0.9) continue
        const along = (x - lot.cx) * tx + (z - lot.cz) * tz
        const outwd = (x - lot.cx) * nx + (z - lot.cz) * nz
        if (outwd > dLot / 2 - 1.1) continue
        const h = 0.62 + rng2() * 0.34
        wheatTuft(x + (rng2() - 0.5) * 0.3, z + (rng2() - 0.5) * 0.3, 0.6 + rng2() * 0.3, h,
          rng2() * Math.PI * 2, rng2() < 0.5 ? 0x9a8a52 : 0x8e7f4a)
        void along
      }
    }
    // the gravel walk in off the street
    pbox('walk', 0x8a8478, pathW, 0.14, dLot / 2 + 0.4, lot.cx, 0.09, lot.cz + nz * dLot / 4, 0, 2)
    // posts and rails either side of the path down to the stile
    for (const s of [-1, 1]) {
      pbox('wood', 0x6a6252, 0.1, 0.9, 0.1, lot.cx + tx * s * (pathW / 2 + 0.15), 0.55, lot.cz + nz * (dLot / 4 + 1.4), 0, 1.4)
    }
    // the stile: three steps and a top rail you put your hand on
    const sx = lot.cx, sz = lot.cz + nz * (dLot / 4)
    for (const s of [-1, 1]) {
      pbox('wood', 0x7a6a52, 0.16, 1.25, 0.16, sx + tx * s * (pathW / 2 + 0.2), 0.62, sz, 0, 1.4)
    }
    for (const y of [0.42, 0.76, 1.1]) pbox('wood', 0x8a7a5c, pathW + 0.5, 0.11, 0.12, sx, y, sz, 0, 1.4)
    pbox('wood', 0x8a7a5c, pathW + 0.5, 0.09, 0.34, sx, 1.16, sz, 0, 1.4)
    // a lamp-less little board, so the way reads from the street
    pbox('wood', 0x5a4a34, 0.09, 1.3, 0.09, sx + tx * (pathW / 2 + 1.1), 0.65, lot.cz + nz * (dLot / 4 + 2.2), 0, 1.4)
    pbox('paper', 0xc0b48c, 0.7, 0.34, 0.04, sx + tx * (pathW / 2 + 1.1), 1.12, lot.cz + nz * (dLot / 4 + 2.2), 0, 1.2)
    // The use box leans out toward the street and carries an explicit range:
    // the stile sits ~3-4 m inside the lot, so the default 2.4 m prompt range
    // (and the raycaster's 4 m reach) never caught it from the sidewalk and
    // the level's exit read as a dead fence. Now [E] offers the climb from the
    // kerb, the sidewalk and anywhere on the path.
    ctx.uses.push({
      rec: { kind: 'fieldGate', prompt: 'Climb the <b>stile</b> into the wheat', range: 4.2 },
      x: sx, y: 1.0, z: sz + nz * 0.5, w: pathW + 1.0, h: 2.0, d: 3.0
    })
  }

  // Sign plate, both faces, mounted on its own post.
  function buildSign(sg, ctx) {
    const big = sg.kind === 'arrow'
    const postH = big ? 2.7 : 2.4
    pcyl('metal', 0x53565a, 0.055, 0.05, postH, sg.x, 0, sg.z, 'y', 6)
    const plateW = big ? 1.24 : 0.98   // 2:1, the shape of the arrow artwork
    const plateH = big ? 0.62 : 0.32
    const py = postH - plateH / 2 - 0.05
    const binName = sg.atlas === 'arrow' ? 'signArrow' : 'sign'
    const u0 = sg.atlas === 'arrow' ? sg.tile * 0.25 : (sg.tile % 2) * 0.5
    const u1 = sg.atlas === 'arrow' ? u0 + 0.25 : u0 + 0.5
    const v0 = sg.atlas === 'arrow' ? 0 : (sg.tile < 2 ? 0.5 : 0)
    const v1 = sg.atlas === 'arrow' ? 1 : v0 + 0.5
    for (const dir of [1, -1]) {
      const b = B(binName), c = tintOf(0xffffff)
      const yaw = sg.yaw + (dir < 0 ? Math.PI : 0)
      frameInto(_m1, sg.x + Math.sin(sg.yaw) * dir * 0.035, py, sg.z + Math.cos(sg.yaw) * dir * 0.035, yaw)
      setTransform(b, _m1)
      plane(b, plateW, plateH, c.r, c.g, c.b, u0, v0, u1, v1)
      setTransform(b, null)
    }
    pbox('metal', 0x3d4044, Math.abs(Math.sin(sg.yaw)) * 0.06 + Math.abs(Math.cos(sg.yaw)) * plateW, plateH,
      Math.abs(Math.cos(sg.yaw)) * 0.06 + Math.abs(Math.sin(sg.yaw)) * plateW, sg.x, py, sg.z)
    ctx.uses.push({
      rec: {
        kind: 'sign',
        prompt: big ? 'Read the <b>arrow board</b>' : 'Read the <b>street sign</b>',
        label: sg.label, final: sg.atlas === 'arrow' && sg.tile === 3, miles: sg.label
      },
      x: sg.x, y: py, z: sg.z, w: 1.2, h: 0.7, d: 1.2
    })
  }

  // ---------- the exit: a gantry over every north–south street ----------
  function buildExit(ex, ctx) {
    const { x, z, w } = ex
    const half = w / 2 + 0.75
    for (const s of [-1, 1]) {
      const px = x + s * half
      pcyl('metal', 0x4f5254, 0.13, 0.1, 6.5, px, 0, z, 'y', 6)
      ctx.colliders.push({ minX: px - 0.28, maxX: px + 0.28, minZ: z - 0.28, maxZ: z + 0.28 })
      // a warning stripe up the post, the way a gantry post has
      pbox('emit', 0x3a4a3c, 0.1, 0.5, 0.1, px, 1.1, z + 0.16)
    }
    pbox('metal', 0x46494c, half * 2 + 0.2, 0.24, 0.26, x, 6.42, z)
    // LEVEL 11, both faces, on a plate the shape of the artwork (2:1 — the
    // board is a highway sign, not a strip of bunting)
    const u0 = 3 * 0.25
    const bw = 4.4, bh = 2.1
    for (const dir of [1, -1]) {
      const b = B('signArrow'), c = tintOf(0xffffff)
      frameInto(_m1, x, 5.2, z + dir * 0.08, dir > 0 ? Math.PI : 0)
      setTransform(b, _m1)
      plane(b, bw, bh, c.r, c.g, c.b, u0, 0, u0 + 0.25, 1)
      setTransform(b, null)
    }
    pbox('metal', 0x3a3d3f, bw + 0.12, bh + 0.12, 0.14, x, 5.2, z)
    // hangers back up to the beam
    for (const s of [-1, 1]) pbox('metal', 0x4a4d4f, 0.1, 0.85, 0.1, x + s * (bw / 2 - 0.3), 5.9, z)
    // the board's own light, for the last twenty metres
    pbox('emit', 0x24382a, half * 2 - 0.5, 0.05, 0.05, x, 4.52, z)
    ctx.uses.push({
      rec: { kind: 'exit', prompt: 'Walk on into the <b>dark</b> — the signs say LEVEL 11' },
      x: x, y: 1.3, z: z + 1.4, w: w - 1.6, h: 2.6, d: 1.8, exit: true
    })
  }

  // ============================ one cell ============================
  // ctx = { colliders, uses, pickups, porches, lamps, fog, group }
  function buildCellMeshes(cell, detail) {
    const rng = mulberry32(level.hash2(level.seed ^ 0x2f1b3d, cell.kx, cell.kz) >>> 0)
    const ctx = {
      colliders: [], uses: [], pickups: [], porches: [],
      lamps: [], fog: [], group: null
    }
    const far = detail === 'far'

    if (far) {
      // ---- silhouettes only ----
      for (const h of cell.houses) {
        const c = tintOf(h.paint)
        _m1.makeRotationY(h.yaw)
        _m1.multiply(_m3.makeTranslation(0, h.h / 2, 0))
        _m1.setPosition(h.cx + _m1.elements[12], h.h / 2, h.cz + _m1.elements[14])
        setTransform(B('siding'), _m1)
        box(B('siding'), h.w, h.h, h.d, c.r, c.g, c.b, 2.4)
        setTransform(B('siding'), null)
        const rc = tintOf(h.roofHex)
        _m1.makeRotationY(h.yaw)
        _m1.multiply(_m3.makeTranslation(0, h.h, 0))
        _m1.setPosition(h.cx + _m1.elements[12], h.h, h.cz + _m1.elements[14])
        setTransform(B('roof'), _m1)
        if (h.roof === 'hip') gable(B('roof'), h.w + 0.5, h.d + 0.5, h.ridge, rc.r, rc.g, rc.b)
        else box(B('roof'), h.w + 0.55, h.roof === 'flat' ? 0.3 : h.ridge * 0.6, h.d + 0.55, rc.r, rc.g, rc.b, 2.4)
        setTransform(B('roof'), null)
      }
      for (const tr of cell.trees) buildTree(tr, ctx.colliders, 'far')
      for (const L of cell.lamps) {
        const c = tintOf(0x4a4c4c)
        frameInto(_m1, L.x, 0, L.z, 0)
        setTransform(B('metal'), _m1)
        cylinder(B('metal'), 0.11, 0.08, L.h, 4, c.r, c.g, c.b, false)
        setTransform(B('metal'), null)
      }
      return ctx
    }

    // ---- the block's own ground dressing ----
    for (const lot of cell.lots) { if (lot.field) buildFieldLot(lot, ctx); else buildYard(lot, rng) }
    for (const h of cell.houses) buildHouse(h, ctx)
    for (const tr of cell.trees) buildTree(tr, ctx.colliders, 'near')

    // ---- lamps: post + arm baked, head/halo/pool instanced ----
    for (const L of cell.lamps) {
      pcyl('metal', 0x4a4c4c, 0.11, 0.08, L.h, L.x, 0, L.z, 'y', 7)
      const ax = L.ax * L.arm, az = L.az * L.arm
      pbox('metal', 0x4a4c4c, Math.abs(L.ax) * L.arm + Math.abs(L.az) * 0.1 + 0.12, 0.09, Math.abs(L.az) * L.arm + Math.abs(L.ax) * 0.1 + 0.12,
        L.x + ax / 2, L.h + 0.06, L.z + az / 2)
      ctx.lamps.push(L)
    }

    // ---- the power line ----
    for (const p of cell.poles) {
      pcyl('bark', 0x332c25, 0.2, 0.135, p.h, p.x, 0, p.z, 'y', 6)
      pbox('bark', 0x2c2620, p.along === 'x' ? 0.12 : p.cross, 0.11, p.along === 'x' ? p.cross : 0.12, p.x, p.h - 0.26, p.z)
      for (const k of [-1, 0, 1]) {
        pbox('metal', 0x7d7a6e, 0.08, 0.11, 0.08, p.x + k * 0.55, p.h - 0.17, p.z)
      }
      ctx.colliders.push({ minX: p.x - 0.3, maxX: p.x + 0.3, minZ: p.z - 0.3, maxZ: p.z + 0.3 })
    }
    for (const w of cell.wires) {
      const len = Math.abs(w.z1 - w.z0)
      const segs = 9, segLen = len / segs, sag = 0.6
      for (let i = 0; i < segs; i++) {
        const tm = (i + 0.5) / segs
        const yMid = w.y - sag * Math.sin(Math.PI * tm)
        const zMid = w.z0 + (w.z1 - w.z0) * tm
        for (const k of [-1, 0, 1]) {
          pbox('wire', 0x14171a, 0.045, 0.045, segLen + 0.02, w.x0 + k * 0.55, yMid, zMid)
        }
      }
    }

    // ---- signs & exits ----
    for (const sg of cell.signs) buildSign(sg, ctx)
    for (const ex of cell.exits) buildExit(ex, ctx)

    // ---- ground detail ----
    for (const p of cell.puddles) pslab('wet', 0x7a828a, p.rx * 2, p.rz * 2, p.x, 0.045, p.z, p.rot)
    for (const l of cell.leaves) {
      const c = tintOf(LEAF_ROAD[(rng() * 4) | 0])
      _m1.makeRotationY(l.rot)
      setTransform(B('paper'), frameInto(_m1, l.x, 0.128, l.z, 0))
      slab(B('paper'), l.s * 1.6, l.s, c.r, c.g, c.b)
      setTransform(B('paper'), null)
    }
    for (const l of cell.drifts) {
      const c = tintOf(LEAF_DECAL[(rng() * 4) | 0])
      _m1.makeRotationY(l.rot)
      setTransform(B('paper'), frameInto(_m1, l.x, 0.128, l.z, 0))
      slab(B('paper'), l.s * 1.7, l.s, c.r, c.g, c.b)
      setTransform(B('paper'), null)
    }
    for (const hy of cell.hydrants) {
      pcyl('metal', 0x7a2a22, 0.13, 0.13, 0.62, hy.x, 0, hy.z, 'y', 8)
      pcyl('metal', 0x7a2a22, 0.15, 0.09, 0.12, hy.x, 0.6, hy.z, 'y', 8)
      pcyl('metal', 0x7a2a22, 0.06, 0.06, 0.34, hy.x - 0.17, 0.46, hy.z, 'x', 6)
    }

    // ---- doors you cannot open, and the doors you can ----
    for (const h of cell.houses) {
      if (!h.lot || h.enterable) continue
      if (rng() > 0.55) continue
      const c = Math.cos(h.yaw), s = Math.sin(h.yaw)
      const lx = h.doorT, lz = h.d / 2 + 0.5
      ctx.uses.push({
        rec: { kind: 'lockedDoor', prompt: 'Try the <b>front door</b>' },
        x: lx * c + lz * s + h.cx, y: 1.1, z: -lx * s + lz * c + h.cz, w: 1.2, h: 2.2, d: 0.9
      })
    }

    // ---- loot: only in cells that have something to find, and only once ----
    for (const l of cell.loot) {
      if (l.rec) continue
      const h = l.house
      const cx = -h.w / 2 + 0.75 + 1.35, cz = 0.2
      const c = Math.cos(h.yaw), s = Math.sin(h.yaw)
      const wx = cx * c + cz * s + h.cx, wz = -cx * s + cz * c + h.cz
      l.rec = { type: l.type, x: wx, y: 0.62, z: wz, id: l.id }
      if (l.note) l.noteRec = { type: 'note', x: wx + 0.35, y: 0.62, z: wz + 0.25, id: l.id + ':note', noteId: l.note }
    }
    const wantPickup = []
    for (const l of cell.loot) {
      if (l.rec) wantPickup.push(l.rec)
      if (l.noteRec) wantPickup.push(l.noteRec)
    }
    // the arrival mailbox, once: somebody explaining the street, badly
    if (cell.key === cellKey(1, 1) && !level.taken.has('l9-streets:mail')) {
      const lot = cell.lots[0]
      const t = { x: -lot.nz, z: lot.nx }
      wantPickup.push({
        type: 'note', id: 'l9-streets:mail', noteId: 'l9-streets',
        x: lot.cx + t.x * 2.2 + lot.nx * (LOT / 2), y: 1.28, z: lot.cz + t.z * 2.2 + lot.nz * (LOT / 2)
      })
    }
    ctx.wantPickup = wantPickup

    // ---- fog: the mist is the level, so it lives in the near ring ----
    for (const f of cell.fog) ctx.fog.push(f)
    return ctx
  }

  // ============================ the ground ============================
  // One cell of street, instanced 7×7 around the player: two asphalt bands, the
  // block lawn, four sidewalks, four kerbs and four wet gutters. Every box is at
  // the same place inside its cell, so moving the patch by whole cells is
  // seamless — no rebuilding, no texture slide.
  const groundGroup = new THREE.Group()
  group.add(groundGroup)
  const groundInst = GROUND_BINS.map((name) => {
    SINK = new Map()
    const mid = BLOCK / 2
    if (name === 'asphalt') {
      pbox('asphalt', 0x5d6062, PITCH + 0.02, 0.16, ROAD, PITCH / 2, -0.06, ROAD / 2, 0, 3.2)
      pbox('asphalt', 0x5d6062, ROAD, 0.16, BLOCK + 0.02, ROAD / 2, -0.06, ROAD + mid, 0, 3.2)
    } else if (name === 'lawn') {
      pbox('lawn', 0x646b58, BLOCK, 0.1, BLOCK, ROAD + mid, 0.06, ROAD + mid, 0, 3)
    } else if (name === 'walk') {
      const sw = SIDEWALK
      pbox('walk', 0x8c8b84, BLOCK, 0.16, sw, ROAD + mid, 0.02, ROAD + sw / 2, 0, 2)
      pbox('walk', 0x8c8b84, BLOCK, 0.16, sw, ROAD + mid, 0.02, ROAD + BLOCK - sw / 2, 0, 2)
      pbox('walk', 0x8c8b84, sw, 0.16, BLOCK - sw * 2, ROAD + sw / 2, 0.02, ROAD + mid, 0, 2)
      pbox('walk', 0x8c8b84, sw, 0.16, BLOCK - sw * 2, ROAD + BLOCK - sw / 2, 0.02, ROAD + mid, 0, 2)
    } else if (name === 'kerb') {
      pbox('kerb', 0x8b8981, BLOCK + 0.2, 0.2, 0.18, ROAD + mid, 0.02, ROAD + 0.09, 0, 2)
      pbox('kerb', 0x8b8981, BLOCK + 0.2, 0.2, 0.18, ROAD + mid, 0.02, ROAD + BLOCK - 0.09, 0, 2)
      pbox('kerb', 0x8b8981, 0.18, 0.2, BLOCK + 0.2, ROAD + 0.09, 0.02, ROAD + mid, 0, 2)
      pbox('kerb', 0x8b8981, 0.18, 0.2, BLOCK + 0.2, ROAD + BLOCK - 0.09, 0.02, ROAD + mid, 0, 2)
    } else if (name === 'wet') {
      pbox('wet', 0x596066, BLOCK + 0.4, 0.02, 0.5, ROAD + mid, 0.038, ROAD + ROAD - 0.3, 0, 2)
      pbox('wet', 0x596066, BLOCK + 0.4, 0.02, 0.5, ROAD + mid, 0.038, ROAD + BLOCK + ROAD - 0.3, 0, 2)
      pbox('wet', 0x596066, 0.5, 0.02, BLOCK + 0.4, ROAD + ROAD - 0.3, 0.038, ROAD + mid, 0, 2)
      pbox('wet', 0x596066, 0.5, 0.02, BLOCK + 0.4, ROAD + BLOCK + ROAD - 0.3, 0.038, ROAD + mid, 0, 2)
    }
    const geo = B(name).toGeometry()
    const inst = new THREE.InstancedMesh(geo, MAT[name], GROUND_CELLS * GROUND_CELLS)
    inst.name = 'l9:ground:' + name
    for (let j = 0; j < GROUND_CELLS * GROUND_CELLS; j++) {
      _m1.makeTranslation((j % GROUND_CELLS) * PITCH, 0, ((j / GROUND_CELLS) | 0) * PITCH)
      inst.setMatrixAt(j, _m1)
    }
    inst.instanceMatrix.needsUpdate = true
    inst.frustumCulled = false
    inst.receiveShadow = true
    inst.castShadow = false
    groundGroup.add(inst)
    return inst
  })
  SINK = null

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
    m.name = 'l9:sky'
    group.add(m)
    return m
  })()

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

  // ---------- the five lights the level is allowed ----------
  // Four hop to the nearest lit lamps every 0.18 s; everything else is glow.
  const poolLights = []
  for (let i = 0; i < 4; i++) {
    const pl = new THREE.PointLight(0xffe3b6, 0, 26, 2)
    pl.position.set(-50, 6, -50)
    group.add(pl)
    poolLights.push({ light: pl, spot: null })
  }
  // the arrival porch light — the last thing on this street with power in it
  const porch = level.doorWorld
  const porchPos = { x: porch.x + level.arrival.nx * 0.5, z: porch.z + level.arrival.nz * 0.5, y: 2.3 }
  // (the porch's own glow is part of the arrival cell — it streams with it; the
  // light itself stays here so returning to your gate still finds it lit)
  const porchLight = new THREE.PointLight(0xffe0b0, 26, 14, 2)
  porchLight.position.set(porchPos.x, porchPos.y, porchPos.z)
  group.add(porchLight)

  // ============================ instances ============================
  // lamp heads, haloes and pools
  const headInst = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(0.52, 0.17, 0.34), 'geo'),
    basic({ color: 0xffffff, toneMapped: false }), MAX_LAMPS)
  headInst.frustumCulled = false
  // The halo is a billboard (it faces the camera every frame) and the pool is a
  // disc of light lying on the wet asphalt underneath.
  const haloGeo = track(new THREE.PlaneGeometry(4.6, 4.6), 'geo')
  const haloInst = new THREE.InstancedMesh(haloGeo, basic({
    map: tex.glowSpot, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false
  }), MAX_LAMPS)
  const poolGeo = track(new THREE.PlaneGeometry(1, 1), 'geo')
  poolGeo.rotateX(-Math.PI / 2)
  const poolInst = new THREE.InstancedMesh(poolGeo, basic({
    map: tex.glowSpot, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false
  }), MAX_LAMPS)
  poolInst.renderOrder = 2
  headInst.name = 'l9:lampHead'; haloInst.name = 'l9:lampHalo'; poolInst.name = 'l9:lampPool'
  for (const inst of [headInst, haloInst, poolInst]) { inst.frustumCulled = false; group.add(inst) }

  // mist: a camera-facing haze column plus a sheet lying in the road, per patch
  const mistGeo = track(new THREE.PlaneGeometry(2, 2), 'geo')
  const mistFlat = track(mistGeo.clone(), 'geo')
  mistFlat.rotateX(-Math.PI / 2)
  const mistMat = basic({
    map: tex.mistSpot, transparent: true, opacity: 0.3, depthWrite: false,
    color: 0xa8b8bc, fog: true, side: THREE.DoubleSide
  })
  const mistInst = new THREE.InstancedMesh(mistGeo, mistMat, MAX_FOG)
  const mistGround = new THREE.InstancedMesh(mistFlat, mistMat, MAX_FOG)
  mistInst.name = 'l9:mist'; mistGround.name = 'l9:mistGround'
  for (const m of [mistInst, mistGround]) { m.frustumCulled = false; m.renderOrder = 3; group.add(m) }

  // moths: a few pale flakes turning around the lamps that are actually lit
  const mothGeo = track(new THREE.PlaneGeometry(0.11, 0.09), 'geo')
  const mothInst = new THREE.InstancedMesh(mothGeo, basic({
    color: 0xd8cfae, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, fog: true
  }), MAX_MOTHS)
  mothInst.frustumCulled = false
  mothInst.name = 'l9:moths'
  group.add(mothInst)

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

  // ============================ streaming ============================
  const tiles = new Map()        // key → { kx, kz, group, colliders, uses, lamps, porches, fog, pickups, centre }
  const farBins = new Map()      // shared silhouette bins
  const farGroup = new THREE.Group()
  farGroup.name = 'l9:far'
  group.add(farGroup)
  const farMeshes = []
  let centreKey = null
  let centre = { kx: 0, kz: 0 }
  let buildQueue = []
  let farDirty = true

  // live arrays handed to main.js / InteractionSystem (mutated in place)
  const colliders = []
  const fixtures = []
  const uses = []
  const pickups = []
  const interactionRoots = []
  let lampSpots = []             // [{ L, x, y, z, fix }]
  let mistBase = []
  let exitPlane = null
  let housesNow = []
  let polesNow = []

  const SHARED_GEO = new Set([useBox, noteGeo, ringGeo, noteMat, ringMat])
  function disposeTile(t) {
    for (const m of t.group.children) {
      if (m.isMesh && m.geometry && !SHARED_GEO.has(m.geometry) && !SHARED_GEO.has(m.material)) m.geometry.dispose()
    }
    for (const p of t.pickups) {
      p.mesh.traverse((o) => {
        if (o.isMesh) {
          if (o.geometry && o.geometry !== noteGeo && o.geometry !== useBox) o.geometry.dispose()
          if (o.material && o.material !== noteMat && o.material !== ringMat) o.material.dispose()
        }
      })
    }
    group.remove(t.group)
    tiles.delete(t.key)
  }

  function makePickup(rec) {
    let mesh
    const rng = mulberry32(level.hash2(level.seed ^ 0x5a31, rec.x | 0, rec.z | 0) >>> 0)
    if (rec.type === 'note') {
      mesh = new THREE.Group()
      const p = new THREE.Mesh(noteGeo, noteMat)
      p.rotation.set(-Math.PI / 2, 0, rng() * 3)
      mesh.add(p)
    } else if (rec.type === 'energy') mesh = energyBarMesh()
    else if (rec.type === 'battery') mesh = batteryMesh()
    else mesh = thermosMesh(rng)
    mesh.position.set(rec.x, rec.y, rec.z)
    // pickups are built after main.js has already darkened the level's
    // materials, so match its envMapIntensity here or a thermos glows like a
    // shop window in the middle of a dead suburb
    mesh.traverse((o) => {
      if (o.isMesh && o.material && o.material.envMapIntensity === 1) o.material.envMapIntensity = 0.03
    })
    const out = { type: rec.type, mesh, x: rec.x, z: rec.z, baseY: rec.y, phase: rng() * 10, taken: false, spin: rec.type !== 'note', noteId: rec.noteId || null, id: rec.id }
    const ring = out.ring = new THREE.Mesh(ringGeo, ringMat)
    ring.position.set(rec.x, rec.y + 0.02, rec.z)
    ring.renderOrder = 5
    mesh.userData.pickup = out
    return out
  }

  function buildFarCell(cell) {
    SINK = farBins
    buildCellMeshes(cell, 'far')
    SINK = null
  }

  function buildTile(cell) {
    SINK = new Map()
    const ctx = buildCellMeshes(cell, 'near')
    const g = new THREE.Group()
    g.name = 'l9:tile:' + cell.key
    const t = {
      key: cell.key, kx: cell.kx, kz: cell.kz, group: g, cell,
      colliders: ctx.colliders, uses: [], lamps: ctx.lamps, porches: ctx.porches,
      fog: ctx.fog, pickups: [], houses: cell.houses, poles: cell.poles
    }
    for (const u of ctx.uses) {
      const m = new THREE.Mesh(useBox, useMat)
      m.name = 'l9:use'
      m.visible = false
      m.scale.set(u.w, u.h, u.d)
      m.position.set(u.x, u.y, u.z)
      m.userData.use = u.rec
      g.add(m)
      t.uses.push(m)
      if (u.exit) t.exitPlane = m
    }
    for (const rec of ctx.wantPickup || []) {
      if (level.taken.has(rec.id)) continue
      const p = makePickup(rec)
      g.add(p.mesh, p.ring)
      t.pickups.push(p)
    }
    // bake the cell's bins into one mesh per material
    for (const [name, b] of SINK) {
      const geo = b.toGeometry()
      if (!geo) continue
      const def = BIN_DEFS[name] || { cast: true, receive: true }
      // A bin with no material used to get three's default white unlit
      // MeshBasicMaterial — every tree in the suburb glowing like a lamp. Say
      // so loudly and fall back to something dark instead of shining.
      let mat = MAT[name]
      if (!mat) {
        if (!warnedBins.has(name)) {
          warnedBins.add(name)
          console.warn(`buildLevel9: no material for bin "${name}" — falling back to "trim"`)
        }
        mat = MAT.trim
      }
      const mesh = new THREE.Mesh(geo, mat)
      mesh.name = 'l9:' + name
      mesh.castShadow = def.cast
      mesh.receiveShadow = def.receive
      g.add(mesh)
    }
    SINK = null
    group.add(g)
    tiles.set(t.key, t)
    return t
  }

  function rebuildFar() {
    for (const m of farMeshes) { farGroup.remove(m); m.geometry.dispose() }
    farMeshes.length = 0
    farBins.clear()
    const kx0 = centre.kx, kz0 = centre.kz
    for (let dz = -FAR_R; dz <= FAR_R; dz++) {
      for (let dx = -FAR_R; dx <= FAR_R; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) <= NEAR_R) continue
        buildFarCell(level.cell(kx0 + dx, kz0 + dz))
      }
    }
    for (const [name, b] of farBins) {
      const geo = b.toGeometry()
      if (!geo) continue
      const def = BIN_DEFS[name] || { cast: true, receive: true }
      const mesh = new THREE.Mesh(geo, MAT[name])
      mesh.name = 'l9:far:' + name
      mesh.castShadow = def.cast
      mesh.receiveShadow = def.receive
      farGroup.add(mesh)
      farMeshes.push(mesh)
    }
    SINK = null
    farDirty = false
  }

  // Hand the live arrays one consistent view of the streaming world.
  function rebuild() {
    colliders.length = 0
    fixtures.length = 0
    uses.length = 0
    pickups.length = 0
    interactionRoots.length = 0
    lampSpots = []
    mistBase = []
    housesNow = []
    polesNow = []
    exitPlane = null
    for (const t of tiles.values()) {
      colliders.push(...t.colliders)
      for (const L of t.lamps) {
        const s = { L, x: L.x + L.ax * L.arm, y: L.h, z: L.z + L.az * L.arm }
        const fix = { x: s.x, z: s.z, y: L.h, state: L.state, value: 0, tubeIdx: null, lamp: true }
        s.fix = fix
        if (lampSpots.length < MAX_LAMPS) lampSpots.push(s)
        fixtures.push(fix)
      }
      for (const p of t.porches) fixtures.push(p)
      for (const m of t.uses) { uses.push(m); interactionRoots.push(m) }
      if (t.exitPlane && !exitPlane) exitPlane = t.exitPlane
      for (const p of t.pickups) { pickups.push(p); interactionRoots.push(p.mesh) }
      mistBase.push(...t.fog)
      housesNow.push(...t.houses)
      polesNow.push(...t.poles)
    }
    // lamp instance matrices (the colours are set every 0.1 s in updateLamps)
    for (let i = 0; i < MAX_LAMPS; i++) {
      const s = lampSpots[i]
      if (!s) { _m4identity(haloInst, i); continue }
      _m1.makeTranslation(s.x, s.y, s.z)
      headInst.setMatrixAt(i, _m1)
      _m1.makeTranslation(s.x, s.y - 0.55, s.z)
      haloInst.setMatrixAt(i, _m1)
      _q.identity(); _v.set(s.x, 0.055, s.z); _s.set(9.5, 1, 9.5)
      _m1.compose(_v, _q, _s)
      poolInst.setMatrixAt(i, _m1)
    }
    for (const inst of [headInst, haloInst, poolInst]) {
      inst.count = lampSpots.length
      inst.instanceMatrix.needsUpdate = true
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true
    }
    // moths redistribute over whichever lamps are lit now
    moths.length = 0
    const lit = lampSpots.filter((s) => s.L.state !== 'dead')
    for (let i = 0; i < MAX_MOTHS && lit.length; i++) {
      const s = lit[i % lit.length]
      moths.push({
        src: s,
        cx: s.x + (i % 5 - 2) * 0.22, cy: s.y - 0.15 - ((i * 3) % 11) * 0.1, cz: s.z + (i % 3 - 1) * 0.3,
        r: 0.18 + ((i * 13) % 7) * 0.09, sp: 0.6 + ((i * 5) % 9) * 0.15, ph: i * 0.7, s: 0.7 + (i % 4) * 0.2
      })
    }
    mothInst.count = moths.length
    porchLight.intensity = tiles.has(level.arrival.key) ? 26 : 0
  }
  function _m4identity(inst, i) {
    _m1.makeTranslation(0, -9999, 0)
    inst.setMatrixAt(i, _m1)
  }

  // ---------- the ring plan ----------
  function plan(px, pz) {
    const kx = Math.floor(px / PITCH)
    const kz = Math.floor(pz / PITCH)
    const key = cellKey(kx, kz)
    if (key === centreKey) {
      if (buildQueue.length) {
        const job = buildQueue.shift()
        job()
        rebuild()
      }
      return
    }
    // a jump of more than one tile is a teleport (The Mangled puts you back on
    // your porch, main.js moves the camera in one frame): fill the ring now
    // rather than one tile per frame, or the player watches the world arrive
    const jumped = Math.hypot(kx - centre.kx, kz - centre.kz) > 1.5
    centreKey = key
    centre = { kx, kz }
    // what survives: full-detail tiles inside NEAR_R of the new centre
    for (const t of [...tiles.values()]) {
      const cheb = Math.max(Math.abs(t.kx - kx), Math.abs(t.kz - kz))
      if (cheb > NEAR_R) disposeTile(t)
    }
    // what to build, nearest first, at most two tiles this frame (the rest next)
    const want = []
    for (let dz = -NEAR_R; dz <= NEAR_R; dz++) {
      for (let dx = -NEAR_R; dx <= NEAR_R; dx++) {
        const k = cellKey(kx + dx, kz + dz)
        if (!tiles.has(k)) want.push({ dx, dz, k, d: Math.abs(dx) + Math.abs(dz) })
      }
    }
    want.sort((a, b) => a.d - b.d)
    buildQueue = want.map((w) => () => buildTile(level.cell(kx + w.dx, kz + w.dz)))
    const budget = tiles.size === 0 || jumped ? 12 : 1
    for (let i = 0; i < budget && buildQueue.length; i++) buildQueue.shift()()
    farDirty = true
    rebuild()
  }

  // ============================ state ============================
  const STATE = {
    inFog: 0, patch: null, mangledOn: false, mothNear: false, grabT: 0,
    arrived: false, wantExit: false
  }
  const eye = { x: level.spawn.x, z: level.spawn.z }
  const smiler = { active: false, dist: 999 }
  const flicker = { active: false }
  const playerEffect = { sanity: 0, slow: 1, inFog: 0 }
  const events = []
  const moths = []

  function inHouse(x, z) {
    for (const h of housesNow) {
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
    for (const f of mistBase) {
      const d = Math.hypot(f.x + (f.dx || 0) - px, f.z + (f.dz || 0) - pz)
      if (d < bd) { bd = d; best = f }
    }
    return { p: best, d: best ? bd : 999, r: best ? best.r : 0 }
  }

  // ---------- lamps ----------
  let lampTick = 0, poolTick = 0
  const _lc = new THREE.Color()
  function lampValue(L, t) {
    if (L.state === 'dead') return 0
    if (L.state === 'on') {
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
      const v = lampValue(s.L, t)
      s.fix.value = v
      const d = Math.hypot(s.x - px, s.z - pz)
      if (s.L.state === 'flicker') {
        if (d < nearestFlicker) nearestFlicker = d
        if (d < 16 && v > 0.5) flickerNear = true
      }
      const fade = THREE.MathUtils.clamp(1 - d / 70, 0, 1)
      _lc.setRGB((0.22 + 2.1 * v) * fade + 0.03, (0.2 + 1.55 * v) * fade + 0.03, (0.18 + 0.95 * v) * fade + 0.03)
      headInst.setColorAt(i, _lc)
      const hFade = fade * Math.min(1, d / 9)
      _lc.setRGB(1.35 * v * hFade, 1.24 * v * hFade, 0.98 * v * hFade)
      haloInst.setColorAt(i, _lc)
      _lc.setRGB(0.8 * v * fade, 0.66 * v * fade, 0.4 * v * fade)
      poolInst.setColorAt(i, _lc)
    }
    for (const inst of [headInst, haloInst, poolInst]) if (inst.instanceColor) inst.instanceColor.needsUpdate = true
    flicker.active = flickerNear
  }
  function aimHalos(cx, cz) {
    for (let i = 0; i < lampSpots.length; i++) {
      const s = lampSpots[i]
      const a = Math.atan2(cx - s.x, cz - s.z)
      _q.setFromAxisAngle(UP, a)
      _v.set(s.x, s.y - 0.55, s.z)
      _s.set(1, 1, 1)
      _m1.compose(_v, _q, _s)
      haloInst.setMatrixAt(i, _m1)
    }
    haloInst.instanceMatrix.needsUpdate = true
  }
  function reassignPool(px, pz) {
    const lit = []
    for (let i = 0; i < lampSpots.length; i++) {
      if (lampSpots[i].fix.value < 0.2) continue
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
      p.light.intensity = 46 + 40 * s.fix.value
    })
  }

  // ---------- mist ----------
  function placeMist(t, cx, cz) {
    const n = Math.min(mistBase.length, MAX_FOG)
    for (let i = 0; i < n; i++) {
      const f = mistBase[i]
      const dx = Math.sin(t * 0.07 + f.drift) * 1.9
      const dz = Math.cos(t * 0.05 + f.drift * 1.7) * 1.9
      const x = f.x + dx, z = f.z + dz
      const a = Math.atan2(cx - x, cz - z)
      _q.setFromAxisAngle(UP, a)
      _v.set(x, f.h + 0.75, z)
      _s.set(f.r * 0.92, f.h * 1.7 + 0.8, 1)
      _m1.compose(_v, _q, _s)
      mistInst.setMatrixAt(i, _m1)
      _q.identity()
      _v.set(x, f.h * 0.55, z)
      _s.set(f.r, 1, f.r * 0.92)
      _m1.compose(_v, _q, _s)
      mistGround.setMatrixAt(i, _m1)
      f.dx = dx; f.dz = dz
    }
    mistInst.count = n
    mistGround.count = n
    mistInst.instanceMatrix.needsUpdate = true
    mistGround.instanceMatrix.needsUpdate = true
  }

  // ---------- interaction ----------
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
    if (rec.kind === 'lockedDoor') { events.push({ type: 'lockedDoor' }); return }
    if (rec.kind === 'sign') { events.push({ type: 'sign', label: rec.label, final: rec.final }); return }
    if (rec.kind === 'fieldGate') { events.push({ type: 'fieldGate' }); return }
    if (rec.kind === 'exit') { STATE.wantExit = true; events.push({ type: 'exit' }) }
  }

  // ============================ per-frame ============================
  function update(dt, t, px, pz, camPos, opts = {}) {
    playerEffect.sanity = 0
    playerEffect.slow = 1
    eye.x = px; eye.z = pz
    STATE.grabT = Math.max(0, STATE.grabT - dt)

    plan(px, pz)
    if (farDirty) rebuildFar()

    if (!STATE.arrived) { STATE.arrived = true; events.push({ type: 'arrive' }) }

    // the sky dome travels with you, so the horizon never gets a visible edge
    sky.position.set(px, 0, pz)
    // and the ground patch moves in whole cells, which is seamless
    // the ground patch is one cell of street instanced 7×7; every instance sits
    // at the same place inside its cell, so shifting the whole patch by whole
    // cells is seamless — no rebuild, no texture slide
    const gx = Math.round(px / PITCH) * PITCH - ((GROUND_CELLS - 1) / 2) * PITCH
    const gz = Math.round(pz / PITCH) * PITCH - ((GROUND_CELLS - 1) / 2) * PITCH
    if (groundGroup.position.x !== gx || groundGroup.position.z !== gz) groundGroup.position.set(gx, 0, gz)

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
    STATE.mangledOn = STATE.inFog > 0.2 && !!nf.p
    mangled.visible = !!STATE.mangledOn
    if (STATE.mangledOn) {
      const p = nf.p
      const cx = p.x + (p.dx || 0), cz = p.z + (p.dz || 0)
      const dx = px - cx, dz = pz - cz
      const dist = Math.max(0.001, Math.hypot(dx, dz))
      const stand = nf.r * (1.05 - STATE.inFog * 0.45)
      mangled.position.set(cx + (dx / dist) * stand, 0, cz + (dz / dist) * stand)
      mangled.rotation.y = Math.atan2(dx, dz)
      mangled.rotation.z = Math.sin(t * 1.1) * 0.03
      mangled.scale.setScalar(0.82 + STATE.inFog * 0.4)
    }
    smiler.active = !!STATE.mangledOn && STATE.inFog > 0.55
    smiler.dist = STATE.mangledOn ? nf.d : 999
    if (STATE.inFog >= 1 && STATE.grabT <= 0) {
      STATE.grabT = 14
      STATE.inFog = 0.42
      events.push({ type: 'mangled', x: px, z: pz, yaw: null })
    }
    placeMist(t, camPos ? camPos.x : px, camPos ? camPos.z : pz)

    // -------- moths: only the lit lamps get them --------
    let mothD = Infinity
    for (let i = 0; i < moths.length; i++) {
      const m = moths[i]
      const lit = m.src.fix ? m.src.fix.value : 0
      const a = t * m.sp + m.ph
      _s.set(m.cx + Math.cos(a) * m.r, m.cy + Math.sin(a * 1.7) * 0.22, m.cz + Math.sin(a) * m.r)
      _q.setFromAxisAngle(UP, a * 0.7)
      const k = lit < 0.15 ? 0 : m.s
      _sc.set(k, k, k)
      _m1.compose(_s, _q, _sc)
      mothInst.setMatrixAt(i, _m1)
      if (lit > 0.4) {
        const dx = m.cx - px, dz = m.cz - pz
        const d = dx * dx + dz * dz
        if (d < mothD) mothD = d
      }
    }
    mothInst.instanceMatrix.needsUpdate = true
    STATE.mothNear = mothD < 64

    // -------- the touches that only happen once, wherever you are --------
    for (const h of housesNow) {
      if (h.enterable && !level.entered.has(h.key + ':' + h.i) && inHouse(px, pz) === h) {
        level.entered.add(h.key + ':' + h.i)
        events.push({ type: 'house', i: level.entered.size })
      }
      if (h.clipWith !== undefined && !level.seen.has('anomaly') && Math.hypot(px - h.cx, pz - h.cz) < 15) {
        level.seen.add('anomaly')
        events.push({ type: 'anomaly' })
      }
    }
    if (!level.seen.has('powerline')) {
      for (const p of polesNow) {
        if (Math.hypot(px - p.x, pz - p.z) < 7) { level.seen.add('powerline'); events.push({ type: 'powerline' }); break }
      }
    }

    // -------- pickups bob, and remember what has been taken --------
    for (const p of pickups) {
      if (p.taken) {
        if (p.id && !level.taken.has(p.id)) {
          level.taken.add(p.id)
          p.mesh.visible = false
          p.ring.visible = false
        }
        continue
      }
      if (!p.spin) continue
      p.mesh.rotation.y += dt * 0.7
      p.mesh.position.y = p.baseY + Math.sin(t * 1.6 + p.phase) * 0.04
    }
  }

  // ============================ exits & probes ============================
  const EXIT_BASE = exitLineZ(EXIT_FIRST)
  const EXIT_PERIOD = EXIT_EVERY * PITCH
  function nearestExitLineZ(z) {
    const j = Math.max(0, Math.round((z - EXIT_BASE) / EXIT_PERIOD))
    return EXIT_BASE + j * EXIT_PERIOD
  }
  // Crossing a gantry northwards on any street leaves the level. The signs only
  // ever point north, so walking back south over the same line does nothing.
  // "On the street" means the road *and* both sidewalks: walking north up the
  // pavement under a LEVEL 11 gantry has to count, or the sign is a lie.
  const EXIT_HALF = ROAD / 2 + SIDEWALK + 0.8
  const onStreet = (x) => {
    const c = Math.round((x - ROAD / 2) / PITCH) * PITCH + ROAD / 2
    return Math.abs(x - c) <= EXIT_HALF
  }
  const crossedExit = (x, z) => {
    if (STATE.wantExit) return true
    if (!onStreet(x)) return false
    const line = nearestExitLineZ(z)
    return z >= line && z <= line + 4.5
  }
  const exitProximity = (x, z) => {
    const d = Math.abs(z - nearestExitLineZ(z))
    return THREE.MathUtils.clamp(1 - d / 22, 0, 1) * 0.9
  }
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
    for (const s of lampSpots) {
      const val = s.fix.value
      if (val < 0.15) continue
      const d = Math.hypot(s.x - px, s.z - pz)
      v = Math.max(v, THREE.MathUtils.clamp(val * (1 - d / 15), 0.14, 1))
    }
    for (const f of fixtures) {
      if (!f.porch) continue
      const pd = Math.hypot(f.x - px, f.z - pz)
      v = Math.max(v, THREE.MathUtils.clamp(1 - pd / 8, 0.14, 1))
    }
    return v
  }

  // ============================ first build ============================
  plan(level.spawn.x, level.spawn.z)
  rebuildFar()
  rebuild()
  update(0.016, 0, level.spawn.x, level.spawn.z, null, {})
  events.length = 0
  STATE.arrived = false      // the first real frame pushes `arrive`

  // ============================ dispose ============================
  function dispose() {
    for (const t of [...tiles.values()]) disposeTile(t)
    for (const m of farMeshes) m.geometry.dispose()
    for (const inst of groundInst) { inst.geometry.dispose(); inst.dispose?.() }
    for (const g of disposables.geo) g.dispose()
    for (const m of disposables.mat) m.dispose()
    for (const t2 of disposables.tex) t2.dispose()
    for (const inst of [headInst, haloInst, poolInst, mistInst, mistGround, mothInst]) if (inst.dispose) inst.dispose()
  }

  return {
    group, colliders, fixtures, pickups, uses, interactionRoots, interact, canReach,
    figure: null, smiler, flicker, events, playerEffect, machinery: 0, jazzProx: 0,
    get mothNear() { return STATE.mothNear },
    update, nearestOnFixture, gazeIntensity: () => 0, litNear,
    inSafe, inManila: inSafe, crossedExit, exitProximity,
    get exitPlane() { return exitPlane },
    exit: level.exit, exitPush: { x: 0, z: 1 }, exitState: null,
    get houses() { return housesNow }, get lamps() { return lampSpots }, near: STATE, doorWorld: level.doorWorld,
    spawn: level.spawn,
    stats: () => ({ tiles: tiles.size, far: farMeshes.length, lamps: lampSpots.length, tris: countTris() }),
    dispose, tex
  }

  function countTris() {
    let n = 0
    group.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.index) n += o.geometry.index.count / 3 })
    return n
  }
}

export { buildLevel9 as buildWorld }
