// Level 6 "Lights Out" — sound-wave visualiser shader.
//
// One full-maze floor overlay mesh (and a matching ceiling sheet) shares this
// ONE material / ONE ShaderMaterial program for the whole level: no material
// is ever created per wave. The maze's path-distance fields live in a single
// RGBA DataTexture (R = path distance from the exit stairwell, G / B = path
// distance from the two whisper dead-ends) so every wavefront expands along
// the corridors and around corners instead of straight through walls.
//
// Waves are drawn as faint, brief bands: they never light the scene (normal
// alpha blend, depthWrite off, colours stay dark — no additive pass, no bloom
// spike) and their envelopes are smooth so nothing strobes.

export const SOUND_WAVES_VERT = /* glsl */`
varying vec2 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`

export const SOUND_WAVES_FRAG = /* glsl */`
precision highp float;

uniform sampler2D uField;
uniform vec2 uFieldSize;
uniform vec4 uExit;       // x: age, y: life, z: speed, w: active
uniform vec4 uWhisperA;
uniform vec4 uWhisperB;
uniform vec4 uFoot0;      // x: x, y: z, z: age, w: active
uniform vec4 uFoot1;
uniform vec4 uFoot2;
uniform vec4 uFoot3;
uniform float uFootLife;
uniform float uFootSpeed;
uniform float uOpacity;

varying vec2 vWorld;

float band(float d, float r, float w) {
  return 1.0 - smoothstep(0.0, w, abs(d - r));
}

// smooth in, long hold, soft fade out — no hard on/off edges. The wavefront
// reaches the far end of the maze at 80% of its life, so the hold runs to 82%.
float envelope(float age, float life, float inT) {
  return smoothstep(0.0, inT, age) * (1.0 - smoothstep(life * 0.82, life, age));
}

// A saw-toothed ring: the wavefront radius is jittered by a fixed-size world
// zigzag (both axes, ~0.45 m teeth), so the ring reads as serrated wherever
// the corridors wind — even a hundred metres of path from its source — and
// the tooth size never aliases with the radius.
float tri(float t) { return abs(fract(t) - 0.5) * 2.0; }
float serrated(float d, float r, vec2 p) {
  float teeth = tri(p.x * 2.2) + tri(p.y * 2.2); // 0..2
  float rr = r + teeth * 0.34;
  return band(d, rr, 0.30);
}

float footRing(vec4 f) {
  if (f.w < 0.5) return 0.0;
  float age = f.z;
  if (age >= uFootLife) return 0.0;
  float dd = length(vWorld - f.xy);
  float r = age * uFootSpeed;
  float width = 0.075 + age * 0.085;
  float b = 1.0 - smoothstep(0.0, width, abs(dd - r));
  float e = smoothstep(0.0, 0.07, age) * (1.0 - smoothstep(uFootLife * 0.45, uFootLife, age));
  return b * e;
}

void main() {
  vec2 uv = clamp(vWorld / uFieldSize, vec2(0.0005), vec2(0.9995));
  vec4 f = texture2D(uField, uv);
  // Half-float channels: path distance in metres from each source (through
  // the corridors, round corners — never straight through a wall).
  float dExit = f.r;
  float dWA = f.g;
  float dWB = f.b;

  vec3 col = vec3(0.0); // colour * alpha, accumulated
  float alpha = 0.0;

  // ---- exit: double pale-blue ring walking the corridors ----
  if (uExit.w > 0.5) {
    float age = uExit.x, life = uExit.y, sp = uExit.z;
    float r = age * sp;
    float e = envelope(age, life, 0.16);
    float ring1 = band(dExit, r, 0.46);
    float r2 = r - 0.78;
    float ring2 = r2 > 0.3 ? band(dExit, r2, 0.38) : 0.0;
    float v = (ring1 * 0.95 + ring2 * 0.72) * e;
    float a = v * 0.58;
    col += vec3(0.40, 0.70, 1.0) * a;
    alpha += a;
  }

  // ---- whispers: dark-red serrated ring on the maze path ----
  if (uWhisperA.w > 0.5) {
    float age = uWhisperA.x, life = uWhisperA.y, sp = uWhisperA.z;
    float r = age * sp;
    float e = envelope(age, life, 0.24);
    float v = serrated(dWA, r, vWorld) * e;
    float a = v * 0.54;
    col += vec3(0.55, 0.055, 0.045) * a;
    alpha += a;
  }
  if (uWhisperB.w > 0.5) {
    float age = uWhisperB.x, life = uWhisperB.y, sp = uWhisperB.z;
    float r = age * sp;
    float e = envelope(age, life, 0.24);
    float v = serrated(dWB, r, vWorld) * e;
    float a = v * 0.54;
    col += vec3(0.55, 0.055, 0.045) * a;
    alpha += a;
  }

  // ---- footsteps: very faint white rings from the player's own boots ----
  float fv = footRing(uFoot0) + footRing(uFoot1) + footRing(uFoot2) + footRing(uFoot3);
  fv = min(fv, 1.0);
  float fa = fv * 0.14;
  col += vec3(0.80, 0.83, 0.88) * fa;
  alpha += fa;

  if (alpha < 0.002) discard;
  // Premultiplied accumulation → un-premultiply for standard alpha blending.
  gl_FragColor = vec4(col / alpha, min(alpha, 0.85) * uOpacity);
}
`
