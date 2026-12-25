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
│   │   ├── buildLevel2.js       # Level 2 meshes: doors, breakers, steam, voltage sags, Smiler, Windows, Clump hosting
│   │   ├── level3.js            # Level 3 ("Electrical Station") brick maze, rooms, crawls, vistas, sludge/steam, valve→breaker→elevator, the unmarked door (carRoom)
│   │   ├── buildLevel3.js       # Level 3 meshes: Hounds (BFS + gait hearing), Base Gamma, purpur, elevator, fixtures, live-wire pools, the octagonal car room
   │   ├── level4.js            # Level 4 ("Abandoned Office") office grid, room blocks, cubicle partitions, dark wing, blacked/trap windows
   │   ├── buildLevel4.js       # Level 4 meshes: cubicle fields + live monitors, Base Omega, Dullers, keycard→stairwell quest, troffer light pool
   │   ├── level5.js            # Level 5 ("Terror Hotel") hotel corridor maze + Beverly Room + Boiler Room, enterable guest rooms, reception, wall-door/sconce/pendant/painting/furniture anchors, speakers, moth nests, steam/furnace anchors
   │   ├── buildLevel5.js       # Level 5 meshes: wainscot + crown + runners + marble lobby, hotel room doors & interiors, reception desk + bell, instanced ceiling lamps + 4-light pool, ballroom chandelier + Mahjong, boiler machinery, steam, deathmoths, jazz loop, heat/moth sanity drain
   │   ├── level69.js           # Level 69 ("The Road Trip of Affliction") fogbound highway: nine abandoned cars, lamp standards, wrecks, the service tunnel
   │   ├── buildLevel69.js      # Level 69 meshes: road/walls/cars/tunnel, hazard blinkers, the Beings From Above, car-bubble safety + grab/reset
   │   ├── level154.js          # Level 154 ("The Laser Game") black corridor maze + five symbol-doored laser rooms
   │   └── buildLevel154.js     # Level 154 meshes + Laser Game logic: stone halls, colored bulbs, lasers, pendants, win/lose
│   ├── entities/
│   │   └── Clump.js             # Entity 5: instanced limbs, IK gait, hunts by sound
│   └── props/                   # Procedural 3D props (item meshes in propBuilders.js, symbolTex.js door symbols)
│       ├── utilityKit.js        # Merged-geometry kit: pipes, machines, doors, furniture → few meshes per section
│       ├── hotelKit.js          # Level 5 hotel furniture kit: corridor props, guest-room sets, reception desk (vertex-coloured, merged)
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
├── audio/
│   └── AudioEngine.js           # Web Audio API 60Hz hum, footsteps, ambient drones, item SFX
└── ui/
    └── Settings.js              # Persistent menu settings store (quality / volume / resolution scale / sensitivity)

scripts/
└── smoke.mjs                    # Headless `npm run smoke`: builds every registered level and runs the per-frame world API (update, per-frame queries, every `use`, dispose) — catches levels that throw mid-frame and therefore render black in the browser

