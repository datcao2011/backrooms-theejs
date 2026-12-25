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
// The layout is a grid: NB × NB blocks of four lots each, separated by roads.
// One north–south road is the avenue; its signs lead north, out.
//
// Cluster contents (buildLevel9.js) own meshes, colliders and behaviour;
// consequences (sanity, toasts, sound) belong to main.js via `events`.

export const BLOCK = 26          // block side, sidewalk to sidewalk
export const ROAD = 10           // asphalt width, kerb to kerb
export const PITCH = BLOCK + ROAD
export const NB = 4              // blocks per axis
export const SIDEWALK = 2.2      // stone strip inside every block edge
export const LOT = (BLOCK - SIDEWALK * 2) / 2 // 10.8 m square lots
export const WORLD = NB * PITCH + ROAD        // 154 m across
export const HOUSE_H1 = 3.0      // single-storey wall height
export const HOUSE_H2 = 5.2      // two-storey wall height
export const AVENUE = 2          // the north–south road out
export const AVENUE_X = AVENUE * PITCH + ROAD / 2
export const EXIT_Z = WORLD - 4.0 // crossing this on the avenue leads to Level 11
export const FOG_SPAWN = 6.5      // seconds of standing in a patch before the Mangled has a shape

// Siding / roof tints. Deliberately pale and washed out: at midnight, in fog,
// with a torch, a house is a grey-green shape and a dark roof.
const SIDING = [0x9aa094, 0xa89c8a, 0x8b9298, 0xb0a894, 0x7d8a78, 0xa08e88, 0x8f8b84, 0xb4b0a4, 0x9c8f7c]
const ROOFS = [0x56544e, 0x504740, 0x4a4f54, 0x4c443c, 0x4e4648]
const TRIMS = [0xaeaa9e, 0x9c988c, 0x3c3a36]

const DIRS = [
  { x: -1, z: 0, yaw: Math.PI / 2 },   // faces the west street
  { x: 1, z: 0, yaw: -Math.PI / 2 },   // east
  { x: 0, z: -1, yaw: 0 },             // south
  { x: 0, z: 1, yaw: Math.PI }         // north
]

