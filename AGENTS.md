# AGENTS.md — `datcao2011/backrooms-threejs`

Guide for AI coding agents working on this repository. Read this before editing or adding new Backrooms levels.

---

## 1. Project Overview
- **Stack**: Three.js (WebGL), Vite/ES Modules, Web Audio API, pure HTML/CSS UI overlays.
- **Target**: Playable 3D Backrooms game on both **PC (Pointer Lock + Keyboard/Mouse)** and **Mobile (Touch Virtual Joystick + Action Buttons)**.
- **Lore Source**: **Backrooms Wikidot** (`https://backrooms-wiki.wikidot.com/`). Always fetch the relevant Wikidot page when implementing a new level, item, or entity.

---

## 2. Directory & File Map
*(Adjust exact filenames if the repo diverges, keep responsibilities separated)*

```text
src/
├── main.js                      # Entry point, game loop, renderer & level bootstrapping
├── shaders/                     # All custom GLSL shaders
│   ├── dustShader.js            # Floating dust motes particle shader
│   ├── volumetricLight.js       # Fake volumetric god rays / light shafts
│   ├── vhsGlitch.js             # Scanline, chromatic flicker, reality glitch
│   ├── steam.js                 # Steam vents (Level 2)
│   └── eyeAfterimage.js         # Signature 3-orb eye glare / persistence of vision
├── postprocessing/              # EffectComposer & rendering pipeline
│   └── composer.js              # ACES Filmic, UnrealBloomPass, bokeh, vignette, film grain
├── world/                       # Level generation & environments
│   ├── LevelManager.js          # Level registry: useLevel(name) disposes old world & boots the new one
│   ├── textures.js              # Procedural canvas PBR textures (wallpaper, carpet, ceiling, puddles, concrete, rust)
│   ├── levels/
│   │   ├── level0.js            # Level 0 ("The Lobby") procedural maze, Manila Room, noclip exits
│   │   ├── buildLevel0.js       # Level 0 meshes: yellow walls, fixtures, hallucination figure, glitch wall
│   │   ├── level1.js            # Level 1 ("Habitable Zone") halls + sectors + corridor complexes + exit throat
│   │   ├── buildLevel1.js       # Level 1 meshes: concrete, pipes, Flickering blackouts, Smiler, crates, EXIT doors
│   │   ├── level2.js            # Level 2 ("Abandoned Utility Halls") 45° tunnel graph, circuits, tramway, doors, navigation
│   │   └── buildLevel2.js       # Level 2 meshes: doors, breakers, steam, voltage sags, Smiler, Windows, Clump hosting
│   ├── entities/
│   │   └── Clump.js             # Entity 5: instanced limbs, IK gait, hunts by sound
│   └── props/                   # Procedural 3D props (item meshes in propBuilders.js)
│       ├── utilityKit.js        # Merged-geometry kit: pipes, machines, doors, furniture → few meshes per section
│       └── level2Decor.js       # Level 2 tunnel shell, light fittings, EL3A map, Windows' canvases
├── player/                      # Player physics, camera & unified input
│   ├── PlayerController.js      # Movement, collision, gravity, jump, crouch, sprint, head-bob
│   ├── MobileControls.js        # Touch virtual joystick (left), camera drag (right), action buttons
│   ├── PCControls.js            # Pointer Lock, WASD, Space, Ctrl/C, Shift, E, F/Click, 1-9
│   └── PlayerStats.js           # Stamina & Sanity state, decay/regeneration logic
├── inventory/                   # Minecraft-style 9-slot hotbar & lore items
│   ├── HotbarUI.js              # Bottom-center 9-slot UI rendering & selection
│   ├── ItemRegistry.js          # Lore items catalog (Almond Water, Flashlight, Camera, Notes)
│   └── InteractionSystem.js     # Raycast interaction (`E` key / Mobile Interact button)
└── audio/
    └── AudioEngine.js           # Web Audio API 60Hz hum, footsteps, ambient drones, item SFX

3. Where Specific Systems Live (Quick Reference)
 * 3D Graphics, Lighting & Post-Processing: src/postprocessing/composer.js + src/shaders/*
   * Mandatory Visuals: Do NOT disable EffectComposer, ACESFilmicToneMapping, UnrealBloomPass, PCFSoftShadowMap, or the 3-orb eye afterimage shader when adding new levels.
 * Mobile Joystick & Touch Buttons: src/player/MobileControls.js (and corresponding CSS in index.html or src/style.css).
   * Buttons required: Jump (Space), Crouch/Crawl (Ctrl), Sprint (Shift), Interact (E), Use Item (F).
 * PC Controls & Pointer Lock: src/player/PCControls.js.
 * Hotbar & Items: src/inventory/HotbarUI.js & src/inventory/ItemRegistry.js.
 * Procedural Textures (No external assets needed): src/world/textures.js.
 * Level Switching & Exit Triggers: src/world/LevelManager.js.
   * Current flow: exiting/noclipping out of Level 0 arrives on Level 1 (white-fade + toast); exiting Level 1's pipe throat arrives on Level 2; Level 2's powered "3" door triggers the "COMING SOON" overlay for Level 3. Level 2's "1" door goes back to Level 1.
   * Exits are one table in main.js: `NEXT_LEVEL` (null = COMING SOON) + `arriveLevel(name)`.
   * The title screen has a LEVEL 0 / 1 / 2 picker (activateLevel + title-card copy swap in main.js).
4. How to Add a New Level (e.g., Level 3)
When asked to build a new level:
 * Fetch Lore First: Check https://backrooms-wiki.wikidot.com/level-X for architecture, lighting, entities, items, and exits.
 * Create src/world/levels/levelX.js (data) + src/world/levels/buildLevelX.js (meshes) — copy the split used by level1.js/buildLevel1.js (axis-aligned halls) or level2.js/buildLevel2.js (angled tunnels):
   * levelX.js: seeded generator exporting generateLevel/CELL/WALL_H; pure data (walls, spawn, sectors, props, exit geometry).
   * buildLevelX.js: exports buildLevelX(level, tex) returning a world object with the common interface:
     * group, colliders, pickups, fixtures, figure (optional), exit/exitPush/exitPlane
     * update(dt, t, px, pz, camPos, opts) — animate fixtures, particles, entities, crate lifecycles, and exit triggers
     * nearestOnFixture(px, pz), gazeIntensity(camPos, camDir), crossedExit(px, pz), exitProximity(px, pz), inSafe/inManila(px, pz)
     * optional: uses (meshes with userData.use = {prompt, disabled?, range?}) + interact(rec) for doors/switches, canReach(rec) to veto pickups behind walls, events[] and playerEffect for main.js to act on
     * dispose() — clean up geometries, materials, cloned textures, instanced meshes before switching levels
   * Return colliders / walkable bounds so PlayerController.js handles physics automatically: AABBs {minX,maxX,minZ,maxZ}, plus seg {ax,az,bx,bz,r} for walls that aren't axis-aligned; crouchGate for low obstacles.
 * Register in src/world/LevelManager.js:
   * Add the new level to REGISTRY (generate + build + seed offset) and update the previous level's exit (set its `NEXT_LEVEL` entry in main.js, add LEVEL_COPY / TITLE_COPY / applyLevelMood, and move the COMING SOON copy in index.html on by one).
 * Add Level-Specific Assets:
   * Add new procedural PBR materials to src/world/textures.js.
   * Add new Wikidot lore items to src/inventory/ItemRegistry.js (never hardcode inventory logic inside a level file).
   * Add level-specific ambience/footstep sounds to src/audio/AudioEngine.js.
 * Preserve Graphics & Controls:
   * Reuse the existing composer.js post-processing stack and adjust fog color/density, bloom strength, and light colors to match the new level's mood.
   * Never rewrite or break MobileControls.js, PCControls.js, or HotbarUI.js when only adding a level.
5. Conventions & Rules
 * Performance vs. Visuals: Keep AAA cinematic lighting/shaders intact; optimize via instancing (InstancedMesh), chunking, and proper dispose() calls rather than deleting post-processing.
 * No Unnecessary External Assets: Prefer procedural canvas textures and Web Audio API synthesis so the game stays lightweight and works cleanly on GitHub Pages / static hosts.
 * Mobile First Parity: Every new interaction (doors, notes, switches, items) must work through InteractionSystem.js so both E (PC) and the on-screen Interact button (Mobile) trigger it automatically.
