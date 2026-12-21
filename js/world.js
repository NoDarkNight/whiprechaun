'use strict';
// Game state, collision, damage, projectiles, pickups, and the room-by-room flow.

const G = {
  state: 'title', paused: false, time: 0, runTime: 0, floor: 1, seed: 0,
  map: null, player: null, enemies: [], shots: [], bombs: [], picks: [], items: [], parts: [], floats: [],
  blasts: [], rings: [], herds: [], cam: { x: 0, y: 0 }, view: { x: 0, y: 0 }, shake: 0, stop: 0, slow: 0, flash: 0,
  fade: 0, fadeTo: null, banner: null, toast: null, near: null, kills: 0, cracks: 0, boss: null, flow: null, flowT: 0,
  deadT: 0, pick: 0, mods: new Set(), zaps: [], ended: false, result: null, tutorial: false, lesson: null,
};

// ---------- tiles and movement ----------
const tileAt = (x, y) => G.map.get(Math.floor(x / TILE), Math.floor(y / TILE));
const solidAt = (x, y) => tileAt(x, y) !== FLOOR;
function boxHits(x, y, hw, hh = 3) {
  return solidAt(x - hw, y - hh - 1) || solidAt(x + hw, y - hh - 1) || solidAt(x - hw, y + hh - 2) || solidAt(x + hw, y + hh - 2);
}
// Moves with wall sliding. Returns true if a wall stopped it.
function moveBody(e, dx, dy, hw) {
  let bumped = false;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 4));
  for (let i = 0; i < n; i++) {
    if (!boxHits(e.x + dx / n, e.y, hw)) e.x += dx / n; else bumped = true;
    if (!boxHits(e.x, e.y + dy / n, hw)) e.y += dy / n; else bumped = true;
  }
  return bumped;
}
function clearLine(x0, y0, x1, y1) {
  const n = Math.ceil(hyp(x1 - x0, y1 - y0) / 7);
  for (let i = 1; i < n; i++) if (solidAt(lerp(x0, x1, i / n), lerp(y0, y1, i / n) - 2)) return false;
  return true;
}
// Steps from every nearby tile to the player, so foes can walk round obstacles.
function updateFlow() {
  const m = G.map, p = G.player;
  const flow = new Int16Array(m.W * m.H).fill(-1);
  const s = Math.floor((p.y - 2) / TILE) * m.W + Math.floor(p.x / TILE);
  flow[s] = 0;
  const queue = [s];
  for (let h = 0; h < queue.length; h++) {
    const c = queue[h];
    if (flow[c] > 34) break;
    for (const d of [1, -1, m.W, -m.W]) {
      if (m.tiles[c + d] === FLOOR && flow[c + d] < 0) { flow[c + d] = flow[c] + 1; queue.push(c + d); }
    }
  }
  G.flow = flow;
}
function roomAt(x, y, margin = 0) {
  return G.map.rooms.find((r) => x > r.x * TILE + margin && x < (r.x + r.w) * TILE - margin &&
    y > r.y * TILE + margin && y < (r.y + r.h) * TILE - margin);
}

// ---------- effects ----------
function burst(x, y, colors, n, speed, opt = {}) {
  for (let i = 0; i < n && G.parts.length < 420; i++) {
    const a = opt.dir === undefined ? rand(0, TAU) : opt.dir + rand(-0.6, 0.6);
    const v = rand(0.3, 1) * speed, life = rand(0.5, 1) * (opt.life || 0.45);
    G.parts.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (opt.up || 0), g: opt.g || 0,
      life, max: life, c: pick(colors), s: opt.size || 2,
    });
  }
}
function floatText(x, y, text, color, opt = {}) {
  if (G.floats.length < 50) G.floats.push({ x: x + rand(-4, 4), y, text: String(text), color, t: 0, life: opt.life || 0.6, big: opt.big });
}
function addShake(v) { G.shake = Math.max(G.shake, v); }
function hitStop(t) { G.stop = Math.max(G.stop, t); }
// Crumbs, snow and soot stay on the floor for good.
function splat(x, y, colors, n = 14) {
  const g = G.map.g;
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), d = rand(0, 12);
    const px = Math.round(x + Math.cos(a) * d), py = Math.round(y + Math.sin(a) * d * 0.6);
    if (solidAt(px, py)) continue;
    g.fillStyle = pick(colors);
    g.fillRect(px, py, irand(1, 3), irand(1, 2));
  }
}

// ---------- damage ----------
const midY = (e) => e.y - e.h * 0.45 - e.z - e.lift;