export function generateLevel9(seed) {
  const rng = mulberry32(seed)
  const rand = (a, b) => a + rng() * (b - a)
  const pick = (arr) => arr[(rng() * arr.length) | 0]

  // ---------- the grid ----------
  const roads = []
  for (let k = 0; k <= NB; k++) {
    const c = k * PITCH + ROAD / 2
    roads.push({ axis: 'z', centre: c, i: k, avenue: k === AVENUE }) // runs along z at x = c
    roads.push({ axis: 'x', centre: c, i: k, avenue: false })        // runs along x at z = c
  }
  const blocks = []
  for (let kz = 0; kz < NB; kz++) {
    for (let kx = 0; kx < NB; kx++) {
      blocks.push({
        kx, kz,
        x0: kx * PITCH + ROAD, z0: kz * PITCH + ROAD,
        x1: kx * PITCH + PITCH, z1: kz * PITCH + PITCH
      })
    }
  }

  // ---------- lots and houses ----------
  const lots = []
  const houses = []
  for (const b of blocks) {
    for (let lz = 0; lz < 2; lz++) {
      for (let lx = 0; lx < 2; lx++) {
        const cx = b.x0 + SIDEWALK + (lx + 0.5) * LOT
        const cz = b.z0 + SIDEWALK + (lz + 0.5) * LOT
        // which way the lot faces: alternate blocks so both street directions
        // get real front doors instead of a wall of side gables
        const dirIdx = (b.kx + b.kz) % 2 === 0 ? (lx === 0 ? 0 : 1) : (lz === 0 ? 2 : 3)
        const dir = DIRS[dirIdx]
        const lot = {
          i: lots.length, block: b, lx, lz, cx, cz,
          dir: dirIdx, nx: dir.x, nz: dir.z,
          x0: cx - LOT / 2, x1: cx + LOT / 2, z0: cz - LOT / 2, z1: cz + LOT / 2,
          fence: null, hedge: false, tree: null, bushes: [], mailbox: false, house: null
        }
        lots.push(lot)
      }
    }
  }
  // the arrival house: block (0,0), south-west lot, front door facing the west street
  lots[0].dir = 0; lots[0].nx = -1; lots[0].nz = 0

  const occupied = lots.filter((l) => rng() < 0.78 || l.i === 0)
  for (const lot of occupied) {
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
      i: houses.length,
      lot,
      cx: centre.x, cz: centre.z,
      w, d,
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
      doorT: rand(-1.1, 1.1),        // door offset along the front
      doorW: 0.92,
      doorHex: pick([0x4a3524, 0x3a2c20, 0x2f2a26, 0x584232]),
      doorOpen: false,
      boarded: rng() < 0.22,
      litWindow: false,
      enterable: false,
      clipped: false,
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
    lot.house = house
    houses.push(house)

    // front-yard dressing
    lot.mailbox = rng() < 0.8
    lot.fence = rng() < 0.42 ? 'picket' : rng() < 0.5 ? 'chain' : null
    lot.hedge = !lot.fence && rng() < 0.4
    if (rng() < 0.62) lot.tree = { x: lot.cx + t.x * rand(-3.4, 3.4) - n.x * rand(0.2, 1.6), z: lot.cz + t.z * rand(-3.4, 3.4) - n.z * rand(0.2, 1.6), lean: rand(-0.14, 0.14), h: rand(4.6, 7.4), seed: rng() * 10 }
    const bushes = 1 + ((rng() * 3) | 0)
    for (let k = 0; k < bushes; k++) {
      lot.bushes.push({ x: house.cx + t.x * rand(-w / 2, w / 2) + n.x * (d / 2 + rand(0.3, 1.1)), z: house.cz + t.z * rand(-w / 2, w / 2) + n.z * (d / 2 + rand(0.3, 1.1)), r: rand(0.34, 0.62) })
    }
  }

  // ---------- the anomaly: two houses clipped into each other ----------
  {
    const host = houses.find((h) => h.lot.block.kx >= 2 && h.lot.block.kz >= 2 && !h.enterable)
    if (host) {
      host.clipped = true
      const twin = {
        ...host,
        i: houses.length,
        cx: host.cx + host.tx * 2.6 + host.nx * 1.4,
        cz: host.cz + host.tz * 2.6 + host.nz * 1.4,
        paint: pick(SIDING),
        roofHex: pick(ROOFS),
        clipTwin: host.i
      }
      twin.lot = null
      winner(host, twin)
      houses.push(twin)
    }
  }
  function winner(a, b) {
    // keep the pair mutually referenced so the builder can dress both
    a.clipWith = b.i
    b.clipWith = a.i
  }

  // ---------- five houses you can walk into ----------
  // Spread them out: nobody wants the only loot in one cul-de-sac.
  {
    const cands = houses
      .filter((h) => h.lot && !h.clipped && h.lot.i !== 0)
      .map((h) => ({ h, d: Math.hypot(h.cx - houses[0].cx, h.cz - houses[0].cz) }))
      .filter((c) => c.d > 28)
      .sort((a, b) => b.d - a.d)
    const picked = []
    for (const c of cands) {
      if (picked.length >= 5) break
      if (picked.some((p) => Math.hypot(p.cx - c.h.cx, p.cz - c.h.cz) < 34)) continue
      picked.push(c.h)
    }
    // the doors you can walk through are wider than the ones you cannot:
    // 0.92 m is a poster of a door, not a gap a person fits through in a hurry
    for (const h of picked) { h.enterable = true; h.doorOpen = true; h.doorW = 1.16 }
    // one of them has the light on that nobody pays for (the witness window)
    if (picked[1]) picked[1].litWindow = true
  }

  // ---------- the arrival ----------
  const arrival = houses[0]
  // house-local +x is −t (rotateY(yaw) sends it there), so the door offset
  // along the front reads as −t * doorT
  const doorWorld = {
    x: arrival.cx - arrival.tx * arrival.doorT + arrival.nx * (arrival.d / 2),
    z: arrival.cz - arrival.tz * arrival.doorT + arrival.nz * (arrival.d / 2)
  }
  const spawn = {
    x: doorWorld.x + arrival.nx * 1.45,
    z: doorWorld.z + arrival.nz * 1.45,
    yaw: Math.atan2(-arrival.nx, -arrival.nz)   // looking out at the street
  }

  // ---------- street lamps ----------
  // Mostly dead. A handful still flicker, and a rarer handful are simply ON,
  // which nothing in this level can explain.
  const lamps = []
  for (const r of roads) {
    for (let d = 8, i = 0; d < WORLD - 6; d += 17, i++) {
      const s = i % 2 === 0 ? -1 : 1
      const off = ROAD / 2 + 1.15
      const x = r.axis === 'z' ? r.centre + s * off : d
      const z = r.axis === 'z' ? d : r.centre + s * off
      if (x < 1 || z < 1 || x > WORLD - 1 || z > WORLD - 1) continue
      const roll = rng()
      const state = roll < 0.16 ? 'flicker' : roll < 0.23 ? 'on' : 'dead'
      lamps.push({ x, z, h: rand(6.2, 7.0), arm: 1.5, face: r.axis === 'z' ? -s : -s, axis: r.axis, state, seed: rng() * 10 })
    }
  }

  // ---------- the arrow signs: the only way out ----------
  const signs = []
  for (let k = 1; k <= NB; k++) {
    const z = k * PITCH - 1.5
    signs.push({
      kind: 'arrow', x: AVENUE_X + ROAD / 2 + 0.7, z,
      yaw: Math.PI,                 // face south, at whoever is walking north
      label: k === NB ? '11' : `${(NB - k) * 40 + 60}`,
      final: k === NB
    })
  }
  signs.push({ kind: 'name', x: AVENUE_X - ROAD / 2 - 0.6, z: 12, yaw: Math.PI / 2, label: 'OAK ST' })
  signs.push({ kind: 'name', x: 24, z: PITCH * 2 - 0.9, yaw: 0, label: 'MAPLE AVE' })
  signs.push({ kind: 'name', x: AVENUE_X - ROAD / 2 - 0.6, z: PITCH * 3 + 8, yaw: Math.PI / 2, label: 'OAK ST' })

  // ---------- litter, standing water, mist ----------
  const puddles = []
  for (let i = 0; i < 34; i++) {
    const r = roads[(rng() * roads.length) | 0]
    const off = rand(-ROAD / 2 + 0.8, ROAD / 2 - 0.8)
    puddles.push(r.axis === 'z'
      ? { x: r.centre + off, z: rand(4, WORLD - 4), rx: rand(0.9, 2.8), rz: rand(0.7, 2.2), rot: rand(0, 3.14) }
      : { x: rand(4, WORLD - 4), z: r.centre + off, rx: rand(0.9, 2.8), rz: rand(0.7, 2.2), rot: rand(0, 3.14) })
  }
  const leaves = []
  for (let i = 0; i < 300; i++) {
    const r = roads[(rng() * roads.length) | 0]
    const off = rand(-ROAD / 2 - 1.4, ROAD / 2 + 1.4)
    leaves.push(r.axis === 'z'
      ? { x: r.centre + off, z: rand(2, WORLD - 2), rot: rand(0, 6.28), s: rand(0.1, 0.26) }
      : { x: rand(2, WORLD - 2), z: r.centre + off, rot: rand(0, 6.28), s: rand(0.1, 0.26) })
  }
  // the mist comes in patches, and the patches are where the Mangled lives
  const fog = []
  for (let i = 0; i < 16; i++) {
    fog.push({ x: rand(6, WORLD - 6), z: rand(6, WORLD - 6), r: rand(3.4, 6.6), h: rand(0.5, 1.1), drift: rng() * 10 })
  }
  fog.push({ x: AVENUE_X, z: EXIT_Z - 8, r: 7.4, h: 0.9, drift: rng() * 10 }) // the mist you have to walk into
  // hydrants at the corners you would expect them
  const hydrants = []
  for (let i = 0; i < 10; i++) {
    const r = roads[(rng() * roads.length) | 0]
    hydrants.push(r.axis === 'z'
      ? { x: r.centre + (rng() < 0.5 ? -1 : 1) * (ROAD / 2 + 0.9), z: rand(6, WORLD - 6) }
      : { x: rand(6, WORLD - 6), z: r.centre + (rng() < 0.5 ? -1 : 1) * (ROAD / 2 + 0.9) })
  }

  const exit = { x: AVENUE_X, z: EXIT_Z, halfW: ROAD / 2 - 0.7, nx: 0, nz: 1 }
  // the grass fields past the last sidewalk: step off the walkway, and Level 10
  // takes you (flavour only — nothing past the fog is built)
  const field = { x0: WORLD + 2.5, x1: WORLD + 40, z0: -6, z1: WORLD + 6 }

  return {
    seed, rng, BLOCK, ROAD, PITCH, NB, SIDEWALK, LOT, WORLD, AVENUE_X, EXIT_Z,
    spawn, spawnWorld: { x: spawn.x, z: spawn.z, yaw: spawn.yaw },
    roads, blocks, lots, houses, lamps, signs, puddles, leaves, fog, hydrants,
    arrival, doorWorld, exit, field
  }
}

export { generateLevel9 as generateLevel }
