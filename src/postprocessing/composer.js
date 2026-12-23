import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { FilmShader } from '../shaders/vhsGlitch.js'

// HDR pipeline: Render -> UnrealBloom (soft threshold, wide radius)
// -> Bokeh DOF -> OutputPass (ACES tone mapping + sRGB) -> FilmShader
// (chromatic aberration, grain, vignette, VHS, glitch, afterimage).
export function createComposer(renderer, scene, camera, { mobile = false } = {}) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2())
  const composer = new EffectComposer(renderer)
  composer.setPixelRatio(renderer.getPixelRatio())
  composer.setSize(size.x, size.y)

  const renderPass = new RenderPass(scene, camera)
  composer.addPass(renderPass)

  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.55, 0.85, 0.82)
  composer.addPass(bloom)

  let bokeh = null
  if (!mobile) {
    bokeh = new BokehPass(scene, camera, { focus: 9.0, aperture: 0.00045, maxblur: 0.0055 })
    composer.addPass(bokeh)
  }

  composer.addPass(new OutputPass())

  const film = new ShaderPass(FilmShader)
  film.uniforms.uRes.value = new THREE.Vector2(size.x, size.y)
  composer.addPass(film)

  return { composer, bloom, bokeh, filmPass: film, renderPass }
}
