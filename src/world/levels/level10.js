import { mulberry32 } from './level0.js'

// Level 10 — "Bumper Crop" (data only).
//
// Wikidot: an endless pasture of wheat and barley, cut into plots by lines of
// trees and shrubbery. The sky never changes: flat overcast, brief light rain,
// patches of fog, and only the wind in the crop to tell you time is passing.
// Lakes sit below one consistent elevation (the soil will not take the water),
// their shore free of the plough. Empty barns, stables and sheds stand about
// with wood and nails still in them. The only things alive here are the worms
// under the soil — a metre of dirt, then a mass of them — and digging deeper
// than that is how people get hurt.
//
// You arrive from Level 9: a walkway out of the suburb, a stile, and then crop
// to the horizon. The way on is the wiki's own: find a dirt road and follow it
// for a long time. The tracks only ever run, and the level counts the metres you
// walk north on one — at EXIT_METRES the road hands you to Level 11.
//
// ---------- the infinite part ----------
// Same contract as Level 9, because it is the same problem: every cell is a pure
// function of (seed, kx, kz). A cell owns its own square of field, the hedgerow
// on its north and east edges (so every boundary between two cells is a line of
// trees, and no cell ever draws a neighbour's hedge), and the dirt tracks that
// run through it. buildLevel10.js streams the cells around you in rings, so the
// pasture has no edge in any direction.
//
// Consequences (sanity, toasts, sound) belong to main.js via `events`.

export const CELL = 48             // one field plot, edge to edge (incl. its hedge)
export const HEDGE = 2.0           // hedgerow band inside the cell's north/east edges
export const TRACK_HALF = 2.3      // dirt track: half width, kerb to kerb
export const TYRE = 0.62           // each of the two tyre ruts inside the track

// Dirt tracks, the level's only roads. A north–south track runs down every
// NS_TRACK_MOD-th column, NS_TRACK_OFF metres inside its western edge, so the
// whole band is inside one cell and no two cells ever overlap a road.
export const NS_TRACK_MOD = 4
export const NS_TRACK_OFF = 8
// and an east–west track along every EW_TRACK_MOD-th row, for the crossings
export const EW_TRACK_MOD = 5
export const EW_TRACK_OFF = 8

// Streaming (buildLevel10.js): one tile per cell, in Chebyshev rings.
export const TILE = CELL
export const NEAR_R = 1            // full detail: crops, barns, lakes, mounds
export const FAR_R = 3             // silhouette ring: a flat field, a few trees

// The arrival: on the north–south track of column 0, a couple of metres inside
// the first cell, facing north up the road it arrived on.
export const SPAWN = { x: NS_TRACK_OFF, z: 2.6 }
export const SPAWN_YAW = Math.PI   // camera yaw that looks up +z (north)
export const EXIT_METRES = 320     // how far north up a track before Level 11
export const EXIT_Z = SPAWN.z + EXIT_METRES

// Journal entries a barn or a mound can hold. Only ever these ids (ItemRegistry
// owns the text), so an infinite field cannot invent a note nobody wrote.
const NOTES = ['l10-arrival', 'l10-field', 'l10-worms', 'l10-road']

const CROPS = [
  { id: 'wheat', hex: 0xc9a44e },
  { id: 'wheat', hex: 0xbb9645 },
  { id: 'wheat', hex: 0xd3ac56 },
  { id: 'barley', hex: 0xb8ac72 },
  { id: 'barley', hex: 0xa8a068 },
  { id: 'fallow', hex: 0x6b7a4a },   // grass left out of rotation
  { id: 'plough', hex: 0x6a5a42 }    // bare, turned earth
]
const CANOLA = { id: 'canola', hex: 0xd8c24a }

// Tints are the albedo on this level (the overcast is bright and the textures
// are painted for it), so the palette sits a stop or two higher than Level 9's.
const BARK = [0x6a5a48, 0x5e5040, 0x74624c, 0x554a3c]
const LEAF = [0x7d9460, 0x6b8452, 0x8aa06a, 0x5f7a48]
const WOOD = [0xc08a5a, 0xa8784e, 0xd09c6c, 0x8e6440]   // weathered barn board
const ROOF = [0x6e6a62, 0x625e56, 0x7a756a, 0x575349]
const TREE_KINDS = ['oak', 'oak', 'poplar', 'poplar', 'pine', 'bare']

