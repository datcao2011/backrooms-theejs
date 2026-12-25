import { mulberry32 } from './level0.js'

// Level 9 — "The Suburbs" (data only).
//
// Wikidot: an infinite suburban area at midnight. Houses, furnished and fairly
// new, with no power reaching any of them. Wet, unpainted asphalt under dead
// street lamps; stone sidewalks; leaves and standing water; a fog that comes in
// patches, and the Mangled that spawns inside them. Somewhere past the last
// intersection the arrow signs still point at Level 11 — a hundred miles of
// them, maybe two hundred.
//
// You arrive through a dark oak door in Level 5, stepping out of the front door
// of a house you have never lived in, and the door shuts behind you.
//
// ---------- the infinite part ----------
// There is no level extent any more. The world is a grid of square *cells*, one
// per block: cell (kx, kz) owns the block whose south-west corner is
// (kx·PITCH + ROAD, kz·PITCH + ROAD) plus the two road bands on its south and
// west edges. Everything inside a cell is a pure function of (seed, kx, kz) —
// its own `mulberry32` stream, no globals, no ordering — so the builder can
// stream cells in and out around the player in any order and every cell always
// comes back identical. buildLevel9.js keeps a ring of full-detail tiles around
// the player, a cheaper silhouette ring beyond it, and the fog closes over the
// rest.
//
// Cluster contents (buildLevel9.js) own meshes, colliders and behaviour;
// consequences (sanity, toasts, sound) belong to main.js via `events`.

export const BLOCK = 26          // block side, sidewalk to sidewalk
export const ROAD = 10           // asphalt width, kerb to kerb
export const PITCH = BLOCK + ROAD
export const SIDEWALK = 2.2      // stone strip inside every block edge
export const LOT = (BLOCK - SIDEWALK * 2) / 2 // 10.8 m square lots
export const HOUSE_H1 = 3.0      // single-storey wall height
export const HOUSE_H2 = 5.2      // two-storey wall height
export const WALL_H = 9.0        // main.js hangs the overhead shadow light here
export const FOG_SPAWN = 6.5     // seconds of standing in a patch before the Mangled has a shape

// Streaming geometry (buildLevel9.js): one tile per cell, in Chebyshev rings.
export const TILE = PITCH
export const NEAR_R = 1          // full detail: the 3×3 tiles you can actually see
export const FAR_R = 2           // silhouettes only, out to the edge of the fog

// The exits: a gantry over *every* north–south street, every EXIT_EVERY cells
// going north, starting EXIT_FIRST cells north of the arrival block. The arrows
// only ever point north (the wiki's rule: the signs lead to Level 11), so a
// hundred miles of suburb opens south and every street north is a way out.
export const EXIT_FIRST = 5
export const EXIT_EVERY = 5

// The arrival block. Fixed, always generated, always the same street.
export const ARRIVAL_KX = 1
export const ARRIVAL_KZ = 1

// Siding / roof tints. Deliberately pale and washed out: at midnight, in fog,
// with a torch, a house is a grey-green shape and a dark roof.
const SIDING = [0x9aa094, 0xa89c8a, 0x8b9298, 0xb0a894, 0x7d8a78, 0xa08e88, 0x8f8b84, 0xb4b0a4, 0x9c8f7c]
const ROOFS = [0x56544e, 0x504740, 0x4a4f54, 0x4c443c, 0x4e4648]
const TRIMS = [0xaeaa9e, 0x9c988c, 0x3c3a36]
const DOORS = [0x4a3524, 0x3a2c20, 0x2f2a26, 0x584232]
const TREE_KINDS = ['leafy', 'leafy', 'leafy', 'bare', 'bare', 'pine']

// Journal entries a house can hold. Only ever these ids (ItemRegistry owns the
// text), so an infinite world cannot invent a note nobody wrote.
const NOTES = ['l9-arrival', 'l9-pantry', 'l9-window', 'l9-school']

const DIRS = [
  { x: -1, z: 0, yaw: Math.PI / 2 },   // faces the west street
  { x: 1, z: 0, yaw: -Math.PI / 2 },   // east
  { x: 0, z: -1, yaw: 0 },             // south
  { x: 0, z: 1, yaw: Math.PI }         // north
]

// ---------- cell maths ----------

