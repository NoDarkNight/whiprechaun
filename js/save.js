'use strict';
// What lasts between runs: coins, looks, statistics and the chosen challenges.

// Shown on the main menu. Raise it with every release.
const VERSION = '1.0.0';

// Looks change nothing but appearance. price is in coins; santa means only Santa drops it.
// A hat lists one or more [main, dark, shine] sets, repeated along its length in bands.
const LOOKS = {
  hat: {
    red: { name: 'Classic', c: [['#d8323c', '#9c1f3a', '#ff7a66']] },
    emerald: { name: 'Emerald', price: 300, c: [['#3fae4a', '#1f7a45', '#b6f06a']] },
    navy: { name: 'Midnight', price: 300, c: [['#3a56a8', '#24346e', '#8fb0f0']] },
    plum: { name: 'Plum', price: 300, c: [['#8a4cae', '#56307a', '#d09af0']] },
    candy: { name: 'Candy Cane', price: 1000, bands: 12, c: [['#d8323c', '#9c1f3a', '#ff7a66'], ['#fdf6ec', '#c9d3e8', '#ffffff']] },
    gold: { name: 'Golden', santa: true, c: [['#ffd84a', '#d69a24', '#fdf6ec']] },
    rainbow: { name: 'Rainbow', santa: true, bands: 12, c: [['#d8323c', '#9c1f3a', '#ff7a66'], ['#f08a24', '#b8541c', '#ffd84a'], ['#ffd84a', '#d69a24', '#fdf6ec'], ['#3fae4a', '#1f7a45', '#8fdc5c'], ['#2f7fd0', '#24508c', '#6fd3f2'], ['#8a4cae', '#56307a', '#e078b8']] },
  },
  pom: {
    snow: { name: 'Snow', c: ['#fdf6ec', '#a9b8da'] },
    cherry: { name: 'Cherry', price: 200, c: ['#ff7a66', '#9c1f3a'] },
    coal: { name: 'Coal', price: 200, c: ['#4a4a64', '#1a1423'] },
    bubble: { name: 'Bubblegum', price: 400, c: ['#f7b0d8', '#c050a0'] },
    aurora: { name: 'Aurora', santa: true, c: ['#9af0d0', '#5a4cc0'] },
    bauble: { name: 'Bauble', santa: true, c: ['#ffd84a', '#d8323c'] },
  },
  suit: {
    green: { name: 'Clover', c: ['#3fae4a', '#1f7a45'] },
    blue: { name: 'Sailor', price: 250, c: ['#2f7fd0', '#24508c'] },
    purple: { name: 'Wizard', price: 250, c: ['#8a4cae', '#56307a'] },
    black: { name: 'Tuxedo', price: 750, c: ['#3a3850', '#201c30'] },
    santa: { name: 'Santa\'s', santa: true, c: ['#d8323c', '#9c1f3a'] },
    ginger: { name: 'Gingerbread', santa: true, c: ['#c98850', '#9a5b34'] },
  },
  beard: {
    ginger: { name: 'Ginger', c: ['#f08a24', '#b8541c'] },
    brown: { name: 'Chestnut', price: 200, c: ['#8a4a2c', '#5a3020'] },
    black: { name: 'Raven', price: 200, c: ['#3a3444', '#241e2c'] },
    white: { name: 'Old Timer', price: 400, c: ['#f0ece6', '#b8bccc'] },
    frost: { name: 'Frostbeard', santa: true, c: ['#6fd3f2', '#2f7fd0'] },
    mint: { name: 'Minty', santa: true, c: ['#8fe8b0', '#3fae7a'] },
  },
};
const SLOTS = { hat: 'Hat', pom: 'Pom-pom', suit: 'Suit', beard: 'Beard' };

// Ways to make a run harder. plus is the extra share of coins and score; not lists what it cannot join.
const MODS = {
  tough: { name: 'Tough Crowd', desc: 'Foes and bosses have 60% more health.', plus: 0.4 },
  double: { name: 'Double Trouble', desc: 'Twice as many foes. Bosses call twice as much help.', plus: 0.8 },
  rush: { name: 'Sugar Rush', desc: 'Everyone moves twice as fast, and dashes cover twice as much ground.', plus: 0.5 },
  leaf: { name: 'Last Leaf', desc: 'You only have one shamrock, but your hat does 5 times as much damage.', plus: 0.5 },
  stubby: { name: 'Stubby Hat', desc: 'Your hat is about half as long, but does double damage.', plus: 0.3, not: 'endless' },
  endless: { name: 'Endless Hat', desc: 'Your hat is nearly twice as long, but does a quarter damage.', plus: 1, not: 'stubby' },
  fire: { name: 'Playing With Fire', desc: 'Foes\' shots and bombs all burn, but you have three dashes.', plus: 0.4 },
};
const mod = (id) => G.mods.has(id);
const rewardFor = (mods) => [...mods].reduce((sum, id) => sum + MODS[id].plus, 1);

