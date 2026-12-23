# backrooms-threejs — Level 0 “Threshold”

A playable browser prototype of **Level 0** from the Backrooms Wikidot:
mono-yellow wallpaper, damp brown-beige Berber carpet, buzzing fluorescent
lights, the Isolation Effect, whispers and scratching behind the walls —
and exactly one way out: find a flickering wall and throw yourself through
it into Level 1.

![three.js](https://img.shields.io/badge/render-three.js%20WebGL2-c9a94e) ![vite](https://img.shields.io/badge/build-vite-lightgrey)

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

Every visit uses a seed (`?seed=…` in the URL): the maze is regenerated,
so the Manila Room, the Red Rooms, the blackout quadrant and the exit wall
are never in the same place twice.

## Controls

| PC | Action |
|---|---|
| `WASD` / arrows | Move |
| Mouse (pointer lock) | Look |
| `Space` | Jump |
| `Shift` | Sprint (stamina) |
| `Ctrl` / `C` | Crouch (fit under the fallen slab into the Manila Room) |
| `E` | Interact / pick up / read |
| `F` / left-click | Use held item (flashlight, drink, read…) |
| `1–9` / wheel | Hotbar slot |

Mobile: left virtual joystick to move, drag right side to look, on-screen
buttons for Jump / Crouch / Sprint / Interact / Use, tap the hotbar to switch.

## Gameplay

* **Survive the hum.** Sanity drains in the monotony and darkness; it
  restores in the **Manila Room** (the one place the Isolation Effect
  doesn't apply) and from sealed **Almond Water** (Object 1).
* **Items:** Almond Water, Flashlight (battery-powered, volumetric beam),
  VHS Camcorder (scanlines + zoom), Manila Notes (lore scraps), Energy
  Bars, spare Batteries — all in a 9-slot Minecraft-style hotbar.
* **Exit:** a wall that flickers *wrong* — chromatic tears, dropout holes,
  a cold void glow. Walk into it (or press `E`) to noclip to Level 1…
  which is, for now, **COMING SOON**.

## Presentation

ACES filmic tone mapping + sRGB, UnrealBloom, subtle Bokeh DOF focused on
the wall ahead, and a custom film pass: chromatic aberration, lens
distortion, animated grain, vignette pulse (low sanity), VHS mode, reality
tears near the exit — plus the signature **3-orb eye-afterimage** with
complementary ghost tints and persistence-of-vision linger when you stare
into a fluorescent fixture. Volumetric light cones, camera-wrapped dust
motes, reflective damp puddles and PCF-soft shadows complete the look.
Audio is 100 % procedural Web Audio: 60 Hz hum that swells near flickering
tubes and in random buzz spikes, damp-carpet footsteps, whispers and
scratching from nowhere.

## Architecture

```
src/
  main.js                     entry: renderer, game loop, state machine
  shaders/
    dustShader.js             camera-wrapped dust motes
    volumetricLight.js        merged light cones + flashlight beam
    vhsGlitch.js              film/VHS/glitch composite + noclip wall
    eyeAfterimage.js          3-orb afterimage GLSL (injected into film pass)
  postprocessing/
    composer.js               EffectComposer, bloom, bokeh, ACES output
  world/
    LevelManager.js           level data + build orchestration
    textures.js               procedural canvas textures (wallpaper, carpet…)
    levels/
      level0.js               seeded maze gen: Manila Room, Red Room,
                              blackout quadrant, arches, pillars, exit wall
      buildLevel0.js          meshes, fixtures, light pool, props, colliders
    props/
      propBuilders.js         thermos / flashlight / camcorder / bar / battery meshes
  player/
    PlayerController.js       movement, collision, head-bob, breathing sway
    PCControls.js             pointer-lock mouse + keyboard
    MobileControls.js         joystick, look-drag, touch buttons
    PlayerStats.js            stamina / sanity / battery
  inventory/
    HotbarUI.js               9-slot hotbar
    ItemRegistry.js           item defs, SVG icons, readable notes
    InteractionSystem.js      crosshair raycast prompts + highlights
  audio/
    AudioEngine.js            procedural hum, footsteps, whispers, SFX
```

## Credits

Lore adapted from the [Backrooms Wikidot](https://backrooms-wiki.wikidot.com/level-0)
— “Level 0 — Threshold” and “Object 1 — Almond Water” (CC BY-SA 3.0),
the Manila Room page, and the original 4chan backrooms photograph
(Bob Mazza, CC0). Fan-made prototype; not affiliated with the wiki.
