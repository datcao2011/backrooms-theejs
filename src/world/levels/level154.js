// Seeded Level 154 "The Laser Game" generator (data only — meshes in buildLevel154.js).
// Wikidot: an infinite labyrinth of identical black-painted stone corridors with
// dim colored bulbs, opening onto five symbol-doored "Laser Game" rooms. Each
// room holds a pedestal + pendant behind a field of red lasers; taking the
// pendant wins and returns the wanderer to Level 1.
//
//   line     (light blue)  static lasers + 60 s timer
//   circle   (yellow)      slowly rotating lasers, no timer, weakest beams
//   triangle (red)         one beam + 7 prisms + 3 mirrors (redirect puzzle)
//   square   (green)       solid floor-to-ceiling laser wall with a moving gap
//   pentagon (pink)        a chasing laser wall — sprint to the far pendant
//
// This module produces the corridor maze plus five attached arenas (each with
// its doorway, pedestal, entrance and per-type laser layout). The builder
// turns it into meshes, colliders, fixtures and the laser-game logic.

import { mulberry32 } from './level0.js'

export const CELL = 4
export const WALL_H = 3.0

export const ROOM_DEFS = [
  { type: 'line', color: 0x6fb7ff, name: 'LINE ROOM' },
  { type: 'circle', color: 0xffd23f, name: 'CIRCLE ROOM' },
  { type: 'triangle', color: 0xff4d4d, name: 'TRIANGLE ROOM' },
  { type: 'square', color: 0x4dff88, name: 'SQUARE ROOM' },
  { type: 'pentagon', color: 0xff6fd8, name: 'PENTAGON ROOM' }
]

