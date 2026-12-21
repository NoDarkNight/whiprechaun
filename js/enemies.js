'use strict';
// Foes and bosses. Each entry has stats plus an ai(e, dt) function that runs as a small state machine.
// bits are the colours it bursts into. cost is what it takes from a room's spawn budget.

const CRUMB = ['#c98850', '#9a5b34', '#fdf6ec'];
const SNOW = ['#fdf6ec', '#c9d3e8', '#8fa0c4'];

const FOES = {
  // Stands still in the tutorial and cannot be beaten.
  dummy: { cost: 99, hp: 99999, r: 7, h: 15, speed: 0, mass: 1e6, gold: 0, harmless: true, bits: CRUMB, walk: ['dummy'], ai() {} },

  ginger: {
    cost: 1, hp: 14, r: 6, h: 13, speed: 56, mass: 0.8, gold: 1, bits: CRUMB,
    walk: ['ginger', 'ginger2', 'ginger', 'ginger3'],
    ai(e, dt) {
      const p = G.player, d = distTo(e);
      if (e.state === 'lunge') {
        e.t -= dt;
        moveBody(e, e.ax * 185 * dt, e.ay * 185 * dt, 4);
        if (e.t <= 0) { e.state = 'walk'; e.t = rand(0.7, 1.3); }
      } else if (e.state === 'tell') {
        e.t -= dt;
        if (e.t <= 0) { aimAt(e, p.x, p.y); e.state = 'lunge'; e.t = 0.24; }
      } else {
        e.t -= dt;
        seek(e, e.speed, dt);
        if (d < 44 && e.t <= 0) { e.state = 'tell'; e.t = 0.28; }
      }
    },
  },

  bat: {
    cost: 1, hp: 9, r: 5, h: 9, speed: 70, mass: 0.5, gold: 1, fly: true, bits: ['#d8323c', '#ffd84a', '#8a4cae'],
    walk: ['bat', 'bat2'], rate: 10,
    ai(e, dt) {
      const p = G.player;
      e.t += dt;
      e.lift = 9 + Math.sin(e.t * 5) * 3;
      const a = Math.atan2(p.y - e.y, p.x - e.x) + Math.sin(e.t * 2.3 + e.seed) * 1.1;
      e.vx = lerp(e.vx, Math.cos(a) * e.speed, 0.06);
      e.vy = lerp(e.vy, Math.sin(a) * e.speed, 0.06);
      moveBody(e, e.vx * dt, e.vy * dt, 3);
    },
  },

  snowman: {
    cost: 2, hp: 24, r: 7, h: 15, speed: 34, mass: 1.3, gold: 1, bits: SNOW, walk: ['snowman'], act: 'snowman2', hop: true,
    ai(e, dt) { gunner(e, dt, () => shoot('snow', e.x, midY(e), aimAngle(e), 112)); },
  },

  iceman: {
    cost: 3, hp: 30, r: 7, h: 15, speed: 38, mass: 1.3, gold: 2, bits: ['#6fd3f2', '#fdf6ec', '#2f7fd0'], walk: ['icemanA'], act: 'icemanB', hop: true,
    ai(e, dt) {
      gunner(e, dt, () => [-0.28, 0, 0.28].forEach((o) => shoot('ice', e.x, midY(e), aimAngle(e) + o, 120)));
    },
  },

  elf: {
    cost: 2, hp: 20, r: 6, h: 16, speed: 66, mass: 0.9, gold: 1, bits: ['#2f7fd0', '#a9c4dc', '#fdf6ec'],
    walk: ['elf', 'elf2'], act: 'elfThrow',
    ai(e, dt) {
      const p = G.player, d = distTo(e);
      e.t -= dt;
      if (e.state === 'throw') {
        if (e.t <= 0) {
          lob(e.x, e.y, p.x + p.vx * 0.35, p.y + p.vy * 0.35, 0.95);
          Sfx.throwIt();
          e.state = 'walk'; e.t = rand(1.7, 2.5);
        }
        return;
      }
      if (d < 66) flee(e, e.speed, dt); else if (d > 120 || !clearLine(e.x, e.y, p.x, p.y)) seek(e, e.speed, dt); else strafe(e, e.speed * 0.6, dt);
      if (e.t <= 0 && d < 180) { e.state = 'throw'; e.t = 0.45; }
    },
  },

  nut: {
    cost: 3, hp: 46, r: 7, h: 19, speed: 30, mass: 2.4, gold: 2, bits: ['#d8323c', '#ffd84a', '#2e2440', '#2f7fd0'],
    walk: ['nut', 'nut2', 'nut', 'nut3'], act: 'nutOpen',
    ai(e, dt) {
      const p = G.player, d = distTo(e);
      e.t -= dt;
      if (e.state === 'tell') {
        if (e.t <= 0) { e.state = 'charge'; e.t = 0.75; Sfx.throwIt(); }
        else if (e.t > 0.2) aimAt(e, p.x, p.y);
      } else if (e.state === 'charge') {
        burst(e.x, e.y, ['#8a8ea8'], 1, 20, { up: 10, life: 0.3 });
        if (moveBody(e, e.ax * 225 * dt, e.ay * 225 * dt, 5)) { e.state = 'dizzy'; e.t = 1; addShake(3); Sfx.thud(); burst(e.x, midY(e) - 8, ['#ffd84a'], 6, 60); }
        else if (e.t <= 0) { e.state = 'walk'; e.t = 1.2; }
      } else if (e.state === 'dizzy') {
        if (e.t <= 0) { e.state = 'walk'; e.t = 0.9; }
      } else {
        seek(e, e.speed, dt);
        if (d < 120 && e.t <= 0 && clearLine(e.x, e.y, p.x, p.y)) { aimAt(e, p.x, p.y); e.state = 'tell'; e.t = 0.6; }
      }
    },
  },

  wisp: {
    cost: 3, hp: 28, r: 7, h: 12, speed: 30, mass: 1, gold: 2, fly: true, bits: ['#6fd3f2', '#fdf6ec', '#2f7fd0'], walk: ['wisp'], act: 'wisp2',
    ai(e, dt) {
      e.t -= dt;
      e.lift = 6 + Math.sin(G.time * 3 + e.seed) * 2;
      if (e.state === 'cast') {
        if (e.t <= 0) {
          for (let i = 0; i < 8; i++) shoot('ice', e.x, midY(e), (i / 8) * TAU + e.seed, 82);
          e.seed += TAU / 16;
          Sfx.zap();
          e.state = 'fade'; e.t = 0.4;
        }
      } else if (e.state === 'fade') {
        e.alpha = clamp(e.t / 0.4, 0.1, 1);
        if (e.t <= 0) {
          const s = freeSpot(e.room, 60);
          e.x = s.x; e.y = s.y;
          burst(e.x, midY(e), ['#6fd3f2', '#fdf6ec'], 10, 60);
          e.state = 'walk'; e.t = rand(1, 1.6);
        }
      } else {
        e.alpha = Math.min(1, e.alpha + dt * 4);
        seek(e, e.speed, dt);
        if (e.t <= 0) { e.state = 'cast'; e.t = 0.5; }
      }
    },
  },

  mimic: {
    cost: 2, hp: 38, r: 7, h: 13, speed: 120, mass: 1.4, gold: 8, bits: ['#8a4cae', '#ffd84a', '#d8323c'], walk: ['mimic'], act: 'mimicOpen',
    ai(e, dt) {
      const p = G.player;
      if (e.hidden) {
        if (distTo(e) < 30) { e.hidden = false; e.t = 0.25; Sfx.roar(); burst(e.x, midY(e), ['#ffd84a', '#fdf6ec'], 10, 90); }
        return;
      }
      e.t -= dt;
      if (e.state === 'hop') {
        e.z = Math.max(0, Math.sin((1 - e.t / 0.42) * Math.PI) * 13);
        moveBody(e, e.ax * e.speed * dt, e.ay * e.speed * dt, 5);
        if (e.t <= 0) { e.z = 0; e.state = 'walk'; e.t = 0.4; e.squash = 0.14; }
      } else if (e.t <= 0) { seekDir(e, p); e.state = 'hop'; e.t = 0.42; }
    },
  },

  krampus: {
    boss: true, name: 'Krampus', cost: 99, hp: 1000, r: 13, h: 30, speed: 44, mass: 9, gold: 25, bits: ['#6b4a5e', '#4a3148', '#d8323c', '#c98850'],
    walk: ['krampus'], act: 'krampusRoar',
    ai(e, dt) {
      const p = G.player, angry = e.hp < e.maxHp * 0.5, k = angry ? 0.7 : 1;
      e.t -= dt;
      switch (e.state) {
        case 'tellLeap':
          if (e.t <= 0) { e.state = 'leap'; e.t = e.dur = 0.75; e.sx = e.x; e.sy = e.y; e.tx = p.x; e.ty = p.y; Sfx.dash(); }
          break;
        case 'leap': {
          const u = 1 - clamp(e.t / e.dur, 0, 1);
          if (!boxHits(lerp(e.sx, e.tx, u), lerp(e.sy, e.ty, u), 7)) { e.x = lerp(e.sx, e.tx, u); e.y = lerp(e.sy, e.ty, u); }
          e.z = Math.sin(u * Math.PI) * 62;
          if (e.t <= 0) {
            e.z = 0; e.squash = 0.25;
            Sfx.boom(); addShake(8);
            G.rings.push({ x: e.x, y: e.y, r: 8, to: 34, t: 0, life: 0.25, c: '#f08a24' });
            burst(e.x, e.y, ['#8a8ea8', '#4a4a64'], 24, 160, { up: 20 });
            if (distTo(e) < 32) hurtPlayer(2, e.x, e.y);
            volley(e, 'coal', e.x, e.y - 10, angry ? 14 : 10, TAU / (angry ? 14 : 10), 95);
            if (--e.reps > 0) { e.state = 'tellLeap'; e.t = 0.35; } else rest(e, 1 * k);
          }
          break;
        }
        case 'tellCharge':
          if (e.t > 0.15) aimAt(e, p.x, p.y);
          if (e.t <= 0) { e.state = 'charge'; e.t = 1; Sfx.roar(); }
          break;
        case 'charge':
          burst(e.x, e.y, ['#8a8ea8', '#4a4a64'], 1, 40, { up: 20 });
          if (moveBody(e, e.ax * 250 * dt, e.ay * 250 * dt, 8)) {
            addShake(7); Sfx.boom();
            burst(e.x, midY(e) - 14, ['#ffd84a'], 10, 80);
            if (--e.reps > 0) { e.state = 'tellCharge'; e.t = 0.5; } else { e.state = 'dizzy'; e.t = 1.5 * k; }
          } else if (e.t <= 0) rest(e, 0.8);
          break;
        case 'tellCoal':
          if (e.t <= 0) {
            volley(e, 'coal', e.x, e.y - 18, angry ? 7 : 5, 0.2, 135);
            Sfx.throwIt();
            if (--e.reps > 0) e.t = 0.42; else rest(e, 0.9 * k);
          }
          break;
        case 'tellSummon':
          if (e.t <= 0) {
            spawnWave(e.room, angry ? ['ginger', 'ginger', 'bat', 'bat'] : ['ginger', 'ginger', 'ginger']);
            Sfx.bell();
            rest(e, 1.6);
          }
          break;
        case 'dizzy':
          if (e.t <= 0) rest(e, 0.5);
          break;
        default:
          seek(e, e.speed / k, dt);
          if (e.t <= 0) {
            const alone = G.enemies.filter((o) => !o.dead).length < 3;
            const next = choose(e, alone ? ['tellLeap', 'tellCharge', 'tellCoal', 'tellSummon'] : ['tellLeap', 'tellCharge', 'tellCoal']);
            e.state = next;
            e.reps = { tellLeap: angry ? 3 : 1, tellCharge: angry ? 3 : 2, tellCoal: angry ? 3 : 2, tellSummon: 1 }[next];
            e.t = { tellLeap: 0.5, tellCharge: 0.75, tellCoal: 0.55, tellSummon: 0.8 }[next] * k;
          }
      }
    },
  },

  santa: {
    boss: true, name: 'Santa Claus', cost: 99, hp: 3600, r: 13, h: 31, speed: 36, mass: 10, gold: 50, bits: ['#d8323c', '#fdf6ec', '#f7c59a', '#ffd84a'],
    walk: ['santa'], act: 'santaHo',
    ai(e, dt) {
      const p = G.player, angry = e.hp < e.maxHp * 0.5, k = angry ? 0.7 : 1;
      const r = e.room, x0 = r.x * TILE, x1 = (r.x + r.w) * TILE;
      e.t -= dt;
      if (e.gates.length && e.hp <= e.maxHp * e.gates[0] + 1 && e.state !== 'storm') {
        // Twice in the fight he takes to the air. Nothing can hurt him until the storm blows out.
        e.gates.shift();
        e.state = 'storm'; e.t = e.gates.length ? 10 : 13; e.beat = 1.3; e.reps = 0; e.shield = true;
        G.banner = { title: 'UNTOUCHABLE', sub: 'Dodge until the storm blows out', t: 0, life: 2, c: '#6fd3f2' };
        Sfx.roar(); Sfx.bell(); addShake(6);
      }
      switch (e.state) {
        case 'storm':
          e.z = lerp(e.z, e.t < 0.4 ? 0 : 34 + Math.sin(G.time * 3) * 3, 0.08);
          e.x = lerp(e.x, (x0 + x1) / 2, 0.04); e.y = lerp(e.y, (r.y + r.h / 2) * TILE, 0.04);
          if (Math.random() < 0.6) burst(e.x + rand(-60, 60), e.y - rand(0, 60), SNOW, 1, 60, { life: 0.5 });
          e.beat -= dt;
          if (e.beat <= 0 && e.t > 1.4) {
            const late = !e.gates.length, kind = e.reps++ % 3;
            e.beat = late ? 1.6 : 2;
            if (kind === 0) herds(r, late ? 5 : 4, 0.95);
            if (kind === 1 || (late && kind === 2)) {
              // Burning parcels fall all over the room, one of them on the player.
              for (let i = 0; i < (late ? 8 : 7); i++) {
                const s = i ? freeSpot(r, 30) : p;
                lob(clamp(s.x + rand(-40, 40), x0, x1), s.y - 70, clamp(s.x, x0 + 10, x1 - 10), clamp(s.y, r.y * TILE + 10, (r.y + r.h) * TILE - 6), 1.15, true);
              }
              Sfx.throwIt();
            }
            if (kind === 2) {
              const n = late ? 14 : 12, a = Math.atan2(p.y - 8 - (e.y - 10), p.x - e.x);
              for (let i = 0; i < n; i++) shoot('ember', e.x, e.y - 10, a + (i / n) * TAU, 88, { hot: true });
              Sfx.ho();
            }
          }
          if (e.t <= 0) {
            e.shield = false; e.z = 0; e.squash = 0.25; e.state = 'dizzy'; e.t = 3;
            Sfx.boom(); addShake(7);
            G.rings.push({ x: e.x, y: e.y, r: 8, to: 34, t: 0, life: 0.25, c: '#6fd3f2' });
          }
          break;
        case 'ho':
          if (e.t <= 0) {
            const n = angry ? 16 : 12;
            volley(e, 'note', e.x, e.y - 16, n, TAU / n, 92 + e.reps * 8);
            floatText(e.x, e.y - 44, 'HO!', '#ff7a66', { big: true, life: 0.8 });
            Sfx.ho(); addShake(3); e.squash = 0.2;
            if (--e.reps > 0) e.t = 0.5; else rest(e, 1 * k);
          }
          break;
        case 'toss':
          if (e.t <= 0) {
            const a = rand(0, TAU), d = e.reps % 2 ? 0 : rand(20, 55);
            lob(e.x, e.y - 8, clamp(p.x + Math.cos(a) * d, x0 + 10, x1 - 10), clamp(p.y + Math.sin(a) * d, r.y * TILE + 10, (r.y + r.h) * TILE - 6), 0.9, !!(e.reps % 2));
            Sfx.throwIt(); e.squash = 0.1;
            if (--e.reps > 0) e.t = 0.2 * k; else rest(e, 1.1 * k);
          }
          break;
        case 'tellHerd':
          if (e.t <= 0) {
            // Lanes cover the player's row plus others, always leaving room to dodge between them.
            const rows = angry ? 4 : 3, top = r.y * TILE + 16, span = r.h * TILE - 28;
            for (let i = 0; i < rows; i++) {
              const y = i === 0 ? p.y : top + ((i + rand(0.2, 0.8)) / rows) * span, dir = i % 2 ? -1 : 1;
              G.herds.push({ y, dir, x: dir > 0 ? x0 - 10 : x1 + 10, x0: dir > 0 ? x0 - 10 : x1 + 10, x1: dir > 0 ? x1 + 10 : x0 - 10, t: 0.95 + i * 0.16 });
            }
            Sfx.bell();
            if (--e.reps > 0) e.t = 1.5; else rest(e, 1.6 * k);
          }
          break;
        case 'tellSpin':
          if (e.t <= 0) { e.state = 'spin'; e.t = angry ? 3.4 : 2.5; e.vx = e.vy = 0; Sfx.roar(); }
          break;
        case 'spin': {
          const a = Math.atan2(p.y - e.y, p.x - e.x), v = angry ? 150 : 118;
          e.vx = lerp(e.vx, Math.cos(a) * v, 0.035); e.vy = lerp(e.vy, Math.sin(a) * v, 0.035);
          const bx = e.x, by = e.y;
          moveBody(e, e.vx * dt, e.vy * dt, 8);
          if (Math.abs(e.x - bx) < 0.01) e.vx *= -0.8;
          if (Math.abs(e.y - by) < 0.01) e.vy *= -0.8;
          if (Math.random() < 0.4) burst(e.x, e.y, SNOW, 1, 50, { up: 20 });
          if (angry && Math.floor(e.t / 0.35) !== Math.floor((e.t + dt) / 0.35)) { const hot = Math.random() < 0.5; shoot(hot ? 'ember' : 'note', e.x, e.y - 14, rand(0, TAU), 100, { hot }); }
          if (e.t <= 0) { e.state = 'dizzy'; e.t = 1.5; }
          break;
        }
        case 'tellCall':
          if (e.t <= 0) {
            spawnWave(r, angry ? ['elf', 'elf', 'nut'] : ['elf', 'ginger', 'ginger']);
            Sfx.bell();
            rest(e, 1.6);
          }
          break;
        case 'dizzy':
          if (e.t <= 0) rest(e, 0.4);
          break;
        default:
          seek(e, e.speed / k, dt);
          if (e.t <= 0) {
            const alone = G.enemies.filter((o) => !o.dead).length < 3;
            const next = choose(e, alone ? ['ho', 'toss', 'tellHerd', 'tellSpin', 'tellCall'] : ['ho', 'toss', 'tellHerd', 'tellSpin']);
            e.state = next;
            e.reps = { ho: 3, toss: angry ? 8 : 5, tellHerd: angry ? 2 : 1 }[next] || 1;
            e.t = { ho: 0.6, toss: 0.4, tellHerd: 0.5, tellSpin: 0.7, tellCall: 0.8 }[next];
          }
      }
    },
  },
};

