'use strict';
// The main menu and its pages. Each page is a list of zones that the mouse, WASD or arrows can pick.

const Menu = {
  page: 'main',

  open(page) { this.page = page; G.pick = 0; dress(Save.data.wear); },
  play() {
    if (!Save.data.tutorial) fadeTo(() => startTutorial()); else fadeTo(() => newRun());
  },
  toTitle() { fadeTo(() => { finishRun(false); leaveTutorial(); G.state = 'title'; G.paused = false; G.mods = new Set(); this.open('main'); }); },

  zones() {
    const out = [], add = (x, y, w, h, o) => out.push({ x, y, w, h, ...o });
    const back = () => add(Math.round(V.W / 2 - 30), V.H - 17, 60, 13, { label: 'Back', act: () => this.open('main'), center: true });
    if (G.state !== 'title') {
      const y = V.H - 20;
      add(Math.round(V.W / 2 - 84), y, 80, 14, { label: 'Go again', act: () => fadeTo(() => newRun()), center: true });
      add(Math.round(V.W / 2 + 4), y, 80, 14, { label: 'Main menu', act: () => this.toTitle(), center: true });
    } else if (this.page === 'main') {
      const on = Save.data.mods.length, y = Math.round(V.H * 0.42), x = Math.max(6, Math.round(V.W / 2 - 160));
      [
        [on ? `Play (x${rewardFor(Save.data.mods).toFixed(2)})` : 'Play', () => this.play()],
        ['Challenges', () => this.open('mods')],
        ['Wardrobe', () => this.open('looks')],
        ['Statistics', () => this.open('stats')],
        ['Record', () => this.open('record')],
        ['Tutorial', () => fadeTo(() => startTutorial())],
      ].forEach(([label, act], i) => add(x, y + i * 15, 84, 14, { label, act }));
    } else if (this.page === 'mods') {
      const x = Math.round(V.W / 2 - 110);
      Object.keys(MODS).forEach((id, i) => add(x, 32 + i * 14, 220, 13, { mod: id, act: () => { Save.toggleMod(id); Sfx.coin(); } }));
      add(Math.round(V.W / 2 - 84), V.H - 18, 80, 14, { label: 'Start run', act: () => this.play(), center: true });
      add(Math.round(V.W / 2 + 4), V.H - 18, 80, 14, { label: 'Back', act: () => this.open('main'), center: true });
    } else if (this.page === 'looks') {
      const cw = Math.min(96, Math.floor((V.W - 12) / 4)), x = Math.round(V.W / 2 - cw * 2);
      Object.keys(SLOTS).forEach((slot, c) => Object.keys(LOOKS[slot]).forEach((id, i) => {
        add(x + c * cw, 42 + i * 13, cw - 2, 12, { slot, id, act: () => this.tryOn(slot, id) });
      }));
      back();
    } else if (this.page === 'stats') back();
    return out;
  },

  tryOn(slot, id) {
    const d = Save.data, l = LOOKS[slot][id];
    if (!Save.owns(slot, id)) {
      if (l.santa || d.coins < l.price) { Sfx.deny(); return; }
      d.coins -= l.price;
      Save.grant(slot, id);
      Sfx.relic();
    } else Sfx.coin();
    d.wear = { ...d.wear, [slot]: id };
    Save.store();
  },

  under(z) { const m = Input.mouse; return m.x >= z.x && m.x < z.x + z.w && m.y >= z.y && m.y < z.y + z.h; },

  step() {
    if (G.fadeTo) return;
    const dy = (Input.hit('ArrowDown', 'KeyS') ? 1 : 0) - (Input.hit('ArrowUp', 'KeyW') ? 1 : 0);
    const dx = (Input.hit('ArrowRight', 'KeyD') ? 1 : 0) - (Input.hit('ArrowLeft', 'KeyA') ? 1 : 0);
    if (dx || dy) Input.aimMode = 'keys';
    if (G.state === 'title' && this.page !== 'main' && Input.hit('Escape')) { this.open('main'); return; }
    if (G.state === 'title' && this.page === 'record') {
      G.pick += dy;
      if (Input.hit('Enter', 'Mouse0', 'Space')) this.open('main');
      return;
    }
    const zones = this.zones();
    G.pick = clamp(G.pick, 0, zones.length - 1);
    const cur = zones[G.pick], over = Input.aimMode === 'mouse' ? zones.findIndex((z) => this.under(z)) : -1;
    if (over >= 0) G.pick = over;
    else if (dx || dy) {
      // The nearest zone in the direction pressed.
      let best = 1e9;
      zones.forEach((z, i) => {
        const ox = z.x + z.w / 2 - cur.x - cur.w / 2, oy = z.y + z.h / 2 - cur.y - cur.h / 2;
        const along = ox * dx + oy * dy, across = Math.abs(dx ? oy : ox);
        if (along > 2 && along + across * 3 < best) { best = along + across * 3; G.pick = i; }
      });
    }
    if (Input.hit('Enter', 'Space') || (Input.hit('Mouse0') && over >= 0)) zones[G.pick].act();
  },

  // ---------- drawing ----------
  button(g, z, i) {
    const on = i === G.pick;
    rect(g, z.x, z.y, z.w, z.h, on ? '#ffd84a' : '#1a1423');
    rect(g, z.x + 1, z.y + 1, z.w - 2, z.h - 2, on ? '#4a3148' : '#2a1f3a');
    drawText(g, z.label, z.center ? z.x + z.w / 2 : z.x + 7, z.y + 3, on ? '#ffd84a' : '#fdf6ec', { align: z.center ? 'center' : 'left' });
  },
  coins(g) {
    const n = String(Save.data.coins), x = V.W - 10 - textWidth(n);
    g.drawImage(SPR.coin[0].c, x - 14, 5);
    drawText(g, n, x, 7, '#ffd84a');
  },
  backdrop(g, title) {
    g.globalAlpha = 0.94; rect(g, 0, 0, V.W, V.H, '#120c1c'); g.globalAlpha = 1;
    drawText(g, title, V.W / 2, 8, '#ffd84a', { align: 'center', scale: 2 });
  },

  draw(g) {
    const zones = this.zones();
    G.pick = this.page === 'record' ? G.pick : clamp(G.pick, 0, Math.max(0, zones.length - 1));
    if (this.page === 'main') {
      zones.forEach((z, i) => this.button(g, z, i));
      const s = Save.data.stats;
      drawText(g, s.runs || s.floor ? `Best score ${s.score}   Wins ${s.wins}   Deepest floor ${s.floor}` : 'W/S or the mouse to choose, Enter or click to pick', V.W / 2, V.H - 12, '#fdf6ec', { align: 'center' });
      drawText(g, 'v' + VERSION, 6, 7, '#8a8ea8');
      this.coins(g);
      return;
    }
    if (this.page === 'record') { drawRecord(g); return; }
    this.backdrop(g, { mods: 'CHALLENGES', looks: 'WARDROBE', stats: 'STATISTICS' }[this.page]);
    if (this.page !== 'stats') this.coins(g);
    this[this.page](g, zones);
    zones.forEach((z, i) => { if (z.label) this.button(g, z, i); });
  },

  mods(g, zones) {
    const on = Save.data.mods;
    zones.forEach((z, i) => {
      if (!z.mod) return;
      const m = MODS[z.mod], set = on.includes(z.mod);
      if (i === G.pick) rect(g, z.x, z.y, z.w, z.h, '#4a3148');
      rect(g, z.x + 4, z.y + 2, 9, 9, '#8a8ea8'); rect(g, z.x + 5, z.y + 3, 7, 7, '#1a1423');
      if (set) rect(g, z.x + 6, z.y + 4, 5, 5, '#8fdc5c');
      drawText(g, m.name, z.x + 20, z.y + 3, set ? '#ffd84a' : '#fdf6ec');
      drawText(g, `+${Math.round(m.plus * 100)}%`, z.x + z.w - 5, z.y + 3, set ? '#8fdc5c' : '#8a8ea8', { align: 'right' });
    });
    const y = 40 + Object.keys(MODS).length * 14, m = MODS[zones[G.pick].mod];
    const lines = wrapText(m ? m.desc : 'Harder runs earn more. Pick as many as you dare.', 260);
    lines.forEach((l, i) => drawText(g, l, V.W / 2, y - 3 + i * 10, '#c9d3e8', { align: 'center' }));
    drawText(g, `Coins and score x${rewardFor(on).toFixed(2)}`, V.W / 2, y + 19, on.length ? '#8fdc5c' : '#8a8ea8', { align: 'center' });
  },

  looks(g, zones) {
    const d = Save.data, z = zones[G.pick], l = z.slot && LOOKS[z.slot][z.id];
    dress(l ? { ...d.wear, [z.slot]: z.id } : d.wear);
    Demo.draw(g, V.W / 2, V.H - 36, V.H > 212 ? 2 : 1);
    Object.keys(SLOTS).forEach((slot) => { const first = zones.find((o) => o.slot === slot); drawText(g, SLOTS[slot], first.x + 4, 30, '#c9d3e8'); });
    zones.forEach((o, i) => {
      if (!o.slot) return;
      const k = LOOKS[o.slot][o.id], own = Save.owns(o.slot, o.id), worn = d.wear[o.slot] === o.id;
      if (i === G.pick) rect(g, o.x, o.y, o.w, o.h, '#4a3148');
      const cols = o.slot === 'hat' ? k.c.map((c) => c[0]) : k.c;
      rect(g, o.x + 3, o.y + 2, 8, 8, OUTLINE);
      for (let q = 0; q < 6; q++) rect(g, o.x + 4 + q, o.y + 3, 1, 6, cols[Math.floor((q * cols.length) / 6)]);
      drawText(g, k.name, o.x + 15, o.y + 2, worn ? '#ffd84a' : own ? '#fdf6ec' : '#8a8ea8');
      if (worn) rect(g, o.x + o.w - 6, o.y + 4, 3, 3, '#ffd84a');
    });
    if (!l) return;
    const own = Save.owns(z.slot, z.id), poor = d.coins < l.price;
    const note = own ? (d.wear[z.slot] === z.id ? 'Wearing it' : 'Yours. Pick to wear') : l.santa ? 'Beat Santa to find this' : `${l.price} coins${poor ? ', not enough yet' : '. Pick to buy'}`;
    drawText(g, note, V.W / 2, V.H - 29, own ? '#8fdc5c' : l.santa || poor ? '#ff7a66' : '#ffd84a', { align: 'center' });
  },

  stats(g) {
    const s = Save.data.stats, dash = '-';
    const rows = [
      ['Best score', s.score || dash], ['Fastest win', s.time ? clock(s.time) : dash], ['Deepest floor', s.floor || dash],
      ['Runs', s.runs], ['Wins', s.wins], ['Hardest win', s.hardest ? `x${s.hardest.toFixed(2)}` : dash],
      ['Krampus beaten', s.krampus], ['Foes whipped', s.kills], ['Cracks landed', s.cracks],
      ['Coins earned', s.gold], ['Time played', clock(s.played)], ['Looks owned', `${Save.data.owned.length} of ${Object.values(LOOKS).flatMap((t) => Object.values(t)).filter((l) => l.price || l.santa).length}`],
    ];
    const x = Math.max(6, Math.round(V.W / 2 - 160));
    rows.forEach(([k, v], i) => {
      drawText(g, k, x, 32 + i * 11, '#c9d3e8');
      drawText(g, String(v), x + 150, 32 + i * 11, '#ffd84a', { align: 'right' });
    });
    const fav = (table, n) => Object.keys(s.taken).filter((id) => table[id]).sort((a, b) => s.taken[b] - s.taken[a]).slice(0, n);
    const x2 = Math.round(V.W / 2 + 14), top = fav(RELICS, 5), cap = fav(CAPS, 1);
    drawText(g, 'Favourite relics', x2, 32, '#8fdc5c');
    if (!top.length) drawText(g, 'Take some and see', x2, 46, '#8a8ea8');
    top.forEach((id, i) => {
      g.drawImage(SPR.icon[id].c, x2, 43 + i * 15);
      drawText(g, RELICS[id].name, x2 + 17, 46 + i * 15);
      drawText(g, 'x' + s.taken[id], x2 + 146, 46 + i * 15, '#ffd84a', { align: 'right' });
    });
    if (!cap.length) return;
    drawText(g, 'Favourite gift', x2, 124, '#8fdc5c');
    capIcon(g, cap[0], x2 + 3, 138);
    drawText(g, CAPS[cap[0]].name, x2 + 22, 141);
  },
};

