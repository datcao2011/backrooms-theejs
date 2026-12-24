import * as THREE from 'three'

// Level 5 "Terror Hotel" furniture kit. Everything here is baked into the
// shared `createKit()` instance of buildLevel5.js: static parts carry a vertex
// colour and are merged per material into a handful of draw calls.
//
// Local frame (matches utilityKit): origin on the floor at the wall face,
// +z = OUT of the wall = the wall normal (nx,nz), +x = along the wall.
// For a guest room the origin is the room centre and +z points at the doorway,
// so the back wall sits at local z ≈ −1.96 and the walls at x ≈ ±1.96.
//
// Material bins the builder must supply (all with vertexColors: true):
//   wood, fabric, brass, matte, paper, glass, mirror, glow

export function frameLocal(ox, oz, nx, nz, lx, lz) {
  // local +x = (nz, -nx) — the kit's rotationY(atan2(nx,nz)) frame
  return [ox + nz * lx + nx * lz, oz - nx * lx + nz * lz]
}

const WOOD_DARK = 0x3a2416
const WOOD_MAHOG = 0x5a2e1c
const WOOD_WALNUT = 0x4a2f1a
const BRASS = 0xc8a050
const VELVET_RED = 0x6e1f22
const VELVET_GREEN = 0x24402f
const VELVET_NAVY = 0x1f2a44
const LINEN = 0xe4dcc8
const PAPER = 0xe8dcc0

const VELVETS = [VELVET_RED, VELVET_GREEN, VELVET_NAVY]
const linened = (c) => ((c & 0xfefefe) >> 1) + 0x101010 // a lighter fold of the same velvet

function booksRow(kit, rng, x, y, z, w, depth = 0.16) {
  let cx = x - w / 2
  while (cx < x + w / 2 - 0.05) {
    const bw = 0.035 + rng() * 0.035
    if (cx + bw > x + w / 2) break
    const h = 0.22 + rng() * 0.11
    const tint = [0x6a2a22, 0x24402f, 0x2a2f52, 0x8a6a2a, 0x4a3a2a, 0x1f3a4a][(rng() * 6) | 0]
    kit.box('paper', tint, bw, h, depth, cx + bw / 2, y + h / 2, z, 0, 0, (rng() - 0.5) * 0.06)
    cx += bw + 0.004
    if (rng() < 0.12) cx += 0.05 // a gap where a book was taken
  }
}

