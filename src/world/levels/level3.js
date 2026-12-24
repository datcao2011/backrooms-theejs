// Seeded Level 3 "Electrical Station" generator (data only — meshes in
// buildLevel3.js).
// Wikidot: an old electrical facility of dusty brick halls whose dimensions
// refuse to stay consistent — some passages crawl-height, some areas mall
// sized — riddled with indestructible bars, autonomous machinery, black
// sludge in the pipes and scopophobia hotspots. Four documented room types
// (Generator Rooms, Assembly Lines, Boiler Rooms, Sanctums) plus the M.E.G.'s
// Base Gamma hold the level's famous abundance of objects. The way on is
// canonical too: a non-Entity-81 elevator, which goes to Level 4 or 5 —
// provided the station has main power.

import { mulberry32 } from './level0.js'

export const CELL = 4.4
export const WALL_H = 3.15

// room rects in cells (x0,z0,x1,z1 inclusive)
const ROOM_DEFS = [
  { type: 'generator', x0: 2, z0: 19, x1: 7, z1: 23 },
  { type: 'boiler', x0: 20, z0: 2, x1: 25, z1: 5 },
  { type: 'assembly', x0: 13, z0: 13, x1: 21, z1: 15 },
  { type: 'sanctum', x0: 22, z0: 9, x1: 25, z1: 12 },
  { type: 'basegamma', x0: 14, z0: 22, x1: 19, z1: 25 },
  { type: 'elevator', x0: 20, z0: 21, x1: 24, z1: 27 } // reaches the south perimeter: the shaft doors live there
]
const HOTSPOTS = [
  { id: 'central', x0: 9, z0: 8, x1: 12, z1: 11 },
  { id: 'north', x0: 14, z0: 5, x1: 18, z1: 8 },
  { id: 'west', x0: 9, z0: 20, x1: 12, z1: 23 }
]

