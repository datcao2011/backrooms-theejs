import * as THREE from 'three'

// Procedural canvas textures: mono-yellow wallpaper (vertical stripes,
// faint damask, water stains, scuffed baseboard), damp brown-beige Berber
// carpet, acoustic ceiling tile, wood, paper, stain decals, puddle ripple.
function canvasTex(size, draw, { srgb = true, repeat = false } = {}) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  draw(c.getContext('2d'), size)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

function speckle(ctx, s, n, colors, aMin, aMax, rMax = 1.6) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[(Math.random() * colors.length) | 0]
    ctx.globalAlpha = aMin + Math.random() * (aMax - aMin)
    const r = 0.4 + Math.random() * rMax
    ctx.fillRect(Math.random() * s, Math.random() * s, r, r)
  }
  ctx.globalAlpha = 1
}

function dampBlotches(ctx, s, n, color, aMax) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = 24 + Math.random() * 90
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.globalAlpha = 0.14 + Math.random() * aMax
    ctx.fillStyle = g
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill()
  }
  ctx.globalAlpha = 1
}

function wallpaperCanvases(base, stripe, motif, stain) {
  const S = 512
  const map = canvasTex(S, (ctx) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, S, S)
    // vertical stripes
    for (let x = 0; x < S; x += 32) {
      ctx.fillStyle = stripe; ctx.globalAlpha = 0.16; ctx.fillRect(x, 0, 15, S); ctx.globalAlpha = 1
      ctx.fillStyle = 'rgba(255,246,200,0.10)'; ctx.fillRect(x + 15, 0, 2, S)
    }
    // faint damask diamond motif
    ctx.fillStyle = motif
    for (let y = 16; y < S; y += 42) {
      for (let x = 8; x < S; x += 42) {
        const ox = ((y / 42) | 0) % 2 ? 21 : 0
        ctx.save(); ctx.translate(x + ox, y); ctx.rotate(Math.PI / 4)
        ctx.globalAlpha = 0.10; ctx.fillRect(-4, -4, 8, 8)
        ctx.globalAlpha = 0.16; ctx.fillRect(-1.6, -1.6, 3.2, 3.2)
        ctx.restore()
      }
    }
    ctx.globalAlpha = 1
    speckle(ctx, S, 2600, ['#00000022', '#ffffff22', '#5a430f'], 0.03, 0.10)
    // water stains + drip streaks
    dampBlotches(ctx, S, 7, stain, 0.30)
    for (let i = 0; i < 5; i++) {
      const x = Math.random() * S, len = 70 + Math.random() * 220
      const g = ctx.createLinearGradient(0, 0, 0, len)
      g.addColorStop(0, stain); g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.globalAlpha = 0.20; ctx.fillStyle = g
      ctx.fillRect(x, Math.random() * 120, 2 + Math.random() * 5, len)
    }
    ctx.globalAlpha = 1
    // scuffed baseboard + ceiling shadow line (box UV: v=0 bottom)
    const bg = ctx.createLinearGradient(0, S * 0.90, 0, S)
    bg.addColorStop(0, 'rgba(40,26,4,0)'); bg.addColorStop(0.25, 'rgba(40,26,4,0.55)'); bg.addColorStop(1, 'rgba(24,15,2,0.9)')
    ctx.fillStyle = bg; ctx.fillRect(0, S * 0.90, S, S * 0.10)
    ctx.fillStyle = 'rgba(52,38,8,0.85)'; ctx.fillRect(0, S - 13, S, 13)
    const tg = ctx.createLinearGradient(0, 0, 0, S * 0.06)
    tg.addColorStop(0, 'rgba(30,20,2,0.55)'); tg.addColorStop(1, 'rgba(30,20,2,0)')
    ctx.fillStyle = tg; ctx.fillRect(0, 0, S, S * 0.06)
    // scratch marks near base
    ctx.strokeStyle = 'rgba(30,20,4,0.5)'; ctx.lineWidth = 1.4
    for (let i = 0; i < 14; i++) {
      ctx.beginPath()
      const x = Math.random() * S, y = S - 20 - Math.random() * 70
      ctx.moveTo(x, y); ctx.lineTo(x + (Math.random() * 30 - 15), y + 8 + Math.random() * 22); ctx.stroke()
    }
  }, { repeat: true })
  const bump = canvasTex(S, (ctx) => {
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, S, S)
    for (let x = 0; x < S; x += 32) { ctx.fillStyle = '#6f6f6f'; ctx.fillRect(x, 0, 15, S) }
    speckle(ctx, S, 3200, ['#5a5a5a', '#9a9a9a'], 0.15, 0.4)
  }, { srgb: false, repeat: true })
  return { map, bump }
}

