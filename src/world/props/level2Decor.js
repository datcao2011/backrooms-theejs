import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CELL, WALL_H } from '../levels/level2.js'
import { UTIL_SIGNS } from '../textures.js'

// Level 2 geometry/canvas helpers that don't need the builder's state: the
// tunnel shell, light fittings, the EL3A wall map and the Windows' artwork.

export const signUV = (id) => {
  const i = UTIL_SIGNS.findIndex((s) => s.id === id)
  const c = i % 4, r = (i / 4) | 0
  return [c / 4 + 0.002, 1 - (r + 1) / 8 + 0.002, (c + 1) / 4 - 0.002, 1 - r / 8 - 0.002]
}

function bake(pos, nor, uv, col, idx) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  return g
}

// One-sided wall panel with grime baked in along the floor and ceiling edges.
export function wallQuad(w) {
  const len = Math.hypot(w.bx - w.ax, w.bz - w.az)
  if (len < 0.01) return null
  const h = w.y1 - w.y0
  const tall = h > 1.2
  const ys = tall ? [w.y0, w.y0 + 0.4, w.y1 - 0.45, w.y1] : [w.y0, w.y1]
  const shade = tall ? [0.5, 0.95, 0.95, 0.55] : w.y0 > 1 ? [0.8, 0.55] : [0.6, 0.6]
  let { ax, az, bx, bz } = w
  // a → b must run left to right as seen from inside, for the winding
  if ((bx - ax) * w.nz - (bz - az) * w.nx < 0) [ax, az, bx, bz] = [bx, bz, ax, az]
  const top = Math.max(w.y1, WALL_H)
  const u0 = (ax * 0.7071 + az * 1.13) / WALL_H, du = len / WALL_H
  const pos = [], nor = [], uv = [], col = [], idx = []
  ys.forEach((y, r) => {
    for (const s of [0, 1]) {
      pos.push(ax + (bx - ax) * s, y, az + (bz - az) * s)
      nor.push(w.nx, 0, w.nz)
      uv.push(u0 + du * s, y / top)
      col.push(shade[r], shade[r], shade[r])
    }
    if (r) { const a = r * 2 - 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2) }
  })
  return bake(pos, nor, uv, col, idx)
}

// Ceiling polygon (star-shaped around its centroid), darker towards the walls.
export function ceilingPoly(c) {
  const n = c.pts.length
  const cx = c.pts.reduce((a, p) => a + p.x, 0) / n, cz = c.pts.reduce((a, p) => a + p.z, 0) / n
  const pos = [cx, c.y, cz], uv = [cx / 3.4, cz / 3.4], nor = [0, -1, 0], col = [0.62, 0.62, 0.62], idx = []
  let area = 0
  c.pts.forEach((p, i) => {
    const q = c.pts[(i + 1) % n], j = ((i + 1) % n) + 1
    area += p.x * q.z - q.x * p.z
    pos.push(p.x, c.y, p.z); uv.push(p.x / 3.4, p.z / 3.4); nor.push(0, -1, 0); col.push(0.36, 0.35, 0.33)
    idx.push(0, i + 1, j)
  })
  if (area < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]
  return { geo: bake(pos, nor, uv, col, idx), cx, cz }
}

// ---------- light fittings ----------
export function stripHousing() {
  const parts = [new THREE.BoxGeometry(1.34, 0.05, 0.22)]
  parts[0].translate(0, 0.045, 0)
  for (const s of [-1, 1]) {
    const rod = new THREE.BoxGeometry(0.014, 0.42, 0.014); rod.translate(s * 0.5, 0.26, 0); parts.push(rod)
    const cap = new THREE.BoxGeometry(0.05, 0.075, 0.18); cap.translate(s * 0.645, 0, 0); parts.push(cap)
  }
  return mergeGeometries(parts)
}
export function stripTubes() {
  return mergeGeometries([-0.05, 0.05].map((z) => {
    const g = new THREE.CylinderGeometry(0.02, 0.02, 1.22, 8, 1)
    g.rotateZ(Math.PI / 2); g.translate(0, -0.004, z)
    return g
  }))
}
export function lampCage() {
  const parts = [new THREE.CylinderGeometry(0.13, 0.15, 0.07, 14)]
  parts[0].translate(0, 0.1, 0)
  for (let i = 0; i < 4; i++) {
    const t = new THREE.TorusGeometry(0.115, 0.006, 5, 12, Math.PI)
    t.rotateZ(Math.PI); t.rotateY(i * Math.PI / 4); t.translate(0, 0.06, 0)
    parts.push(t)
  }
  const stem = new THREE.CylinderGeometry(0.02, 0.02, 0.34, 6); stem.translate(0, 0.28, 0); parts.push(stem)
  return mergeGeometries(parts)
}
export function flywheel() {
  const parts = [new THREE.TorusGeometry(0.5, 0.045, 8, 26), new THREE.CylinderGeometry(0.09, 0.09, 0.12, 12)]
  parts[1].rotateX(Math.PI / 2)
  for (let i = 0; i < 6; i++) { const s = new THREE.BoxGeometry(0.05, 0.46, 0.035); s.translate(0, 0.25, 0); s.rotateZ(i * Math.PI / 3); parts.push(s) }
  return mergeGeometries(parts)
}