export function generateLevel3(seed) {
  const W = 28, H = 28
  const rng = mulberry32(seed)
  const ri = (n) => (rng() * n) | 0
  const idx = (x, z) => z * W + x
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]]

  const vWall = Array.from({ length: W + 1 }, () => new Array(H).fill(true))
  const hWall = Array.from({ length: W }, () => new Array(H + 1).fill(true))

  const spawn = { x: 2, z: 2 }
  const cellCenter = (x, z) => ({ x: (x + 0.5) * CELL, z: (z + 0.5) * CELL })
  const roomTypeAtCell = (x, z) => {
    for (const r of ROOM_DEFS) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r.type
    return null
  }
  const inHotspot = (x, z) => HOTSPOTS.some((h) => x >= h.x0 && x <= h.x1 && z >= h.z0 && z <= h.z1)

  // ---------- spanning tree, then a light braid (this maze stays a maze) ----------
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
  const neighborsOpen = (x, z) => {
    const out = []
    if (x + 1 < W && !vWall[x + 1][z]) out.push({ x: x + 1, z })
    if (x - 1 >= 0 && !vWall[x][z]) out.push({ x: x - 1, z })
    if (z + 1 < H && !hWall[x][z + 1]) out.push({ x, z: z + 1 })
    if (z - 1 >= 0 && !hWall[x][z]) out.push({ x, z: z - 1 })
    return out
  }
  // braid: some loops, fewer than Level 1 (dead ends are where Hounds feed)
  for (let i = 0; i < W * H * 0.16; i++) {
    const x = ri(W), z = ri(H)
    const opts = dirs
      .map(([dx, dz]) => ({ x: x + dx, z: z + dz }))
      .filter((n) => n.x >= 0 && n.x < W && n.z >= 0 && n.z < H)
    if (!opts.length) continue
    const n = opts[ri(opts.length)]
    carve({ x, z }, n)
  }

  // ---------- special rooms: sealed rects, merged interiors, door gaps ----------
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
    // along = cell index along the chosen side
    let d
    if (side === 'N') { hWall[along][r.z0] = false; d = { axis: 'h', i: along, j: r.z0, x: (along + 0.5) * CELL, z: r.z0 * CELL, nx: 0, nz: -1 } }
    else if (side === 'S') { hWall[along][r.z1 + 1] = false; d = { axis: 'h', i: along, j: r.z1 + 1, x: (along + 0.5) * CELL, z: (r.z1 + 1) * CELL, nx: 0, nz: 1 } }
    else if (side === 'W') { vWall[r.x0][along] = false; d = { axis: 'v', i: r.x0, j: along, x: r.x0 * CELL, z: (along + 0.5) * CELL, nx: -1, nz: 0 } }
    else { vWall[r.x1 + 1][along] = false; d = { axis: 'v', i: r.x1 + 1, j: along, x: (r.x1 + 1) * CELL, z: (along + 0.5) * CELL, nx: 1, nz: 0 } }
    r.doors.push(d)
    return d
  }
  const between = (a, b) => a + 1 + ri(Math.max(1, b - a - 1)) // interior cell index, keeps corners shut
  // generator: one door (N or E); its south wall carries the main breaker
  if (rng() < 0.5) addDoor(roomOf('generator'), 'N', between(2, 7))
  else addDoor(roomOf('generator'), 'E', between(19, 23))
  // boiler: one door (W or S)
  if (rng() < 0.5) addDoor(roomOf('boiler'), 'W', between(2, 5))
  else addDoor(roomOf('boiler'), 'S', between(20, 25))
  // assembly: a hall you walk the length of — door both short ends
  addDoor(roomOf('assembly'), 'W', 14)
  addDoor(roomOf('assembly'), 'E', 14)
  // sanctum: one door (W or N)
  if (rng() < 0.6) addDoor(roomOf('sanctum'), 'W', between(9, 12))
  else addDoor(roomOf('sanctum'), 'N', between(22, 25))
  // base gamma: public door N, staff door W…
  addDoor(roomOf('basegamma'), 'N', between(14, 19))
  addDoor(roomOf('basegamma'), 'W', between(22, 25))
  // …and the shared door east into the elevator lobby (the checkpoint between)
  {
    vWall[20][23] = false
    const d = { axis: 'v', i: 20, j: 23, x: 20 * CELL, z: 23.5 * CELL, nx: 1, nz: 0 }
    roomOf('basegamma').doors.push(d)
    roomOf('elevator').doors.push(d)
  }

  // ---------- reachability + repair ----------
  function computeDist() {
    const d = new Int32Array(W * H).fill(-1)
    const q = [idx(spawn.x, spawn.z)]
    d[idx(spawn.x, spawn.z)] = 0
    while (q.length) {
      const c = q.shift()
      const x = c % W, z = (c / W) | 0
      for (const n of neighborsOpen(x, z)) {
        const ni = idx(n.x, n.z)
        if (d[ni] < 0) { d[ni] = d[idx(x, z)] + 1; q.push(ni) }
      }
    }
    return d
  }
  let dist = computeDist()
  // carve any orphaned hall cell toward the reachable region (never breaches a room)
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
  // guarantee every door's outside neighbour is reachable: path over hall cells only
  function carvePathToReachable(sx, sz) {
    const prev = new Map([[idx(sx, sz), null]])
    const q = [{ x: sx, z: sz }]
    let hit = null
    while (q.length && !hit) {
      const c = q.shift()
      if (dist[idx(c.x, c.z)] >= 0 && !(c.x === sx && c.z === sz)) { hit = c; break }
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
    if (dist[idx(ox, oz)] < 0 && !roomTypeAtCell(ox, oz)) carvePathToReachable(ox, oz)
  }
  dist = computeDist()
  const reachableCells = []
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) if (dist[idx(x, z)] >= 0) reachableCells.push({ x, z })

  // ---------- perimeter features: the way back (2), the elevator, barred vistas ----------
  const backDoor = { axis: 'v', i: 0, j: 2, x: 0, z: 2.5 * CELL, nx: 1, nz: 0 }
  vWall[0][2] = false
  const exit = {
    cell: { x: 22, z: H - 1 }, axis: 'h', i: 22, j: H,
    x: 22.5 * CELL, z: H * CELL, nx: 0, nz: 1,
    width: 3.0, depth: 2.8, doorW: 2.3, doorH: 2.45
  }
  hWall[22][H] = false

  const vistas = []
  {
    const kinds = ['statue', 'sludge', 'purpified']
    const cands = reachableCells.filter((c) => {
      if (roomTypeAtCell(c.x, c.z)) return false
      if (c.x !== 0 && c.z !== 0 && c.x !== W - 1 && c.z !== H - 1) return false
      if (c.x === 0 && c.z === 2) return false // the way back
      return dist[idx(c.x, c.z)] > 16 && neighborsOpen(c.x, c.z).length <= 2
    }).sort((a, b) => dist[idx(b.x, b.z)] - dist[idx(a.x, a.z)])
    for (const c of cands) {
      if (vistas.length >= 3) break
      if (vistas.some((v) => Math.abs(v.cell.x - c.x) + Math.abs(v.cell.z - c.z) < 9)) continue
      let side = null
      if (c.x === 0) side = 'W'; else if (c.x === W - 1) side = 'E'; else if (c.z === 0) side = 'N'; else side = 'S'
      const kind = kinds[vistas.length]
      const v = { cell: c, side, kind }
      if (side === 'W') { vWall[0][c.z] = false; v.cx = 0; v.cz = (c.z + 0.5) * CELL; v.nx = -1; v.nz = 0 }
      else if (side === 'E') { vWall[W][c.z] = false; v.cx = W * CELL; v.cz = (c.z + 0.5) * CELL; v.nx = 1; v.nz = 0 }
      else if (side === 'N') { hWall[c.x][0] = false; v.cx = (c.x + 0.5) * CELL; v.cz = 0; v.nx = 0; v.nz = -1 }
      else { hWall[c.x][H] = false; v.cx = (c.x + 0.5) * CELL; v.cz = H * CELL; v.nx = 0; v.nz = 1 }
      vistas.push(v)
    }
  }

  // ---------- crawl ducts: fallen pipework you duck under (optional shortcuts) ----------
  const crawls = []
  const crawlKeys = new Set()
  {
    const openEdges = []
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      if (roomTypeAtCell(x, z) || dist[idx(x, z)] < 10) continue
      if (x + 1 < W && !vWall[x + 1][z] && !roomTypeAtCell(x + 1, z)) openEdges.push({ axis: 'v', i: x + 1, j: z })
      if (z + 1 < H && !hWall[x][z + 1] && !roomTypeAtCell(x, z + 1)) openEdges.push({ axis: 'h', i: x, j: z + 1 })
    }
    // shuffle, then take spread-out picks
    for (let i = openEdges.length - 1; i > 0; i--) { const j = ri(i + 1); [openEdges[i], openEdges[j]] = [openEdges[j], openEdges[i]] }
    for (const e of openEdges) {
      if (crawls.length >= 3) break
      const cx = e.axis === 'v' ? e.i * CELL : (e.i + 0.5) * CELL
      const cz = e.axis === 'v' ? (e.j + 0.5) * CELL : e.j * CELL
      if (crawls.some((c) => Math.hypot(c.cx - cx, c.cz - cz) < CELL * 5)) continue
      crawls.push({ ...e, cx, cz })
      crawlKeys.add(`${e.axis}:${e.i},${e.j}`)
    }
  }

  // ---------- sludge pools & boiler steam vents (world-space hazards) ----------
  const boiler = roomOf('boiler')
  const sludgePools = []
  {
    const bc = cellCenter((boiler.x0 + boiler.x1) >> 1, (boiler.z0 + boiler.z1) >> 1)
    sludgePools.push({ x: bc.x - 1.2, z: bc.z + 0.6, r: 1.7, big: true })
    sludgePools.push({ x: (boiler.x1 - 0.5) * CELL, z: (boiler.z1 + 0.6) * CELL, r: 1.15 }) // under the valve pipe
    const hallPoolCells = reachableCells.filter((c) => !roomTypeAtCell(c.x, c.z) && dist[idx(c.x, c.z)] > 12)
    for (let i = 0; i < 5 && hallPoolCells.length; i++) {
      const c = hallPoolCells.splice(ri(hallPoolCells.length), 1)[0]
      const cc = cellCenter(c.x, c.z)
      sludgePools.push({ x: cc.x + (rng() - 0.5) * 2, z: cc.z + (rng() - 0.5) * 2, r: 0.8 + rng() * 0.5 })
    }
    const sc = cellCenter(25, 12)
    sludgePools.push({ x: sc.x + 1.2, z: sc.z - 1.1, r: 0.75 })
  }
  const steamVents = []
  {
    const cx = cellCenter((boiler.x0 + boiler.x1) >> 1, 0).x
    for (let i = 0; i < 3; i++) {
      const z = (boiler.z0 + 1 + i * 1.15) * CELL
      const dir = i % 2 ? -1 : 1
      steamVents.push({ x: cx, z, y: 0.55, dirX: dir, dirZ: 0, phase: rng() * 5, on: 2.0 + rng() * 0.7, off: 2.2 + rng() * 0.9 })
    }
  }

  // ---------- interactable anchors ----------
  const gen = roomOf('generator')
  const breakerPanel = { x: ((gen.x0 + gen.x1 + 1) / 2) * CELL, z: (gen.z1 + 1) * CELL, nx: 0, nz: -1 }
  const valve = { x: (boiler.x1 - 0.5) * CELL, z: (boiler.z1 + 1) * CELL, nx: 0, nz: -1 }

  // ---------- classification for the builder ----------
  const quadrant = (x, z) =>
    (x < W / 2 ? (z < H / 2 ? 'hallNW' : 'hallSW') : (z < H / 2 ? 'hallNE' : 'hallSE'))
  const classifyV = (xi, z) => {
    const wt = xi > 0 ? roomTypeAtCell(xi - 1, z) : null
    const et = xi < W ? roomTypeAtCell(xi, z) : null
    if (wt === 'basegamma' || et === 'basegamma') return 'basegamma'
    if (wt) return wt
    if (et) return et
    return quadrant(xi >= W ? W - 1 : xi, z)
  }
  const classifyH = (x, zi) => {
    const nt = zi > 0 ? roomTypeAtCell(x, zi - 1) : null
    const st = zi < H ? roomTypeAtCell(x, zi) : null
    if (nt === 'basegamma' || st === 'basegamma') return 'basegamma'
    if (nt) return nt
    if (st) return st
    return quadrant(x, zi >= H ? H - 1 : zi)
  }

  const junctions = reachableCells.filter((c) => !roomTypeAtCell(c.x, c.z) && neighborsOpen(c.x, c.z).length >= 3)
  const spawnWorld = { x: (spawn.x + 0.5) * CELL, z: (spawn.z + 0.5) * CELL, yaw: 0 }
  {
    const open = neighborsOpen(spawn.x, spawn.z)
    if (open.length) spawnWorld.yaw = Math.atan2(-(open[0].x - spawn.x), -(open[0].z - spawn.z))
  }
  const bg = roomOf('basegamma')
  const baseGammaCenter = cellCenter((bg.x0 + bg.x1) >> 1, (bg.z0 + bg.z1) >> 1)

  // ---------- the unmarked door: Level 69's entrance ----------
  // Straight out of Level 69's own page, and out of Level 3's: every so often a
  // door nobody painted or numbered shows up at the end of a dead hall. Behind
  // it is a small octagonal room, empty except for one small car of no
  // recognisable brand — a car that could not have fitted through the door.
  // Get in, and seven seconds after everyone inside passes out, the car and its
  // occupants are gone from Level 3 without a trace.
  const carRoom = (() => {
    const vistaCells = vistas.map((v) => v.cell)
    const cands = reachableCells.filter((c) => {
      if (roomTypeAtCell(c.x, c.z) || inHotspot(c.x, c.z)) return false
      if (c.x <= 0 || c.z <= 0 || c.x >= W - 1 || c.z >= H - 1) return false // perimeter is taken
      if (neighborsOpen(c.x, c.z).length !== 1) return false                  // a true dead end
      if (dist[idx(c.x, c.z)] < 14) return false                              // deep in the station
      if (vistaCells.some((v) => Math.abs(v.x - c.x) + Math.abs(v.z - c.z) < 5)) return false
      for (const [dx, dz] of dirs) if (roomTypeAtCell(c.x + dx, c.z + dz)) return false
      const n = neighborsOpen(c.x, c.z)[0]
      const key = n.x !== c.x ? `v:${Math.max(n.x, c.x)},${c.z}` : `h:${c.x},${Math.max(n.z, c.z)}`
      if (crawlKeys.has(key)) return false
      const cc = cellCenter(c.x, c.z)
      if (Math.hypot(cc.x - baseGammaCenter.x, cc.z - baseGammaCenter.z) < CELL * 6) return false
      return true
    }).sort((a, b) => dist[idx(b.x, b.z)] - dist[idx(a.x, a.z)])
    const cell = cands[0] || reachableCells.find((c) =>
      !roomTypeAtCell(c.x, c.z) && c.x > 0 && c.z > 0 && c.x < W - 1 && c.z < H - 1 &&
      neighborsOpen(c.x, c.z).length === 1) || null
    if (!cell) return null
    const n = neighborsOpen(cell.x, cell.z)[0]
    // the door stands in the cell's one opening; (nx, nz) points OUT of the room
    const door = n.x > cell.x ? { axis: 'v', i: cell.x + 1, j: cell.z, x: (cell.x + 1) * CELL, z: (cell.z + 0.5) * CELL, nx: 1, nz: 0 }
      : n.x < cell.x ? { axis: 'v', i: cell.x, j: cell.z, x: cell.x * CELL, z: (cell.z + 0.5) * CELL, nx: -1, nz: 0 }
        : n.z > cell.z ? { axis: 'h', i: cell.x, j: cell.z + 1, x: (cell.x + 0.5) * CELL, z: (cell.z + 1) * CELL, nx: 0, nz: 1 }
          : { axis: 'h', i: cell.x, j: cell.z, x: (cell.x + 0.5) * CELL, z: cell.z * CELL, nx: 0, nz: -1 }
    const centre = cellCenter(cell.x, cell.z)
    // the car is parked broadside to the door, pushed to the back of the room:
    // its length runs along the door's tangent, its flank faces whoever walks in
    const tx = -door.nz, tz = door.nx
    const car = {
      x: centre.x - door.nx * 0.62,
      z: centre.z - door.nz * 0.62,
      rot: Math.atan2(tx, tz),
      len: 3.5, wid: 1.62, hgt: 1.42
    }
    return { cell, centre, door, car, tangent: { x: tx, z: tz } }
  })()

  return {
    W, H, CELL, WALL_H, rng, vWall, hWall, spawn, spawnWorld,
    rooms, roomTypeAtCell, classifyV, classifyH,
    hotspots: HOTSPOTS, inHotspot, crawls, crawlKeys, vistas,
    sludgePools, steamVents, breakerPanel, valve, exit, backDoor, carRoom,
    dist, reachableCells, junctions, neighborsOpen, cellCenter, baseGammaCenter
  }
}

export { generateLevel3 as generateLevel }