function hitEnemy(e, dmg, ang, kb, kind = 'pom') {
  const dot = kind === 'burn' || kind === 'venom';
  if (e.shield) {
    if (!dot && !(e.clang > G.time)) { e.clang = G.time + 0.3; Sfx.deflect(); burst(e.x, midY(e), ['#6fd3f2', '#fdf6ec'], 6, 90); }
    return false;
  }
  if (e.dead || e.spawn > 0 || e.z > 14) return false;
  if (e.hidden) { e.hidden = false; e.t = 0.2; }
  if (e.frozen > 0) dmg *= 1.25;
  dmg = Math.max(1, Math.round(dmg));
  e.hp -= dmg;
  if (e.gates.length) e.hp = Math.max(e.hp, Math.ceil(e.maxHp * e.gates[0])); // Santa's storms cannot be skipped
  e.flash = 0.09;
  e.squash = 0.14;
  e.kx += (Math.cos(ang) * kb) / e.mass;
  e.ky += (Math.sin(ang) * kb) / e.mass;
  const crack = kind === 'crack';
  const color = crack ? '#ffd84a' : kind === 'burn' ? '#f08a24' : kind === 'venom' ? '#8fdc5c' : kind === 'zap' ? '#fff3b0' : '#fdf6ec';
  floatText(e.x, midY(e) - e.h * 0.6, dmg, color, { big: crack });
  if (!dot) {
    Sfx.thud();
    burst(e.x, midY(e), e.def.bits, crack ? 9 : 4, crack ? 130 : 80, { dir: ang, g: 180, up: 30 });
  }
  if (e.hp <= 0) killEnemy(e);
  return true;
}

function killEnemy(e) {
  if (e.dead) return;
  e.dead = true;
  G.kills++;
  Sfx.kill();
  const boss = e.def.boss, p = G.player;
  burst(e.x, midY(e), e.def.bits, boss ? 90 : 18, boss ? 220 : 130, { g: 260, up: 60, life: 0.8, size: boss ? 3 : 2 });
  splat(e.x, e.y, e.def.bits, boss ? 70 : 14);
  if (e.id === 'krampus') Save.data.stats.krampus++;
  if (boss) {
    for (const o of G.enemies) if (!o.dead) { o.gold = 0; killEnemy(o); }
    G.shots.length = 0; G.bombs.length = 0; G.herds.length = 0;
    G.boss = null; G.slow = 1.4;
    addShake(10); Sfx.boom(); Sfx.roar();
  } else {
    addShake(1.5);
    if (p.hat.mode === 'spin' && p.has('wind')) p.hat.vigor += 0.4;
    if (e.burn > 0 && p.rank('ember') === 2) G.blasts.push({ x: e.x, y: midY(e), r: 34, dmg: p.dmg * 1.2, t: 0.08 });
    if (e.venom > 0 && p.rank('venom') === 2) {
      for (const o of G.enemies) {
        if (o.dead || o.hidden || o.spawn > 0 || hyp(o.x - e.x, o.y - e.y) > 60) continue;
        o.venom = 4; o.dose = Math.max(o.dose, e.dose);
        G.zaps.push({ x0: e.x, y0: midY(e), x1: o.x, y1: midY(o), t: 0, life: 0.2, c: '#8fdc5c' });
      }
      burst(e.x, midY(e), ['#8fdc5c', '#3fae4a'], 14, 90);
    }
    if (e.frozen > 0) {
      Sfx.bell();
      for (let i = 0; i < 5; i++) shoot('shard', e.x, midY(e), (i / 5) * TAU + e.seed, 75, { neutral: true, dmg: p.dmg * 0.5, life: 1.4 });
    }
  }
  dropCoins(e.x, e.y, e.gold);
  if (Math.random() < 0.02) G.picks.push(makePick('heart', e.x, e.y));
}

function hurtPlayer(dmg, x, y) {
  const p = G.player;
  if (p.inv > 0 || p.dashT > 0 || p.hp <= 0 || G.state !== 'play' || G.fadeTo) return;
  p.hp = Math.max(G.tutorial ? 1 : 0, p.hp - dmg);
  p.inv = 1.1;
  if (p.has('wind')) p.hat.vigor = Math.min(p.hat.vigor, 1); // Second Wind's speed is lost when hurt
  const a = Math.atan2(p.y - 8 - y, p.x - x);
  p.kx = Math.cos(a) * 190; p.ky = Math.sin(a) * 190;
  G.flash = 0.25;
  addShake(6); hitStop(0.09); Sfx.hurt();
  burst(p.x, p.y - 8, ['#3fae4a', '#8fdc5c', '#d8323c'], 12, 120, { g: 200, up: 40 });
  if (p.hp <= 0) {
    G.state = 'dead'; G.deadT = 0; G.pick = 0; G.slow = 1.2;
    // The fight ends with him: everything in the air puffs away, and foes stand still from here on.
    for (const q of [...G.shots, ...G.bombs, ...G.herds]) burst(q.x, q.y - (q.z || 0), SNOW, 4, 50, { up: 15 });
    G.shots.length = 0; G.bombs.length = 0; G.herds.length = 0; G.blasts.length = 0;
    p.hat.mode = 'idle'; p.hat.charge = 0;
    Music.play(null);
    finishRun(false);
  }
}