export function cellKey(kx, kz) { return kx + ',' + kz }

// A cheap, well-mixed 32-bit hash of (seed, kx, kz) — the only thing a cell is
// allowed to know about the rest of the world.
export function hash2(seed, kx, kz) {
  let h = (seed ^ 0x9e3779b9) >>> 0
  h = Math.imul(h ^ (kx + 0x85ebca6b), 0xcc9e2d51) >>> 0
  h = Math.imul(h ^ (kz + 0xc2b2ae35), 0x1b873593) >>> 0
  h ^= h >>> 15; h = Math.imul(h, 0x2545f491) >>> 0
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0
  h ^= h >>> 16
  return h >>> 0
}

/** Is there an exit gantry across the south road of this cell row? */
export function isExitLine(kz) {
  return kz >= EXIT_FIRST && (kz - EXIT_FIRST) % EXIT_EVERY === 0
}
/** World z of that gantry. */
export function exitLineZ(kz) { return kz * PITCH + ROAD / 2 }
/** z of the first exit line strictly north of z (never behind the arrival). */
export function nextExitZ(z) {
  const kz = Math.floor(z / PITCH)
  if (kz < EXIT_FIRST) return exitLineZ(EXIT_FIRST)
  const k = EXIT_FIRST + EXIT_EVERY * Math.ceil((kz - EXIT_FIRST) / EXIT_EVERY)
  return exitLineZ(Math.max(EXIT_FIRST, k))
}
/** Distance in metres along z to the next exit north of z. */
export function distanceToExit(z) { return nextExitZ(z) - z }

/** Which road band is x in? Returns the road centre, or null when off-road. */
export function roadCentreX(x) {
  const local = ((x % PITCH) + PITCH) % PITCH
  if (local > ROAD) return null
  return x - local + ROAD / 2
}

// ---------- one cell ----------

/**
 * Build every record that belongs to cell (kx, kz). Pure: same (seed, kx, kz)
 * always gives the same cell, which is what makes streaming safe.
 */
