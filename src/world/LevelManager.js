import { generateLevel0 } from './levels/level0.js'
import { buildLevel0 } from './levels/buildLevel0.js'

// Owns level data + built world. Future levels plug in here:
//   register(1, { generate: generateLevel1, build: buildLevel1 })
// and currentLevel selects which one boots.
export class LevelManager {
  constructor(seed = 1) {
    this.seed = seed
    this.level = generateLevel0(seed) // pure maze/landmark data
    this.world = null                 // built meshes/colliders/fixtures
  }

  build(textures) {
    this.world = buildLevel0(this.level, textures)
    return this.world
  }

  get data() { return this.level }
}
