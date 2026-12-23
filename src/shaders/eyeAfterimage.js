// Signature eye-afterimage effect (injected into the film pass):
// when the camera stares into a bright fluorescent fixture, three soft
// translucent ghost orbs bloom in — like the faint circles your eyes see
// after looking at a lightbulb. They drift slowly, carry complementary
// tints, and LINGER after looking away (persistence of vision; the decay
// is driven from JS via the uAfter uniform).

export const EYE_AFTERIMAGE_GLSL = /* glsl */`
  vec3 eyeAfterimageOrb(vec2 uv, vec2 res, vec2 c, float r, vec3 tint, float a){
    vec2 d = (uv - c) * vec2(res.x/res.y, 1.0);
    float g = exp(-dot(d,d) / (2.0*r*r));
    return tint * g * a;
  }

  vec3 eyeAfterimage(vec2 uv, vec2 res, float t, float a){
    if(a <= 0.002) return vec3(0.0);
    vec2 drift = vec2(sin(t*0.9)*0.010 + sin(t*2.3)*0.004, cos(t*1.1)*0.008);
    vec2 base = vec2(0.5, 0.54) + drift;
    vec3 col = vec3(0.0);
    // big soft veiling halo around the gaze centre
    col += eyeAfterimageOrb(uv, res, base, 0.34, vec3(1.0,0.93,0.72), a*0.20);
    // primary pale-yellow orb (the lamp you stared at)
    col += eyeAfterimageOrb(uv, res, base, 0.165, vec3(1.0,0.90,0.55), a*0.42);
    // drifting ghost orbs — complementary tints, offset like real afterimages
    col += eyeAfterimageOrb(uv, res,
      base + vec2(0.055,-0.038) + vec2(sin(t*0.7+2.0)*0.008, cos(t*0.8)*0.006),
      0.105, vec3(0.35,0.95,1.0), a*0.30);
    col += eyeAfterimageOrb(uv, res,
      base + vec2(-0.062,0.044) + vec2(sin(t*0.6+4.0)*0.009, cos(t*0.75+1.0)*0.007),
      0.072, vec3(1.0,0.42,0.85), a*0.28);
    // faint third echo
    col += eyeAfterimageOrb(uv, res, base + vec2(0.018,0.070), 0.05, vec3(0.55,1.0,0.65), a*0.16);
    return col;
  }
`
