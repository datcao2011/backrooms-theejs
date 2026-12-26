// Level 6 "Lights Out" — sound waves for players who muted the game or cannot
// hear it. Three kinds of sound source, told apart by BOTH shape and colour:
//
//   · the exit stairwell (dripping water) → pale-blue DOUBLE ring
//   · the whisper dead-ends (danger)      → dark-red SERRATED ring
//   · the player's own footsteps          → very faint white ring
//
// The exit and whisper rings do not expand as circles through walls: each
// source has a path-distance field over the whole maze (Dijkstra on an 8×
// sub-grid of the corridor graph) stored in ONE RGBA DataTexture, so a
// wavefront is literally "all floor at path distance r from the source" —
// it walks the corridors and turns corners. All waves share ONE ShaderMaterial
// (one program) on a floor sheet + ceiling sheet, and the off-screen edge
// indicators for the exit / whispers are drawn on a tiny 2D canvas overlay.
//
// Timing is pure game logic (seconds + player displacement), never read from
// the audio graph, so every rhythm still runs with the master volume at 0 or
// the AudioContext suspended.

import * as THREE from 'three'
import { getSettings } from '../ui/Settings.js'
import { SOUND_WAVES_VERT, SOUND_WAVES_FRAG } from '../shaders/soundWaves.js'

// ---------- path-distance field over the maze ----------
class MinHeap {
  constructor() { this.k = []; this.v = [] }
  get size() { return this.k.length }
  push(key, val) {
    const k = this.k, v = this.v
    let i = k.length
    k.push(key); v.push(val)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (k[p] <= key) break
      k[i] = k[p]; v[i] = v[p]
      i = p
    }
    k[i] = key; v[i] = val
  }
  pop() {
    const k = this.k, v = this.v
    const topV = v[0]
    const lk = k.pop(), lv = v.pop()
    if (k.length) {
      let i = 0
      const n = k.length
      for (;;) {
        let c = i * 2 + 1
        if (c >= n) break
        if (c + 1 < n && k[c + 1] < k[c]) c++
        if (k[c] >= lk) break
        k[i] = k[c]; v[i] = v[c]
        i = c
      }
      k[i] = lk; v[i] = lv
    }
    return topV
  }
}

function corridorDistance(level, sx, sz, out) {
  const S = 8 // 0.41 m texels: smooth linear-filtered rings at 0.4 m bands
  const { COLS, ROWS, CELL, vWall, hWall } = level
  const GW = COLS * S, GH = ROWS * S, N = GW * GH
  const step = CELL / S
  // Float64 distances: step lengths (CELL / S) are not exact in Float32,
  // and the popped key must compare equal to the stored distance.
  const dist = new Float64Array(N).fill(Infinity)
  const openX = (ix, iz) => {
    if (ix >= GW - 1) return false
    if ((ix + 1) % S !== 0) return true
    const cx = Math.floor(ix / S), cz = Math.floor(iz / S)
    return !vWall[cx + 1][cz]
  }
  const openZ = (ix, iz) => {
    if (iz >= GH - 1) return false
    if ((iz + 1) % S !== 0) return true
    const cx = Math.floor(ix / S), cz = Math.floor(iz / S)
    return !hWall[cx][cz + 1]
  }
  const start = Math.max(0, Math.min(GH - 1, Math.floor(sz / CELL * S))) * GW +
    Math.max(0, Math.min(GW - 1, Math.floor(sx / CELL * S)))
  dist[start] = 0
  const heap = new MinHeap()
  heap.push(0, start)
  while (heap.size) {
    const d = heap.k[0]
    const i = heap.pop()
    if (d > dist[i]) continue
    const ix = i % GW, iz = (i / GW) | 0
    const relax = (j, nd) => { if (nd < dist[j]) { dist[j] = nd; heap.push(nd, j) } }
    if (openX(ix, iz)) relax(i + 1, d + step)
    if (ix > 0 && openX(ix - 1, iz)) relax(i - 1, d + step)
    if (openZ(ix, iz)) relax(i + GW, d + step)
    if (iz > 0 && openZ(ix, iz - 1)) relax(i - GW, d + step)
    const dn = step * 1.41421356
    if (openX(ix, iz) && openZ(ix + 1, iz) && openX(ix, iz + 1)) relax(i + GW + 1, d + dn)
    if (ix > 0 && openX(ix - 1, iz) && openZ(ix - 1, iz) && openX(ix - 1, iz + 1)) relax(i + GW - 1, d + dn)
    if (openZ(ix, iz) && openX(ix, iz + 1) && openZ(ix + 1, iz)) relax(i + GW + 1, d + dn)
    if (iz > 0 && openZ(ix, iz - 1) && openX(ix, iz - 1) && openZ(ix + 1, iz - 1)) relax(i - GW + 1, d + dn)
  }
  let maxD = 0
  for (let i = 0; i < N; i++) {
    const d = dist[i]
    const v = d === Infinity ? 1000 : d
    out[i] = v
    if (v < 900 && v > maxD) maxD = v
  }
  return { data: out, maxD, GW, GH, S, step }
}

