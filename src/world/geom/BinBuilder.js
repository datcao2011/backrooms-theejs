import * as THREE from 'three'

// One geometry accumulator per material.
//
// Levels that build a lot of static detail (Level 9's infinite suburb: a few
// hundred boxes, cylinders and canopies per 36 m block) cannot afford to make a
// THREE.BoxGeometry per plank and then merge them: at ~25 µs per geometry the
// merge is not the expensive part, the *construction* is. Everything here writes
// straight into growable typed arrays instead, so a bin costs one pass of float
// writes and bakes into exactly one BufferGeometry — same "one draw call per
// material" result as mergeGeometries, roughly ten times faster to fill.
//
// Conventions:
//   * world space unless a Matrix4 is passed in (rigid + optional scale; normals
//     are normalised after the transform, which is close enough for the flattened
//     canopies and squashed roofs that use it),
//   * colours are already-linear floats — callers pass THREE.Color.r/g/b,
//   * `uvPer` is metres per texture repeat, i.e. world-scaled UVs on box faces.

const FPV = 11 // floats per vertex: px,py,pz, nx,ny,nz, u,v, r,g,b

export class BinBuilder {
  constructor(name = '') {
    this.name = name
    this.nv = 0
    this.ni = 0
    this.pos = new Float32Array(0)
    this.nor = new Float32Array(0)
    this.uv = new Float32Array(0)
    this.col = new Float32Array(0)
    this.index = new Uint32Array(0)
  }

  get empty() { return this.nv === 0 }

  reset() { this.nv = 0; this.ni = 0 }

  _reserveV(n) {
    const need = this.nv + n
    if (need * 3 <= this.pos.length) return
    const cap = Math.max(need, (this.pos.length / 3) * 2, 256) | 0
    const pos = new Float32Array(cap * 3); pos.set(this.pos); this.pos = pos
    const nor = new Float32Array(cap * 3); nor.set(this.nor); this.nor = nor
    const uv = new Float32Array(cap * 2); uv.set(this.uv); this.uv = uv
    const col = new Float32Array(cap * 3); col.set(this.col); this.col = col
  }

  _reserveI(n) {
    const need = this.ni + n
    if (need <= this.index.length) return
    const cap = Math.max(need, this.index.length * 2, 512) | 0
    const idx = new Uint32Array(cap); idx.set(this.index); this.index = idx
  }

  vert(x, y, z, nx, ny, nz, u, v, r, g, b) {
    this._reserveV(1)
    const i = this.nv++
    const p = i * 3
    this.pos[p] = x; this.pos[p + 1] = y; this.pos[p + 2] = z
    this.nor[p] = nx; this.nor[p + 1] = ny; this.nor[p + 2] = nz
    this.uv[i * 2] = u; this.uv[i * 2 + 1] = v
    this.col[p] = r; this.col[p + 1] = g; this.col[p + 2] = b
    return i
  }

  tri(a, b, c) {
    this._reserveI(3)
    const i = this.ni
    this.index[i] = a; this.index[i + 1] = b; this.index[i + 2] = c
    this.ni = i + 3
  }

  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d) }

  // Bake. Returns null for an empty bin so callers can skip the mesh entirely.
  toGeometry() {
    if (!this.nv) return null
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.subarray(0, this.nv * 3).slice(), 3))
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.subarray(0, this.nv * 3).slice(), 3))
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.subarray(0, this.nv * 2).slice(), 2))
    g.setAttribute('color', new THREE.BufferAttribute(this.col.subarray(0, this.nv * 3).slice(), 3))
    g.setIndex(new THREE.BufferAttribute(this.index.subarray(0, this.ni).slice(), 1))
    g.computeBoundingSphere()
    return g
  }
}

// ---------- transform plumbing ----------
// A bin has a *current matrix*: primitives are emitted in local space and
// multiplied through it. That keeps the primitive code short and lets callers
// nest frames (house-local → world) without allocating per primitive.
export function setTransform(bin, m) { bin._m = m || null }

function xv(bin, x, y, z, nx, ny, nz, u, v, r, g, b) {
  const m = bin._m
  if (!m) return bin.vert(x, y, z, nx, ny, nz, u, v, r, g, b)
  const e = m.elements
  const X = e[0] * x + e[4] * y + e[8] * z + e[12]
  const Y = e[1] * x + e[5] * y + e[9] * z + e[13]
  const Z = e[2] * x + e[6] * y + e[10] * z + e[14]
  let NX = e[0] * nx + e[4] * ny + e[8] * nz
  let NY = e[1] * nx + e[5] * ny + e[9] * nz
  let NZ = e[2] * nx + e[6] * ny + e[10] * nz
  const l = Math.hypot(NX, NY, NZ) || 1
  return bin.vert(X, Y, Z, NX / l, NY / l, NZ / l, u, v, r, g, b)
}

