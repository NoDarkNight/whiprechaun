'use strict';
// Relics, capstones, and the permanent record of what has been discovered.
//
// A second copy of a relic merges it: p.rank(id) goes from 1 to 2, and desc gives way to merged.
// Never write text here that hints at which relics suit each other (see DESIGN.md).

const RELICS = {
  lockon: { name: 'Lock-on', desc: 'Your whip seeks out a target near your aim. Direct hits do 25% less damage.', merged: 'Your whip seeks out a target near your aim, at full damage.' },
  steady: { name: 'Steady Hand', desc: 'Each crack on a foe in a row hits 20% harder than the last, up to ten. A miss resets it.', merged: 'Each crack on a foe in a row hits 20% harder than the last, up to ten. A miss only halves it.' },
  yarn: { name: 'Long Yarn', desc: 'Your hat is 35% longer, and cracks hit 25% harder.', merged: 'Your hat is 35% longer, cracks hit 25% harder, and they shove foes far away.', apply: (p) => { p.hat.len *= 1.35; } },
  heavy: { name: 'Heavy Pom', desc: 'Spinning does double damage. Quick lashes do 30% less.', merged: 'Spinning does double damage and throws foes back. Quick lashes do 30% less.', apply: (p) => { p.hat.pomR += 1.5; } },
  wind: { name: 'Second Wind', desc: 'Kills while you spin speed the hat up, even past full. Getting hurt drops it back.', merged: 'Every hit while you spin speeds the hat up, even past full. Getting hurt drops it back.' },
  finish: { name: 'Big Finish', desc: 'Letting go of a spin hits 20% harder for each hit the spin landed.', merged: 'Letting go hits 20% harder for each hit the spin landed, and explodes.' },
  snowpom: { name: 'Snow Pom', desc: 'Cracks drop a snowball you can bat. Direct hits do 25% less damage.', merged: 'Cracks drop two snowballs you can bat. Direct hits do 25% less damage.' },
  splitter: { name: 'Splitter', desc: 'Anything you bat splits in two.', merged: 'Anything you bat splits in three.' },
  powder: { name: 'Powder Keg', desc: 'Shots you bat explode when they hit.', merged: 'Shots you bat make a huge blast that bats other shots too.' },
  ember: { wool: true, name: 'Ember Wool', desc: 'The pom-pom sets foes alight.', merged: 'The pom-pom sets foes alight, and burning foes explode when they die.' },
  storm: { wool: true, name: 'Storm Wool', desc: 'The pom-pom throws a spark at another foe nearby, or back at the same one.', merged: 'The pom-pom throws a spark that leaps through up to four foes.' },
  venom: { wool: true, name: 'Venom Wool', desc: 'The pom-pom poisons foes. Each hit makes the dose stronger, up to five.', merged: 'The pom-pom poisons foes, up to five doses. When one dies, its poison jumps to those nearby.' },
  frost: { wool: true, name: 'Frost Wool', desc: 'The pom-pom slows foes.', merged: 'The pom-pom slows foes, then freezes them. Frozen foes shatter into shards.' },
};

// One per run, from Krampus.
const CAPS = {
  gambit: { name: 'Opening Gambit', desc: 'The first crack on an unhurt foe does two and a half times the damage.' },
  loose: { name: 'Loose Thread', desc: 'A spare pom-pom tears free and circles you. It swings wider while you spin.' },
  ricochet: { name: 'Ricochet', desc: 'Shots you bat leap from foe to foe until they miss.' },
};

const byName = (table) => Object.keys(table).sort((a, b) => table[a].name.localeCompare(table[b].name));

// Only one wool can be worn at a time. Returns the one that taking this relic would replace.
const replacedBy = (id, player) => RELICS[id].wool && Object.keys(player.relics).find((o) => o !== id && RELICS[o].wool);

// Draws n different relics the player can still use. Offers never favour the player's build,
// except that now and then one becomes a second copy of something they carry.
function rollRelics(n, rng, player, exclude = []) {
  const pool = rng.shuffle(Object.keys(RELICS).filter((id) => player.rank(id) < 2 && !exclude.includes(id)));
  const out = pool.slice(0, n);
  const copies = pool.filter((id) => player.rank(id) === 1);
  if (out.length && copies.length && !out.some((id) => copies.includes(id)) && rng.chance(0.4)) out[rng.int(0, out.length - 1)] = copies[0];
  return out;
}

// What has been seen, merged and unlocked, across all runs.
const Found = {
  key: 'whiprechaun-found',
  data: { seen: [], merged: [], caps: [] },
  load() {
    try { Object.assign(this.data, JSON.parse(localStorage.getItem(this.key)) || {}); } catch (e) { /* storage blocked: nothing is remembered */ }
  },
  has(list, id) { return this.data[list].includes(id); },
  add(list, id) {
    if (this.has(list, id)) return;
    this.data[list].push(id);
    try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch (e) { /* as above */ }
  },
};
Found.load();