// ---------- cell maths ----------

export function cellKey(kx, kz) { return kx + ',' + kz }

/** The well-mixed hash a cell is allowed to know: (seed, kx, kz), nothing else. */
export function hash2(seed, kx, kz) {
  let h = (seed ^ 0x1b873593) >>> 0
  h = Math.imul(h ^ (kx + 0x9e3779b9), 0x85ebca6b) >>> 0
  h = Math.imul(h ^ (kz + 0xc2b2ae35), 0x27d4eb2f) >>> 0
  h ^= h >>> 15; h = Math.imul(h, 0x2545f491) >>> 0
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0
  h ^= h >>> 16
  return h >>> 0
}

/** Centre of the nearest north–south dirt track to x, or null if x is off one. */
export function nsTrackCentre(x, pad = 0) {
  const k = Math.round((x - NS_TRACK_OFF) / CELL)
  const kk = Math.round(k / NS_TRACK_MOD) * NS_TRACK_MOD
  const cx = kk * CELL + NS_TRACK_OFF
  return Math.abs(x - cx) <= TRACK_HALF + pad ? cx : null
}
/** Centre of the nearest east–west dirt track to z, or null. */
export function ewTrackCentre(z, pad = 0) {
  const k = Math.round((z - EW_TRACK_OFF) / CELL)
  const kk = Math.round((k - 1) / EW_TRACK_MOD) * EW_TRACK_MOD + 1
  const cz = kk * CELL + EW_TRACK_OFF
  return Math.abs(z - cz) <= TRACK_HALF + pad ? cz : null
}
/** How far north up a track you still have to walk. */
export const distanceToExit = (z) => Math.max(0, EXIT_Z - z)
/** Metres walked north out of EXIT_METRES, 0..1. */
export const exitProgress = (z) => Math.min(1, Math.max(0, (z - SPAWN.z) / EXIT_METRES))

// ---------- one cell ----------

/**
 * Build every record that belongs to cell (kx, kz). Pure: the same
 * (seed, kx, kz) always gives the same cell, which is what makes streaming safe.
 */