export function buildCell(seed, kx, kz) {
  const rng = mulberry32(hash2(seed, kx, kz))
  const rand = (a, b) => a + rng() * (b - a)
  const pick = (arr) => arr[(rng() * arr.length) | 0]
  const h0 = hash2(seed ^ 0x51ed270b, kx, kz)

  const x0 = kx * PITCH + ROAD, z0 = kz * PITCH + ROAD
  const x1 = kx * PITCH + PITCH, z1 = kz * PITCH + PITCH
  const key = cellKey(kx, kz)
  const cell = {
    kx, kz, key, x0, z0, x1, z1,
    lots: [], houses: [], lamps: [], trees: [], poles: [], wires: [],
    puddles: [], leaves: [], drifts: [], fog: [], hydrants: [], signs: [],
    exits: [], loot: [], lit: []
  }
  const isArrival = kx === ARRIVAL_KX && kz === ARRIVAL_KZ

  // ---------- lots ----------
  for (let lz = 0; lz < 2; lz++) {
    for (let lx = 0; lx < 2; lx++) {
      const cx = x0 + SIDEWALK + (lx + 0.5) * LOT
      const cz = z0 + SIDEWALK + (lz + 0.5) * LOT
      // Which way the lot faces: each corner lot fronts one of its two street
      // edges, picked at random, so every street ends up with front doors on
      // BOTH sides and a run of side yards in between — a real block, not a
      // row of gables all pointing the same way.
      const faceZ = rng() < 0.42
      const dirIdx = faceZ ? (lz === 0 ? 2 : 3) : (lx === 0 ? 0 : 1)
      const dir = DIRS[dirIdx]
      cell.lots.push({
        key, lx, lz, cx, cz,
        dir: dirIdx, nx: dir.x, nz: dir.z,
        x0: cx - LOT / 2, x1: cx + LOT / 2, z0: cz - LOT / 2, z1: cz + LOT / 2,
        fence: null, hedge: false, bushes: [], mailbox: false, house: null, drive: 0
      })
    }
  }
  // The walkway out of the suburb. On the arrival block the north-east lot is
  // not a yard at all: it is a gravel path, a stile, and wheat standing on the
  // far side of it. (Wiki: walkways in Level 9 that lead to grass fields may
  // lead one to Level 10.) The lot faces north, out onto the block's top street.
  const fieldLot = isArrival ? cell.lots[3] : null
  if (fieldLot) {
    fieldLot.field = true
    fieldLot.dir = 3; fieldLot.nx = 0; fieldLot.nz = 1
    fieldLot.fence = null; fieldLot.hedge = false; fieldLot.mailbox = false
    fieldLot.drive = 0; fieldLot.bushes = []
  }

  const arrivalLot = isArrival ? cell.lots[0] : null
  if (arrivalLot) {
    // the street you step out onto has to be the one on the wiki page: lamps
    // receding down it, trees over the kerb, front doors either side
    arrivalLot.dir = 0; arrivalLot.nx = -1; arrivalLot.nz = 0
  }
  // and the houses you will be looking at get their front doors on the far kerb
  if (kx === ARRIVAL_KX - 1 && kz === ARRIVAL_KZ) {
    for (const l of cell.lots) if (l.lx === 1) { l.dir = 1; l.nx = 1; l.nz = 0 }
  }

  // ---------- houses ----------
  const pOccupy = isArrival ? 1 : 0.8
  for (const lot of cell.lots) {
    if (lot.field) continue
    const forced = lot === arrivalLot || (kx === ARRIVAL_KX - 1 && kz === ARRIVAL_KZ && lot.lx === 1)
    if (!forced && rng() >= pOccupy) continue
    const n = { x: lot.nx, z: lot.nz }
    const t = { x: -n.z, z: n.x }        // along the front, left to right
    const twoStorey = rng() < 0.34
    const w = twoStorey ? rand(6.6, 7.8) : rand(6.8, 8.2)   // along the front
    const d = twoStorey ? rand(5.8, 6.6) : rand(5.6, 6.8)   // front to back
    const setback = rand(2.4, 3.0)                           // yard between house and lot edge
    const centre = {
      x: lot.cx + n.x * (LOT / 2 - setback - d / 2),
      z: lot.cz + n.z * (LOT / 2 - setback - d / 2)
    }
    const house = {
      i: cell.houses.length,
      key, cell: cell,
      lot,
      cx: centre.x, cz: centre.z, w, d,
      h: twoStorey ? HOUSE_H2 : HOUSE_H1,
      storeys: twoStorey ? 2 : 1,
      nx: n.x, nz: n.z, tx: t.x, tz: t.z,
      yaw: Math.atan2(n.x, n.z),
      paint: pick(SIDING),
      roofHex: pick(ROOFS),
      trimHex: pick(TRIMS),
      roof: rng() < 0.68 ? 'gable' : rng() < 0.7 ? 'hip' : 'flat',
      ridge: rand(1.5, 2.3),
      porch: rng() < 0.62,
      porchW: rand(2.6, 3.6),
      doorT: rand(-1.1, 1.1),
      doorW: 0.92,
      doorHex: pick(DOORS),
      doorOpen: false,
      boarded: rng() < 0.22,
      porchLit: false,
      enterable: false,
      clipped: false,
      arrival: false,
      windows: []
    }
    // windows on the front and on both flanks
    const nWin = 2 + ((rng() * 2) | 0)
    for (let k = 0; k < nWin; k++) {
      const along = -w / 2 + (k + 0.7) * (w / (nWin + 0.4))
      house.windows.push({ face: 'front', t: along, y: house.storeys === 2 ? 1.85 : 1.6, w: 1.05, h: 1.3 })
      if (house.storeys === 2) house.windows.push({ face: 'front', t: along, y: 4.0, w: 1.05, h: 1.25 })
    }
    for (const s of [-1, 1]) {
      house.windows.push({ face: s < 0 ? 'left' : 'right', t: rand(-d / 4, d / 4), y: 1.6, w: 1.0, h: 1.2 })
    }
    if (lot === arrivalLot) { house.porch = true; house.arrival = true; house.porchLit = true }
    else house.porchLit = house.porch && h0 % 7 === 0
    lot.house = house
    cell.houses.push(house)

    // front-yard dressing
    lot.mailbox = rng() < 0.8
    lot.fence = rng() < 0.42 ? 'picket' : rng() < 0.5 ? 'chain' : null
    lot.hedge = !lot.fence && rng() < 0.4
    if (rng() < 0.55) lot.drive = rng() < 0.5 ? -1 : 1
    const bushes = 1 + ((rng() * 3) | 0)
    for (let k = 0; k < bushes; k++) {
      lot.bushes.push({
        x: house.cx + t.x * rand(-w / 2, w / 2) + n.x * (d / 2 + rand(0.3, 1.1)),
        z: house.cz + t.z * rand(-w / 2, w / 2) + n.z * (d / 2 + rand(0.3, 1.1)),
        r: rand(0.34, 0.62)
      })
    }
  }

  // ---------- the anomaly: two houses clipped into each other ----------
  // On the page it only turns up when you have been walking too long, so it
  // never generates near the arrival and turns up in roughly one block in nine.
  if (Math.abs(kx - ARRIVAL_KX) + Math.abs(kz - ARRIVAL_KZ) > 3 && h0 % 9 === 0) {
    const host = cell.houses.find((h) => !h.enterable && !h.arrival)
    if (host) {
      host.clipped = true
      const twin = {
        ...host,
        i: cell.houses.length,
        cx: host.cx + host.tx * 2.6 + host.nx * 1.4,
        cz: host.cz + host.tz * 2.6 + host.nz * 1.4,
        paint: pick(SIDING),
        roofHex: pick(ROOFS),
        windows: host.windows.map((w) => ({ ...w })),
        lot: null,
        clipWith: host.i
      }
      host.clipWith = twin.i
      cell.houses.push(twin)
    }
  }

  // ---------- doors you can walk through ----------
  // At most one per block, never the arrival house, and it is wider than the
  // ones you cannot: 0.92 m is a poster of a door, not a gap a person fits
  // through in a hurry.
  const enterable = cell.houses.find((h) => h.lot && !h.arrival && !h.clipped)
  if (enterable && h0 % 3 !== 1) {
    enterable.enterable = true
    enterable.doorOpen = true
    enterable.doorW = 1.16
    if (h0 % 5 === 0) enterable.litWindow = true
  }

  // ---------- lamps ----------
  // Mostly dead. A handful still flicker, and a rarer handful are simply ON,
  // which nothing in this level can explain.
  const SIDES = [
    { nx: -1, nz: 0, axis: 'z', fixed: x0 + 1.15, from: z0, to: z1 },
    { nx: 1, nz: 0, axis: 'z', fixed: x1 - 1.15, from: z0, to: z1 },
    { nx: 0, nz: -1, axis: 'x', fixed: z0 + 1.15, from: x0, to: x1 },
    { nx: 0, nz: 1, axis: 'x', fixed: z1 - 1.15, from: x0, to: x1 }
  ]
  for (const s of SIDES) {
    const len = s.to - s.from
    const phase = 2.5 + rng() * 6
    for (let d = phase; d < len - 2; d += 17) {
      const x = s.axis === 'z' ? s.fixed : s.from + d
      const z = s.axis === 'z' ? s.from + d : s.fixed
      const roll = rng()
      const state = roll < 0.19 ? 'flicker' : roll < 0.31 ? 'on' : 'dead'
      cell.lamps.push({
        x, z, h: rand(6.2, 7.0), arm: 1.5,
        ax: -s.nx, az: -s.nz,           // the arm reaches out over the road
        state, seed: rng() * 10
      })
    }
  }

  // ---------- power poles ----------
  // On one side of every second north–south street: poles every 29 m with a
  // wire from each to the next, so the line is continuous across cells without
  // any cell needing to see its neighbour. "Follow them and the wiki says you
  // get Level 113."
  if (kx % 2 === 0) {
    const px = x0 + 1.8
    const step = 29, phase = 12
    const first = Math.ceil((kz * PITCH - phase) / step)
    const last = Math.floor(((kz + 1) * PITCH - phase) / step)
    const mine = []
    for (let n = first; n <= last; n++) {
      const z = phase + n * step
      const p = { x: px, z, h: rand(8.4, 9.2), along: 'z', side: 1, cross: 1.7 }
      cell.poles.push(p)
      mine.push(p)
    }
    for (const p of mine) {
      // each span is generated exactly once: by the cell that owns its
      // southern pole, even though it hangs into the next cell
      cell.wires.push({ along: 'z', x0: px, z0: p.z, x1: px, z1: p.z + step, y: p.h - 0.3 })
    }
  }

  // ---------- street trees ----------
  // The street trees stand in pits cut into the sidewalk a metre or so inside
  // the kerb, the way they do on every street like this one; the yards keep
  // their own, half of them dead, because on the wiki page there are "dead
  // trees everywhere".
  const treeClear = (x, z) => cell.lamps.every((L) => Math.hypot(L.x - x, L.z - z) > 3.2) &&
    cell.poles.every((p) => Math.hypot(p.x - x, p.z - z) > 2.4)
  for (const s of SIDES) {
    const len = s.to - s.from
    const phase = 1.5 + rng() * 5
    const stagger = s.nx > 0 || s.nz > 0 ? 4.8 : 0
    for (let d = phase + stagger; d < len - 1.6; d += 9.6) {
      const off = 1.35
      const x = s.axis === 'z' ? (s.nx < 0 ? x0 + off : x1 - off) : s.from + d
      const z = s.axis === 'z' ? s.from + d : (s.nz < 0 ? z0 + off : z1 - off)
      if (!treeClear(x, z)) continue
      const kind = TREE_KINDS[(rng() * TREE_KINDS.length) | 0]
      cell.trees.push({
        x, z, kind,
        h: kind === 'pine' ? rand(8.5, 12.5) : rand(7.4, 11.6),
        spread: kind === 'pine' ? rand(1.7, 2.5) : rand(3.0, 4.8),
        lean: rand(-0.06, 0.06),
        seed: rng() * 100,
        pit: true, street: true
      })
    }
  }

  // ---------- yard trees ----------
  for (const lot of cell.lots) {
    const h = lot.house
    if (!h) continue
    const n = { x: lot.nx, z: lot.nz }
    const t = { x: -n.z, z: n.x }
    const count = rng() < 0.2 ? 0 : rng() < 0.55 ? 1 : 2
    for (let k = 0; k < count; k++) {
      const back = rng() < 0.5
      let a, b
      if (back) {
        a = rand(-h.w / 2 + 1.0, h.w / 2 - 1.0)
        b = -(h.d / 2 + rand(0.8, 1.5))
      } else {
        const side = rng() < 0.5 ? -1 : 1
        a = side * rand(h.w / 2 + 0.55, h.w / 2 + 1.05)
        b = rand(-h.d / 2 + 0.5, h.d / 2 - 0.5)
      }
      const wx = h.cx + t.x * a + n.x * b
      const wz = h.cz + t.z * a + n.z * b
      if (wx < lot.x0 + 0.5 || wx > lot.x1 - 0.5 || wz < lot.z0 + 0.5 || wz > lot.z1 - 0.5) continue
      cell.trees.push({
        x: wx, z: wz, kind: TREE_KINDS[(rng() * TREE_KINDS.length) | 0],
        h: rand(6.8, 11.0), spread: rand(2.6, 4.4), lean: rand(-0.08, 0.08),
        seed: rng() * 100, pit: false, street: false
      })
    }
  }

  // ---------- litter, standing water, mist ----------
  // The cell owns its south and west road bands; the other two belong to the
  // neighbours, so nothing is scattered twice along a street.
  const roadPoint = (spread = 0) => {
    const onZ = rng() < 0.5
    const cx = kx * PITCH + ROAD / 2
    const cz = kz * PITCH + ROAD / 2
    const off = (rng() < 0.72 ? (rng() < 0.5 ? -1 : 1) * rand(ROAD / 2 - 2.0, ROAD / 2 - 0.3) : rand(-ROAD / 2 + 0.8, ROAD / 2 - 0.8))
    const along = rand(-ROAD / 2 - spread, PITCH + ROAD / 2 + spread)
    return onZ
      ? { x: cx + off, z: cz - ROAD / 2 + along }
      : { x: cx - ROAD / 2 + along, z: cz + off }
  }
  for (let i = 0; i < 3; i++) {
    const p = roadPoint()
    cell.puddles.push({ x: p.x, z: p.z, rx: rand(0.9, 3.2), rz: rand(0.7, 2.4), rot: rand(0, 3.14) })
  }
  for (let i = 0; i < 40; i++) {
    const p = roadPoint(2)
    cell.leaves.push({ x: p.x, z: p.z, rot: rand(0, 6.28), s: rand(0.09, 0.24) })
  }
  for (const tr of cell.trees) {
    const n = 3 + ((rng() * 5) | 0)
    for (let i = 0; i < n; i++) {
      const a = rng() * 6.28, rr = rng() * (tr.spread || 2) * 0.9
      cell.drifts.push({ x: tr.x + Math.cos(a) * rr, z: tr.z + Math.sin(a) * rr, rot: rng() * 6.28, s: rand(0.09, 0.22) })
    }
  }
  // the mist comes in patches, and the patches are where the Mangled lives
  {
    const n = 1 + ((rng() * 2) | 0)
    for (let i = 0; i < n; i++) {
      const p = roadPoint(4)
      cell.fog.push({ x: p.x, z: p.z, r: rand(3.6, 7.2), h: rand(0.45, 1.15), drift: rng() * 10 })
    }
  }
  if (h0 % 2 === 0) {
    cell.hydrants.push({
      x: kx * PITCH + ROAD + 1.2,
      z: kz * PITCH + ROAD + 1.2
    })
  }

  // ---------- signs ----------
  const signX = x0 + 1.35                       // on our own west sidewalk
  const signZ = z0 + 1.2
  // the countdown to the next gantry north: 180 → 140 → 100 miles, the numbers
  // the wiki page actually gives (a hundred miles of them, maybe two hundred)
  if (h0 % 3 !== 0) {
    const dz = nextExitZ(z0) - signZ
    if (dz > 0) {
      const miles = dz > 160 ? 0 : dz > 110 ? 1 : 2
      cell.signs.push({
        kind: 'arrow', atlas: 'arrow', tile: miles,
        x: signX, z: signZ, yaw: Math.PI,
        label: ['180 MILES', '140 MILES', '100 MILES'][miles]
      })
    }
  }
  // the street names, the same two streets for a hundred miles
  if (h0 % 4 === 0) {
    const maple = h0 % 8 === 0
    cell.signs.push({
      kind: 'name', atlas: 'street', tile: maple ? 2 : 1,
      x: x0 + 1.4, z: z1 - 1.0, yaw: Math.PI / 2,
      label: maple ? 'MAPLE AVE' : 'OAK ST'
    })
  }

  // ---------- the exit, if this row has one ----------
  // Every north–south street leaves the suburb here. The gantry is the same
  // gantry on all of them: LEVEL 11, one arrow, and a curtain of mist under it.
  if (isExitLine(kz)) {
    const ez = exitLineZ(kz)
    const ex = kx * PITCH + ROAD / 2
    cell.exits.push({ x: ex, z: ez, w: ROAD, kx, kz })
    // the mist you have to walk into, and the reason the gantry is dim from
    // a distance
    cell.fog.push({ x: ex, z: ez - 7, r: 7.4, h: 0.95, drift: rng() * 10 })
    cell.fog.push({ x: ex, z: ez + 6, r: 8.0, h: 1.1, drift: rng() * 10 })
    cell.signs.push({ kind: 'arrow', atlas: 'arrow', tile: 3, x: ex + ROAD / 2 + 1.2, z: ez - 1.0, yaw: Math.PI, label: 'LEVEL 11' })
  }

  // ---------- what the houses you can enter are holding ----------
  if (enterable && h0 % 4 === 0) {
    const note = h0 % 5 === 0 ? NOTES[h0 % NOTES.length] : null
    cell.loot.push({ house: enterable, type: ['almond', 'energy', 'battery'][h0 % 3], note })
  }

  cell.anomaly = cell.houses.find((h) => h.clipWith !== undefined) || null
  return cell
}

