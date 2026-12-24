// Seeded Level 4 "Abandoned Office" generator (data only — meshes in
// buildLevel4.js).
// Wikidot: an empty office building, almost completely devoid of furniture,
// Survival Difficulty Class 1 — safe, secure, minimal entities (a Hound and
// a Duller were seen once each; the Smiler claim is unproven). Water
// coolers, vending machines and fountains of Almond Water are scattered
// everywhere, and most windows have been blacked out — the ones that
// haven't are traps. Exits are office stairways/elevators to Level 5 (or
// Level 6), rare enough that wanderers are advised to stock up here first.
// M.E.G. Base Omega sits by one of the Level 5 entrances. You arrive, of
// course, by the Level 3 elevator.

import { mulberry32 } from './level0.js'

export const CELL = 5
export const WALL_H = 3.05

// room rects in cells (x0,z0,x1,z1 inclusive)
const ROOM_DEFS = [
  { type: 'baseomega', x0: 0, z0: 26, x1: 5, z1: 31 }, // arrival: M.E.G. Base Omega corner
  { type: 'security', x0: 26, z0: 0, x1: 31, z1: 5 }, // staff keycard lives here
  { type: 'executive', x0: 0, z0: 0, x1: 4, z1: 4 }, // the big desk, the good supplies
  { type: 'meetinga', x0: 13, z0: 2, x1: 19, z1: 5 },
  { type: 'meetingb', x0: 20, z0: 13, x1: 26, z1: 17 },
  { type: 'breakroom', x0: 6, z0: 13, x1: 11, z1: 17 }, // vending machines, water cooler
  { type: 'serverroom', x0: 26, z0: 26, x1: 31, z1: 31 } // racks in the dark wing
]
// open-plan cubicle fields: half-height partitions subdivide these halls
const CUBICLE_ZONES = [
  { x0: 6, z0: 6, x1: 12, z1: 11 },
  { x0: 14, z0: 7, x1: 24, z1: 11 },
  { x0: 7, z0: 19, x1: 18, z1: 24 },
  { x0: 20, z0: 19, x1: 25, z1: 23 }
]
// the south-east wing lost its lights years ago (server racks still blink)
const DARK_ZONE = { x0: 20, z0: 24, x1: 31, z1: 31 }

