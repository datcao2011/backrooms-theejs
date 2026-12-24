import * as THREE from 'three'

// Painted symbol for a Level 154 door (and the Level 1 entry door). Each of
// the five Laser Game rooms is identified by a shape — line, circle, triangle,
// square, pentagon — drawn on a dark plate in the room's color so wanderers
// can tell the doors apart at a glance.
export function symbolTexture(type, colorHex, size = 256) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  const col = '#' + (colorHex >>> 0).toString(16).padStart(6, '0')
  ctx.fillStyle = '#0a0a08'
  ctx.fillRect(0, 0, size, size)
  ctx.strokeStyle = col
  ctx.fillStyle = col
  ctx.lineWidth = size * 0.055
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const m = size * 0.5, r = size * 0.3
  ctx.beginPath()
  if (type === 'line') {
    ctx.moveTo(m, m - r); ctx.lineTo(m, m + r)
  } else if (type === 'circle') {
    ctx.arc(m, m, r, 0, Math.PI * 2)
  } else if (type === 'triangle') {
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + i * 2 * Math.PI / 3
      const x = m + Math.cos(a) * r, y = m + Math.sin(a) * r
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)
    }
    ctx.closePath()
  } else if (type === 'square') {
    const h = r * 0.88
    ctx.rect(m - h, m - h, h * 2, h * 2)
  } else if (type === 'pentagon') {
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + i * 2 * Math.PI / 5
      const x = m + Math.cos(a) * r, y = m + Math.sin(a) * r
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)
    }
    ctx.closePath()
  } else {
    ctx.arc(m, m, r, 0, Math.PI * 2)
  }
  ctx.stroke()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
