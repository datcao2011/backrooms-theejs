import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Level 2 scenery kit. Every static part (pipe, flange, crate slat…) is baked
// into world space with a vertex colour and dropped into a bin keyed by
// material + map section (`sectionAt`), then each bin is merged into ONE mesh.
// Thousands of parts end up as a few draw calls per section, and sections
// can be culled whole.

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler()
const _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color()
const AXIS_ROT = { x: [0, 0, Math.PI / 2], y: [0, 0, 0], z: [Math.PI / 2, 0, 0] }

export function createKit(sectionAt = () => 0) {
  const bins = new Map() // `${mat}|${block}` -> geometry[]
  const frame = new THREE.Matrix4()
  let block = 0

  function push(mat, color, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const n = geo.attributes.position.count
    if (!geo.attributes.color) {
      const col = new Float32Array(n * 3)
      _c.set(color)
      for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    }
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s).premultiply(frame)
    geo.applyMatrix4(_m)
    const key = `${mat}|${block}`
    if (!bins.has(key)) bins.set(key, [])
    bins.get(key).push(geo)
  }
  const scaleUV = (geo, u, v) => {
    const a = geo.attributes.uv
    for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * u, a.getY(i) * v)
    return geo
  }

  const kit = {
    // local +z = out of the wall, +x = along it, origin on the floor
    at(x, z, nx = 0, nz = 1, y = 0) {
      frame.makeRotationY(Math.atan2(nx, nz)).setPosition(x, y, z)
      block = sectionAt(x, z)
      return kit
    },
    bin(x, z) { block = sectionAt(x, z); return kit }, // re-aim the bin only (world-space parts)
    push,
    box(mat, color, w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
      const g = new THREE.BoxGeometry(w, h, d)
      const k = Math.max(w, h, d)
      push(mat, color, scaleUV(g, Math.max(0.25, k * 0.8), Math.max(0.25, k * 0.8)), x, y, z, rx, ry, rz)
      return kit
    },
    cyl(mat, color, r, len, axis, x = 0, y = 0, z = 0, seg = 10, r2 = r, open = false) {
      const g = new THREE.CylinderGeometry(r2, r, len, seg, 1, open)
      const a = AXIS_ROT[axis]
      push(mat, color, scaleUV(g, 1, Math.max(0.3, len)), x, y, z, a[0], a[1], a[2])
      return kit
    },
    // free-standing pipe between two world-ish points in the current frame
    rod(mat, color, r, ax, ay, az, bx, by, bz, seg = 6) {
      const d = new THREE.Vector3(bx - ax, by - ay, bz - az)
      const len = d.length()
      if (len < 1e-4) return kit
      const g = scaleUV(new THREE.CylinderGeometry(r, r, len, seg, 1, true), 1, Math.max(0.3, len))
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()))
      push(mat, color, g, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2)
      return kit
    },
    torus(mat, color, R, r, axis, x = 0, y = 0, z = 0, seg = 18) {
      const g = new THREE.TorusGeometry(R, r, r < 0.016 ? 4 : 6, seg)
      const rot = axis === 'x' ? [0, Math.PI / 2, 0] : axis === 'y' ? [Math.PI / 2, 0, 0] : [0, 0, 0]
      push(mat, color, g, x, y, z, rot[0], rot[1], rot[2])
      return kit
    },
    ball(mat, color, r, x = 0, y = 0, z = 0, sy = 1) {
      const g = r < 0.14 ? new THREE.SphereGeometry(r, 8, 5) : new THREE.SphereGeometry(r, 12, 8)
      if (sy !== 1) g.scale(1, sy, 1)
      push(mat, color, g, x, y, z)
      return kit
    },
    // plane facing local +z; uv = [u0,v0,u1,v1]
    plane(mat, color, w, h, x = 0, y = 0, z = 0, uv = null, rx = 0, ry = 0, rz = 0) {
      const g = new THREE.PlaneGeometry(w, h)
      if (uv) {
        const a = g.attributes.uv
        for (let i = 0; i < a.count; i++) a.setXY(i, uv[0] + a.getX(i) * (uv[2] - uv[0]), uv[1] + a.getY(i) * (uv[3] - uv[1]))
      }
      push(mat, color, g, x, y, z, rx, ry, rz)
      return kit
    },
    // red hand-wheel on a stem
    valve(x, y, z, R = 0.13, color = 0x8f2a1e) {
      kit.torus('paint', color, R, 0.014, 'z', x, y, z + 0.09, 14)
      for (let i = 0; i < 3; i++) kit.box('paint', color, R * 1.9, 0.016, 0.012, x, y, z + 0.09, 0, 0, i * Math.PI / 3)
      return kit.cyl('rust', 0xb0aca2, 0.018, 0.12, 'z', x, y, z + 0.03, 6)
    },
    // materials: { name: { mat, cast?, receive?, order? } }
    flush(group, materials, track) {
      const out = []
      for (const [key, list] of bins) {
        const def = materials[key.slice(0, key.indexOf('|'))]
        const geo = mergeGeometries(list)
        list.forEach((g) => g.dispose())
        if (track) track(geo, 'geo')
        const mesh = new THREE.Mesh(geo, def.mat)
        mesh.castShadow = !!def.cast
        mesh.receiveShadow = def.receive !== false
        if (def.order) mesh.renderOrder = def.order
        mesh.matrixAutoUpdate = false
        group.add(mesh)
        out.push(mesh)
      }
      bins.clear()
      return out
    }
  }
  return kit
}

