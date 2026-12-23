// Pressurised steam jets (Level 2): one Points buffer for every burst pipe on
// the level. Each sprite carries its vent's origin/direction and an index into
// uOn[] (0 = shut, 1 = blowing), so opening a jet is a single uniform write.

export const STEAM_VENTS = 12

export const SteamShader = {
  uniforms: {
    uTime: { value: 0 },
    uScale: { value: 400 },
    uOn: { value: new Float32Array(STEAM_VENTS) },
    uLit: { value: new Float32Array(STEAM_VENTS) } // how lit each vent's tunnel is
  },
  vertexShader: /* glsl */`
    attribute vec3 aDir;
    attribute float aSeed;
    attribute float aVent;
    uniform float uTime, uScale;
    uniform float uOn[${STEAM_VENTS}];
    uniform float uLit[${STEAM_VENTS}];
    varying float vLit;
    varying float vA;
    varying float vRot;
    void main(){
      float on = uOn[int(aVent + 0.5)];
      vLit = uLit[int(aVent + 0.5)];
      float life = fract(uTime*(0.85 + aSeed*0.5) + aSeed*13.7);
      vec3 side = vec3(sin(aSeed*91.0), sin(aSeed*47.0)*0.7, cos(aSeed*91.0));
      float reach = 2.3 * (1.0 - pow(1.0 - life, 2.2));
      vec3 p = position + aDir*reach + side*(0.05 + life*0.42) + vec3(0.0, life*life*0.7, 0.0);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = clamp((0.16 + life*0.95) * uScale / max(0.4, -mv.z), 1.0, 220.0);
      // fade sprites that would smother the lens
      vA = on * smoothstep(0.0, 0.08, life) * pow(1.0 - life, 1.4) * smoothstep(0.15, 1.1, -mv.z);
      vRot = aSeed*40.0 + life*2.0;
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: /* glsl */`
    varying float vA;
    varying float vRot;
    varying float vLit;
    void main(){
      vec2 d = gl_PointCoord - 0.5;
      float c = cos(vRot), s = sin(vRot);
      d = mat2(c,-s,s,c) * d;
      float puff = smoothstep(0.5, 0.0, length(d*vec2(1.0,1.25)));
      puff *= 0.75 + 0.25*sin(d.x*17.0)*sin(d.y*15.0);
      float a = puff * vA * 0.24;
      if (a < 0.004) discard;
      gl_FragColor = vec4(vec3(0.62,0.61,0.58) * vLit, a);
    }
  `
}
