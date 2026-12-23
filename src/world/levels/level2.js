// Seeded Level 2 "Abandoned Utility Halls" generator (data only — meshes in
// buildLevel2.js).
// Wikidot: "an infinite array of complex yet Euclidian maintenance tunnels"
// that "all contort at strictly 45 degree angles", hallway lengths rounding
// to multiples of 5 m. So instead of the square-cell mazes of Levels 0/1 this
// level is a planar GRAPH: nodes on a 10 m lattice, tunnels in 8 directions,
// octagonal rooms where a node is hollowed out. Lights are wired in series,
// so whole 3x3 sections ("circuits") are still trapped in a brownout, lit only
// by violet emergency lamps. The electric door to Level 3 needs all three
// dead circuits thrown back on.

import { mulberry32 } from './level0.js'

export const CELL = 10          // lattice spacing (m)
export const WALL_H = 2.9       // tunnel ceiling — low and claustrophobic
export const HALL_W = 2.4       // tunnel width
export const ROOM_R = 4.2       // octagon apothem of a hollowed-out node
export const ROOM_H = 4.4
export const DOOR_W = 1.0
export const DOOR_H = 2.1

const N = 9                     // lattice is N x N nodes
const HALF = HALL_W / 2
const DX = [1, 1, 0, -1, -1, -1, 0, 1]
const DZ = [0, 1, 1, 1, 0, -1, -1, -1]
const ang = (k) => k * Math.PI / 4
const UX = DX.map((_, k) => Math.cos(ang(k)))
const UZ = DZ.map((_, k) => Math.sin(ang(k)))
export const CIRCUIT_TAGS = ['A', 'B', 'C']

const mod8 = (v) => ((v % 8) + 8) % 8
const sep = (a, b) => { const d = mod8(a - b); return Math.min(d, 8 - d) }

// Would this set of tunnel directions meet cleanly at one node? Hairpins (two
// tunnels 45° apart and nothing else) would mitre into a needle, so forbid them.
function anglesOk(ks) {
  if (ks.length < 2) return true
  const s = [...ks].sort((a, b) => a - b)
  for (let i = 0; i < s.length; i++) {
    const gap = i + 1 < s.length ? s[i + 1] - s[i] : s[0] + 8 - s[i]
    if (gap > 6) return false
  }
  return true
}

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az
  const l2 = dx * dx + dz * dz
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0
  return { d: Math.hypot(px - ax - dx * t, pz - az - dz * t), t }
}

export function generateLevel2(seed) {
  const rng = mulberry32(seed)
  // Layout constraints (enough dead ends, three brownout sections, a spot for
  // EL3A…) fail now and then; the rng stream just keeps rolling until one fits.
  for (let attempt = 0; attempt < 200; attempt++) {
    const plan = planLayout(rng)
    if (plan) return finishLevel(rng, plan)
  }
  throw new Error('Level 2: no valid layout')
}