// A boss's volley. Every other shot burns and cannot be batted, and each volley swaps which ones,
// so a direction that was safe to bat last time burns the next. Standing still gets you hit.
function volley(e, cold, x, y, n, gap, speed) {
  const p = G.player, aim = Math.atan2(p.y - 8 - y, p.x - x), mid = Math.floor(n / 2), swap = (e.volleys = (e.volleys || 0) + 1) % 2;
  for (let i = 0; i < n; i++) { const hot = !((i - mid + swap) % 2); shoot(hot ? 'ember' : cold, x, y, aim + (i - mid) * gap, speed, { hot }); }
}

// Santa's reindeer in a storm: lanes on separate rows, one of them the player's, with gaps between.
function herds(r, n, wait) {
  const top = r.y * TILE + 14, gap = 27, rows = Math.floor((r.h * TILE - 20) / gap), x0 = r.x * TILE, x1 = (r.x + r.w) * TILE;
  const mine = clamp(Math.round((G.player.y - top) / gap), 0, rows), others = [];
  for (let i = 0; i <= rows; i++) if (i !== mine) others.splice(irand(0, others.length), 0, i);
  [mine, ...others.slice(0, n - 1)].forEach((row, i) => {
    const dir = i % 2 ? -1 : 1;
    G.herds.push({ y: top + row * gap, dir, x: dir > 0 ? x0 - 10 : x1 + 10, x0: dir > 0 ? x0 - 10 : x1 + 10, x1: dir > 0 ? x1 + 10 : x0 - 10, t: wait + i * 0.1 });
  });
  Sfx.bell();
}