// Quad from four local corners (CCW seen from the front), one normal, uv rect.
function quadAt(bin, p0, p1, p2, p3, n, uv0, uv1, uv2, uv3, r, g, b) {
  const a = xv(bin, p0[0], p0[1], p0[2], n[0], n[1], n[2], uv0[0], uv0[1], r, g, b)
  const c = xv(bin, p1[0], p1[1], p1[2], n[0], n[1], n[2], uv1[0], uv1[1], r, g, b)
  const d = xv(bin, p2[0], p2[1], p2[2], n[0], n[1], n[2], uv2[0], uv2[1], r, g, b)
  const e = xv(bin, p3[0], p3[1], p3[2], n[0], n[1], n[2], uv3[0], uv3[1], r, g, b)
  bin.quad(a, c, d, e)
}

// ---------- primitives ----------

// Axis-aligned box, centred, UVs in world metres per face (the pattern every
// level in this project uses for walls, kerbs and siding).
const BOX_FACES = [
  // n, u axis, v axis  (cross(u, v) === n, so the winding is outward)
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] }
]
export function box(bin, w, h, d, r, g, b, uvPer = 2.4) {
  const hw = w / 2, hh = h / 2, hd = d / 2
  for (const f of BOX_FACES) {
    const [nx, ny, nz] = f.n, [ux, uy, uz] = f.u, [vx, vy, vz] = f.v
    const cx = nx * hw, cy = ny * hh, cz = nz * hd
    const uHalf = Math.abs(ux) * hw + Math.abs(uy) * hh + Math.abs(uz) * hd
    const vHalf = Math.abs(vx) * hw + Math.abs(vy) * hh + Math.abs(vz) * hd
    const du = (uHalf * 2) / uvPer, dv = (vHalf * 2) / uvPer
    const corner = (su, sv) => [cx + ux * uHalf * su + vx * vHalf * sv, cy + uy * uHalf * su + vy * vHalf * sv, cz + uz * uHalf * su + vz * vHalf * sv]
    quadAt(bin,
      corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1),
      f.n, [0, 0], [du, 0], [du, dv], [0, dv], r, g, b)
  }
}

// Single quad facing local +z, centred (windows, glowing panes, sign plates).
export function plane(bin, w, h, r, g, b, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
  const hw = w / 2, hh = h / 2
  quadAt(bin,
    [-hw, -hh, 0], [hw, -hh, 0], [hw, hh, 0], [-hw, hh, 0],
    [0, 0, 1], [u0, v0], [u1, v0], [u1, v1], [u0, v1], r, g, b)
}

// Flat quad lying in the local XZ plane facing +y (road decals, light pools).
export function slab(bin, w, d, r, g, b, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
  const hw = w / 2, hd = d / 2
  quadAt(bin,
    [-hw, 0, hd], [hw, 0, hd], [hw, 0, -hd], [-hw, 0, -hd],
    [0, 1, 0], [u0, v1], [u1, v1], [u1, v0], [u0, v0], r, g, b)
}

// Truncated cylinder along local +y, base at y = 0 (posts, trunk limbs, poles).
export function cylinder(bin, r0, r1, len, seg, r, g, b, caps = true) {
  const da = (Math.PI * 2) / seg
  const ring = []
  for (let i = 0; i < seg; i++) {
    const a = i * da
    const ca = Math.cos(a), sa = Math.sin(a)
    // the side normal leans with the taper, so a cone reads as a cone
    const slope = (r0 - r1) / Math.max(0.0001, len)
    let nx = ca, ny = slope, nz = sa
    const l = Math.hypot(nx, ny, nz) || 1
    ring.push({ ca, sa, nx: nx / l, ny: ny / l, nz: nz / l, u: i / seg })
  }
  for (let i = 0; i < seg; i++) {
    const a = ring[i], c = ring[(i + 1) % seg]
    const b0 = xv(bin, a.ca * r0, 0, a.sa * r0, a.nx, a.ny, a.nz, a.u, 0, r, g, b)
    const t0 = xv(bin, a.ca * r1, len, a.sa * r1, a.nx, a.ny, a.nz, a.u, 1, r, g, b)
    const t1 = xv(bin, c.ca * r1, len, c.sa * r1, c.nx, c.ny, c.nz, c.u, 1, r, g, b)
    const b1 = xv(bin, c.ca * r0, 0, c.sa * r0, c.nx, c.ny, c.nz, c.u, 0, r, g, b)
    bin.tri(b0, t1, b1)
    bin.tri(b0, t0, t1)
  }
  if (caps) {
    const ct = xv(bin, 0, len, 0, 0, 1, 0, 0.5, 0.5, r, g, b)
    const cb = xv(bin, 0, 0, 0, 0, -1, 0, 0.5, 0.5, r, g, b)
    const top = [], bot = []
    for (let i = 0; i < seg; i++) {
      const a = ring[i]
      top.push(xv(bin, a.ca * r1, len, a.sa * r1, 0, 1, 0, 0.5 + a.ca * 0.5, 0.5 + a.sa * 0.5, r, g, b))
      bot.push(xv(bin, a.ca * r0, 0, a.sa * r0, 0, -1, 0, 0.5 + a.ca * 0.5, 0.5 + a.sa * 0.5, r, g, b))
    }
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg
      bin.tri(ct, top[j], top[i])
      bin.tri(cb, bot[i], bot[j])
    }
  }
}