function explode(x, y, r, friendly) {
  Sfx.boom(); addShake(4);
  G.rings.push({ x, y, r: 4, to: r, t: 0, life: 0.22, c: friendly ? '#8fdc5c' : '#ffd84a' });
  burst(x, y, ['#ffd84a', '#f08a24', '#d8323c', '#fdf6ec'], 24, 170, { life: 0.4, size: 3 });
  splat(x, y, ['#2e2440', '#1a1423'], 20);
  const p = G.player;
  if (!friendly && hyp(p.x - x, (p.y - y) * 1.2) < r + 3) hurtPlayer(1, x, y);
  for (const e of G.enemies) {
    if (!e.dead && e.z < 14 && hyp(e.x - x, (e.y - y) * 1.2) < r + e.r) {
      hitEnemy(e, friendly ? p.dmg * 3 : 12, Math.atan2(e.y - y, e.x - x), 160, friendly ? 'crack' : 'pom');
    }
  }
  for (const c of G.map.props) if (c.kind === 'crate' && hyp(c.x - x, c.y - y) < r + 4) breakCrate(c);
}

// ---------- shots and bombs ----------
// In the Playing With Fire challenge everything foes shoot or lob burns.
function shoot(kind, x, y, ang, speed, opt = {}) {
  if (mod('fire') && !opt.neutral) { kind = 'ember'; opt = { ...opt, hot: true }; }
  G.shots.push({
    kind, x, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, r: opt.r || 3, dmg: opt.dmg || 1,
    friendly: false, hot: !!opt.hot, neutral: !!opt.neutral, fresh: opt.neutral ? 0.12 : 0, leaps: 0, life: opt.life || 3.2, hit: new Set(),
  });
}
// A snowball left lying where a crack landed, waiting to be batted.
function dropBall(x, y) {
  if (solidAt(x, y + 6)) return;
  const old = G.shots.filter((s) => s.kind === 'ball' && s.neutral);
  if (old.length >= 6) old[0].life = 0;
  shoot('ball', x, y, 0, 0, { neutral: true, r: 4, life: 8 });
  G.shots[G.shots.length - 1].fresh = 0.2;
}

// Bends a batted shot towards a foe close to its path.
function bestAngle(x, y, ang, spread = 0.45) {
  let best = ang, score = 1e9;
  for (const e of G.enemies) {
    if (e.dead || e.hidden || e.spawn > 0) continue;
    const a = Math.atan2(midY(e) - y, e.x - x), off = Math.abs(angDiff(ang, a)), d = hyp(e.x - x, midY(e) - y);
    if (off < spread && d < 220 && d + off * 80 < score) { score = d + off * 80; best = a; }
  }
  return best;
}
function batShot(q, ang) {
  const p = G.player, n = p.has('splitter') ? p.rank('splitter') + 1 : 1;
  const v = Math.max(230, hyp(q.vx, q.vy) * 1.6), aim = bestAngle(q.x, q.y, ang);
  for (let i = 0; i < n; i++) {
    const a = aim + (i - (n - 1) / 2) * 0.3, s = i ? { ...q } : q;
    Object.assign(s, {
      friendly: true, neutral: false, vx: Math.cos(a) * v, vy: Math.sin(a) * v, dmg: p.dmg * (n > 1 ? 1.1 : 1.5),
      life: 1.6, hit: new Set(), leaps: p.cap === 'ricochet' ? 12 : 0,
    });
    if (i) G.shots.push(s);
  }
}
function batBomb(b, ang) {
  const p = G.player, n = p.has('splitter') ? p.rank('splitter') + 1 : 1, { x, y } = b;
  for (let i = 0; i < n; i++) {
    const a = ang + (i - (n - 1) / 2) * 0.5, s = i ? { ...b } : b;
    Object.assign(s, { friendly: true, x0: x, y0: y, x1: x + Math.cos(a) * 110, y1: y + Math.sin(a) * 110, t: 0, dur: 0.42 });
    if (i) G.bombs.push(s);
  }
}

// Blasts the player causes. They only hurt foes, and run a moment late so chains ripple outwards.
function updateBlasts(dt) {
  const due = [];
  G.blasts = G.blasts.filter((b) => (b.t -= dt) > 0 || !due.push(b));
  for (const b of due) {
    Sfx.boom(); addShake(3);
    G.rings.push({ x: b.x, y: b.y, r: 4, to: b.r, t: 0, life: 0.22, c: '#ffd84a' });
    burst(b.x, b.y, ['#ffd84a', '#f08a24', '#fdf6ec'], 14, 150, { life: 0.35 });
    for (const e of G.enemies) if (!e.dead && !e.hidden && hyp(e.x - b.x, midY(e) - b.y) < b.r + e.r) hitEnemy(e, b.dmg, Math.atan2(midY(e) - b.y, e.x - b.x), 120, 'blast');
    for (const c of G.map.props) if (c.kind === 'crate' && hyp(c.x - b.x, c.y - 5 - b.y) < b.r) breakCrate(c);
    if (b.bats) for (const q of G.shots) if (!q.friendly && !q.hot && hyp(q.x - b.x, q.y - b.y) < b.r + 6) batShot(q, Math.atan2(q.y - b.y, q.x - b.x));
  }
}

