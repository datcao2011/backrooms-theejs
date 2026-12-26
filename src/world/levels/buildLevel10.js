import * as THREE from 'three'
import {
  CELL, HEDGE, TRACK_HALF, TYRE, NEAR_R, FAR_R, EXIT_Z, SPAWN, cellKey,
  nsTrackCentre, distanceToExit, exitProgress
} from './level10.js'
import { BinBuilder, box, plane, slab, cylinder, cone, gable, blob, setTransform, frameInto } from '../geom/BinBuilder.js'
import { mulberry32 } from './level0.js'
import { thermosMesh, energyBarMesh, batteryMesh } from '../props/propBuilders.js'

// Builds Level 10 "Bumper Crop" — an *infinite* overcast pasture.
//
// level10.js hands out one cell at a time: one plot, its crop, the hedgerow on
// its north and east edges, the dirt track that runs through it, and whatever
// building (or lake, or patch of canola) the plot rolled. This file keeps a ring
// of cells alive around you and drops the ones behind:
//
//   ring 0–NEAR_R (3×3 tiles, 48 m each)   full detail — standing crop, trees,
//                                          barns you can walk into, lakes,
//                                          worm mounds, boards, fog
//   ring NEAR_R–FAR_R (40 more tiles)      silhouettes: a flat field in the
//                                          cell's crop colour, a few trees, a
//                                          barn-shaped box. Inside 100 m of fog
//                                          you cannot tell the difference.
//   beyond                                 the overcast, and nothing else
//
// The one thing a streamed cell may not re-roll is what has already happened
// (loot taken, a mound dug, a barn walked into) — those live on the cached cell
// and on level.taken / level.entered.
//
// The rule of the level is the wiki's: no hostile entities, one hazard. Digging
// into a mound gets you what someone buried (or a page they left); digging it
// again, past a metre, gets you the worms. The way out is the road: follow a
// dirt track north and the level counts the metres; at EXIT_METRES the track
// runs under a LEVEL 11 board and through a curtain of mist.
//
// Consequences (sanity, toasts, sound) belong to main.js via `events`.

// ---------- bins: one material, one draw call, per tile ----------
const BIN_DEFS = {
  soil: { cast: false, receive: true },
  dirt: { cast: false, receive: true },
  grass: { cast: false, receive: true },
  shore: { cast: false, receive: true },
  water: { cast: false, receive: true },
  crop: { cast: false, receive: true },
  weed: { cast: false, receive: true },
  hay: { cast: true, receive: true },
  hedge: { cast: true, receive: true },
  bark: { cast: true, receive: true },
  canopy: { cast: true, receive: true },
  wood: { cast: true, receive: true },
  siding: { cast: true, receive: true },
  roof: { cast: true, receive: true },
  metal: { cast: true, receive: true },
  stone: { cast: true, receive: true },
  paper: { cast: false, receive: false },
  sign: { cast: false, receive: false }
}

// The hay loft is a walkable floor, so it has to sit under the boarded ceiling
// with a head's worth of room, and the stair has to fit inside the building.
const LOFT_Y = 2.42
const STAIR_STEPS = 8
const STAIR_RUN = 0.36
// how far up a surface can be and still be walked onto (a riser, not a wall)
const STEP_UP = 0.42

const MAX_MIST = 26
const MAX_WORMS = 40
const RAIN_DROPS = 420
const WIND_BASE = 0.9

const UP = new THREE.Vector3(0, 1, 0)
const TAU = Math.PI * 2

// How far you can wander off a track's centre line and still be "on the road"
// (the wiki's exit: follow a road for a prolonged period).
const EXIT_HALF = TRACK_HALF + 1.0
// Rain: the level's only weather change. Spell lengths in seconds.
const RAIN_GAP = [42, 96]
const RAIN_LEN = [16, 30]

const _col = new THREE.Color()
const _m1 = new THREE.Matrix4()
const _m2 = new THREE.Matrix4()
const _m3 = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _v = new THREE.Vector3()
const _s = new THREE.Vector3()
const _sc = new THREE.Vector3()

