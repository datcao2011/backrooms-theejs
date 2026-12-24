import { mulberry32 } from './level0.js'

// Level 69 — "The Road Trip of Affliction" (data only).
//
// A dead-straight interstate pinned between two stained concrete walls and
// drowned in a fog thick enough to swallow the far lane. There is no traffic,
// no skyline, no moon: the only light on the road is whatever you carry, plus
// the hazard blinkers of the cars nobody came back for.
//
// You come to in the open driver's door of a car you do not remember parking.
// The road is not the danger. The road is empty. The danger is the ten metres
// between one car's bubble of safety and the next, because the fog does not
// like cars, and the things that live above the fog do not like you.
//
// Walk the road, car to car, to the service tunnel cut into the east wall at
// the far end. It is the only way off this level.
//
// Cluster contents (buildLevel69.js) own meshes, colliders and behaviour;
// consequences (sanity, toasts, sound) belong to main.js via `events`.

export const ROAD_HALF = 7.2     // centreline → inner face of the concrete wall
export const WALL_H = 4.7        // the walls are taller than the lamp heads
export const LEN = 260           // the road runs from z = 0 to z = LEN
export const MEDIAN_HALF = 0.45  // poured centre barrier — do not get too close
export const SAFE_R = 5.8        // the bubble a parked car casts over the asphalt
export const TUNNEL = { z0: 240.5, z1: 253, x0: ROAD_HALF, x1: 27.5, crossX: 20.5, h: 3.6 }

const CAR_PAINT = [0x6d2b24, 0x2c3a46, 0x8a8378, 0x3d4a34, 0x5a4a5e, 0x7c6a4a, 0x1f2528, 0x8f9a9e]

export function generateLevel69(seed) {
  const rng = mulberry32(seed)
  const rand = (a, b) => a + rng() * (b - a)

  // ---------- the cars ----------
  // One every 23–30 m, alternating carriageways, angled as if the driver had
  // given up mid-lane change. Hazards still blinking on almost all of them:
  // in this fog they are the only road signs that mean anything.
  const cars = []
  let z = 15
  let side = 1
  while (z < 234) {
    const dir = side > 0 ? 0 : Math.PI // which way the machine was pointed
    cars.push({
      i: cars.length,
      x: side * rand(2.7, 4.3),
      z,
      dir,
      rot: dir + rand(-0.09, 0.06),
      model: (rng() * 3) | 0,
      paint: CAR_PAINT[(rng() * CAR_PAINT.length) | 0],
      hazards: true,
      headlights: false,
      dome: rng() < 0.45,
      doorOpen: rng() < 0.4,
      tipped: false,
      note: null,
      pickup: null
    })
    z += rand(23, 30)
    side = -side
  }
  const last = cars.length - 1
  // the car you wake in: driver's door hanging open, headlights still working
  cars[0].headlights = true
  cars[0].doorOpen = true
  cars[0].dome = true
  cars[0].note = 'l69-fragment'
  // a survivor's kit, and the second note
  cars[2].pickup = 'almond'
  cars[2].note = 'l69-driver'
  cars[3].pickup = 'energy'
  cars[5].pickup = 'almond'
  cars[6].pickup = 'battery'
  // the one that went over
  if (cars[4]) cars[4].tipped = true
  // the last car's headlights still face the tunnel — follow them home
  cars[last].headlights = true

  // the player comes to standing in the open driver's door of cars[0]
  const c0 = cars[0]
  const doorSide = c0.dir === 0 ? -1 : 1
  const spawn = { x: c0.x + doorSide * 1.75, z: c0.z - 1.1, yaw: Math.PI }

  // ---------- lamp standards ----------
  // Sodium heads on single arms, every ~27 m, alternating sides. Two of them
  // are still dying; the rest are dead and only silhouette the fog.
  const lamps = []
  for (let lz = 26, i = 0; lz < LEN - 10; lz += 27, i++) {
    const s = i % 2 === 0 ? -1 : 1
    lamps.push({
      x: s * (ROAD_HALF - 0.55),
      z: lz,
      side: s,
      h: rand(8.6, 9.6),
      arm: 2.5,
      dying: i === 2 || i === 6,
      flicker: rand(0, 10)
    })
  }

  // ---------- things that stopped here ----------
  // A coach burnt down to its ribs across the west carriageway, a box truck
  // nosed into the wall, plus the usual roadside litter of a road that has
  // not seen a living driver in a very long time.
  const wrecks = [
    { kind: 'coach', x: -3.9, z: 116, rot: 0.19 },
    { kind: 'truck', x: 4.3, z: 76, rot: -0.12 },
    { kind: 'sedan', x: -4.4, z: 190, rot: 0.34 }
  ]
  const cones = []
  for (let i = 0; i < 34; i++) cones.push({ x: rand(-ROAD_HALF + 0.6, ROAD_HALF - 0.6), z: rand(6, LEN - 16), rot: rand(0, 6.28) })
  const barrels = []
  for (let i = 0; i < 12; i++) {
    const s = rng() < 0.5 ? -1 : 1
    barrels.push({ x: s * rand(ROAD_HALF - 1.6, ROAD_HALF - 0.7), z: rand(10, LEN - 20), tipped: rng() < 0.5, rot: rand(0, 6.28) })
  }
  const tyres = []
  for (let i = 0; i < 16; i++) tyres.push({ x: rand(-ROAD_HALF + 0.9, ROAD_HALF - 0.9), z: rand(12, LEN - 14), y: rng() < 0.25 ? 0.34 : 0.12 })
  // standing water: black mirrors that hold the headlights
  const puddles = []
  for (let i = 0; i < 26; i++) {
    puddles.push({ x: rand(-ROAD_HALF + 1.2, ROAD_HALF - 1.2), z: rand(8, LEN - 12), rx: rand(0.8, 2.6), rz: rand(0.6, 2.1), rot: rand(0, 3.14) })
  }
  // paper, plastic and glass: cheap parallax against the fog
  const litter = []
  for (let i = 0; i < 120; i++) litter.push({ x: rand(-ROAD_HALF + 0.5, ROAD_HALF - 0.5), z: rand(4, LEN - 8), rot: rand(0, 6.28), s: rand(0.1, 0.34) })

  // ---------- the service tunnel in the east wall ----------
  const tunnelLights = []
  for (let x = TUNNEL.x0 + 1.4; x < TUNNEL.x1 - 1; x += 2.1) tunnelLights.push({ x })

  const exit = {
    axis: 'x',
    x: TUNNEL.crossX,
    z0: TUNNEL.z0 + 1.1,
    z1: TUNNEL.z1 - 1.1,
    nx: 1,
    nz: 0
  }

  return {
    seed, rng, ROAD_HALF, WALL_H, LEN, MEDIAN_HALF, SAFE_R, TUNNEL,
    spawn, spawnWorld: { x: spawn.x, z: spawn.z, yaw: spawn.yaw },
    cars, lamps, wrecks, cones, barrels, tyres, puddles, litter, tunnelLights, exit,
    carCount: cars.length
  }
}
