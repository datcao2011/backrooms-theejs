// Film/VHS composite pass (chromatic aberration, lens distortion, grain,
// vignette, VHS camcorder mode, reality-glitch tears, eye afterimage via
// eyeAfterimage.js) and the flickering noclip exit-wall shader.
import { EYE_AFTERIMAGE_GLSL } from './eyeAfterimage.js'

export const FilmShader = {
  name: 'BackroomsFilm',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uRes: { value: null },
    uGrain: { value: 0.055 },
    uChroma: { value: 0.0016 },
    uVignette: { value: 0.62 },      // base strength
    uVigPulse: { value: 0.0 },       // low-sanity breathing pulse 0..1
    uVhs: { value: 0.0 },            // camcorder VHS 0..1
    uGlitch: { value: 0.0 },         // reality tears 0..~1.5
    uAfter: { value: 0.0 },          // afterimage intensity 0..1 (persists after gaze)
    uSat: { value: 1.0 },            // saturation (drops with sanity / vhs)
    uFadeWhite: { value: 0.0 },
    uFadeBlack: { value: 0.0 },
    uDistort: { value: 0.055 }
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime, uGrain, uChroma, uVignette, uVigPulse, uVhs, uGlitch, uAfter, uSat, uFadeWhite, uFadeBlack, uDistort;
    uniform vec2 uRes;
    varying vec2 vUv;

    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }

    ${EYE_AFTERIMAGE_GLSL}

    void main(){
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      float d2 = dot(c,c);

      // --- slight radial lens distortion (barrel) ---
      uv = 0.5 + c * (1.0 + uDistort*d2 + uVhs*0.05*d2);

      // --- VHS tracking band displacement ---
      float bandY = fract(uTime*0.06);
      float band = smoothstep(0.035, 0.0, abs(uv.y - bandY));
      uv.x += band * uVhs * 0.03 * (hash(vec2(floor(uTime*18.0), floor(uv.y*90.0)))-0.5);

      // --- reality glitch row tears ---
      float tear = 0.0;
      if(uGlitch > 0.001){
        float row = floor(uv.y*110.0);
        float h = hash(vec2(row, floor(uTime*22.0)));
        float slice = step(1.0-uGlitch*0.16, h);
        tear = slice * uGlitch * 0.09 * (h-0.5)*2.0;
        uv.x += tear;
        float blockNoise = hash(vec2(floor(uv.x*36.0), floor(uv.y*24.0)+floor(uTime*11.0)));
        if(blockNoise > 1.0-uGlitch*0.10) uv.x += (blockNoise-0.9)*0.35*uGlitch;
      }
      uv = clamp(uv, 0.001, 0.999);

      // --- chromatic aberration: stronger at edges, glitch & VHS add bleed ---
      vec2 dir = c * (1.0 + d2*3.0);
      float ca = uChroma + uGlitch*0.006 + uVhs*0.0022 + uAfter*0.002;
      vec2 off = dir * ca * 60.0 * 0.016;
      off.x -= uVhs * 0.0028 * sin(uv.y*700.0); // horizontal VHS chroma bleed
      vec3 col;
      col.r = texture2D(tDiffuse, uv + off).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - off).b;

      // --- saturation adjust ---
      float lum = dot(col, vec3(0.299,0.587,0.114));
      col = mix(vec3(lum), col, uSat);

      // --- VHS: scanlines, aperture grille, dropouts ---
      if(uVhs > 0.001){
        col *= 1.0 - uVhs*0.16*(0.5+0.5*sin(uv.y*uRes.y*3.14159));
        col *= 1.0 - uVhs*0.07*sin(uv.x*uRes.x*3.14159);
        float drop = smoothstep(0.985,1.0,hash(vec2(floor(uv.y*140.0),floor(uTime*9.0))));
        col *= 1.0 - drop*uVhs*0.7;
        col = mix(col, col*vec3(0.92,1.02,0.9), uVhs*0.5);
      }

      // --- glitch colour bars flash inside tears ---
      if(uGlitch > 0.01){
        float gb = hash(vec2(floor(uv.y*60.0), floor(uTime*16.0)));
        if(gb > 0.985 - uGlitch*0.02){
          col = mix(col, vec3(hash(vec2(gb,1.0)),hash(vec2(gb,2.0)),hash(vec2(gb,3.0))), 0.65*uGlitch);
        }
      }

      // --- SIGNATURE: 3-orb eye afterimage + veiling glare (see eyeAfterimage.js) ---
      col += eyeAfterimage(uv, uRes, uTime, uAfter);

      // --- vignette (+ low-sanity pulse) ---
      float vig = smoothstep(1.05, 0.38, length(c*vec2(1.25,1.45))*1.55);
      float pulse = uVigPulse * (0.16 + 0.16*sin(uTime*2.6));
      float vAmt = clamp(uVignette + pulse, 0.0, 1.1);
      col *= mix(1.0-vAmt, 1.0, vig);
      // subtle red creep at very low sanity
      col = mix(col, col*vec3(1.12,0.82,0.78), uVigPulse*0.35*(1.0-vig));

      // --- animated film grain ---
      float gr = hash(uv*uRes + fract(uTime)*vec2(1234.0,987.0));
      col += (gr-0.5) * uGrain * (0.55 + 0.45*lum*2.0);

      // --- fades for noclip transition ---
      col = mix(col, vec3(0.0), clamp(uFadeBlack,0.0,1.0));
      col = mix(col, vec3(1.05,1.04,1.0), clamp(uFadeWhite,0.0,1.0));

      gl_FragColor = vec4(col, 1.0);
    }
  `
}

// The exit: a wallpaper wall that reality can't quite hold together.
export const GlitchWallShader = {
  uniforms: {
    tMap: { value: null },
    uTime: { value: 0 },
    uNear: { value: 0 } // 0..1 proximity intensity
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tMap;
    uniform float uTime, uNear;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    void main(){
      vec2 uv = vUv;
      float t = uTime;
      // row tears grow with proximity
      float row = floor(uv.y*46.0);
      float h = hash(vec2(row, floor(t*13.0)));
      float tearAmt = (0.004 + uNear*0.05) * step(0.72 - uNear*0.3, h);
      uv.x += tearAmt * (h-0.5)*2.0;
      // constant subtle instability, violent when close
      uv.x += sin(uv.y*90.0 + t*9.0) * 0.0012 * (1.0+uNear*7.0);
      uv.y += sin(uv.x*70.0 - t*7.0) * 0.0010 * (1.0+uNear*6.0);

      float ca = 0.003 + uNear*0.02;
      vec3 col;
      col.r = texture2D(tMap, uv + vec2(ca,0.0)).r;
      col.g = texture2D(tMap, uv).g;
      col.b = texture2D(tMap, uv - vec2(ca,0.0)).b;

      // dropout holes where the wall simply isn't there
      float cell = hash(vec2(floor(uv.x*15.0), floor(uv.y*22.0) + floor(t*9.0)*7.0));
      float holes = step(0.86 - uNear*0.24, cell);
      float scan = 0.85 + 0.15*sin(uv.y*640.0 + t*30.0);
      col *= scan;

      // cold void glow bleeding through the worst tears
      float voidGlow = holes * (0.35 + uNear*0.85);
      col = mix(col, vec3(0.02,0.05,0.14), clamp(voidGlow,0.0,1.0));
      // occasional RGB-edge flash lines
      float line = step(0.985-uNear*0.03, hash(vec2(floor(uv.y*130.0), floor(t*18.0))));
      col = mix(col, vec3(0.7,0.95,1.0), line*0.5);

      float alpha = 1.0 - holes*(0.35+uNear*0.55);
      if(alpha < 0.30) discard;
      gl_FragColor = vec4(col, alpha);
    }
  `
}
