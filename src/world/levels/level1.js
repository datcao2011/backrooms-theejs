// Seeded Level 1 "Habitable Zone" generator (data only — meshes in buildLevel1.js).
// Wikidot: an endless chimera between an underground parking lot and an
// abandoned warehouse. Wide non-Euclidean halls with concrete pillars,
// partitioned into sectors (Aquila grey / Gild amber, most crates / Gothic
// arches), three sealed corridor complexes (the safe zone — green EXIT doors,
// entities rarely wander there), M.E.G. cloth landmarks, and the canonical
// smooth exit: a throat where "pipes and dials gradually appear" — walk far
// enough and you cross into Level 2, the Abandoned Utility Halls.

import { mulberry32 } from './level0.js'

export const CELL = 5
export const WALL_H = 3.4

const SECTORS = {
  aquila: { name: 'AQUILA', tint: 0xffffff, light: 0xdfe8ff },
  gild: { name: 'GILD', tint: 0xd8b98a, light: 0xffd9a0 },
  gothic: { name: 'GOTHIC', tint: 0xb9b3c9, light: 0xcfd8ff }
}

export function generateLevel1(seed) {
  const W = 32, H = 32
  const rng = mulberry32(seed)
  const ri = (n) => (rng() * n) | 0
  const idx = (x, z) => z * W + x

  const vWall = Array.from({ length: W + 1 }, () => new Array(H).fill(true))
  const hWall = Array.from({ length: W }, () => new Array(H + 1).fill(true))

  const spawn = { x: 2, z: 2 }
  const sectorAt = (x, z) => (x < W / 2 ? 'aquila' : (z < H / 2 ? 'gild' : 'gothic'))

  // ---------- spanning tree ----------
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
  function removeRandomWall(x, z) {
    const opts = []
    if (x > 0 && vWall[x][z]) opts.push(() => vWall[x][z] = false)
    if (x + 1 < W && vWall[x + 1][z]) opts.push(() => vWall[x + 1][z] = false)
    if (z > 0 && hWall[x][z]) opts.push(() => hWall[x][z] = false)
    if (z + 1 < H && hWall[x][z + 1]) opts.push(() => hWall[x][z + 1] = false)
    if (opts.length) opts[ri(opts.length)]()
  }
  // halls: braid aggressively — wide open warehouse floor, not a hedge maze
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    if (wallsOf(x, z) >= 3 && rng() < 0.9) removeRandomWall(x, z)
  }
  for (let i = 0; i < W * H * 0.55; i++) {
    const x = ri(W), z = ri(H)
    if (wallsOf(x, z) >= 2) removeRandomWall(x, z)
  }

  // ---------- corridor complexes (3 sealed safe zones, one per sector) ----------
  const corridors = []
  const roomTypes = ['office', 'rubber', 'infirmary', 'paintings']
  function buildCorridor(cx, cz, cw, ch, tag) {
    const rect = { x0: cx, z0: cz, x1: cx + cw - 1, z1: cz + ch - 1 }
    // re-seal perimeter (braid may have opened it)
    for (let z = rect.z0; z <= rect.z1; z++) { vWall[rect.x0][z] = true; vWall[rect.x1 + 1][z] = true }
    for (let x = rect.x0; x <= rect.x1; x++) { hWall[x][rect.z0] = true; hWall[x][rect.z1 + 1] = true }
    // re-tighten the interior: re-add interior walls, then thin maze + rooms
    for (let z = rect.z0; z <= rect.z1; z++) for (let x = rect.x0; x <= rect.x1 - 1; x++) vWall[x + 1][z] = true
    for (let z = rect.z0; z <= rect.z1 - 1; z++) for (let x = rect.x0; x <= rect.x1; x++) hWall[x][z + 1] = true
    const seen = new Set()
    const s2 = { x: cx + ri(cw), z: cz + ri(ch) }
    const st2 = [s2]; seen.add(idx(s2.x, s2.z))
    while (st2.length) {
      const cur = st2[st2.length - 1]
      const options = dirs
        .map(([dx, dz]) => ({ x: cur.x + dx, z: cur.z + dz }))
        .filter((n) => n.x >= rect.x0 && n.x <= rect.x1 && n.z >= rect.z0 && n.z <= rect.z1 && !seen.has(idx(n.x, n.z)))
      if (!options.length) { st2.pop(); continue }
      const next = options[ri(options.length)]
      carve(cur, next); seen.add(idx(next.x, next.z)); st2.push(next)
    }
    // a little braiding inside too
    for (let i = 0; i < cw * ch * 0.25; i++) {
      const x = rect.x0 + ri(cw), z = rect.z0 + ri(ch)
      if (x > rect.x0 && vWall[x][z]) vWall[x][z] = false
      else if (z > rect.z0 && hWall[x][z]) hWall[x][z] = false
    }
    // purposeless rooms: merge 2 cells, label a type
    const rooms = []
    const types = [...roomTypes].sort(() => rng() - 0.5)
    for (let r = 0; r < 2 && (r * 2 + 2) <= cw * ch; r++) {
      const ax = rect.x0 + ri(Math.max(1, cw - 1)), az = rect.z0 + ri(ch)
      const bx = Math.min(rect.x1, ax + 1), bz = az
      if (bx === ax) continue
      if (bx > rect.x0 && vWall[bx][bz]) vWall[bx][bz] = false
      rooms.push({ cells: [{ x: ax, z: az }, { x: bx, z: bz }], type: types[r % types.length] })
    }
    corridors.push({ ...rect, tag, rooms, doors: [] })
    return corridors[corridors.length - 1]
  }
  buildCorridor(6, 3, 5, 4, 'aquila')
  buildCorridor(21, 4, 5, 4, 'gild')
  buildCorridor(23, 24, 5, 4, 'gothic')

  // corridor doors: gaps in the perimeter facing reachable halls
  const inCorridorCell = (x, z) => corridors.some((c) => x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1)
  function addDoors(cor) {
    const sides = ['N', 'S', 'W', 'E'].sort(() => rng() - 0.5).slice(0, 2)
    for (const side of sides) {
      const options = []
      if (side === 'N') for (let x = cor.x0; x <= cor.x1; x++) if (!inCorridorCell(x, cor.z0 - 1) && cor.z0 > 0) options.push({ x, z: cor.z0 })
      if (side === 'S') for (let x = cor.x0; x <= cor.x1; x++) if (!inCorridorCell(x, cor.z1 + 1) && cor.z1 + 1 < H) options.push({ x, z: cor.z1 + 1 })
      if (side === 'W') for (let z = cor.z0; z <= cor.z1; z++) if (!inCorridorCell(cor.x0 - 1, z) && cor.x0 > 0) options.push({ x: cor.x0, z })
      if (side === 'E') for (let z = cor.z0; z <= cor.z1; z++) if (!inCorridorCell(cor.x1 + 1, z) && cor.x1 + 1 < W) options.push({ x: cor.x1 + 1, z })
      if (!options.length) continue
      const pick = options[ri(options.length)]
      if (side === 'N') { hWall[pick.x][pick.z] = false; cor.doors.push({ axis: 'h', x: (pick.x + 0.5) * CELL, z: pick.z * CELL, nx: 0, nz: -1 }) }
      else if (side === 'S') { hWall[pick.x][pick.z] = false; cor.doors.push({ axis: 'h', x: (pick.x + 0.5) * CELL, z: pick.z * CELL, nx: 0, nz: 1 }) }
      else if (side === 'W') { vWall[pick.x][pick.z] = false; cor.doors.push({ axis: 'v', x: pick.x * CELL, z: (pick.z + 0.5) * CELL, nx: -1, nz: 0 }) }
      else { vWall[pick.x][pick.z] = false; cor.doors.push({ axis: 'v', x: pick.x * CELL, z: (pick.z + 0.5) * CELL, nx: 1, nz: 0 }) }
    }
  }
  corridors.forEach(addDoors)

  // ---------- reachability ----------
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
  // repair: corridor sealing may orphan a cell — carve toward the reachable region
  for (let guard = 0; guard < 64 && dist.some((v) => v < 0); guard++) {
    let carved = false
    outer: for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      if (dist[idx(x, z)] >= 0 || inCorridorCell(x, z)) continue
      for (const [dx, dz] of dirs) {
        const nx = x + dx, nz = z + dz
        if (nx < 0 || nx >= W || nz < 0 || nz >= H) continue
        if (dist[idx(nx, nz)] < 0 || inCorridorCell(nx, nz)) continue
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

  // ---------- exit throat: farthest perimeter dead-end, pipes & dials outside ----------
  const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z)
  let exit = null
  const perimeterCells = reachableCells
    .filter((c) => c.x === 0 || c.z === 0 || c.x === W - 1 || c.z === H - 1)
    .filter((c) => !inCorridorCell(c.x, c.z) && manhattan(c, spawn) > 30)
    .sort((a, b) => dist[idx(b.x, b.z)] - dist[idx(a.x, a.z)])
  const exitCell = perimeterCells[0] || reachableCells[reachableCells.length - 1]
  {
    // open the outer wall of that cell onto the throat (built outside the grid)
    const sides = []
    if (exitCell.x === 0) sides.push({ axis: 'v', i: 0, j: exitCell.z, nx: -1, nz: 0 })
    if (exitCell.x === W - 1) sides.push({ axis: 'v', i: W, j: exitCell.z, nx: 1, nz: 0 })
    if (exitCell.z === 0) sides.push({ axis: 'h', i: exitCell.x, j: 0, nx: 0, nz: -1 })
    if (exitCell.z === H - 1) sides.push({ axis: 'h', i: exitCell.x, j: H, nx: 0, nz: 1 })
    const pick = sides[0] || { axis: 'v', i: W, j: exitCell.z, nx: 1, nz: 0 }
    if (pick.axis === 'v') vWall[pick.i][pick.j] = false
    else hWall[pick.i][pick.j] = false
    // throat geometry lives just outside the grid; builder consumes this
    exit = {
      cell: exitCell, ...pick,
      line: (pick.axis === 'v' ? pick.i : pick.j) * CELL,
      along: (pick.axis === 'v' ? pick.j : pick.i) * CELL,
      depth: CELL * 2.2, width: CELL * 0.9,
      cx: pick.axis === 'v' ? pick.i * CELL : (pick.i + 0.5) * CELL,
      cz: pick.axis === 'h' ? pick.j * CELL : (pick.j + 0.5) * CELL
    }
  }

  // ---------- the car dump: Aquila keeps its parking-lot heritage ----------
  // A fenced-feeling corner of dead, rusted vehicles — the wiki's
  // "underground parking lot" half of the chimera, made literal.
  const carLot = { x0: 2, z0: 23, x1: Math.min(8, W - 2), z1: Math.min(28, H - 2) }
  const inCarLot = (x, z) => x >= carLot.x0 && x <= carLot.x1 && z >= carLot.z0 && z <= carLot.z1
  const carSpots = []
  {
    const lotCells = reachableCells.filter((c) => inCarLot(c.x, c.z) && !inCorridorCell(c.x, c.z))
      .sort(() => rng() - 0.5)
    for (let i = 0; i < Math.min(10, lotCells.length); i++) {
      const c = lotCells[i]
      const wx = (c.x + 0.5) * CELL + (rng() - 0.5) * 1.7
      const wz = (c.z + 0.5) * CELL + (rng() - 0.5) * 1.7
      // keep an aisle: no two wrecks nose-to-tail closer than ~4.3 m
      if (carSpots.some((s) => Math.hypot(s.x - wx, s.z - wz) < 4.3)) continue
      carSpots.push({
        x: wx, z: wz,
        rot: rng() < 0.55 ? (rng() - 0.5) * 0.55 : Math.PI / 2 + (rng() - 0.5) * 0.55,
        burnt: rng() < 0.28,
        tilt: (rng() - 0.5) * 0.07,
        sink: 0.02 + rng() * 0.09,
        missingWheel: rng() < 0.4
      })
    }
  }

  // ---------- pillars (warehouse grid; Gothic gets round ones) ----------
  const pillars = []
  for (const c of reachableCells) {
    if (manhattan(c, spawn) <= 2 || inCorridorCell(c.x, c.z) || inCarLot(c.x, c.z)) continue
    if (exit && c.x === exit.cell.x && c.z === exit.cell.z) continue
    if (rng() < 0.34) pillars.push({ x: c.x, z: c.z, jx: (rng() - 0.5) * 1.2, jz: (rng() - 0.5) * 1.2, round: sectorAt(c.x, c.z) === 'gothic' })
  }

  // ---------- arches: Gothic Sector's curved structure ----------
  const arches = []
  const gothicCells = reachableCells.filter((c) => sectorAt(c.x, c.z) === 'gothic' && !inCorridorCell(c.x, c.z) && !inCarLot(c.x, c.z) && manhattan(c, spawn) > 10 &&
    !(exit && c.x === exit.cell.x && c.z === exit.cell.z))
  for (let i = 0; i < 4 && gothicCells.length; i++) {
    const c = gothicCells.splice(ri(gothicCells.length), 1)[0]
    arches.push({ x: c.x, z: c.z, alongX: rng() < 0.5 })
  }

  // ---------- crates: Gild hosts the most, never inside corridors ----------
  const crates = []
  const usedCells = []
  const hallCells = reachableCells.filter((c) => !inCorridorCell(c.x, c.z) && !inCarLot(c.x, c.z) && manhattan(c, spawn) > 3 &&
    !(exit && c.x === exit.cell.x && c.z === exit.cell.z))
  function crateAt(minDist, sectorBias) {
    for (let t = 0; t < 60; t++) {
      const pool = sectorBias ? hallCells.filter((c) => sectorAt(c.x, c.z) === sectorBias) : hallCells
      if (!pool.length) return null
      const c = pool[ri(pool.length)]
      if (dist[idx(c.x, c.z)] < minDist) continue
      if (usedCells.some((u) => Math.abs(u.x - c.x) + Math.abs(u.z - c.z) < 2)) continue
      usedCells.push(c)
      return { x: c.x, z: c.z, ox: (rng() - 0.5) * 1.6, oz: (rng() - 0.5) * 1.6, rot: rng() * Math.PI * 2, stacked: rng() < 0.3 }
    }
    return null
  }
  for (let i = 0; i < 7; i++) { const p = crateAt(4, 'gild'); if (p) crates.push(p) }
  for (let i = 0; i < 4; i++) { const p = crateAt(5, 'aquila'); if (p) crates.push(p) }
  for (let i = 0; i < 3; i++) { const p = crateAt(6, 'gothic'); if (p) crates.push(p) }
  // shelf racks (Gild backrooms-of-a-retail-store look)
  const shelfSpots = []
  for (let i = 0; i < 3; i++) {
    const c = hallCells.filter((cc) => sectorAt(cc.x, cc.z) === 'gild' && dist[idx(cc.x, cc.z)] > 6 &&
      !usedCells.some((u) => Math.abs(u.x - cc.x) + Math.abs(u.z - cc.z) < 3))
    if (!c.length) break
    const pick = c[ri(c.length)]
    usedCells.push(pick)
    shelfSpots.push({ x: pick.x, z: pick.z, rot: rng() < 0.5 ? 0 : Math.PI / 2 })
    crates.push({ x: pick.x, z: pick.z, ox: 0, oz: 0, rot: rng() * Math.PI, onShelf: true, shelf: shelfSpots.length - 1 })
    crates.push({ x: pick.x, z: pick.z, ox: 0.4, oz: 0.3, rot: rng() * Math.PI, onShelf: true, shelf: shelfSpots.length - 1, stacked: true })
  }

  // ---------- M.E.G. landmarks: cloth + almond water + note near corridor doors ----------
  const landmarks = []
  for (const cor of corridors) {
    const d = cor.doors[0]
    if (!d) continue
    const lx = d.x + d.nx * 2.2 + (d.nx === 0 ? (rng() - 0.5) * 1.4 : 0)
    const lz = d.z + d.nz * 2.2 + (d.nz === 0 ? (rng() - 0.5) * 1.4 : 0)
    landmarks.push({ x: lx, z: lz, noteId: `meg-${cor.tag}` })
  }

  // ---------- spawn: the off-colour arrival room ----------
  const spawnWorld = {
    x: (spawn.x + 0.5) * CELL, z: (spawn.z + 0.5) * CELL, yaw: 0
  }
  const spOpen = neighborsOpen(spawn.x, spawn.z)
  if (spOpen.length) {
    const d = spOpen[0]
    spawnWorld.yaw = Math.atan2(-d.x, -d.z)
  }

  // ---------- classification for the builder ----------
  const inCorridorRect = (x, z) => inCorridorCell(x, z)
  const corridorTagAt = (x, z) => {
    for (const c of corridors) if (x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1) return c.tag
    return null
  }
  const classifyV = (xi, z) => {
    const west = { x: xi - 1, z }, east = { x: xi, z }
    const tw = corridorTagAt(west.x, west.z), te = corridorTagAt(east.x, east.z)
    if (tw || te) return 'corridor'
    return sectorAt(west.x, west.z)
  }
  const classifyH = (x, zi) => {
    const north = { x, z: zi - 1 }, south = { x, z: zi }
    const tn = corridorTagAt(north.x, north.z), ts = corridorTagAt(south.x, south.z)
    if (tn || ts) return 'corridor'
    return sectorAt(north.x, north.z)
  }

  // ---------- ceiling pipe runs (denser toward the exit = Level 2 direction) ----------
  const pipeRuns = []
  for (let z = 1; z < H - 1; z += 3) {
    const density = 0.4 + 0.5 * (exitCell.z >= H / 2 ? z / H : 1 - z / H)
    if (rng() < density) pipeRuns.push({ axis: 'x', z: z * CELL + (rng() - 0.5) * 2, y: WALL_H - 0.42 - rng() * 0.3, r: 0.09 + rng() * 0.13 })
  }
  for (let x = 2; x < W - 1; x += 4) {
    if (rng() < 0.35) pipeRuns.push({ axis: 'z', x: x * CELL + (rng() - 0.5) * 2, y: WALL_H - 0.5 - rng() * 0.25, r: 0.08 + rng() * 0.1 })
  }

  return {
    W, H, CELL, WALL_H, rng, vWall, hWall, spawn, spawnWorld,
    sectors: SECTORS, sectorAt, corridors, inCorridorRect, corridorTagAt,
    pillars, arches, crates, shelfSpots, landmarks, exit, pipeRuns,
    carLot, carSpots,
    dist, reachableCells, classifyV, classifyH,
    cellCenter: (x, z) => ({ x: (x + 0.5) * CELL, z: (z + 0.5) * CELL })
  }
}

export { generateLevel1 as generateLevel }
