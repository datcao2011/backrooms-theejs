// Fake volumetrics: merged fluorescent light-cone shells (built per level
// in buildLevel0, one draw call) and the flashlight beam cone.
// Cone shells are pre-merged in world space; aTint = per-fixture tint,
// alpha fades with height (world y) and softens at grazing angles.

export const ConeShader = {
  uniforms: {
    uTime: { value: 0 },
    uIntensity: { value: 0.16 }
  },
  vertexShader: /* glsl */`
    attribute vec3 aTint;
    varying vec3 vTint;
    varying float vY;
    varying vec3 vNormalW;
    varying vec3 vWorldPos;
    void main(){
      vTint = aTint;
      vY = position.y;
      vec4 wp = modelMatrix * vec4(position,1.0);
      vWorldPos = wp.xyz;
      vNormalW = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: /* glsl */`
    uniform float uTime, uIntensity;
    varying vec3 vTint;
    varying float vY;
    varying vec3 vNormalW;
    varying vec3 vWorldPos;
    void main(){
      vec3 V = normalize(cameraPosition - vWorldPos);
      float rim = abs(dot(normalize(vNormalW), V));       // face-on = brighter core
      float core = pow(rim, 1.6);
      float h = clamp(vY / 3.0, 0.0, 1.0);                  // 0 floor .. 1 ceiling
      float fade = mix(0.25, 1.0, pow(h, 1.6));
      float shimmer = 0.9 + 0.1*sin(uTime*7.0 + vWorldPos.x*3.0 + vWorldPos.z*2.0);
      float a = uIntensity * core * fade * shimmer;
      gl_FragColor = vec4(vTint, a);
    }
  `
}

// Flashlight beam (camera-attached cone). UV.y runs apex->base on the cone.
export const BeamShader = {
  uniforms: { uIntensity: { value: 0 } },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform float uIntensity;
    varying vec2 vUv;
    void main(){
      float a = pow(vUv.y, 2.2) * uIntensity;
      gl_FragColor = vec4(vec3(1.0,0.9,0.62), a);
    }
  `
}