// States in which a boss is winding up or attacking, so it shows its open-mouthed frame.
const CALM = new Set(['walk', 'dizzy']);

function makeFoe(id, x, y, room, spawn) {
  const def = FOES[id];
  const hp = Math.round(def.hp * (def.boss || !G.floor ? 1 : 1 + 0.35 * (G.floor - 1)) * (mod('tough') ? 1.6 : 1));
  return {
    id, def, x, y, vx: 0, vy: 0, kx: 0, ky: 0, z: 0, lift: 0, hp, maxHp: hp, r: def.r, h: def.h, mass: def.mass, gold: def.gold,
    speed: def.speed * rand(0.92, 1.08), room, spawn, spawn0: spawn, state: 'walk', t: def.boss ? 1.2 : rand(0.5, 1.4), reps: 1, last: '',
    ax: 1, ay: 0, face: 1, anim: rand(0, 4), flash: 0, squash: 0, chill: 0, frozen: 0, thaw: 0, orbT: 0, burn: 0, burnT: 0, venom: 0, venomT: 0, dose: 0, shield: false, gates: id === 'santa' ? [0.6, 0.25] : [], spikeT: 0, alpha: 1, fire: mod('fire') ? rand(1.8, 4) : 0,
    seed: rand(0, TAU), hidden: false, dead: false,
  };
}