function lob(x, y, tx, ty, dur, hot = false) {
  G.bombs.push({ x0: x, y0: y, x1: tx, y1: ty, x, y, z: 0, t: 0, dur, hot: hot || mod('fire'), friendly: false });
}

const RAINBOW = ['#d8323c', '#f08a24', '#ffd84a', '#3fae4a', '#6fd3f2', '#e078b8'];
const SHOT_BITS = { coal: ['#4a4a64', '#8a8ea8'], ember: ['#f08a24', '#ffd84a', '#d8323c'], note: ['#ffd84a', '#d8323c'] };

// What a batted shot does after hitting a foe: explode, leap on, or stop.
function strike(s, e) {
  const p = G.player, keg = p.rank('powder');
  if (keg) G.blasts.push({ x: s.x, y: s.y, r: keg === 2 ? 42 : 26, dmg: p.dmg * (keg === 2 ? 1.2 : 0.9), t: 0, bats: keg === 2 });
  let next = null, best = 150;
  if (s.leaps > 0) {
    for (const o of G.enemies) {
      const d = hyp(o.x - s.x, midY(o) - s.y);
      if (o !== e && !o.dead && !o.hidden && o.spawn <= 0 && d < best) { best = d; next = o; }
    }
  }
  if (!next) { s.life = 0; return; }
  const a = Math.atan2(midY(next) - s.y, next.x - s.x), v = hyp(s.vx, s.vy);
  Object.assign(s, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, leaps: s.leaps - 1, dmg: s.dmg * 0.92, hit: new Set([e]) });
  Sfx.deflect();
}

function updateShots(dt) {
  const p = G.player;
  for (const s of G.shots) {
    s.life -= dt;
    s.fresh -= dt;
    s.x += s.vx * dt; s.y += s.vy * dt;
    if (solidAt(s.x, s.y + 6)) s.life = 0;
    if (s.hot && Math.random() < 0.5) burst(s.x, s.y - 1, ['#f08a24', '#ffd84a', '#d8323c'], 1, 12, { up: 24, life: 0.3 });
    if (s.friendly) {
      burst(s.x, s.y, ['#fdf6ec', '#8fdc5c'], 1, 14, { life: 0.35 });
      for (const e of G.enemies) {
        if (e.dead || s.hit.has(e) || hyp(e.x - s.x, midY(e) - s.y) > e.r + s.r + 2) continue;
        s.hit.add(e);
        if (hitEnemy(e, s.dmg, Math.atan2(s.vy, s.vx), 90, 'shot')) { strike(s, e); break; }
      }
      for (const c of G.map.props) if (c.kind === 'crate' && hyp(c.x - s.x, c.y - 5 - s.y) < 9) breakCrate(c);
    } else if (s.neutral) {
      // Shards cut foes they pass through. Snowballs just wait.
      if (s.kind === 'shard') {
        for (const e of G.enemies) {
          if (e.dead || s.fresh > 0 || s.hit.has(e) || hyp(e.x - s.x, midY(e) - s.y) > e.r + s.r) continue;
          s.hit.add(e);
          hitEnemy(e, s.dmg, Math.atan2(s.vy, s.vx), 30, 'shot');
        }
      }
    } else if (hyp(p.x - s.x, p.y - 8 - s.y) < s.r + 3.5 && p.dashT <= 0 && p.inv <= 0) {
      hurtPlayer(s.dmg, s.x, s.y);
      s.life = 0;
    }
    if (s.life <= 0) burst(s.x, s.y, SHOT_BITS[s.kind] || ['#fdf6ec', '#c9d3e8', '#6fd3f2'], 6, 60, { g: 120 });
  }
  G.shots = G.shots.filter((s) => s.life > 0);

  for (const b of G.bombs) {
    b.t += dt;
    const u = clamp(b.t / b.dur, 0, 1);
    b.x = lerp(b.x0, b.x1, u); b.y = lerp(b.y0, b.y1, u);
    b.z = Math.sin(u * Math.PI) * 34;
    let boom = u >= 1;
    if (b.friendly && u > 0.15) {
      for (const e of G.enemies) if (!e.dead && !e.hidden && e.spawn <= 0 && hyp(e.x - b.x, e.y - b.y) < e.r + 5) boom = true;
    }
    if (boom) { b.dead = true; explode(b.x, b.y, 24, b.friendly); }
  }
  G.bombs = G.bombs.filter((b) => !b.dead);

  // Santa's reindeer: a warning lane, then the charge.
  for (const h of G.herds) {
    h.t -= dt;
    if (h.t > 0) continue;
    h.x += h.dir * 330 * dt;
    if (Math.random() < 0.6) burst(h.x - h.dir * 10, h.y, ['#fdf6ec', '#c9d3e8'], 1, 40, { up: 10 });
    if (Math.abs(p.x - h.x) < 13 && Math.abs(p.y - h.y) < 9) hurtPlayer(1, h.x, h.y);
    if (h.dir > 0 ? h.x > h.x1 : h.x < h.x1) h.dead = true;
  }
  G.herds = G.herds.filter((h) => !h.dead);
}