// ---------- canvases ----------
const canvasTexture = (size, draw) => {
  const c = document.createElement('canvas')
  c.width = c.height = size
  draw(c.getContext('2d'), size)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

// The map on EL3A's wall is the real layout of this seed.
export function sectionMap(level) {
  return canvasTexture(1024, (g, S) => {
    const span = level.W * CELL, X = (v) => v * S / span
    g.fillStyle = '#1b2c44'; g.fillRect(0, 0, S, S)
    g.strokeStyle = 'rgba(180,205,235,0.10)'; g.lineWidth = 2
    for (let i = 0; i <= level.W; i++) { g.beginPath(); g.moveTo(X(i * CELL), 0); g.lineTo(X(i * CELL), S); g.moveTo(0, X(i * CELL)); g.lineTo(S, X(i * CELL)); g.stroke() }
    for (const q of level.circuits) { // the dead blocks
      const bx = (q.block % 3) * 3 + 0.5, bz = ((q.block / 3) | 0) * 3 + 0.5
      g.fillStyle = 'rgba(140,86,240,0.30)'; g.fillRect(X(bx * CELL), X(bz * CELL), X(3 * CELL), X(3 * CELL))
    }
    g.lineCap = 'round'
    for (const [w, st] of [[26, '#dbe7f5'], [19, '#33507a']]) {
      g.strokeStyle = g.fillStyle = st; g.lineWidth = w
      for (const e of level.edges) { g.beginPath(); g.moveTo(X(e.a.x), X(e.a.z)); g.lineTo(X(e.b.x), X(e.b.z)); g.stroke() }
      for (const r of level.rooms) {
        const R = X(4.5) + (w - 26) / 2
        g.beginPath()
        for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; g.lineTo(X(r.x) + Math.cos(a) * R, X(r.z) + Math.sin(a) * R) }
        g.fill()
      }
    }
    g.setLineDash([10, 8]); g.strokeStyle = '#e0a52a'; g.lineWidth = 5; g.beginPath()
    level.rails.forEach((p) => g.lineTo(X(p.x), X(p.z))); g.stroke(); g.setLineDash([])
    g.textAlign = 'center'; g.textBaseline = 'middle'
    const mark = (x, z, t, fill, ink, r = 34) => {
      g.fillStyle = fill; g.beginPath(); g.arc(X(x), X(z), r, 0, 7); g.fill()
      g.fillStyle = ink; g.font = `bold ${r * 1.25}px Arial, sans-serif`; g.fillText(t, X(x), X(z) + 2)
    }
    for (const q of level.circuits) mark(q.node.x, q.node.z, q.tag, '#8e5cff', '#ffffff')
    mark(level.exit.x, level.exit.z, '3', '#f0ede2', '#1b2c44')
    mark(level.back.x, level.back.z, '1', '#4f86d8', '#ffffff', 26)
    g.fillStyle = '#ffc24a'; g.font = 'bold 40px Arial, sans-serif'; g.fillText('EL3A', X(level.el3a.x), X(level.el3a.z) - 6)
    g.font = 'bold 18px Arial, sans-serif'; g.fillText('YOU ARE HERE', X(level.el3a.x), X(level.el3a.z) + 26)
    g.fillStyle = '#dbe7f5'; g.textAlign = 'left'
    g.font = 'bold 26px monospace'; g.fillText('B.N.T.G. / LEVEL 2 / SECTION EL3A', 24, 26)
    g.font = '22px monospace'; g.fillText('violet = no mains.  A, B, C first.  THEN 3.', 24, S - 22)
    g.globalAlpha = 0.12; g.fillStyle = '#000' // fold lines
    for (const f of [0.25, 0.5, 0.75]) { g.fillRect(S * f, 0, 3, S); g.fillRect(0, S * f, S, 3) }
  })
}

export const windowView = () => canvasTexture(256, (g) => {
  const sky = g.createLinearGradient(0, 0, 0, 256)
  sky.addColorStop(0, '#ffdf9e'); sky.addColorStop(0.6, '#ffb860'); sky.addColorStop(1, '#c97a35')
  g.fillStyle = sky; g.fillRect(0, 0, 256, 256)
  g.fillStyle = 'rgba(255,248,220,0.7)'; g.beginPath(); g.arc(186, 66, 24, 0, 7); g.fill()
  g.fillStyle = 'rgba(84,52,26,0.55)'; g.fillRect(0, 206, 256, 50)
  for (const s of [0, 1]) { // curtains
    g.fillStyle = 'rgba(150,70,40,0.75)'; g.beginPath(); g.moveTo(s * 256, 0)
    g.quadraticCurveTo(128 + (s ? 62 : -62), 90, s * 256 + (s ? -34 : 34), 256); g.lineTo(s * 256, 256); g.fill()
  }
})
export const windowFigure = () => canvasTexture(256, (g) => {
  g.clearRect(0, 0, 256, 256)
  g.fillStyle = '#0b0604'
  g.beginPath(); g.ellipse(128, 92, 27, 35, 0, 0, 7); g.fill()
  g.beginPath(); g.moveTo(112, 118); g.quadraticCurveTo(56, 138, 54, 256); g.lineTo(202, 256); g.quadraticCurveTo(200, 138, 144, 118); g.fill()
})