// ============================ tunnel machinery ============================
// All stay within 0.52 m of the wall and fill it floor to ceiling.
const PAINTS = [0x55695b, 0x5b6a73, 0x8f7038, 0x75402f, 0xa39b82, 0x4b5350]
const DARK = 0x3a3835

export function machine(kit, m, rng) {
  const H = m.h
  const paint = PAINTS[(rng() * PAINTS.length) | 0]
  const wheels = []
  kit.at(m.x, m.z, m.nx, m.nz)
  // everyone gets a header pipe and a couple of risers
  kit.cyl('rust', 0xc2b8aa, 0.075, 2.36, 'x', 0, H - 0.36, 0.17, 10)
  kit.cyl('rust', 0x9d958a, 0.045, 2.36, 'x', 0, H - 0.58, 0.12, 8)
  if (m.type === 0) { // pump set
    kit.box('concreteBase', 0x9a978e, 2.0, 0.24, 0.5, 0, 0.12, 0.25)
    kit.cyl('paint', paint, 0.21, 1.0, 'x', -0.32, 0.5, 0.27, 16)
    for (const x of [-0.84, -0.32, 0.2]) kit.cyl('rust', 0xb7afa2, 0.245, 0.05, 'x', x, 0.5, 0.27, 16)
    kit.box('paint', DARK, 0.34, 0.42, 0.36, 0.44, 0.46, 0.24)
    kit.cyl('rust', 0xb9ae9e, 0.09, H - 0.62, 'y', 0.78, (H - 0.62) / 2 + 0.24, 0.24, 12)
    for (const y of [0.9, 1.75]) kit.cyl('rust', 0x8f877b, 0.125, 0.05, 'y', 0.78, y, 0.24, 12)
    kit.valve(0.78, 1.3, 0.32, 0.15)
    kit.box('paint', PAINTS[4], 0.72, 0.56, 0.12, -0.38, 1.5, 0.07)
    kit.plane('gauge', 0xffffff, 0.64, 0.48, -0.38, 1.5, 0.132)
    kit.rod('rust', 0x9a8f80, 0.025, -0.6, 1.22, 0.1, -0.6, 0.7, 0.26)
    kit.box('glow', rng() < 0.5 ? new THREE.Color(1.6, 0.25, 0.1) : new THREE.Color(0.2, 1.3, 0.35), 0.03, 0.03, 0.02, 0.05, 1.72, 0.05)
  } else if (m.type === 1) { // receiver tanks
    for (const [x, r, h] of [[-0.55, 0.25, 1.75], [0.12, 0.2, 1.4]]) {
      kit.cyl('paint', paint, r, h, 'y', x, 0.3 + h / 2, 0.27, 18)
      kit.ball('paint', paint, r, x, 0.3 + h, 0.27, 0.45)
      for (const k of [0.15, 0.5, 0.85]) kit.torus('rust', 0xa89f92, r + 0.004, 0.012, 'y', x, 0.3 + h * k, 0.27)
      for (const s of [-1, 1]) kit.box('rust', DARK, 0.05, 0.34, 0.05, x + s * r * 0.7, 0.17, 0.27)
      kit.cyl('rust', 0xb0a698, 0.05, H - h - 0.6, 'y', x, 0.3 + h + (H - h - 0.6) / 2, 0.24, 8)
    }
    for (const s of [-1, 1]) kit.box('rust', 0xa39a8c, 0.03, 2.3, 0.03, 0.72 + s * 0.17, 1.15, 0.2)
    for (let y = 0.25; y < 2.3; y += 0.27) kit.box('rust', 0xa39a8c, 0.34, 0.022, 0.022, 0.72, y, 0.2)
    kit.valve(0.12, 0.62, 0.45, 0.09, 0x2f5f86)
  } else if (m.type === 2) { // switchgear
    kit.box('paint', paint, 1.96, 2.02, 0.4, 0, 1.01, 0.2)
    kit.box('matte', 0x14130f, 1.98, 0.07, 0.42, 0, 0.035, 0.2)
    for (let i = 0; i < 3; i++) {
      const x = -0.65 + i * 0.65
      kit.box('paint', _c.set(paint).multiplyScalar(1.18).getHex(), 0.58, 1.78, 0.025, x, 1.07, 0.41)
      kit.box('rust', 0x8f887c, 0.03, 0.16, 0.05, x + 0.22, 1.05, 0.44)
      for (let k = 0; k < 5; k++) kit.box('matte', 0x100f0d, 0.36, 0.014, 0.006, x, 0.34 + k * 0.045, 0.425)
      if (rng() < 0.55) kit.box('glow', [new THREE.Color(1.5, 0.2, 0.08), new THREE.Color(0.15, 1.2, 0.3), new THREE.Color(1.5, 0.8, 0.12)][(rng() * 3) | 0], 0.026, 0.026, 0.02, x - 0.18, 1.78, 0.425)
    }
    kit.plane('gauge', 0xffffff, 0.46, 0.4, 0, 1.52, 0.424)
    for (let i = 0; i < 5; i++) kit.cyl('rust', 0x8b8377, 0.028, H - 2.02, 'y', -0.7 + i * 0.35 + (rng() - 0.5) * 0.1, 2.02 + (H - 2.02) / 2, 0.14 + (i % 2) * 0.1, 6)
  } else { // Macchina: grown back, driving nothing
    kit.box('rust', 0x6d675e, 2.0, 0.16, 0.48, 0, 0.08, 0.25)
    for (const x of [-0.92, 0.95]) {
      kit.box('rust', 0x7a736a, 0.1, 1.9, 0.12, x, 1.05, 0.13)
      kit.box('rust', 0x7a736a, 0.1, 0.1, 0.4, x, 0.72, 0.28)
    }
    kit.box('rust', 0x7a736a, 2.0, 0.1, 0.12, 0, 1.98, 0.13)
    kit.cyl('paint', 0x31302d, 0.17, 0.62, 'x', -0.52, 1.36, 0.27, 16)
    kit.cyl('rust', 0xcfc6b8, 0.03, 0.9, 'x', 0.05, 1.36, 0.27, 8)
    kit.box('rust', 0x57524b, 0.5, 0.42, 0.34, -0.55, 0.38, 0.27)
    kit.torus('rust', 0x8a8174, 0.17, 0.03, 'z', -0.55, 0.86, 0.3, 20)
    wheels.push({ x: 0.45, y: 1.12, z: 0.4, r: 0.52, spin: rng() < 0.6 ? 0.5 + rng() * 1.6 : 0 })
    kit.cyl('rust', 0x8a8174, 0.05, 0.4, 'z', 0.45, 1.12, 0.22, 10)
  }
  return wheels
}

