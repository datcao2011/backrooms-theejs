// Item + lore registry: definitions, icons (inline SVG, zero asset files),
// and the readable notes scattered through Level 0.

const svg = (inner) => `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`

export const ITEM_DEFS = {
  almond: {
    name: 'Almond Water', stackable: true, maxStack: 64,
    icon: svg(`<rect x="19" y="10" width="10" height="6" rx="1" fill="#8a3324"/>
      <rect x="17" y="16" width="14" height="26" rx="3" fill="#d8cfb8"/>
      <rect x="17" y="24" width="14" height="9" fill="#f2ead2"/>
      <circle cx="24" cy="28.5" r="2.4" fill="#c96a3a"/>
      <rect x="21" y="16" width="3" height="26" fill="#ffffff" opacity="0.35"/>`),
    desc: 'Object 1. Restores sanity & stamina.'
  },
  flashlight: {
    name: 'Flashlight', stackable: false,
    icon: svg(`<rect x="8" y="20" width="18" height="8" rx="2" fill="#2c2c30"/>
      <path d="M26 17h7v14h-7z" fill="#3c3c40"/>
      <circle cx="34" cy="24" r="4.5" fill="#ffeeb0"/>
      <path d="M38 18l7-3M39 24h8M38 30l7 3" stroke="#ffe27a" stroke-width="2" stroke-linecap="round"/>`),
    desc: 'Toggle with [F]. Drains battery.'
  },
  camcorder: {
    name: 'VHS Camcorder', stackable: false,
    icon: svg(`<rect x="8" y="16" width="26" height="17" rx="3" fill="#202024"/>
      <rect x="11" y="26" width="20" height="3" fill="#b03030"/>
      <circle cx="19" cy="24" r="5" fill="#101418" stroke="#4a6a9a" stroke-width="2"/>
      <rect x="30" y="11" width="10" height="5" rx="1" fill="#202024"/>
      <circle cx="36" cy="28" r="2" fill="#ff5d5d"/>`),
    desc: 'Stronger VHS overlay + slight zoom [F].'
  },
  note: {
    name: 'Manila Note', stackable: true, maxStack: 16,
    icon: svg(`<path d="M13 6h17l6 7v29H13z" fill="#e6d9ae"/>
      <path d="M30 6v7h6" fill="#c9b884"/>
      <path d="M18 20h13M18 26h13M18 32h9" stroke="#7a5f22" stroke-width="2" stroke-linecap="round"/>`),
    desc: 'Read [F]. Fragments of someone who got out.'
  },
  energy: {
    name: 'Energy Bar', stackable: true, maxStack: 64,
    icon: svg(`<rect x="7" y="18" width="34" height="12" rx="2" fill="#a8232a" transform="rotate(-8 24 24)"/>
      <rect x="20" y="17" width="8" height="13" fill="#dcdcdc" transform="rotate(-8 24 24)"/>
      <path d="M10 20l4 8M38 20l-4 8" stroke="#7d161d" stroke-width="2"/>`),
    desc: 'Restores stamina & a little sanity.'
  },
  battery: {
    name: 'Battery', stackable: true, maxStack: 16,
    icon: svg(`<rect x="18" y="12" width="12" height="26" rx="2" fill="#2c2c30"/>
      <rect x="21" y="8" width="6" height="4" fill="#b8b8b8"/>
      <rect x="18" y="24" width="12" height="8" fill="#e8c96a"/>
      <path d="M25 14l-3 6h6l-3 6" stroke="#ffe27a" stroke-width="1.6" fill="none"/>`),
    desc: 'Recharges the flashlight [F].'
  }
}

