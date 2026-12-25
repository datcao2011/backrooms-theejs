import { mulberry32 } from './level0.js'

// Level 9 — "The Suburbs" (data only).
//
// Wikidot: an infinite suburban area at midnight. Houses, furnished and fairly
// new, with no power reaching any of them. Wet, unpainted asphalt under dead
// street lamps; stone sidewalks; leaves and standing water; a fog that comes in
// patches, and the Mangled that spawns inside them. Somewhere past the last
// intersection the arrow signs still point at Level 11 — a hundred miles of
// them, maybe two hundred.
//
// You arrive through a dark oak door in Level 5, stepping out of the front door
// of a house you have never lived in, and the door shuts behind you.
//
// The layout is a grid: NB × NB blocks of four lots each, separated by roads.
// One north–south road is the avenue; its signs lead north, out.
//
// Cluster contents (buildLevel9.js) own meshes, colliders and behaviour;
// consequences (sanity, toasts, sound) belong to main.js via `events`.

export const BLOCK = 26          // block side, sidewalk to sidewalk
export const ROAD = 10           // asphalt width, kerb to kerb
export const PITCH = BLOCK + ROAD
export const NB = 4              // blocks per axis
export const SIDEWALK = 2.2      // stone strip inside every block edge
export const LOT = (BLOCK - SIDEWALK * 2) / 2 // 10.8 m square lots
export const WORLD = NB * PITCH + ROAD        // 154 m across
export const HOUSE_H1 = 3.0      // single-storey wall height
export const HOUSE_H2 = 5.2      // two-storey wall height
export const WALL_H = 9.0        // main.js hangs the overhead shadow light here
export const AVENUE = 2          // the north–south road out
export const AVENUE_X = AVENUE * PITCH + ROAD / 2
export const EXIT_Z = WORLD - 4.0 // crossing this on the avenue leads to Level 11
export const FOG_SPAWN = 6.5      // seconds of standing in a patch before the Mangled has a shape

// Siding / roof tints. Deliberately pale and washed out: at midnight, in fog,
// with a torch, a house is a grey-green shape and a dark roof.
const SIDING = [0x9aa094, 0xa89c8a, 0x8b9298, 0xb0a894, 0x7d8a78, 0xa08e88, 0x8f8b84, 0xb4b0a4, 0x9c8f7c]
const ROOFS = [0x56544e, 0x504740, 0x4a4f54, 0x4c443c, 0x4e4648]
const TRIMS = [0xaeaa9e, 0x9c988c, 0x3c3a36]

const DIRS = [
  { x: -1, z: 0, yaw: Math.PI / 2 },   // faces the west street
  { x: 1, z: 0, yaw: -Math.PI / 2 },   // east
  { x: 0, z: -1, yaw: 0 },             // south
  { x: 0, z: 1, yaw: Math.PI }         // north
]