const Save = {
  key: 'whiprechaun-save',
  data: {
    coins: 0, owned: [], wear: { hat: 'red', pom: 'snow', suit: 'green', beard: 'ginger' }, mods: [], tutorial: false,
    stats: { runs: 0, wins: 0, score: 0, time: 0, floor: 0, kills: 0, cracks: 0, gold: 0, played: 0, krampus: 0, hardest: 0, taken: {} },
  },
  load() {
    try {
      const old = JSON.parse(localStorage.getItem('whiprechaun-best')), s = JSON.parse(localStorage.getItem(this.key));
      // Players from before the menu existed keep their record and skip the tutorial.
      if (!s && old) { Object.assign(this.data.stats, { wins: old.wins, time: old.time, floor: old.floor, runs: old.wins }); this.data.tutorial = old.floor > 0; }
      if (s) this.data = { ...this.data, ...s, wear: { ...this.data.wear, ...s.wear }, stats: { ...this.data.stats, ...s.stats } };
      this.data.mods = this.data.mods.filter((id) => MODS[id]); // a challenge may have been removed since
    } catch (e) { /* storage blocked or damaged: start afresh */ }
  },
  store() { try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch (e) { /* storage blocked: nothing is kept */ } },

  owns(slot, id) { const l = LOOKS[slot][id]; return (!l.price && !l.santa) || this.data.owned.includes(slot + ':' + id); },
  grant(slot, id) { if (!this.owns(slot, id)) this.data.owned.push(slot + ':' + id); this.store(); },
  // Looks only Santa drops that are still missing.
  santaLeft() {
    return Object.keys(LOOKS).flatMap((slot) => Object.keys(LOOKS[slot]).filter((id) => LOOKS[slot][id].santa && !this.owns(slot, id)).map((id) => ({ slot, id })));
  },
  toggleMod(id) {
    const m = this.data.mods;
    this.data.mods = m.includes(id) ? m.filter((o) => o !== id) : [...m.filter((o) => o !== MODS[id].not), id];
    this.store();
  },
};

// Dresses the leprechaun. The sprites are only redrawn when something changed.
const LOOK = { hat: null, pom: null, worn: '' };
function dress(wear) {
  const key = Object.values(wear).join();
  if (LOOK.worn === key) return;
  LOOK.worn = key;
  LOOK.hat = LOOKS.hat[wear.hat]; LOOK.pom = LOOKS.pom[wear.pom].c;
  const [[R, r]] = LOOK.hat.c, [G, g] = LOOKS.suit[wear.suit].c, [O, o] = LOOKS.beard[wear.beard].c;
  bakeHero({ R, r, G, g, O, o });
}

// Ends the run: works out the score, banks the coins and updates the statistics.
// Every coin found counts, spent or not, so shopping never costs the player later.
function finishRun(won) {
  if (G.ended || G.tutorial) return;
  G.ended = true;
  const p = G.player, s = Save.data.stats, reward = rewardFor(G.mods);
  const base = G.kills * 10 + G.cracks * 2 + (G.floor - 1) * 250 + (won ? 2000 + Math.max(0, 1200 - G.runTime) * 2 : 0);
  const score = Math.round(base * reward), coins = Math.round(p.goldTotal * reward);
  G.result = { score, coins, reward, best: score > s.score };
  s.runs++;
  s.score = Math.max(s.score, score);
  s.floor = Math.max(s.floor, G.floor);
  s.kills += G.kills; s.cracks += G.cracks; s.gold += coins; s.played += G.runTime;
  if (won) { s.wins++; s.time = s.time ? Math.min(s.time, G.runTime) : G.runTime; s.hardest = Math.max(s.hardest, reward); }
  Save.data.coins += coins;
  Save.store();
}

Save.load();
dress(Save.data.wear);