export function buildCell(seed, kx, kz) {
  const rng = mulberry32(hash2(seed, kx, kz))
  const rand = (a, b) => a + rng() * (b - a)
  const pick = (arr) => arr[(rng() * arr.length) | 0]
  const h0 = hash2(seed ^ 0x51ed270b, kx, kz)

  const x0 = kx * CELL, z0 = kz * CELL
  const x1 = x0 + CELL, z1 = z0 + CELL
  const key = cellKey(kx, kz)
  const isArrival = kx === 0 && kz === 0
  const nsTrack = kx % NS_TRACK_MOD === 0
  const ewTrack = ((kz % EW_TRACK_MOD) + EW_TRACK_MOD) % EW_TRACK_MOD === 1

  const cell = {
    kx, kz, key, x0, z0, x1, z1,
    nsTrack, ewTrack,
    nsX: x0 + NS_TRACK_OFF,
    ewZ: z0 + EW_TRACK_OFF,
    crop: null, trees: [], shrubs: [], barn: null, lake: null,
    mounds: [], canola: null, sign: null, fog: [], loot: [], reeds: [], weeds: []
  }

  // ---- what the cell is growing ----
  let crop = isArrival ? CROPS[0] : (h0 % 3 === 0 ? CROPS[2] : pick(CROPS))
  if (crop.id === 'plough' && isArrival) crop = CROPS[0]
  cell.crop = crop

  // ---- what nothing may be built on ----
  // keep-outs are checked in cell-local metres; the track bands, the two
  // hedgerow edges, and whatever has already been placed this cell.
  // `keep` = everything the plough keeps out of. `structs` = the same minus the
  // two hedgerow bands, because those bands are where the trees and shrubbery
  // are *supposed* to stand (checking them against `keep` would ban every tree
  // on the boundary and leave the plots unfenced).
  const keep = []
  const structs = []
  const block2 = (r) => { keep.push(r); structs.push(r) }
  if (nsTrack) block2({ x0: cell.nsX - TRACK_HALF - 0.7, x1: cell.nsX + TRACK_HALF + 0.7, z0, z1 })
  if (ewTrack) block2({ x0, x1, z0: cell.ewZ - TRACK_HALF - 0.7, z1: cell.ewZ + TRACK_HALF + 0.7 })
  keep.push({ x0, x1, z0: z1 - HEDGE, z1 })        // north hedgerow
  keep.push({ x0: x1 - HEDGE, x1, z0, z1 })        // east hedgerow
  if (isArrival) block2({ x0: x0, x1: x0 + 24, z0: z0, z1: z0 + 24 }) // room to arrive in
  const free = (x, z, pad = 0) => {
    if (x < x0 + 3 + pad || x > x1 - 3 - pad || z < z0 + 3 + pad || z > z1 - 3 - pad) return false
    for (const k of keep) {
      if (x > k.x0 - pad && x < k.x1 + pad && z > k.z0 - pad && z < k.z1 + pad) return false
    }
    return true
  }

  // ---- barns, stables, sheds ----
  // One structure at most per plot, and the arrival plot always has one: the
  // building you see first has to be the one on the wiki page.
  if (isArrival || rng() < 0.17) {
    const kind = isArrival ? 'barn' : rng() < 0.62 ? 'barn' : rng() < 0.55 ? 'stable' : 'shed'
    const w = kind === 'shed' ? rand(3.0, 4.0) : kind === 'stable' ? rand(8.4, 10.2) : rand(7.2, 9.0)
    const d = kind === 'shed' ? rand(3.2, 4.4) : kind === 'stable' ? rand(14, 18) : rand(10.5, 14)
    let cx = 0, cz = 0, tries = 0
    do {
      cx = x0 + CELL / 2 + rand(-9, 9)
      cz = z0 + CELL / 2 + rand(-9, 9)
      tries++
    } while (!free(cx, cz, Math.max(w, d) / 2 + 2) && tries < 12)
    if (isArrival) { cx = x0 + 31; cz = z0 + 27 }
    if (free(cx, cz, Math.max(w, d) / 2 + 1.5) || isArrival) {
      const open = kind !== 'shed' || rng() < 0.5
      const barn = {
        kind, cx, cz, w, d,
        h: kind === 'shed' ? 2.5 : rand(4.8, 5.4),   // a hay loft at 2.42 and a ceiling over it
        ridge: kind === 'shed' ? 0.9 : rand(2.0, 2.8),
        doorW: kind === 'shed' ? 1.2 : rand(2.2, 3.0),
        doorT: kind === 'shed' ? 0 : rand(-1.4, 1.4),
        woodHex: pick(WOOD),
        roofHex: pick(ROOF),
        roof: kind === 'shed' ? 'gable' : rng() < 0.78 ? 'gable' : 'lean',
        open,
        lit: false,
        loot: [],
        note: null
      }
      barn.key = key + ':' + (cx | 0) + ':' + (cz | 0)
      // stock: wood and nails on the page, but what a wanderer can carry out of
      // here is food, batteries and the odd page somebody left nailed to a post
      // sheds are sealed: what is in them stays in them
      const n = kind === 'shed' ? 0 : 1 + ((rng() * 2) | 0)
      const types = ['almond', 'energy', 'energy', 'battery']
      for (let i = 0; i < n; i++) {
        const t = pick(types)
        barn.loot.push({
          type: t,
          x: cx + rand(-w / 5, w / 5),
          z: cz + rand(-d / 4, d / 4),
          id: key + ':barn' + i + ':' + t
        })
      }
      if (!isArrival && h0 % 5 === 0) {
        barn.note = NOTES[h0 % NOTES.length]
        barn.loot.push({ type: 'note', noteId: barn.note, x: cx + w / 5, z: cz - d / 5, id: key + ':barnnote' })
      }
      if (isArrival) {
        barn.note = 'l10-arrival'
        barn.loot.push({ type: 'note', noteId: 'l10-arrival', x: cx + 1.4, z: cz - 1.2, id: key + ':firstnote' })
      }
      cell.barn = barn
      block2({ x0: cx - w / 2 - 2, x1: cx + w / 2 + 2, z0: cz - d / 2 - 2, z1: cz + d / 2 + 2 })
    }
  }

  // ---- lakes ----
  // Water stands below one elevation, because the soil here will not drink. The
  // shore is bare dirt and grass, not crop.
  if (!isArrival && !cell.barn && rng() < 0.2) {
    const rx = rand(7, 13), rz = rand(6, 10)
    const cx = x0 + CELL / 2 + rand(-5, 5)
    const cz = z0 + CELL / 2 + rand(-5, 5)
    if (free(cx, cz, Math.max(rx, rz) + 1.5)) {
      cell.lake = { cx, cz, rx, rz, rot: rand(0, Math.PI) }
      block2({ x0: cx - rx - 3, x1: cx + rx + 3, z0: cz - rz - 3, z1: cz + rz + 3 })
      // reeds, thicker on the windward edge
      for (let i = 0; i < 26; i++) {
        const a = rand(0, Math.PI * 2)
        const rr = 0.86 + rng() * 0.2
        cell.reeds.push({
          x: cx + Math.cos(a) * rx * rr,
          z: cz + Math.sin(a) * rz * rr,
          h: rand(0.7, 1.5),
          sway: rand(0, Math.PI * 2)
        })
      }
    }
  }

  // ---- canola ----
  // The one patch of yellow in a level of gold and grey. The wiki is blunt about
  // what walking into it does; this build only has the patch.
  if (!isArrival && !cell.barn && !cell.lake && (Math.abs(kx) + Math.abs(kz)) > 2 && h0 % 13 === 0) {
    const cx = x0 + CELL / 2 + rand(-6, 6)
    const cz = z0 + CELL / 2 + rand(-6, 6)
    if (free(cx, cz, 6)) {
      cell.canola = { cx, cz, r: rand(4.5, 7) }
      cell.crop = CANOLA
      block2({ x0: cx - cell.canola.r, x1: cx + cell.canola.r, z0: cz - cell.canola.r, z1: cz + cell.canola.r })
    }
  }

  // ---- the hedge: trees and shrubbery on the north and east edges ----
  // Both edges of the cell belong to the cell, so every boundary between two
  // plots gets exactly one line of trees and neither plot draws it twice.
  const treeBlocked = (x, z) => {
    if (nsTrack && Math.abs(x - cell.nsX) < TRACK_HALF + 2.6) return true
    if (ewTrack && Math.abs(z - cell.ewZ) < TRACK_HALF + 2.6) return true
    for (const k of structs) if (x > k.x0 - 0.8 && x < k.x1 + 0.8 && z > k.z0 - 0.8 && z < k.z1 + 0.8) return true
    return false
  }
  for (const edge of ['north', 'east']) {
    const len = CELL - 6
    const step = 6.4
    for (let d = 3; d < len; d += step * rand(0.8, 1.25)) {
      const along = edge === 'north' ? x0 + d : z0 + d
      const x = edge === 'north' ? along : x1 - HEDGE * 0.5
      const z = edge === 'north' ? z1 - HEDGE * 0.5 : along
      if (treeBlocked(x, z)) continue
      const kind = pick(TREE_KINDS)
      cell.trees.push({
        x: x + rand(-0.5, 0.5), z: z + rand(-0.5, 0.5),
        h: kind === 'pine' ? rand(6.5, 9.5) : kind === 'poplar' ? rand(8, 12) : rand(5, 8),
        r: kind === 'poplar' ? rand(0.16, 0.22) : rand(0.2, 0.34),
        kind, dead: kind === 'bare' || rng() < 0.09,
        barkHex: pick(BARK), leafHex: pick(LEAF)
      })
    }
    // low shrubbery to fill the gaps the trees leave
    for (let d = 1; d < CELL - 2; d += rand(1.4, 2.6)) {
      const along = edge === 'north' ? x0 + d : z0 + d
      const x = edge === 'north' ? along : x1 - HEDGE * (0.3 + rng() * 0.5)
      const z = edge === 'north' ? z1 - HEDGE * (0.3 + rng() * 0.5) : along
      if (treeBlocked(x, z)) continue
      cell.shrubs.push({ x, z, r: rand(0.5, 1.15), h: rand(0.8, 1.5), leafHex: pick(LEAF) })
    }
  }
  // a lone tree or two out in the crop, because a field is not a grid
  for (let i = 0; i < 2; i++) {
    if (rng() > 0.5) break
    const x = x0 + rand(6, CELL - 6), z = z0 + rand(6, CELL - 6)
    if (!free(x, z, 3)) continue
    cell.trees.push({
      x, z, h: rand(5.5, 9), r: rand(0.22, 0.34), kind: pick(['oak', 'oak', 'pine']),
      dead: false, barkHex: pick(BARK), leafHex: pick(LEAF)
    })
    block2({ x0: x - 1.4, x1: x + 1.4, z0: z - 1.4, z1: z + 1.4 })
  }

  // ---- the worm mounds ----
  // Two or three heaps of turned soil per plot. Something under here is busy.
  const nMounds = isArrival ? 1 : 2 + ((rng() * 3) | 0)
  for (let i = 0; i < nMounds; i++) {
    let x = 0, z = 0, ok = false
    for (let t = 0; t < 10 && !ok; t++) {
      x = x0 + rand(5, CELL - 5); z = z0 + rand(5, CELL - 5)
      ok = free(x, z, 2.2)
    }
    if (!ok) continue
    const loot = rng() < 0.55
      ? { type: rng() < 0.5 ? 'almond' : rng() < 0.6 ? 'energy' : 'battery', id: key + ':mound' + i }
      : (h0 + i) % 7 === 0 ? { type: 'note', noteId: NOTES[(h0 + i) % NOTES.length], id: key + ':mound' + i + ':note' } : null
    cell.mounds.push({ x, z, r: rand(0.55, 0.95), loot, dug: 0 })
  }

  // ---- tall grass ----
  // The rough margins the plough never reaches: a strip along each hedgerow and,
  // most plots, a patch of it out in the crop where the ground is low. This is
  // the one place on the level where something grows over your head — the wiki's
  // pasture is not lawn, and a field you can hide in is a field that hides you.
  const WEED_HEX = [0x93a75e, 0x9fb06a, 0x849750, 0xa9b474]
  const weedPatch = (cx, cz, rx, rz, hMin, hMax) => {
    cell.weeds.push({ cx, cz, rx, rz, h: rand(hMin, hMax), hex: pick(WEED_HEX) })
  }
  // The margins follow the hedges, and stop clear of a track where one cuts
  // through — a strip of tall grass is not allowed to stand in the road.
  const edgeSpan = (a, b, cut) => {
    if (cut === null || cut <= a || cut >= b) return [[a, b]]
    return [[a, cut - TRACK_HALF - 1.2], [cut + TRACK_HALF + 1.2, b]].filter(([p, q]) => q - p > 2.4)
  }
  for (const [a, b] of edgeSpan(x0 + 3, x1 - 3, nsTrack ? cell.nsX : null)) {
    weedPatch((a + b) / 2, z1 - HEDGE - 1.15, (b - a) / 2, 1.25, 0.85, 1.2)
  }
  for (const [a, b] of edgeSpan(z0 + 3, z1 - 3, ewTrack ? cell.ewZ : null)) {
    weedPatch(x1 - HEDGE - 1.15, (a + b) / 2, 1.25, (b - a) / 2, 0.85, 1.2)
  }
  // patches out in the field: the arrival plot always has one, right where you
  // come over the stile, so the first thing the level shows you is something to
  // stand in. A patch only has to keep out of the road, the buildings, the water
  // and the mounds — it is allowed inside the arrival's clear space, which is
  // reserved for *structures*.
  const weedClear = (cx, cz, r) => {
    if (cx - r < x0 + 1.2 || cx + r > x1 - 1.2 || cz - r < z0 + 1.2 || cz + r > z1 - 1.2) return false
    if (nsTrack && Math.abs(cx - cell.nsX) < TRACK_HALF + r + 0.8) return false
    if (ewTrack && Math.abs(cz - cell.ewZ) < TRACK_HALF + r + 0.8) return false
    const b = cell.barn
    if (b && cx + r > b.cx - b.w / 2 - 1 && cx - r < b.cx + b.w / 2 + 1 &&
        cz + r > b.cz - b.d / 2 - 1 && cz - r < b.cz + b.d / 2 + 1) return false
    const lk = cell.lake
    if (lk && Math.hypot(cx - lk.cx, cz - lk.cz) < Math.max(lk.rx, lk.rz) + r + 1.5) return false
    if (cell.canola && Math.hypot(cx - cell.canola.cx, cz - cell.canola.cz) < cell.canola.r + r + 1) return false
    for (const m of cell.mounds) if (Math.hypot(m.x - cx, m.z - cz) < m.r + r + 0.6) return false
    return true
  }
  const nPatches = isArrival ? 2 : (rng() < 0.74 ? 1 : 0) + (rng() < 0.28 ? 1 : 0)
  for (let i = 0; i < nPatches; i++) {
    const rx = isArrival && i === 0 ? 4.6 : rand(2.6, 5.4)
    const rz = isArrival && i === 0 ? 3.4 : rand(2.2, 4.6)
    let cx = 0, cz = 0, ok = false
    for (let t = 0; t < 12 && !ok; t++) {
      cx = isArrival && i === 0 ? SPAWN.x + 8.5 + rand(-1.5, 1.5) : x0 + rand(6, CELL - 6)
      cz = isArrival && i === 0 ? z0 + 15 + rand(-1.5, 1.5) : z0 + rand(6, CELL - 6)
      ok = weedClear(cx, cz, Math.max(rx, rz))
    }
    if (!ok) continue
    weedPatch(cx, cz, rx, rz, 1.05, 1.85)
  }

  // ---- mile boards along the tracks ----
  // The wiki's roads are how you leave, so the boards count the distance down.
  if (nsTrack && z0 < EXIT_Z && (kz % 2 === 0 || isArrival)) {
    cell.sign = { x: cell.nsX + TRACK_HALF + 1.5, z: z0 + 15, yaw: Math.PI, metres: Math.max(0, EXIT_Z - (z0 + 15)) }
  }

  // ---- fog patches ----
  const nFog = rng() < 0.45 ? 1 : 2
  for (let i = 0; i < nFog; i++) {
    cell.fog.push({
      x: x0 + rand(4, CELL - 4), z: z0 + rand(4, CELL - 4),
      r: rand(5, 11), h: rand(1.6, 3.2), drift: rand(0, Math.PI * 2)
    })
  }

  return cell
}