export function generateLevel9(seed) {
  const rng = mulberry32(seed)
  const rand = (a, b) => a + rng() * (b - a)
  const pick = (arr) => arr[(rng() * arr.length) | 0]

  // ---------- the grid ----------
  const roads = []
  for (let k = 0; k <= NB; k++) {
    const c = k * PITCH + ROAD / 2
    roads.push({ axis: 'z', centre: c, i: k, avenue: k === AVENUE }) // runs along z at x = c
    roads.push({ axis: 'x', centre: c, i: k, avenue: false })        // runs along x at z = c
  }
  const blocks = []
  for (let kz = 0; kz < NB; kz++) {
    for (let kx = 0; kx < NB; kx++) {
      blocks.push({
        kx, kz,
        x0: kx * PITCH + ROAD, z0: kz * PITCH + ROAD,
        x1: kx * PITCH + PITCH, z1: kz * PITCH + PITCH
      })
    }
  }

  // ---------- lots and houses ----------
  const lots = []
  const houses = []
  for (const b of blocks) {
    for (let lz = 0; lz < 2; lz++) {
      for (let lx = 0; lx < 2; lx++) {
        const cx = b.x0 + SIDEWALK + (lx + 0.5) * LOT
        const cz = b.z0 + SIDEWALK + (lz + 0.5) * LOT
        // Which way the lot faces: each corner lot fronts one of its two street
        // edges, picked at random, so every street ends up with front doors on
        // BOTH sides and a run of side yards in between — a real block, not a
        // row of gables all pointing the same way.
        const faceZ = rng() < 0.42
        const dirIdx = faceZ ? (lz === 0 ? 2 : 3) : (lx === 0 ? 0 : 1)
        const dir = DIRS[dirIdx]
        const lot = {
          i: lots.length, block: b, lx, lz, cx, cz,
          dir: dirIdx, nx: dir.x, nz: dir.z,
          x0: cx - LOT / 2, x1: cx + LOT / 2, z0: cz - LOT / 2, z1: cz + LOT / 2,
          fence: null, hedge: false, tree: null, bushes: [], mailbox: false, house: null,
          drive: 0, treeCount: 0
        }
        lots.push(lot)
      }
    }
  }

  // The arrival house sits on a street with houses on BOTH sides — the street
  // you step out onto has to be the one on the wiki page: lamps receding down
  // it, trees over the kerb, front doors either side. Block (1,1) faces west
  // onto the x = 41 road, which block (0,*) fronts from the other side.
  const arrivalLot = lots.find((l) => l.block.kx === 1 && l.block.kz === 1 && l.lx === 0 && l.lz === 0)
  const faceWest = (l) => { l.dir = 0; l.nx = -1; l.nz = 0 }
  const faceEast = (l) => { l.dir = 1; l.nx = 1; l.nz = 0 }
  faceWest(arrivalLot)
  // the houses you will actually be looking at: front doors on the far kerb
  for (const l of lots) {
    if (l.block.kx === 0 && l.block.kz === 1 && l.lx === 1) faceEast(l)
  }

  const acrossLots = lots.filter((l) => l.block.kx === 0 && l.block.kz === 1 && l.lx === 1)
  // the arrival block is never a field of empty lots: you step out onto a street
  const occupied = lots.filter((l) => rng() < 0.8 || l === arrivalLot || acrossLots.includes(l))
  for (const lot of occupied) {
    const n = { x: lot.nx, z: lot.nz }
    const t = { x: -n.z, z: n.x }        // along the front, left to right
    const twoStorey = rng() < 0.34
    const w = twoStorey ? rand(6.6, 7.8) : rand(6.8, 8.2)   // along the front
    const d = twoStorey ? rand(5.8, 6.6) : rand(5.6, 6.8)   // front to back
    const setback = rand(2.4, 3.0)                           // yard between house and lot edge
    const centre = {
      x: lot.cx + n.x * (LOT / 2 - setback - d / 2),
      z: lot.cz + n.z * (LOT / 2 - setback - d / 2)
    }
    const house = {
      i: houses.length,
      lot,
      cx: centre.x, cz: centre.z,
      w, d,
      h: twoStorey ? HOUSE_H2 : HOUSE_H1,
      storeys: twoStorey ? 2 : 1,
      nx: n.x, nz: n.z, tx: t.x, tz: t.z,
      yaw: Math.atan2(n.x, n.z),
      paint: pick(SIDING),
      roofHex: pick(ROOFS),
      trimHex: pick(TRIMS),
      roof: rng() < 0.68 ? 'gable' : rng() < 0.7 ? 'hip' : 'flat',
      ridge: rand(1.5, 2.3),
      porch: rng() < 0.62,
      porchW: rand(2.6, 3.6),
      doorT: rand(-1.1, 1.1),        // door offset along the front
      doorW: 0.92,
      doorHex: pick([0x4a3524, 0x3a2c20, 0x2f2a26, 0x584232]),
      doorOpen: false,
      boarded: rng() < 0.22,
      litWindow: false,
      porchLit: false,
      enterable: false,
      clipped: false,
      windows: []
    }
    // windows on the front and on both flanks
    const nWin = 2 + ((rng() * 2) | 0)
    for (let k = 0; k < nWin; k++) {
      const along = -w / 2 + (k + 0.7) * (w / (nWin + 0.4))
      house.windows.push({ face: 'front', t: along, y: house.storeys === 2 ? 1.85 : 1.6, w: 1.05, h: 1.3 })
      if (house.storeys === 2) house.windows.push({ face: 'front', t: along, y: 4.0, w: 1.05, h: 1.25 })
    }
    for (const s of [-1, 1]) {
      house.windows.push({ face: s < 0 ? 'left' : 'right', t: rand(-d / 4, d / 4), y: 1.6, w: 1.0, h: 1.2 })
    }
    lot.house = house
    houses.push(house)

    // front-yard dressing
    lot.mailbox = rng() < 0.8
    lot.fence = rng() < 0.42 ? 'picket' : rng() < 0.5 ? 'chain' : null
    lot.hedge = !lot.fence && rng() < 0.4
    // a driveway down one flank of the house: concrete, empty, waiting
    if (rng() < 0.55) lot.drive = rng() < 0.5 ? -1 : 1
    const bushes = 1 + ((rng() * 3) | 0)
    for (let k = 0; k < bushes; k++) {
      lot.bushes.push({ x: house.cx + t.x * rand(-w / 2, w / 2) + n.x * (d / 2 + rand(0.3, 1.1)), z: house.cz + t.z * rand(-w / 2, w / 2) + n.z * (d / 2 + rand(0.3, 1.1)), r: rand(0.34, 0.62) })
    }
  }

  // ---------- the anomaly: two houses clipped into each other ----------
  {
    const host = houses.find((h) => h.lot.block.kx >= 2 && h.lot.block.kz >= 2 && !h.enterable)
    if (host) {
      host.clipped = true
      const twin = {
        ...host,
        i: houses.length,
        cx: host.cx + host.tx * 2.6 + host.nx * 1.4,
        cz: host.cz + host.tz * 2.6 + host.nz * 1.4,
        paint: pick(SIDING),
        roofHex: pick(ROOFS),
        clipTwin: host.i
      }
      twin.lot = null
      winner(host, twin)
      houses.push(twin)
    }
  }
  function winner(a, b) {
    // keep the pair mutually referenced so the builder can dress both
    a.clipWith = b.i
    b.clipWith = a.i
  }

  // ---------- five houses you can walk into ----------
  // Spread them out: nobody wants the only loot in one cul-de-sac.
  {
    const cands = houses
      .filter((h) => h.lot && !h.clipped && h.lot !== arrivalLot)
      .map((h) => ({ h, d: Math.hypot(h.cx - arrivalLot.cx, h.cz - arrivalLot.cz) }))
      .filter((c) => c.d > 26)
      .sort((a, b) => b.d - a.d)
    const picked = []
    for (const c of cands) {
      if (picked.length >= 5) break
      if (picked.some((p) => Math.hypot(p.cx - c.h.cx, p.cz - c.h.cz) < 32)) continue
      picked.push(c.h)
    }
    // the doors you can walk through are wider than the ones you cannot:
    // 0.92 m is a poster of a door, not a gap a person fits through in a hurry
    for (const h of picked) { h.enterable = true; h.doorOpen = true; h.doorW = 1.16 }
    // one of them has the light on that nobody pays for (the witness window)
    if (picked[1]) picked[1].litWindow = true
  }

  // ---------- porch lights ----------
  // "Every porch light on this block is the same porch light." A handful of them
  // are on, and none of them are wired to anything.
  {
    const cands = houses
      .filter((h) => h.lot && h.porch && !h.clipped)
      .map((h) => ({ h, d: Math.hypot(h.cx - arrivalLot.cx, h.cz - arrivalLot.cz) }))
      .sort((a, b) => a.d - b.d)
    // the three nearest to where you arrive, then a few out along the avenue
    for (const c of cands.slice(0, 3)) c.h.porchLit = true
    for (const h of houses) {
      if (h.porchLit || !h.lot || !h.porch) continue
      if (Math.abs(h.cx - AVENUE_X) < 26 && (h.i % 5 === 0)) h.porchLit = true
    }
  }

  // ---------- the arrival ----------
  const arrival = arrivalLot.house
  arrival.porch = true          // the porch light is the first thing you see
  // house-local +x is −t (rotateY(yaw) sends it there), so the door offset
  // along the front reads as −t * doorT
  const doorWorld = {
    x: arrival.cx - arrival.tx * arrival.doorT + arrival.nx * (arrival.d / 2),
    z: arrival.cz - arrival.tz * arrival.doorT + arrival.nz * (arrival.d / 2)
  }
  // Step off the porch and look DOWN the street, not across it: the first frame
  // of the level has to be the wiki's photograph — wet asphalt, a line of lamps,
  // trees over the kerb, front doors either side. (Lamps and trees are picked
  // after this, so the exact spot is settled further down, once they exist.)
  const spawn = {
    x: doorWorld.x + arrival.nx * 2.05,
    z: doorWorld.z + arrival.nz * 2.05,
    yaw: Math.atan2(0.48, -0.88)   // north-north-west, down the street
  }

  // ---------- street lamps ----------
  // Mostly dead. A handful still flicker, and a rarer handful are simply ON,
  // which nothing in this level can explain.
  const lamps = []
  for (const r of roads) {
    for (let d = 8, i = 0; d < WORLD - 6; d += 17, i++) {
      const s = i % 2 === 0 ? -1 : 1
      const off = ROAD / 2 + 1.15
      const x = r.axis === 'z' ? r.centre + s * off : d
      const z = r.axis === 'z' ? d : r.centre + s * off
      if (x < 1 || z < 1 || x > WORLD - 1 || z > WORLD - 1) continue
      const roll = rng()
      const state = roll < 0.19 ? 'flicker' : roll < 0.31 ? 'on' : 'dead'
      lamps.push({ x, z, h: rand(6.2, 7.0), arm: 1.5, face: r.axis === 'z' ? -s : -s, axis: r.axis, state, seed: rng() * 10 })
    }
  }
  // One lamp on the arrival street is always burning: the level has to give you
  // something to walk toward before it takes anything away.
  {
    let best = null, bd = Infinity
    for (const L of lamps) {
      const d = Math.hypot(L.x - spawn.x, L.z - spawn.z)
      if (d < 26 || d > 44) continue
      // north of the porch, on the far kerb
      if (L.z < spawn.z + 10) continue
      if (d < bd) { bd = d; best = L }
    }
    if (best) { best.state = 'on'; best.guaranteed = true }
  }
  // and a second one further up, flickering, so the street has depth
  {
    let best = null, bd = Infinity
    for (const L of lamps) {
      if (L.guaranteed) continue
      const d = Math.hypot(L.x - spawn.x, L.z - spawn.z)
      if (d < 52 || d > 92) continue
      if (L.z < spawn.z) continue
      if (d < bd) { bd = d; best = L }
    }
    if (best) { best.state = 'flicker'; best.guaranteed = true }
  }

  // ---------- trees ----------
  // The street trees stand in pits cut into the sidewalk a metre or so inside
  // the kerb, the way they do on every street like this one; the yards keep
  // their own, half of them dead, because on the wiki page there are "dead
  // trees everywhere".
  const trees = []
  const TREE_KINDS = ['leafy', 'leafy', 'leafy', 'bare', 'bare', 'pine']
  const lampClear = (x, z) => lamps.every((L) => Math.hypot(L.x - x, L.z - z) > 3.2)
  for (const r of roads) {
    for (const s of [-1, 1]) {
      const stagger = s > 0 ? 4.8 : 0
      for (let d = 8.5 + stagger, i = 0; d < WORLD - 8; d += 9.6, i++) {
        // keep the crossings clear (the x-roads sit every PITCH at +ROAD/2)
        let nearCross = false
        for (let k = 0; k <= NB; k++) if (Math.abs(d - (k * PITCH + ROAD / 2)) < 7.5) nearCross = true
        if (nearCross) continue
        const off = ROAD / 2 + 1.35
        const x = r.axis === 'z' ? r.centre + s * off : d
        const z = r.axis === 'z' ? d : r.centre + s * off
        if (x < 2 || z < 2 || x > WORLD - 2 || z > WORLD - 2) continue
        if (!lampClear(x, z)) continue
        const kind = TREE_KINDS[(rng() * TREE_KINDS.length) | 0]
        trees.push({
          x, z, kind,
          h: kind === 'pine' ? rand(8.5, 12.5) : rand(7.4, 11.6),
          spread: kind === 'pine' ? rand(1.7, 2.5) : rand(3.0, 4.8),
          lean: rand(-0.06, 0.06),
          seed: rng() * 100,
          pit: true, street: true
        })
      }
    }
  }
  // yard trees: beside the house and out the back
  for (const lot of lots) {
    const h = lot.house
    if (!h) continue
    const n = { x: lot.nx, z: lot.nz }
    const t = { x: -n.z, z: n.x }
    const count = rng() < 0.2 ? 0 : rng() < 0.55 ? 1 : 2
    for (let k = 0; k < count; k++) {
      const back = rng() < 0.5
      let a, b
      if (back) {
        // behind the house, in the back yard
        a = rand(-h.w / 2 + 1.0, h.w / 2 - 1.0)
        b = -(h.d / 2 + rand(0.8, 1.5))   // measured from the house centre, away from the street
        const wx = h.cx + t.x * a + n.x * b
        const wz = h.cz + t.z * a + n.z * b
        // stay inside the lot
        if (wx < lot.x0 + 0.55 || wx > lot.x1 - 0.55 || wz < lot.z0 + 0.55 || wz > lot.z1 - 0.55) continue
        trees.push({ x: wx, z: wz, kind: TREE_KINDS[(rng() * TREE_KINDS.length) | 0], h: rand(7.2, 11.0), spread: rand(2.8, 4.4), lean: rand(-0.07, 0.07), seed: rng() * 100, pit: false, street: false })
      } else {
        // down one flank, between this house and the neighbour's fence
        const side = rng() < 0.5 ? -1 : 1
        a = side * rand(h.w / 2 + 0.55, h.w / 2 + 1.05)
        b = rand(-h.d / 2 + 0.5, h.d / 2 - 0.5)
        const wx = h.cx + t.x * a + n.x * b
        const wz = h.cz + t.z * a + n.z * b
        if (wx < lot.x0 + 0.5 || wx > lot.x1 - 0.5 || wz < lot.z0 + 0.5 || wz > lot.z1 - 0.5) continue
        trees.push({ x: wx, z: wz, kind: TREE_KINDS[(rng() * TREE_KINDS.length) | 0], h: rand(6.8, 10.4), spread: rand(2.6, 4.0), lean: rand(-0.08, 0.08), seed: rng() * 100, pit: false, street: false })
      }
      lot.treeCount++
    }
    // a dead one standing in the front yard on some lots, going nowhere
    if (rng() < 0.3) {
      const a = rand(-LOT / 2 + 1.1, LOT / 2 - 1.1)
      const b = LOT / 2 - rand(1.0, 1.8)
      const wx = lot.cx + t.x * a + n.x * b
      const wz = lot.cz + t.z * a + n.z * b
      // never on top of the walkway between the porch and the street
      const alongPath = Math.abs((wx - doorWorld.x) * t.x + (wz - doorWorld.z) * t.z)
      if (alongPath > 1.2 || Math.hypot(wx - doorWorld.x, wz - doorWorld.z) > 4) {
        trees.push({ x: wx, z: wz, kind: 'bare', h: rand(5.5, 8.5), spread: rand(2.0, 3.2), lean: rand(-0.12, 0.12), seed: rng() * 100, pit: false, street: false, dead: true })
        lot.treeCount++
      }
    }
  }
  // keep the porch approach clear
  for (let i = trees.length - 1; i >= 0; i--) {
    if (Math.hypot(trees[i].x - spawn.x, trees[i].z - spawn.z) < 2.6) trees.splice(i, 1)
  }

  // ---------- the exact spot you arrive on ----------
  // Out of the door, down your own walkway, and into the street at the gate —
  // the frame the wiki page opens with. Nudge it along the kerb until no lamp
  // post and no tree is close enough to sit in your face on the first frame.
  {
    const along = { x: -arrival.nz, z: arrival.nx }   // along the frontage
    let best = null
    for (const d of [4.6, 4.2, 3.8, 5.0, 3.4]) {
      for (const off of [0, 1.6, -1.6, 3.0, -3.0, 4.4, -4.4]) {
        const x = doorWorld.x + arrival.nx * d + along.x * off
        const z = doorWorld.z + arrival.nz * d + along.z * off
        if (x < 1 || z < 1 || x > WORLD - 1 || z > WORLD - 1) continue
        let clear = 9
        for (const L of lamps) clear = Math.min(clear, Math.hypot(L.x - x, L.z - z))
        for (const tr of trees) clear = Math.min(clear, Math.hypot(tr.x - x, tr.z - z))
        if (!best || clear > best.clear + 0.25) best = { x, z, clear, d }
        if (clear > 3.0) break
      }
      if (best && best.clear > 3.0) break
    }
    if (best) { spawn.x = best.x; spawn.z = best.z }
    // north-north-west: down the street, with your own kerb running away on the
    // right and the far kerb's trees closing over the road on the left
    spawn.yaw = Math.atan2(0.44, -0.9)
  }

  // ---------- power poles along the avenue ----------
  // "Following the electric powerlines has a chance to bring you to Level 113."
  // Nothing to follow here but the sag of them over the road.
  const poles = []
  const wires = []
  function poleRun(fixed, along, side) {
    // `along` is 'z' (a pole line down a north-south street) or 'x'
    const list = []
    for (let v = 12; v < WORLD - 6; v += 29) {
      const p = along === 'z'
        ? { x: fixed, z: v, h: rand(8.4, 9.2), side, along }
        : { x: v, z: fixed, h: rand(8.2, 9.0), side, along }
      poles.push(p); list.push(p)
    }
    for (let i = 0; i + 1 < list.length; i++) {
      const a = list[i], b = list[i + 1]
      for (let k = -1; k <= 1; k++) {
        wires.push(along === 'z'
          ? { z: 1, x0: a.x, z0: a.z, x1: b.x, z1: b.z, y: a.h - 0.3, off: k * 0.55 }
          : { z: 0, x0: a.x, z0: a.z, x1: b.x, z1: b.z, y: a.h - 0.3, off: k * 0.55 })
      }
    }
  }
  poleRun(AVENUE_X - (ROAD / 2 + 1.8), 'z', -1)
  poleRun(AVENUE_X + (ROAD / 2 + 1.8), 'z', 1)
  // the cross-street line that cuts over the avenue at the first intersection
  for (const s of [-1, 1]) poleRun(PITCH + ROAD / 2 + s * (ROAD / 2 + 1.9), 'x', 0)

  // ---------- the arrow signs: the only way out ----------
  const signs = []
  for (let k = 1; k <= NB; k++) {
    const z = k * PITCH - 1.5
    signs.push({
      kind: 'arrow', x: AVENUE_X + ROAD / 2 + 0.7, z,
      yaw: Math.PI,                 // face south, at whoever is walking north
      label: k === NB ? '11' : `${(NB - k) * 40 + 60}`,
      final: k === NB
    })
  }
  signs.push({ kind: 'name', x: AVENUE_X - ROAD / 2 - 0.6, z: 12, yaw: Math.PI / 2, label: 'OAK ST' })
  signs.push({ kind: 'name', x: 24, z: PITCH * 2 - 0.9, yaw: 0, label: 'MAPLE AVE' })
  signs.push({ kind: 'name', x: AVENUE_X - ROAD / 2 - 0.6, z: PITCH * 3 + 8, yaw: Math.PI / 2, label: 'OAK ST' })

  // ---------- litter, standing water, mist ----------
  const puddles = []
  for (let i = 0; i < 46; i++) {
    const r = roads[(rng() * roads.length) | 0]
    // the water gathers against the kerb, where the road is lowest
    const edge = rng() < 0.72
    const off = edge
      ? (rng() < 0.5 ? -1 : 1) * rand(ROAD / 2 - 2.0, ROAD / 2 - 0.3)
      : rand(-ROAD / 2 + 0.8, ROAD / 2 - 0.8)
    puddles.push(r.axis === 'z'
      ? { x: r.centre + off, z: rand(4, WORLD - 4), rx: rand(0.9, 3.2), rz: rand(0.7, 2.4), rot: rand(0, 3.14) }
      : { x: rand(4, WORLD - 4), z: r.centre + off, rx: rand(0.9, 3.2), rz: rand(0.7, 2.4), rot: rand(0, 3.14) })
  }
  const leaves = []
  for (let i = 0; i < 620; i++) {
    const r = roads[(rng() * roads.length) | 0]
    const off = rand(-ROAD / 2 - 2.0, ROAD / 2 + 2.0)
    leaves.push(r.axis === 'z'
      ? { x: r.centre + off, z: rand(2, WORLD - 2), rot: rand(0, 6.28), s: rand(0.09, 0.24) }
      : { x: rand(2, WORLD - 2), z: r.centre + off, rot: rand(0, 6.28), s: rand(0.09, 0.24) })
  }
  // leaves drift into the gutters and pile under the trees
  const drifts = []
  for (const tr of trees) {
    const n = 3 + ((rng() * 5) | 0)
    for (let i = 0; i < n; i++) {
      const a = rng() * 6.28, rr = rng() * (tr.spread || 2) * 0.9
      drifts.push({ x: tr.x + Math.cos(a) * rr, z: tr.z + Math.sin(a) * rr, rot: rng() * 6.28, s: rand(0.09, 0.22) })
    }
  }
  // the mist comes in patches, and the patches are where the Mangled lives.
  // Never on the porch you arrive on: that one is the whole point of the porch.
  const fog = []
  for (let i = 0; i < 22; i++) {
    let x, z, tries = 0
    do {
      x = rand(6, WORLD - 6); z = rand(6, WORLD - 6); tries++
    } while (Math.hypot(x - spawn.x, z - spawn.z) < 20 && tries < 12)
    fog.push({ x, z, r: rand(3.6, 7.2), h: rand(0.45, 1.15), drift: rng() * 10 })
  }
  fog.push({ x: AVENUE_X, z: EXIT_Z - 8, r: 7.4, h: 0.9, drift: rng() * 10 }) // the mist you have to walk into
  // hydrants at the corners you would expect them
  const hydrants = []
  for (let i = 0; i < 12; i++) {
    const r = roads[(rng() * roads.length) | 0]
    hydrants.push(r.axis === 'z'
      ? { x: r.centre + (rng() < 0.5 ? -1 : 1) * (ROAD / 2 + 1.5), z: rand(6, WORLD - 6) }
      : { x: rand(6, WORLD - 6), z: r.centre + (rng() < 0.5 ? -1 : 1) * (ROAD / 2 + 1.5) })
  }

  const exit = { x: AVENUE_X, z: EXIT_Z, halfW: ROAD / 2 - 0.7, nx: 0, nz: 1 }
  // the grass fields past the last sidewalk: step off the walkway, and Level 10
  // takes you (flavour only — nothing past the fog is built)
  const field = { x0: WORLD + 2.5, x1: WORLD + 40, z0: -6, z1: WORLD + 6 }

  return {
    seed, rng, BLOCK, ROAD, PITCH, NB, SIDEWALK, LOT, WORLD, WALL_H, AVENUE_X, EXIT_Z,
    spawn, spawnWorld: { x: spawn.x, z: spawn.z, yaw: spawn.yaw },
    roads, blocks, lots, houses, lamps, signs, puddles, leaves, drifts, fog, hydrants,
    trees, poles, wires,
    arrival, arrivalLot, doorWorld, exit, field
  }
}

export { generateLevel9 as generateLevel }