// Cone: base at -h/2, apex at +h/2 (matches THREE.ConeGeometry, which the pine
// canopies and hip roofs were tuned against).
export function cone(bin, radius, height, seg, r, g, b) {
  const da = (Math.PI * 2) / seg
  const y0 = -height / 2, y1 = height / 2
  const slope = radius / Math.max(0.0001, height)
  const apex = xv(bin, 0, y1, 0, 0, 1, 0, 0.5, 1, r, g, b)
  const base = []
  for (let i = 0; i < seg; i++) {
    const a = i * da, ca = Math.cos(a), sa = Math.sin(a)
    let nx = ca, ny = slope, nz = sa
    const l = Math.hypot(nx, ny, nz) || 1
    base.push({
      i: xv(bin, ca * radius, y0, sa * radius, nx / l, ny / l, nz / l, i / seg, 0, r, g, b),
      cb: xv(bin, ca * radius, y0, sa * radius, 0, -1, 0, 0.5 + ca * 0.5, 0.5 + sa * 0.5, r, g, b),
      ca, sa
    })
  }
  const under = xv(bin, 0, y0, 0, 0, -1, 0, 0.5, 0.5, r, g, b)
  for (let i = 0; i < seg; i++) {
    const a = base[i], c = base[(i + 1) % seg]
    bin.tri(a.i, apex, c.i)
    bin.tri(under, c.cb, a.cb)
  }
}

// Gable prism: ridge along local x, apex at y = rise, eaves at y = 0. Flat
// normals per slope (computeVertexNormals on the old geometry did the same).
export function gable(bin, w, d, rise, r, g, b) {
  const hw = w / 2, hd = d / 2
  const nz = Math.hypot(rise, hd)
  const sN = [0, hd / nz, -rise / nz]   // slope facing +z (points up and out)
  const nN = [0, hd / nz, rise / nz]
  // south slope
  quadAt(bin, [-hw, 0, hd], [hw, 0, hd], [hw, rise, 0], [-hw, rise, 0], sN,
    [-hw / 1.6, 0], [hw / 1.6, 0], [hw / 1.6, rise / 0.8], [-hw / 1.6, rise / 0.8], r, g, b)
  // north slope
  quadAt(bin, [hw, 0, -hd], [-hw, 0, -hd], [-hw, rise, 0], [hw, rise, 0], nN,
    [hw / 1.6, 0], [-hw / 1.6, 0], [-hw / 1.6, rise / 0.8], [hw / 1.6, rise / 0.8], r, g, b)
  // gable ends
  for (const s of [-1, 1]) {
    const a = xv(bin, s * hw, 0, hd, s, 0, 0, 0, 0, r, g, b)
    const bb = xv(bin, s * hw, 0, -hd, s, 0, 0, 1, 0, r, g, b)
    const c = xv(bin, s * hw, rise, 0, s, 0, 0, 0.5, 1, r, g, b)
    if (s > 0) bin.tri(a, bb, c); else bin.tri(bb, a, c)
  }
}

// Low-poly blob (canopy mass, shrubs) — a cached unit icosahedron, transformed.
const ICO = (() => {
  const g = new THREE.IcosahedronGeometry(1, 0)
  const p = g.attributes.position.array
  const out = new Float32Array(p.length)
  out.set(p)
  const nor = new Float32Array(p.length)
  for (let i = 0; i < p.length; i += 3) {
    const l = Math.hypot(p[i], p[i + 1], p[i + 2]) || 1
    nor[i] = p[i] / l; nor[i + 1] = p[i + 1] / l; nor[i + 2] = p[i + 2] / l
  }
  g.dispose()
  return { pos: out, nor }
})()
export function blob(bin, radius, r, g, b) {
  const p = ICO.pos, n = ICO.nor
  // the cached icosahedron is a triangle soup: three vertices per face, in order
  for (let i = 0; i < p.length; i += 9) {
    const base = bin.nv
    for (let k = 0; k < 9; k += 3) {
      xv(bin, p[i + k] * radius, p[i + k + 1] * radius, p[i + k + 2] * radius,
        n[i + k], n[i + k + 1], n[i + k + 2],
        (p[i + k] + 1) * 0.5, (p[i + k + 1] + 1) * 0.5, r, g, b)
    }
    bin.tri(base, base + 1, base + 2)
  }
}

// Write T(x,y,z)·Ry(ry) into a caller-owned scratch matrix (no allocation per
// primitive — levels that build a block per frame cannot afford one).
export function frameInto(m, x = 0, y = 0, z = 0, ry = 0) {
  if (ry) m.makeRotationY(ry); else m.identity()
  m.setPosition(x, y, z)
  return m
}