// ---------- the layout ----------

export function generateLevel10(seed) {
  const cellCache = new Map()
  function cell(kx, kz) {
    const k = cellKey(kx, kz)
    let c = cellCache.get(k)
    if (c) return c
    c = buildCell(seed, kx, kz)
    for (const f of c.fog) f.id = k + ':' + (f.x | 0)
    cellCache.set(k, c)
    return c
  }

  return {
    seed, cell, cellKey,
    CELL, HEDGE, TRACK_HALF, TYRE, TILE, NEAR_R, FAR_R,
    NS_TRACK_MOD, NS_TRACK_OFF, EW_TRACK_MOD, EW_TRACK_OFF,
    EXIT_METRES, EXIT_Z, SPAWN,
    hash2, nsTrackCentre, ewTrackCentre, distanceToExit, exitProgress,
    spawn: { x: SPAWN.x, z: SPAWN.z },
    spawnWorld: { x: SPAWN.x, z: SPAWN.z, yaw: SPAWN_YAW },
    arrivalCell: cell(0, 0),
    taken: new Set(),     // pickup ids already collected (streaming must not respawn them)
    entered: new Set(),   // barns already walked into
    seen: new Set(),      // one-shot beats (eruption, canola, first rain)
    exit: { x: SPAWN.x, z: EXIT_Z, nx: 0, nz: 1 }
  }
}

export { generateLevel10 as generateLevel }