// ============================ loose props ============================
const DRUMS = [0x2f5a74, 0x7a2f22, 0x4c5a3c, 0x8a6a2a, 0x3d3b38]
export function prop(kit, p, rng) {
  kit.at(p.x, p.z, p.nx, p.nz)
  const cardboard = () => [0x9c7a4c, 0x86683f, 0xa98b5e][(rng() * 3) | 0]
  if (p.type === 'drum') {
    const c = DRUMS[(rng() * DRUMS.length) | 0]
    kit.cyl('paint', c, 0.28, 0.86, 'y', 0, 0.43, 0, 18)
    for (const y of [0.03, 0.3, 0.58, 0.85]) kit.torus('rust', 0x8d867b, 0.282, 0.013, 'y', 0, y, 0)
    kit.cyl('rust', 0x57534c, 0.262, 0.012, 'y', 0, 0.865, 0, 18)
    kit.cyl('rust', 0xaaa294, 0.035, 0.03, 'y', 0.14, 0.88, 0.05, 8)
  } else if (p.type === 'toolbox') {
    kit.box('paint', 0x9a2a1c, 0.44, 0.17, 0.2, 0, 0.085, 0)
    kit.box('paint', 0x7f2115, 0.45, 0.05, 0.21, 0, 0.195, 0)
    kit.box('rust', 0xb7b0a4, 0.2, 0.02, 0.03, 0, 0.25, 0)
    kit.rod('rust', 0xc9c2b6, 0.012, 0.35, 0.013, 0.16, 0.62, 0.013, 0.05)
    kit.rod('rust', 0xc9c2b6, 0.01, -0.33, 0.012, 0.2, -0.45, 0.012, -0.02)
  } else if (p.type === 'boxes') {
    kit.box('matte', cardboard(), 0.52, 0.4, 0.44, -0.08, 0.2, 0, 0, rng() * 0.3, 0)
    kit.box('matte', cardboard(), 0.36, 0.28, 0.34, -0.02, 0.54, 0.02, 0, rng() * 0.9, 0)
    kit.box('matte', 0xcbbf9a, 0.53, 0.01, 0.06, -0.08, 0.405, 0, 0, 0, 0)
  } else if (p.type === 'ladder') {
    for (const s of [-1, 1]) {
      kit.rod('paint', 0xb9a15a, 0.022, s * 0.22, 0, 0.24, s * 0.16, 1.72, -0.22)
      kit.rod('paint', 0x8f8a80, 0.016, s * 0.2, 0, -0.2, s * 0.16, 1.5, -0.2)
    }
    for (let i = 1; i < 7; i++) { const k = i / 7; kit.box('paint', 0x97917f, 0.42 - k * 0.09, 0.02, 0.09, 0, 1.72 * k, 0.24 - 0.46 * k) }
  } else if (p.type === 'chair') {
    kit.box('paint', 0x4d5a52, 0.4, 0.025, 0.36, 0, 0.44, 0.02)
    kit.box('paint', 0x4d5a52, 0.4, 0.22, 0.022, 0, 0.78, -0.2, -0.15)
    for (const s of [-1, 1]) {
      kit.rod('rust', 0xa7a094, 0.011, s * 0.2, 0, 0.22, s * 0.2, 0.9, -0.22)
      kit.rod('rust', 0xa7a094, 0.011, s * 0.18, 0, -0.2, s * 0.18, 0.46, 0.18)
    }
  } else if (p.type === 'planks') {
    for (let i = 0; i < 6; i++) kit.box('wood', 0xa89a84, 1.15 + rng() * 0.3, 0.035, 0.14, (rng() - 0.5) * 0.12, 0.02 + ((i / 2) | 0) * 0.038, (i % 2 ? 0.075 : -0.075), 0, (rng() - 0.5) * 0.12)
  } else if (p.type === 'trolley') {
    kit.box('wood', 0x9b8a70, 0.98, 0.045, 0.6, 0, 0.21, 0)
    kit.box('rust', 0x7f786d, 1.0, 0.03, 0.62, 0, 0.18, 0)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.cyl('matte', 0x171614, 0.075, 0.04, 'z', sx * 0.38, 0.075, sz * 0.24, 12)
    for (const s of [-1, 1]) kit.rod('rust', 0xa49c8f, 0.015, 0.48, 0.2, s * 0.24, 0.56, 0.95, s * 0.24)
    kit.rod('rust', 0xa49c8f, 0.015, 0.56, 0.95, -0.24, 0.56, 0.95, 0.24)
    kit.box('matte', cardboard(), 0.42, 0.3, 0.4, -0.2, 0.385, 0, 0, rng() * 0.4)
    kit.torus('matte', 0x23211d, 0.15, 0.035, 'y', 0.22, 0.26, 0.05, 16)
  } else if (p.type === 'parts') {
    kit.torus('rust', 0xa59c8f, 0.2, 0.035, 'x', -0.12, 0.22, -0.12, 16)
    kit.torus('rust', 0x8b8377, 0.13, 0.03, 'y', 0.12, 0.03, 0.08, 14)
    kit.cyl('rust', 0xb3aa9c, 0.05, 0.5, 'x', 0.05, 0.05, -0.05, 8)
    kit.box('rust', 0x6e675d, 0.18, 0.12, 0.14, 0.28, 0.06, -0.1, 0, 0.6)
  } else if (p.type === 'cord') {
    for (let i = 0; i < 4; i++) kit.torus('matte', 0xa8551c, 0.15 + i * 0.016, 0.009, 'y', (rng() - 0.5) * 0.03, 0.01 + i * 0.012, (rng() - 0.5) * 0.03, 18)
    kit.rod('matte', 0xa8551c, 0.009, 0.16, 0.01, 0, 0.75, 0.01, -0.1)
    kit.box('matte', 0x1b1a17, 0.07, 0.04, 0.05, 0.78, 0.02, -0.1)
  }
}

