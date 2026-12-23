import { generateLevel0 } from './levels/level0.js'
import { buildLevel0 } from './levels/buildLevel0.js'
import { generateLevel1 } from './levels/level1.js'
import { buildLevel1 } from './levels/buildLevel1.js'

// Owns level data + built worlds. Levels plug in here:
//   register('level2', { generate, build, offset })
// useLevel(name) disposes the old world and boots the new one; the seed is
// offset per level so walking Level 0 → Level 1 doesn't replay the same maze.
const REGISTRY = {
  level0: { generate: generateLevel0, build: buildLevel0, offset: 0 },
  level1: { generate: generateLevel1, build: buildLevel1, offset: 7919 }
}

export class LevelManager {
  constructor(seed = 1) {
    this.seed = seed >>> 0
    this.textures = null
    this.name = null
    this.level = null  // pure data for the active level
    this.world = null  // built meshes/colliders/fixtures
  }

  setTextures(textures) { this.textures = textures }

  useLevel(name) {
    const def = REGISTRY[name]
    if (!def) throw new Error(`LevelManager: unknown level "${name}"`)
    if (this.world && this.world.dispose) this.world.dispose()
    this.name = name
    this.level = def.generate((this.seed + def.offset) >>> 0)
    this.world = def.build(this.level, this.textures)
    return this.world
  }

  get data() { return this.level }
}