// ============================ corridor furniture ============================
// Footprints match the collider table in buildLevel5.js ([halfW, halfD]).
export function hallProp(kit, p, rng) {
  kit.at(p.x, p.z, p.nx, p.nz)
  const t = p.type

  if (t === 'bookshelf') {
    kit.box('wood', WOOD_DARK, 1.4, 2.14, 0.06, 0, 1.07, 0.05)          // back panel
    for (const s of [-1, 1]) kit.box('wood', WOOD_DARK, 0.07, 2.14, 0.36, s * 0.66, 1.07, 0.18)
    kit.box('wood', WOOD_WALNUT, 1.48, 0.07, 0.4, 0, 2.12, 0.19)         // crown
    kit.box('wood', WOOD_WALNUT, 1.48, 0.09, 0.4, 0, 0.05, 0.19)         // plinth
    for (let i = 0; i < 5; i++) {
      const y = 0.12 + i * 0.46
      kit.box('wood', WOOD_WALNUT, 1.3, 0.035, 0.36, 0, y, 0.18)
      if (i < 4) booksRow(kit, rng, 0, y + 0.02, 0.2, 1.24, 0.17)
    }
    kit.box('brass', BRASS, 0.5, 0.02, 0.02, 0, 2.16, 0.4)               // gallery rail
  } else if (t === 'sofa') {
    const vel = VELVETS[(rng() * 3) | 0]
    kit.box('wood', WOOD_DARK, 1.9, 0.26, 0.88, 0, 0.13, 0.44)           // plinth
    kit.box('fabric', vel, 1.9, 0.24, 0.86, 0, 0.36, 0.44)               // seat base
    for (const s of [-1, 1]) kit.box('fabric', vel, 0.78, 0.16, 0.76, s * 0.45, 0.55, 0.46) // cushions
    kit.box('fabric', vel, 1.9, 0.62, 0.2, 0, 0.72, 0.12, -0.06)         // back
    for (const s of [-1, 1]) {                                            // rolled arms
      kit.box('fabric', vel, 0.2, 0.5, 0.86, s * 0.9, 0.6, 0.44)
      kit.cyl('fabric', vel, 0.1, 0.86, 'z', s * 0.9, 0.82, 0.44, 10)
    }
    kit.box('brass', BRASS, 1.92, 0.025, 0.02, 0, 0.24, 0.87)            // seat rail
    for (const s of [-1, 1]) kit.box('wood', WOOD_DARK, 0.07, 0.14, 0.07, s * 0.86, 0.07, 0.8) // feet
  } else if (t === 'console') {
    kit.box('wood', WOOD_MAHOG, 1.32, 0.06, 0.46, 0, 0.84, 0.23)         // top
    for (const s of [-1, 1]) {
      for (const z of [0.08, 0.38]) kit.box('wood', WOOD_DARK, 0.06, 0.82, 0.06, s * 0.62, 0.41, z)
      kit.box('brass', BRASS, 0.05, 0.05, 0.05, s * 0.62, 0.34, 0.23)    // gilded knuckle
    }
    kit.box('wood', WOOD_DARK, 1.24, 0.12, 0.4, 0, 0.7, 0.23)            // frieze drawer
    kit.box('brass', BRASS, 0.18, 0.03, 0.03, 0, 0.7, 0.44)              // drawer pull
    kit.box('mirror', 0xd8dde0, 1.0, 0.7, 0.02, 0, 1.55, 0.06)           // mirror over it
    kit.box('brass', BRASS, 1.06, 0.04, 0.05, 0, 1.92, 0.07)
    kit.box('brass', BRASS, 1.06, 0.04, 0.05, 0, 1.18, 0.07)
    kit.box('brass', BRASS, 0.04, 0.78, 0.05, -0.51, 1.55, 0.07)
    kit.box('brass', BRASS, 0.04, 0.78, 0.05, 0.51, 1.55, 0.07)
    kit.cyl('paper', PAPER, 0.09, 0.26, 'y', 0.34, 1.0, 0.26, 12)        // vase
    for (let i = 0; i < 5; i++) {                                         // dried stems
      const a = rng() * 6.28
      kit.rod('matte', 0x6a5a34, 0.006, 0.34, 1.12, 0.26, 0.34 + Math.cos(a) * 0.12, 1.44 + rng() * 0.1, 0.26 + Math.sin(a) * 0.12, 4)
    }
  } else if (t === 'plant') {
    kit.cyl('wood', WOOD_MAHOG, 0.2, 0.34, 'y', 0, 0.17, 0.26, 14)       // pot (octagonal)
    kit.torus('brass', BRASS, 0.2, 0.014, 'y', 0, 0.33, 0.26, 14)
    kit.cyl('matte', 0x241a12, 0.18, 0.03, 'y', 0, 0.34, 0.26, 12)       // soil
    for (let i = 0; i < 9; i++) {                                         // fronds
      const a = (i / 9) * 6.28 + rng() * 0.5
      const len = 0.5 + rng() * 0.45
      kit.rod('fabric', 0x2f5230, 0.016, 0, 0.36, 0.26, Math.cos(a) * len * 0.7, 0.9 + len, 0.26 + Math.sin(a) * len * 0.7, 5)
      kit.ball('fabric', 0x3a6a3a, 0.1 + rng() * 0.06, Math.cos(a) * len * 0.8, 1.0 + len, 0.26 + Math.sin(a) * len * 0.8, 0.5)
    }
  } else if (t === 'luggage') {
    kit.box('fabric', 0x4a3524, 0.84, 0.3, 0.56, 0, 0.15, 0.3)           // big case
    for (const s of [-1, 1]) kit.box('brass', BRASS, 0.05, 0.12, 0.06, s * 0.3, 0.33, 0.3)
    kit.box('fabric', 0x3a2a1a, 0.66, 0.24, 0.44, 0.02, 0.44, 0.3, 0, 0.06) // small case on top
    kit.box('brass', BRASS, 0.14, 0.03, 0.03, -0.3, 0.34, 0.58)          // handle
    kit.box('brass', BRASS, 0.14, 0.03, 0.03, 0.28, 0.57, 0.52)
    kit.box('paper', PAPER, 0.16, 0.1, 0.005, 0.24, 0.42, 0.53, 0, 0.3)  // tag
  } else if (t === 'clock') {
    kit.box('wood', WOOD_MAHOG, 0.55, 1.8, 0.42, 0, 0.9, 0.21)           // case
    kit.box('wood', WOOD_WALNUT, 0.62, 0.08, 0.48, 0, 1.82, 0.22)        // pediment
    kit.box('wood', WOOD_WALNUT, 0.6, 0.1, 0.46, 0, 0.05, 0.21)
    kit.cyl('brass', BRASS, 0.19, 0.03, 'z', 0, 1.5, 0.43, 20)           // dial bezel
    kit.cyl('paper', 0xefe3c4, 0.165, 0.01, 'z', 0, 1.5, 0.445, 20)      // dial
    kit.box('matte', 0x1a1206, 0.012, 0.11, 0.008, 0, 1.55, 0.452)       // hands
    kit.box('matte', 0x1a1206, 0.08, 0.012, 0.008, 0.04, 1.5, 0.452, 0, 0, 0.4)
    kit.box('glass', 0xbfd0d8, 0.34, 0.9, 0.01, 0, 0.85, 0.43)           // pendulum window
    kit.cyl('brass', BRASS, 0.07, 0.02, 'z', 0, 0.72, 0.42, 14)          // pendulum bob
    kit.rod('brass', BRASS, 0.008, 0, 1.45, 0.42, 0, 0.74, 0.42, 4)
  } else if (t === 'sideboard') {
    kit.box('wood', WOOD_MAHOG, 1.7, 0.92, 0.56, 0, 0.46, 0.28)          // carcass
    kit.box('wood', WOOD_WALNUT, 1.78, 0.06, 0.62, 0, 0.95, 0.3)         // top
    for (let i = 0; i < 3; i++) {
      kit.box('wood', WOOD_DARK, 0.5, 0.62, 0.03, -0.56 + i * 0.56, 0.5, 0.56)
      kit.box('brass', BRASS, 0.12, 0.025, 0.03, -0.56 + i * 0.56, 0.5, 0.585)
    }
    kit.box('wood', WOOD_DARK, 1.7, 0.16, 0.04, 0, 0.85, 0.56)           // frieze
    for (const s of [-1, 1]) kit.box('wood', WOOD_DARK, 0.08, 0.14, 0.08, s * 0.72, 0.07, 0.48)
    kit.cyl('paper', 0xc8b48a, 0.13, 0.3, 'y', -0.5, 1.13, 0.3, 14)      // ginger jar
    kit.ball('paper', 0xc8b48a, 0.07, -0.5, 1.31, 0.3, 0.6)
    kit.box('wood', WOOD_DARK, 0.4, 0.28, 0.24, 0.5, 1.12, 0.3)          // cigar box
    kit.box('brass', BRASS, 0.05, 0.01, 0.05, 0.5, 1.27, 0.3)
    kit.cyl('glass', 0xbcd0d8, 0.05, 0.16, 'y', 0.18, 1.06, 0.34, 10)    // decanter
    kit.cyl('brass', BRASS, 0.02, 0.05, 'y', 0.18, 1.16, 0.34, 8)
  } else if (t === 'armchair') {
    const vel = VELVETS[(rng() * 3) | 0]
    kit.box('fabric', vel, 0.86, 0.26, 0.82, 0, 0.4, 0.45)               // seat
    kit.box('fabric', vel, 0.86, 0.66, 0.2, 0, 0.76, 0.12, -0.05)        // back
    for (const s of [-1, 1]) {
      kit.box('fabric', vel, 0.18, 0.44, 0.82, s * 0.43, 0.56, 0.45)     // arms
      kit.cyl('fabric', vel, 0.09, 0.82, 'z', s * 0.43, 0.78, 0.45, 10)
      kit.box('wood', WOOD_DARK, 0.07, 0.28, 0.07, s * 0.36, 0.14, 0.14) // legs
      kit.box('wood', WOOD_DARK, 0.07, 0.28, 0.07, s * 0.36, 0.14, 0.76)
    }
    kit.box('brass', BRASS, 0.88, 0.02, 0.02, 0, 0.27, 0.85)
  } else if (t === 'umbrella') {
    kit.cyl('wood', WOOD_MAHOG, 0.15, 0.46, 'y', 0, 0.23, 0.26, 12)      // stand
    kit.torus('brass', BRASS, 0.15, 0.012, 'y', 0, 0.45, 0.26, 12)
    for (let i = 0; i < 3; i++) {                                         // umbrellas / canes
      const a = (i / 3) * 6.28 + 0.4
      kit.rod('matte', 0x1c1a18, 0.016, 0, 0.12, 0.26, Math.cos(a) * 0.05, 1.0 + i * 0.05, 0.26 + Math.sin(a) * 0.05, 6)
      kit.box('matte', 0x1c1a18, 0.05, 0.2, 0.05, Math.cos(a) * 0.05, 0.9 + i * 0.05, 0.26 + Math.sin(a) * 0.05)
    }
    kit.box('paper', 0xa81f1f, 0.34, 0.04, 0.24, 0, 0.48, 0.26)           // drip tray
  } else if (t === 'hatrack') {
    kit.cyl('wood', WOOD_MAHOG, 0.11, 0.1, 'y', 0, 0.05, 0.24, 12)       // base
    kit.cyl('wood', WOOD_DARK, 0.03, 1.7, 'y', 0, 0.9, 0.24, 8)          // pole
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * 6.28
      kit.rod('brass', BRASS, 0.01, 0, 1.62, 0.24, Math.cos(a) * 0.16, 1.52, 0.24 + Math.sin(a) * 0.16, 5)
    }
    kit.ball('brass', BRASS, 0.05, 0, 1.78, 0.24)
    kit.cyl('paper', 0x2a2a2a, 0.16, 0.03, 'y', 0.1, 1.53, 0.34, 14)     // a hat, waiting
    kit.cyl('paper', 0x2a2a2a, 0.11, 0.13, 'y', 0.1, 1.6, 0.34, 14)
  }
}