// ---------- the arrival ----------
// Where the door is, and the exact spot on the street you step into: down your
// own walkway, into the street at the gate, and looking north-north-west down
// the road so the first frame is the wiki's photograph.
const spawnCache = new Map()

export function arrivalOf(seed) {
  const cached = spawnCache.get(seed)
  if (cached) return cached
  const cell = buildCell(seed, ARRIVAL_KX, ARRIVAL_KZ)
  const arrival = cell.houses.find((h) => h.arrival)
  const doorWorld = {
    x: arrival.cx - arrival.tx * arrival.doorT + arrival.nx * (arrival.d / 2),
    z: arrival.cz - arrival.tz * arrival.doorT + arrival.nz * (arrival.d / 2)
  }
  const west = buildCell(seed, ARRIVAL_KX - 1, ARRIVAL_KZ)
  const near = [cell, west]
  const spawn = { x: doorWorld.x + arrival.nx * 2.05, z: doorWorld.z + arrival.nz * 2.05, yaw: Math.atan2(0.44, -0.9) }
  // slide along the kerb until no lamp post and no tree is sitting in your face
  const along = { x: -arrival.nz, z: arrival.nx }
  let best = null
  for (const d of [4.6, 4.2, 3.8, 5.0, 3.4]) {
    for (const off of [0, 1.6, -1.6, 3.0, -3.0, 4.4, -4.4]) {
      const x = doorWorld.x + arrival.nx * d + along.x * off
      const z = doorWorld.z + arrival.nz * d + along.z * off
      let clear = 9
      for (const c of near) {
        for (const L of c.lamps) clear = Math.min(clear, Math.hypot(L.x - x, L.z - z))
        for (const tr of c.trees) clear = Math.min(clear, Math.hypot(tr.x - x, tr.z - z))
      }
      if (!best || clear > best.clear + 0.25) best = { x, z, clear }
      if (clear > 3.0) break
    }
    if (best && best.clear > 3.0) break
  }
  if (best) { spawn.x = best.x; spawn.z = best.z }
  const out = { spawn, doorWorld, arrival, arrivalLot: arrival.lot }
  spawnCache.set(seed, out)
  return out
}