// ============================ room set pieces ============================
export function roomItem(kit, it, rng, H) {
  kit.at(it.x, it.z, it.nx, it.nz)
  const paint = PAINTS[(rng() * PAINTS.length) | 0]
  if (it.item === 'turbine') {
    kit.box('concreteBase', 0x98958c, 2.6, 0.3, 1.3, 0, 0.15, 0.66)
    kit.cyl('paint', paint, 0.55, 1.5, 'x', -0.35, 0.95, 0.66, 24)
    for (const x of [-1.1, -0.35, 0.4]) kit.cyl('rust', 0xb5ab9d, 0.61, 0.07, 'x', x, 0.95, 0.66, 24)
    kit.cyl('paint', 0x3a3a38, 0.36, 0.6, 'x', 0.76, 0.95, 0.66, 18)
    for (let i = 0; i < 6; i++) kit.cyl('rust', 0x8e867a, 0.38, 0.02, 'x', 0.55 + i * 0.09, 0.95, 0.66, 18)
    kit.cyl('rust', 0xb9ae9f, 0.13, H - 1.4, 'y', -0.35, 1.4 + (H - 1.4) / 2, 0.55, 12)
    for (const y of [2.0, 3.1]) kit.cyl('rust', 0x8f877b, 0.18, 0.06, 'y', -0.35, y, 0.55, 12)
    kit.valve(-0.35, 2.5, 0.68, 0.2)
    kit.box('paint', PAINTS[4], 0.6, 0.5, 0.1, 0.85, 1.9, 0.05); kit.plane('gauge', 0xffffff, 0.54, 0.44, 0.85, 1.9, 0.102)
  } else if (it.item === 'boiler') {
    kit.cyl('paint', 0x6d4a3a, 0.7, 2.5, 'y', 0, 1.35, 0.75, 24)
    kit.ball('paint', 0x6d4a3a, 0.7, 0, 2.6, 0.75, 0.4)
    for (const y of [0.3, 1.1, 1.9, 2.5]) kit.torus('rust', 0xaba091, 0.705, 0.025, 'y', 0, y, 0.75, 26)
    kit.box('rust', 0x5c564e, 0.56, 0.46, 0.14, 0, 0.62, 1.42)
    kit.box('glow', new THREE.Color(2.2, 0.62, 0.12), 0.4, 0.05, 0.02, 0, 0.55, 1.495)
    kit.box('glow', new THREE.Color(1.8, 0.42, 0.08), 0.4, 0.035, 0.02, 0, 0.67, 1.495)
    kit.cyl('rust', 0xb8ad9e, 0.16, H - 2.8, 'y', 0, 2.8 + (H - 2.8) / 2, 0.75, 12)
    kit.cyl('rust', 0xa79d90, 0.06, H, 'y', 0.85, H / 2, 0.2, 8); kit.cyl('rust', 0xa79d90, 0.06, H, 'y', -0.9, H / 2, 0.24, 8)
    kit.valve(0.85, 1.4, 0.28, 0.14)
    kit.plane('gauge', 0xffffff, 0.34, 0.3, 0, 1.55, 1.46)
  } else if (it.item === 'rack') {
    for (const x of [-1.25, 0, 1.25]) for (const z of [0.06, 0.62]) kit.box('rust', 0x857d72, 0.05, 2.1, 0.05, x, 1.05, z)
    for (const y of [0.22, 0.95, 1.68]) {
      kit.box('rust', 0x9b9387, 2.56, 0.035, 0.62, 0, y, 0.34)
      for (let i = 0; i < 4; i++) {
        if (rng() < 0.25) continue
        const w = 0.32 + rng() * 0.22, h = 0.2 + rng() * 0.3
        kit.box('matte', [0x9c7a4c, 0x86683f, 0x5c6468, 0xa98b5e][(rng() * 4) | 0], w, h, 0.4, -0.93 + i * 0.62, y + 0.02 + h / 2, 0.34, 0, (rng() - 0.5) * 0.3)
      }
    }
  } else if (it.item === 'pallet') {
    for (let i = 0; i < 5; i++) kit.box('wood', 0x8f7e66, 1.1, 0.025, 0.14, 0, 0.13, 0.1 + i * 0.19)
    for (const x of [-0.5, 0, 0.5]) kit.box('wood', 0x7d6d57, 0.08, 0.1, 0.9, x, 0.06, 0.48)
    for (let i = 0; i < 5; i++) {
      const s = 0.36 + rng() * 0.14
      kit.box('matte', [0x9c7a4c, 0x86683f, 0xa98b5e][(rng() * 3) | 0], s, s * 0.85, s, (i % 2 ? 0.27 : -0.26) + (rng() - 0.5) * 0.05, 0.145 + s * 0.425 + (i > 3 ? 0.4 : 0), (i % 4) > 1 ? 0.7 : 0.28, 0, (rng() - 0.5) * 0.25)
    }
  } else if (it.item === 'cabinet') {
    for (let i = 0; i < 3; i++) {
      const x = -0.88 + i * 0.88
      kit.box('paint', paint, 0.85, 2.15, 0.52, x, 1.075, 0.27)
      kit.box('paint', _c.set(paint).multiplyScalar(1.2).getHex(), 0.74, 1.9, 0.02, x, 1.1, 0.54)
      kit.box('rust', 0x8f887c, 0.03, 0.2, 0.05, x + 0.3, 1.1, 0.57)
      if (i !== 1) kit.plane('gauge', 0xffffff, 0.5, 0.42, x, 1.6, 0.552)
      kit.box('glow', i % 2 ? new THREE.Color(0.15, 1.2, 0.3) : new THREE.Color(1.5, 0.22, 0.08), 0.03, 0.03, 0.02, x - 0.28, 1.95, 0.55)
      kit.cyl('rust', 0x8b8377, 0.05, H - 2.15, 'y', x, 2.15 + (H - 2.15) / 2, 0.2, 8)
    }
  } else if (it.item === 'desk') {
    kit.box('wood', 0x9a8768, 1.7, 0.05, 0.72, 0, 0.74, 0.42)
    for (const x of [-0.78, 0.78]) for (const z of [0.12, 0.72]) kit.box('rust', 0x7f786d, 0.05, 0.72, 0.05, x, 0.36, z)
    kit.box('paint', 0xa8a28f, 0.42, 0.34, 0.36, 0.5, 0.94, 0.36) // CRT
    kit.box('glow', new THREE.Color(0.16, 0.62, 0.24), 0.3, 0.22, 0.01, 0.5, 0.95, 0.545)
    kit.box('paint', 0x979180, 0.42, 0.025, 0.15, 0.48, 0.78, 0.66)
    kit.plane('paperM', 0xffffff, 0.21, 0.3, -0.2, 0.768, 0.45, null, -Math.PI / 2, 0, 0.4)
    kit.plane('paperM', 0xffffff, 0.21, 0.3, -0.5, 0.769, 0.5, null, -Math.PI / 2, 0, -0.3)
    kit.cyl('paint', 0xc4beb0, 0.04, 0.09, 'y', -0.05, 0.81, 0.6, 10)
  } else if (it.item === 'sofa') {
    kit.box('matte', 0x4e4433, 2.0, 0.24, 0.76, 0, 0.26, 0.44)
    kit.box('matte', 0x453c2d, 2.0, 0.5, 0.2, 0, 0.62, 0.14, -0.12)
    for (const x of [-0.95, 0.95]) kit.box('matte', 0x40382a, 0.2, 0.5, 0.78, x, 0.36, 0.44)
    kit.box('matte', 0x5b7088, 1.1, 0.05, 0.7, 0.2, 0.4, 0.46, 0.03, 0.1) // blanket
  }
}