// The Playing With Fire challenge. A flame grows over a foe's head for half a second, then flies at
// the player. Crowds take longer between shots, so a full room stays readable.
const FIRE_TELL = 0.5;
function fireball(e, dt) {
  const p = G.player;
  if (e.dead || e.hidden || e.shield || e.state === 'dizzy') { e.fire = Math.max(e.fire, 1); return; }
  e.fire -= dt;
  if (e.fire > 0) { if (e.fire > FIRE_TELL || clearLine(e.x, e.y, p.x, p.y)) return; e.fire = FIRE_TELL + 0.1; return; }
  shoot('ember', e.x, midY(e), aimAngle(e), 95, { hot: true });
  Sfx.throwIt();
  e.fire = rand(2.8, 4.2) + 0.2 * G.enemies.length;
}

// ---------- steering ----------
const distTo = (e) => hyp(G.player.x - e.x, G.player.y - e.y);
const aimAngle = (e) => Math.atan2(G.player.y - 8 - midY(e), G.player.x - e.x);
function aimAt(e, x, y) {
  const d = hyp(x - e.x, y - e.y) || 1;
  e.ax = (x - e.x) / d; e.ay = (y - e.y) / d;
}
// Straight at the player when there is a clear line, otherwise downhill on the flow map.
function seekDir(e, p) {
  if (e.def.fly || clearLine(e.x, e.y, p.x, p.y)) return aimAt(e, p.x, p.y);
  const m = G.map, tx = Math.floor(e.x / TILE), ty = Math.floor((e.y - 2) / TILE), c = ty * m.W + tx;
  let best = G.flow[c] < 0 ? 999 : G.flow[c], goal = null;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const f = G.flow[c + dy * m.W + dx];
    if (f >= 0 && f < best) { best = f; goal = [tx + dx, ty + dy]; }
  }
  if (goal) aimAt(e, goal[0] * TILE + 8, goal[1] * TILE + 10); else aimAt(e, p.x, p.y);
}
function seek(e, v, dt) {
  seekDir(e, G.player);
  if (distTo(e) > 6) moveBody(e, e.ax * v * dt, e.ay * v * dt, e.def.boss ? 8 : 4);
}
function flee(e, v, dt) {
  aimAt(e, G.player.x, G.player.y);
  if (moveBody(e, -e.ax * v * dt, -e.ay * v * dt, 4)) strafe(e, v, dt);
}
function strafe(e, v, dt) {
  aimAt(e, G.player.x, G.player.y);
  const s = e.seed > Math.PI ? 1 : -1;
  if (moveBody(e, -e.ay * s * v * dt, e.ax * s * v * dt, 4)) e.seed = (e.seed + Math.PI) % TAU;
}
// Keeps its distance, stops, winds up, fires.
function gunner(e, dt, fire) {
  const p = G.player, d = distTo(e), sees = clearLine(e.x, e.y, p.x, p.y);
  e.t -= dt;
  if (e.state === 'throw') {
    if (e.t <= 0) { fire(); Sfx.throwIt(); e.squash = 0.12; e.state = 'walk'; e.t = rand(1.5, 2.3); }
    return;
  }
  if (d < 55) flee(e, e.speed, dt); else if (d > 105 || !sees) seek(e, e.speed, dt);
  if (e.t <= 0 && sees && d < 190) { e.state = 'throw'; e.t = 0.5; }
}
function rest(e, t) { e.state = 'walk'; e.t = t; e.z = 0; }
function choose(e, options) {
  const next = pick(options.filter((o) => o !== e.last));
  e.last = next;
  return next;
}
function freeSpot(room, minD) {
  for (let i = 0; i < 40; i++) {
    const x = irand(room.x, room.x + room.w - 1) * TILE + 8, y = irand(room.y, room.y + room.h - 1) * TILE + 10;
    if (!boxHits(x, y, 5) && hyp(x - G.player.x, y - G.player.y) > minD) return { x, y };
  }
  return { x: room.cx * TILE + 16, y: room.cy * TILE + 16 };
}

