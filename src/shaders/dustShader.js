// Floating dust motes: camera-wrapped point sprites that drift through
// the fluorescent light. Positions wrap in a volume around the camera so
// the effect is endless with a single static buffer.

export const DustShader = {
  uniforms: {
    uTime: { value: 0 },
    uCamPos: { value: null },
    uVol: { value: 26.0 },
    uOpacity: { value: 0.55 }
  },
  vertexShader: /* glsl */`
    attribute float aSeed;
    uniform float uTime, uVol;
    uniform vec3 uCamPos;
    varying float vA;
    void main(){
      vec3 p = position;
      p.x += sin(uTime*0.16 + aSeed*17.0)*0.6;
      p.y += sin(uTime*0.11 + aSeed*29.0)*0.35 - fract(uTime*0.008 + aSeed)*0.8;
      p.z += cos(uTime*0.13 + aSeed*23.0)*0.6;
      p = uCamPos + mod(p - uCamPos + uVol*0.5, uVol) - uVol*0.5;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      float dist = -mv.z;
      gl_PointSize = (1.4 + aSeed*2.4) * (120.0 / max(1.0, dist*8.0));
      gl_PointSize = clamp(gl_PointSize, 1.0, 7.0);
      vA = smoothstep(26.0, 6.0, dist) * (0.5 + 0.5*sin(uTime*0.7 + aSeed*40.0));
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: /* glsl */`
    uniform float uOpacity;
    varying float vA;
    void main(){
      vec2 d = gl_PointCoord - 0.5;
      float a = smoothstep(0.5, 0.05, length(d)) * vA * uOpacity;
      if(a < 0.003) discard;
      gl_FragColor = vec4(vec3(1.0,0.92,0.68), a);
    }
  `
}