export function generateLevel4(seed) {
  const W = 32, H = 32
  const rng = mulberry32(seed)
  const ri = (n) => (rng() * n) | 0
  const idx = (x, z) => z * W + x
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]]

  const vWall = Array.from({ length: W + 1 }, () => new Array(H).fill(true))
  const hWall = Array.from({ length: W }, () => new Array(H + 1).fill(true))

  const spawn = { x: 2, z: 29 }
  const cellCenter = (x, z) => ({ x: (x + 0.5) * CELL, z: (z + 0.5) * CELL })
  const roomTypeAtCell = (x, z) => {
    for (const r of ROOM_DEFS) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r.type
    return null
  }
  const inCubicleZone = (x, z) => CUBICLE_ZONES.some((q) => x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1)
  const inDarkZone = (x, z) => x >= DARK_ZONE.x0 && x <= DARK_ZONE.x1 && z >= DARK_ZONE.z0 && z <= DARK_ZONE.z1

  const neighborsOpen = (x, z) => {
    const out = []
    if (x + 1 < W && !vWall[x + 1][z]) out.push({ x: x + 1, z })
    if (x - 1 >= 0 && !vWall[x][z]) out.push({ x: x - 1, z })
    if (z + 1 < H && !hWall[x][z + 1]) out.push({ x, z: z + 1 })
    if (z - 1 >= 0 && !hWall[x][z]) out.push({ x, z: z - 1 })
    return out
  }

  // spanning tree + a generous braid: office aisles loop back on themselves
  const visited = new Uint8Array(W * H)
  const stack = [spawn]
  visited[idx(spawn.x, spawn.z)] = 1
  function carve(a, b) {
    if (b.x === a.x + 1) vWall[a.x + 1][a.z] = false
    else if (b.x === a.x - 1) vWall[a.x][a.z] = false
    else if (b.z === a.z + 1) hWall[a.x][a.z + 1] = false
    else if (b.z === a.z - 1) hWall[a.x][a.z] = false
  }
  while (stack.length) {
    const cur = stack[stack.length - 1]
    const options = dirs
      .map(([dx, dz]) => ({ x: cur.x + dx, z: cur.z + dz }))
      .filter((n) => n.x >= 0 && n.x < W && n.z >= 0 && n.z < H && !visited[idx(n.x, n.z)])
    if (!options.length) { stack.pop(); continue }
    const next = options[ri(options.length)]
    carve(cur, next)
    visited[idx(next.x, next.z)] = 1
    stack.push(next)
  }
  for (let i = 0; i < W * H * 0.18; i++) {
    const x = ri(W), z = ri(H)
    const opts = dirs
      .map(([dx, dz]) => ({ x: x + dx, z: z + dz }))
      .filter((n) => n.x >= 0 && n.x < W && n.z >= 0 && n.z < H)
    if (!opts.length) continue
    carve({ x, z }, opts[ri(opts.length)])
  }

  // ---------- sealed rooms, merged interiors, door gaps ----------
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
  // Base Omega: public door north + east
  addDoor(roomOf('baseomega'), 'N', between(0, 5))
  addDoor(roomOf('baseomega'), 'E', between(26, 31))
  // Security: staff keycard room, one door (W or S)
  if (rng() < 0.5) addDoor(roomOf('security'), 'W', between(0, 5))
  else addDoor(roomOf('security'), 'S', between(26, 31))
  // Executive: one door (E or S)
  if (rng() < 0.5) addDoor(roomOf('executive'), 'E', between(0, 4))
  else addDoor(roomOf('executive'), 'S', between(0, 4))
  // Meetings + break room + server: one door each
  addDoor(roomOf('meetinga'), 'S', between(13, 19))
  addDoor(roomOf('meetingb'), 'W', between(13, 17))
  addDoor(roomOf('breakroom'), 'E', between(13, 17))
  if (rng() < 0.5) addDoor(roomOf('serverroom'), 'N', between(26, 31))
  else addDoor(roomOf('serverroom'), 'W', between(26, 31))

  // ---------- reachability + repair (walls only) ----------
  function computeDist(passable) {
    const d = new Int32Array(W * H).fill(-1)
    const q = [idx(spawn.x, spawn.z)]
    d[idx(spawn.x, spawn.z)] = 0
    while (q.length) {
      const c = q.shift()
      const x = c % W, z = (c / W) | 0
      for (const n of neighborsOpen(x, z)) {
        if (passable && !passable(x, z, n)) continue
        const ni = idx(n.x, n.z)
        if (d[ni] < 0) { d[ni] = d[idx(x, z)] + 1; q.push(ni) }
      }
    }
    return d
  }
  let dist = computeDist(null)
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
    dist = computeDist(null)
  }
  function carvePathToReachable(sx, sz, open) {
    const prev = new Map([[idx(sx, sz), null]])
    const q = [{ x: sx, z: sz }]
    let hit = null
    while (q.length && !hit) {
      const c = q.shift()
      if (open[idx(c.x, c.z)] >= 0 && !(c.x === sx && c.z === sz)) { hit = c; break }
      for (const [dx, dz] of dirs) {
        const nx = c.x + dx, nz = z2(c, dz)
        function z2(cc, dzz) { return cc.z + dzz }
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
  dist = computeDist(null)

  // ---------- perimeter features: elevator back (west), the stairwell exit (south) ----------
  const backDoor = { axis: 'v', i: 0, j: 29, x: 0, z: 29.5 * CELL, nx: 1, nz: 0 }
  vWall[0][29] = false
  const exit = {
    cell: { x: 16, z: H - 1 }, axis: 'h', i: 16, j: H,
    x: 16.5 * CELL, z: H * CELL, nx: 0, nz: 1,
    width: 2.4, depth: 2.4, doorW: 1.9, doorH: 2.35
  }
  hWall[16][H] = false

  // ---------- cubicle partitions + player-aware reachability ----------
  const partitions = []
  const partitionKeys = new Set()
  const edgeKeyOf = (x, z, n) => n.x === x + 1 ? `v:${x + 1},${z}` : n.x === x - 1 ? `v:${x},${z}` : n.z === z + 1 ? `h:${x},${z + 1}` : `h:${x},${z}`
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    if (!inCubicleZone(x, z) || roomTypeAtCell(x, z)) continue
    for (const n of neighborsOpen(x, z)) {
      if (!inCubicleZone(n.x, n.z) || roomTypeAtCell(n.x, n.z)) continue
      const k = edgeKeyOf(x, z, n)
      if (partitionKeys.has(k)) continue
      if (rng() < 0.42) {
        partitionKeys.add(k)
        partitions.push({
          axis: n.x !== x ? 'v' : 'h',
          i: n.x !== x ? Math.max(x, n.x) : x,
          j: n.z !== z ? Math.max(z, n.z) : z
        })
      }
    }
  }
  // no cell sealed inside its own cubicle: keep at least one passable exit
  const playerPassable = (x, z, n) => !partitionKeys.has(edgeKeyOf(x, z, n))
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    if (roomTypeAtCell(x, z)) continue
    const open = neighborsOpen(x, z).filter((n) => playerPassable(x, z, n))
    if (open.length) continue
    const stuck = neighborsOpen(x, z)
    if (!stuck.length) continue
    const n = stuck[ri(stuck.length)]
    partitionKeys.delete(edgeKeyOf(x, z, n))
  }
  for (let i = partitions.length - 1; i >= 0; i--) {
    const p = partitions[i]
    if (!partitionKeys.has(`${p.axis}:${p.i},${p.j}`)) partitions.splice(i, 1)
  }
  let pdist = computeDist(playerPassable)
  // unblock: for each must-reach cell, walk the wall-graph to reachable ground and lift partitions on the way
  const mustReach = []
  for (const r of rooms) for (const d of r.doors) {
    const ox = Math.round((d.x + d.nx * (CELL / 2)) / CELL - 0.5)
    const oz = Math.round((d.z + d.nz * (CELL / 2)) / CELL - 0.5)
    if (ox >= 0 && oz >= 0 && ox < W && oz < H && !roomTypeAtCell(ox, oz)) mustReach.push({ x: ox, z: oz })
  }
  mustReach.push({ x: 16, z: H - 1 }, { x: 28, z: 2 })
  // two Dullers stand motionless in the far cubicle fields (reachable, of course)
  const dullerCells = []
  {
    const cands = []
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      if (!inCubicleZone(x, z) || roomTypeAtCell(x, z)) continue
      if (dist[idx(x, z)] > 24) cands.push({ x, z })
    }
    cands.sort(() => rng() - 0.5)
    for (const c of cands) {
      if (dullerCells.length >= 2) break
      if (dullerCells.some((s) => Math.abs(s.x - c.x) + Math.abs(s.z - c.z) < 14)) continue
      dullerCells.push(c)
    }
    for (const c of dullerCells) mustReach.push(c)
  }
  const unfixable = new Set()
  for (let guard = 0; guard < 80; guard++) {
    const bad = mustReach.find((c) => pdist[idx(c.x, c.z)] < 0 && !unfixable.has(idx(c.x, c.z)))
    if (!bad) break
    // wall-graph path from bad cell to any pdist-reachable cell; lift partitions along it
    const prev = new Map([[idx(bad.x, bad.z), null]])
    const q = [{ ...bad }]
    let hit = null
    while (q.length && !hit) {
      const c = q.shift()
      if (pdist[idx(c.x, c.z)] >= 0 && !(c.x === bad.x && c.z === bad.z)) { hit = c; break }
      for (const n of neighborsOpen(c.x, c.z)) {
        if (prev.has(idx(n.x, n.z))) continue
        prev.set(idx(n.x, n.z), c)
        q.push(n)
      }
    }
    if (!hit) { unfixable.add(idx(bad.x, bad.z)); continue }
    let cur = hit
    while (cur && !(cur.x === bad.x && cur.z === bad.z)) {
      const p = prev.get(idx(cur.x, cur.z))
      if (!p) break
      partitionKeys.delete(edgeKeyOf(p.x, p.z, cur))
      cur = p
    }
    pdist = computeDist(playerPassable)
  }
  for (let i = partitions.length - 1; i >= 0; i--) {
    const p = partitions[i]
    if (!partitionKeys.has(`${p.axis}:${p.i},${p.j}`)) partitions.splice(i, 1)
  }

  // ---------- windows: blacked out by the hundreds, three left open (traps) ----------
  const windowsBlacked = []
  {
    const edges = []
    for (let z = 0; z < H; z++) {
      edges.push({ axis: 'v', i: 0, j: z, nx: 1, nz: 0, cell: { x: 0, z } })
      edges.push({ axis: 'v', i: W, j: z, nx: -1, nz: 0, cell: { x: W - 1, z } })
    }
    for (let x = 0; x < W; x++) {
      edges.push({ axis: 'h', i: x, j: 0, nx: 0, nz: 1, cell: { x, z: 0 } })
      if (x !== 16) edges.push({ axis: 'h', i: x, j: H, nx: 0, nz: -1, cell: { x, z: H - 1 } })
    }
    edges.sort(() => rng() - 0.5)
    for (const e of edges) {
      if (windowsBlacked.length >= 16) break
      if (roomTypeAtCell(e.cell.x, e.cell.z) === 'baseomega') continue
      if (pdist[idx(e.cell.x, e.cell.z)] < 0) continue
      if (windowsBlacked.some((w) => Math.abs(w.cell.x - e.cell.x) + Math.abs(w.cell.z - e.cell.z) < 4)) continue
      const wx = e.axis === 'v' ? e.i * CELL : (e.i + 0.5) * CELL
      const wz = e.axis === 'v' ? (e.j + 0.5) * CELL : e.j * CELL
      windowsBlacked.push({ ...e, x: wx, z: wz })
    }
  }
  const winAt = (axis, i, j, nx, nz) => ({
    axis, i, j, nx, nz, kind: 'trap',
    x: axis === 'v' ? i * CELL : (i + 0.5) * CELL,
    z: axis === 'v' ? (j + 0.5) * CELL : j * CELL
  })
  const windowsTrap = [
    winAt('v', roomOf('executive').x1 + 1, 2, 1, 0), // east wall of the executive office
    winAt('h', 16, roomOf('meetinga').z1 + 1, 0, 1), // south wall of Meeting A
    winAt('h', 8, roomOf('breakroom').z0, 0, -1) // north wall of the break room
  ]

  // ---------- anchors + classification ----------
  const keycard = cellCenter(28, 2) // on the security desk
  const dullerSpots = dullerCells.map((c) => {
    const cc = cellCenter(c.x, c.z)
    return { x: cc.x + (rng() - 0.5) * 1.6, z: cc.z + (rng() - 0.5) * 1.6, cell: c }
  })
  const reachableCells = []
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) if (pdist[idx(x, z)] >= 0) reachableCells.push({ x, z })
  const junctions = reachableCells.filter((c) => !roomTypeAtCell(c.x, c.z) && neighborsOpen(c.x, c.z).length >= 3)

  const classifyV = (xi, z) => {
    const wt = xi > 0 ? roomTypeAtCell(xi - 1, z) : null
    const et = xi < W ? roomTypeAtCell(xi, z) : null
    return wt || et || 'hall'
  }
  const classifyH = (x, zi) => {
    const nt = zi > 0 ? roomTypeAtCell(x, zi - 1) : null
    const st = zi < H ? roomTypeAtCell(x, zi) : null
    return nt || st || 'hall'
  }

  const spawnWorld = { x: (spawn.x + 0.5) * CELL, z: (spawn.z + 0.5) * CELL, yaw: 0 }
  {
    const open = neighborsOpen(spawn.x, spawn.z).filter((n) => playerPassable(spawn.x, spawn.z, n))
    const inside = open.find((n) => roomTypeAtCell(n.x, n.z) === 'baseomega') || open[0]
    if (inside) spawnWorld.yaw = Math.atan2(-(inside.x - spawn.x), -(inside.z - spawn.z))
  }
  const bo = roomOf('baseomega')
  const baseOmegaCenter = cellCenter((bo.x0 + bo.x1) >> 1, (bo.z0 + bo.z1) >> 1)

  return {
    W, H, CELL, WALL_H, rng, vWall, hWall, spawn, spawnWorld,
    rooms, roomTypeAtCell, classifyV, classifyH,
    partitions, partitionKeys, playerPassable,
    windowsBlacked, windowsTrap,
    darkZone: DARK_ZONE, inDarkZone, inCubicleZone,
    keycard, dullerSpots,
    exit, backDoor,
    dist: pdist, wallDist: dist, reachableCells, junctions,
    neighborsOpen, cellCenter, baseOmegaCenter
  }
}

export { generateLevel4 as generateLevel }