// ============================ a guest room ============================
// R = {cx, cz, nx, nz, variant, furnished}; +z points at the doorway.
// Layout is tuned so a 0.34 m-radius player can always walk in and around:
// the bed sits against the back wall on the left, the wardrobe on the left wall
// toward the door, the desk on the right wall toward the back, and the middle
// of the room stays clear. Footprints match ROOM_RECTS in buildLevel5.js.
export function guestRoomSet(kit, R, rng) {
  kit.at(R.cx, R.cz, R.nx, R.nz)
  const vel = [VELVET_RED, VELVET_GREEN, VELVET_NAVY][R.variant % 3]
  // rug, a little off-centre so the doorway stays clear
  kit.box('fabric', 0x5a2222, 1.8, 0.012, 1.5, 0.5, 0.006, 0.75)
  kit.box('brass', BRASS, 1.86, 0.008, 1.56, 0.5, 0.004, 0.75)

  if (!R.furnished) {
    // stripped room: a suitcase that was never unpacked, a folding chair
    kit.box('fabric', 0x4a3524, 0.7, 0.22, 0.4, -0.5, 0.11, -1.675)
    kit.box('brass', BRASS, 0.12, 0.03, 0.03, -0.5, 0.2, -1.47)
    kit.box('wood', WOOD_DARK, 0.5, 0.03, 0.5, 0.9, 0.45, -1.2)          // folding chair
    kit.box('wood', WOOD_DARK, 0.5, 0.42, 0.03, 0.9, 0.66, -1.44)
    for (const s of [-1, 1]) {
      kit.rod('wood', WOOD_DARK, 0.015, 0.9 + s * 0.2, 0, -1.0, 0.9 + s * 0.2, 0.45, -1.4, 4)
      kit.rod('wood', WOOD_DARK, 0.015, 0.9 + s * 0.2, 0, -1.0, 0.9 + s * 0.2, 0.45, -1.0, 4)
    }
    return
  }

  // ---- bed, head against the back wall (local x -1.37 … -0.07) ----
  kit.box('wood', WOOD_DARK, 1.30, 0.30, 1.95, -0.72, 0.15, -0.965)       // frame
  kit.box('fabric', LINEN, 1.24, 0.26, 1.86, -0.72, 0.43, -0.96)          // mattress
  kit.box('fabric', vel, 1.2, 0.12, 1.05, -0.72, 0.6, -0.55)              // counterpane
  kit.box('fabric', linened(vel), 1.22, 0.2, 0.13, -0.72, 0.585, -1.04)   // turned-down fold
  kit.box('paper', LINEN, 0.5, 0.14, 0.3, -1.02, 0.62, -1.66)             // pillows
  kit.box('paper', LINEN, 0.5, 0.14, 0.3, -0.42, 0.62, -1.66)
  kit.box('wood', WOOD_MAHOG, 1.4, 1.02, 0.09, -0.72, 1.13, -1.95)        // headboard
  kit.box('wood', WOOD_WALNUT, 1.46, 0.08, 0.12, -0.72, 1.64, -1.95)
  for (const s of [-1, 1]) {
    kit.box('brass', BRASS, 0.09, 0.09, 0.03, -0.72 + s * 0.66, 0.36, 0.02)
    kit.box('wood', WOOD_DARK, 0.09, 0.16, 0.09, -0.72 + s * 0.56, 0.08, 0.0)
    kit.box('wood', WOOD_DARK, 0.09, 0.16, 0.09, -0.72 + s * 0.56, 0.08, -1.86)
  }

  // ---- nightstand + lamp base (shade and bulb are added by the builder) ----
  kit.box('wood', WOOD_MAHOG, 0.42, 0.56, 0.42, 0.28, 0.28, -1.7)
  kit.box('wood', WOOD_WALNUT, 0.46, 0.04, 0.46, 0.28, 0.6, -1.7)         // top (0.62)
  kit.box('brass', BRASS, 0.09, 0.02, 0.02, 0.28, 0.46, -1.49)            // drawer pull
  kit.box('wood', WOOD_DARK, 0.34, 0.16, 0.02, 0.28, 0.44, -1.5)
  for (const s of [-1, 1]) kit.box('wood', WOOD_DARK, 0.06, 0.08, 0.06, 0.28 + s * 0.17, 0.04, -1.65)
  kit.cyl('brass', BRASS, 0.07, 0.03, 'y', 0.28, 0.635, -1.7, 12)         // lamp base
  kit.cyl('brass', BRASS, 0.016, 0.13, 'y', 0.28, 0.71, -1.7, 8)          // stem
  kit.cyl('glass', 0x8a7a58, 0.032, 0.09, 'y', 0.44, 0.775, -1.72, 10)    // water glass
  kit.box('fabric', 0xa8462a, 0.3, 0.012, 0.22, 0.28, 0.63, -1.58)        // runner
  kit.box('fabric', 0x8a3a20, 0.28, 0.02, 0.05, 0.28, 0.63, -1.53)

  // ---- wardrobe, left wall, toward the door (local z 0.7 … 1.7) ----
  kit.box('wood', WOOD_MAHOG, 0.55, 2.06, 1.0, -1.685, 1.03, 1.2)
  kit.box('wood', WOOD_WALNUT, 0.6, 0.09, 1.08, -1.685, 2.1, 1.2)         // cornice
  kit.box('wood', WOOD_WALNUT, 0.6, 0.1, 1.08, -1.685, 0.05, 1.2)
  for (const s of [-1, 1]) {                                              // doors, facing into the room
    kit.box('wood', WOOD_DARK, 0.03, 1.9, 0.47, -1.395, 1.06, 1.2 + s * 0.24)
    kit.box('mirror', 0xd8dde0, 0.012, 1.2, 0.26, -1.378, 1.3, 1.2 + s * 0.24)
    kit.ball('brass', BRASS, 0.028, -1.37, 1.06, 1.2 + s * 0.05)
  }
  kit.box('brass', BRASS, 0.02, 0.02, 0.02, -1.37, 0.9, 1.2, 0, 0, 0)

  // ---- desk on the right wall toward the back (top surface y = 0.805) ----
  kit.box('wood', WOOD_MAHOG, 0.55, 0.05, 1.1, 1.685, 0.78, -1.2)
  kit.box('wood', WOOD_DARK, 0.5, 0.5, 0.44, 1.7, 0.5, -0.85)             // pedestal
  kit.box('brass', BRASS, 0.07, 0.025, 0.03, 1.42, 0.66, -0.85)
  for (const z of [-1.68, -1.35]) kit.box('wood', WOOD_DARK, 0.06, 0.78, 0.06, 1.42, 0.39, z)
  kit.box('paper', PAPER, 0.28, 0.006, 0.2, 1.66, 0.808, -1.3, 0, 0.15)   // blotter
  kit.cyl('brass', BRASS, 0.028, 0.06, 'y', 1.58, 0.835, -0.9, 10)        // inkwell
  kit.cyl('paper', PAPER, 0.05, 0.15, 'y', 1.82, 0.88, -1.6, 10)          // pen cup
  for (let i = 0; i < 3; i++) kit.rod('matte', 0x1a1a1a, 0.005, 1.82, 0.9, -1.6, 1.82 + (rng() - 0.5) * 0.07, 1.02, -1.6, 4)
  kit.cyl('wood', WOOD_WALNUT, 0.17, 0.05, 'y', 1.05, 0.45, -1.15, 14)    // chair seat
  kit.box('wood', WOOD_WALNUT, 0.42, 0.48, 0.05, 1.05, 0.71, -1.37, 0.1)  // chair back
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.box('wood', WOOD_DARK, 0.045, 0.44, 0.045, 1.05 + sx * 0.15, 0.22, -1.15 + sz * 0.15)
  kit.box('fabric', vel, 0.38, 0.06, 0.36, 1.05, 0.5, -1.15)

  // ---- steamer trunk at the foot of the bed ----
  kit.box('wood', WOOD_DARK, 0.75, 0.42, 0.45, -0.72, 0.21, 0.35)
  kit.box('wood', WOOD_MAHOG, 0.79, 0.05, 0.49, -0.72, 0.44, 0.35)
  for (const s of [-1, 1]) kit.box('brass', BRASS, 0.05, 0.44, 0.05, -0.72 + s * 0.31, 0.21, 0.35)
  kit.box('brass', BRASS, 0.11, 0.06, 0.04, -0.72, 0.32, 0.56)            // latch
  kit.box('paper', PAPER, 0.2, 0.15, 0.005, -0.88, 0.52, 0.4, 0, 0.4)     // luggage label

  // ---- the little extras ----
  kit.box('paper', 0xb8a888, 0.12, 0.2, 0.02, 0.95, 1.6, -1.92)           // framed rate card
  kit.box('matte', 0x2a2018, 0.13, 0.21, 0.012, 0.95, 1.6, -1.935)
  kit.cyl('matte', 0x2a2418, 0.11, 0.1, 'y', -1.6, 0.05, 1.82, 12)        // ashtray pedestal, tucked in the corner
  kit.ball('matte', 0x2a2418, 0.1, -1.6, 0.11, 1.82, 0.5)
}