export const NOTE_TEXTS = {
  intro: {
    title: '— found on the carpet, weighted by a bottle —',
    body: `If you're reading this, you fell through too. Don't run. Running just makes the humming louder in your head.

The carpet's wet everywhere. Don't drink anything that came OUT of the carpet — someone already learned that the hard way. Bottles are fine. The good ones are full to the brim — check the cap seal before you drink.

There's a small room somewhere in here nobody sane can find twice. Manila wallpaper. Table, chairs, a note like this one. People say it's the only place down here where you can actually SEE another wanderer — the Isolation doesn't work inside it. Rest there. Breathe. The hum gets quiet.

And if the walls start flickering wrong — tear your eyes away, no wait, DON'T. Walk at it. Throw yourself at it like a window in a burning building. That's the way out. That's how you get to Level 1.

— M.`
  },
  manila: {
    title: 'THE MANILA ROOM',
    body: `Whoever left the last note called this place a threshold. From inside this room, they're right.

Level 0 is Class 1: safe, secure, unconfirmed entities. That's the official line. Officially nobody sane stays here long enough to be sure about anything.

Details that matter:

• The buzzing gets loud enough to hurt given time. When it spikes, keep moving — don't stand under the fixtures.
• Sounds come from behind walls: whispering, your name in a familiar voice, scratching. Nothing has ever been found making them. It's probably just your brain, starving for input. Probably.
• Two wanderers can stand side by side in Level 0 and never find each other — the Isolation Effect. This room is the one exception: inside it, everyone can see everyone. If you meet someone here, believe them.
• Almond Water won't fix everything, but it helps. Carried bottles only. Sealed ones.

Stay calm. Stay hydrated. Find a flickering wall. Throw yourself through.`
  },
  scrap1: {
    title: 'scrap 1 — torn from a notebook',
    body: `Day I stopped counting: the halls behind me are NOT the halls I walked.
Turned around at a dead end for maybe ten seconds. Gone. Different corridor.
If you're marking your path with notes — stop. Nobody will ever see them.
Unless you find the manila room. There, people can see each other.`
  },
  scrap2: {
    title: 'scrap 2 — on the back of a cafeteria receipt',
    body: `The arches are the only stable places. They don't move when the layout does.
Rest under the arches if you must sleep. The carpet is deep there and quiet — like it's listening.
My feet swelled up twice my size. Keep moving was wrong too.
Drink. Rest under arches. Then find a wall that flickers.`
  },
  scrap3: {
    title: 'scrap 3 — waterlogged, half the ink gone',
    body: `…heard my sister call my name from inside the wall. Twice. I answered.
[water damage]
Nothing lives here. That's what the file says. Safe. Secure.
But the scratching keeps time with my footsteps now, and I don't remember
starting it.`
  },
  scrap4: {
    title: 'scrap 4 — pinned-confidence handwriting',
    body: `Research note (recovered): Level 0 carpet samples contain everything from
salt water to things with DNA in them. Don't eat the carpet. Don't drink
from the floor, no matter how thirsty.
Almond Water in sealed thermoses remains safe on this level.`
  },

  // ===================== Level 1 — Habitable Zone =====================
  arrival1: {
    title: '— an off-colour room, filled with notes —',
    body: `So the flickering wall worked. Congratulations — you're on Level 1. The Habitable Zone. You traded the buzz for silence, the carpet for concrete. Don't celebrate too hard.

The halls are NOT what they look like. Distances lie here — non-Euclidean, the notes call it. Pick a landmark: a pillar, a crate, a colored cloth. Walk at it and never look away. If it doesn't get closer, it was never where you thought. Pick another.

There ARE people down here. Groups. They leave colored cloth landmarks with supplies and notes tied to them. Find the cloth, find the people.

— M. (still alive, somehow)`
  },
  arrival2: {
    title: '— taped to the wall, newest ink —',
    body: `THE FLICKERING. Read this twice.

Sometimes every light in the halls dies at once. Everything that hunts does it by dark. Three rules and they will keep you breathing:

1. Kill your flashlight. You do NOT want to be the only bright thing in the dark.
2. Find the green EXIT light — it stays on. It marks a corridor door. Feel along the wall to it, don't run, they HEAR you.
3. Corridors are safe. Whatever comes out at night does not follow you in. Sit tight in a room until the lights return.

— Ale, M.E.G. Team "Compass Point"`
  },
  'meg-aquila': {
    title: 'M.E.G. landmark — Aquila Sector patrol drop',
    body: `Hello, wanderer!

How auspicious that you've made it here — the fact that you're reading this safely is no small feat. Your reward is this Almond Water, courtesy of the Major Explorer Group.

You're in the Aquila Sector — grey halls, big pillars, the usual. This is where most people no-clip in, so our Base Alpha is close by. Patrols in lime-yellow outfits sweep these halls looking for newcomers. Flag one down, or follow the cloth landmarks door to door.

Please leave the empty bottle here with the note so we can refill it. Thanks and good luck!`
  },
  'meg-gild': {
    title: 'M.E.G. landmark — Gild Sector patrol drop',
    body: `Hello, wanderer!

The Gild Sector — more lights, more color, and more crates than anywhere else on the level. The B.N.T.G. run their Trader's Keep around here; they don't shelter anyone for free, so pocket anything valuable you find.

Crate etiquette, in case nobody taught you:
• Check behind you. Crates like to appear there.
• After a Flickering, new ones turn up. So do other things.
• Take what you need and MOVE ON — a crate unwatched may not be there when you look back.
• Before reaching in: identify. People have found worse than canned peaches in there.

— Ale, M.E.G. Team "Compass Point"`
  },
  'meg-gothic': {
    title: 'M.E.G. landmark — Gothic Sector patrol drop',
    body: `Hello, wanderer!

Arches and round pillars mean you've reached the Gothic Sector. The Ariane Circle's Hippocrates-1 is headquartered here — if you're hurt or sick, they treat wanderers for free.

If you hear grating or rustling from INSIDE a wall, step away from it. Dullers no-clip through walls to ambush. If a wall or the ceiling vibrates for no reason, leave the area quietly — something big is burrowing through it.

Stick to the middle of the halls, keep your landmark habit, and you'll do fine.

— Ale, M.E.G. Team "Compass Point"`
  },
  'meg-crate': {
    title: '— on M.E.G. letterhead, folded eight times —',
    body: `FIELD BULLETIN — SUPPLY CRATES

The crates are why we call this place the Habitable Zone. Nobody packs them. Nobody owns them. They contain what you need, roughly when you need it: water, cans, tools, the occasional vintage toy. M.E.G. sorters stencil them for the Vault.

Field observations:
• They appear behind your back or after a Flickering event. Check your six.
• They vanish once not looked at. Never walk away from an open one.
• Contents are not guaranteed harmless. Identify before you reach in.
• Do not over-encumber yourself. The heaviest thing you carry should be your caution.`
  },
  'corridor-camp': {
    title: 'Creating an Encampment in the Corridors — Nomad Troop "Ariane thread"',
    body: `Congratulations on finding the corridors, wanderer! The halls warp and lie; the corridors don't. Their geometry is honest — finally a place you can trust your own eyes.

Camp rules, learned the hard way:
• Bedroom-sized rooms are ideal. Too big and the dread follows you in.
• Avoid natural door locks AT ALL COSTS. They disappear when looked at, and they do not reappear with you on the wrong side.
• Barricade with furniture. Make no noise during a Flickering.
• There's no food out here. Gather everything in the halls FIRST.
• When you wake: abandon the camp and retrace your steps. The halls keep no promises about what's behind you.`
  },
  'pipes-hint': {
    title: '— charcoal on cardboard, heavy hand —',
    body: `Found the way onward. No wall to throw yourself through this time — a SMOOTH door, the notes call it. A threshold you just walk across.

The pipes told me. Out past the far halls they stop pretending: ceiling pipes running thicker, dial panels bolted to the walls, the air going cold and mineral. Keep walking that way — one corridor, two — and you're in Level 2. The Abandoned Utility Halls. People say it's where the real maze begins.

If the pipes are calling you, follow them. That's the whole secret. That's how you get to Level 2.

— M.`
  },
  'carlot': {
    title: 'M.E.G. Field Memo — pinned under a wiper blade',
    body: `The car dump again. Aquila keeps its parking-lot roots, I suppose — just minus the cars that still run.

Do NOT sleep in these vehicles, no matter how much the doors tempt you. Metal sings when the Flickering comes, and things in the dark have learned what that singing means. We lost a wanderer that way in March. The hatch was still locked from the inside.

Take the batteries from the wrecks if you need them. Leave the hood ornaments — the B.N.T.G. counts them for trade routes.

— Team "Compass Point", M.E.G.`
  },
  'flicker-warning': {
    title: '— shaky handwriting, pressed hard enough to tear —',
    body: `It came out of the dark with the lights gone. Slapping. Skin on concrete. I held the door and it breathed on the other side of it and scraped four claws down the metal, slow, like it had all the time there ever was.

When the lights came back it was gone. Long sets of four marks. Foam on the handle.

I don't care what the difficulty class says. Class 1. Safe. Secure. NOTHING in these halls is safe when the Flickering comes. Corridors. Green light. Go.`
  }
}
