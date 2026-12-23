// Seeded Level 0 maze generator (data only — meshes live in buildLevel0.js).
// Grid of cells; walls live on cell edges. Recursive-backtracker spanning
// tree, then braided (extra loops removed) so it feels like randomly
// segmented office space rather than a hedge maze. Landmarks are carved
// afterwards: the Manila Room (sealed, single crouch entrance), a Red Room
// cluster, a Blackout quadrant, arches, pillars and the flickering exit wall
// on a far dead end (per Wikidot: "Survive long enough to find a flickering
// wall to throw yourself through").

export function mulberry32(seed) {
  let a = seed >>> 0
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const CELL = 4
export const WALL_H = 3.0

export function generateLevel0(seed) {
  const W = 34, H = 34
  const rng = mulberry32(seed)
  const ri = (n) => (rng() * n) | 0
  const idx = (x, z) => z * W + x

  // vWall[xi][z] xi:0..W (vertical grid line), hWall[x][zi] zi:0..H
  const vWall = Array.from({ length: W + 1 }, () => new Array(H).fill(true))
  const hWall = Array.from({ length: W }, () => new Array(H + 1).fill(true))

  const spawn = { x: 2, z: 2 }
  // --- recursive backtracker ---
  const visited = new Uint8Array(W * H)
  const stack = [spawn]
  visited[idx(spawn.x, spawn.z)] = 1
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]]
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

  const wallsOf = (x, z) => {
    let n = 0
    if (vWall[x][z]) n++; if (vWall[x + 1][z]) n++
    if (hWall[x][z]) n++; if (hWall[x][z + 1]) n++
    return n
  }
  const passagesOf = (x, z) => 4 - wallsOf(x, z)
  function removeRandomWall(x, z) {
    // Interior walls only — never knock a hole in the outer perimeter.
    const opts = []
    if (x > 0 && vWall[x][z]) opts.push(() => vWall[x][z] = false)
    if (x + 1 < W && vWall[x + 1][z]) opts.push(() => vWall[x + 1][z] = false)
    if (z > 0 && hWall[x][z]) opts.push(() => hWall[x][z] = false)
    if (z + 1 < H && hWall[x][z + 1]) opts.push(() => hWall[x][z + 1] = false)
    if (opts.length) opts[ri(opts.length)]()
  }
  // braid: knock out extra walls so loops (office segments) form
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    if (wallsOf(x, z) >= 3 && rng() < 0.55) removeRandomWall(x, z)
  }
  // random extra openings for spacious, broken-up rooms
  for (let i = 0; i < W * H * 0.06; i++) {
    const x = ri(W), z = ri(H)
    if (wallsOf(x, z) >= 2) removeRandomWall(x, z)
  }

  const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z)

  // ---------- Manila Room (3 x 2 cells, sealed except crouch entrance) ----------
  let manila = null
  for (let tries = 0; tries < 400 && !manila; tries++) {
    const cx = 5 + ri(W - 10), cz = 5 + ri(H - 10)
    const rect = { x0: cx, z0: cz, x1: cx + 2, z1: cz + 1 }
    const dCenter = manhattan({ x: cx + 1, z: cz }, spawn)
    if (dCenter < 34 || dCenter > 58) continue
    manila = { ...rect, entranceCellX: cx + 1 } // south-middle cell
  }
  if (!manila) manila = { x0: 24, z0: 24, x1: 26, z1: 25, entranceCellX: 25 }
  // open interior
  for (let x = manila.x0 + 1; x <= manila.x1; x++) for (let z = manila.z0; z <= manila.z1; z++) vWall[x][z] = false
  for (let x = manila.x0; x <= manila.x1; x++) for (let z = manila.z0 + 1; z <= manila.z1; z++) hWall[x][z] = false
  // seal perimeter
  for (let z = manila.z0; z <= manila.z1; z++) { vWall[manila.x0][z] = true; vWall[manila.x1 + 1][z] = true }
  for (let x = manila.x0; x <= manila.x1; x++) { hWall[x][manila.z0] = true; hWall[x][manila.z1 + 1] = true }
  // the one entrance: south edge of the middle cell — blocked by a fallen
  // slab you must crouch under (Wikidot calls the room a rare safe respite).
  hWall[manila.entranceCellX][manila.z1 + 1] = false
  manila.entrance = {
    axis: 'h', // wall runs along X at z = (z1+1)*CELL
    x: (manila.entranceCellX + 0.5) * CELL,
    z: (manila.z1 + 1) * CELL
  }
  const inManilaRect = (x, z) => x >= manila.x0 && x <= manila.x1 && z >= manila.z0 && z <= manila.z1
  const nearManila = (x, z) => x >= manila.x0 - 1 && x <= manila.x1 + 1 && z >= manila.z0 - 1 && z <= manila.z1 + 1

  // ---------- Red Room cluster (2x2) ----------
  let redRect = null
  for (let tries = 0; tries < 300 && !redRect; tries++) {
    const cx = 3 + ri(W - 6), cz = 3 + ri(H - 6)
    const d = manhattan({ x: cx, z: cz }, spawn)
    if (d < 16 || d > 46) continue
    if (cx + 2 >= manila.x0 - 1 && cx <= manila.x1 + 1 && cz + 1 >= manila.z0 - 1 && cz <= manila.z1 + 1) continue
    redRect = { x0: cx, z0: cz, x1: cx + 1, z1: cz + 1 }
  }
  if (!redRect) redRect = { x0: W - 3, z0: 2, x1: W - 2, z1: 3 }
  const inRedRect = (x, z) => x >= redRect.x0 && x <= redRect.x1 && z >= redRect.z0 && z <= redRect.z1

  // ---------- Blackout quadrant ----------
  const bx = ri(2) ? W - 7 : 1, bz = ri(2) ? H - 7 : 1
  const blackoutRect = { x0: bx, z0: bz, x1: bx + 5, z1: bz + 5 }
  // Second blackout pocket somewhere mid-map (not on the Manila Room,
  // not on top of spawn) — Level 0 has whole stretches with no light.
  let blackoutRect2 = null
  for (let tries = 0; tries < 200 && !blackoutRect2; tries++) {
    const cx = 2 + ri(W - 9), cz = 2 + ri(H - 9)
    const rect = { x0: cx, z0: cz, x1: cx + 4, z1: cz + 4 }
    if (manhattan({ x: cx + 2, z: cz + 2 }, spawn) < 16) continue
    const overlapsManila = cx + 5 >= manila.x0 && cx <= manila.x1 && cz + 5 >= manila.z0 && cz <= manila.z1
    const overlapsFirst = cx + 5 >= blackoutRect.x0 && cx <= blackoutRect.x1 && cz + 5 >= blackoutRect.z0 && cz <= blackoutRect.z1
    if (overlapsManila || overlapsFirst) continue
    blackoutRect2 = rect
  }
  if (!blackoutRect2) blackoutRect2 = { x0: W - 8, z0: H - 8, x1: W - 4, z1: H - 4 }
  const inRect = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1
  const inBlackout = (x, z) => inRect(blackoutRect, x, z) || inRect(blackoutRect2, x, z)

  // ---------- reachability (BFS from spawn over passages) ----------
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
        if (d[ni] < 0) { d[ni] = d[idx(x, z)] + 1; q.push(ni) }
      }
    }
    return d
  }
  let dist = computeDist()
  // Connectivity repair: sealing the Manila Room can orphan the cell south
  // of its crouch entrance (that cell's only spanning-tree link may have
  // run through the room). If any Manila cell is unreachable, carve one
  // wall between the reachable region and an adjacent unreachable region
  // (never through the Manila perimeter itself) and recompute.
  for (let guard = 0; guard < 64 && dist[idx(manila.x0, manila.z0)] < 0; guard++) {
    let carved = false
    outer: for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      if (dist[idx(x, z)] < 0 || inManilaRect(x, z)) continue
      for (const [dx, dz] of dirs) {
        const nx = x + dx, nz = z + dz
        if (nx < 0 || nx >= W || nz < 0 || nz >= H) continue
        if (dist[idx(nx, nz)] >= 0 || inManilaRect(nx, nz)) continue
        carve({ x, z }, { x: nx, z: nz })
        carved = true
        break outer
      }
    }
    if (!carved) break
    dist = computeDist()
  }
  const reachableCells = []
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) if (dist[idx(x, z)] >= 0) reachableCells.push({ x, z })

  // ---------- Exit: a present wall of a far dead-end cell ----------
  let exit = null
  const deadEnds = reachableCells.filter((c) =>
    passagesOf(c.x, c.z) === 1 && !nearManila(c.x, c.z) &&
    dist[idx(c.x, c.z)] >= 24 && dist[idx(c.x, c.z)] <= 54)
  const pool = (deadEnds.length ? deadEnds : reachableCells.filter((c) => dist[idx(c.x, c.z)] >= 26 && !nearManila(c.x, c.z)))
  if (pool.length) {
    const cell = pool[ri(pool.length)]
    const opts = []
    if (vWall[cell.x][cell.z]) opts.push({ kind: 'v', i: cell.x, j: cell.z, cellSide: 1 })     // wall west of cell
    if (vWall[cell.x + 1][cell.z]) opts.push({ kind: 'v', i: cell.x + 1, j: cell.z, cellSide: -1 })
    if (hWall[cell.x][cell.z]) opts.push({ kind: 'h', i: cell.x, j: cell.z, cellSide: 1 })     // wall north of cell
    if (hWall[cell.x][cell.z + 1]) opts.push({ kind: 'h', i: cell.x, j: cell.z + 1, cellSide: -1 })
    const pick = opts[ri(opts.length)]
    const along = pick.j * CELL
    exit = {
      ...pick, cell,
      line: pick.i * CELL, alongStart: along, alongEnd: along + CELL,
      // world centre of the segment
      cx: pick.kind === 'v' ? pick.i * CELL : along + CELL / 2,
      cz: pick.kind === 'h' ? pick.i * CELL : along + CELL / 2,
      dist: dist[idx(cell.x, cell.z)]
    }
  }

  // ---------- Arches: freestanding dividers across open cells ----------
  const arches = []
  const archCandidates = reachableCells.filter((c) =>
    passagesOf(c.x, c.z) >= 3 && manhattan(c, spawn) > 4 && !nearManila(c.x, c.z) &&
    !(exit && exit.cell.x === c.x && exit.cell.z === c.z))
  for (let i = 0; i < 5 && archCandidates.length; i++) {
    const c = archCandidates.splice(ri(archCandidates.length), 1)[0]
    arches.push({ x: c.x, z: c.z, alongX: rng() < 0.5 })
  }

  // ---------- Pillars ----------
  const pillars = []
  for (const c of reachableCells) {
    if (manhattan(c, spawn) <= 2 || inManilaRect(c.x, c.z)) continue
    if (exit && exit.cell.x === c.x && exit.cell.z === c.z) continue
    if (rng() < 0.15) pillars.push({ x: c.x, z: c.z, jx: (rng() - 0.5) * 1.4, jz: (rng() - 0.5) * 1.4 })
  }

  // ---------- classification helpers for the builder ----------
  const classifyV = (xi, z) => { // vertical wall segment at grid line xi, row z
    const west = { x: xi - 1, z }, east = { x: xi, z }
    if ((inManilaRect(west.x, west.z) || inManilaRect(east.x, east.z)) &&
        (xi === manila.x0 || xi === manila.x1 + 1)) return 'manila'
    if (inRedRect(west.x, west.z) || inRedRect(east.x, east.z)) return 'red'
    return 'wall'
  }
  const classifyH = (x, zi) => {
    const north = { x, z: zi - 1 }, south = { x, z: zi }
    if ((inManilaRect(north.x, north.z) || inManilaRect(south.x, south.z)) &&
        (zi === manila.z0 || zi === manila.z1 + 1)) return 'manila'
    if (inRedRect(north.x, north.z) || inRedRect(south.x, south.z)) return 'red'
    return 'wall'
  }

  const spawnOpen = neighborsOpen(spawn.x, spawn.z)
  const spawnWorld = {
    x: (spawn.x + 0.5) * CELL, z: (spawn.z + 0.5) * CELL,
    yaw: -Math.PI / 2, // facing +X; builder/main may rotate toward an opening
    openDirs: spawnOpen.map((n) => ({ x: n.x - spawn.x, z: n.z - spawn.z }))
  }
  // face the first opening that is not a boundary-hugging dead end
  if (spawnWorld.openDirs.length) {
    const d = spawnWorld.openDirs[0]
    spawnWorld.yaw = Math.atan2(-d.x, -d.z) // camera forward = (-sin yaw, -cos yaw) => solve below in main if needed
    // forward(yaw) = (-sinYaw, -cosYaw) in xz; want = (d.x, d.z): sinYaw=-d.x, cosYaw=-d.z
    spawnWorld.yaw = Math.atan2(-d.x, -d.z)
  }

  return {
    W, H, CELL, WALL_H, rng, vWall, hWall, spawn, spawnWorld,
    manila, redRect, blackoutRect, blackoutRect2, exit, arches, pillars,
    dist, reachableCells, classifyV, classifyH,
    inManilaRect, inRedRect, inBlackout,
    cellCenter: (x, z) => ({ x: (x + 0.5) * CELL, z: (z + 0.5) * CELL })
  }
}

export { generateLevel0 as generateLevel }
