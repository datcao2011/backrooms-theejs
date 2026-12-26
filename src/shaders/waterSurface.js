// Level 7 "Thalassophobia" — the open ocean surface.
//
// ONE ShaderMaterial for the whole sea (both sides): a sum of five directional
// swells displaces the plane, and the SAME wave function is differentiated in
// the fragment shader for the normal, so the surface reads as continuous water
// instead of faceted triangles no matter how far the mesh is tessellated. On
// top of the swells a fine chop (three crossed sines) breaks up the specular
// highlight into the little ripples you get close to the surface.
//
// The material draws with `side: DoubleSide`: from above you see a dim mirror
// of the concrete ceiling; from below (`gl_FrontFacing == false`) you see the
// underside of the surface — a pale ceiling of light with the swells rolling
// across it. Both sides are fogged like everything else, so the sea disappears
// into the level's own haze at exactly the same distance the walls do.
//
// `waveHeightAt()` at the bottom is the JS mirror of the GLSL `waveHeight()`
// and must be kept in step: the player's camera bobs on it, the wake rings sit
// on it, and the breath check uses the wave height as the waterline.

import * as THREE from 'three'

// The five swells. dir is normalised, wavelength/amplitude in metres, `w` is
// angular speed in radians per second (a long swell rolls slowly, chop snaps).
export const WAVES = [
  { dx: 0.83, dz: 0.555, len: 23.0, amp: 0.20, w: 0.62 },
  { dx: -0.55, dz: 0.835, len: 13.5, amp: 0.115, w: 0.86 },
  { dx: 0.28, dz: -0.96, len: 7.6, amp: 0.065, w: 1.25 },
  { dx: 0.97, dz: -0.245, len: 3.7, amp: 0.032, w: 1.95 },
  { dx: -0.41, dz: -0.912, len: 1.9, amp: 0.016, w: 3.1 }
]

const TAU = Math.PI * 2

// Height of the surface at a world xz, in metres (mirror of the GLSL below).
export function waveHeightAt(x, z, t, waves = WAVES) {
  let h = 0
  for (const w of waves) {
    const k = TAU / w.len
    h += w.amp * Math.sin((w.dx * x + w.dz * z) * k + t * w.w)
  }
  return h
}

// Same swells plus the fine chop, as the gradient (dh/dx, dh/dz) — only used
// by tools/tests; the shader differentiates its own copy.
export function waveGradientAt(x, z, t, waves = WAVES) {
  let gx = 0, gz = 0
  for (const w of waves) {
    const k = TAU / w.len
    const c = w.amp * k * Math.cos((w.dx * x + w.dz * z) * k + t * w.w)
    gx += w.dx * c; gz += w.dz * c
  }
  const chop = [
    [3.1, 2.7, 2.35, 2.05, 0.028], [-2.3, 3.9, 2.9, 1.55, 0.019],
    [4.7, -1.9, 3.6, 2.6, 0.012]
  ]
  for (const [kx, kz, wx, wz, a] of chop) {
    const p = kx * x + kz * z
    gx += a * kx * Math.cos(p + t * wx) * Math.cos(kz * z - t * wz)
    gz += a * kz * Math.sin(p + t * wx) * -Math.sin(kz * z - t * wz)
  }
  return [gx, gz]
}

const VERT = /* glsl */`
#include <fog_pars_vertex>
uniform float uTime;
uniform vec4 uWaveA[NWAVE];   // dir.xy, wavelength, amplitude
uniform float uWaveW[NWAVE];  // angular speed
uniform float uAmp;
varying vec3 vWorld;
varying float vHeight;

float swellH(vec2 p) {
  float h = 0.0;
  for (int i = 0; i < NWAVE; i++) {
    vec2 d = uWaveA[i].xy;
    float k = 6.2831853 / uWaveA[i].z;
    h += uWaveA[i].w * sin(dot(d, p) * k + uTime * uWaveW[i]);
  }
  return h * uAmp;
}

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float h = swellH(wp.xz);
  wp.y += h;
  vWorld = wp.xyz;
  vHeight = h;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`

