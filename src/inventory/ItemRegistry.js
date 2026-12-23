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
  }
}