export function makeTextures() {
  const wall = wallpaperCanvases('#c2a047', '#a5853a', '#8f6f1f', 'rgba(96,66,14,1)')
  const manila = wallpaperCanvases('#c3a06c', '#a8845a', '#93703f', 'rgba(110,80,34,1)')
  const red = wallpaperCanvases('#71281c', '#5c1d13', '#47150d', 'rgba(30,4,2,1)')

  const carpetMap = canvasTex(512, (ctx) => {
    ctx.fillStyle = '#847050'; ctx.fillRect(0, 0, 512, 512)
    // Berber loop speckle — brownish beige, not yellow (wikidot: carpet only
    // looks yellow under the harsh light)
    speckle(ctx, 512, 26000, ['#97815a', '#77623f', '#a68e62', '#6b5636', '#8f7954'], 0.25, 0.8, 2.1)
    // damp saturation blotches
    dampBlotches(ctx, 512, 9, 'rgba(38,28,10,1)', 0.34)
    dampBlotches(ctx, 512, 4, 'rgba(150,128,82,1)', 0.18)
  }, { repeat: true })
  const carpetBump = canvasTex(512, (ctx) => {
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, 512, 512)
    speckle(ctx, 512, 24000, ['#4d4d4d', '#b3b3b3', '#666'], 0.3, 0.85, 2.2)
  }, { srgb: false, repeat: true })
  const carpetRough = canvasTex(512, (ctx) => {
    ctx.fillStyle = '#e8e8e8'; ctx.fillRect(0, 0, 512, 512)
    dampBlotches(ctx, 512, 10, 'rgba(40,40,40,1)', 0.75) // damp = smoother/shinier
    speckle(ctx, 512, 5000, ['#ffffff', '#9a9a9a'], 0.2, 0.5)
  }, { srgb: false, repeat: true })

  const ceilMap = canvasTex(512, (ctx) => {
    ctx.fillStyle = '#c9c0a4'; ctx.fillRect(0, 0, 512, 512)
    // acoustic tile pinholes (2x2 tiles per canvas)
    ctx.fillStyle = 'rgba(90,80,55,0.55)'
    for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
      for (let y = 14; y < 246; y += 17) for (let x = 14; x < 246; x += 17) {
        ctx.beginPath(); ctx.arc(tx * 256 + x + ((y / 17) | 0) % 2 * 4, ty * 256 + y, 1.5, 0, 7); ctx.fill()
      }
    }
    speckle(ctx, 512, 3500, ['#8a7a55', '#e6dec4'], 0.08, 0.22)
    dampBlotches(ctx, 512, 5, 'rgba(122,90,30,1)', 0.30) // leak stains
    // T-grid lines
    ctx.fillStyle = '#7d7257'
    ctx.fillRect(0, 0, 512, 5); ctx.fillRect(0, 253, 512, 5); ctx.fillRect(0, 507, 512, 5)
    ctx.fillRect(0, 0, 5, 512); ctx.fillRect(253, 0, 5, 512); ctx.fillRect(507, 0, 5, 512)
  }, { repeat: true })
  const ceilBump = canvasTex(512, (ctx) => {
    ctx.fillStyle = '#8c8c8c'; ctx.fillRect(0, 0, 512, 512)
    speckle(ctx, 512, 12000, ['#5f5f5f', '#ababab'], 0.4, 0.9, 1.6)
    ctx.fillStyle = '#3a3a3a'; ctx.fillRect(0, 0, 512, 6); ctx.fillRect(0, 253, 512, 6); ctx.fillRect(0, 0, 6, 512); ctx.fillRect(253, 0, 6, 512)
  }, { srgb: false, repeat: true })

  const wood = canvasTex(256, (ctx) => {
    ctx.fillStyle = '#7a5527'; ctx.fillRect(0, 0, 256, 256)
    for (let p = 0; p < 4; p++) {
      ctx.fillStyle = `rgba(${110 + Math.random() * 30 | 0},${74 + Math.random() * 20 | 0},28,0.55)`
      ctx.fillRect(0, p * 64, 256, 64)
      ctx.fillStyle = 'rgba(30,16,2,0.8)'; ctx.fillRect(0, p * 64, 256, 2)
    }
    for (let i = 0; i < 90; i++) { // grain streaks
      ctx.strokeStyle = `rgba(46,26,4,${0.08 + Math.random() * 0.2})`; ctx.lineWidth = 1 + Math.random()
      ctx.beginPath(); const y = Math.random() * 256
      ctx.moveTo(0, y); ctx.bezierCurveTo(80, y + Math.random() * 6 - 3, 170, y + Math.random() * 6 - 3, 256, y); ctx.stroke()
    }
  }, { repeat: true })

  const paper = canvasTex(256, (ctx) => {
    ctx.fillStyle = '#ded2a8'; ctx.fillRect(0, 0, 256, 256)
    speckle(ctx, 256, 500, ['#b09a60'], 0.05, 0.2)
    dampBlotches(ctx, 256, 3, 'rgba(140,105,40,1)', 0.25)
    ctx.strokeStyle = 'rgba(70,55,25,0.55)'; ctx.lineWidth = 1.4
    for (let l = 0; l < 9; l++) { // scribbled handwriting lines
      ctx.beginPath(); let x = 18 + Math.random() * 20; const y = 30 + l * 24
      ctx.moveTo(x, y)
      while (x < 200 + Math.random() * 30) { x += 6 + Math.random() * 10; ctx.lineTo(x, y + Math.random() * 3 - 1.5) }
      ctx.stroke()
    }
  })

  const stain = canvasTex(256, (ctx) => {
    ctx.clearRect(0, 0, 256, 256)
    for (let i = 0; i < 7; i++) {
      const x = 60 + Math.random() * 130, y = 40 + Math.random() * 50, r = 22 + Math.random() * 70
      const g = ctx.createRadialGradient(x, y, 2, x, y, r)
      g.addColorStop(0, 'rgba(58,38,8,0.55)'); g.addColorStop(0.7, 'rgba(58,38,8,0.22)'); g.addColorStop(1, 'rgba(58,38,8,0)')
      ctx.fillStyle = g; ctx.beginPath()
      ctx.ellipse(x, y + Math.random() * 90, r, r * (1.6 + Math.random()), 0, 0, 7); ctx.fill()
    }
  })

  const ripple = canvasTex(256, (ctx) => {
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 260; i++) {
      ctx.strokeStyle = Math.random() > 0.5 ? 'rgba(180,180,180,0.5)' : 'rgba(70,70,70,0.5)'
      ctx.lineWidth = 1 + Math.random() * 2
      ctx.beginPath(); ctx.arc(Math.random() * 256, Math.random() * 256, 3 + Math.random() * 16, Math.random() * 3, Math.random() * 3 + 1); ctx.stroke()
    }
  }, { srgb: false, repeat: true })

  return { wall, manila, red, carpetMap, carpetBump, carpetRough, ceilMap, ceilBump, wood, paper, stain, ripple }
}