// ============================ doors ============================
export function doorFrame(kit, w, h, color = 0x6f6a60) {
  for (const s of [-1, 1]) kit.box('paint', color, 0.09, h + 0.09, 0.14, s * (w / 2 + 0.045), (h + 0.09) / 2, 0.02)
  kit.box('paint', color, w + 0.18, 0.09, 0.14, 0, h + 0.045, 0.02)
}
// leaf centred on x0, face at local z = +t/2 (+ = towards the tunnel)
export function doorLeaf(kit, d, x0 = 0, z0 = 0) {
  const { w, h } = d
  kit.box('paint', d.tint, w, h, 0.06, x0, h / 2, z0)
  const f = z0 + 0.03
  if (d.kind === 'rainbow') {
    const cols = [0xc0392b, 0xd9822b, 0xd8b62c, 0x3f9a5c, 0x2f6fb8, 0x6a3fa0]
    cols.forEach((c, i) => kit.box('paint', c, w * 0.94, h * 0.13, 0.012, x0, h * (0.12 + i * 0.152), f))
    // a painted smile. it is only paint
    kit.box('matte', 0x111111, 0.09, 0.2, 0.01, x0 - 0.3, h * 0.72, f + 0.012); kit.box('matte', 0x111111, 0.09, 0.2, 0.01, x0 + 0.3, h * 0.72, f + 0.012)
    for (let i = 0; i < 9; i++) { const a = Math.PI * (1.12 + i / 8 * 0.76); kit.box('matte', 0x111111, 0.13, 0.05, 0.01, x0 + Math.cos(a) * 0.5, h * 0.62 + Math.sin(a) * 0.42, f + 0.012, 0, 0, a + Math.PI / 2) }
  } else if (d.embossed) {
    const hi = _c.set(d.tint).multiplyScalar(0.86).getHex()
    for (const sx of [-1, 1]) for (const y of d.window ? [0.28, 0.72] : [0.28, 0.72, 1.16, 1.6]) {
      kit.box('paint', hi, w * 0.36, 0.34, 0.016, x0 + sx * w * 0.225, y, f)
    }
  } else {
    kit.box('paint', _c.set(d.tint).multiplyScalar(0.8).getHex(), w * 0.88, 0.2, 0.012, x0, 0.18, f) // kick plate
  }
  if (d.window) {
    kit.box('matte', 0x25231f, 0.44, 0.5, 0.014, x0, h * 0.74, f)
    kit.box('matte', 0x020202, 0.36, 0.42, 0.016, x0, h * 0.74, f + 0.002)
  }
  kit.box('rust', 0xb7afa2, 0.03, 0.16, 0.05, x0 + w / 2 - 0.09, 1.02, f + 0.02)
  kit.box('rust', 0xc6beb1, 0.12, 0.022, 0.022, x0 + w / 2 - 0.13, 1.04, f + 0.05)
}
