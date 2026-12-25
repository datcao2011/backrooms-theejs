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
// Boiler), their doors, and the dressing of the Main Hall:
//   • guest rooms — the dead-end corridor cells become real, enterable hotel
//     rooms (the cell's single open side is the doorway),
//   • the reception desk wall in the arrival lobby,
//   • the decorative (locked) corridor doors, the brass elevator fronts,
//     the turntables, the wall sconces / ceiling pendants, the paintings and
//     the corridor furniture,
//   • the deathmoth nests and the exit / stair-up anchors.
//
// Placement convention for anything mounted on a wall: the anchor point sits
// ON the wall surface (line ± 0.14, wall thickness 0.28) and (nx,nz) is the
// unit normal pointing into the room/corridor you see it from. The builder
// puts the visible front at `point + n·offset`, facing n.

import { mulberry32 } from './level0.js'

export const CELL = 4.2
export const WALL_H = 3.6

const HALF_T = 0.14 // half the wall thickness

// The two sealed areas of the hotel floor (rects in cells, inclusive).
const ROOM_DEFS = [
  { type: 'beverly', x0: 10, z0: 2, x1: 18, z1: 7 },  // the Eternal Ballroom, north-central
  { type: 'boiler', x0: 18, z0: 19, x1: 26, z1: 26 }  // the Boiler Room, south-east
]

// Corridor furniture. `r` is the footprint that must stay clear around it.
const PROP_PLAN = [
  ['bookshelf', 12, 1.00], ['sofa', 8, 1.35], ['console', 10, 1.00],
  ['plant', 16, 0.60], ['luggage', 10, 0.65], ['clock', 8, 0.55],
  ['sideboard', 8, 1.20], ['armchair', 10, 0.75], ['umbrella', 4, 0.45],
  ['hatrack', 4, 0.50]
]

