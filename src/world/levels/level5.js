// Seeded Level 5 "Terror Hotel" generator (data only — meshes in buildLevel5.js).
// Wikidot: an infinite hotel complex built in the 1930s, furnished with 1920s
// antiques. Three main areas — the Main Hall (mahogany-and-gold corridors of
// numbered guest doors), the Beverly Room ("The Eternal Ballroom", a chandelier
// hub with an unfinished game of Mahjong), and the Boiler Room (hot, steamy,
// choked with vintage machinery and Almond-Water pipes). Smooth jazz drifts
// from vintage turntables. Deathmoths nest in the dark corners. You arrive by
// the stairway from Level 4; the way down is the deep door at the end of the
// Boiler Room (toward Level 6).
//
// This module lays out the corridor maze plus the two sealed rooms (Beverly,
// Boiler), their doors, the guest doors with gold placards, the jazz speakers,
// the deathmoth nests, the paintings, the lamps, and the exit / stair-up.

import { mulberry32 } from './level0.js'

export const CELL = 4.2
export const WALL_H = 3.6

// The two sealed areas of the hotel floor (rects in cells, inclusive).
const ROOM_DEFS = [
  { type: 'beverly', x0: 10, z0: 2, x1: 18, z1: 7 },  // the Eternal Ballroom, north-central
  { type: 'boiler', x0: 18, z0: 19, x1: 26, z1: 26 }  // the Boiler Room, south-east
]