// ---------- pickups, crates, items ----------
function makePick(kind, x, y, value = 1) {
  const a = rand(0, TAU), v = rand(20, 75);
  return { kind, x, y, z: 4, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7, vz: rand(60, 130), t: 0, value, grab: false };
}
function dropCoins(x, y, n) {
  while (n > 0) {
    const v = n >= 12 ? 5 : 1;
    G.picks.push(makePick('coin', x, y, v));
    n -= v;
  }
}
function updatePicks(dt) {
  const p = G.player;
  for (const k of G.picks) {
    k.t += dt;
    const d = hyp(p.x - k.x, p.y - 4 - k.y) || 1;
    const want = k.kind === 'coin' || p.hp < p.maxHp;
    if (want && k.t > 0.35 && (k.grab || d < (k.kind === 'coin' ? p.magnet : 20))) {
      const v = k.grab ? 330 : 190;
      k.x += ((p.x - k.x) / d) * Math.min(d, v * dt);
      k.y += ((p.y - 4 - k.y) / d) * Math.min(d, v * dt);
      k.z = Math.max(0, k.z - 60 * dt);
      if (d < 9) {
        k.dead = true;
        if (k.kind === 'heart') p.heal(2);
        else {
          p.gold += k.value; p.goldTotal += k.value;
          Sfx.coin();
          burst(p.x, p.y - 12, ['#ffd84a', '#fdf6ec'], 3, 50);
        }
      }
      continue;
    }
    k.vz -= 420 * dt;
    k.z += k.vz * dt;
    if (k.z < 0) { k.z = 0; k.vz = Math.abs(k.vz) > 40 ? -k.vz * 0.45 : 0; k.vx *= 0.6; k.vy *= 0.6; }
    if (k.z === 0 && k.vz === 0) { k.vx *= 0.8; k.vy *= 0.8; }
    if (!solidAt(k.x + k.vx * dt, k.y)) k.x += k.vx * dt; else k.vx *= -0.5;
    if (!solidAt(k.x, k.y + k.vy * dt)) k.y += k.vy * dt; else k.vy *= -0.5;
  }
  G.picks = G.picks.filter((k) => !k.dead);
}

function breakCrate(c) {
  if (c.dead) return;
  c.dead = true;
  Sfx.kill();
  const cols = c.barrel ? ['#9a5b34', '#6a3a28', '#8a8ea8'] : ['#d8323c', '#ffd84a', '#fdf6ec', '#3fae4a', '#2f7fd0'];
  burst(c.x, c.y - 6, cols, 14, 110, { g: 260, up: 50, life: 0.6 });
  splat(c.x, c.y, cols, 8);
  if (Math.random() < 0.4) dropCoins(c.x, c.y, irand(1, 2));
  else if (Math.random() < 0.1) G.picks.push(makePick('heart', c.x, c.y));
}

const relicPrice = () => 45 + G.floor * 6;
const PURSE = 15;

function useItem(it) {
  const p = G.player;
  const refuse = (msg, color) => { Sfx.deny(); floatText(it.x, it.y - 26, msg, color, { life: 1 }); };
  if (it.kind === 'portal') {
    Sfx.relic();
    if (G.tutorial) fadeTo(() => { leaveTutorial(); newRun(); });
    else if (it.home) fadeTo(goHome); else fadeTo(() => startFloor(G.floor + 1));
    return;
  }
  if (it.kind === 'look') {
    const l = LOOKS[it.slot][it.look];
    G.toast = { icon: 'present', name: `${l.name} ${SLOTS[it.slot].toLowerCase()}`, desc: 'Put it on in the Wardrobe, on the main menu.', t: 0, life: 4 };
    Sfx.relic();
    burst(it.x, it.y - 8, ['#ffd84a', '#fdf6ec', '#d8323c'], 24, 130, { g: 120, up: 30, life: 0.7 });
    G.items = G.items.filter((o) => o !== it);
    return;
  }
  if (it.trial && !it.trial.cleared) { lockRoom(it.trial); return; }
  if (it.price > p.gold) return refuse('Not enough gold', '#ff7a66');
  if (it.kind === 'brew') {
    if (p.hp >= p.maxHp) return refuse('Already full', '#8fdc5c');
    p.gold -= it.price;
    p.heal(4);
    it.dead = true;
  } else {
    p.gold -= it.price;
    if (it.kind === 'relic') p.take(it.id);
    else if (it.kind === 'cap') p.takeCap(it.id);
    else dropCoins(it.x, it.y, PURSE);
    it.dead = true;
    burst(it.x, it.y - 14, ['#ffd84a', '#8fdc5c', '#fdf6ec'], 24, 130, { g: 120, up: 30, life: 0.7 });
    // A choice of three: the other two vanish.
    for (const o of G.items) {
      if (!it.group || o === it || o.group !== it.group) continue;
      o.dead = true;
      burst(o.x, o.y - 14, ['#8a8ea8', '#fdf6ec'], 12, 70);
    }
  }
  G.items = G.items.filter((i) => !i.dead);
}