/**
 * One lamp on the arrival street is always burning: the level has to give you
 * something to walk toward before it takes anything away. And a second one
 * further up flickering, so the street has depth. Applied per cell from the
 * spawn position, so it survives the cell being streamed out and back in.
 */
function applyLampGuarantees(cell, spawn) {
  if (Math.abs(cell.kx - ARRIVAL_KX) > 2 || Math.abs(cell.kz - ARRIVAL_KZ) > 2) return
  let on = null, onD = Infinity
  let flick = null, flickD = Infinity
  for (const L of cell.lamps) {
    if (L.z < spawn.z + 8) continue
    const d = Math.hypot(L.x - spawn.x, L.z - spawn.z)
    if (d > 24 && d < 48 && d < onD) { onD = d; on = L }
    if (d > 50 && d < 96 && d < flickD) { flickD = d; flick = L }
  }
  if (on) { on.state = 'on'; on.guaranteed = true }
  if (flick) { flick.state = 'flicker'; flick.guaranteed = true }
}

// ---------- the layout ----------

export function generateLevel9(seed) {
  const { spawn, doorWorld, arrival, arrivalLot } = arrivalOf(seed)
  const arrivalRoadX = Math.floor(doorWorld.x / PITCH) * PITCH + ROAD / 2

  const cellCache = new Map()
  function cell(kx, kz) {
    const k = cellKey(kx, kz)
    let c = cellCache.get(k)
    if (c) return c
    c = buildCell(seed, kx, kz)
    applyLampGuarantees(c, spawn)
    // one-shot state that has to survive a cell streaming out and back in
    for (const l of c.loot) l.id = k + ':' + l.type
    cellCache.set(k, c)
    return c
  }

  return {
    seed, cell, cellKey,
    BLOCK, ROAD, PITCH, SIDEWALK, LOT, TILE, NEAR_R, FAR_R, WALL_H, FOG_SPAWN,
    EXIT_FIRST, EXIT_EVERY,
    isExitLine, exitLineZ, nextExitZ, distanceToExit, roadCentreX, hash2,
    spawn,
    spawnWorld: { x: spawn.x, z: spawn.z, yaw: spawn.yaw },
    doorWorld, arrival, arrivalLot,
    arrivalRoadX,
    taken: new Set(),     // pickup ids already collected (streaming must not respawn them)
    entered: new Set(),   // houses already walked into
    seen: new Set(),      // one-shot beats (anomaly, powerline) already fired
    exit: { x: arrivalRoadX, z: exitLineZ(EXIT_FIRST), halfW: ROAD / 2, nx: 0, nz: 1 }
  }
}

export { generateLevel9 as generateLevel }