function updateEnemies(dt) {
  const p = G.player;
  for (const e of G.enemies) {
    if (e.dead) continue;
    if (e.spawn > 0) {
      e.spawn -= dt;
      if (e.spawn <= 0) { burst(e.x, e.y - 6, SNOW, 12, 80, { up: 20 }); e.squash = 0.14; }
      continue;
    }
    for (const k of ['flash', 'squash', 'chill', 'frozen', 'thaw', 'burn', 'venom', 'spikeT']) e[k] = Math.max(0, e[k] - dt);
    if (e.burn > 0) {
      e.burnT += dt;
      if (Math.random() < 0.25) burst(e.x + rand(-5, 5), midY(e), ['#f08a24', '#ffd84a', '#d8323c'], 1, 20, { up: 30 });
      if (e.burnT > 0.5) { e.burnT = 0; hitEnemy(e, p.dmg * 0.28, 0, 0, 'burn'); if (e.dead) continue; }
    }
    if (e.venom > 0) {
      e.venomT += dt;
      if (Math.random() < 0.06 * e.dose) burst(e.x + rand(-5, 5), midY(e), ['#8fdc5c', '#3fae4a'], 1, 14, { up: 18 });
      if (e.venomT > 0.5) { e.venomT = 0; hitEnemy(e, p.dmg * 0.1 * e.dose, 0, 0, 'venom'); if (e.dead) continue; }
    }
    e.kx *= 0.84; e.ky *= 0.84;
    if (Math.abs(e.kx) + Math.abs(e.ky) > 2) moveBody(e, e.kx * dt, e.ky * dt, e.def.boss ? 8 : 4);
    if (e.frozen > 0) continue;
    const slow = e.chill > 0 ? (e.def.boss ? 0.8 : 0.55) : 1;
    const bx = e.x, by = e.y;
    const quick = dt * slow * (mod('rush') ? 1.3 : 1);
    e.def.ai(e, quick);
    if (mod('fire')) fireball(e, quick);
    e.stepping = hyp(e.x - bx, e.y - by) > 0.1;
    e.anim += dt * slow * (e.stepping || e.def.fly ? 1 : 0);
    if (Math.abs(p.x - e.x) > 3) e.face = p.x < e.x ? -1 : 1;

    for (const o of G.enemies) {
      if (o === e || o.dead || o.hidden || e.hidden || o.spawn > 0) continue;
      const dx = e.x - o.x, dy = e.y - o.y, d = hyp(dx, dy), min = e.r + o.r - 2;
      if (d < min && d > 0.01) moveBody(e, ((dx / d) * (min - d) * 0.3) / e.mass, ((dy / d) * (min - d) * 0.3) / e.mass, 4);
    }
    if (!e.hidden && !e.def.harmless && e.z < 12 && hyp(p.x - e.x, (p.y - 8 - midY(e)) * 0.9) < e.r + 3) {
      hurtPlayer(e.state === 'charge' || e.state === 'spin' ? (e.def.boss ? 2 : 1) : 1, e.x, midY(e));
    }
  }
  G.enemies = G.enemies.filter((e) => !e.dead);
}
