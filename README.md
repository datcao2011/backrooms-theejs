# THE BACKROOMS — playable on the web

A fan-made, playable browser adaptation of the [Backrooms Wikidot](https://backrooms-wiki.wikidot.com/):
procedurally generated levels you can actually walk through — mono-yellow
halls, humming fluorescents, non-Euclidean warehouses, things that come out
when the lights die. No scripts, no assets to download: every texture is
drawn on canvas and every sound is synthesised live in Web Audio.

> *"If you're not careful and you noclip out of reality in the wrong areas,
> you'll end up in the Backrooms, where it's nothing but the stink of old
> moist carpet, the madness of mono-yellow, the endless background noise of
> fluorescent lights at maximum hum-buzz, and approximately six hundred
> million square miles of randomly segmented empty rooms to be trapped in…"*

![three.js](https://img.shields.io/badge/render-three.js%20WebGL2-c9a94e) ![vite](https://img.shields.io/badge/build-vite-lightgrey) ![levels](https://img.shields.io/badge/levels-0%20%2B%201-8ea6ff)

---

## The Levels

### LEVEL 0 — “Threshold” · Survival Difficulty 1

- Safe. Secure. Unconfirmed Entities.

You awaken to the grating sound of buzzing fluorescent lights and the
rancid stench of soggy carpet. A barren, sprawling maze stretches before
you, insidiously yellow, frustratingly random.

- **The hum.** Sanity drains in the monotony and darkness; it restores in
  the **Manila Room** — the one place the Isolation Effect doesn't apply —
  and from sealed **Almond Water** (Object 1).
- **Sounds with no source.** Whispers, your name in a familiar voice,
  scratching that keeps time with your footsteps. Nothing has ever been
  found making them. Probably nothing is there.
- **The way out:** a wall that flickers *wrong* — chromatic tears, dropout
  holes, a cold void glow. Walk into it (or press `E`) and throw yourself
  through into Level 1.

### LEVEL 1 — “Habitable Zone” · Survival Difficulty 1

- Safe. Secure. Presence of Anomalous Resources.

Congratulations, wanderer — you no-clipped out of the yellow halls. What
greets you is *"an endless chimera between an underground parking lot and
an abandoned warehouse"*: miles of bland concrete, pillar grids, puddles
that came from pipes you'd rather not drink from.

- **Sectors.** Grey **Aquila** (where you arrive), amber **Gild** (the most
  crates, shelf racks straight out of a retail backroom), **Gothic** with
  its arches and round pillars.
- **The Flickering.** Without warning, every light in the halls dies.
  Things come out to hunt in that dark — and they are drawn to the only
  bright thing left: **your flashlight**. Kill it. Find the faint green
  **EXIT** glow marking a corridor door, feel your way along the wall, and
  do not run. The tight corridor complexes are honest geometry and safe —
  whatever walks the halls at night does not follow you in.
- **Crates.** Featureless wooden boxes holding your only hope at survival:
  Almond Water, canned food, batteries, tools. They appear behind your back
  or after a Flickering, and they **vanish once not looked at**. M.E.G.
  cloth landmarks near the doors hold supplies and notes for newcomers.
- **The way out:** no wall to break this time — a *smooth threshold*. Out
  past the far halls the pipes run thicker and dial panels bolt themselves
  to the walls. Keep walking that way and you cross into Level 2, the
  **Abandoned Utility Halls**… which is, for now, **COMING SOON**.

The title screen lets you enter either level directly; surviving Level 0's
flickering wall carries you (and your inventory) into Level 1.

---

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

Every visit uses a seed (`?seed=…` in the URL): each level is regenerated,
so the Manila Room, the Red Rooms, the blackout quadrant, the corridor
complexes and every exit are never in the same place twice.

## Controls

| PC | Action |
|---|---|
| `WASD` / arrows | Move |
| Mouse (pointer lock) | Look |
| `Space` | Jump |
| `Shift` | Sprint (stamina) |
| `Ctrl` / `C` | Crouch (fit under the fallen slab into the Manila Room) |
| `E` | Interact / pick up / read / pry open crates |
| `F` / left-click | Use held item (flashlight, drink, read…) |
| `1–9` / wheel | Hotbar slot |

Mobile: left virtual joystick to move, drag right side to look, on-screen
buttons for Jump / Crouch / Sprint / Interact / Use, tap the hotbar to switch.

## Items

**Almond Water** (Object 1 — sanity & stamina), **Flashlight** (battery,
volumetric beam — a liability during a Flickering), **VHS Camcorder**
(scanlines + zoom), **Manila Notes** (lore scraps from wanderers and the
M.E.G.), **Energy Bars**, **Batteries**, and Level 1 **supply crates** —
all through a 9-slot Minecraft-style hotbar.

## Presentation

ACES filmic tone mapping + sRGB, UnrealBloom, subtle Bokeh DOF, and a
custom film pass: chromatic aberration, lens distortion, animated grain,
vignette pulse (low sanity), VHS mode, reality tears near exits — plus the
signature **3-orb eye-afterimage** with persistence-of-vision linger when
you stare into a light fixture. Volumetric cones, camera-wrapped dust
motes, reflective puddles, PCF-soft shadows. Each level re-skins the mood:
warm yellow fog and hum-buzz on Level 0; cold grey-green air, machinery
rumble and distant pipe clangs on Level 1.

Audio is 100 % procedural Web Audio: the 60 Hz mains hum (and its death
during a Flickering), damp-carpet and concrete footsteps, machinery drone,
metal pipe impacts, whispers and scratching from nowhere, and whatever
breathes on the other side of a corridor door.

## Architecture

```
src/
  main.js                     entry: renderer, game loop, state machine, level lifecycle
  shaders/
    dustShader.js             camera-wrapped dust motes
    volumetricLight.js        merged light cones + flashlight beam
    vhsGlitch.js              film/VHS/glitch composite + noclip wall
    eyeAfterimage.js          3-orb afterimage GLSL (injected into film pass)
  postprocessing/
    composer.js               EffectComposer, bloom, bokeh, ACES output
  world/
    LevelManager.js           level registry: useLevel(name) disposes & boots levels
    textures.js               procedural canvas PBR textures (wallpaper, carpet, concrete, rust…)
    levels/
      level0.js               Level 0 gen: Manila Room, Red Room, blackout quadrant, exit wall
      buildLevel0.js          Level 0 meshes, fixtures, light pool, hallucination figure
      level1.js               Level 1 gen: sectors, corridors, crates, landmarks, exit throat
      buildLevel1.js          Level 1 meshes, Flickering, the Smiler, crates, EXIT doors, pipes
    props/
      propBuilders.js         thermos / flashlight / camcorder / bar / battery meshes
  player/
    PlayerController.js       movement, collision, head-bob, breathing sway
    PCControls.js             pointer-lock mouse + keyboard
    MobileControls.js         joystick, look-drag, touch buttons
    PlayerStats.js            stamina / sanity / battery
  inventory/
    HotbarUI.js               9-slot hotbar
    ItemRegistry.js           item defs, SVG icons, readable notes (both levels)
    InteractionSystem.js      crosshair raycast prompts + highlights
  audio/
    AudioEngine.js            procedural hum, machinery, footsteps, whispers, SFX
```

See [AGENTS.md](AGENTS.md) for the conventions and the recipe for adding
Level 2 and beyond.

## Credits

Lore adapted from the [Backrooms Wikidot](https://backrooms-wiki.wikidot.com/)
— “Level 0 — Threshold”, “Level 1 — Habitable Zone”, “The Manila Room” and
“Object 1 — Almond Water” (CC BY-SA 3.0), plus the original 4chan backrooms
photograph (Bob Mazza, CC0). Fan-made prototype; not affiliated with the wiki.