// ============================ graph layout ============================
function planLayout(rng) {
  const ri = (n) => (rng() * n) | 0
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = ri(i + 1); [a[i], a[j]] = [a[j], a[i]] } return a }
  const nodes = []
  for (let gz = 0; gz < N; gz++) for (let gx = 0; gx < N; gx++) {
    nodes.push({
      id: nodes.length, gx, gz, x: (gx + 1) * CELL, z: (gz + 1) * CELL,
      edges: new Map(), used: false, locked: false, room: null,
      block: ((gx / 3) | 0) + 3 * ((gz / 3) | 0)
    })
  }
  const at = (gx, gz) => (gx < 0 || gz < 0 || gx >= N || gz >= N) ? null : nodes[gz * N + gx]
  const edges = []
  const crossed = new Set() // lattice squares already holding a diagonal
  const sqKey = (n, k) => `${Math.min(n.gx, n.gx + DX[k])},${Math.min(n.gz, n.gz + DZ[k])}`
  const ksOf = (n) => [...n.edges.keys()]
  function canLink(n, k, minSep) {
    const m = at(n.gx + DX[k], n.gz + DZ[k])
    if (!m || n.locked || m.locked || n.edges.has(k)) return null
    if (k % 2 && crossed.has(sqKey(n, k))) return null
    const a = ksOf(n), b = ksOf(m), back = mod8(k + 4)
    if (a.some((q) => sep(q, k) < minSep) || b.some((q) => sep(q, back) < minSep)) return null
    if (!anglesOk([...a, k]) || !anglesOk([...b, back])) return null
    return m
  }
  function link(n, k) {
    const m = at(n.gx + DX[k], n.gz + DZ[k])
    const e = { id: edges.length, a: n, b: m, k, dx: UX[k], dz: UZ[k], len: Math.hypot(m.x - n.x, m.z - n.z) }
    edges.push(e)
    n.edges.set(k, e); m.edges.set(mod8(k + 4), e)
    if (k % 2) crossed.add(sqKey(n, k))
    n.used = m.used = true
    return m
  }

  // ---------- spanning tree: long-ish straight runs, 90°+ joints ----------
  const root = at(ri(2) ? N - 1 - ri(2) : ri(2), ri(2) ? N - 1 - ri(2) : ri(2))
  root.used = true
  const stack = [{ n: root, k: -1 }]
  while (stack.length) {
    const i = rng() < 0.22 ? ri(stack.length) : stack.length - 1
    const cur = stack[i]
    const opts = []
    for (let k = 0; k < 8; k++) {
      const m = canLink(cur.n, k, 2)
      if (m && !m.used) { opts.push(k); if (k % 2) opts.push(k) } // lean on the 45°s
    }
    if (!opts.length) { stack.splice(i, 1); continue }
    const k = (opts.includes(cur.k) && rng() < 0.45) ? cur.k : opts[ri(opts.length)]
    const m = link(cur.n, k)
    if (cur.n === root) { root.locked = true; stack.splice(i, 1) }
    stack.push({ n: m, k })
  }
  // stragglers the 90° rule left behind get a tighter 45° fork — or stay rock
  for (const n of shuffle([...nodes])) {
    if (n.used) continue
    const opts = []
    for (let k = 0; k < 8; k++) { const m = canLink(n, k, 1); if (m && m.used) opts.push(k) }
    if (opts.length) link(n, opts[ri(opts.length)])
  }
  const live = nodes.filter((n) => n.used)
  if (live.length < N * N * 0.8) return null

  const distFrom = (src) => {
    const d = new Map([[src, 0]])
    const q = [src]
    while (q.length) {
      let bi = 0
      for (let i = 1; i < q.length; i++) if (d.get(q[i]) < d.get(q[bi])) bi = i
      const c = q.splice(bi, 1)[0]
      for (const e of c.edges.values()) {
        const m = e.a === c ? e.b : e.a
        const nd = d.get(c) + e.len
        if (nd < (d.get(m) ?? Infinity)) { if (!d.has(m)) q.push(m); d.set(m, nd) }
      }
    }
    return d
  }
  const isLeaf = (n) => n.edges.size === 1 && n !== root
  const euclid = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

  // ---------- exit: a far dead end, kept out of the loop-closing pass ----------
  let dist = distFrom(root)
  const exitNode = live.filter((n) => isLeaf(n) && euclid(n, root) > CELL * 5)
    .sort((a, b) => dist.get(b) - dist.get(a))[0]
  if (!exitNode) return null
  exitNode.locked = true

  // ---------- loops: braid the tree so chases have somewhere to go ----------
  const cand = []
  for (const n of live) for (let k = 0; k < 4; k++) cand.push([n, k])
  shuffle(cand)
  let loops = (live.length * 0.34) | 0
  let leaves = live.filter(isLeaf).length
  for (const [n, k] of cand) {
    if (loops <= 0) break
    const m = canLink(n, k, 1)
    if (!m || !m.used) continue
    const lost = (isLeaf(n) ? 1 : 0) + (isLeaf(m) ? 1 : 0)
    if (leaves - lost < 6) continue
    link(n, k)
    leaves -= lost; loops--
  }
  dist = distFrom(root)
  if (dist.get(exitNode) < CELL * 6) return null

  // ---------- rooms & circuits ----------
  const hops2 = (n, m) => Math.max(Math.abs(n.gx - m.gx), Math.abs(n.gz - m.gz)) >= 2
  const rooms = []
  const roomOk = (n) => n !== root && n !== exitNode && n.edges.size <= 5 && hops2(n, root) &&
    Math.max(Math.abs(n.gx - exitNode.gx), Math.abs(n.gz - exitNode.gz)) >= 2 && rooms.every((r) => hops2(n, r))
  const hollow = (n, type) => { n.room = { type }; rooms.push(n); return n }

  const el3aPool = live.filter((n) => roomOk(n) && n.edges.size >= 2 && n.edges.size <= 4 &&
    n.block !== root.block && n.block !== exitNode.block && dist.get(n) > 28 && dist.get(n) < 75)
  if (!el3aPool.length) return null
  const el3a = hollow(el3aPool[ri(el3aPool.length)], 'el3a')

  const blocks = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]
    .filter((b) => b !== root.block && b !== exitNode.block && b !== el3a.block))
  const circuits = []
  for (const b of blocks) {
    if (circuits.length >= 3) break
    const pool = shuffle(live.filter((n) => n.block === b && roomOk(n)))
    if (!pool.length || live.filter((n) => n.block === b).length < 6) continue
    circuits.push({ block: b, node: hollow(pool[0], 'breaker') })
  }
  if (circuits.length < 3) return null
  circuits.sort((a, b) => dist.get(a.node) - dist.get(b.node))
  circuits.forEach((c, i) => { c.tag = CIRCUIT_TAGS[i] })
  const brownBlocks = new Map(circuits.map((c) => [c.block, c]))

  const extra = shuffle(live.filter((n) => !brownBlocks.has(n.block)))
  for (const type of ['boiler', 'warehouse', 'boiler', 'warehouse']) {
    const n = extra.find((m) => !m.room && roomOk(m))
    if (n) hollow(n, type)
  }

  // ---------- dead ends: the way back, the Windows, stashes ----------
  const freeLeaves = shuffle(live.filter((n) => isLeaf(n) && n !== exitNode && !n.room))
  const backNode = freeLeaves.filter((n) => !brownBlocks.has(n.block))
    .sort((a, b) => dist.get(b) - dist.get(a))[0] || freeLeaves[0]
  if (!backNode) return null
  const rest = freeLeaves.filter((n) => n !== backNode)
  return {
    nodes: live, edges, root, exitNode, backNode, el3a, circuits, brownBlocks, dist, rooms,
    windowNodes: rest.slice(0, 2), stashNodes: rest.slice(2), ri, shuffle
  }
}