// ---------- tutorial ----------
// A short row of rooms. Each step waits until the player has done the thing it teaches.
const LESSONS = {
  1: [{ need: 3, on: 'crack', foes: ['dummy', 'dummy'], text: ['Click, or press an arrow key, to whip.', 'The very tip CRACKS for the most damage.', 'The brackets show where it lands.'] }],
  2: [
    { need: 1, on: 'big', foes: ['dummy'], text: ['Hold to whirl the hat, then let go.', 'Crack the dummy with a full wind-up:', 'the pom-pom flashes gold when it is ready.'] },
    { need: 1, on: 'bat', foes: ['snowman'], text: ['Hit things thrown at you to bat them back.', 'Bat one of the snowman\'s snowballs.', 'Burning projectiles cannot be batted. Dodge those.'] },
  ],
  3: [
    { need: 1, on: 'relic', relic: 'steady', text: ['Relics change how you fight.', 'A second copy merges with the first.', 'Look for ones that work well together.', 'Walk up to it and press E.'] },
    { need: 1, on: 'clear', foes: ['ginger', 'ginger'], text: ['Now for the real thing.', 'Keep your distance and use the tip.', 'Dash with Space or Shift to get out of trouble.'] },
  ],
};

function startTutorial() {
  newRun();
  G.tutorial = true;
  G.mods = new Set();
  G.player = new Player();
  G.lesson = null;
  startFloor(0);
}
// Leaving early counts as done: whoever skips it once does not want it again.
function leaveTutorial() {
  if (!G.tutorial) return;
  G.tutorial = false; G.lesson = null;
  Save.data.tutorial = true;
  Save.store();
}
function startLesson(room) {
  const steps = LESSONS[room.gx], n = G.lesson && G.lesson.room === room ? G.lesson.n + 1 : 0, s = steps[n];
  for (const e of G.enemies) if (!e.dead) killEnemy(e);
  G.shots = [];
  G.lesson = { room, n, step: s, count: 0, t: 0 };
  if (s.foes) spawnWave(room, s.foes);
  if (s.relic) G.items.push({ kind: 'relic', id: s.relic, x: room.cx * TILE + 16, y: room.cy * TILE + 18, price: 0, stand: true, t: 0 });
}
// The game reports what happened; the lesson counts what it is waiting for.
function learn(what) {
  const l = G.lesson;
  if (l && l.step.on === what && l.count < l.step.need) { l.count++; if (l.count === l.step.need) Sfx.charged(); }
}
function updateLesson(dt) {
  const l = G.lesson;
  if (!l || !l.room.locked) return;
  if (l.step.on === 'clear' && !G.enemies.some((e) => !e.dead)) learn('clear');
  if (l.count < l.step.need) {
    // Killing the foe a step needs must not leave the player stuck, so another one comes.
    if (l.step.foes && !G.enemies.some((e) => !e.dead)) spawnWave(l.room, l.step.foes);
    return;
  }
  l.t += dt;
  if (l.t < 0.9) return;
  if (l.n + 1 < LESSONS[l.room.gx].length) startLesson(l.room);
  else {
    for (const e of G.enemies) if (!e.dead) killEnemy(e);
    openRoom(l.room);
  }
}
function drawLesson(g) {
  const p = G.player, l = G.lesson;
  let text = ['WASD to move. Space or Shift to dash.', 'You cannot be hurt in the middle of a dash.', 'Head right when you are ready.'], goal = '';
  if (l && l.room.locked) { text = l.step.text; goal = l.count >= l.step.need ? 'Well done!' : l.step.need > 1 ? `${l.count} of ${l.step.need}` : ''; } else if (l) {
    text = l.room.gx === 3 ? ['That is all you need.', 'Jump into the pot of gold with E', 'to start your first run.'] : ['The way is open. Keep going right.'];
  }
  const w = Math.max(...text.map(textWidth)) + 16, h = 12 + text.length * 11, x = Math.round((V.W - w) / 2);
  panel(g, x, 22, w, h);
  text.forEach((t, i) => drawText(g, t, V.W / 2, 28 + i * 11, '#fdf6ec', { align: 'center', outline: false }));
  if (goal) drawText(g, goal, V.W / 2, 26 + h, '#8fdc5c', { align: 'center' });
  if (!p.has('steady')) drawText(g, 'Esc, then Q: skip the tutorial', V.W / 2, V.H - 12, '#8a8ea8', { align: 'center' });
}