const FRAG = /* glsl */`
precision highp float;
#include <fog_pars_fragment>

uniform float uTime;
uniform vec4 uWaveA[NWAVE];
uniform float uWaveW[NWAVE];
uniform float uAmp;
uniform vec3 uDeep;      // body colour, looking down
uniform vec3 uShallow;   // colour at grazing angles / thin water
uniform vec3 uCeil;      // what the ceiling (and the sky) gives back
uniform vec3 uLightDir;  // the one broad, sourceless light of the level
uniform vec3 uUnder;     // colour of the surface seen from below
uniform float uFoam;
uniform float uOpacity;

varying vec3 vWorld;
varying float vHeight;

// The swells, differentiated — plus three crossed fine chops that only exist
// in the normal (the mesh is far too coarse to carry a 1 m ripple).
void surf(vec2 p, out float h, out vec2 grad) {
  h = 0.0;
  grad = vec2(0.0);
  for (int i = 0; i < NWAVE; i++) {
    vec2 d = uWaveA[i].xy;
    float k = 6.2831853 / uWaveA[i].z;
    float ph = dot(d, p) * k + uTime * uWaveW[i];
    h += uWaveA[i].w * sin(ph);
    grad += d * (uWaveA[i].w * k * cos(ph));
  }
  h *= uAmp;
  grad *= uAmp;

  // "gợn sóng" — the fine chop that catches the light in flecks
  float c1 = sin(p.x * 3.05 + uTime * 2.35) * sin(p.y * 2.68 - uTime * 2.05);
  float c2 = sin((p.x * -2.23 + p.y * 3.91) + uTime * 2.9);
  float c3 = sin((p.x * 4.71 + p.y * -1.93) - uTime * 3.6);
  h += (c1 * 0.030 + c2 * 0.014 + c3 * 0.010) * uAmp * 3.0;
  grad += vec2(
    3.05 * cos(p.x * 3.05 + uTime * 2.35) * sin(p.y * 2.68 - uTime * 2.05) * 0.030 +
    -2.23 * cos((p.x * -2.23 + p.y * 3.91) + uTime * 2.9) * 0.014 +
    4.71 * cos((p.x * 4.71 + p.y * -1.93) - uTime * 3.6) * 0.010,
    2.68 * sin(p.x * 3.05 + uTime * 2.35) * cos(p.y * 2.68 - uTime * 2.05) * 0.030 +
    3.91 * cos((p.x * -2.23 + p.y * 3.91) + uTime * 2.9) * 0.014 +
    -1.93 * cos((p.x * 4.71 + p.y * -1.93) - uTime * 3.6) * 0.010
  ) * uAmp * 3.0;
}

// A slow, broad mottling so the open water is never one flat colour: the dim
// light of this level comes from nowhere in particular and lands unevenly.
float mottle(vec2 p) {
  return 0.5 + 0.5 * sin(p.x * 0.11 + uTime * 0.07) * sin(p.y * 0.093 - uTime * 0.05);
}

void main() {
  float h;
  vec2 g;
  surf(vWorld.xz, h, g);
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 V = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.2);
  float m = mottle(vWorld.xz);

  vec3 col;
  if (gl_FrontFacing) {
    // ---- seen from above: dark body, a dim ceiling mirrored off the crests
    vec3 body = mix(uDeep, uShallow, 0.18 + 0.34 * m);
    vec3 mirror = uCeil * (0.34 + 0.30 * m);
    col = mix(body, mirror, clamp(fres * 0.86, 0.0, 1.0));
    // crests catch a pale line of light, troughs stay black
    float crest = smoothstep(0.12, 0.42, h / max(0.0001, uAmp * 0.9));
    col += uCeil * crest * 0.10;
    // foam: a sparse lace on the highest crests only
    float lace = sin(vWorld.x * 4.3 + vWorld.z * 1.7 + uTime * 1.1) *
                 sin(vWorld.x * -1.9 + vWorld.z * 5.1 - uTime * 0.7);
    float foam = uFoam * smoothstep(0.55, 1.0, lace) * smoothstep(0.22, 0.5, h / max(0.0001, uAmp));
    col = mix(col, uCeil * 1.25, clamp(foam, 0.0, 0.5));
  } else {
    // ---- seen from below: the underside is a pale, moving lid of light
    float lens = 0.62 + 0.38 * smoothstep(0.0, 1.0, fres);
    col = mix(uUnder * 0.72, uUnder * 1.55 + uCeil * 0.30, lens);
    col *= 0.82 + 0.24 * m;
    // the swells read as soft dark bands against the light above
    col -= uUnder * 0.28 * clamp(h / max(0.0001, uAmp), -1.0, 1.0);
  }

  // one broad, sourceless highlight: the level has no sun, only a sheen
  vec3 R = reflect(-V, N);
  float spec = pow(max(dot(R, uLightDir), 0.0), 46.0);
  col += uCeil * spec * (gl_FrontFacing ? 0.55 : 0.16);
  // and a scatter glow so the crests never read as flat paint
  col += uShallow * 0.10 * smoothstep(0.3, 1.0, fres);

  gl_FragColor = vec4(col, uOpacity);
  // same order as three's own materials: tonemap, encode, then fog in output space
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`

export function createWaterMaterial({
  deep = 0x0a1c1f, shallow = 0x1d4b45, ceil = 0x9fb2ab,
  under = 0x14383b, light = new THREE.Vector3(0.22, 1, 0.36),
  amp = 1, foam = 0.55, opacity = 1, waves = WAVES
} = {}) {
  const waveA = []
  const waveW = []
  for (const w of waves) {
    waveA.push(new THREE.Vector4(w.dx, w.dz, w.len, w.amp))
    waveW.push(w.w)
  }
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uAmp: { value: amp },
      uDeep: { value: new THREE.Color(deep) },
      uShallow: { value: new THREE.Color(shallow) },
      uCeil: { value: new THREE.Color(ceil) },
      uUnder: { value: new THREE.Color(under) },
      uLightDir: { value: light.clone().normalize() },
      uFoam: { value: foam },
      uOpacity: { value: opacity }
    }
  ])
  uniforms.uWaveA = { value: waveA }
  uniforms.uWaveW = { value: waveW }

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT.replace(/NWAVE/g, String(waves.length)),
    fragmentShader: FRAG.replace(/NWAVE/g, String(waves.length)),
    side: THREE.DoubleSide,
    fog: true,
    transparent: opacity < 1,
    depthWrite: opacity >= 1
  })
  material.customProgramCacheKey = () => `l7-water-${waves.length}-${opacity}`
  return material
}