export class SoundWaves {
  constructor({ level, exitPos, whisperPos = [] }) {
    this.level = level
    this.cell = level.CELL
    this.W = level.COLS * level.CELL
    this.H = level.ROWS * level.CELL
    this.exitPos = exitPos
    this.whisperPos = [whisperPos[0] || exitPos, whisperPos[1] || whisperPos[0] || exitPos]
    this.SUB = 8

    // ---- path-distance fields → one RGBA half-float DataTexture ----
    // One field per source in metres (path distance through the corridors), so
    // a wavefront at path radius r is simply { floor | field === r }. The
    // half-float range keeps 0.06 m precision 120 m away (a 9×9 maze's longest
    // winding path is ~125 m; 8-bit would have clamped it at 30 m).
    this.GW = level.COLS * this.SUB
    this.GH = level.ROWS * this.SUB
    const N = this.GW * this.GH
    const rgba = new Uint16Array(N * 4)
    const ch0 = new Float32Array(N), ch1 = new Float32Array(N), ch2 = new Float32Array(N)
    const fExit = corridorDistance(level, exitPos.x, exitPos.z, ch0)
    const fWA = corridorDistance(level, this.whisperPos[0].x, this.whisperPos[0].z, ch1)
    const fWB = corridorDistance(level, this.whisperPos[1].x, this.whisperPos[1].z, ch2)
    const toHalf = THREE.DataUtils && THREE.DataUtils.toHalfFloat
      ? (v) => THREE.DataUtils.toHalfFloat(v)
      : (v) => v
    const one = toHalf(1)
    for (let i = 0; i < N; i++) {
      rgba[i * 4] = toHalf(ch0[i])
      rgba[i * 4 + 1] = toHalf(ch1[i])
      rgba[i * 4 + 2] = toHalf(ch2[i])
      rgba[i * 4 + 3] = one
    }
    this.channels = [ch0, ch1, ch2]
    this.maxD = [fExit.maxD, fWA.maxD, fWB.maxD]
    const fieldTex = this.fieldTex = new THREE.DataTexture(rgba, this.GW, this.GH, THREE.RGBAFormat, THREE.HalfFloatType)
    fieldTex.minFilter = THREE.LinearFilter
    fieldTex.magFilter = THREE.LinearFilter
    fieldTex.wrapS = THREE.ClampToEdgeWrapping
    fieldTex.wrapT = THREE.ClampToEdgeWrapping
    fieldTex.needsUpdate = true

    // ---- wave timings (game logic only) ----
    // Each source's ring is normalised to sweep the WHOLE maze along its
    // corridors: radius travels 0 → max path distance in 80% of the lifetime,
    // then fades where it is. The exit wave therefore washes over a player
    // anywhere in the maze every cycle, and the edge arc keeps pointing home.
    this.exitLife = 7.2
    this.exitSpeed = this.maxD[0] / (this.exitLife * 0.8)
    this.exitAge = 0.35
    this.whisperLife = [6.4, 7.0]
    this.whisperSpeed = [
      this.maxD[1] / (this.whisperLife[0] * 0.8),
      this.maxD[2] / (this.whisperLife[1] * 0.8)
    ]
    this.whisperAge = [1.1, 3.4]
    this.footLife = 1.5
    this.footSpeed = 4.4
    this.foot = [
      { x: 0, z: 0, age: 99 }, { x: 0, z: 0, age: 99 },
      { x: 0, z: 0, age: 99 }, { x: 0, z: 0, age: 99 }
    ]
    this.footSlot = 0
    this.stride = 0
    this.lastX = null; this.lastZ = null
    this.justDripped = false
    this.dripMid = false
    this.justBreath = [false, false]
    this.breathMid = [false, false]

    // ---- shared material + geometry (one program for the whole level) ----
    this.uniforms = {
      uField: { value: fieldTex },
      uFieldSize: { value: new THREE.Vector2(this.W, this.H) },
      uExit: { value: new THREE.Vector4(this.exitAge, this.exitLife, this.exitSpeed, 1) },
      uWhisperA: { value: new THREE.Vector4(0, 1, 1, 0) },
      uWhisperB: { value: new THREE.Vector4(0, 1, 1, 0) },
      uWhisperPosA: { value: new THREE.Vector2(this.whisperPos[0].x, this.whisperPos[0].z) },
      uWhisperPosB: { value: new THREE.Vector2(this.whisperPos[1].x, this.whisperPos[1].z) },
      uFoot0: { value: new THREE.Vector4(0, 0, 99, 0) },
      uFoot1: { value: new THREE.Vector4(0, 0, 99, 0) },
      uFoot2: { value: new THREE.Vector4(0, 0, 99, 0) },
      uFoot3: { value: new THREE.Vector4(0, 0, 99, 0) },
      uFootLife: { value: this.footLife },
      uFootSpeed: { value: this.footSpeed },
      uOpacity: { value: 0 }
    }
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: SOUND_WAVES_VERT,
      fragmentShader: SOUND_WAVES_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending
    })
    this.group = new THREE.Group()
    this.group.name = 'l6-sound-waves'
    const w = this.W, h = this.H
    const floorGeo = new THREE.PlaneGeometry(w, h)
    floorGeo.rotateX(-Math.PI / 2)
    this.floor = new THREE.Mesh(floorGeo, this.material)
    this.floor.position.set(w / 2, 0.035, h / 2)
    this.floor.renderOrder = 7 // never 6: adaptive-quality low hides renderOrder 6
    this.floor.frustumCulled = false
    const ceilGeo = new THREE.PlaneGeometry(w, h)
    ceilGeo.rotateX(Math.PI / 2)
    this.ceil = new THREE.Mesh(ceilGeo, this.material)
    this.ceil.position.set(w / 2, level.WALL_H - 0.035, h / 2)
    this.ceil.renderOrder = 7
    this.ceil.frustumCulled = false
    this.group.add(this.floor, this.ceil)
    this.group.visible = false

    // ---- off-screen edge indicator canvas (lazy; absent in headless smoke) ----
    this.canvas = null
    this.hctx = null
    this.canDom = typeof document !== 'undefined' && !!document.body && typeof window !== 'undefined'
    this._w = 0; this._h = 0; this._dpr = 1
    this._proj = new THREE.Vector3()
    this._cam = new THREE.Vector3()
    this._camPos = new THREE.Vector3()
    this._camDir = new THREE.Vector3()
    this._camRight = new THREE.Vector3()
    this._camUp = new THREE.Vector3()
  }

  // Path distance in metres from a source channel to a world point.
  pathDist(channel, x, z) {
    const S = this.SUB, C = this.cell
    const gx = Math.max(0, Math.min(this.GW - 1, Math.floor(x / C * S)))
    const gz = Math.max(0, Math.min(this.GH - 1, Math.floor(z / C * S)))
    return this.channels[channel][gz * this.GW + gx]
  }

  emitFootstep(x, z) {
    const f = this.foot[this.footSlot]
    f.x = x; f.z = z; f.age = 0
    this.footSlot = (this.footSlot + 1) % this.foot.length
  }

  update(dt, t, px, pz, opts = {}) {
    const playing = !!opts.playing
    const enabled = getSettings().soundWaves !== false
    this.justDripped = false
    this.dripMid = false
    this.justBreath[0] = this.justBreath[1] = false
    this.breathMid[0] = this.breathMid[1] = false

    // ---- exit water drip: one loop = one wavefront ----
    const prevExit = this.exitAge
    this.exitAge += dt
    if (this.exitAge >= this.exitLife * 0.5 && prevExit < this.exitLife * 0.5) this.dripMid = true
    if (this.exitAge >= this.exitLife) { this.exitAge -= this.exitLife; this.justDripped = true }

    // ---- whispers ----
    for (let i = 0; i < 2; i++) {
      const life = this.whisperLife[i]
      const prev = this.whisperAge[i]
      let a = prev + dt
      if (a >= life * 0.5 && prev < life * 0.5) this.breathMid[i] = true
      if (a >= life) { a -= life; this.justBreath[i] = true }
      this.whisperAge[i] = a
    }

    // ---- footsteps from pure player displacement (independent of audio) ----
    for (const f of this.foot) if (f.age < 99) f.age += dt
    if (playing && opts.moving !== false) {
      if (this.lastX === null) { this.lastX = px; this.lastZ = pz }
      const dx = px - this.lastX, dz = pz - this.lastZ
      const d = Math.hypot(dx, dz)
      if (d > 2.2) this.stride = 0 // teleport / respawn: do not fire a burst
      else if (d > 0.0005) {
        this.stride += d
        // ~1.4 m between bootfalls — same cadence as the audio footsteps
        while (this.stride >= 1.4) {
          this.stride -= 1.4
          this.emitFootstep(px, pz)
        }
      }
      this.lastX = px; this.lastZ = pz
    } else {
      this.lastX = px; this.lastZ = pz
      this.stride = 0
    }

    // ---- uniforms ----
    const u = this.uniforms
    const active = playing && enabled
    this.group.visible = active
    u.uOpacity.value = active ? 1 : 0
    u.uExit.value.set(this.exitAge, this.exitLife, this.exitSpeed, 1)
    u.uWhisperA.value.set(this.whisperAge[0], this.whisperLife[0], this.whisperSpeed[0], active ? 1 : 0)
    u.uWhisperB.value.set(this.whisperAge[1], this.whisperLife[1], this.whisperSpeed[1], active ? 1 : 0)
    const fu = [u.uFoot0, u.uFoot1, u.uFoot2, u.uFoot3]
    for (let i = 0; i < 4; i++) {
      const f = this.foot[i]
      fu[i].value.set(f.x, f.z, f.age, f.age < this.footLife ? 1 : 0)
    }

    // ---- off-screen edge indicators ----
    if (active && opts.camera) this._drawEdges(opts.camera, px, pz)
    else this._hideCanvas()
  }

  _ensureCanvas() {
    if (!this.canDom) return false
    if (!this.canvas) {
      const c = document.createElement('canvas')
      c.id = 'waveHud'
      c.setAttribute('aria-hidden', 'true')
      c.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:28;'
      document.body.appendChild(c)
      this.canvas = c
      this.hctx = c.getContext('2d')
    }
    return !!this.hctx
  }

  _hideCanvas() {
    if (this.canvas && this.canvas.style.display !== 'none') {
      this.canvas.style.display = 'none'
      if (this.hctx) this.hctx.clearRect(0, 0, this._w, this._h)
    }
  }

  // Edge arc direction: camera-space x/y of the source (works behind the
  // camera too — it simply points left/right/behind), mapped onto an inset
  // ellipse and drawn as a small inward-bulging arc at the screen edge.
  _edgePoint(cam, x, y, z, w, h) {
    this._camPos.setFromMatrixPosition(cam.matrixWorld)
    cam.getWorldDirection(this._camDir)
    this._camRight.setFromMatrixColumn(cam.matrixWorld, 0)
    this._camUp.setFromMatrixColumn(cam.matrixWorld, 1)
    const dxw = x - this._camPos.x, dyw = y - this._camPos.y, dzw = z - this._camPos.z
    const cx = dxw * this._camRight.x + dyw * this._camRight.y + dzw * this._camRight.z
    const cy = dxw * this._camUp.x + dyw * this._camUp.y + dzw * this._camUp.z
    const cz = dxw * this._camDir.x + dyw * this._camDir.y + dzw * this._camDir.z // >0 = in front
    this._proj.set(x, y, z).project(cam)
    const ndcZ = this._proj.z
    const onScreen = cz > 0.05 && ndcZ > -1 && ndcZ < 1 && Math.abs(this._proj.x) < 0.88 && Math.abs(this._proj.y) < 0.84
    if (onScreen) return null
    let dx = cx, dy = cy
    if (Math.hypot(dx, dy) < 0.08) dy = -1 // straight ahead but hidden, or straight behind
    const len = Math.hypot(dx, dy) || 1
    dx /= len; dy /= len
    const marginX = Math.min(74, w * 0.13), marginY = Math.min(62, h * 0.13)
    const rx = Math.max(24, w * 0.5 - marginX), ry = Math.max(24, h * 0.5 - marginY)
    const q = Math.hypot(dx / rx, dy / ry) || 1e-4
    const ex = dx / q, ey = dy / q // offset from screen centre (y up)
    const px = w * 0.5 + ex, py = h * 0.5 - ey
    const ux = ex, uy = -ey
    const ul = Math.hypot(ux, uy) || 1
    return { px, py, ux: ux / ul, uy: uy / ul, ang: Math.atan2(-ey, ex) }
  }

  _arc(ctx, c, R, a0, a1) {
    ctx.beginPath()
    ctx.arc(c.px - c.ux * R, c.py - c.uy * R, R, a0, a1)
    ctx.stroke()
  }

  _drawEdges(cam, px, pz) {
    if (!this._ensureCanvas()) return
    const w = window.innerWidth || 360, h = window.innerHeight || 640
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    if (w !== this._w || h !== this._h || dpr !== this._dpr) {
      this._w = w; this._h = h; this._dpr = dpr
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr)
    }
    const ctx = this.hctx
    this.canvas.style.display = 'block'
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    cam.updateMatrixWorld()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    // ---- exit: pale-blue double arc, clearer the closer you are (path metres) ----
    {
      const c = this._edgePoint(cam, this.exitPos.x, 1.15, this.exitPos.z, w, h)
      if (c) {
        const d = this.pathDist(0, px, pz)
        const vis = Math.max(0, Math.min(1, 1 - d / (this.maxD[0] || 1)))
        const a = 0.13 + 0.55 * Math.pow(vis, 0.8)
        ctx.strokeStyle = `rgba(150,205,255,${a.toFixed(3)})`
        ctx.lineWidth = 2.2
        this._arc(ctx, c, 12, c.ang - 0.62, c.ang + 0.62)
        ctx.strokeStyle = `rgba(150,205,255,${(a * 0.78).toFixed(3)})`
        ctx.lineWidth = 1.6
        this._arc(ctx, c, 19, c.ang - 0.5, c.ang + 0.5)
      }
    }
    // ---- whispers: dark-red serrated arc ----
    for (let i = 0; i < 2; i++) {
      const wp = this.whisperPos[i]
      const c = this._edgePoint(cam, wp.x, 1.2, wp.z, w, h)
      if (!c) continue
      const d = this.pathDist(1 + i, px, pz)
      const vis = Math.max(0, Math.min(1, 1 - d / (this.maxD[1 + i] || 1)))
      const a = 0.08 + 0.46 * Math.pow(vis, 0.8)
      ctx.strokeStyle = `rgba(176,52,44,${a.toFixed(3)})`
      ctx.lineWidth = 2.2
      const R = 13, steps = 14, span = 0.6
      ctx.beginPath()
      for (let k = 0; k <= steps; k++) {
        const ang = c.ang - span + (span * 2) * (k / steps)
        const rr = R + (k % 2 ? 3.2 : -2.4)
        const x = c.px - c.ux * R + Math.cos(ang) * rr
        const y = c.py - c.uy * R + Math.sin(ang) * rr
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
  }

  dispose() {
    this.material.dispose()
    this.floor.geometry.dispose()
    this.ceil.geometry.dispose()
    this.fieldTex.dispose()
    if (this.canvas && this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas)
    this.canvas = null; this.hctx = null
  }
}