// ============================ geometry + dressing ============================
function finishLevel(rng, plan) {
  const { nodes, edges, root, exitNode, backNode, el3a, circuits, brownBlocks, dist, ri, shuffle } = plan
  const pick = (a) => a[ri(a.length)]
  const other = (e, n) => (e.a === n ? e.b : e.a)

  // ---------- all-pairs path lengths (entity navigation + wayfinding) ----------
  const nIdx = new Map(nodes.map((n, i) => [n, i]))
  const NN = nodes.length
  const D = Array.from({ length: NN }, () => new Float64Array(NN).fill(1e9))
  for (let i = 0; i < NN; i++) D[i][i] = 0
  for (const e of edges) { const i = nIdx.get(e.a), j = nIdx.get(e.b); D[i][j] = D[j][i] = e.len }
  for (let k = 0; k < NN; k++) for (let i = 0; i < NN; i++) {
    const ik = D[i][k]
    if (ik >= 1e9) continue
    for (let j = 0; j < NN; j++) if (ik + D[k][j] < D[i][j]) D[i][j] = ik + D[k][j]
  }
  const pathLen = (a, b) => D[nIdx.get(a)][nIdx.get(b)]
  const nextEdge = (from, to) => {
    let best = null, bd = Infinity
    for (const e of from.edges.values()) {
      const d = e.len + pathLen(other(e, from), to)
      if (d < bd) { bd = d; best = e }
    }
    return best
  }

  // ---------- colliders: capsule segments (45° walls can't be AABBs) ----------
  const colliders = []
  function addSeg(ax, az, bx, bz, r, extra = {}) {
    const c = {
      seg: { ax, az, bx, bz, r },
      minX: Math.min(ax, bx) - r, maxX: Math.max(ax, bx) + r,
      minZ: Math.min(az, bz) - r, maxZ: Math.max(az, bz) + r, ...extra
    }
    colliders.push(c)
    return c
  }
  const WR = 0.12
  // wall from a to b whose visible face looks along n
  const addWallSeg = (ax, az, bx, bz, nx, nz, inflate = 0) => addSeg(
    ax - nx * (WR - inflate), az - nz * (WR - inflate), bx - nx * (WR - inflate), bz - nz * (WR - inflate), WR)

  // ---------- corner solving ----------
  // side +1 = the +P side (P = direction rotated +90°), as seen leaving `n`
  function corner(n, k, side) {
    const px = -UZ[k], pz = UX[k]
    if (n.room) return { x: n.x + UX[k] * ROOM_R + px * side * HALF, z: n.z + UZ[k] * ROOM_R + pz * side * HALF }
    if (n.edges.size === 1) return { x: n.x - UX[k] * HALF + px * side * HALF, z: n.z - UZ[k] * HALF + pz * side * HALF }
    let gap = 8
    for (const q of n.edges.keys()) { if (q !== k) gap = Math.min(gap, mod8((q - k) * side)) }
    const g = gap * Math.PI / 4
    const th = ang(k) + side * g / 2
    const r = HALF / Math.sin(g / 2)
    return { x: n.x + Math.cos(th) * r, z: n.z + Math.sin(th) * r }
  }

  const walls = []     // {ax,az,bx,bz,nx,nz,y0,y1,brick}
  const ceilings = []  // {pts,y}
  const brickBlocks = new Set(shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 4))
  brickBlocks.delete(el3a.block)
  const nearestNode = (x, z) => {
    const gx = Math.max(0, Math.min(N - 1, Math.round(x / CELL) - 1))
    const gz = Math.max(0, Math.min(N - 1, Math.round(z / CELL) - 1))
    return ((gx / 3) | 0) + 3 * ((gz / 3) | 0)
  }
  const blockAt = nearestNode
  const wall = (ax, az, bx, bz, nx, nz, y0, y1, extra = {}) => walls.push({
    ax, az, bx, bz, nx, nz, y0, y1, brick: brickBlocks.has(blockAt((ax + bx) / 2, (az + bz) / 2)), ...extra
  })

  // ---------- rooms ----------
  const V = ROOM_R / Math.cos(Math.PI / 8)
  for (const n of nodes) {
    if (!n.room) continue
    n.room.closed = []
    const vert = (h) => ({ x: n.x + Math.cos(h * Math.PI / 4) * V, z: n.z + Math.sin(h * Math.PI / 4) * V })
    for (let k = 0; k < 8; k++) {
      const v0 = vert(k - 0.5), v1 = vert(k + 0.5)
      const nx = -UX[k], nz = -UZ[k]
      if (!n.edges.has(k)) {
        n.room.closed.push(k)
        wall(v0.x, v0.z, v1.x, v1.z, nx, nz, 0, ROOM_H)
        addWallSeg(v0.x, v0.z, v1.x, v1.z, nx, nz)
        continue
      }
      const m0 = corner(n, k, -1), m1 = corner(n, k, 1)
      wall(v0.x, v0.z, m0.x, m0.z, nx, nz, 0, ROOM_H)
      wall(m1.x, m1.z, v1.x, v1.z, nx, nz, 0, ROOM_H)
      wall(m0.x, m0.z, m1.x, m1.z, nx, nz, WALL_H, ROOM_H)
      addWallSeg(v0.x, v0.z, m0.x, m0.z, nx, nz)
      addWallSeg(m1.x, m1.z, v1.x, v1.z, nx, nz)
    }
    ceilings.push({ pts: [0, 1, 2, 3, 4, 5, 6, 7].map((k) => vert(k + 0.5)), y: ROOM_H })
  }

  // ---------- B.N.T.G. tramway: rails from the arrival tunnel to EL3A ----------
  const railEdges = new Set()
  const railNodes = [root]
  for (let c = root, guard = 0; c !== el3a && guard < 80; guard++) {
    const e = nextEdge(c, el3a)
    railEdges.add(e); c = other(e, c); railNodes.push(c)
  }
  const rails = (() => {
    const p = railNodes.map((n) => ({ x: n.x, z: n.z }))
    const shift = (from, to, d) => { const l = Math.hypot(to.x - from.x, to.z - from.z); return { x: from.x + (to.x - from.x) / l * d, z: from.z + (to.z - from.z) / l * d } }
    p[0] = shift(p[0], p[1], 3.2)
    p[p.length - 1] = shift(p[p.length - 1], p[p.length - 2], 1.1)
    return p
  })()

  // ---------- doors behind which there is actually room for a room ----------
  const closets = []
  const CLOSET = { w: 1.9, d: 1.7 }
  function hasRoomBehind(cx, cz, ox, oz, self) {
    const tx = -oz, tz = ox
    if (closets.some((c) => Math.hypot(c.x - cx, c.z - cz) < 4)) return false
    for (const [a, b] of [[-1, 0.15], [0, 0.15], [1, 0.15], [-1, 1], [0, 1], [1, 1], [-1, 0.6], [1, 0.6]]) {
      const x = cx + tx * a * (CLOSET.w / 2 + 0.2) + ox * b * (CLOSET.d + 0.2)
      const z = cz + tz * a * (CLOSET.w / 2 + 0.2) + oz * b * (CLOSET.d + 0.2)
      for (const e of edges) {
        if (e === self) continue
        if (segDist(x, z, e.a.x, e.a.z, e.b.x, e.b.z).d < HALF + 0.35) return false
      }
      for (const n of nodes) if (n.room && Math.hypot(x - n.x, z - n.z) < V + 0.3) return false
      for (const c of closets) if (Math.hypot(x - c.x - c.ox * c.d / 2, z - c.z - c.oz * c.d / 2) < 1.7) return false
    }
    return true
  }

  // ---------- dress every tunnel ----------
  const doors = [], machines = [], bundles = [], props = [], steam = [], crawls = []
  const fixtures = [], overhead = [], freeSpots = [], wallSpots = [], trains = []
  const PROP_KINDS = ['toolbox', 'drum', 'drum', 'boxes', 'ladder', 'chair', 'planks', 'trolley', 'parts', 'cord']
  const PROP_R = { toolbox: 0.24, drum: 0.32, boxes: 0.4, ladder: 0.3, chair: 0.28, planks: 0.24, trolley: 0.42, parts: 0.3, cord: 0 }
  const DOOR_TINTS = [0xd9d6cc, 0xb9bcbc, 0x8f9496, 0xcfc6a8, 0xe6e4de, 0x9aa39c]
  const DOOR_SIGNS = ['HIGH VOLTAGE', 'NO ENTRY', 'FLOOD RISK', 'KEEP CLEAR', 'AUTHORISED\nSTAFF', 'VALVE 9-C', 'HOT SURFACE', 'DO NOT\nOPERATE']
  const nearRoom = (e, type) => [e.a, e.b].some((n) => n.room && n.room.type === type)

  // derailed B.N.T.G. battery trains: shoved against one wall of the tram route
  const trainEdges = new Map()
  for (const e of shuffle([...railEdges]).filter((q) => q.a !== root && q.b !== root && q.a !== el3a && q.b !== el3a).slice(0, 2)) {
    trainEdges.set(e, { side: rng() < 0.5 ? 1 : -1, wagon: rng() < 0.75 })
  }

  for (const e of shuffle([...edges])) {
    const kb = mod8(e.k + 4)
    const px = -e.dz, pz = e.dx
    // wall end points, expressed as distance s along the tunnel from node a
    const sOf = (p) => (p.x - e.a.x) * e.dx + (p.z - e.a.z) * e.dz
    const cA = { '1': corner(e.a, e.k, 1), '-1': corner(e.a, e.k, -1) }
    const cB = { '1': corner(e.b, kb, -1), '-1': corner(e.b, kb, 1) }
    const pt = (s, o = 0) => ({ x: e.a.x + e.dx * s + px * o, z: e.a.z + e.dz * s + pz * o })
    ceilings.push({ pts: [cA[1], cB[1], cB[-1], cA[-1]], y: WALL_H })
    e.s0 = Math.max(sOf(cA[1]), sOf(cA[-1]), 0) + 0.4
    e.s1 = Math.min(sOf(cB[1]), sOf(cB[-1]), e.len) - 0.4
    e.brown = brownBlocks.has(blockAt((e.a.x + e.b.x) / 2, (e.a.z + e.b.z) / 2))
    const special = e.a === root || e.b === root || e.a === exitNode || e.b === exitNode
    const rail = railEdges.has(e)
    const hot = nearRoom(e, 'boiler')
    const cuts = { '1': [], '-1': [] }
    const inflate = { '1': 0, '-1': 0 }
    // everything that eats into the 2.4 m: refuse to pinch the way shut
    const obst = []
    const fits = (s, half, depth, side) => obst.every((o) => {
      const gap = Math.abs(o.s - s) - o.half - half
      return o.side === side ? gap > 0.12 : gap > 0.8 || HALL_W - o.depth - depth > 1.0
    })

    // style: machinery "covers one or both walls from floor to ceiling"; the
    // tram route was stripped bare to make room for the rails
    const r = rng()
    const style = rail || special ? 'bare' : hot ? 'pipes' : r < 0.36 ? 'machine' : r < 0.74 ? 'pipes' : 'bare'
    const mSide = rng() < 0.5 ? 1 : -1
    e.style = style
    const SLOT = 2.4
    const nSlots = Math.max(0, Math.floor((e.s1 - e.s0) / SLOT))
    const pad = (e.s1 - e.s0 - nSlots * SLOT) / 2
    const crawlSlot = (!rail && !special && style !== 'machine' && nSlots >= 3 && crawls.length < 4 && rng() < 0.16) ? 1 + ri(nSlots - 2) : -1
    const steamSlot = (!rail && !special && style === 'pipes' && nSlots >= 2 && crawlSlot < 0 && steam.length < 9 && rng() < (hot ? 0.9 : 0.42)) ? ri(nSlots) : -1
    if (style === 'pipes') obst.push({ s: e.len / 2, half: e.len, depth: 0.3, side: mSide })
    const train = trainEdges.get(e)
    if (train) {
      const mid = (e.s0 + e.s1) / 2
      for (const [ds, kind] of train.wagon ? [[-1.05, 'loco'], [1.0, 'wagon']] : [[0, 'loco']]) {
        const c = pt(mid + ds, train.side * 0.6)
        const yaw = (rng() - 0.5) * 0.24
        trains.push({ x: c.x, z: c.z, rot: Math.atan2(e.dx, e.dz) + yaw, kind, roll: train.side * (0.05 + rng() * 0.12) })
        addSeg(c.x - e.dx * 0.42, c.z - e.dz * 0.42, c.x + e.dx * 0.42, c.z + e.dz * 0.42, 0.46)
        obst.push({ s: mid + ds, half: 1.1, depth: 1.1, side: train.side })
      }
    }
    if (style === 'pipes') { bundles.push({ e, side: mSide, sa: sOf(cA[mSide]), sb: sOf(cB[mSide]) }); inflate[mSide] = 0.3 }

    for (let i = 0; i < nSlots; i++) {
      const s = e.s0 + pad + (i + 0.5) * SLOT
      if (i === crawlSlot) {
        const c = pt(s), l = pt(s, -HALF), q = pt(s, HALF)
        crawls.push({ ...c, e, dx: e.dx, dz: e.dz })
        addSeg(l.x, l.z, q.x, q.z, 0.4, { crouchGate: true }) // fallen duct: crouch under
        continue
      }
      if (i === steamSlot) {
        const o = pt(s, mSide * (HALF - 0.3))
        steam.push({ x: o.x, z: o.z, y: 0.7 + rng() * 0.7, dirX: -px * mSide, dirZ: -pz * mSide, cx: pt(s).x, cz: pt(s).z, e, s, phase: rng() * 5, on: 2.0 + rng() * 0.7, off: 2.1 + rng() * 0.9 })
        continue
      }
      for (const side of [1, -1]) {
        if (train && side === train.side && !fits(s, 0.6, 0, side)) continue
        if (style === 'machine' && side === mSide && rng() < 0.86 && fits(s, 1.1, 0.52, side)) {
          obst.push({ s, half: 1.1, depth: 0.52, side })
          const c = pt(s, side * HALF)
          machines.push({ x: c.x, z: c.z, nx: -px * side, nz: -pz * side, type: ri(4), len: 2.2, h: WALL_H })
          const m = pt(s, side * (HALF - 0.25))
          addSeg(m.x - e.dx * 0.85, m.z - e.dz * 0.85, m.x + e.dx * 0.85, m.z + e.dz * 0.85, 0.27)
          continue
        }
        const lined = style === 'pipes' && side === mSide
        if (!lined && rng() < (special ? 0.3 : 0.4)) {
          const c = pt(s, side * HALF)
          doors.push({
            x: c.x, z: c.z, nx: -px * side, nz: -pz * side, e, side, s, kind: 'locked',
            w: DOOR_W, h: DOOR_H, tint: pick(DOOR_TINTS), window: rng() < 0.4, embossed: rng() < 0.5,
            sign: rng() < 0.4 ? pick(DOOR_SIGNS) : null, brown: e.brown
          })
          continue
        }
        if (!lined && !rail && !special && rng() < 0.3) {
          const type = pick(PROP_KINDS)
          const depth = 0.08 + Math.max(0.24, PROP_R[type]) + PROP_R[type], half = type === 'trolley' ? 0.75 : 0.4
          if (!fits(s, half + 0.35, depth, side)) continue
          if (PROP_R[type]) obst.push({ s, half: half + 0.35, depth, side })
          const o = side * (HALF - 0.08 - Math.max(0.24, PROP_R[type]))
          const c = pt(s + (rng() - 0.5) * 0.7, o)
          props.push({ type, x: c.x, z: c.z, nx: -px * side, nz: -pz * side, seed: rng() })
          if (PROP_R[type]) {
            if (type === 'trolley') addSeg(c.x - e.dx * 0.35, c.z - e.dz * 0.35, c.x + e.dx * 0.35, c.z + e.dz * 0.35, 0.4)
            else addSeg(c.x, c.z, c.x, c.z, PROP_R[type])
          }
          continue
        }
        if (!lined) { const c = pt(s + (rng() - 0.5) * 0.8, side * (HALF - 0.42)); freeSpots.push({ ...c, e, d: Math.min(dist.get(e.a), dist.get(e.b)) }); if (fits(s, 0.7, 0, side)) wallSpots.push({ ...pt(s, side * HALF), nx: -px * side, nz: -pz * side, brown: e.brown }) }
      }
    }
    e.cuts = cuts; e.inflate = inflate; e.cA = cA; e.cB = cB; e.pt = pt; e.sOf = sOf

    // ceiling clutter: parallel pipes either side of the lights, or a duct
    {
      const runs = []
      const count = rail ? 2 : 3 + ri(3)
      for (let i = 0; i < count; i++) {
        const o = (i % 2 ? 1 : -1) * (0.42 + rng() * 0.55)
        const rad = 0.05 + rng() * 0.07
        if (runs.some((q) => Math.abs(q.o - o) < q.r + rad + 0.03)) continue
        runs.push({ o, r: rad, y: WALL_H - 0.12 - rad - rng() * 0.14, mat: pick(['rust', 'paint', 'lag', 'rust', 'copper']) })
      }
      const duct = !rail && rng() < 0.3
      overhead.push({ e, runs: duct ? runs.filter((q) => q.o < 0) : runs, duct })
    }

    // fluorescents: sparser than Level 0, white or orange, "not evenly distributed"
    {
      const orange = rng() < 0.42
      const span = e.s1 - e.s0
      const count = Math.max(1, Math.round(span / 4.6))
      for (let i = 0; i < count; i++) {
        if (rng() < (special ? 0 : 0.16)) continue
        const p = pt(e.s0 + span * (i + 0.5) / count + (rng() - 0.5) * 0.6, (rng() - 0.5) * 0.2)
        const q = rng()
        const state = special ? (q < 0.25 ? 'flicker' : 'steady') : q < 0.2 ? 'dead' : q < 0.38 ? 'flicker' : 'steady'
        fixtures.push({
          x: p.x, z: p.z, y: WALL_H - 0.46, rot: Math.atan2(-e.dz, e.dx), state,
          color: orange ? 'orange' : 'white', block: blockAt(p.x, p.z),
          tilt: rng() < 0.14 ? (rng() - 0.5) * 0.5 : 0, kind: 'tube'
        })
      }
    }
  }

  // ---------- which doors open? ----------
  // "Normally, a large majority of these doors will be locked"
  const doorPool = shuffle([...doors])
  let nCloset = 0, nVoid = 0
  for (const d of doorPool) {
    if (nCloset >= 11 && nVoid >= 3) break
    if (d.e.a === root || d.e.b === root) continue
    if (!hasRoomBehind(d.x, d.z, -d.nx, -d.nz, d.e)) continue
    d.kind = (nVoid < 3 && nCloset >= nVoid * 3 + 2) ? 'void' : 'closet'
    if (d.kind === 'void') { nVoid++; d.window = true; d.sign = null } else nCloset++
    d.ox = -d.nx; d.oz = -d.nz; d.d = CLOSET.d
    closets.push(d)
    d.e.cuts[d.side].push({ s0: d.s - DOOR_W / 2, s1: d.s + DOOR_W / 2 })
    // the little room itself
    const tx = -d.oz, tz = d.ox
    const P = (t, o) => ({ x: d.x + tx * t + d.ox * o, z: d.z + tz * t + d.oz * o })
    const hw = CLOSET.w / 2, dp = CLOSET.d
    const quad = (a, b, nx, nz, y0 = 0, y1 = 2.4) => wall(a.x, a.z, b.x, b.z, nx, nz, y0, y1, { closet: d.kind })
    quad(P(-hw, dp), P(hw, dp), -d.ox, -d.oz)
    quad(P(-hw, 0), P(-hw, dp), tx, tz)
    quad(P(hw, 0), P(hw, dp), -tx, -tz)
    quad(P(-hw, 0.01), P(-DOOR_W / 2, 0.01), d.ox, d.oz)
    quad(P(DOOR_W / 2, 0.01), P(hw, 0.01), d.ox, d.oz)
    quad(P(-DOOR_W / 2, 0.01), P(DOOR_W / 2, 0.01), d.ox, d.oz, DOOR_H, 2.4)
    ceilings.push({ pts: [P(-hw, 0), P(hw, 0), P(hw, dp), P(-hw, dp)], y: 2.4, closet: d.kind })
    const cw = (a, b, nx, nz) => addWallSeg(a.x, a.z, b.x, b.z, nx, nz)
    cw(P(-hw, dp), P(hw, dp), -d.ox, -d.oz)
    cw(P(-hw, 0), P(-hw, dp), tx, tz)
    cw(P(hw, 0), P(hw, dp), -tx, -tz)
    // closed leaf; the builder removes this collider when the door swings in
    const l = P(-DOOR_W / 2, 0.1), rr = P(DOOR_W / 2, 0.1)
    d.collider = addSeg(l.x, l.z, rr.x, rr.z, 0.1)
    d.inside = { x: P(0, dp * 0.6).x, z: P(0, dp * 0.6).z }
    d.P = P
  }
  // unique "anomalous doors" straight off the wiki's exit list — all refuse you
  const plain = doorPool.filter((d) => d.kind === 'locked' && d.e.a !== root && d.e.b !== root)
  for (const [kind, tint] of [['pink', 0xe88ab0], ['blue', 0x2f5fb8], ['rainbow', 0xffffff]]) {
    const d = plain.pop()
    if (!d) break
    d.kind = kind; d.tint = tint; d.window = false; d.sign = null
    if (kind === 'rainbow') { d.w = 1.6; d.h = WALL_H - 0.06 }
  }

  // ---------- tunnel walls (split around open-able doorways) ----------
  for (const e of edges) {
    const px = -e.dz, pz = e.dx
    for (const side of [1, -1]) {
      const sa = e.sOf(e.cA[side]), sb = e.sOf(e.cB[side])
      const nx = -px * side, nz = -pz * side
      const run = (a, b, y0, y1, solid) => {
        const p = e.pt(a, side * HALF), q = e.pt(b, side * HALF)
        wall(p.x, p.z, q.x, q.z, nx, nz, y0, y1)
        if (solid) addWallSeg(p.x, p.z, q.x, q.z, nx, nz, e.inflate[side])
      }
      let s = sa
      for (const c of e.cuts[side].sort((a, b) => a.s0 - b.s0)) {
        run(s, c.s0, 0, WALL_H, true)
        run(c.s0, c.s1, DOOR_H, WALL_H, false)
        s = c.s1
      }
      run(s, sb, 0, WALL_H, true)
    }
  }
  // ---------- node ceilings + dead-end caps ----------
  function capOf(n) {
    const k = [...n.edges.keys()][0]
    const a = corner(n, k, -1), b = corner(n, k, 1)
    return { a, b, nx: UX[k], nz: UZ[k], x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, k }
  }
  for (const n of nodes) {
    if (n.room) continue
    if (n.edges.size === 1) {
      const c = capOf(n)
      n.cap = c
      if (n !== exitNode) {
        wall(c.a.x, c.a.z, c.b.x, c.b.z, c.nx, c.nz, 0, WALL_H)
        addWallSeg(c.a.x, c.a.z, c.b.x, c.b.z, c.nx, c.nz)
      }
    } else if (n.edges.size >= 3) {
      const ks = [...n.edges.keys()].sort((p, q) => p - q)
      ceilings.push({ pts: ks.map((k) => corner(n, k, 1)), y: WALL_H })
    }
  }

  // ---------- THE door: "3" scratched into the steel, dead until powered ----------
  const EXIT_W = 1.3, EXIT_H = 2.3, EXIT_D = 3.0
  const exit = (() => {
    const c = exitNode.cap
    const ox = -c.nx, oz = -c.nz, tx = -oz, tz = ox
    const P = (t, o) => ({ x: c.x + tx * t + ox * o, z: c.z + tz * t + oz * o })
    const w2 = EXIT_W / 2
    const seg = (a, b, nx, nz, y0, y1, solid = true) => { wall(a.x, a.z, b.x, b.z, nx, nz, y0, y1); if (solid) addWallSeg(a.x, a.z, b.x, b.z, nx, nz) }
    seg(P(-HALF, 0), P(-w2, 0), c.nx, c.nz, 0, WALL_H)
    seg(P(w2, 0), P(HALF, 0), c.nx, c.nz, 0, WALL_H)
    seg(P(-w2, 0), P(w2, 0), c.nx, c.nz, EXIT_H, WALL_H, false)
    seg(P(-w2, 0), P(-w2, EXIT_D), tx, tz, 0, EXIT_H)
    seg(P(w2, 0), P(w2, EXIT_D), -tx, -tz, 0, EXIT_H)
    { const a = P(-w2, EXIT_D), b = P(w2, EXIT_D); addWallSeg(a.x, a.z, b.x, b.z, c.nx, c.nz) }
    ceilings.push({ pts: [P(-w2, 0), P(w2, 0), P(w2, EXIT_D), P(-w2, EXIT_D)], y: EXIT_H })
    const l = P(-w2, 0.1), r = P(w2, 0.1)
    return { x: c.x, z: c.z, nx: c.nx, nz: c.nz, dirX: ox, dirZ: oz, w: EXIT_W, h: EXIT_H, depth: EXIT_D, crossAt: 1.5, collider: addSeg(l.x, l.z, r.x, r.z, 0.1), end: P(0, EXIT_D) }
  })()
  const back = { x: backNode.cap.x, z: backNode.cap.z, nx: backNode.cap.nx, nz: backNode.cap.nz }
  const windows = plan.windowNodes.map((n) => ({ x: n.cap.x, z: n.cap.z, nx: n.cap.nx, nz: n.cap.nz }))

  // ---------- room dressing ----------
  const rooms = []
  const face = (n, k, inset = 0) => ({ x: n.x + UX[k] * (ROOM_R - inset), z: n.z + UZ[k] * (ROOM_R - inset), nx: -UX[k], nz: -UZ[k] })
  const blockFace = (f, half, depth) => {
    const tx = -f.nz, tz = f.nx, r = depth / 2
    const cx = f.x + f.nx * r, cz = f.z + f.nz * r
    addSeg(cx - tx * (half - r), cz - tz * (half - r), cx + tx * (half - r), cz + tz * (half - r), r)
  }
  for (const n of plan.rooms) {
    const type = n.room.type
    const faces = shuffle(n.room.closed.map((k) => face(n, k)))
    const rec = { type, x: n.x, z: n.z, node: n, items: [] }
    const put = (item, f, half, depth) => { rec.items.push({ item, ...f }); if (depth) blockFace(f, half, depth) }
    if (type === 'breaker') {
      const c = circuits.find((q) => q.node === n)
      const f = faces.shift()
      c.panel = f
      put('breaker', f, 0, 0)
      faces.forEach((g, i) => put(i % 2 ? 'cabinet' : 'turbine', g, 1.35, i % 2 ? 0.6 : 1.3))
    } else if (type === 'boiler') {
      faces.forEach((g, i) => (i < 3 ? put('boiler', g, 1.2, 1.5) : put('cabinet', g, 1.35, 0.6)))
    } else if (type === 'warehouse') {
      faces.forEach((g, i) => (i < 3 ? put('rack', g, 1.35, 0.7) : put('pallet', g, 0.8, 0.9)))
    } else {
      faces.forEach((g, i) => put(['desk', 'sofa', 'rack', 'desk', 'pallet', 'rack'][i % 6], g, 1.2, i === 1 ? 0.8 : 0.75))
    }
    rooms.push(rec)
    const color = type === 'el3a' ? 'warm' : type === 'boiler' ? 'orange' : 'white'
    const rot = rng() * Math.PI
    for (const s of [-1, 1]) {
      fixtures.push({
        x: n.x + Math.cos(rot) * 1.5 * s, z: n.z + Math.sin(rot) * 1.5 * s, y: ROOM_H - 0.75, rot: rot + Math.PI / 2,
        state: type === 'el3a' ? 'steady' : rng() < 0.3 ? 'flicker' : 'steady', color, block: blockAt(n.x, n.z), tilt: 0, kind: 'tube', room: true
      })
    }
  }

  // ---------- violet emergency lamps: the only light left in a brownout ----------
  for (const n of nodes) {
    const c = brownBlocks.get(n.block)
    if (!c) continue
    if (n !== c.node && rng() < 0.42) continue
    fixtures.push({ x: n.x, z: n.z, y: n.room ? ROOM_H - 0.5 : WALL_H - 0.42, rot: 0, state: 'steady', color: 'violet', block: n.block, tilt: 0, kind: 'lamp' })
  }

  // ---------- floor markings left by "wanderers of years past" ----------
  const decals = []
  for (const n of nodes) {
    if (n.edges.size < 3 && !n.room) continue
    const here = []
    const mark = (label, target) => {
      const e = nextEdge(n, target)
      const k = e.a === n ? e.k : mod8(e.k + 4)
      const base = n.room ? ROOM_R - 0.6 : 1.0
      const stackN = here.filter((h) => h === k).length
      here.push(k)
      const r = base + stackN * 0.85
      decals.push({ label, x: n.x + UX[k] * r, z: n.z + UZ[k] * r, rot: Math.atan2(UX[k], UZ[k]) })
    }
    if (rng() < 0.6) mark('3', exitNode)
    const near = [...circuits].filter((c) => c.node !== n).sort((a, b) => pathLen(n, a.node) - pathLen(n, b.node))
    if (rng() < 0.85) mark(near[0].tag, near[0].node)
    if (rng() < 0.3) mark(near[1].tag, near[1].node)
    if (rng() < 0.18 && n !== backNode) mark('1', backNode)
  }

  // ---------- loot ----------
  const loot = []
  const spots = shuffle(freeSpots.filter((s) => s.d > 6))
  const takeSpot = (minD = 0) => {
    const i = spots.findIndex((s) => s.d >= minD && !loot.some((l) => Math.hypot(l.x - s.x, l.z - s.z) < 3))
    return i < 0 ? null : spots.splice(i, 1)[0]
  }
  const drop = (type, p, extra = {}) => { if (p) loot.push({ type, x: p.x, z: p.z, y: 0, ...extra }) }
  // arrival: the mouth of the Level 1 throat
  const rk = [...root.edges.keys()][0]
  const rp = (s, o) => ({ x: root.x + UX[rk] * s - UZ[rk] * o, z: root.z + UZ[rk] * s + UX[rk] * o })
  drop('note', rp(1.7, 0.55), { noteId: 'l2-arrival' })
  drop('almond', rp(1.2, -0.75))
  drop('flashlight', rp(2.4, -0.75))
  for (let i = 0; i < 8; i++) drop('almond', takeSpot(10))
  for (let i = 0; i < 5; i++) drop('energy', takeSpot(12))
  for (let i = 0; i < 5; i++) drop('battery', takeSpot(12))
  for (const [i, id] of ['l2-circuits', 'l2-clump', 'l2-doors', 'l2-macchina', 'l2-stragglers'].entries()) drop('note', takeSpot(6 + i * 9), { noteId: id })
  // behind doors (hidden from the interaction ray until the leaf swings open)
  closets.filter((d) => d.kind === 'closet').forEach((d, i) => {
    const a = d.P(-0.55, 1.2), b = d.P(0.5, 1.3)
    const main = ['silence', 'crate', 'almond', 'silence', 'crate', 'battery', 'crate', 'energy', 'almond', 'crate', 'battery'][i % 11]
    if (main === 'crate') { const c = d.P(0, 1.15); drop('crate', c, { door: d, rot: Math.atan2(d.nx, d.nz) }) } else {
      drop(main, a, { door: d })
      drop(rng() < 0.5 ? 'almond' : 'energy', b, { door: d })
    }
  })
  plan.stashNodes.forEach((n, i) => {
    const c = n.cap
    drop(i % 3 === 0 ? 'crate' : i % 3 === 1 ? 'almond' : 'battery', { x: c.x + c.nx * 0.7, z: c.z + c.nz * 0.7 }, { rot: Math.atan2(c.nx, c.nz) })
  })
  // EL3A: one of everything, and the note that explains the breakers
  const e1 = [...el3a.edges.keys()]
  const inRoom = (k, r) => ({ x: el3a.x + Math.cos(ang(k)) * r, z: el3a.z + Math.sin(ang(k)) * r })
  drop('note', inRoom(e1[0] + 0.5, 1.6), { noteId: 'l2-el3a' })
  drop('almond', inRoom(e1[0] + 1.6, 1.9))
  drop('almond', inRoom(e1[0] + 2.0, 2.1))
  drop('battery', inRoom(e1[0] + 4.4, 2.0))
  drop('silence', inRoom(e1[0] + 5.4, 2.0))
  for (const r of rooms) if (r.type === 'warehouse') {
    drop('crate', { x: r.x + (rng() - 0.5) * 1.6, z: r.z + (rng() - 0.5) * 1.6 }, { rot: rng() * 6 })
    drop('note', { x: r.x + 1.3, z: r.z - 1.2 }, { noteId: r === rooms.find((q) => q.type === 'warehouse') ? 'l2-tramway' : 'l2-smilers' })
  }

  // ---------- where Clumps wait: just around the corner of a junction ----------
  const ambush = []
  for (const n of nodes) {
    if (n.room || n.edges.size < 2 || dist.get(n) < 24 || pathLen(n, el3a) < 12) continue
    const toExit = nextEdge(n, exitNode)
    for (const [k, e] of n.edges) {
      if (e === toExit || other(e, n) === exitNode || railEdges.has(e)) continue
      ambush.push({ node: n, x: n.x + UX[k] * 2.1, z: n.z + UZ[k] * 2.1 })
      break
    }
  }

  // ---------- navigation for things with legs ----------
  function locate(x, z) {
    let best = null, bd = Infinity
    for (const e of edges) {
      const r = segDist(x, z, e.a.x, e.a.z, e.b.x, e.b.z)
      if (r.d < bd) { bd = r.d; best = { e, t: r.t, d: r.d } }
    }
    return best
  }
  // next straight-line waypoint from ent to goal, following tunnel centre lines
  function steer(ent, gx, gz) {
    const goal = { x: gx, z: gz }
    const dd = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
    if (dd(ent, goal) < 2.4) return goal
    for (const n of nodes) if (n.room && dd(n, ent) < ROOM_R && dd(n, goal) < ROOM_R) return goal
    const P = locate(gx, gz).e
    const via = (n) => Math.min(pathLen(n, P.a) + dd(P.a, goal), pathLen(n, P.b) + dd(P.b, goal))
    const at = nodes.find((n) => dd(n, ent) < 0.45)
    if (at) {
      if (P.a === at || P.b === at) return goal
      let best = null, bd = Infinity
      for (const e of at.edges.values()) { const m = other(e, at), c = e.len + via(m); if (c < bd) { bd = c; best = m } }
      return best
    }
    const E = locate(ent.x, ent.z).e
    if (E === P) return goal
    return dd(E.a, ent) + via(E.a) < dd(E.b, ent) + via(E.b) ? E.a : E.b
  }

  const spawnWorld = { x: root.x + UX[rk] * 0.1, z: root.z + UZ[rk] * 0.1, yaw: Math.atan2(-UX[rk], -UZ[rk]) }
  return {
    W: N + 1, H: N + 1, CELL, WALL_H, HALL_W, ROOM_R, ROOM_H, rng, nodes, edges, spawnWorld, dist,
    walls, ceilings, colliders, rooms, doors, machines, bundles, props, steam, crawls, fixtures, overhead,
    decals, loot, rails, trains, wallSpots, ambush, windows, exit, back, el3a, circuits, brownBlocks, blockAt, closets,
    exitNode, backNode, root, locate, steer, pathLen
  }
}

export { generateLevel2 as generateLevel }
