// Pure data generator for Level 11 — "The City That Never Sleeps".
// Lore: https://backrooms-wiki.wikidot.com/level-11
//
// Infinite empty Western metropolis: grid of blocks lined with skyscrapers,
// mid-rise offices, strip malls, parking lots, and small parks. Roads are
// aligned in block formations with streetlights, parked cars (no fuel),
// roadworks barricades, and spray-painted exit markings.
//
// Pure per-cell generator — buildCell(seed, kx, kz) depends ONLY on
// (seed, kx, kz), so tiles can stream in and out in any order identically.

export const CELL = 48
export const TILE = CELL
export const ROAD = 14
export const SIDEWALK = 3.2
export const BLOCK = CELL - ROAD // 34 m
export const NEAR_R = 1          // 3x3 full-detail tiles around player
export const FAR_R = 2           // outer silhouette ring (to ~120 m)

// Exit gantries / barricaded streets repeat every EXIT_EVERY blocks north
// of spawn, on every north-south avenue.
export const EXIT_FIRST = 5
export const EXIT_EVERY = 5
export const EXIT_HALF = ROAD / 2 + SIDEWALK + 0.8

// Deterministic 32-bit PRNG (mulberry32)
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hash2(seed, kx, kz) {
  let h = (seed ^ Math.imul(kx | 0, 374761393) ^ Math.imul(kz | 0, 668265263)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return (h ^ (h >>> 16)) >>> 0
}

// Smooth-ish value noise on the cell grid for district density clusters
function valueNoise(seed, x, z) {
  const xi = Math.floor(x), zi = Math.floor(z)
  const xf = x - xi, zf = z - zi
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf)
  const n00 = (hash2(seed, xi, zi) & 0xffff) / 0xffff
  const n10 = (hash2(seed, xi + 1, zi) & 0xffff) / 0xffff
  const n01 = (hash2(seed, xi, zi + 1) & 0xffff) / 0xffff
  const n11 = (hash2(seed, xi + 1, zi + 1) & 0xffff) / 0xffff
  const nx0 = n00 + (n10 - n00) * u
  const nx1 = n01 + (n11 - n01) * u
  return nx0 + (nx1 - nx0) * v
}

const BUILDING_PALETTES = [
  { wall: 0x8f9499, trim: 0x5c6066, glass: 0x1d2630 }, // slate concrete
  { wall: 0xa6a29a, trim: 0x6b675f, glass: 0x1b2229 }, // warm limestone
  { wall: 0x7d848c, trim: 0x484d54, glass: 0x16202a }, // steel blue-grey
  { wall: 0x8c6352, trim: 0x543a2e, glass: 0x1a1e24 }, // muted brick
  { wall: 0xb8b5ae, trim: 0x726f68, glass: 0x202930 }, // pale stucco
  { wall: 0x6b7075, trim: 0x3e4247, glass: 0x141b22 }  // brutalist grey
]

const CAR_COLORS = [
  0x2c343d, 0x7c8287, 0xb8bcc0, 0x5c2424,
  0x26384d, 0x3a4236, 0x8c7b56, 0x1c1e22
]

const LOOT_ITEMS = ['almond_water', 'battery', 'flashlight', 'note']

const NOTE_TEXTS = [
  'B.N.T.G. LOG — Level 11 is quiet today. Three cars moved overnight along 4th Ave when nobody was looking. No fuel in any of them, as usual.',
  'EXIT SURVEY — Do not cross the barricade north of here unless you know where you are going. Spray-painted arrows only point to what has already been mapped.',
  'M.E.G. MEMO — One in three buildings on this block is a solid cliff of concrete with mirror-tinted windows. Try the lit lobbies if you need somewhere dry to rest.',
  'SCRIBBLED NOTE — "I walked from the Suburbs straight into daylight and a street full of skyscrapers. Thought I was home. Still no people."'
]

// Arrival cell is (1, 1); spawn stands on the west sidewalk looking north
// down the empty canyon of buildings.
export function arrivalOf(seed) {
  const x0 = 1 * CELL
  const z0 = 1 * CELL
  return {
    x: x0 + ROAD * 0.5 + SIDEWALK * 0.5, // slightly onto the west edge of the road
    z: z0 + ROAD + 6,
    yaw: 0, // facing +Z (north)
    cellX: 1,
    cellZ: 1
  }
}

export function isExitRow(kz) {
  return kz >= EXIT_FIRST && (kz - EXIT_FIRST) % EXIT_EVERY === 0
}