// Lays out a choice: taking one makes the rest vanish.
function offer(x, y, group, list, gap = 40) {
  list.forEach((o, i) => {
    G.items.push({ ...o, x: x + (i - (list.length - 1) / 2) * gap, y, price: 0, group, stand: true, t: i });
  });
}
const asRelics = (ids) => ids.map((id) => ({ kind: 'relic', id }));

// Krampus's sack: every capstone already unlocked, plus two new ones.
function sackOffer() {
  const all = G.rng.shuffle(Object.keys(CAPS));
  const fresh = all.filter((id) => !Found.has('caps', id)).slice(0, 2);
  return byName(CAPS).filter((id) => Found.has('caps', id) || fresh.includes(id)).map((id) => ({ kind: 'cap', id }));
}

// A relic on offer may have been merged in the meantime. If so it turns into another.
function refreshItem(it) {
  if (it.kind !== 'relic' || G.player.rank(it.id) < 2) return;
  const [id] = rollRelics(1, G.rng, G.player, G.items.map((o) => o.id));
  if (id) it.id = id; else { it.kind = 'purse'; it.price = 0; }
}

// ---------- rooms ----------
const SPAWN = {
  1: { budget: 6, pool: ['ginger', 'ginger', 'bat', 'snowman'] },
  2: { budget: 9, pool: ['ginger', 'bat', 'snowman', 'nut', 'elf'] },
  4: { budget: 16, pool: ['ginger', 'bat', 'elf', 'nut', 'iceman', 'wisp'] },
  5: { budget: 21, pool: ['bat', 'ginger', 'elf', 'nut', 'iceman', 'wisp', 'nut'] },
};

function makeWave(budget, pool) {
  const out = [];
  for (let guard = 0; budget > 0 && guard < 60; guard++) {
    const id = G.rng.pick(pool);
    if (FOES[id].cost > budget) continue;
    out.push(id);
    budget -= FOES[id].cost;
  }
  return out;
}

function spawnWave(room, ids) {
  if (mod('double')) ids = [...ids, ...ids];
  updateFlow();
  const p = G.player, spots = [];
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      const wx = x * TILE + 8, wy = y * TILE + 10;
      if (G.flow[y * G.map.W + x] >= 0 && hyp(wx - p.x, wy - p.y) > 72) spots.push([wx, wy]);
    }
  }
  for (const id of ids) {
    const s = spots.length ? spots.splice(irand(0, spots.length - 1), 1)[0] : [room.cx * TILE, room.cy * TILE];
    G.enemies.push(makeFoe(id, s[0], s[1], room, 0.75 + rand(0, 0.35)));
  }
}

function lockRoom(room) {
  room.locked = true;
  room.gateT = 0;
  for (const t of room.gates) G.map.set(t.x, t.y, GATE);
  Sfx.lock(); addShake(2);
  if (room.kind === 'lesson') { startLesson(room); return; }
  if (room.kind === 'boss') {
    const last = G.floor === LAST_FLOOR;
    G.boss = makeFoe(last ? 'santa' : 'krampus', room.cx * TILE + 80, room.cy * TILE + 16, room, 1.6);
    G.enemies.push(G.boss);
    room.waves = [];
    G.banner = {
      title: last ? 'SANTA CLAUS' : 'KRAMPUS', sub: last ? '"That\'s MY hat."' : 'He has a list. You\'re on it.',
      t: 0, life: 2.6, c: '#ff7a66',
    };
    Music.play('boss');
    Sfx.roar();
    return;
  }
  const { budget, pool } = SPAWN[G.floor];
  if (room.kind === 'trial') {
    room.waves = [0.8, 0.8, 1].map((k) => makeWave(Math.ceil(budget * k), pool));
    G.banner = { title: 'No way out', sub: 'Three waves', t: 0, life: 1.6, c: '#ff7a66' };
    spawnWave(room, room.waves.shift());
    return;
  }
  const two = room.kind === 'exit' || G.rng.chance(G.floor > 1 ? 0.6 : 0.25);
  room.waves = two ? [0, 1].map(() => makeWave(Math.ceil(budget * 0.7), pool)) : [makeWave(budget, pool)];
  spawnWave(room, room.waves.shift());
}

