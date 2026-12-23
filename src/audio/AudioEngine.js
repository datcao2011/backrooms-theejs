// Fully procedural Web Audio: 60 Hz fluorescent hum (+harmonics) that
// swells near flickering fixtures and in random buzz spikes, damp-carpet
// footsteps, a low ambient drone, and hallucinated whispers/scratching
// behind the walls (Level 0's "unconfirmed" auditory anomalies).

export class AudioEngine {
  constructor() {
    this.ctx = null
    this.enabled = false
    this.master = null
    this.humGain = null
    this.humOsc = []
    this.noiseBuf = null
    this.spike = 0
    this.spikeTimer = 4 + Math.random() * 8
    this.heartTimer = 0
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return }
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    const ctx = this.ctx = new AC()
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -18; comp.ratio.value = 6
    comp.connect(ctx.destination)
    this.master = ctx.createGain(); this.master.gain.value = 0.9
    this.master.connect(comp)

    // shared noise buffer (2s white)
    const len = ctx.sampleRate * 2
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = this.noiseBuf.getChannelData(0)
    let brown = 0
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1
      brown = (brown + 0.02 * w) / 1.02
      d[i] = (w * 0.6 + brown * 3.2) * 0.5
    }

    // ---- fluorescent hum: 60Hz saw + 120 + 240 partials ----
    const humFilter = ctx.createBiquadFilter()
    humFilter.type = 'lowpass'; humFilter.frequency.value = 520; humFilter.Q.value = 0.6
    this.humFilter = humFilter
    this.humGain = ctx.createGain(); this.humGain.gain.value = 0.0
    humFilter.connect(this.humGain); this.humGain.connect(this.master)
    const mk = (type, freq, g) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq
      const og = ctx.createGain(); og.gain.value = g
      o.connect(og); og.connect(humFilter); o.start()
      return o
    }
    this.humOsc.push(mk('sawtooth', 60, 0.55))
    this.humOsc.push(mk('sine', 120, 0.5))
    this.humOsc.push(mk('square', 240, 0.12))
    this.humOsc.push(mk('sine', 60.7, 0.25)) // beating against mains = alive

    // ---- ambient drone + room tone ----
    const drone = ctx.createGain(); drone.gain.value = 0.016
    const dOsc = ctx.createOscillator(); dOsc.type = 'sine'; dOsc.frequency.value = 54
    dOsc.connect(drone); drone.connect(this.master); dOsc.start()
    this.roomToneGain = ctx.createGain(); this.roomToneGain.gain.value = 0.012
    const rt = ctx.createBufferSource(); rt.buffer = this.noiseBuf; rt.loop = true
    const rtF = ctx.createBiquadFilter(); rtF.type = 'lowpass'; rtF.frequency.value = 320
    rt.connect(rtF); rtF.connect(this.roomToneGain); this.roomToneGain.connect(this.master); rt.start()

    this.enabled = true
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  }

  noiseSrc(rate = 1) {
    const s = this.ctx.createBufferSource()
    s.buffer = this.noiseBuf
    s.playbackRate.value = rate
    s.start(0, Math.random() * 1.5)
    return s
  }

  // main per-frame spatial update: nearest flickering fixture distance,
  // manila-room calm, random buzz spikes (wikidot: volume fluctuates
  // severely and randomly; spikes can damage hearing — keep moving)
  update(dt, { flickerDist = 999, inManila = false, sanity = 100, time = 0 } = {}) {
    if (!this.enabled) return
    const ctx = this.ctx, t = ctx.currentTime
    this.spikeTimer -= dt
    if (this.spikeTimer <= 0) {
      this.spike = 0.5 + Math.random() * 1.3
      this.spikeTimer = 14 + Math.random() * 35
    }
    this.spike = Math.max(0, this.spike - dt * 0.25)
    const prox = Math.exp(-flickerDist / 7)
    let hum = 0.028 + prox * 0.10 + this.spike * 0.13
    hum *= (0.9 + 0.1 * Math.sin(time * 23))
    if (inManila) hum *= 0.32
    this.humGain.gain.setTargetAtTime(hum, t, 0.08)
    // pitch sag during spikes — mains strain
    const sag = 1 - this.spike * 0.03
    this.humOsc.forEach((o, i) => {
      const base = [60, 120, 240, 60.7][i]
      o.frequency.setTargetAtTime(base * sag, t, 0.2)
    })
    this.roomToneGain.gain.setTargetAtTime(inManila ? 0.007 : 0.012, t, 0.4)
    // heartbeat at low sanity
    if (sanity < 28) {
      this.heartTimer -= dt
      if (this.heartTimer <= 0) {
        this.heartTimer = 0.85 + (28 - sanity) * 0.004
        this.thump(0.5); setTimeout(() => this.thump(0.3), 180)
      }
    }
  }
  thump(v = 0.4) {
    if (!this.enabled) return
    const ctx = this.ctx, t = ctx.currentTime
    const o = ctx.createOscillator(); o.type = 'sine'
    o.frequency.setValueAtTime(58, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.16)
    const g = ctx.createGain()
    g.gain.setValueAtTime(v * 0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2)
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.22)
  }

  footstep(intensity, crouching) {
    if (!this.enabled) return
    const ctx = this.ctx, t = ctx.currentTime
    const src = this.noiseSrc(0.5 + Math.random() * 0.3)
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'
    f.frequency.value = crouching ? 300 : 480 + Math.random() * 120
    const g = ctx.createGain()
    const v = (crouching ? 0.10 : 0.16 + intensity * 0.14)
    g.gain.setValueAtTime(v, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13)
    src.connect(f); f.connect(g); g.connect(this.master)
    src.stop(t + 0.16)
    // wet squelch tail
    if (!crouching && Math.random() < 0.4) {
      const s2 = this.noiseSrc(0.9)
      const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 900 + Math.random() * 600; f2.Q.value = 4
      const g2 = ctx.createGain()
      g2.gain.setValueAtTime(0.03, t + 0.02); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.12)
      s2.connect(f2); f2.connect(g2); g2.connect(this.master); s2.stop(t + 0.14)
    }
  }

  click() { // flashlight switch
    if (!this.enabled) return
    const ctx = this.ctx, t = ctx.currentTime
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 1900
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.045)
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.05)
    const s = this.noiseSrc(1.6)
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2600
    const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.1, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.05)
    s.connect(f); f.connect(g2); g2.connect(this.master); s.stop(t + 0.06)
  }

  pickup() {
    if (!this.enabled) return
    const ctx = this.ctx, t = ctx.currentTime
    ;[520, 780].forEach((fr, i) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fr
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t + i * 0.07)
      g.gain.exponentialRampToValueAtTime(0.09, t + i * 0.07 + 0.02)
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.07 + 0.22)
      o.connect(g); g.connect(this.master); o.start(t + i * 0.07); o.stop(t + i * 0.07 + 0.25)
    })
  }

  drink() { // glass clink + swallows
    if (!this.enabled) return
    const ctx = this.ctx, t = ctx.currentTime
    const clink = ctx.createOscillator(); clink.type = 'sine'; clink.frequency.value = 2600 + Math.random() * 400
    const cg = ctx.createGain()
    cg.gain.setValueAtTime(0.14, t); cg.gain.exponentialRampToValueAtTime(0.001, t + 0.3)
    clink.connect(cg); cg.connect(this.master); clink.start(t); clink.stop(t + 0.32)
    for (let i = 0; i < 3; i++) {
      const s = this.noiseSrc(0.7)
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 6
      f.frequency.setValueAtTime(500 + i * 120, t + 0.15 + i * 0.22)
      f.frequency.exponentialRampToValueAtTime(300, t + 0.15 + i * 0.22 + 0.14)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t + 0.1 + i * 0.22)
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.18 + i * 0.22)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3 + i * 0.22)
      s.connect(f); f.connect(g); g.connect(this.master); s.stop(t + 0.35 + i * 0.22)
    }
  }

  eatBar() {
    if (!this.enabled) return
    const ctx = this.ctx, t = ctx.currentTime
    const s = this.noiseSrc(1.1)
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 1.2
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4)
    s.connect(f); f.connect(g); g.connect(this.master); s.stop(t + 0.45)
    this.drink()
  }

  paper() {
    if (!this.enabled) return
    const ctx = this.ctx, t = ctx.currentTime
    const s = this.noiseSrc(1.3)
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1800
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.13, t + 0.08)
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.28)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5)
    s.connect(f); f.connect(g); g.connect(this.master); s.stop(t + 0.55)
  }

  whisper() { // formant-swept noise — a familiar voice, from nowhere
    if (!this.enabled) return
    const ctx = this.ctx, t = ctx.currentTime
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null
    if (pan) { pan.pan.value = Math.random() * 1.6 - 0.8; pan.connect(this.master) }
    const out = pan || this.master
    const syllables = 3 + (Math.random() * 4 | 0)
    let at = t
    for (let i = 0; i < syllables; i++) {
      const s = this.noiseSrc(1)
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 9
      const f0 = 700 + Math.random() * 900
      f.frequency.setValueAtTime(f0, at)
      f.frequency.exponentialRampToValueAtTime(f0 * (0.7 + Math.random() * 0.7), at + 0.16)
      const g = ctx.createGain()
      const dur = 0.12 + Math.random() * 0.14
      g.gain.setValueAtTime(0.0001, at)
      g.gain.exponentialRampToValueAtTime(0.045 + Math.random() * 0.04, at + 0.05)
      g.gain.exponentialRampToValueAtTime(0.001, at + dur)
      s.connect(f); f.connect(g); g.connect(out); s.stop(at + dur + 0.05)
      at += dur + 0.05 + Math.random() * 0.09
    }
  }

  scratch() { // something sharpening its nails behind the wall
    if (!this.enabled) return
    const ctx = this.ctx, t = ctx.currentTime
    for (let i = 0; i < 3; i++) {
      const s = this.noiseSrc(1.2)
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400 + Math.random() * 800; f.Q.value = 3
      const g = ctx.createGain()
      const at = t + i * (0.16 + Math.random() * 0.08)
      g.gain.setValueAtTime(0.0001, at)
      g.gain.exponentialRampToValueAtTime(0.07, at + 0.04)
      g.gain.exponentialRampToValueAtTime(0.001, at + 0.15)
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null
      if (pan) { pan.pan.value = Math.random() * 2 - 1; pan.connect(this.master); s.connect(f); f.connect(g); g.connect(pan) }
      else { s.connect(f); f.connect(g); g.connect(this.master) }
      s.stop(at + 0.2)
    }
  }

  noclipFall() { // reality letting go
    if (!this.enabled) return
    const ctx = this.ctx, t = ctx.currentTime
    const o = ctx.createOscillator(); o.type = 'sawtooth'
    o.frequency.setValueAtTime(420, t)
    o.frequency.exponentialRampToValueAtTime(38, t + 1.5)
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.6)
    o.connect(f); f.connect(g); g.connect(this.master); o.start(t); o.stop(t + 1.65)
    const s = this.noiseSrc(0.8)
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.Q.value = 2
    f2.frequency.setValueAtTime(3200, t); f2.frequency.exponentialRampToValueAtTime(180, t + 1.4)
    const g2 = ctx.createGain()
    g2.gain.setValueAtTime(0.22, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 1.5)
    s.connect(f2); f2.connect(g2); g2.connect(this.master); s.stop(t + 1.55)
    // hum dies as you fall
    this.humGain.gain.setTargetAtTime(0.0, t, 0.3)
  }
}