export function buildCell(seed, kx, kz) {
  const rng = mulberry32(hash2(seed, kx, kz))
  const ox = kx * CELL
  const oz = kz * CELL
  const isArrival = (kx === 1 && kz === 1)

  // Block inner bounds (excluding road on south/west edges)
  const bx0 = ox + ROAD
  const bz0 = oz + ROAD
  const bx1 = ox + CELL
  const bz1 = oz + CELL
  // Buildable footprint inside sidewalk
  const ix0 = bx0 + SIDEWALK
  const iz0 = bz0 + SIDEWALK
  const ix1 = bx1 - SIDEWALK
  const iz1 = bz1 - SIDEWALK

  // District density: 0..1 (low-rise / park vs. downtown skyscrapers)
  const dNoise = valueNoise(seed + 41, kx * 0.35, kz * 0.35)
  const district = isArrival ? 'high' : dNoise > 0.62 ? 'high' : dNoise > 0.28 ? 'mid' : 'low'

  const isPark = !isArrival && district === 'low' && rng() < 0.28
  const buildings = []
  const trees = []
  const lamps = []
  const cars = []
  const barricades = []
  const billboards = []
  const benches = []
  const loot = []
  const safeZones = []

  // Sidewalk streetlamps (4 along the block edges)
  const lampColor = rng() < 0.65 ? 0xffd79e : 0xddeeff
  const lampOn = (idx) => (isArrival && idx < 2) || rng() < 0.82
  lamps.push(
    { id: `${kx}:${kz}:l0`, x: bx0 + 1.1, z: bz0 + 6, color: lampColor, on: lampOn(0) },
    { id: `${kx}:${kz}:l1`, x: bx0 + 1.1, z: bz1 - 6, color: lampColor, on: lampOn(1) },
    { id: `${kx}:${kz}:l2`, x: bx1 - 1.1, z: bz0 + 10, color: lampColor, on: lampOn(2) },
    { id: `${kx}:${kz}:l3`, x: bx0 + 12, z: bz0 + 1.1, color: lampColor, on: lampOn(3) }
  )

  // Street trees along sidewalks
  if (rng() < 0.85 || isArrival) {
    const spots = [
      [bx0 + 1.4, bz0 + 15],
      [bx0 + 1.4, bz1 - 14],
      [bx1 - 1.4, bz0 + 20],
      [bx0 + 22, bz0 + 1.4]
    ]
    for (const [tx, tz] of spots) {
      if (rng() < 0.72 || isArrival) {
        trees.push({
          x: tx,
          z: tz,
          h: 4.5 + rng() * 3.0,
          r: 1.6 + rng() * 0.9
        })
      }
    }
  }

  // Buildings or Park
  if (isPark) {
    // Open concrete plaza / green city park with trees and benches
    for (let i = 0; i < 6; i++) {
      trees.push({
        x: ix0 + 3 + rng() * (ix1 - ix0 - 6),
        z: iz0 + 3 + rng() * (iz1 - iz0 - 6),
        h: 5.5 + rng() * 4.0,
        r: 2.0 + rng() * 1.2
      })
    }
    benches.push(
      { x: ix0 + 6, z: (iz0 + iz1) * 0.5, rot: Math.PI / 2 },
      { x: ix1 - 6, z: (iz0 + iz1) * 0.5, rot: -Math.PI / 2 }
    )
    if (rng() < 0.45) {
      loot.push({
        id: `l11:${kx}:${kz}:p0`,
        kind: LOOT_ITEMS[(rng() * LOOT_ITEMS.length) | 0],
        x: (ix0 + ix1) * 0.5,
        z: (iz0 + iz1) * 0.5,
        y: 0.45,
        noteText: NOTE_TEXTS[(rng() * NOTE_TEXTS.length) | 0]
      })
    }
  } else {
    // Split block into 2 or 4 building lots
    const twoWide = rng() < 0.45
    const twoDeep = rng() < 0.45
    const cols = twoWide ? 2 : 1
    const rows = twoDeep ? 2 : 1
    const gap = 2.4
    const cw = (ix1 - ix0 - gap * (cols - 1)) / cols
    const cd = (iz1 - iz0 - gap * (rows - 1)) / rows

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Leave an occasional parking lot / empty concrete slab in low/mid density
        if (!isArrival && district !== 'high' && rng() < 0.14) continue
        const x = ix0 + c * (cw + gap)
        const z = iz0 + r * (cd + gap)
        const w = cw * (0.86 + rng() * 0.14)
        const d = cd * (0.86 + rng() * 0.14)
        const cx = x + cw * 0.5
        const cz = z + cd * 0.5

        let h
        if (district === 'high') h = 22 + rng() * 34
        else if (district === 'mid') h = 9 + rng() * 14
        else h = 4.5 + rng() * 5.0

        const pal = BUILDING_PALETTES[(rng() * BUILDING_PALETTES.length) | 0]
        const penthouse = district === 'high' && rng() < 0.65
        const awning = h < 18 && rng() < 0.55
        const billboard = r === 0 && c === 0 && rng() < 0.25

        buildings.push({
          cx, cz, w, d, h,
          wall: pal.wall,
          trim: pal.trim,
          glass: pal.glass,
          penthouse,
          awning,
          // 1/3 unenterable solid concrete monolith per lore
          solid: rng() < 0.34,
          floors: Math.max(1, Math.floor(h / 3.4))
        })

        if (billboard) {
          billboards.push({
            x: cx,
            z: cz - d * 0.5 - 0.15,
            y: Math.min(h - 2.5, 8 + rng() * 4),
            w: Math.min(w * 0.7, 7.5),
            h: 2.8,
            facingZ: -1
          })
        }
      }
    }

    // Small safe-haven alcove / lit lobby marker near the arrival block
    if (isArrival || rng() < 0.2) {
      safeZones.push({
        x: bx0 + 1.5,
        z: bz0 + 6,
        r: 3.5
      })
    }

    // Street loot (rare, along sidewalk/alleys)
    if (isArrival || rng() < 0.32) {
      loot.push({
        id: `l11:${kx}:${kz}:s0`,
        kind: isArrival ? 'note' : LOOT_ITEMS[(rng() * LOOT_ITEMS.length) | 0],
        x: bx0 + 2.1,
        z: bz0 + 10 + rng() * 12,
        y: 0.45,
        noteText: isArrival
          ? NOTE_TEXTS[0]
          : NOTE_TEXTS[(rng() * NOTE_TEXTS.length) | 0]
      })
    }
  }

  // Parked cars along the west (x = ox + ROAD - 1.5) and south roads (no fuel!)
  const nCars = isArrival ? 2 : (rng() < 0.65 ? 1 + ((rng() * 2) | 0) : 0)
  for (let i = 0; i < nCars; i++) {
    const alongWest = i % 2 === 0
    const color = CAR_COLORS[(rng() * CAR_COLORS.length) | 0]
    if (alongWest) {
      const z = bz0 + 7 + rng() * (BLOCK - 14)
      cars.push({
        x: ox + ROAD - 2.1,
        z,
        yaw: rng() < 0.5 ? 0 : Math.PI,
        color,
        len: 4.3 + rng() * 0.6,
        w: 1.85 + rng() * 0.15
      })
    } else {
      const x = bx0 + 7 + rng() * (BLOCK - 14)
      cars.push({
        x,
        z: oz + ROAD - 2.1,
        yaw: rng() < 0.5 ? Math.PI / 2 : -Math.PI / 2,
        color,
        len: 4.3 + rng() * 0.6,
        w: 1.85 + rng() * 0.15
      })
    }
  }

  // Fluidity: occasional roadworks barricades on the sidewalk/edge
  if (!isArrival && rng() < 0.22) {
    barricades.push({
      x: ox + ROAD - 2.4,
      z: oz + ROAD + 3 + rng() * 6,
      yaw: (rng() - 0.5) * 0.3
    })
  }

  // Exit gantry / barricaded hub passage every EXIT_EVERY cells north
  const exit = isExitRow(kz)
    ? {
        x: ox + ROAD * 0.5,
        z: oz + ROAD * 0.5 + 3.0,
        id: `exit:${kx}:${kz}`
      }
    : null

  return {
    kx, kz, ox, oz,
    district,
    isPark,
    isArrival,
    buildings,
    trees,
    lamps,
    cars,
    barricades,
    billboards,
    benches,
    loot,
    safeZones,
    exit
  }
}

export function generateLevel11(seed = 1) {
  const arrival = arrivalOf(seed)
  return {
    seed: seed >>> 0,
    arrival,
    spawnWorld: { x: arrival.x, z: arrival.z, yaw: arrival.yaw },
    taken: new Set(),
    entered: new Set(),
    seen: new Set(),
    exit: { x: arrival.x, z: EXIT_FIRST * CELL + ROAD * 0.5 + 3.0 },
    exitPush: { x: 0, z: 1 }
  }
}