export function generateLevel5(seed) {
  const W = 28, H = 28
  const rng = mulberry32(seed)
  const ri = (n) => (rng() * n) | 0
  const idx = (x, z) => z * W + x
  const vWall = Array.from({ length: W + 1 }, () => new Array(H).fill(true))
  const hWall = Array.from({ length: W }, () => new Array(H + 1).fill(true))
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = ri(i + 1); const t = a[i]; a[i] = a[j]; a[j] = t } return a }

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
  const openSidesOf = (x, z) => {
    const s = []
    if (!vWall[x][z]) s.push({ axis: 'v', i: x, j: z, nx: -1, nz: 0, x: x * CELL, z: (z + 0.5) * CELL })
    if (!vWall[x + 1][z]) s.push({ axis: 'v', i: x + 1, j: z, nx: 1, nz: 0, x: (x + 1) * CELL, z: (z + 0.5) * CELL })
    if (!hWall[x][z]) s.push({ axis: 'h', i: x, j: z, nx: 0, nz: -1, x: (x + 0.5) * CELL, z: z * CELL })
    if (!hWall[x][z + 1]) s.push({ axis: 'h', i: x, j: z + 1, nx: 0, nz: 1, x: (x + 0.5) * CELL, z: (z + 1) * CELL })
    return s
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

  // ---------- spawn + the stairway up (back to Level 4) ----------
  // the arrival stairway sits against the spawn cell's west wall; seal it and
  // guarantee the spawn still connects east.
  vWall[spawn.x][spawn.z] = true
  vWall[spawn.x + 1][spawn.z] = false
  dist = computeDist()

  // world-space bounds used by the dressing rules
  const bev = roomOf('beverly')
  const bw = { x0: boiler.x0 * CELL, x1: (boiler.x1 + 1) * CELL, z0: boiler.z0 * CELL, z1: (boiler.z1 + 1) * CELL }
  const bevW = { x0: bev.x0 * CELL, x1: (bev.x1 + 1) * CELL, z0: bev.z0 * CELL, z1: (bev.z1 + 1) * CELL }
  const lobbyCell = (x, z) => Math.abs(x - spawn.x) <= 1 && Math.abs(z - spawn.z) <= 1
  const inBoilerBox = (x, z, pad = 0.32) => x > bw.x0 - pad && x < bw.x1 + pad && z > bw.z0 - pad && z < bw.z1 + pad

  // ---------- room numbers: placards follow no pattern, but never repeat ----------
  const nums = new Set()
  function nextRoomNum() {
    let n
    do { n = 100 + ri(860) } while (nums.has(n))
    nums.add(n)
    return String(n)
  }

  // ---------- guest rooms: every dead end becomes a numbered hotel room ----------
  const guestRooms = []
  const guestRoomAt = new Map()
  {
    const cands = []
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      if (roomTypeAtCell(x, z)) continue
      if (lobbyCell(x, z)) continue
      if (dist[idx(x, z)] < 4) continue
      const open = openSidesOf(x, z)
      if (open.length !== 1) continue
      cands.push({ x, z, door: open[0] })
    }
    shuffle(cands)
    const picked = cands.slice(0, 14)
    const furnished = new Set(shuffle(picked.map((_, i) => i)).slice(0, Math.min(9, picked.length)))
    picked.forEach((c, i) => {
      const r = {
        x: c.x, z: c.z, cx: (c.x + 0.5) * CELL, cz: (c.z + 0.5) * CELL,
        door: c.door, num: nextRoomNum(),
        furnished: furnished.has(i),
        variant: ri(3),              // 0 mahogany / 1 green damask / 2 navy damask
        dnd: rng() < 0.28
      }
      guestRooms.push(r)
      guestRoomAt.set(`${c.x},${c.z}`, r)
    })
  }
  const isGuestRoomCell = (x, z) => guestRoomAt.has(`${x},${z}`)

  // ---------- the dark oak door (the way to Level 9) ----------
  // Level 5 has no door to a suburb. This one is here anyway: dark oak, no room
  // number on it, no keyhole, and cold air under it. It is set into a corridor
  // wall that is solid on both sides, far from the lobby, so the player finds it
  // by walking the hall rather than by following a sign.
  const oakDoor = (() => {
    const cands = []
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      if (roomTypeAtCell(x, z) || isGuestRoomCell(x, z) || lobbyCell(x, z)) continue
      if (dist[idx(x, z)] < 10) continue
      const open = openSidesOf(x, z)
      if (open.length < 1 || open.length > 2) continue
      const walls = []
      if (vWall[x][z]) walls.push({ axis: 'v', x: x * CELL, z: (z + 0.5) * CELL, nx: 1, nz: 0 })
      if (vWall[x + 1][z]) walls.push({ axis: 'v', x: (x + 1) * CELL, z: (z + 0.5) * CELL, nx: -1, nz: 0 })
      if (hWall[x][z]) walls.push({ axis: 'h', x: (x + 0.5) * CELL, z: z * CELL, nx: 0, nz: 1 })
      if (hWall[x][z + 1]) walls.push({ axis: 'h', x: (x + 0.5) * CELL, z: (z + 1) * CELL, nx: 0, nz: -1 })
      for (const w of walls) cands.push({ x, z, wall: w })
    }
    if (!cands.length) return null
    // farthest from the arrival lobby, so it is never the first thing you see
    cands.sort((a, b) => dist[idx(b.x, b.z)] - dist[idx(a.x, a.z)])
    const best = cands[Math.floor(rng() * Math.min(6, cands.length))]
    return { cell: { x: best.x, z: best.z }, wall: best.wall }
  })()


  // ---------- reception desk wall in the arrival lobby ----------
  // Candidates are the four walls of the spawn cell + the cell east of it; the
  // normal points into the lobby. A candidate that has to be sealed is only
  // accepted if sealing it does not strand any cell.
  let reception = null
  {
    const cands = [
      { axis: 'h', i: spawn.x, j: spawn.z, nx: 0, nz: 1, cx: spawn.x, cz: spawn.z },
      { axis: 'h', i: spawn.x, j: spawn.z + 1, nx: 0, nz: -1, cx: spawn.x, cz: spawn.z },
      { axis: 'h', i: spawn.x + 1, j: spawn.z, nx: 0, nz: 1, cx: spawn.x + 1, cz: spawn.z },
      { axis: 'h', i: spawn.x + 1, j: spawn.z + 1, nx: 0, nz: -1, cx: spawn.x + 1, cz: spawn.z }
    ]
    for (const c of cands) {
      if (isGuestRoomCell(c.cx, c.cz)) continue
      const was = hWall[c.i][c.j]
      let d = dist
      if (!was) {
        hWall[c.i][c.j] = true
        d = computeDist()
        let ok = true
        for (let k = 0; k < W * H; k++) if (dist[k] >= 0 && d[k] < 0) { ok = false; break }
        if (!ok) { hWall[c.i][c.j] = false; continue }
        dist = d
      }
      reception = {
        axis: 'h', i: c.i, j: c.j, cell: { x: c.cx, z: c.cz },
        x: (c.i + 0.5) * CELL, z: c.j * CELL, nx: c.nx, nz: c.nz
      }
      break
    }
  }

  // ---------- placement bookkeeping ----------
  // Every anchor already spoken for (doors, the stairway, the reception, the
  // exit…) reserves a radius; a new object must clear all of them.
  const placed = []
  const occupy = (x, z, r) => { placed.push({ x, z, r }) }
  const clearOf = (x, z, r) => {
    for (const p of placed) if (Math.hypot(p.x - x, p.z - z) < p.r + r) return false
    return true
  }

  const stairUp = { x: spawn.x * CELL, z: (spawn.z + 0.5) * CELL, nx: 1, nz: 0 }
  occupy(stairUp.x, stairUp.z, 2.3)
  // the copper cage elevator landmark that shares the spawn cell's west wall
  occupy(spawn.x * CELL + 0.7, spawn.z * CELL + 0.85, 2.0)
  occupy((spawn.x + 0.5) * CELL, (spawn.z + 0.5) * CELL, 2.4) // keep the lobby centre open
  occupy(exit.x, exit.z, 2.8)
  if (reception) occupy(reception.x, reception.z, 3.4)
  for (const r of guestRooms) occupy(r.door.x, r.door.z, 2.2)
  for (const r of rooms) for (const d of r.doors) occupy(d.x, d.z, 2.5)

  // every wall face whose inside is plain corridor (not a sealed room, not the
  // boiler room, not inside a guest room)
  function faceList() {
    const out = []
    for (let i = 0; i <= W; i++) for (let j = 0; j < H; j++) {
      if (!vWall[i][j]) continue
      for (const s of [-1, 1]) {
        const cx = s < 0 ? i - 1 : i
        if (cx < 0 || cx >= W) continue
        const x = i * CELL + s * HALF_T
        const z = (j + 0.5) * CELL
        out.push({ axis: 'v', i, j, nx: s, nz: 0, cx, cz: j, x, z })
      }
    }
    for (let i = 0; i < W; i++) for (let j = 0; j <= H; j++) {
      if (!hWall[i][j]) continue
      for (const s of [-1, 1]) {
        const cz = s < 0 ? j - 1 : j
        if (cz < 0 || cz >= H) continue
        const x = (i + 0.5) * CELL
        const z = j * CELL + s * HALF_T
        out.push({ axis: 'h', i, j, nx: 0, nz: s, cx: i, cz, x, z })
      }
    }
    return out
  }
  const faces = shuffle(faceList().filter((f) => {
    if (roomTypeAtCell(f.cx, f.cz)) return false      // room interiors (beverly / boiler)
    if (isGuestRoomCell(f.cx, f.cz)) return false     // guest room interiors
    if (inBoilerBox(f.x, f.z)) return false           // boiler perimeter, outside face included
    return true
  }))
  const usedFaces = new Set()
  const faceKey = (f) => `${f.axis}|${f.i}|${f.j}|${f.nx}|${f.nz}`
  let faceCursor = 0
  function takeFace(r, filter) {
    const n = faces.length
    for (let k = 0; k < n; k++) {
      const f = faces[(faceCursor + k) % n]
      const key = faceKey(f)
      if (usedFaces.has(key)) continue
      if (!clearOf(f.x, f.z, r)) continue
      if (filter && !filter(f)) continue
      usedFaces.add(key)
      faceCursor = (faceCursor + k + 1) % n
      occupy(f.x, f.z, r)
      return f
    }
    return null
  }

  // ---------- jazz speakers (vintage turntables) ----------
  // [0] is the Beverly Room's turntable on its north wall; 1..5 are in the halls.
  const speakers = []
  {
    const b = { x: (bev.x0 + 1) * CELL + 0.5, z: bev.z0 * CELL + 0.3, nx: 0, nz: 1, room: 'beverly' }
    speakers.push(b)
    occupy(b.x, b.z, 1.6)
    for (let i = 0; i < 5; i++) {
      const f = takeFace(1.4, (c) => {
        if (lobbyCell(c.cx, c.cz)) return false
        if (c.x < CELL * 2 || c.z < CELL * 2) return false
        for (const s of speakers) if (Math.hypot(s.x - c.x, s.z - c.z) < CELL * 5) return false
        return true
      })
      if (!f) break
      speakers.push({ x: f.x, z: f.z, nx: f.nx, nz: f.nz, room: 'hall' })
    }
  }

  // ---------- brass elevator fronts (decorative) ----------
  const elevators = []
  {
    const sx = (spawn.x + 0.5) * CELL, sz = (spawn.z + 0.5) * CELL
    for (let i = 0; i < 3; i++) {
      const f = takeFace(2.0, (c) => {
        if (lobbyCell(c.cx, c.cz)) return false
        if (Math.hypot(c.x - sx, c.z - sz) < 12) return false
        for (const e of elevators) if (Math.hypot(e.x - c.x, e.z - c.z) < 14) return false
        return true
      })
      if (!f) break
      elevators.push({ x: f.x, z: f.z, nx: f.nx, nz: f.nz })
    }
  }

  // ---------- decorative corridor doors (locked, numbered) ----------
  // Pretty much every corridor wall of a hotel is a row of doors. These are
  // dressing only: solid wall behind them, so no colliders.
  const guestDoors = []
  {
    for (let i = 0; i < 24; i++) {
      const f = takeFace(1.15)
      if (!f) break
      guestDoors.push({ x: f.x, z: f.z, nx: f.nx, nz: f.nz, num: nextRoomNum(), axis: f.axis })
    }
  }

  // ---------- paintings (aged portraits with watching eyes) along walls ----------
  const paintings = []
  {
    for (let i = 0; i < 20; i++) {
      const f = takeFace(0.95)
      if (!f) break
      paintings.push({ x: f.x, z: f.z, nx: f.nx, nz: f.nz, variant: i % 3 })
    }
    shuffle(paintings)
  }

  // ---------- sconces: candles + buzzing electric lamps on the wall ----------
  // 26 fixtures; three of them (0, 9, 18) carry a real PointLight.
  const sconces = []
  {
    for (let i = 0; i < 26; i++) {
      const f = takeFace(0.85)
      if (!f) break
      sconces.push({
        x: f.x, z: f.z, nx: f.nx, nz: f.nz,
        y: 1.88 + rng() * 0.16,
        candle: rng() < 0.32,
        flicker: rng() < 0.34,
        light: i === 0 || i === 9 || i === 18
      })
    }
  }

  // ---------- corridor furniture: 90 pieces, hugging the walls ----------
  const hallProps = []
  {
    const plan = []
    for (const [type, n] of PROP_PLAN) for (let i = 0; i < n; i++) plan.push(type)
    shuffle(plan)
    const radius = Object.fromEntries(PROP_PLAN.map(([t, , r]) => [t, r]))
    for (const type of plan) {
      const f = takeFace(radius[type], (c) => !lobbyCell(c.cx, c.cz))
      if (!f) continue
      hallProps.push({ type, x: f.x, z: f.z, nx: f.nx, nz: f.nz })
    }
  }

  // ---------- ceiling pendants at the corridor junctions ----------
  const pendants = []
  pendants.push({ x: (spawn.x + 0.5) * CELL, z: (spawn.z + 0.5) * CELL, light: true }) // the lobby
  {
    const cells = []
    for (let z = 1; z < H - 1; z++) for (let x = 1; x < W - 1; x++) {
      if (dist[idx(x, z)] < 0 || roomTypeAtCell(x, z) || isGuestRoomCell(x, z) || lobbyCell(x, z)) continue
      if (4 - wallsOf(x, z) < 3) continue // crossings only
      cells.push({ x, z })
    }
    shuffle(cells)
    for (const c of cells) {
      if (pendants.length >= 8) break
      const p = cellCenter(c.x, c.z)
      if (!clearOf(p.x, p.z, 2.2)) continue
      occupy(p.x, p.z, 1.2)
      pendants.push({ x: p.x, z: p.z, light: false })
    }
  }

  // ---------- ceiling lamps: the halls are lit from above ----------
  // One flush-mounted lamp per corridor cell and per guest room, plus bare bulbs
  // strung through the Boiler Room. A deterministic per-cell hash decides which
  // bulbs are dead or buzzing, so the generator's rng stream (and therefore the
  // whole layout) is untouched.
  const ceilingLamps = []
  {
    const hash = (x, z) => (((x + 1) * 73856093) ^ ((z + 1) * 19349663)) >>> 0
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      if (dist[idx(x, z)] < 0) continue
      const rt = roomTypeAtCell(x, z)
      if (rt === 'beverly') continue                    // the chandelier lights the ballroom
      const p = cellCenter(x, z)
      // leave the ornate pendants their own spot
      if (pendants.some((q) => Math.abs(q.x - p.x) < 1.3 && Math.abs(q.z - p.z) < 1.3)) continue
      const boiler = rt === 'boiler'
      const h = hash(x, z)
      const dead = !boiler && h % 100 < 11
      ceilingLamps.push({
        x: p.x, z: p.z, boiler,
        dead,
        flicker: !dead && (h >> 8) % 100 < 8
      })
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
    shuffle(cells)
    let placedNests = 0
    for (const c of cells) {
      if (placedNests >= 5) break
      const cc = cellCenter(c.x, c.z)
      if (nests.some((s) => Math.hypot(s.x - cc.x, s.z - cc.z) < CELL * 5)) continue
      if (Math.hypot(cc.x - (spawn.x + 0.5) * CELL, cc.z - (spawn.z + 0.5) * CELL) < CELL * 3) continue
      nests.push({ x: cc.x, z: cc.z })
      placedNests++
    }
  }

  // ---------- boiler steam vents + furnace heat anchors ----------
  // Everything sits in the room CORNERS, clear of the N and W doors (centre of
  // those walls) and the E exit (centre of the east wall) — the builder mirrors
  // these positions for the boilers/machinery so the crossing path stays open.
  const steamVents = []
  const furnaces = []
  {
    const bx0 = bw.x0, bx1 = bw.x1, bz0 = bw.z0, bz1 = bw.z1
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

  // ---------- spawn facing ----------
  const spawnWorld = { x: (spawn.x + 0.5) * CELL, z: (spawn.z + 0.5) * CELL, yaw: 0 }
  {
    // face the way out of the arrival cell (the lobby's only opening)
    const open = neighborsOpen(spawn.x, spawn.z)
    if (open.length) spawnWorld.yaw = Math.atan2(-(open[0].x - spawn.x), -(open[0].z - spawn.z))
  }

  return {
    W, H, CELL, WALL_H, rng, vWall, hWall, spawn, spawnWorld,
    rooms, roomTypeAtCell, neighborsOpen, cellCenter, wallsOf,
    guestRooms, guestRoomAt, isGuestRoomCell, reception, oakDoor,
    guestDoors, speakers, nests, paintings, sconces, pendants, ceilingLamps, hallProps,
    elevators, steamVents, furnaces,
    exit, stairUp, dist, nextRoomNum,
    boilerRoom: boiler, beverlyRoom: bev,
    boilerBounds: bw, beverlyBounds: bevW
  }
}

export { generateLevel5 as generateLevel }