export function generateLevel154(seed) {
  const W = 22, H = 22
  const rng = mulberry32(seed)
  const ri = (n) => (rng() * n) | 0
  const idx = (x, z) => z * W + x
  const vWall = Array.from({ length: W + 1 }, () => new Array(H).fill(true))
  const hWall = Array.from({ length: W }, () => new Array(H + 1).fill(true))

  const spawn = { x: 2, z: 2 }
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  const carve = (a, b) => {
    if (b.x === a.x + 1) vWall[a.x + 1][a.z] = false
    else if (b.x === a.x - 1) vWall[a.x][a.z] = false
    else if (b.z === a.z + 1) hWall[a.x][a.z + 1] = false
    else if (b.z === a.z - 1) hWall[a.x][a.z] = false
  }

  // ---------- spanning-tree maze ----------
  const visited = new Uint8Array(W * H)
  const stack = [spawn]
  visited[idx(spawn.x, spawn.z)] = 1
  while (stack.length) {
    const cur = stack[stack.length - 1]
    const opts = dirs.map(([dx, dz]) => ({ x: cur.x + dx, z: cur.z + dz }))
      .filter((n) => n.x >= 0 && n.x < W && n.z >= 0 && n.z < H && !visited[idx(n.x, n.z)])
    if (!opts.length) { stack.pop(); continue }
    const nx = opts[ri(opts.length)]
    carve(cur, nx); visited[idx(nx.x, nx.z)] = 1; stack.push(nx)
  }
  // light braiding so it reads as corridors, not a hedge maze
  const wallsOf = (x, z) => {
    let n = 0
    if (vWall[x][z]) n++; if (vWall[x + 1][z]) n++
    if (hWall[x][z]) n++; if (hWall[x][z + 1]) n++
    return n
  }
  for (let i = 0; i < W * H * 0.3; i++) {
    const x = ri(W), z = ri(H)
    if (wallsOf(x, z) < 2) continue
    if (x > 0 && vWall[x][z]) vWall[x][z] = false
    else if (x + 1 < W && vWall[x + 1][z]) vWall[x + 1][z] = false
    else if (z > 0 && hWall[x][z]) hWall[x][z] = false
    else if (z + 1 < H && hWall[x][z + 1]) hWall[x][z + 1] = false
  }

  const cellCenter = (x, z) => ({ x: (x + 0.5) * CELL, z: (z + 0.5) * CELL })

  // ---------- five laser rooms, one per symbol ----------
  // Each room is a rectangle outside the maze perimeter, joined by a doorway
  // carved through the outer wall. `side` picks which wall faces the maze.
  const RW = CELL * 6, RD = CELL * 5 // room extents (world units)
  const roomCells = [
    { def: ROOM_DEFS[0], side: 'N', cx: 11, cz: 0 },   // line
    { def: ROOM_DEFS[4], side: 'N', cx: 3, cz: 0 },    // pentagon
    { def: ROOM_DEFS[1], side: 'S', cx: 11, cz: H - 1 }, // circle
    { def: ROOM_DEFS[2], side: 'W', cx: 0, cz: 11 },   // triangle
    { def: ROOM_DEFS[3], side: 'E', cx: W - 1, cz: 11 }  // square
  ]
  const rooms = roomCells.map(({ def, side, cx, cz }) => {
    const c = cellCenter(cx, cz)
    // open the maze cell outward into the room
    if (side === 'N') hWall[cx][0] = false
    else if (side === 'S') hWall[cx][H] = false
    else if (side === 'W') vWall[0][cz] = false
    else vWall[W][cz] = false

    let x0, z0, x1, z1, door, entry, pedestal
    if (side === 'N') {
      x0 = c.x - RW / 2; x1 = c.x + RW / 2; z0 = -RD; z1 = 0
      door = { x: c.x, z: 0, nx: 0, nz: -1 }
      entry = { x: c.x, z: -CELL * 0.6 }
      pedestal = { x: c.x, z: -RD + CELL * 0.9 }
    } else if (side === 'S') {
      x0 = c.x - RW / 2; x1 = c.x + RW / 2; z0 = H * CELL; z1 = H * CELL + RD
      door = { x: c.x, z: H * CELL, nx: 0, nz: 1 }
      entry = { x: c.x, z: H * CELL + CELL * 0.6 }
      pedestal = { x: c.x, z: H * CELL + RD - CELL * 0.9 }
    } else if (side === 'W') {
      x0 = -RW; x1 = 0; z0 = c.z - RD / 2; z1 = c.z + RD / 2
      door = { x: 0, z: c.z, nx: -1, nz: 0 }
      entry = { x: -CELL * 0.6, z: c.z }
      pedestal = { x: -RW + CELL * 0.9, z: c.z }
    } else {
      x0 = W * CELL; x1 = W * CELL + RW; z0 = c.z - RD / 2; z1 = c.z + RD / 2
      door = { x: W * CELL, z: c.z, nx: 1, nz: 0 }
      entry = { x: W * CELL + CELL * 0.6, z: c.z }
      pedestal = { x: W * CELL + RW - CELL * 0.9, z: c.z }
    }
    return { def, side, x0, z0, x1, z1, door, entry, pedestal, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 }
  })

  // ---------- corridor bulbs: colored, denser toward each room ----------
  const bulbs = []
  for (let z = 1; z < H - 1; z += 2) for (let x = 1; x < W - 1; x += 2) {
    if (rng() < 0.55) continue
    const c = cellCenter(x, z)
    // nearest room tint (the lore's "follow the colored lights")
    let best = null, bd = Infinity
    for (const r of rooms) {
      const d = Math.hypot(r.door.x - c.x, r.door.z - c.z)
      if (d < bd) { bd = d; best = r }
    }
    const near = bd < CELL * 9
    bulbs.push({ x: c.x + (rng() - 0.5) * 1.4, z: c.z + (rng() - 0.5) * 1.4, color: near ? best.def.color : 0xbfae72, near })
  }

  const spOpen = dirs.map(([dx, dz]) => ({ x: spawn.x + dx, z: spawn.z + dz }))
    .filter((n) => n.x >= 0 && n.x < W && n.z >= 0 && n.z < H &&
      ((n.x === spawn.x + 1 && !vWall[spawn.x + 1][spawn.z]) ||
       (n.x === spawn.x - 1 && !vWall[spawn.x][spawn.z]) ||
       (n.z === spawn.z + 1 && !hWall[spawn.x][spawn.z + 1]) ||
       (n.z === spawn.z - 1 && !hWall[spawn.x][spawn.z])))
  const spawnWorld = { x: (spawn.x + 0.5) * CELL, z: (spawn.z + 0.5) * CELL, yaw: 0 }
  if (spOpen.length) spawnWorld.yaw = Math.atan2(-spOpen[0].x, -spOpen[0].z)

  return {
    W, H, CELL, WALL_H, rng, vWall, hWall, spawn, spawnWorld,
    rooms, bulbs, cellCenter,
    // helper for the builder: is a world point inside a room?
    roomAt: (x, z) => rooms.find((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) || null
  }
}

export { generateLevel154 as generateLevel }