export function buildLevel10(level, tex) {
  const group = new THREE.Group()
  group.name = 'level10'
  const disposables = { geo: [], mat: [], tex: [] }
  const track = (o, k) => { disposables[k].push(o); return o }
  const std = (o) => track(new THREE.MeshStandardMaterial(o), 'mat')
  const stdVC = (o) => std({ vertexColors: true, ...o })
  const basic = (o) => track(new THREE.MeshBasicMaterial(o), 'mat')

  // ---------- materials (created once, shared by every tile) ----------
  const MAT = {}
  MAT.soil = stdVC({ map: tex.fieldSoil.map, bumpMap: tex.fieldSoil.bump, bumpScale: 0.45, roughness: 1, metalness: 0 })
  MAT.dirt = stdVC({ map: tex.fieldSoil.map, bumpMap: tex.fieldSoil.bump, bumpScale: 0.3, roughness: 0.98, metalness: 0 })
  MAT.grass = stdVC({ map: tex.fieldGrass, roughness: 1, metalness: 0 })
  MAT.shore = stdVC({ map: tex.fieldSoil.map, roughness: 1, metalness: 0 })
  // Standing water: the lakes are the one clean thing on this level, and the
  // overcast sky is the only thing with enough light in it to reflect.
  MAT.water = stdVC({
    map: tex.lakeWater, bumpMap: tex.lakeWater, bumpScale: 0.12,
    roughness: 0.08, metalness: 0.62, transparent: true, opacity: 0.92
  })
  // The crop: alpha-tested sprite tufts, two crossed quads each, tinted per cell
  // and per plant. `alphaTest` keeps them in the opaque pass (no sorting, no
  // overdraw bill), and the vertex sway injected below turns the whole field
  // over in the wind without touching a single instance matrix.
  MAT.crop = stdVC({
    map: tex.cropSprig, alphaTest: 0.42, side: THREE.DoubleSide,
    roughness: 0.94, metalness: 0
  })
  MAT.weed = stdVC({
    map: tex.wildGrass, alphaTest: 0.38, side: THREE.DoubleSide,
    roughness: 0.96, metalness: 0
  })
  // Straw, not grass: the bales and the stable bedding were reading as bushes
  // growing indoors, because they were drawn with the field-grass texture.
  MAT.hay = stdVC({ map: tex.fieldSoil.map, roughness: 1, metalness: 0, flatShading: true })
  MAT.hedge = stdVC({ map: tex.fieldGrass, roughness: 1, metalness: 0, flatShading: true })
  MAT.bark = stdVC({ roughness: 0.95, metalness: 0 })
  MAT.canopy = stdVC({ roughness: 1, metalness: 0, flatShading: true })
  MAT.wood = stdVC({ map: tex.siding.map, bumpMap: tex.siding.bump, bumpScale: 0.2, roughness: 0.9, metalness: 0.02 })
  MAT.siding = stdVC({ map: tex.siding.map, bumpMap: tex.siding.bump, bumpScale: 0.25, roughness: 0.92, metalness: 0.02 })
  MAT.roof = stdVC({ roughness: 0.95, metalness: 0.02, flatShading: true })
  MAT.metal = stdVC({ map: tex.rust, roughness: 0.55, metalness: 0.6 })
  MAT.stone = stdVC({ map: tex.concrete.map, roughness: 0.94, metalness: 0.02 })
  MAT.paper = stdVC({ map: tex.paper, roughness: 0.94, side: THREE.DoubleSide })
  MAT.sign = stdVC({ map: tex.fieldSigns, roughness: 0.7, metalness: 0.15, side: THREE.DoubleSide })

  // the wind, injected into the crop and tall-grass vertex shaders (the taller
  // the blade above the soil, the further it leans)
  const windU = { uTime: { value: 0 }, uWind: { value: WIND_BASE } }
  function addWind(mat, key) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = windU.uTime
      shader.uniforms.uWind = windU.uWind
      shader.vertexShader = 'uniform float uTime;\nuniform float uWind;\n' + shader.vertexShader
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float wH = max(transformed.y - 0.04, 0.0);
          float wPh = position.x * 0.31 + position.z * 0.23;
          float wG = sin(uTime * 1.6 + wPh) * 0.6 + sin(uTime * 2.7 + wPh * 1.7) * 0.22;
          transformed.x += wG * wH * wH * 0.12 * uWind;
          transformed.z += cos(uTime * 1.2 + wPh * 1.3) * wH * wH * 0.07 * uWind;
        }`
      )
    }
    mat.customProgramCacheKey = () => key
  }
  addWind(MAT.crop, 'l10:crop')
  addWind(MAT.weed, 'l10:weed')

  // ---------- the sink: whatever cell is being built right now ----------
  const warnedBins = new Set()
  let SINK = null
  function B(name) {
    let b = SINK.get(name)
    if (!b) { b = new BinBuilder(name); SINK.set(name, b) }
    return b
  }
  function tintOf(hex) { _col.set(hex); return _col }

  // ---- primitives (world space) ----
  function pbox(name, hex, w, h, d, x, y, z, ry = 0, uvPer = 2.4) {
    const b = B(name), c = tintOf(hex)
    setTransform(b, frameInto(_m1, x, y, z, ry))
    box(b, w, h, d, c.r, c.g, c.b, uvPer)
    setTransform(b, null)
  }
  function pcyl(name, hex, r0, r1, len, x, y, z, axis = 'y', seg = 7, caps = true) {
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
    setTransform(b, frameInto(_m1, x, y, z, ry))
    slab(b, w, d, c.r, c.g, c.b)
    setTransform(b, null)
  }
  // ground quad with world-scaled UVs, so a 48 m field does not stretch one
  // tile of soil texture across itself
  function pground(name, hex, w, d, x, y, z, ry = 0, uvPer = 3.2) {
    const b = B(name), c = tintOf(hex)
    setTransform(b, frameInto(_m1, x, y, z, ry))
    slab(b, w, d, c.r, c.g, c.b, 0, 0, w / uvPer, d / uvPer)
    setTransform(b, null)
  }
  function pquad(name, hex, w, h, x, y, z, ry = 0, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    const b = B(name), c = tintOf(hex)
    setTransform(b, frameInto(_m1, x, y, z, ry))
    plane(b, w, h, c.r, c.g, c.b, u0, v0, u1, v1)
    setTransform(b, null)
  }
  function pblob(name, hex, r, x, y, z, sy = 1) {
    const b = B(name), c = tintOf(hex)
    _m1.makeScale(sy, 1, sy)
    _m1.setPosition(x, y, z)
    setTransform(b, _m1)
    blob(b, r, c.r, c.g, c.b)
    setTransform(b, null)
  }
  function pellipse(name, hex, rx, rz, x, y, z, seg = 20) {
    const b = B(name), c = tintOf(hex)
    const centre = b.vert(x, y, z, 0, 1, 0, 0.5, 0.5, c.r, c.g, c.b)
    const ring = []
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * TAU
      const u = 0.5 + Math.cos(a) * 0.5, v = 0.5 + Math.sin(a) * 0.5
      ring.push(b.vert(x + Math.cos(a) * rx, y, z + Math.sin(a) * rz, 0, 1, 0, u * 12, v * 12, c.r, c.g, c.b))
    }
    for (let i = 0; i < seg; i++) b.tri(centre, ring[(i + 1) % seg], ring[i])
  }
  // A tuft of standing crop: two crossed quads, base on the soil, top swaying
  // with the shader. Colours are per-plant so a field is not one flat gold.
  function ptuft(x, z, w, h, rot, lean, r, g, bl) {
    const b = B('crop')
    const hw = w / 2
    const ax = Math.cos(rot) * hw, az = Math.sin(rot) * hw
    const bx = Math.cos(rot + Math.PI / 2) * hw, bz = Math.sin(rot + Math.PI / 2) * hw
    for (let k = 0; k < 2; k++) {
      const ux = k ? bx : ax, uz = k ? bz : az
      const v0 = b.vert(x - ux, 0.03, z - uz, 0, 1, 0, 0, 0, r, g, bl)
      const v1 = b.vert(x + ux, 0.03, z + uz, 0, 1, 0, 1, 0, r, g, bl)
      const v2 = b.vert(x + ux + lean, h, z + uz + lean * 0.7, 0, 1, 0, 1, 1, r, g, bl)
      const v3 = b.vert(x - ux + lean, h, z - uz + lean * 0.7, 0, 1, 0, 0, 1, r, g, bl)
      b.quad(v0, v1, v2, v3)
    }
  }

  // A clump of tall wild grass: three crossed quads (so it has volume from any
  // angle), base on the soil, leaning with the same shader wind as the crop.
  function pweed(x, z, w, h, rot, lean, r, g, bl) {
    const b = B('weed')
    const hw = w / 2
    for (let k = 0; k < 3; k++) {
      const a = rot + k * (Math.PI / 3)
      const ux = Math.cos(a) * hw, uz = Math.sin(a) * hw
      const lx = lean * (k === 1 ? -1 : 1)
      const v0 = b.vert(x - ux, 0.02, z - uz, 0, 1, 0, 0, 0, r, g, bl)
      const v1 = b.vert(x + ux, 0.02, z + uz, 0, 1, 0, 1, 0, r, g, bl)
      const v2 = b.vert(x + ux + lx, h, z + uz + lx * 0.6, 0, 1, 0, 1, 1, r, g, bl)
      const v3 = b.vert(x - ux + lx, h, z - uz + lx * 0.6, 0, 1, 0, 0, 1, r, g, bl)
      b.quad(v0, v1, v2, v3)
    }
  }

  // ---------- shared pick-up meshes ----------
  const useBox = track(new THREE.BoxGeometry(1, 1, 1), 'geo')
  const useMat = basic({ color: 0xffffff })
  const ringGeo = track(new THREE.RingGeometry(0.2, 0.28, 24), 'geo')
  ringGeo.rotateX(-Math.PI / 2)
  const ringMat = basic({ color: 0xffe9b0, transparent: true, opacity: 0.45, depthWrite: false })
  const noteGeo = track(new THREE.PlaneGeometry(0.24, 0.32), 'geo')
  const noteMat = std({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide })

  // ============================ trees & hedges ============================
  function buildTree(tr, colliders, detail) {
    const rnd = mulberry32((((tr.x * 7919) | 0) ^ ((tr.z * 104729) | 0) ^ level.seed) >>> 0)
    const barkC = tintOf(tr.barkHex)
    const leafC = tintOf(tr.leafHex)
    const spread = tr.h * 0.26 + 1.1
    if (detail === 'far') {
      setTransform(B('bark'), frameInto(_m1, tr.x, 0, tr.z, 0))
      cylinder(B('bark'), tr.r, tr.r * 0.6, tr.h * 0.55, 4, barkC.r, barkC.g, barkC.b, false)
      setTransform(B('bark'), null)
      if (!tr.dead) {
        pblob('canopy', tr.leafHex, spread * 0.72, tr.x, tr.h * 0.66, tr.z)
      }
      return
    }
    if (tr.kind === 'pine') {
      pcyl('bark', tr.barkHex, tr.r, tr.r * 0.45, tr.h * 0.9, tr.x, 0, tr.z, 'y', 5, false)
      for (let i = 0; i < 4; i++) {
        const y = tr.h * (0.2 + i * 0.19)
        const rr = spread * (1.02 - i * 0.2)
        frameInto(_m1, tr.x, y + tr.h * 0.12, tr.z, rnd() * TAU)
        setTransform(B('canopy'), _m1)
        const shade = 0.86 + i * 0.035
        cone(B('canopy'), rr, tr.h * 0.34, 7, leafC.r * shade, leafC.g * shade, leafC.b * shade)
        setTransform(B('canopy'), null)
      }
    } else if (tr.kind === 'poplar') {
      // A column of leaves, the way they plant a shelter belt. The canopy has to
      // run the *whole* height of the tree: crowd it into the bottom half and a
      // poplar becomes a bare pole with a bush stuck on it.
      pcyl('bark', tr.barkHex, tr.r, tr.r * 0.35, tr.h * 0.8, tr.x, 0, tr.z, 'y', 5, false)
      for (let i = 0; i < 6; i++) {
        const f = i / 5
        pblob('canopy', tr.leafHex, spread * (0.7 - f * 0.3), tr.x, tr.h * (0.34 + f * 0.32), tr.z, 0.8)
      }
    } else {
      const lean = (rnd() - 0.5) * 0.12
      frameInto(_m1, tr.x, 0, tr.z, rnd() * TAU)
      _m1.makeRotationZ(lean)
      _m1.setPosition(tr.x, 0, tr.z)
      setTransform(B('bark'), _m1)
      cylinder(B('bark'), tr.r, tr.r * 0.62, tr.h * 0.6, 5, barkC.r, barkC.g, barkC.b, false)
      setTransform(B('bark'), null)
      if (tr.dead) {
        for (let i = 0; i < 3; i++) {
          const a = rnd() * TAU
          _m1.makeRotationY(a)
          _m1.multiply(_m3.makeRotationZ(0.9 + rnd() * 0.5))
          _m1.setPosition(tr.x + Math.cos(a) * 0.2, tr.h * (0.36 + rnd() * 0.3), tr.z + Math.sin(a) * 0.2)
          setTransform(B('bark'), _m1)
          cylinder(B('bark'), 0.07, 0.03, tr.h * 0.26, 3, barkC.r, barkC.g, barkC.b, false)
          setTransform(B('bark'), null)
        }
      } else {
        for (let i = 0; i < 4; i++) {
          const a = rnd() * TAU, rr = rnd() * spread * 0.5
          pblob('canopy', tr.leafHex, spread * (0.4 + rnd() * 0.32),
            tr.x + Math.cos(a) * rr, tr.h * (0.55 + rnd() * 0.34), tr.z + Math.sin(a) * rr, 0.82)
        }
      }
    }
    // the trunk is a wall you walk into
    colliders.push({ minX: tr.x - tr.r - 0.14, maxX: tr.x + tr.r + 0.14, minZ: tr.z - tr.r - 0.14, maxZ: tr.z + tr.r + 0.14 })
  }

  function buildShrub(sh, colliders) {
    pblob('hedge', sh.leafHex, sh.r, sh.x, sh.h * 0.5, sh.z, 1.06)
    pblob('hedge', sh.leafHex, sh.r * 0.72, sh.x + sh.r * 0.35, sh.h * 0.34, sh.z - sh.r * 0.3, 1.04)
  }

  function buildReed(r) {
    const c = tintOf(0xbcc084)
    const hw = 0.16
    for (let k = 0; k < 2; k++) {
      const a = r.sway + k * Math.PI / 2
      const ux = Math.cos(a) * hw, uz = Math.sin(a) * hw
      const b = B('crop')
      const v0 = b.vert(r.x - ux, 0.02, r.z - uz, 0, 1, 0, 0, 0, c.r, c.g, c.b)
      const v1 = b.vert(r.x + ux, 0.02, r.z + uz, 0, 1, 0, 1, 0, c.r, c.g, c.b)
      const v2 = b.vert(r.x + ux * 0.5, r.h, r.z + uz * 0.5, 0, 1, 0, 1, 1, c.r, c.g, c.b)
      const v3 = b.vert(r.x - ux * 0.5, r.h, r.z - uz * 0.5, 0, 1, 0, 0, 1, c.r, c.g, c.b)
      b.quad(v0, v1, v2, v3)
    }
  }

  // ============================ barns, stables, sheds ============================
  // Axis-aligned on purpose: a barn on this level is a working building with a
  // door you can walk a cart through, not a house with a twist in it.
  function buildBarn(b, ctx) {
    const w = b.w, d = b.d, h = b.h, t = 0.24
    const cx = b.cx, cz = b.cz
    const wallHex = b.woodHex
    if (b.kind === 'shed') {
      // closed, small, and locked. The wiki's sheds have nails in them; this one
      // keeps them.
      pbox('siding', wallHex, w, h, d, cx, h / 2, cz, 0, 2.0)
      setTransform(B('roof'), frameInto(_m1, cx, h, cz, Math.PI / 2))
      gable(B('roof'), d, w, b.ridge, tintOf(b.roofHex).r, tintOf(b.roofHex).g, tintOf(b.roofHex).b)
      setTransform(B('roof'), null)
      pquad('wood', 0x3a2a1c, 1.1, 1.95, cx, 1.0, cz - d / 2 - 0.02, Math.PI)
      pbox('metal', 0x6a6252, 0.1, 0.1, 0.06, cx + 0.4, 1.02, cz - d / 2 - 0.06)
      ctx.colliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 })
      ctx.uses.push({
        rec: { kind: 'shedDoor', prompt: 'Try the <b>shed door</b>' },
        x: cx, y: 1.1, z: cz - d / 2 - 0.4, w: 1.4, h: 2.2, d: 0.9
      })
      return
    }

    // ---- floor + shell ----
    pbox('wood', 0x2f2418, w - 0.4, 0.14, d - 0.4, cx, 0.07, cz, 0, 1.8)
    // sill so the barn reads as standing on stone
    pbox('stone', 0xc8c4b8, w + 0.4, 0.26, d + 0.4, cx, 0.13, cz, 0, 2.2)
    const doorX = cx + b.doorT, doorHalf = b.doorW / 2
    const southZ = cz - d / 2 + t / 2
    const northZ = cz + d / 2 - t / 2
    // north wall
    pbox('siding', wallHex, w, h, t, cx, h / 2, northZ, 0, 2.2)
    // side walls
    pbox('siding', wallHex, t, h, d - t * 2, cx - w / 2 + t / 2, h / 2, cz, 0, 2.2)
    pbox('siding', wallHex, t, h, d - t * 2, cx + w / 2 - t / 2, h / 2, cz, 0, 2.2)
    // south wall, split at the doorway
    const lw = (doorX - doorHalf) - (cx - w / 2), rw = (cx + w / 2) - (doorX + doorHalf)
    if (lw > 0.1) pbox('siding', wallHex, lw, h, t, cx - w / 2 + lw / 2, h / 2, southZ, 0, 2.2)
    if (rw > 0.1) pbox('siding', wallHex, rw, h, t, cx + w / 2 - rw / 2, h / 2, southZ, 0, 2.2)
    const lintel = h - 2.5
    if (lintel > 0.05) pbox('siding', wallHex, doorHalf * 2, lintel, t, doorX, 2.5 + lintel / 2, southZ, 0, 2.2)
    // corner posts + eave beams
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      pbox('wood', 0x4a3524, 0.22, h + 0.3, 0.22, cx + sx * (w / 2 - 0.11), (h + 0.3) / 2, cz + sz * (d / 2 - 0.11), 0, 1.6)
    }
    pbox('wood', 0x4a3524, w + 0.1, 0.16, 0.14, cx, h - 0.08, cz - d / 2 + 0.07, 0, 1.6)
    pbox('wood', 0x4a3524, 0.14, 0.16, d + 0.1, cx - w / 2 + 0.07, h - 0.08, cz, 0, 1.6)
    pbox('wood', 0x4a3524, 0.14, 0.16, d + 0.1, cx + w / 2 - 0.07, h - 0.08, cz, 0, 1.6)

    // ---- roof: ridge up the long axis ----
    setTransform(B('roof'), frameInto(_m1, cx, h, cz, Math.PI / 2))
    const rc = tintOf(b.roofHex)
    gable(B('roof'), d + 0.8, w + 0.8, b.ridge, rc.r, rc.g, rc.b)
    setTransform(B('roof'), null)
    if (b.roof === 'lean') {
      // a lean-to up the north wall: wood pile under it, no roof to speak of
      pbox('roof', b.roofHex, w + 0.6, 0.16, 2.2, cx, h + 0.6, cz + d / 2 + 0.9, 0, 2.0)
      for (const sx of [-1, 1]) pbox('wood', 0x4a3524, 0.14, h + 0.6, 0.14, cx + sx * (w / 2), (h + 0.6) / 2, cz + d / 2 + 1.9, 0, 1.6)
    }

    // ---- the door: a sliding leaf, run back along the outside of the wall ----
    // A barn door is slid, not swung: the leaf hangs from a rail over the
    // doorway and is pushed clear of it, so the opening stays *open* — before,
    // the leaf hung on a rotation and either floated in the yard or filled the
    // doorway from inside, and the barn read as sealed.
    const railY = 2.62
    pbox('metal', 0x4a443a, b.doorW * 2.3, 0.09, 0.09, doorX, railY, southZ - t / 2 - 0.09, 0, 2)
    // slide it to whichever side of the opening has a wall to park it against
    const roomEast = (cx + w / 2) - (doorX + doorHalf)
    const leafX = roomEast > b.doorW + 0.25
      ? doorX + doorHalf + b.doorW / 2 + 0.06
      : doorX - doorHalf - b.doorW / 2 - 0.06
    pbox('wood', 0x9c6e42, b.doorW, 2.46, 0.08, leafX, 1.24, southZ - t / 2 - 0.13, 0, 2.2)
    // two ledges and a Z brace, because a barn door is boards and bracing
    for (const y of [0.55, 1.95]) pbox('wood', 0x6f4d2e, b.doorW * 0.94, 0.12, 0.03, leafX, y, southZ - t / 2 - 0.19, 0, 1.6)
    for (const s2 of [-1, 1]) {   // strap hinges, hanging off the rail
      pbox('metal', 0x4a443a, b.doorW * 0.78, 0.05, 0.03, leafX, 1.24 + s2 * 0.78, southZ - t / 2 - 0.18)
      pbox('metal', 0x4a443a, 0.05, 0.42, 0.05, leafX + s2 * b.doorW * 0.36, railY - 0.24, southZ - t / 2 - 0.13)
    }
    pbox('metal', 0x3b352c, 0.1, 0.1, 0.06, leafX - b.doorW * 0.42, 1.15, southZ - t / 2 - 0.2)
    // a chalked board over the doorway
    pquad('paper', 0xb8ae94, 1.9, 0.5, doorX, 3.0, southZ - 0.16, Math.PI)

    // ---- colliders: four walls, split at the doorway ----
    ctx.colliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: northZ - t / 2, maxZ: northZ + t / 2 })
    ctx.colliders.push({ minX: cx - w / 2, maxX: cx - w / 2 + t, minZ: cz - d / 2, maxZ: cz + d / 2 })
    ctx.colliders.push({ minX: cx + w / 2 - t, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 })
    if (lw > 0.1) ctx.colliders.push({ minX: cx - w / 2, maxX: cx - w / 2 + lw, minZ: southZ - t / 2, maxZ: southZ + t / 2 })
    if (rw > 0.1) ctx.colliders.push({ minX: doorX + doorHalf, maxX: cx + w / 2, minZ: southZ - t / 2, maxZ: southZ + t / 2 })

    // ---- interior: stalls, hay, beams, tools ----
    if (b.kind === 'stable') {
      // four stalls down each side, a feed passage up the middle
      const stalls = 4
      const stepZ = (d - 3) / stalls
      for (let i = 0; i < stalls; i++) {
        const z = cz - d / 2 + 1.5 + stepZ * (i + 0.5)
        for (const sx of [-1, 1]) {
          const px = cx + sx * (w / 2 - 1.6)
          pbox('wood', 0x53402c, 0.12, 1.3, stepZ - 0.25, px, 0.75, z, 0, 1.4)
          pbox('wood', 0x53402c, 0.12, 1.3, 0.12, px, 0.75, z + stepZ / 2, 0, 1.4)
          if (i % 2 === 0) pbox('hay', 0xdcc07a, 0.7, 0.5, 0.9, px + sx * 0.7, 0.3, z, 0, 1.2)
        }
      }
      pbox('wood', 0x3f3020, w - 1.6, 0.1, 0.1, cx, 2.2, cz + d / 2 - 3.0, 0, 1.4)
    } else {
      // ---- a barn with a hay loft you can actually get into ----
      // The loft is a floor at LOFT_Y with a real staircase up to it (a ladder
      // was decoration nobody could climb). Both hand their tops to the level as
      // platforms, which is what `world.groundAt` reads: the risers are stepped
      // up, and the loft edge is not.
      // the loft runs from a little south of the barn's middle right up to the
      // north wall, so there is no slot behind it to fall into
      const loftZ0 = cz + d * 0.04, loftZ1 = cz + d / 2 - 0.16
      const loftW = w - 0.6
      pbox('wood', 0x3f3020, loftW, 0.16, loftZ1 - loftZ0, cx, LOFT_Y - 0.08, (loftZ0 + loftZ1) / 2, 0, 1.6)
      for (const sx of [-1, 1]) {
        pbox('wood', 0x3a2a1a, 0.18, LOFT_Y - 0.16, 0.18, cx + sx * (w / 2 - 0.7), (LOFT_Y - 0.16) / 2, cz + d * 0.28, 0, 1.6)
      }
      // bales on the loft floor, and a stack of them at the bottom of the stairs
      for (let i = 0; i < 3; i++) {
        pbox('hay', 0xdcc07a, 1.2, 0.58, 0.76, cx + w * 0.12 + i * 0.9, LOFT_Y + 0.29, cz + d * 0.34, 0, 1.2)
      }
      for (let i = 0; i < 4; i++) {
        const bx = cx - w / 2 + 1.1 + i * 0.95
        pbox('hay', 0xdcc07a, 1.3, 0.62, 0.8, bx, 0.36, cz - d / 2 + 1.2, 0, 1.4)
      }
      pbox('wood', 0x4a3524, w - 1.4, 0.12, 0.12, cx, LOFT_Y - 0.3, cz - d / 2 + 1.9, 0, 1.6)
      // ---- the stair: eight risers up the west wall to the loft's south edge ----
      const stepW = 1.12
      const sX0 = cx - w / 2 + t + 0.02
      const sZ0 = loftZ0 - STAIR_STEPS * STAIR_RUN
      for (let i = 0; i < STAIR_STEPS; i++) {
        const top = (LOFT_Y / STAIR_STEPS) * (i + 1)
        const zc = sZ0 + STAIR_RUN * (i + 0.5)
        pbox('wood', 0x8a6a44, stepW, top, STAIR_RUN + 0.02, sX0 + stepW / 2, top / 2, zc, 0, 1.4)
        ctx.platforms.push({ x0: sX0, x1: sX0 + stepW, z0: sZ0 + STAIR_RUN * i, z1: sZ0 + STAIR_RUN * (i + 1), y: top })
      }
      ctx.platforms.push({ x0: cx - loftW / 2, x1: cx + loftW / 2, z0: loftZ0, z1: loftZ1, y: LOFT_Y })
      // a hand rail up the open side of the stair (dressing: the level's
      // colliders are 2D, so a rail cannot be a wall as well)
      for (let i = 1; i < STAIR_STEPS; i++) {
        const top = (LOFT_Y / STAIR_STEPS) * (i + 1)
        pbox('wood', 0x6e5436, 0.07, 0.9, 0.07, sX0 + stepW, top + 0.45, sZ0 + STAIR_RUN * (i + 0.5), 0, 1.2)
      }
      // ---- a cart wheel somebody left, hub and spokes and all ----
      // (a bare 12-sided disc read as a boulder; a rim, six spokes and a hub
      // read as a wheel)
      const wx = cx + 1.0, wy = 0.62, wz = cz + d * 0.1
      pcyl('metal', 0x8a857a, 0.52, 0.52, 0.09, wx, wy, wz, 'x', 16)
      pcyl('wood', 0x6a5136, 0.1, 0.1, 0.2, wx - 0.06, wy, wz, 'x', 7)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU
        _m1.makeRotationX(-a)
        _m1.setPosition(wx, wy + Math.sin(a) * 0.18, wz + Math.cos(a) * 0.18)
        setTransform(B('wood'), _m1)
        box(B('wood'), 0.05, 0.05, 0.42, tintOf(0x6a5136).r, tintOf(0x6a5136).g, tintOf(0x6a5136).b, 1.2)
        setTransform(B('wood'), null)
      }
    }
    // a boarded ceiling, so standing inside a barn is standing under a roof and
    // not looking straight through the shingles into the overcast
    pbox('wood', 0x7a5c3c, w - 0.5, 0.1, d - 0.5, cx, h - 0.06, cz, 0, 1.8)
    // a lantern on a beam: no power out here, and nothing to burn
    pcyl('metal', 0x3a3630, 0.02, 0.02, 0.6, cx, h - 0.5, cz + 0.4, 'y', 4, false)
    pbox('metal', 0x2e2a24, 0.2, 0.28, 0.2, cx, h - 0.85, cz + 0.4)

    ctx.barns.push({ cx, cz, w, d, key: b.key, kind: b.kind })
  }

  // ============================ lakes ============================
  function buildLake(lk, ctx) {
    // the shore: bare, trampled dirt and grass the plough never touches
    pellipse('shore', 0xbfae92, lk.rx * 1.16, lk.rz * 1.16, lk.cx, 0.012, lk.cz, 22)
    pground('grass', 0xb4bf8c, lk.rx * 2.3, lk.rz * 2.3, lk.cx, 0.008, lk.cz, lk.rot, 4)
    // water, and the sky in it
    pellipse('water', 0x8fa39c, lk.rx, lk.rz, lk.cx, 0.03, lk.cz, 22)
    ctx.lakes.push({ cx: lk.cx, cz: lk.cz, rx: lk.rx, rz: lk.rz, rot: lk.rot })
    // a stone on the shore you can kneel at
    const dx = Math.cos(lk.rot + Math.PI / 2), dz = Math.sin(lk.rot + Math.PI / 2)
    const sx = lk.cx + dx * (lk.rz + 1.5), sz = lk.cz + dz * (lk.rz + 1.5)
    pblob('stone', 0xbdb8aa, 0.42, sx, 0.2, sz, 1)
    ctx.uses.push({
      rec: { kind: 'drink', prompt: 'Drink from the <b>lake</b>' },
      x: sx, y: 0.5, z: sz, w: 1.4, h: 1.4, d: 1.4
    })
  }

  // ============================ the standing crop ============================
  const CROP_TINT = {
    wheat: [1.0, 0.94, 0.82],
    barley: [1.0, 1.0, 0.9],
    fallow: [0.62, 0.86, 0.52],
    plough: [0.8, 0.78, 0.7]
  }

  function buildCrop(cell, rng) {
    const cropId = cell.crop.id
    const base = CROP_TINT[cropId] || CROP_TINT.wheat
    const tint = new THREE.Color(cell.crop.hex)
    const canola = cropId === 'canola'
    const dense = cropId === 'wheat' || cropId === 'barley' || canola
    const rowStep = dense ? 1.02 : 2.6
    const plantStep = dense ? 0.78 : 2.0
    const hMin = cropId === 'barley' ? 0.66 : canola ? 0.62 : 0.72
    const hMax = cropId === 'barley' ? 0.82 : canola ? 0.78 : 0.93
    const barnRect = cell.barn
      ? { x0: cell.barn.cx - cell.barn.w / 2, x1: cell.barn.cx + cell.barn.w / 2, z0: cell.barn.cz - cell.barn.d / 2, z1: cell.barn.cz + cell.barn.d / 2 }
      : null
    const pad = 0.5
    for (let z = cell.z0 + 0.6; z < cell.z1 - 0.6; z += rowStep) {
      for (let x = cell.x0 + 0.6; x < cell.x1 - 0.6; x += plantStep) {
        // hedgerow bands belong to the trees, not the plough
        if (z > cell.z1 - HEDGE || x > cell.x1 - HEDGE) continue
        if (cell.nsTrack && Math.abs(x - cell.nsX) < TRACK_HALF + 0.35) continue
        if (cell.ewTrack && Math.abs(z - cell.ewZ) < TRACK_HALF + 0.35) continue
        if (barnRect && x > barnRect.x0 - pad && x < barnRect.x1 + pad && z > barnRect.z0 - pad && z < barnRect.z1 + pad) continue
        if (cell.lake) {
          const dx = (x - cell.lake.cx) / cell.lake.rx, dz = (z - cell.lake.cz) / cell.lake.rz
          if (dx * dx + dz * dz < 1.12) continue
        }
        if (canola && cell.canola) {
          const d = Math.hypot(x - cell.canola.cx, z - cell.canola.cz)
          if (d > cell.canola.r) continue
        }
        // the tall-grass patches are the plough's gaps: no crop under them
        let inWeeds = false
        for (const wd of cell.weeds) {
          if (wd.rx < 2.2) continue     // the hedge margins sit in the hedge anyway
          const dx = (x - wd.cx) / wd.rx, dz = (z - wd.cz) / wd.rz
          if (dx * dx + dz * dz < 1.08) { inWeeds = true; break }
        }
        if (inWeeds) continue
        if (!dense && rng() < 0.55) continue
        const jx = x + (rng() - 0.5) * plantStep * 0.7
        const jz = z + (rng() - 0.5) * rowStep * 0.6
        const h = hMin + rng() * (hMax - hMin)
        const v = 0.82 + rng() * 0.36
        ptuft(jx, jz, 0.66 + rng() * 0.34, h, rng() * TAU, (rng() - 0.5) * 0.12,
          tint.r * base[0] * v, tint.g * base[1] * v, tint.b * base[2] * v)
      }
    }
  }

  // ============================ tall grass ============================
  // Waist-high stuff the plough never reached: a margin along each hedgerow and
  // whatever patches the plot rolled. Three crossed quads a clump, the same wind
  // shader as the crop, and a skip list so it never stands in a road, a barn, a
  // lake, a mound or a board.
  function buildWeeds(cell, rng) {
    if (!cell.weeds.length) return
    const barnRect = cell.barn
      ? { x0: cell.barn.cx - cell.barn.w / 2, x1: cell.barn.cx + cell.barn.w / 2, z0: cell.barn.cz - cell.barn.d / 2, z1: cell.barn.cz + cell.barn.d / 2 }
      : null
    for (const wd of cell.weeds) {
      const tint = new THREE.Color(wd.hex)
      const stepX = 0.74, stepZ = 0.68
      for (let z = wd.cz - wd.rz; z <= wd.cz + wd.rz; z += stepZ) {
        for (let x = wd.cx - wd.rx; x <= wd.cx + wd.rx; x += stepX) {
          const dx = (x - wd.cx) / wd.rx, dz = (z - wd.cz) / wd.rz
          const e = dx * dx + dz * dz
          if (e > 1) continue
          if (e > 0.62 && rng() < 0.45) continue       // ragged edge, not a lawn
          if (rng() < 0.16) continue
          if (x < cell.x0 + 0.4 || x > cell.x1 - 0.4 || z < cell.z0 + 0.4 || z > cell.z1 - 0.4) continue
          if (cell.nsTrack && Math.abs(x - cell.nsX) < TRACK_HALF + 0.45) continue
          if (cell.ewTrack && Math.abs(z - cell.ewZ) < TRACK_HALF + 0.45) continue
          if (barnRect && x > barnRect.x0 - 0.45 && x < barnRect.x1 + 0.45 && z > barnRect.z0 - 0.45 && z < barnRect.z1 + 0.45) continue
          if (cell.lake) {
            const lx = (x - cell.lake.cx) / cell.lake.rx, lz = (z - cell.lake.cz) / cell.lake.rz
            if (lx * lx + lz * lz < 1.04) continue
          }
          if (cell.sign && Math.hypot(x - cell.sign.x, z - cell.sign.z) < 1.5) continue
          let nearMound = false
          for (const m of cell.mounds) if (Math.hypot(m.x - x, m.z - z) < m.r + 0.7) { nearMound = true; break }
          if (nearMound) continue
          const h = wd.h * (0.72 + rng() * 0.5)
          const v = 0.85 + rng() * 0.3
          pweed(x + (rng() - 0.5) * stepX * 0.8, z + (rng() - 0.5) * stepZ * 0.8,
            0.52 + rng() * 0.3, h, rng() * TAU, (rng() - 0.5) * 0.16,
            tint.r * v, tint.g * v, tint.b * v)
        }
      }
    }
  }

  // ============================ boards & mounds ============================
  function buildSign(sg, ctx) {
    const x = sg.x, z = sg.z
    for (const s of [-1, 1]) {
      pcyl('wood', 0x4a3a28, 0.08, 0.07, 2.0, x + s * 0.72, 0, z, 'y', 5)
      ctx.colliders.push({ minX: x + s * 0.72 - 0.12, maxX: x + s * 0.72 + 0.12, minZ: z - 0.12, maxZ: z + 0.12 })
    }
    pquad('sign', 0xffffff, 1.7, 1.05, x, 1.62, z - 0.06, Math.PI)
    pquad('sign', 0xffffff, 1.7, 1.05, x, 1.62, z + 0.06, 0)
    pbox('wood', 0x44341f, 1.8, 1.15, 0.08, x, 1.62, z, 0, 1.4)
    ctx.uses.push({
      rec: { kind: 'sign', prompt: 'Read the <b>board</b>', metres: sg.metres },
      x, y: 1.5, z: z - 0.4, w: 1.7, h: 1.5, d: 0.8
    })
  }

  function buildMound(m, ctx) {
    const r = m.r
    pblob('soil', 0xb8a480, r, m.x, r * 0.32, m.z, 1.1)
    pblob('soil', 0xa08c6c, r * 0.66, m.x + r * 0.4, r * 0.24, m.z - r * 0.3, 1.05)
    // the hole somebody already started
    pslab('dirt', 0x6a5a44, r * 0.7, r * 0.55, m.x - r * 0.1, r * 0.44, m.z + r * 0.1, 0.4)
    const rec = {
      kind: 'dig', prompt: m.dug >= 1 ? 'Dig <b>deeper</b>' : 'Dig into the <b>soil</b>',
      mound: m, disabled: false
    }
    m.rec = rec
    ctx.uses.push({ rec, x: m.x, y: 0.6, z: m.z, w: 1.5, h: 1.3, d: 1.5 })
    ctx.mounds.push(m)
  }

  // ============================ one cell ============================
  // ctx = { colliders, uses, pickups, barns, lakes, mounds, fog, wantPickup }
  function buildCellMeshes(cell, detail) {
    const rng = mulberry32(level.hash2(level.seed ^ 0x5f2c81, cell.kx, cell.kz) >>> 0)
    const ctx = {
      colliders: [], uses: [], pickups: [], barns: [], lakes: [], mounds: [],
      fog: [], wantPickup: [], platforms: []
    }
    const far = detail === 'far'
    const cropTint = new THREE.Color(cell.crop.hex)
    if (far) {
      // ---- silhouettes only: a flat field in the crop's colour ----
      const farHex = new THREE.Color(cell.crop.hex).multiplyScalar(0.9).getHex()
      pground('soil', farHex, CELL, CELL, cell.x0 + CELL / 2, 0.002, cell.z0 + CELL / 2, 0, 8)
      for (const tr of cell.trees) buildTree(tr, ctx.colliders, 'far')
      if (cell.barn) {
        const b = cell.barn
        pbox('siding', b.woodHex, b.w, b.h, b.d, b.cx, b.h / 2, b.cz, 0, 2.4)
        setTransform(B('roof'), frameInto(_m1, b.cx, b.h, b.cz, Math.PI / 2))
        const rc = tintOf(b.roofHex)
        gable(B('roof'), b.d + 0.6, b.w + 0.6, b.ridge, rc.r, rc.g, rc.b)
        setTransform(B('roof'), null)
      }
      if (cell.lake) {
        pellipse('water', 0x7d8f8a, cell.lake.rx, cell.lake.rz, cell.lake.cx, 0.03, cell.lake.cz, 14)
      }
      return ctx
    }

    // ---- ground: the plot, the hedgerow strips, the track ----
    const soilHex = new THREE.Color().copy(cropTint).multiplyScalar(0.92).getHex()
    pground('soil', soilHex, CELL, CELL, cell.x0 + CELL / 2, 0, cell.z0 + CELL / 2, 0, 3.4)
    // hedgerow bands: rough grass under the trees
    pground('grass', 0xa9b87c, CELL, HEDGE, cell.x0 + CELL / 2, 0.02, cell.z1 - HEDGE / 2, 0, 3)
    pground('grass', 0xa9b87c, HEDGE, CELL, cell.x1 - HEDGE / 2, 0.02, cell.z0 + CELL / 2, 0, 3)
    // the dirt track: two ruts, a strip of grass down the middle, and it never
    // regrows (wiki: seeds sown on these roads do not germinate)
    if (cell.nsTrack) {
      pground('dirt', 0xd2bda0, TRACK_HALF * 2, CELL, cell.nsX, 0.026, cell.z0 + CELL / 2, 0, 3)
      for (const s of [-1, 1]) {
        const rx = cell.nsX + s * (TRACK_HALF - TYRE - 0.35)
        pground('dirt', 0x94806a, TYRE * 2, CELL, rx, 0.032, cell.z0 + CELL / 2, 0, 2.4)
      }
      pground('grass', 0xb2bb84, 0.5, CELL, cell.nsX, 0.034, cell.z0 + CELL / 2, 0, 2)
    }
    if (cell.ewTrack) {
      pground('dirt', 0xd2bda0, CELL, TRACK_HALF * 2, cell.x0 + CELL / 2, 0.028, cell.ewZ, 0, 3)
      for (const s of [-1, 1]) {
        const rz = cell.ewZ + s * (TRACK_HALF - TYRE - 0.35)
        pground('dirt', 0x94806a, CELL, TYRE * 2, cell.x0 + CELL / 2, 0.034, rz, 0, 2.4)
      }
      pground('grass', 0xb2bb84, CELL, 0.5, cell.x0 + CELL / 2, 0.036, cell.ewZ, 0, 2)
    }

    // ---- what stands on the plot ----
    for (const tr of cell.trees) buildTree(tr, ctx.colliders, 'near')
    for (const sh of cell.shrubs) buildShrub(sh, ctx.colliders)
    if (cell.barn) buildBarn(cell.barn, ctx)
    if (cell.lake) {
      buildLake(cell.lake, ctx)
      for (const r of cell.reeds) buildReed(r)
    }
    for (const m of cell.mounds) buildMound(m, ctx)
    if (cell.sign) buildSign(cell.sign, ctx)
    if (cell.canola) {
      ctx.uses.push({
        rec: { kind: 'canola', prompt: 'Step into the <b>canola</b>' },
        x: cell.canola.cx, y: 0.9, z: cell.canola.cz, w: 2.4, h: 1.8, d: 2.4
      })
    }

    // ---- crop, then the tall grass standing over its margins ----
    buildCrop(cell, rng)
    buildWeeds(cell, rng)

    // ---- loot: barns and the things already dug out of the soil ----
    for (const l of cell.barn ? cell.barn.loot : []) {
      if (level.taken.has(l.id)) continue
      ctx.wantPickup.push({ type: l.type, x: l.x, y: 0.62, z: l.z, id: l.id, noteId: l.noteId })
    }
    // (a mound's loot has no mesh: digging hands it straight to main.js, and
    // the id is marked taken the moment it is found)

    for (const f of cell.fog) ctx.fog.push(f)
    return ctx
  }

  // ============================ instances ============================
  // ---------- the sky: flat, leaden, and exactly the same at noon as at dusk ----------
  const sky = (() => {
    const geo = track(new THREE.SphereGeometry(118, 20, 12), 'geo')
    const pos = geo.attributes.position
    const cols = new Float32Array(pos.count * 3)
    const zenith = new THREE.Color(0x8d949a)
    const horizon = new THREE.Color(0xb9bdb2)
    const under = new THREE.Color(0x6c7266)
    const c = new THREE.Color()
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 118
      if (y < 0) c.copy(horizon).lerp(under, Math.min(1, -y * 2.4))
      else c.copy(horizon).lerp(zenith, Math.min(1, Math.pow(y, 0.7) * 1.35))
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3))
    const m = new THREE.Mesh(geo, basic({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }))
    m.renderOrder = -1
    m.frustumCulled = false
    m.name = 'l10:sky'
    group.add(m)
    return m
  })()

  // ---------- the light the level is allowed ----------
  // Nothing here has power, so there is no lamp to light your way: one broad
  // cloud light from above, plus the hemisphere on the sky. The barns are lit by
  // their own open doorways and by whatever you brought.
  const cloudLight = new THREE.DirectionalLight(0xd8ded2, 1.15)
  cloudLight.position.set(-40, 90, 18)
  cloudLight.target.position.set(0, 0, 0)
  group.add(cloudLight, cloudLight.target)

  // ---------- mist patches (camera-facing billboards, plus a sheet on the ground) ----------
  const mistGeo = track(new THREE.PlaneGeometry(2, 2), 'geo')
  const mistFlat = track(mistGeo.clone(), 'geo')
  mistFlat.rotateX(-Math.PI / 2)
  const mistMat = basic({
    map: tex.mistSpot, transparent: true, opacity: 0.2, depthWrite: false,
    color: 0xd2d8d2, fog: true, side: THREE.DoubleSide
  })
  const mistInst = new THREE.InstancedMesh(mistGeo, mistMat, MAX_MIST)
  const mistGround = new THREE.InstancedMesh(mistFlat, mistMat, MAX_MIST)
  mistInst.name = 'l10:mist'; mistGround.name = 'l10:mistGround'
  for (const m of [mistInst, mistGround]) { m.frustumCulled = false; m.renderOrder = 3; group.add(m) }

  // ---------- rain ----------
  const rainGeo = track(new THREE.PlaneGeometry(0.022, 0.7), 'geo')
  const rainMat = basic({ color: 0xd6dede, transparent: true, opacity: 0.4, depthWrite: false, fog: false, toneMapped: false })
  const rainInst = new THREE.InstancedMesh(rainGeo, rainMat, RAIN_DROPS)
  rainInst.name = 'l10:rain'
  rainInst.frustumCulled = false
  rainInst.renderOrder = 4
  group.add(rainInst)
  const drops = []
  {
    const r = mulberry32(0x10a1c0de)
    for (let i = 0; i < RAIN_DROPS; i++) {
      drops.push({
        a: r() * TAU, rad: 2 + r() * 26, y: r() * 16,
        sp: 9 + r() * 7, len: 0.4 + r() * 0.9, phase: r() * 10
      })
    }
  }

  // ---------- the worms, when somebody digs too deep ----------
  const wormGeo = track(new THREE.CylinderGeometry(0.035, 0.025, 0.3, 5), 'geo')
  const wormInst = new THREE.InstancedMesh(wormGeo, std({ color: 0xd8b0a2, roughness: 0.55 }), MAX_WORMS)
  wormInst.name = 'l10:worms'
  wormInst.frustumCulled = false
  wormInst.count = 0
  group.add(wormInst)
  const worms = []
  {
    const r = mulberry32(0x50a1)
    for (let i = 0; i < MAX_WORMS; i++) {
      worms.push({ a: r() * TAU, rad: 0.1 + r() * 0.9, sp: 1.4 + r() * 2.6, ph: r() * TAU, tilt: r() * TAU })
    }
  }

  // ============================ the way back, and the way out ============================
  const STATIC_USES = []
  function buildStatic() {
    SINK = new Map()
    // ---- the stile you came over (back to Level 9) ----
    {
      const gx = SPAWN.x, gz = SPAWN.z - 3.6
      for (const s of [-1, 1]) {
        pbox('wood', 0x4e3a26, 0.16, 1.5, 0.16, gx + s * (TRACK_HALF + 0.2), 0.75, gz, 0, 1.4)
        pbox('wood', 0x4e3a26, 0.16, 1.1, 0.16, gx + s * 0.9, 0.55, gz + 0.4, 0, 1.4)
      }
      for (const y of [0.35, 0.72, 1.12]) pbox('wood', 0x5b452c, TRACK_HALF * 2 + 0.5, 0.12, 0.12, gx, y, gz, 0, 1.4)
      for (const s of [-1, 1]) {
        pbox('wood', 0x5b452c, 0.6, 0.1, 0.1, gx + s * 1.9, 0.55, gz + 0.2, 0.5, 1.2)
      }
      // a board nailed to the top rail, pointing back the way you came
      pquad('sign', 0xffffff, 1.2, 0.5, gx, 1.55, gz - 0.1, Math.PI)
      STATIC_USES.push({
        rec: { kind: 'back', prompt: 'Climb the <b>stile</b> back toward the suburb', range: 4 },
        x: gx, y: 1.0, z: gz - 0.6, w: TRACK_HALF * 2, h: 1.8, d: 1.2
      })
    }
    // ---- the gate at the end of the walk: LEVEL 11 ----
    {
      const gx = SPAWN.x, gz = EXIT_Z
      for (const s of [-1, 1]) {
        pcyl('wood', 0x4a3a26, 0.22, 0.16, 6.4, gx + s * (TRACK_HALF + 0.9), 0, gz, 'y', 7)
        STATIC_USES.push({ collider: { minX: gx + s * (TRACK_HALF + 0.9) - 0.3, maxX: gx + s * (TRACK_HALF + 0.9) + 0.3, minZ: gz - 0.3, maxZ: gz + 0.3 } })
      }
      pbox('wood', 0x4a3a26, (TRACK_HALF + 0.9) * 2 + 0.4, 0.22, 0.26, gx, 6.2, gz, 0, 2)
      pquad('sign', 0xffffff, 4.2, 1.7, gx, 4.6, gz - 0.14, Math.PI)
      pquad('sign', 0xffffff, 4.2, 1.7, gx, 4.6, gz + 0.14, 0)
      pbox('wood', 0x3f3220, 4.4, 1.9, 0.14, gx, 4.6, gz, 0, 2)
      // the funnel: a wire fence running out from the gate on both sides, so the
      // field out there really does stop at this line
      for (const s of [-1, 1]) {
        for (let d = 1.4; d <= 70; d += 3.4) {
          const px = gx + s * (TRACK_HALF + 0.9 + d)
          pcyl('wood', 0x5a4a34, 0.07, 0.06, 1.5, px, 0, gz, 'y', 4)
          for (const y of [0.62, 1.16]) pbox('metal', 0x6a6a5e, 3.4, 0.035, 0.035, px + s * 1.7, y, gz, 0, 2)
          STATIC_USES.push({ collider: { minX: px - 0.16, maxX: px + 0.16, minZ: gz - 0.16, maxZ: gz + 0.16 } })
        }
      }
      STATIC_USES.push({
        rec: { kind: 'exit', prompt: 'Walk under the <b>LEVEL 11</b> board' },
        x: gx, y: 1.6, z: gz + 1.2, w: TRACK_HALF * 2, h: 2.6, d: 2.0
      })
    }
    // bake
    const g = new THREE.Group()
    g.name = 'l10:static'
    for (const [name, b] of SINK) {
      const geo = b.toGeometry()
      if (!geo) continue
      const def = BIN_DEFS[name] || { cast: true, receive: true }
      const mesh = new THREE.Mesh(geo, MAT[name] || MAT.wood)
      mesh.name = 'l10:static:' + name
      mesh.castShadow = def.cast
      mesh.receiveShadow = def.receive
      g.add(mesh)
    }
    group.add(g)
    SINK = null
    return g
  }
  const staticGroup = buildStatic()

  // ============================ streaming ============================
  const tiles = new Map()
  const farBins = new Map()
  const farGroup = new THREE.Group()
  farGroup.name = 'l10:far'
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

  let barnsNow = []
  let lakesNow = []
  let mistBase = []
  let platformsNow = []
  let staticUseMeshes = []

  const SHARED_GEO = new Set([useBox, noteGeo, ringGeo, ringMat, noteMat])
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
    const rng = mulberry32(level.hash2(level.seed ^ 0x3b91, rec.x | 0, rec.z | 0) >>> 0)
    let mesh
    if (rec.type === 'note') {
      mesh = new THREE.Group()
      const p = new THREE.Mesh(noteGeo, noteMat)
      p.rotation.set(-Math.PI / 2, 0, rng() * 3)
      mesh.add(p)
    } else if (rec.type === 'energy') mesh = energyBarMesh()
    else if (rec.type === 'battery') mesh = batteryMesh()
    else mesh = thermosMesh(rng)
    mesh.position.set(rec.x, rec.y, rec.z)
    mesh.traverse((o) => {
      if (o.isMesh && o.material && o.material.envMapIntensity === 1) o.material.envMapIntensity = 0.35
    })
    const out = {
      type: rec.type, mesh, x: rec.x, z: rec.z, baseY: rec.y, phase: rng() * 10,
      taken: false, spin: rec.type !== 'note', noteId: rec.noteId || null, id: rec.id
    }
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
    g.name = 'l10:tile:' + cell.key
    const t = {
      key: cell.key, kx: cell.kx, kz: cell.kz, group: g, cell,
      colliders: ctx.colliders, uses: [], pickups: [],
      barns: ctx.barns, lakes: ctx.lakes, mounds: ctx.mounds, fog: ctx.fog,
      platforms: ctx.platforms
    }
    for (const u of ctx.uses) {
      const m = new THREE.Mesh(useBox, useMat)
      m.name = 'l10:use'
      m.visible = false
      m.scale.set(u.w, u.h, u.d)
      m.position.set(u.x, u.y, u.z)
      m.userData.use = u.rec
      g.add(m)
      t.uses.push(m)
    }
    for (const rec of ctx.wantPickup) {
      const p = makePickup(rec)
      g.add(p.mesh, p.ring)
      t.pickups.push(p)
    }
    for (const [name, b] of SINK) {
      const geo = b.toGeometry()
      if (!geo) continue
      const def = BIN_DEFS[name] || { cast: true, receive: true }
      let mat = MAT[name]
      if (!mat) {
        if (!warnedBins.has(name)) {
          warnedBins.add(name)
          console.warn(`buildLevel10: no material for bin "${name}" — falling back to "grass"`)
        }
        mat = MAT.grass
      }
      const mesh = new THREE.Mesh(geo, mat)
      mesh.name = 'l10:' + name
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
    for (let dz = -FAR_R; dz <= FAR_R; dz++) {
      for (let dx = -FAR_R; dx <= FAR_R; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) <= NEAR_R) continue
        buildFarCell(level.cell(centre.kx + dx, centre.kz + dz))
      }
    }
    for (const [name, b] of farBins) {
      const geo = b.toGeometry()
      if (!geo) continue
      const def = BIN_DEFS[name] || { cast: true, receive: true }
      const mesh = new THREE.Mesh(geo, MAT[name] || MAT.grass)
      mesh.name = 'l10:far:' + name
      mesh.castShadow = false
      mesh.receiveShadow = def.receive
      farGroup.add(mesh)
      farMeshes.push(mesh)
    }
    SINK = null
    farDirty = false
  }

  // Hand main.js one consistent view of the streaming world.
  function rebuild() {
    colliders.length = 0
    uses.length = 0
    pickups.length = 0
    interactionRoots.length = 0
    barnsNow = []
    lakesNow = []
    mistBase = []
    platformsNow = []
    for (const c of STATIC_USES) if (c.collider) colliders.push(c.collider)
    for (const t of tiles.values()) {
      colliders.push(...t.colliders)
      for (const m of t.uses) { uses.push(m); interactionRoots.push(m) }
      for (const p of t.pickups) { pickups.push(p); interactionRoots.push(p.mesh) }
      barnsNow.push(...t.barns)
      lakesNow.push(...t.lakes)
      mistBase.push(...t.fog)
      if (t.platforms) platformsNow.push(...t.platforms)
    }
    for (const m of staticUseMeshes) { uses.push(m); interactionRoots.push(m) }
    mistInst.count = Math.min(mistBase.length, MAX_MIST)
    mistGround.count = mistInst.count
  }

  // ---------- the ring plan ----------
  function plan(px, pz) {
    const kx = Math.floor(px / CELL)
    const kz = Math.floor(pz / CELL)
    const key = cellKey(kx, kz)
    if (key === centreKey) {
      if (buildQueue.length) {
        const job = buildQueue.shift()
        job()
        rebuild()
      }
      return
    }
    const jumped = Math.hypot(kx - centre.kx, kz - centre.kz) > 1.5
    centreKey = key
    centre = { kx, kz }
    for (const t of [...tiles.values()]) {
      if (Math.max(Math.abs(t.kx - kx), Math.abs(t.kz - kz)) > NEAR_R) disposeTile(t)
    }
    const want = []
    for (let dz = -NEAR_R; dz <= NEAR_R; dz++) {
      for (let dx = -NEAR_R; dx <= NEAR_R; dx++) {
        const k = cellKey(kx + dx, kz + dz)
        if (!tiles.has(k)) want.push({ dx, dz, d: Math.abs(dx) + Math.abs(dz) })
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
    rain: 0, rainTarget: 0, rainT: 14, raining: false, wet: 0,
    gust: 0, gustT: 12, wind: 1,
    inWater: false, progress: 0, wantExit: false, arrived: false,
    erupt: null, mothsNear: false
  }
  const events = []
  const smiler = { active: false, dist: 999 }
  const flicker = { active: false }
  const playerEffect = { sanity: 0, slow: 1, inFog: 0 }
  const eye = { x: SPAWN.x, z: SPAWN.z }

  function inLake(x, z) {
    for (const l of lakesNow) {
      const dx = x - l.cx, dz = z - l.cz
      const c = Math.cos(-l.rot), s = Math.sin(-l.rot)
      const lx = dx * c - dz * s, lz = dx * s + dz * c
      if ((lx * lx) / (l.rx * l.rx) + (lz * lz) / (l.rz * l.rz) < 1) return l
    }
    return null
  }
  function inBarn(x, z, margin = 0.35) {
    for (const b of barnsNow) {
      if (Math.abs(x - b.cx) < b.w / 2 - margin && Math.abs(z - b.cz) < b.d / 2 - margin) return b
    }
    return null
  }
  const inSafe = (x, z) => !!inBarn(x, z)
  // The floor under your feet: 0 out in the field, a stair riser or the loft
  // board inside a barn. A surface only counts if you are level with it or it is
  // within one step, so the lofts are climbed and their edges are not.
  function groundAt(x, z, y) {
    let best = 0
    for (const p of platformsNow) {
      if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue
      if (y < p.y - STEP_UP) continue
      if (p.y > best) best = p.y
    }
    return best
  }

  // ============================ interaction ============================
  function interact(rec) {
    if (rec.kind === 'exit') { STATE.wantExit = true; events.push({ type: 'exit' }); return }
    if (rec.kind === 'back') { events.push({ type: 'back' }); return }
    if (rec.kind === 'sign') { events.push({ type: 'sign', metres: rec.metres }); return }
    if (rec.kind === 'shedDoor') { events.push({ type: 'shedDoor' }); return }
    if (rec.kind === 'drink') {
      const l = inLake(eye.x, eye.z) || null
      events.push({ type: 'drink', lake: !!l })
      return
    }
    if (rec.kind === 'canola') { events.push({ type: 'canola' }); return }
    if (rec.kind === 'dig') {
      const m = rec.mound
      if (!m || m.dug >= 2) { events.push({ type: 'spent' }); return }
      m.dug++
      if (m.dug === 1) {
        if (m.loot && !m.found) {
          m.found = true
          level.taken.add(m.loot.id)
          events.push({ type: 'found', loot: m.loot, x: m.x, z: m.z })
        } else {
          events.push({ type: 'nothing', x: m.x, z: m.z })
        }
        rec.prompt = 'Dig <b>deeper</b>'
      } else {
        // past a metre: the wiki is explicit about what happens next
        STATE.erupt = { x: m.x, z: m.z, t: 0 }
        rec.disabled = true
        events.push({ type: 'worms', x: m.x, z: m.z })
      }
    }
  }
  const canReach = (rec) => rec.kind !== 'dig' || Math.hypot(eye.x - rec.mound.x, eye.z - rec.mound.z) < 4.5

  // ============================ per-frame ============================
  let mistTick = 0
  function update(dt, t, px, pz, camPos, opts = {}) {
    playerEffect.sanity = 0
    playerEffect.slow = 1
    eye.x = px; eye.z = pz

    plan(px, pz)
    if (farDirty) rebuildFar()

    // the sky dome travels with you, so the horizon never gets a visible edge
    sky.position.set(px, 0, pz)

    if (!STATE.arrived) { STATE.arrived = true; events.push({ type: 'arrive' }) }

    // ---- weather: overcast for ever, with brief spells of light rain ----
    STATE.rainT -= dt
    if (STATE.rainT <= 0) {
      STATE.raining = !STATE.raining
      if (STATE.raining) {
        STATE.rainT = RAIN_LEN[0] + Math.random() * (RAIN_LEN[1] - RAIN_LEN[0])
        events.push({ type: 'rainStart' })
      } else {
        STATE.rainT = RAIN_GAP[0] + Math.random() * (RAIN_GAP[1] - RAIN_GAP[0])
        events.push({ type: 'rainEnd' })
      }
    }
    const target = STATE.raining ? 1 : 0
    STATE.rain += THREE.MathUtils.clamp(target - STATE.rain, -dt * 0.45, dt * 0.45)
    STATE.wet = Math.max(STATE.wet - dt * 0.02, STATE.rain)

    // ---- wind: the crop goes over in long slow waves, and now and then a gust ----
    STATE.gust = Math.max(0, STATE.gust - dt * 0.55)
    STATE.gustT -= dt
    if (STATE.gustT <= 0) {
      STATE.gustT = 11 + Math.random() * 20
      STATE.gust = 1
      events.push({ type: 'gust' })
    }
    STATE.wind = WIND_BASE + STATE.gust * 1.5 + Math.sin(t * 0.23) * 0.22
    windU.uTime.value = t
    windU.uWind.value = STATE.wind

    // ---- rain drops: a box of falling streaks that travels with the camera ----
    const cx = camPos ? camPos.x : px, cz = camPos ? camPos.z : pz
    const drops_on = Math.floor(RAIN_DROPS * STATE.rain)
    for (let i = 0; i < RAIN_DROPS; i++) {
      const d = drops[i]
      if (i >= drops_on) { _m1.makeScale(0, 0, 0); _m1.setPosition(0, -999, 0); rainInst.setMatrixAt(i, _m1); continue }
      d.y -= d.sp * dt
      if (d.y < 0) d.y += 16
      const a = d.a + t * 0.05
      const x = cx + Math.cos(a) * d.rad, z = cz + Math.sin(a) * d.rad
      _q.setFromAxisAngle(UP, a)
      _v.set(x, d.y, z)
      _sc.set(1, d.len, 1)
      _m1.compose(_v, _q, _sc)
      rainInst.setMatrixAt(i, _m1)
      void d.phase
    }
    rainInst.instanceMatrix.needsUpdate = true
    rainInst.count = Math.max(1, drops_on)
    rainMat.opacity = 0.14 + 0.34 * STATE.rain

    // ---- mist: a few patches of it hanging in the low ground ----
    mistTick -= dt
    if (mistTick <= 0) mistTick = 1 / 30
    const nMist = Math.min(mistBase.length, MAX_MIST)
    for (let i = 0; i < nMist; i++) {
      const f = mistBase[i]
      const dx = Math.sin(t * 0.06 + f.drift) * 2.4
      const dz = Math.cos(t * 0.045 + f.drift * 1.6) * 2.4
      const x = f.x + dx, z = f.z + dz
      const a = Math.atan2(cx - x, cz - z)
      _q.setFromAxisAngle(UP, a)
      _v.set(x, f.h * 0.6 + 0.7, z)
      _s.set(f.r * 1.05, f.h * 1.5 + 0.9, 1)
      _m1.compose(_v, _q, _s)
      mistInst.setMatrixAt(i, _m1)
      _q.identity()
      _v.set(x, 0.05, z)
      _s.set(f.r * 1.1, 1, f.r * 1.0)
      _m1.compose(_v, _q, _s)
      mistGround.setMatrixAt(i, _m1)
    }
    mistInst.count = nMist
    mistGround.count = nMist
    mistInst.instanceMatrix.needsUpdate = true
    mistGround.instanceMatrix.needsUpdate = true
    mistMat.opacity = 0.16 + STATE.rain * 0.16

    // ---- water, and what wading in it costs you ----
    const lake = inLake(px, pz)
    STATE.inWater = !!lake
    if (lake) {
      playerEffect.slow = 0.7
      playerEffect.sanity = 0.16
    }
    // rain on the crop, and standing in the wet: cold, slow, tiring
    if (STATE.rain > 0.3) playerEffect.sanity += STATE.rain * 0.16

    // ---- the worms come up ----
    if (STATE.erupt) {
      STATE.erupt.t += dt
      const e = STATE.erupt
      const k = Math.min(1, e.t / 0.5)
      for (let i = 0; i < MAX_WORMS; i++) {
        const w = worms[i]
        const rise = Math.max(0, Math.sin(e.t * w.sp + w.ph)) * 0.9 * k * Math.max(0, 1 - e.t / 2.6)
        const rad = w.rad * (0.4 + Math.min(1, e.t * 1.4))
        _v.set(e.x + Math.cos(w.a) * rad, 0.05 + rise, e.z + Math.sin(w.a) * rad)
        _q.setFromAxisAngle(UP, w.tilt + e.t * 1.7)
        _s.set(1, 0.7 + rise, 1)
        _m1.compose(_v, _q, _s)
        wormInst.setMatrixAt(i, _m1)
      }
      wormInst.count = MAX_WORMS
      wormInst.instanceMatrix.needsUpdate = true
      if (e.t > 3.4) { STATE.erupt = null; wormInst.count = 0 }
    } else if (wormInst.count) wormInst.count = 0

    // ---- the way out gets closer, and the level says so ----
    STATE.progress = exitProgress(pz)
    if (distanceToExit(pz) < 60 && !level.seen.has('gate')) {
      level.seen.add('gate')
      events.push({ type: 'gateNear', metres: distanceToExit(pz) })
    }

    // ---- barns you walk into ----
    const barn = inBarn(px, pz, 0.6)
    if (barn && !level.entered.has(barn.key)) {
      level.entered.add(barn.key)
      events.push({ type: 'barn', kind: barn.kind, first: level.entered.size === 1 })
    }

    // ---- the tall grass closes over you, once ----
    if (!level.seen.has('weeds')) {
      for (const t2 of tiles.values()) {
        for (const wd of t2.cell.weeds) {
          const dx = (px - wd.cx) / wd.rx, dz = (pz - wd.cz) / wd.rz
          if (dx * dx + dz * dz < 0.55 && playerEffect.slow === 1) {
            level.seen.add('weeds')
            events.push({ type: 'weeds' })
            break
          }
        }
        if (level.seen.has('weeds')) break
      }
    }

    // ---- canola, once ----
    if (!level.seen.has('canola')) {
      for (const t2 of tiles.values()) {
        const c = t2.cell.canola
        if (c && Math.hypot(px - c.cx, pz - c.cz) < c.r + 1.5) {
          level.seen.add('canola')
          events.push({ type: 'canolaNear' })
          break
        }
      }
    }

    // ---- pickups bob, and remember what has been taken ----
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
      p.mesh.position.y = p.baseY + Math.sin(t * 1.6 + p.phase) * 0.035
    }
  }

  // ============================ exits & probes ============================
  const onTrack = (x, pad = 0) => {
    const c = nsTrackCentre(x, pad)
    return c !== null && Math.abs(x - c) <= EXIT_HALF + pad
  }
  const crossedExit = (x, z) => {
    if (STATE.wantExit) return true
    if (!onTrack(x)) return false
    return z >= EXIT_Z && z <= EXIT_Z + 5.0
  }
  const exitProximity = (x, z) => {
    if (!onTrack(x, 3)) return distanceToExit(z) < 24 ? 0.35 : 0
    return THREE.MathUtils.clamp(1 - distanceToExit(z) / 40, 0, 1)
  }
  // there is no lamp on this level, and no night either: the overcast is the
  // light, and a barn's own shadow is the only darkness worth the name
  function nearestOnFixture(px, pz) {
    const inside = inBarn(px, pz, 0.2)
    return { fixture: { value: inside ? 0.42 : 0.92, state: 'day' }, dist: 2 }
  }
  // `litNear` drives the shadow-casting spotlight main.js hangs over the
  // player. On this level the light is the whole overcast sky, so the spot is
  // kept low: it is there to give the crop a shadow, not to be a lamp.
  function litNear(px, pz) {
    const inside = inBarn(px, pz, 0.2)
    return THREE.MathUtils.clamp((inside ? 0.16 : 0.34) - STATE.rain * 0.06, 0.1, 1)
  }

  // ============================ static use meshes ============================
  {
    for (const u of STATIC_USES) {
      if (!u.rec) continue
      const m = new THREE.Mesh(useBox, useMat)
      m.name = 'l10:use'
      m.visible = false
      m.scale.set(u.w, u.h, u.d)
      m.position.set(u.x, u.y, u.z)
      m.userData.use = u.rec
      group.add(m)
      staticUseMeshes.push(m)
    }
  }

  // ============================ first build ============================
  plan(level.spawn.x, level.spawn.z)
  rebuildFar()
  rebuild()
  update(0.016, 0, level.spawn.x, level.spawn.z, null, {})
  events.length = 0
  STATE.arrived = false

  // ============================ dispose ============================
  function dispose() {
    for (const t of [...tiles.values()]) disposeTile(t)
    for (const m of farMeshes) m.geometry.dispose()
    staticGroup.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose() })
    for (const inst of [mistInst, mistGround, rainInst, wormInst]) {
      inst.geometry.dispose?.()
      inst.dispose?.()
    }
    for (const g of disposables.geo) g.dispose()
    for (const m of disposables.mat) m.dispose()
    for (const t2 of disposables.tex) t2.dispose()
  }

  return {
    group, colliders, fixtures, pickups, uses, interactionRoots, interact, canReach,
    figure: null, smiler, flicker, events, playerEffect, machinery: 0, jazzProx: 0,
    update, nearestOnFixture, gazeIntensity: () => 0, litNear, groundAt,
    inSafe, inManila: inSafe, inWater: (x, z) => inLake(x, z), crossedExit, exitProximity,
    exit: level.exit, exitPush: { x: 0, z: 1 }, exitState: null,
    exitPlane: null,
    near: STATE,
    get barns() { return barnsNow },
    get lakes() { return lakesNow },
    spawn: level.spawn,
    stats: () => ({ tiles: tiles.size, far: farMeshes.length, mist: mistBase.length }),
    dispose, tex
  }
}

export { buildLevel10 as buildWorld }