3. Where Specific Systems Live (Quick Reference)
 * Verification (`npm run smoke` → scripts/smoke.mjs): node-only, no browser. Stubs `document` for the procedural textures, builds every level in the LevelManager registry across four seeds, runs 120 frames of `world.update` plus the per-frame queries main.js makes, interacts with every `use`, and fails on any thrown error, NaN geometry or malformed fixture/collider. Run it after touching any level's per-frame code — main.js calls `world.update()` inside the render loop, so one exception there freezes/blank the whole level even though the level builds fine in isolation.
 * 3D Graphics, Lighting & Post-Processing: src/postprocessing/composer.js + src/shaders/*
   * Mandatory Visuals: Do NOT disable EffectComposer, ACESFilmicToneMapping, UnrealBloomPass, PCFSoftShadowMap, or the 3-orb eye afterimage shader when adding new levels.
 * Mobile Joystick & Touch Buttons: src/player/MobileControls.js (and corresponding CSS in index.html or src/style.css).
   * Buttons required: Jump (Space), Crouch/Crawl (Ctrl), Sprint (Shift), Interact (E), Use Item (F).
 * PC Controls & Pointer Lock: src/player/PCControls.js.
 * Main Menu & Settings: src/ui/Settings.js (persisted store) + the `#titleScreen` / `.modal` markup in index.html and their styles in src/style.css. The menu is a thin Liminal/VHS overlay over the live Level 0 scene; START opens the level dossier, SETTINGS/ABOUT open translucent modals. Settings (quality/volume/resolution scale/sensitivity) are applied in main.js via `applyRenderSettings()` / `audio.setMasterVolume()` and read live by the controls (`sens` callback).
   * Menu song: `src/audio/menu.mp3` (imported as a Vite asset in main.js). A plain `HTMLAudioElement` loops it behind the menu, starts on the first user gesture (autoplay policy), and `fadeOutMenuSong()` crossfades it out over ~1.6 s when ENTER is pressed. Its level tracks the Master Volume setting (`MENU_MUSIC_VOL`).
 * Hotbar & Items: src/inventory/HotbarUI.js & src/inventory/ItemRegistry.js.
 * Procedural Textures (No external assets needed): src/world/textures.js.
 * Level Switching & Exit Triggers: src/world/LevelManager.js.
   * Current flow: exiting/noclipping out of Level 0 arrives on Level 1 (white-fade + toast); exiting Level 1's pipe throat arrives on Level 2; Level 2's powered "3" door arrives on Level 3; Level 3's powered elevator arrives on Level 4; Level 4's card-locked STAIRWELL arrives on Level 5; Level 5's deep Boiler-Room door triggers the "COMING SOON" overlay for Level 6. **Level 3 also has a side exit** — the unmarked door into the octagonal car room (`level.carRoom`; `use` kinds `carDoor` and `car`) pushes `toLevel69`, which main.js turns into `startNoclip('level69')`; Level 69's service tunnel triggers "COMING SOON" for Level 11. Back doors: Level 2's "1" door → Level 1, Level 3's "2" door → Level 2, Level 4's west elevator → Level 3, Level 5's arrival stairway → Level 4 (world events + `startNoclip(target, push)`).
   * Exits are one table in main.js: `NEXT_LEVEL` (null = COMING SOON) + `arriveLevel(name)`. `NEXT_LEVEL.level4 = 'level5'`, `NEXT_LEVEL.level5 = null`, `NEXT_LEVEL.level69 = null`, `NEXT_LEVEL.level154 = 'level1'`. The COMING SOON kicker/sub is per level in `SOON_COPY` (main.js) — Level 5 talks about Level 6, Level 69 about Level 11.
   * The title screen has a LEVEL 0 / 1 / 2 / 3 / 4 / 5 / 69 / 154 picker (activateLevel + title-card copy swap in main.js).
   * Level 5 ("Terror Hotel") is a normal floor in the main chain (Level 4 → 5 → 6). `level5.js` builds a hotel corridor maze plus two sealed rooms — the Beverly Room (the calm ballroom hub: `inSafe`/`inManila` true there, so sanity recovers) and the Boiler Room (heat + steam). The maze's **dead ends are real guest rooms** (`level.guestRooms`, 14 of them, 9 furnished): `buildLevel5.js` infills the cell's open wall down to a 1.3 m doorway (architrave, swinging leaf, glazed transom, brass placard from a single number atlas) and furnishes them via `props/hotelKit.js` (`guestRoomSet`), with `guestRoomAt` driving the first-entry `guestRoom` event. The arrival lobby is hand-dressed: a **reception desk** (`level.reception`, on the wall line; `receptionDesk` + a `use` mesh `kind:'bell'` + the `'l5-register'` note) on the north wall, the **copper cage elevator** against the south wall, and the **Level-4 stairway** (a black opening with four steps and a `use` mesh `kind:'stairUp'`) on the west wall. Both hand-built pieces must be measured from the wall's **inner face** (`(spawn.z+1)*CELL - 0.14`, `spawn.x*CELL + 0.14`) — building from the wall *centreline* buries them in the wall. Corridors carry wainscot/chair rail/crown molding, carpet runners, wall sconces (`sconces`, some candle, some flickering), ceiling pendants (`pendants`), 20 paintings, 90 pieces of furniture (`hallProps`, colliders sized by `PROP_HALF`) and 3 decorative brass elevator fronts (`elevators`). Data anchors sit ON the wall surface (±0.14) with `nx/nz` pointing into the room — build the front at `point + n·offset` facing `n` (`rotation.y = atan2(nx,nz)`). The corridors are lit **from above**: `level.ceilingLamps` puts a flush milk-glass lamp in every corridor cell and guest room (bare bulbs in the Boiler Room; a deterministic per-cell hash decides the dead/buzzing ones so the rng layout is untouched). They are drawn as two `InstancedMesh`es (frosted bowl + brass collar) plus an instanced **additive glow** — a halo on the ceiling and a pool on the floor per lamp, coloured per frame and faded by distance — so ~720 lamps cost three draw calls. Real light comes from a **four-light pool** that hops to the nearest lamps every 60 ms, and `litNear` grades by distance to the nearest lamp (1 underneath, 0.16 between) so main.js's overhead shadow light follows the lamps instead of snapping. Point-light budget 11: lobby pendant 1 + reception 1 + first room lamp 1 + chandelier 1 + furnaces 2 + exit 1 + the 4 roaming lamps (the sconces are dressing only). The **jazz** is `src/audio/level_5_hotel_song.mp3`, a separate `HTMLAudioElement` (NOT the menu song) that loops during Level 5 gameplay via `syncLevelMusic()` in main.js and **swells near the turntables** (`world.jazzProx`, 0..1 from the nearest `world.speakers` entry). The Boiler Room drains stamina (`playerEffect.heat`) and scalds in steam (`playerEffect.steam`); **deathmoths** (an `InstancedMesh` fluttering around `nests`) fray sanity when close (`world.mothNear`) and scatter when you look at the nest with the flashlight on. The way down is the deep door on the Boiler Room's east wall (`crossedExit`/`exitProximity`, `exitPush` east) → `NEXT_LEVEL.level5 = null` (COMING SOON). The arrival stairway is a `use` mesh (`kind:'stairUp'`) → `back` event → `startNoclip('level4')`.
   * Level 154 ("The Laser Game") is a side level entered from **Level 1**: `buildLevel1.js` places a light-blue symbol door (a `use` mesh) at the end of a corridor; interacting with it pushes the `toLevel154` event, which main.js turns into `startNoclip('level154')`. Winning a laser room (taking the pendant) pushes a `win` event → `startNoclip('level1')`. `NEXT_LEVEL.level154 = 'level1'`. Each of the five room doors is painted with its shape via `props/symbolTex.js` (`symbolTexture(type,color)` → CanvasTexture) inside a glowing colored frame, so they are distinguishable. The LINE and CIRCLE rooms use **low laser beams the player must jump**: `addLaser` takes a `y0`/`y1` height band and the collision test in `updateRoom` is height-aware via `opts.playerY`/`opts.playerTop` (supplied by `world.update` from `controller.pos.y` and `controller.eyeHeight`) — a beam whose band sits below the feet or above the head is skipped, so jumping clears a low beam.
   * Level 69 ("The Road Trip of Affliction") is a side level hanging off **Level 3**, exactly as its page (and Level 3's) tells it: a **dead-end cell** deep in the maze — `level3.js` picks it deterministically (single open side, no room/hotspot/vista/crawl nearby) and returns `level.carRoom` — carries an **unmarked grey door standing open** on a small **octagonal room** of bare concrete (`buildLevel3.js`: `buildDoorway(..., { leaf: 'open' })`, four chamfer panels, four face panels, one bare bulb), holding **one small brandless car** (3.5 m) parked broadside to the door. `use` kinds: `carDoor` (flavour toast) and `car` (`toLevel69` → `startNoclip('level69')`). The level itself is a **260 m fogbound highway** (ROAD_HALF 7.2, WALL_H 4.7, LEN 260) with two carriageways split by a **gapped jersey barrier**, guard rails, dead sodium lamps, cones/barrels/tyres/litter/puddles and three burnt wrecks as blockers. **Nine abandoned cars** (23–30 m apart, alternating carriageways, deterministic) are the whole mechanic: each casts a `SAFE_R` (5.8 m) **bubble**; outside one, `world.near.danger` climbs 0→1 over ~6.4 s, `playerEffect.sanity` drains (`hurtSanity` in `updateLevel69`), `whisper`/`aboveStir`/`grabbed` events fire, and at danger 1 the **Beings From Above** (one `InstancedMesh`: 8 legs + a belly, descending) send the player back to the last car's checkpoint — `grabbed` carries x/z/yaw, main.js teleports `controller.pos` and takes 16 sanity; it is a soft reset, never a death. Static geometry is merged per material bin (road / wet / paint / conc / metal / rust / body / glass / rubber / paper / emit / glow / beam / dark — one mesh each); the **hazard blinkers** are one `InstancedMesh` recoloured every 0.12 s (bright amber blooms through the fog and is the navigation aid), and only the first and last cars have real `SpotLight` headlights — 2 spot + 2 sodium `PointLight`s + 1 tunnel light = 5 lights, 0 shadow casters. The way out is the **service tunnel** cut perpendicular through the east wall at the far end (`TUNNEL`), whose roof strips light up in sequence as you walk in; `crossedExit` at `TUNNEL.crossX` → COMING SOON (Level 11). Lore items live in `ItemRegistry.js`: `l69-fragment` (Object 69 — the Fragment Of Destivinatia, found with the `fragment` use under the first car's seat) and `l69-driver` (a driver's note).
4. How to Add a New Level (e.g., Level 5)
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
 * Document the new level in README.md — in the same change, not a follow-up:
   * Add a `### LEVEL X — “Name” · Survival Difficulty N` section under "## The Levels", in level order: the Wikidot difficulty line, a short flavour intro, bullets for every feature/mechanic the player must know, and a **"The way out"** bullet spelling out exactly how to solve/traverse the level (objective chain + exit trigger) — a player must be able to finish the level from the README alone.
   * Update whatever the new level invalidates: the previous level's COMING SOON/exit wording, the levels badge at the top of the README, the seed-regeneration sentence, Items/Controls/Presentation mentions for anything new, the Architecture file tree, and the Credits/lore line.
 * Add Level-Specific Assets:
   * Add new procedural PBR materials to src/world/textures.js.
   * Add new Wikidot lore items to src/inventory/ItemRegistry.js (never hardcode inventory logic inside a level file).
   * Add level-specific ambience/footstep sounds to src/audio/AudioEngine.js.
 * Preserve Graphics & Controls:
   * Reuse the existing composer.js post-processing stack and adjust fog color/density, bloom strength, and light colors to match the new level's mood.
   * Never rewrite or break MobileControls.js, PCControls.js, or HotbarUI.js when only adding a level.
5. Conventions & Rules
 * Never Let a Frame Throw: `world.update()` runs inside the render loop, so any exception (a missing fixture field, an undefined geometry, a bad index) leaves the level black. Every fixture entry must be the shape the level's own per-frame pass expects — e.g. Level 3's tube pass indexes `f.tubeIdx`, so a fixture with no tubes must carry `tubeIdx: null` and be skipped there. Keep `npm run smoke` green.
 * Performance vs. Visuals: Keep AAA cinematic lighting/shaders intact; optimize via instancing (InstancedMesh), chunking, and proper dispose() calls rather than deleting post-processing.
 * No Unnecessary External Assets: Prefer procedural canvas textures and Web Audio API synthesis so the game stays lightweight and works cleanly on GitHub Pages / static hosts.
 * Mobile First Parity: Every new interaction (doors, notes, switches, items) must work through InteractionSystem.js so both E (PC) and the on-screen Interact button (Mobile) trigger it automatically.
 * README Parity (no undocumented features): ANY new feature — item, entity, mechanic, puzzle/quest step, hazard, enemy behaviour, UI change — and any new level MUST be documented in README.md in the same commit/PR: what it is, how the player uses/solves it, and how it connects to the exit. If a new player could not finish the content using only the README, the documentation is incomplete. Likewise, new systems/files go into AGENTS.md's directory map + quick reference. Documentation is part of the feature, not optional polish.