// Beating Santa pays in looks. They are saved at once, so closing the game cannot lose them.
function santaDrops(x, y) {
  const won = G.rng.shuffle(Save.santaLeft()).slice(0, rewardFor(G.mods) >= 2 ? 3 : 2);
  if (won.length < 2) dropCoins(x, y, 60);
  won.forEach(({ slot, id }, i) => {
    Save.grant(slot, id);
    G.items.push({ kind: 'look', slot, look: id, x: x + (i - (won.length - 1) / 2) * 44, y: y + 46, t: i });
  });
  G.items.push({ kind: 'portal', home: true, x, y: y - 20, t: 0 });
  Music.play('title');
}
function goHome() {
  for (const k of G.picks) if (k.kind === 'coin') G.player.goldTotal += k.value;
  finishRun(true);
  G.state = 'win'; G.deadT = 0; G.pick = 0;
}

function openRoom(room) {
  room.locked = false;
  room.cleared = true;
  for (const t of room.gates) {
    G.map.set(t.x, t.y, FLOOR);
    burst(t.x * TILE + 8, t.y * TILE + 8, ['#d8323c', '#fdf6ec'], 8, 80, { g: 160 });
  }
  Sfx.clear();
  const x = room.cx * TILE + 16, y = room.cy * TILE + 18;
  if (room.kind === 'lesson') {
    if (room.gx === 3) G.items.push({ kind: 'portal', x, y, t: 0 });
    return;
  }
  if (room.kind === 'boss') {
    if (G.floor === LAST_FLOOR) { santaDrops(x, y); return; }
    G.player.heal(2);
    dropCoins(x, y, 20);
    offer(x, y + 46, 'sack', sackOffer(), 44);
    G.items.push({ kind: 'portal', x, y: y - 20, t: 0 });
    Music.play(THEMES[G.map.theme].music);
    return;
  }
  dropCoins(x, y, irand(3, 6));
  if (Math.random() < 0.2) G.picks.push(makePick('heart', x, y));
  if (room.kind === 'exit') G.items.push({ kind: 'portal', x, y, t: 0 });
}

// Unexplored tiles are dark. map.dim is how dark each tile should be and map.fog how dark it looks now.
// Light spreads along the floor from explored rooms and from the player, fading over SPILL tiles,
// so it leaks through a doorway before the room is entered.
const SPILL = 6;
function spread(tiles) {
  const m = G.map, far = new Map(tiles.map((t) => [t, 0])), queue = [...tiles];
  for (let q = 0; q < queue.length; q++) {
    const t = queue[q], d = far.get(t), x = t % m.W, y = (t - x) / m.W;
    m.dim[t] = Math.min(m.dim[t], d / SPILL);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const n = (y + dy) * m.W + x + dx, tile = m.get(x + dx, y + dy), nd = d + (dx && dy ? 1.4 : 1);
        if (!dx && !dy) continue;
        // Walls and the void beside them take the light of the floor next to them.
        if (tile === WALL || tile === VOID) {
          for (let k = 0; k < 2; k++) {
            const wx = x + dx * (k + 1), wy = y + dy * (k + 1);
            if (m.get(wx, wy) === WALL || m.get(wx, wy) === VOID) { const w = wy * m.W + wx; m.dim[w] = Math.min(m.dim[w], d / SPILL); }
          }
        } else if (nd < SPILL && nd < (far.has(n) ? far.get(n) : 99)) { far.set(n, nd); queue.push(n); }
      }
    }
  }
}
function lightRoom(r) {
  const tiles = [];
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) tiles.push(y * G.map.W + x);
  spread(tiles);
}
function updateFog(dt) {
  const m = G.map, here = Math.floor(G.player.y / TILE) * m.W + Math.floor(G.player.x / TILE);
  if (here !== m.litFrom) { m.litFrom = here; spread([here]); }
  for (let i = 0; i < m.fog.length; i++) if (m.fog[i] > m.dim[i]) { m.fog[i] = Math.max(m.dim[i], m.fog[i] - dt * 2.5); m.fogMoved = true; }
}
const fogAt = (x, y) => G.map.fog[Math.floor(y / TILE) * G.map.W + Math.floor(x / TILE)] || 0;

function updateRooms(dt) {
  const p = G.player;
  for (const r of G.map.rooms) {
    if (r.locked) r.gateT += dt;
  }
  const room = roomAt(p.x, p.y);
  if (room) {
    if (!room.seen) { room.seen = true; lightRoom(room); }
    p.room = room;
  }
  updateFog(dt);
  const inside = roomAt(p.x, p.y - 2, 10);
  if (inside && !inside.cleared && !inside.locked && inside.kind !== 'trial') lockRoom(inside);
  if (p.room.kind === 'lesson') updateLesson(dt);
  else if (p.room.locked && !G.enemies.some((e) => e.room === p.room && !e.dead && !e.hidden)) {
    if (p.room.waves.length) spawnWave(p.room, p.room.waves.shift()); else openRoom(p.room);
  }
}