// ============================ reception desk ============================
// R = {x, z, nx, nz} — the wall line; the desk stands in front of it.
export function receptionDesk(kit, R, rng) {
  kit.at(R.x, R.z, R.nx, R.nz)
  // counter
  kit.box('wood', WOOD_MAHOG, 2.5, 1.0, 0.58, 0, 0.5, 0.33)               // carcass
  kit.box('wood', WOOD_DARK, 2.56, 0.06, 0.7, 0, 1.03, 0.36)              // counter top (surface 1.06)
  kit.box('wood', WOOD_WALNUT, 2.5, 0.13, 0.04, 0, 0.26, 0.62)            // kick / toe rail
  kit.box('brass', BRASS, 2.52, 0.025, 0.025, 0, 0.95, 0.625)             // brass edge
  for (let i = 0; i < 5; i++) kit.box('wood', WOOD_DARK, 0.44, 0.62, 0.03, -1.0 + i * 0.5, 0.58, 0.63)
  for (let i = 0; i < 5; i++) kit.box('brass', BRASS, 0.1, 0.02, 0.03, -1.0 + i * 0.5, 0.58, 0.655)
  // key cubbies — the pigeonholes behind the desk
  kit.box('wood', WOOD_DARK, 2.44, 2.4, 0.12, 0, 1.2, 0.06)
  for (let r = 0; r < 3; r++) for (let c = 0; c < 7; c++) {
    const x = -0.96 + c * 0.32, y = 1.55 + r * 0.34
    kit.box('matte', 0x120c06, 0.27, 0.3, 0.02, x, y, 0.13)
    kit.box('wood', WOOD_MAHOG, 0.3, 0.02, 0.1, x, y - 0.16, 0.11)
    if (rng() < 0.45) {                                                    // a key, still hanging
      kit.box('brass', BRASS, 0.03, 0.09, 0.01, x + (rng() - 0.5) * 0.08, y - 0.05, 0.15)
      kit.box('paper', 0xd8c8a0, 0.06, 0.05, 0.008, x + (rng() - 0.5) * 0.08, y - 0.12, 0.15)
    }
  }
  kit.box('brass', BRASS, 2.5, 0.05, 0.16, 0, 2.42, 0.08)                 // cornice over the cubbies
  // ledger (open) — the register note pickup sits on top of it
  kit.box('paper', 0x9a8a70, 0.4, 0.03, 0.3, 0.55, 1.08, 0.32)
  kit.box('paper', PAPER, 0.19, 0.012, 0.29, 0.46, 1.1, 0.32, 0, 0.04)
  kit.box('paper', PAPER, 0.19, 0.012, 0.29, 0.64, 1.1, 0.32, 0, -0.04)
  kit.cyl('brass', BRASS, 0.035, 0.14, 'y', 0.55, 1.08, 0.1, 8)           // pen
  kit.box('matte', 0x141a2a, 0.016, 0.006, 0.1, 0.55, 1.11, 0.24)
  // desk bell (the use box and prompt are added by the builder)
  kit.cyl('brass', BRASS, 0.09, 0.03, 'y', -0.5, 1.075, 0.36, 16)
  kit.ball('brass', BRASS, 0.075, -0.5, 1.11, 0.36, 0.75)
  kit.cyl('brass', BRASS, 0.012, 0.06, 'y', -0.5, 1.17, 0.36, 8)
  kit.ball('brass', BRASS, 0.02, -0.5, 1.2, 0.36)
  // banker's lamp: base + stem here, the green glass shade is a glow part
  kit.cyl('brass', BRASS, 0.11, 0.03, 'y', 0, 1.075, 0.34, 14)
  kit.cyl('brass', BRASS, 0.018, 0.22, 'y', 0, 1.19, 0.34, 8)
  kit.box('glow', new THREE.Color(1.5, 1.25, 0.55), 0.3, 0.1, 0.17, 0, 1.32, 0.34)
  kit.box('brass', BRASS, 0.32, 0.03, 0.19, 0, 1.375, 0.34)
  // a telephone and a brass service tray
  kit.box('matte', 0x14120e, 0.22, 0.1, 0.18, -0.95, 1.11, 0.3)
  kit.cyl('matte', 0x14120e, 0.045, 0.06, 'y', -0.95, 1.19, 0.3, 10)
  kit.cyl('brass', BRASS, 0.16, 0.02, 'y', 0.95, 1.08, 0.32, 16)
}
