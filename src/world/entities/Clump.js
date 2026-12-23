import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Entity 5 "Clump": a waist-high knot of mismatched limbs around a toothed
// centre. It folds itself up just round a corner and hunts by sound; within
// eight feet it rears back and throws its longest limb at you.
// All clumps share four InstancedMeshes (limb segments, hands, flesh, faces);
// limbs are planted with a stepping gait and solved with two-bone IK.

const LIMBS = 11
const LUMPS = 10
const REACH = 2.44            // 8 ft
const PERSONAL = 1.35         // it stops this far off to rear up
const SPEED = 4.35            // walk 3.3 < clump < sprint 5.7
const HEAR = { still: 0, crouch: 1.5, walk: 5.6, sprint: 13 }

const UP = new THREE.Vector3(0, 1, 0)

function skinTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#c3b9ae'; ctx.fillRect(0, 0, 128, 128)
  for (let i = 0; i < 16; i++) { // livid patches
    const x = Math.random() * 128, y = Math.random() * 128, R = 10 + Math.random() * 26
    const g = ctx.createRadialGradient(x, y, 0, x, y, R)
    g.addColorStop(0, i % 3 ? 'rgba(74,48,62,0.5)' : 'rgba(92,88,58,0.45)'); g.addColorStop(1, 'rgba(74,48,62,0)')
    ctx.fillStyle = g; ctx.fillRect(x - R, y - R, R * 2, R * 2)
  }
  for (let i = 0; i < 900; i++) { // dry, cracked
    ctx.fillStyle = ['#8f8379', '#ddd3c8', '#6d5850'][i % 3]; ctx.globalAlpha = 0.2
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 3, 1 + Math.random() * 2)
  }
  for (let i = 0; i < 9; i++) { // veins
    let x = Math.random() * 128, y = Math.random() * 128
    ctx.strokeStyle = i % 2 ? '#6d5a76' : '#7a3f38'; ctx.globalAlpha = 0.28; ctx.lineWidth = 1.2
    ctx.beginPath(); ctx.moveTo(x, y)
    for (let k = 0; k < 7; k++) { x += (Math.random() - 0.5) * 26; y += Math.random() * 18; ctx.lineTo(x, y) }
    ctx.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

const tint = (geo, hex) => {
  const c = new THREE.Color(hex), n = geo.attributes.position.count
  const a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return geo
}

export function createClumps({ group, level, rng, track, blocked, count = 4 }) {
  const skin = track(new THREE.MeshStandardMaterial({ map: track(skinTexture(), 'tex'), roughness: 0.82, metalness: 0 }), 'mat')
  const segGeo = track(new THREE.CapsuleGeometry(1, 0.86, 4, 9), 'geo')
  segGeo.scale(1, 1 / 1.7, 1) // unit-ish length, rounded joints
  {
    const p = segGeo.attributes.position // muscle: fat at the root, thin at the joint
    for (let i = 0; i < p.count; i++) { const k = 1.12 - (p.getY(i) + 0.8) * 0.26; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k) }
    segGeo.computeVertexNormals()
  }
  const handParts = [new THREE.SphereGeometry(0.042, 8, 6)]
  handParts[0].scale(1, 0.55, 1.15)
  for (let i = 0; i < 5; i++) {
    const f = new THREE.CapsuleGeometry(0.0105, i === 4 ? 0.05 : 0.085, 2, 5)
    f.rotateX(Math.PI / 2); f.translate(0, 0, 0.07)
    f.rotateX(0.25); f.rotateY(i === 4 ? 1.15 : (i - 1.5) * 0.26)
    f.translate(i === 4 ? 0.02 : (i - 1.5) * 0.017, 0, i === 4 ? 0 : 0.02)
    handParts.push(f)
  }
  const handGeo = track(mergeGeometries(handParts), 'geo')
  const lumpGeo = track(new THREE.SphereGeometry(0.21, 12, 9), 'geo')
  // face: a hole with too many teeth, and eyes that never quite match
  const faceParts = [tint(new THREE.CircleGeometry(0.125, 18), 0x050102)]
  {
    const j = (i) => Math.abs(Math.sin(i * 91.7) * 4375.85) % 1 // fixed jitter: crooked, but the same for all
    for (const [R, w, hex] of [[0.13, 0.03, 0x3d1a18], [0.106, 0.015, 0x25090a]]) {
      const gum = tint(new THREE.TorusGeometry(R, w, 7, 20), hex); gum.scale(1, 1, 0.7); faceParts.push(gum)
    }
    for (let i = 0; i < 34; i++) { // two rows
      const row = i < 21 ? 0 : 1, n = row ? 13 : 21, h = (row ? 0.026 : 0.034) + j(i) * 0.044
      const tooth = tint(new THREE.ConeGeometry(0.0055 + j(i + 50) * 0.0055, h, 5), [0x9a8a66, 0xb3a684, 0x6f5e42][i % 3])
      tooth.rotateZ(Math.PI + (j(i + 90) - 0.5) * 0.5); tooth.translate(0, (row ? 0.102 : 0.124) - h / 2, row ? 0.004 : 0.02)
      tooth.rotateZ((i + j(i + 20) * 0.8) / n * Math.PI * 2); faceParts.push(tooth)
    }
    for (const [x, y, r] of [[-0.17, 0.11, 0.021], [0.13, 0.17, 0.027], [0.19, -0.04, 0.015], [-0.09, 0.2, 0.014], [0.2, 0.08, 0.012]]) {
      const lid = tint(new THREE.SphereGeometry(r * 1.35, 10, 8), 0x4a2f2e); lid.scale(1.15, 0.9, 0.8); lid.translate(x, y, -r * 0.45); faceParts.push(lid)
      const e = tint(new THREE.SphereGeometry(r, 10, 8), 0x9c8d76); e.translate(x, y, 0); faceParts.push(e)
      const iris = tint(new THREE.CircleGeometry(r * 0.62, 10), 0x2a1712); iris.translate(x, y, r * 0.86); faceParts.push(iris)
      const pu = tint(new THREE.CircleGeometry(r * 0.34, 10), 0x000000); pu.translate(x, y, r * 1.02); faceParts.push(pu)
      const tear = tint(new THREE.PlaneGeometry(r * 0.3, r * 3), 0x2b1816); tear.translate(x, y - r * 2, r * 0.6); faceParts.push(tear)
    }
  }
  const faceGeo = track(mergeGeometries(faceParts), 'geo')
  const faceMat = track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, side: THREE.DoubleSide }), 'mat')

  const segs = new THREE.InstancedMesh(segGeo, skin, count * LIMBS * 2)
  const hands = new THREE.InstancedMesh(handGeo, skin, count * LIMBS)
  const lumps = new THREE.InstancedMesh(lumpGeo, skin, count * LUMPS)
  const faces = new THREE.InstancedMesh(faceGeo, faceMat, count)
  const zero = new THREE.Matrix4().makeScale(0, 0, 0)
  for (const m of [segs, hands, lumps, faces]) {
    m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    for (let i = 0; i < m.count; i++) m.setMatrixAt(i, zero)
    group.add(m)
  }

  const TONES = [0xb4aca2, 0x847a72, 0xc9c2b8, 0x5b4d47, 0x988579, 0x8b9086, 0x7d666a] // nobody's arms match
  const spots = [...level.ambush]
  for (let i = spots.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; [spots[i], spots[j]] = [spots[j], spots[i]] }
  const col = new THREE.Color()
  const list = []
  for (let i = 0; i < count; i++) {
    const home = spots.find((s) => !list.some((c) => Math.hypot(c.x - s.x, c.z - s.z) < 22)) || spots[i]
    if (!home) break
    const c = {
      i, x: home.x, z: home.z, home, yaw: rng() * 6.28, y: 0.3, vx: 0, vz: 0, state: 'dormant', t: rng() * 9, dist: 999, lost: 0,
      last: { x: 0, z: 0 }, relocate: 20 + rng() * 25, skitter: 0, shown: false, strike: 0, limbs: [], lumps: []
    }
    for (let k = 0; k < LIMBS; k++) {
      const leg = k % 3 === 0
      const l1 = (leg ? 0.40 : 0.33) + rng() * 0.09, l2 = (leg ? 0.42 : 0.32) + rng() * 0.09
      c.limbs.push({
        ang: k / LIMBS * Math.PI * 2 + (rng() - 0.5) * 0.35, l1, l2, r: (leg ? 0.058 : 0.043) + rng() * 0.012,
        root: 0.13 + rng() * 0.07, lift: (rng() - 0.35) * 0.22, waver: k % 4 === 2, phase: rng() * 9,
        foot: new THREE.Vector3(home.x, 0, home.z), from: new THREE.Vector3(), to: new THREE.Vector3(), step: 1
      })
      col.set(TONES[(rng() * TONES.length) | 0])
      segs.setColorAt((i * LIMBS + k) * 2, col); segs.setColorAt((i * LIMBS + k) * 2 + 1, col); hands.setColorAt(i * LIMBS + k, col)
    }
    c.longest = c.limbs.reduce((a, b, k) => (b.l1 + b.l2 > c.limbs[a].l1 + c.limbs[a].l2 ? k : a), 0)
    for (let k = 0; k < LUMPS; k++) {
      c.lumps.push({ // shoulders, hips, a folded back: long lumps lying every way
        x: (rng() - 0.5) * 0.34, y: (rng() - 0.5) * 0.3, z: (rng() - 0.5) * 0.34, phase: rng() * 9,
        sx: 0.85 + rng() * 0.5, sy: 0.45 + rng() * 0.3, sz: 0.5 + rng() * 0.3,
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rng() * 6, rng() * 6, rng() * 6))
      })
      col.set(TONES[(rng() * TONES.length) | 0]); lumps.setColorAt(i * LUMPS + k, col)
    }
    list.push(c)
  }

  // ---------- pose ----------
  const A = new THREE.Vector3(), B = new THREE.Vector3(), K = new THREE.Vector3(), U = new THREE.Vector3(), N = new THREE.Vector3()
  const Q = new THREE.Quaternion(), S = new THREE.Vector3(), M = new THREE.Matrix4(), P = new THREE.Vector3(), E = new THREE.Euler()
  function bone(mesh, idx, a, b, r) {
    U.subVectors(b, a); const len = Math.max(0.01, U.length()); U.divideScalar(len)
    Q.setFromUnitVectors(UP, U)
    M.compose(P.addVectors(a, b).multiplyScalar(0.5), Q, S.set(r, len * 0.62, r))
    mesh.setMatrixAt(idx, M)
  }
  function pose(c, t, dt, px, pz) {
    const curled = c.state === 'dormant' ? 1 : c.state === 'rise' ? Math.max(0, 1 - c.t / 0.7) : 0
    const twitch = Math.sin(t * 1.7 + c.i * 4) * Math.sin(t * 0.63 + c.i)
    const targetY = curled > 0.5 ? 0.27 + twitch * 0.015 : c.state === 'windup' ? 0.78 : 0.56 + Math.sin(t * 9 + c.i) * 0.035
    c.y += (targetY - c.y) * Math.min(1, dt * 7)
    const speed = Math.hypot(c.vx, c.vz)
    for (let k = 0; k < LIMBS; k++) {
      const L = c.limbs[k], idx = c.i * LIMBS + k
      const a = L.ang + c.yaw
      const dx = Math.cos(a), dz = Math.sin(a)
      A.set(c.x + dx * L.root, c.y + L.lift * 0.6, c.z + dz * L.root)
      const spread = curled ? 0.24 + 0.1 * Math.sin(L.phase) : (L.l1 + L.l2) * 0.86
      const wantX = c.x + dx * spread + c.vx * 0.16, wantZ = c.z + dz * spread + c.vz * 0.16
      const reaching = (c.state === 'windup' || c.state === 'strike') && k === c.longest
      let r = L.r, l1 = L.l1, l2 = L.l2
      if (reaching) {
        // rear back overhead, then throw it the full eight feet
        const f = Math.atan2(pz - c.z, px - c.x)
        if (c.state === 'windup') L.foot.lerp(B.set(c.x - Math.cos(f) * 0.35, c.y + 0.75, c.z - Math.sin(f) * 0.35), Math.min(1, dt * 12))
        else { const u = Math.min(1, c.t / 0.16); L.foot.lerp(B.set(px, 1.15, pz), u) }
        const d = L.foot.distanceTo(A)
        if (d > l1 + l2) { const s = d / (l1 + l2) * 1.01; l1 *= s; l2 *= s; r *= 0.86 }
        L.step = 1
      } else if (L.waver && !curled) {
        // too many arms to walk on: these ones feel the air
        L.foot.lerp(B.set(c.x + dx * 0.44, c.y + 0.42 + 0.16 * Math.sin(t * 4.1 + L.phase), c.z + dz * 0.44 + 0.12 * Math.sin(t * 5.3 + L.phase)), Math.min(1, dt * 9))
        L.step = 1
      } else if (L.step < 1) {
        L.step = Math.min(1, L.step + dt * (speed > 1 ? 9 : 4))
        L.foot.lerpVectors(L.from, L.to, L.step)
        L.foot.y = Math.sin(L.step * Math.PI) * 0.22 + 0.02
      } else {
        const off = Math.hypot(L.foot.x - wantX, L.foot.z - wantZ)
        const busy = c.limbs[(k + 1) % LIMBS].step < 0.6 || c.limbs[(k + LIMBS - 1) % LIMBS].step < 0.6
        if (off > 1.2 || (off > (curled ? 0.16 : 0.24) && !busy) || L.foot.y > 0.05) {
          L.from.copy(L.foot); L.to.set(wantX, 0.02, wantZ); L.step = off > 2.5 ? 1 : 0
          if (off > 2.5) L.foot.copy(L.to)
        }
      }
      // two-bone IK, knees up and out
      B.copy(L.foot)
      U.subVectors(B, A)
      let d = U.length()
      const max = (l1 + l2) * 0.995
      if (d > max) { B.copy(A).addScaledVector(U, max / d); d = max; U.subVectors(B, A) }
      U.divideScalar(Math.max(d, 1e-4))
      const along = Math.max(-l1, Math.min(l1, (l1 * l1 - l2 * l2 + d * d) / (2 * Math.max(d, 1e-4))))
      const h = Math.sqrt(Math.max(0, l1 * l1 - along * along))
      N.set(dx * 0.6, 1, dz * 0.6); N.addScaledVector(U, -N.dot(U))
      if (N.lengthSq() < 1e-4) N.set(dz, 0, -dx)
      N.normalize()
      K.copy(A).addScaledVector(U, along).addScaledVector(N, h)
      bone(segs, idx * 2, A, K, r)
      bone(segs, idx * 2 + 1, K, B, r * 0.78)
      const grip = reaching ? -0.4 : L.foot.y > 0.2 ? -0.6 + Math.sin(t * 6 + L.phase) * 0.4 : 0
      M.compose(B, Q.setFromEuler(E.set(grip, Math.PI / 2 - a, 0, 'YXZ')), S.setScalar(reaching ? 1.7 : 1.15))
      hands.setMatrixAt(idx, M)
    }
    c.lumps.forEach((l, k) => {
      const s = 0.95 * (1 + 0.06 * Math.sin(t * (curled ? 1.3 : 6) + l.phase))
      M.compose(P.set(c.x + l.x, c.y + l.y * (curled ? 0.6 : 1), c.z + l.z), l.q, S.set(l.sx * s, l.sy * s, l.sz * s))
      lumps.setMatrixAt(c.i * LUMPS + k, M)
    })
    // the middle of it always turns to you
    const f = curled > 0.5 ? c.yaw : Math.atan2(px - c.x, pz - c.z)
    const open = c.state === 'windup' || c.state === 'strike' ? 1.45 : 1 + 0.12 * Math.sin(t * 11)
    M.compose(P.set(c.x + Math.sin(f) * 0.27, c.y + 0.03, c.z + Math.cos(f) * 0.27), Q.setFromEuler(E.set(curled > 0.5 ? 0.5 : -0.35, f, 0, 'YXZ')), S.setScalar(open))
    faces.setMatrixAt(c.i, M)
  }
  function hide(c) {
    for (let k = 0; k < LIMBS; k++) { segs.setMatrixAt((c.i * LIMBS + k) * 2, zero); segs.setMatrixAt((c.i * LIMBS + k) * 2 + 1, zero); hands.setMatrixAt(c.i * LIMBS + k, zero) }
    for (let k = 0; k < LUMPS; k++) lumps.setMatrixAt(c.i * LUMPS + k, zero)
    faces.setMatrixAt(c.i, zero)
  }
  function settle(c, x, z) { // drop it somewhere already folded up
    c.x = x; c.z = z; c.vx = c.vz = 0
    for (const L of c.limbs) { L.foot.set(x + Math.cos(L.ang + c.yaw) * 0.25, 0.02, z + Math.sin(L.ang + c.yaw) * 0.25); L.step = 1 }
  }
  list.forEach((c) => settle(c, c.x, c.z))

  function wake(c, events, bang = false) {
    c.state = 'rise'; c.t = 0; c.lost = 0; c.bang = bang // bang: it goes to the noise, not to you
    events.push({ type: 'clumpWake', dist: c.dist, x: c.x, z: c.z })
  }

  // ---------- behaviour ----------
  function update(dt, t, px, pz, ctx, events) {
    const noise = ctx.silenced ? 0 : HEAR[ctx.gait] || 0
    let dirty = false
    for (const c of list) {
      c.t += dt
      const dx = px - c.x, dz = pz - c.z
      const d = c.dist = Math.hypot(dx, dz)
      const sees = () => d < 9 && !blocked(c.x, c.z, px, pz)
      let sp = 0, goal = null
      if (c.state === 'dormant') {
        if (!ctx.safe && !ctx.silenced && d < noise) wake(c, events)
        else if ((c.relocate -= dt) < 0) {
          // unseen and forgotten: be round a different corner next time
          c.relocate = 18 + rng() * 22
          if (d > 30) {
            const pick = spots.filter((s) => {
              const q = Math.hypot(s.x - px, s.z - pz)
              return q > 15 && q < 34 && blocked(s.x, s.z, px, pz) && !list.some((o) => o !== c && Math.hypot(o.x - s.x, o.z - s.z) < 18)
            })
            if (pick.length) { const s = pick[(rng() * pick.length) | 0]; c.home = s; settle(c, s.x, s.z) }
          }
        }
      } else if (c.state === 'rise') {
        if (!c.bang) { c.last.x = px; c.last.z = pz }
        if (c.t > 0.75) { c.state = 'chase'; c.t = 0 }
      } else if (c.state === 'chase') {
        const heard = !ctx.silenced && (d < Math.max(noise * 1.5, 1.6) || sees())
        if (heard) { c.last.x = px; c.last.z = pz; c.lost = 0; c.bang = false }
        else if (!c.bang || Math.hypot(c.last.x - c.x, c.last.z - c.z) < 1.2) { c.bang = false; c.lost += dt }
        if (!heard || d > PERSONAL) { goal = c.last; sp = SPEED }
        if (heard && d < REACH - 0.15 && c.t > 0.5 && sees()) { c.state = 'windup'; c.t = 0; events.push({ type: 'clumpWindup', x: c.x, z: c.z }) }
        else if (ctx.safe || c.lost > 5.5 || d > 30 || (c.lost > 1.5 && Math.hypot(c.last.x - c.x, c.last.z - c.z) < 0.8)) {
          c.state = 'return'; c.t = 0
          let best = Infinity
          for (const s of spots) { const q = Math.hypot(s.x - c.x, s.z - c.z); if (q < best && Math.hypot(s.x - px, s.z - pz) > 9) { best = q; c.home = s } }
          events.push({ type: 'clumpLost', safe: ctx.safe })
        }
      } else if (c.state === 'windup') {
        if (c.t > 0.5) { c.state = 'strike'; c.t = 0; c.hit = false }
      } else if (c.state === 'strike') {
        if (!c.hit && c.t > 0.11) {
          c.hit = true
          if (d < REACH + 0.25 && !ctx.safe && !blocked(c.x, c.z, px, pz)) events.push({ type: 'clumpHit', x: c.x, z: c.z })
        }
        if (c.t > 0.32) { c.state = 'recoil'; c.t = 0 }
      } else if (c.state === 'recoil') { // chews on what it got
        if (c.t > 3.6) { c.state = 'chase'; c.t = 0; c.lost = 0; c.last.x = px; c.last.z = pz }
      } else if (c.state === 'return') {
        goal = c.home; sp = 2.1
        if (!ctx.safe && !ctx.silenced && c.t > 2.5 && d < noise) { wake(c, events) }
        else if (Math.hypot(c.home.x - c.x, c.home.z - c.z) < 0.35 || c.t > 40) { c.state = 'dormant'; c.t = 0; c.relocate = 25 }
      }
      if (goal) {
        let w = level.steer(c, goal.x, goal.z)
        if (blocked(c.x, c.z, w.x, w.z)) w = level.nodes.reduce((a, n) => (Math.hypot(n.x - c.x, n.z - c.z) < Math.hypot(a.x - c.x, a.z - c.z) ? n : a)) // round the corner, not through it
        const gx = w.x - c.x, gz = w.z - c.z, gl = Math.hypot(gx, gz) || 1
        const k = Math.min(1, gl / 0.3) * sp
        c.vx += (gx / gl * k - c.vx) * Math.min(1, dt * 8)
        c.vz += (gz / gl * k - c.vz) * Math.min(1, dt * 8)
        c.yaw += dt * 0.8 * (c.i % 2 ? 1 : -1)
      } else { c.vx *= Math.max(0, 1 - dt * 9); c.vz *= Math.max(0, 1 - dt * 9) }
      if (d < PERSONAL - 0.2 && d > 0.01 && c.state !== 'dormant') { // never inside you: gives ground, walls allowing
        const bx = -dx / d, bz = -dz / d
        const room = !blocked(c.x, c.z, c.x + bx * 0.55, c.z + bz * 0.55)
        c.vx = room ? bx * 2.4 : 0; c.vz = room ? bz * 2.4 : 0
      }
      c.x += c.vx * dt; c.z += c.vz * dt
      c.skitter -= dt
      if (sp > 0 && c.skitter <= 0 && d < 22) { c.skitter = 0.3 + rng() * 0.08; events.push({ type: 'skitter', dist: d, x: c.x, z: c.z }) }
      if (d < 34) { pose(c, t, dt, px, pz); c.shown = dirty = true } else if (c.shown) { hide(c); c.shown = false; dirty = true }
    }
    const any = list.some((c) => c.shown)
    for (const m of [segs, hands, lumps, faces]) { m.visible = any; if (dirty) m.instanceMatrix.needsUpdate = true }
  }

  return {
    list, update,
    // a loud bang (breaker): the nearest two in earshot come to look
    alert(x, z, radius, events) {
      const near = (c) => Math.hypot(c.x - x, c.z - z)
      for (const c of list.filter((q) => q.state === 'dormant' && near(q) < radius).sort((a, b) => near(a) - near(b)).slice(0, 2)) { wake(c, events, true); c.last.x = x; c.last.z = z }
    }
  }
}