// 0 = down, 1 = warning, 2 = up
function spikeState(s) {
  if (s.room.cleared) return 0;
  const t = (G.time + (s.x % 2) * 0.15) % 2.7;
  return t < 1.4 ? 0 : t < 1.9 ? 1 : 2;
}
function updateSpikes() {
  const p = G.player;
  for (const r of G.map.rooms) {
    if (!r.seen) continue;
    for (const s of r.spikes) {
      if (spikeState(s) !== 2) continue;
      const on = (e) => Math.floor(e.x / TILE) === s.x && Math.floor((e.y - 2) / TILE) === s.y;
      if (on(p)) hurtPlayer(1, p.x, p.y);
      for (const e of G.enemies) {
        if (e.dead || e.def.fly || e.def.boss || e.spikeT > 0 || e.spawn > 0 || e.z > 4 || !on(e)) continue;
        e.spikeT = 0.6;
        hitEnemy(e, 8, rand(0, TAU), 40);
      }
    }
  }
}

// ---------- run flow ----------
function fadeTo(fn) { if (!G.fadeTo) { G.fadeTo = fn; G.fade = 0; } }

function startFloor(n) {
  G.floor = n;
  G.map = generateFloor(n, G.rng);
  for (const k of ['enemies', 'shots', 'bombs', 'picks', 'items', 'parts', 'floats', 'blasts', 'rings', 'herds', 'zaps']) G[k] = [];
  G.boss = null; G.near = null;
  const p = G.player, start = G.map.rooms.find((r) => r.kind === 'start');
  p.x = start.cx * TILE + 16; p.y = start.cy * TILE + 18;
  p.kx = p.ky = p.vx = p.vy = 0;
  p.room = start;
  start.seen = start.cleared = true;
  lightRoom(start);
  G.map.fog.set(G.map.dim);
  p.hat.mode = 'idle'; p.hat.charge = 0; p.hat.trail = [];
  p.hat.nodes.forEach((o, i) => { o.x = o.px = p.x - i; o.y = o.py = p.y - 15; });
  G.cam.x = p.x; G.cam.y = p.y;

  for (const r of G.map.rooms) {
    const x = r.cx * TILE + 16, y = r.cy * TILE + 18;
    if (r.kind === 'treasure') { offer(x, y, 'treasure', [...asRelics(rollRelics(3, G.rng, p)), { kind: 'purse' }]); r.cleared = true; }
    if (r.kind === 'shop') {
      r.cleared = true;
      G.items.push({ kind: 'keeper', x, y: y - 22, t: 0 });
      G.items.push({ kind: 'brew', x, y: y + 14, price: 10 + n * 2, stand: true, t: 0 });
      if (G.rng.chance(0.55)) rollRelics(1, G.rng, p).forEach((id) => G.items.push({ kind: 'relic', id, x: x + 46, y: y + 14, price: relicPrice(), stand: true, t: 1 }));
    }
    if (r.kind === 'trial') rollRelics(1, G.rng, p).forEach((id) => G.items.push({ kind: 'relic', id, x, y, price: 0, stand: true, trial: r, t: 0 }));
    // From the second floor on, some presents bite.
    if (r.kind === 'fight' && n >= 2 && G.rng.chance(0.4)) {
      const crate = G.map.props.find((c) => c.kind === 'crate' && !c.barrel && roomAt(c.x, c.y) === r);
      if (crate) {
        crate.dead = true;
        const m = makeFoe('mimic', crate.x, crate.y, r, 0);
        m.hidden = true;
        G.enemies.push(m);
      }
    }
  }
  G.map.props = G.map.props.filter((c) => !c.dead);
  updateFlow();
  const theme = THEMES[G.map.theme];
  G.banner = n === 0 ? null : { title: theme.name, sub: `Floor ${n} of ${LAST_FLOOR}`, t: 0, life: 2.4, c: '#ffd84a' };
  Music.play(theme.music);
}

function newRun(seed) {
  G.seed = (seed === undefined ? Math.floor(Math.random() * 1e6) : seed) >>> 0;
  G.rng = new RNG(G.seed);
  G.mods = new Set(Save.data.mods);
  G.ended = false; G.result = null; G.tutorial = false; G.lesson = null;
  dress(Save.data.wear);
  const p = G.player = new Player();
  if (mod('stubby')) { p.hat.len *= 0.55; p.dmg *= 2; }
  if (mod('endless')) { p.hat.len *= 1.8; p.dmg *= 0.25; }
  if (mod('leaf')) { p.hp = p.maxHp = 2; p.dmg *= 5; }
  if (mod('rush')) p.speed *= 2; // dashes are a multiple of it, so they go twice as far
  if (mod('fire')) p.dashes = p.maxDash = 3;
  G.kills = 0; G.cracks = 0; G.runTime = 0; G.slow = 0; G.toast = null;
  G.state = 'play';
  G.paused = false;
  startFloor(1);
}