export function generateLevel5(seed) {
  const W = 28, H = 28
  const rng = mulberry32(seed)
  const ri = (n) => (rng() * n) | 0
  const idx = (x, z) => z * W + x
  const vWall = Array.from({ length: W + 1 }, () => new Array(H).fill(true))
  const hWall = Array.from({ length: W }, () => new Array(H + 1).fill(true))
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]]

  const spawn = { x: 3, z: 24 }
  const cellCenter = (x, z) => ({ x: (x + 0.5) * CELL, z: (z + 0.5) * CELL })
  const roomTypeAtCell = (x, z) => {
    for (const r of ROOM_DEFS) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r.type
    return null
  }

  // ---------- spanning-tree maze: the Main Hall corridors ----------
  const visited = new Uint8Array(W * H)
  const stack = [spawn]
  visited[idx(spawn.x, spawn.z)] = 1
  const carve = (a, b) => {
    if (b.x === a.x + 1) vWall[a.x + 1][a.z] = false
    else if (b.x === a.x - 1) vWall[a.x][a.z] = false
    else if (b.z === a.z + 1) hWall[a.x][a.z + 1] = false
    else if (b.z === a.z - 1) hWall[a.x][a.z] = false
  }
  while (stack.length) {
    const cur = stack[stack.length - 1]
    const opts = dirs.map(([dx, dz]) => ({ x: cur.x + dx, z: cur.z + dz }))
      .filter((n) => n.x >= 0 && n.x < W && n.z >= 0 && n.z < H && !visited[idx(n.x, n.z)])
    if (!opts.length) { stack.pop(); continue }
    const nx = opts[ri(opts.length)]
    carve(cur, nx); visited[idx(nx.x, nx.z)] = 1; stack.push(nx)
  }
  // braiding: hotel corridors loop back on themselves (not a hedge maze)
  const wallsOf = (x, z) => {
    let n = 0
    if (vWall[x][z]) n++; if (vWall[x + 1][z]) n++
    if (hWall[x][z]) n++; if (hWall[x][z + 1]) n++
    return n
  }
  for (let i = 0; i < W * H * 0.22; i++) {
    const x = ri(W), z = ri(H)
    if (wallsOf(x, z) < 2) continue
    if (x > 0 && vWall[x][z]) vWall[x][z] = false
    else if (x + 1 < W && vWall[x + 1][z]) vWall[x + 1][z] = false
    else if (z > 0 && hWall[x][z]) hWall[x][z] = false
    else if (z + 1 < H && hWall[x][z + 1]) hWall[x][z + 1] = false
  }

  // ---------- seal the two rooms, open their interiors, add doors ----------
  const rooms = ROOM_DEFS.map((d) => ({ ...d, doors: [] }))
  const roomOf = (type) => rooms.find((r) => r.type === type)
  function sealRoom(r) {
    for (let z = r.z0; z <= r.z1; z++) { vWall[r.x0][z] = true; vWall[r.x1 + 1][z] = true }
    for (let x = r.x0; x <= r.x1; x++) { hWall[x][r.z0] = true; hWall[x][r.z1 + 1] = true }
    for (let x = r.x0 + 1; x <= r.x1; x++) for (let z = r.z0; z <= r.z1; z++) vWall[x][z] = false
    for (let x = r.x0; x <= r.x1; x++) for (let z = r.z0 + 1; z <= r.z1; z++) hWall[x][z] = false
  }
  rooms.forEach(sealRoom)
  function addDoor(r, side, along) {
    let d
    if (side === 'N') { hWall[along][r.z0] = false; d = { axis: 'h', i: along, j: r.z0, x: (along + 0.5) * CELL, z: r.z0 * CELL, nx: 0, nz: -1 } }
    else if (side === 'S') { hWall[along][r.z1 + 1] = false; d = { axis: 'h', i: along, j: r.z1 + 1, x: (along + 0.5) * CELL, z: (r.z1 + 1) * CELL, nx: 0, nz: 1 } }
    else if (side === 'W') { vWall[r.x0][along] = false; d = { axis: 'v', i: r.x0, j: along, x: r.x0 * CELL, z: (along + 0.5) * CELL, nx: -1, nz: 0 } }
    else { vWall[r.x1 + 1][along] = false; d = { axis: 'v', i: r.x1 + 1, j: along, x: (r.x1 + 1) * CELL, z: (along + 0.5) * CELL, nx: 1, nz: 0 } }
    r.doors.push(d)
    return d
  }
  const between = (a, b) => a + 1 + ri(Math.max(1, b - a - 1))
  // Beverly Room: two doors (S and W) so it reads as a hub
  addDoor(roomOf('beverly'), 'S', between(10, 18))
  addDoor(roomOf('beverly'), 'W', between(2, 7))
  // Boiler Room: two doors (N and W)
  addDoor(roomOf('boiler'), 'N', between(18, 26))
  addDoor(roomOf('boiler'), 'W', between(19, 26))

  // ---------- reachability + repair (walls only) ----------
  const neighborsOpen = (x, z) => {
    const out = []
    if (x + 1 < W && !vWall[x + 1][z]) out.push({ x: x + 1, z })
    if (x - 1 >= 0 && !vWall[x][z]) out.push({ x: x - 1, z })
    if (z + 1 < H && !hWall[x][z + 1]) out.push({ x, z: z + 1 })
    if (z - 1 >= 0 && !hWall[x][z]) out.push({ x, z: z - 1 })
    return out
  }
  function computeDist() {
    const d = new Int32Array(W * H).fill(-1)
    const q = [idx(spawn.x, spawn.z)]
    d[idx(spawn.x, spawn.z)] = 0
    while (q.length) {
      const c = q.shift()
      const x = c % W, z = (c / W) | 0
      for (const n of neighborsOpen(x, z)) {
        const ni = idx(n.x, n.z)
        if (d[ni] < 0) { d[ni] = d[c] + 1; q.push(ni) }
      }
    }
    return d
  }
  let dist = computeDist()
  for (let guard = 0; guard < 200; guard++) {
    let carved = false
    outer: for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      if (dist[idx(x, z)] >= 0 || roomTypeAtCell(x, z)) continue
      for (const [dx, dz] of dirs) {
        const nx = x + dx, nz = z + dz
        if (nx < 0 || nx >= W || nz < 0 || nz >= H) continue
        if (dist[idx(nx, nz)] < 0 || roomTypeAtCell(nx, nz)) continue
        carve({ x, z }, { x: nx, z: nz })
        carved = true
        break outer
      }
    }
    if (!carved) break
    dist = computeDist()
  }
  function carvePathToReachable(sx, sz, open) {
    const prev = new Map([[idx(sx, sz), null]])
    const q = [{ x: sx, z: sz }]
    let hit = null
    while (q.length && !hit) {
      const c = q.shift()
      if (open[idx(c.x, c.z)] >= 0 && !(c.x === sx && c.z === sz)) { hit = c; break }
      for (const [dx, dz] of dirs) {
        const nx = c.x + dx, nz = c.z + dz
        if (nx < 0 || nx >= W || nz < 0 || nz >= H || roomTypeAtCell(nx, nz)) continue
        if (prev.has(idx(nx, nz))) continue
        prev.set(idx(nx, nz), c)
        q.push({ x: nx, z: nz })
      }
    }
    if (!hit) return
    let cur = hit
    while (cur && !(cur.x === sx && cur.z === sz)) {
      const p = prev.get(idx(cur.x, cur.z))
      if (!p) break
      carve(p, cur)
      cur = p
    }
  }
  for (const r of rooms) for (const d of r.doors) {
    const ox = Math.round((d.x + d.nx * (CELL / 2)) / CELL - 0.5)
    const oz = Math.round((d.z + d.nz * (CELL / 2)) / CELL - 0.5)
    if (ox < 0 || oz < 0 || ox >= W || oz >= H) continue
    if (dist[idx(ox, oz)] < 0 && !roomTypeAtCell(ox, oz)) carvePathToReachable(ox, oz, dist)
  }
  dist = computeDist()

  // ---------- exit: the deep door at the far (east) end of the Boiler Room ----------
  const boiler = roomOf('boiler')
  const exitCell = { x: boiler.x1, z: (boiler.z0 + boiler.z1) >> 1 }
  vWall[boiler.x1 + 1][exitCell.z] = false // open the boiler's east wall at the exit
  const exit = {
    cell: exitCell, axis: 'v', i: boiler.x1 + 1, j: exitCell.z,
    x: (boiler.x1 + 1) * CELL, z: (exitCell.z + 0.5) * CELL, nx: 1, nz: 0,
    width: 2.2, depth: 2.6, doorW: 1.8, doorH: 2.5
  }

  // ---------- guest room doors along the corridors (gold placards, room numbers) ----------
  const guestDoors = []
  {
    const edges = []
    for (let z = 0; z < H; z++) for (let x = 1; x < W; x++) {
      if (vWall[x][z] && !roomTypeAtCell(x - 1, z) && !roomTypeAtCell(x, z)) edges.push({ axis: 'v', i: x, j: z, nx: -1, nz: 0 })
    }
    for (let x = 0; x < W; x++) for (let z = 1; z < H; z++) {
      if (hWall[x][z] && !roomTypeAtCell(x, z - 1) && !roomTypeAtCell(x, z)) edges.push({ axis: 'h', i: x, j: z, nx: 0, nz: -1 })
    }
    edges.sort(() => rng() - 0.5)
    let num = 100
    for (const e of edges) {
      if (guestDoors.length >= 22) break
      const cx = e.axis === 'v' ? e.i * CELL : (e.i + 0.5) * CELL
      const cz = e.axis === 'v' ? (e.j + 0.5) * CELL : e.j * CELL
      if (Math.hypot(cx - exit.x, cz - exit.z) < 6) continue
      if (Math.hypot(cx - (spawn.x + 0.5) * CELL, cz - (spawn.z + 0.5) * CELL) < 5) continue
      guestDoors.push({ ...e, x: cx, z: cz, num: `${num + ri(80)}` })
    }
  }

  // ---------- jazz speakers (vintage turntables) ----------
  const speakers = []
  {
    const bev = roomOf('beverly')
    speakers.push({ x: ((bev.x0 + bev.x1 + 1) / 2) * CELL, z: ((bev.z0 + bev.z1 + 1) / 2) * CELL, room: 'beverly' })
    const cells = []
    for (let z = 1; z < H - 1; z++) for (let x = 1; x < W - 1; x++) {
      if (roomTypeAtCell(x, z) || dist[idx(x, z)] < 0) continue
      cells.push({ x, z })
    }
    cells.sort(() => rng() - 0.5)
    let placed = 0
    for (const c of cells) {
      if (placed >= 4) break
      const cc = cellCenter(c.x, c.z)
      if (speakers.some((s) => Math.hypot(s.x - cc.x, s.z - cc.z) < CELL * 6)) continue
      speakers.push({ x: cc.x, z: cc.z, room: 'hall' })
      placed++
    }
  }

  // ---------- deathmoth nests (dark corners) ----------
  const nests = []
  {
    const cells = []
    for (let z = 1; z < H - 1; z++) for (let x = 1; x < W - 1; x++) {
      if (roomTypeAtCell(x, z) === 'beverly' || dist[idx(x, z)] < 0) continue
      cells.push({ x, z })
    }
    cells.sort(() => rng() - 0.5)
    let placed = 0
    for (const c of cells) {
      if (placed >= 5) break
      const cc = cellCenter(c.x, c.z)
      if (nests.some((s) => Math.hypot(s.x - cc.x, s.z - cc.z) < CELL * 5)) continue
      if (Math.hypot(cc.x - (spawn.x + 0.5) * CELL, cc.z - (spawn.z + 0.5) * CELL) < CELL * 3) continue
      nests.push({ x: cc.x, z: cc.z })
      placed++
    }
  }

  // ---------- paintings (aged portraits with watching eyes) along walls ----------
  const paintings = []
  {
    const edges = []
    for (let z = 0; z < H; z++) for (let x = 1; x < W; x++) {
      if (vWall[x][z] && !roomTypeAtCell(x - 1, z) && !roomTypeAtCell(x, z)) edges.push({ axis: 'v', i: x, j: z })
    }
    edges.sort(() => rng() - 0.5)
    for (const e of edges) {
      if (paintings.length >= 10) break
      paintings.push({ x: e.i * CELL, z: (e.j + 0.5) * CELL, nx: -1, nz: 0 })
    }
  }

  // ---------- fixtures: buzzing electric lamps + candle holders ----------
  const lamps = []
  for (let z = 1; z < H - 1; z += 2) for (let x = 1; x < W - 1; x += 2) {
    if (rng() < 0.4) continue
    const rt = roomTypeAtCell(x, z)
    if (rt === 'boiler') continue // the boiler room is lit by furnace glow, not lamps
    const c = cellCenter(x, z)
    lamps.push({ x: c.x + (rng() - 0.5) * 1.2, z: c.z + (rng() - 0.5) * 1.2, room: rt || 'hall', candle: rng() < 0.3 })
  }

  // ---------- boiler steam vents + furnace heat anchors ----------
  // Everything sits in the room CORNERS, clear of the N and W doors (centre of
  // those walls) and the E exit (centre of the east wall) — the builder mirrors
  // these positions for the boilers/machinery so the crossing path stays open.
  const steamVents = []
  const furnaces = []
  {
    const bx0 = boiler.x0 * CELL, bx1 = (boiler.x1 + 1) * CELL
    const bz0 = boiler.z0 * CELL, bz1 = (boiler.z1 + 1) * CELL
    const mkVent = (x, z, dirX, dirZ) => steamVents.push({ x, z, y: 0.55, dirX, dirZ, phase: rng() * 5, on: 1.8 + rng() * 0.8, off: 2.0 + rng() * 1.0 })
    mkVent(bx0 + 1.4, bz0, 0, 1)   // north-west corner
    mkVent(bx1 - 1.4, bz0, 0, 1)   // north-east corner
    mkVent(bx0, bz0 + 1.4, 1, 0)   // west-north corner
    mkVent(bx0, bz1 - 1.4, 1, 0)   // west-south corner
    mkVent((bx0 + bx1) / 2 - 8, bz1, 0, -1) // south wall (no door here)
    mkVent((bx0 + bx1) / 2 + 8, bz1, 0, -1) // south wall
    // the two north-wall corner boilers are the heat sources
    furnaces.push({ x: bx0 + 1.5, z: bz0 + 0.2 })
    furnaces.push({ x: bx1 - 1.5, z: bz0 + 0.2 })
  }

  // ---------- spawn + the stairway up (back to Level 4) ----------
  // the arrival stairway + the elevator landmark sit against the spawn cell's
  // west wall; seal it and guarantee the spawn still connects east.
  vWall[spawn.x][spawn.z] = true
  vWall[spawn.x + 1][spawn.z] = false
  dist = computeDist()
  const spawnWorld = { x: (spawn.x + 0.5) * CELL, z: (spawn.z + 0.5) * CELL, yaw: 0 }
  {
    const open = neighborsOpen(spawn.x, spawn.z)
    if (open.length) spawnWorld.yaw = Math.atan2(-open[0].x, -open[0].z)
  }
  // the stairway up sits on the west wall of the spawn cell
  const stairUp = { x: spawn.x * CELL, z: (spawn.z + 0.5) * CELL, nx: 1, nz: 0 }

  return {
    W, H, CELL, WALL_H, rng, vWall, hWall, spawn, spawnWorld,
    rooms, roomTypeAtCell, neighborsOpen, cellCenter,
    guestDoors, speakers, nests, paintings, lamps, steamVents, furnaces,
    exit, stairUp, dist,
    boilerRoom: boiler, beverlyRoom: roomOf('beverly')
  }
}

export { generateLevel5 as generateLevel }
