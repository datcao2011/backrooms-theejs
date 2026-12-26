// Level 6 — "Lights Out" (Backrooms Wikidot, CC BY-SA 3.0).
//
// "A series of tight, cold, smooth concrete hallways in total darkness. No
// light permeates here — flashlights and lamps brought in simply do not
// function. It is eerily silent, like a soundproof room." The danger is not an
// entity: it is the isolation, the paranoia and the auditory hallucinations
// (scuttling, breathing, whispering). One outpost, "The World's Quietest
// Room", is a lone figure beside the only light switch — the note left there
// says not to flip it. The exit is a stairwell found by following the faint
// sound of water.
//
// Generation is a small, tight 9 × 9 cell maze (3.3 m corridors): a recursive
// backtracker, braided just enough to leave the arrival, the exit, the quiet
// room and two whisper dead-ends as true dead ends. Seeded per run, so the
// route between the spawn and the stairwell is different every seed.

import { mulberry32 } from './level0.js'

export const COLS = 9
export const ROWS = 9
export const CELL = 3.3
export const WALL_H = 3.05
export const HALF_T = 0.12 // wall half-thickness (0.24 m)

const idx = (x, z) => z * COLS + x

export function generateLevel6(seed) {
  const rng = mulberry32(((seed >>> 0) ^ 0x6c3673a1) >>> 0)

  // vWall[x][z] = wall on vertical grid line x, cell row z (x 0..COLS)
  // hWall[x][z] = wall on horizontal grid line z, cell column x (z 0..ROWS)
  const vWall = Array.from({ length: COLS + 1 }, () => new Array(ROWS).fill(true))
  const hWall = Array.from({ length: COLS }, () => new Array(ROWS + 1).fill(true))

  const openV = (x, z) => { vWall[x][z] = false }
  const openH = (x, z) => { hWall[x][z] = false }
  const carve = (x1, z1, x2, z2) => {
    const dx = x2 - x1, dz = z2 - z1
    if (dx === 1) openV(x1 + 1, z1)
    else if (dx === -1) openV(x1, z1)
    else if (dz === 1) openH(x1, z1 + 1)
    else if (dz === -1) openH(x1, z1)
  }
  const degree = (x, z) => {
    let d = 0
    if (x > 0 && !vWall[x][z]) d++
    if (x < COLS - 1 && !vWall[x + 1][z]) d++
    if (z > 0 && !hWall[x][z]) d++
    if (z < ROWS - 1 && !hWall[x][z + 1]) d++
    return d
  }
  const openDirs = (x, z) => {
    const out = []
    if (x > 0 && !vWall[x][z]) out.push({ dx: -1, dz: 0 })
    if (x < COLS - 1 && !vWall[x + 1][z]) out.push({ dx: 1, dz: 0 })
    if (z > 0 && !hWall[x][z]) out.push({ dx: 0, dz: -1 })
    if (z < ROWS - 1 && !hWall[x][z + 1]) out.push({ dx: 0, dz: 1 })
    return out
  }
  const bfs = (sx, sz) => {
    const dist = new Int32Array(COLS * ROWS).fill(-1)
    const q = [idx(sx, sz)]
    dist[q[0]] = 0
    for (let qi = 0; qi < q.length; qi++) {
      const c = q[qi], x = c % COLS, z = (c / COLS) | 0
      for (const d of openDirs(x, z)) {
        const n = idx(x + d.dx, z + d.dz)
        if (dist[n] === -1) { dist[n] = dist[c] + 1; q.push(n) }
      }
    }
    return dist
  }

  // ---- 1. recursive backtracker ----
  const visited = new Uint8Array(COLS * ROWS)
  const stack = [[0, 0]]
  visited[0] = 1
  while (stack.length) {
    const [cx, cz] = stack[stack.length - 1]
    const opts = []
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, nz = cz + dz
      if (nx < 0 || nz < 0 || nx >= COLS || nz >= ROWS) continue
      if (visited[idx(nx, nz)]) continue
      opts.push([nx, nz])
    }
    if (!opts.length) { stack.pop(); continue }
    const [nx, nz] = opts[Math.floor(rng() * opts.length)]
    carve(cx, cz, nx, nz)
    visited[idx(nx, nz)] = 1
    stack.push([nx, nz])
  }

  const spawnCell = { x: 0, z: 0 }
  const exitCell = { x: COLS - 1, z: ROWS - 1 }

  // ---- 2. pick protected dead ends (quiet room + two whisper traps) ----
  const deadEnds = []
  for (let z = 0; z < ROWS; z++) for (let x = 0; x < COLS; x++) {
    const i = idx(x, z)
    if ((x === 0 && z === 0) || (x === exitCell.x && z === exitCell.z)) continue
    if (degree(x, z) === 1) deadEnds.push({ x, z })
  }
  const spawnDist = bfs(spawnCell.x, spawnCell.z)
  const exitDist = bfs(exitCell.x, exitCell.z)

  // quiet room: a dead end a short walk from the arrival, so the outpost is
  // findable early but not the first thing beside the spawn
  let quietCell = null
  {
    const cands = deadEnds.filter((c) => spawnDist[idx(c.x, c.z)] >= 4)
      .sort((a, b) => Math.abs(spawnDist[idx(a.x, a.z)] - 6) - Math.abs(spawnDist[idx(b.x, b.z)] - 6))
    const pool = cands.slice(0, Math.min(3, cands.length))
    quietCell = pool.length ? pool[Math.floor(rng() * pool.length)] : { x: deadEnds[0]?.x ?? 1, z: deadEnds[0]?.z ?? 0 }
  }
  // whisper dead-ends: further out (at least 4 cells from spawn) and at least
  // 4 cells apart from the quiet room, so the three markers are distinct places
  const qv = { x: quietCell.x, z: quietCell.z }
  const quietDist = (() => {
    // BFS from the quiet cell over the maze
    const q = [qx(qv)]
    const d = new Int32Array(COLS * ROWS).fill(-1); d[q[0]] = 0
    for (let qi = 0; qi < q.length; qi++) {
      const c = q[qi], x = c % COLS, z = (c / COLS) | 0
      for (const s of openDirs(x, z)) {
        const n = idx(x + s.dx, z + s.dz)
        if (d[n] === -1) { d[n] = d[c] + 1; q.push(n) }
      }
    }
    return d
  })()
  function qx(c) { return idx(c.x, c.z) }

  const whisperCells = []
  {
    const cands = deadEnds.filter((c) => !(c.x === qv.x && c.z === qv.z) &&
      spawnDist[idx(c.x, c.z)] >= 4 && quietDist[idx(c.x, c.z)] >= 4)
      .sort((a, b) => exitDist[idx(a.x, a.z)] - exitDist[idx(b.x, b.z)])
    for (const c of cands) { if (whisperCells.length >= 2) break; whisperCells.push({ x: c.x, z: c.z }) }
    if (whisperCells.length < 2) {
      for (const c of deadEnds) {
        if (whisperCells.length >= 2) break
        if (c.x === qv.x && c.z === qv.z) continue
        if (whisperCells.some((w) => w.x === c.x && w.z === c.z)) continue
        whisperCells.push({ x: c.x, z: c.z })
      }
    }
    while (whisperCells.length < 2) whisperCells.push({ x: COLS - 2 - whisperCells.length, z: ROWS - 2 })
  }

  // ---- 3. light braid: open a few more dead ends into loops (never the four
  // protected ones), keeping the level a maze rather than a hall of rooms ----
  const protectedCells = new Set([idx(0, 0), idx(exitCell.x, exitCell.z), idx(qv.x, qv.z),
    ...whisperCells.map((c) => idx(c.x, c.z))])
  for (let z = 0; z < ROWS; z++) for (let x = 0; x < COLS; x++) {
    const i = idx(x, z)
    if (protectedCells.has(i) || degree(x, z) !== 1) continue
    if (rng() < 0.42) continue // leave some natural dead ends too
    const options = []
    const check = (dx, dz) => {
      const nx = x + dx, nz = z + dz
      if (nx < 0 || nz < 0 || nx >= COLS || nz >= ROWS) return
      if (dx === 1 && vWall[x + 1][z]) options.push([nx, nz])
      else if (dx === -1 && vWall[x][z]) options.push([nx, nz])
      else if (dz === 1 && hWall[x][z + 1]) options.push([nx, nz])
      else if (dz === -1 && hWall[x][z]) options.push([nx, nz])
    }
    check(1, 0); check(-1, 0); check(0, 1); check(0, -1)
    if (!options.length) continue
    const [nx, nz] = options[Math.floor(rng() * options.length)]
    carve(x, z, nx, nz)
  }

  // ---- spawn: stand in the middle of (0,0) looking down the open corridor ----
  const spawnDirs = openDirs(spawnCell.x, spawnCell.z)
  let spawnDir = spawnDirs[0] || { dx: 1, dz: 0 }
  if (spawnDirs.length > 1) spawnDir = spawnDirs[Math.floor(rng() * spawnDirs.length)]
  // camera forward for yaw: (-sin(yaw), -cos(yaw))
  const spawnYaw = spawnDir.dx === 1 ? -Math.PI / 2
    : spawnDir.dx === -1 ? Math.PI / 2
      : spawnDir.dz === 1 ? Math.PI : 0
  const spawn = { x: (spawnCell.x + 0.5) * CELL, z: (spawnCell.z + 0.5) * CELL }
  const spawnWorld = { x: spawn.x, z: spawn.z, yaw: spawnYaw }

  // ---- exit: a steel-framed stairwell doorway cut into the east wall of the
  // bottom-right cell, with a wet floor and a dripping pipe in front of it ----
  const exitZ = (exitCell.z + 0.5) * CELL
  const exitFaceX = COLS * CELL - HALF_T // inner face of the outer east wall
  const exitPos = { x: exitFaceX - 0.85, z: exitZ }
  const exitCross = {
    dirX: 1, dirZ: 0, perpX: 0, perpZ: 1,
    cx: exitFaceX - 2.3, cz: exitZ, half: 1.05, depth: 2.3, crossAt: 1.55
  }
  const exitPush = { x: 1, z: 0 }

  const cellCenter = (c) => ({ x: (c.x + 0.5) * CELL, z: (c.z + 0.5) * CELL })

  return {
    seed, COLS, ROWS, CELL, WALL_H, HALF_T,
    W: COLS, H: ROWS, // aliases the shared helpers look for
    vWall, hWall, degree, openDirs, bfs,
    spawn, spawnWorld, spawnCell,
    exitCell, exitZ, exitFaceX, exitPos, exitCross, exitPush,
    quietCell: { x: qv.x, z: qv.z },
    whisperCells: whisperCells.map((c) => ({ x: c.x, z: c.z })),
    whisperPos: whisperCells.map(cellCenter),
    distSpawn: spawnDist, distExit: exitDist,
    cellCenter
  }
}

export { generateLevel6 as generateLevel }
