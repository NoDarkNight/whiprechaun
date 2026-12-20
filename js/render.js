'use strict';
// Drawing. The canvas is kept at a low resolution and scaled by whole numbers, so pixels stay square.

const screenEl = document.getElementById('screen');
const ctx = screenEl.getContext('2d');
const V = { W: 384, H: 216, S: 3 };
let darkC, darkG;

function resize() {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(innerWidth * dpr)), h = Math.max(1, Math.round(innerHeight * dpr));
  V.S = Math.max(1, Math.min(Math.round(w / 350), Math.floor(h / 195)));
  V.W = Math.ceil(w / V.S); V.H = Math.ceil(h / V.S);
  screenEl.width = V.W; screenEl.height = V.H;
  screenEl.style.width = (V.W * V.S) / dpr + 'px';
  screenEl.style.height = (V.H * V.S) / dpr + 'px';
  ctx.imageSmoothingEnabled = false;
  [darkC, darkG] = makeCanvas(V.W, V.H);
  titleBg = null;
}
function toView(cx, cy) {
  const dpr = window.devicePixelRatio || 1;
  return { x: (cx * dpr) / V.S, y: (cy * dpr) / V.S };
}

// ---------- helpers ----------
function rect(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
function panel(g, x, y, w, h, line = '#ffd84a') {
  rect(g, x, y, w, h, '#1a1423');
  rect(g, x + 1, y + 1, w - 2, h - 2, line);
  rect(g, x + 2, y + 2, w - 4, h - 4, '#2a1f3a');
}
function shadow(g, x, y, w) {
  g.fillStyle = 'rgba(10,6,20,0.38)';
  x = Math.round(x); y = Math.round(y); w = Math.round(w);
  g.fillRect(x - w + 1, y - 1, w * 2 - 2, 3);
  g.fillRect(x - w, y, w * 2, 1);
}
const glowCache = {};
function glow(g, x, y, r, color, alpha) {
  r = Math.round(r / 4) * 4;
  const key = r + color;
  if (!glowCache[key]) {
    const [c, q] = makeCanvas(r * 2, r * 2);
    q.drawImage(lightMask(r), 0, 0);
    q.globalCompositeOperation = 'source-in';
    q.fillStyle = color;
    q.fillRect(0, 0, r * 2, r * 2);
    glowCache[key] = c;
  }
  g.globalAlpha = alpha;
  g.drawImage(glowCache[key], Math.round(x - r), Math.round(y - r));
  g.globalAlpha = 1;
}

// ---------- world ----------
function heroSprite(p) {
  if (G.state === 'dead') return SPR.heroDown;
  if (p.dashT > 0) return SPR.heroDash;
  if (p.moving) return [SPR.heroL, SPR.hero, SPR.heroR, SPR.hero][Math.floor(p.walk * 11) % 4];
  return G.time % 3.4 < 0.12 ? SPR.heroBlink : SPR.hero;
}

function drawHero(g, p) {
  for (const q of p.ghosts) drawSprite(g, SPR.heroDash, q.x, q.y, { flip: q.face < 0, white: true, alpha: q.life * 1.3 });
  const lying = G.state === 'dead';
  const blinkOff = p.inv > 0 && !lying && Math.floor(p.inv * 16) % 2 === 0;
  const bob = p.moving && p.dashT <= 0 ? Math.abs(Math.sin(p.walk * 9)) * 1.5 : 0;
  if (lying) { drawSprite(g, heroSprite(p), p.x, p.y, { flip: p.face < 0 }); return; }
  const sprite = blinkOff ? null : heroSprite(p), y = p.y - bob;
  if (p.hat.mode === 'idle') { wearHat(g, p.hat, p.look(), p.x, y, p.face, sprite); return; }
  if (!hatInFront(p.hat)) p.hat.draw(g, p.look(), false);
  if (sprite) drawSprite(g, sprite, p.x, y, { flip: p.face < 0 });
}

// A moving hat is drawn again above everything upright, so it is never lost behind a foe or a tree.
// Where it passes behind him, his body is left out of the drawing.
function drawSwing(g, p) {
  if (p.hat.mode === 'idle') return;
  if (hatInFront(p.hat)) {
    p.hat.draw(g, p.look());
    drawSprite(g, SPR.heroBrim, p.x, p.y - 13, { flip: p.face < 0 });
    return;
  }
  g.save();
  g.beginPath();
  g.rect(p.x - 400, p.y - 400, 800, 800);
  g.rect(Math.round(p.x) - 8, Math.round(p.y) - 18, 16, 19);
  g.clip('evenodd');
  p.hat.draw(g, p.look());
  g.restore();
}
const hatInFront = (hat) => hat.mode === 'lash' && Math.sin(hat.aim) > -0.35;

// The hat falls behind him at rest and when lashing upwards, and passes in front otherwise.
// The fur brim is redrawn last so his face never disappears.
function wearHat(g, hat, look, x, y, face, sprite) {
  const front = hatInFront(hat);
  if (!front) hat.draw(g, look);
  if (sprite) drawSprite(g, sprite, x, y, { flip: face < 0 });
  if (front) { hat.draw(g, look); if (sprite) drawSprite(g, SPR.heroBrim, x, y - 13, { flip: face < 0 }); }
}

function drawFoe(g, e) {
  const lift = e.z + e.lift;
  if (e.spawn > 0) {
    // A snowy swirl marks where it will appear.
    const u = 1 - e.spawn / (e.spawn0 || 1);
    g.fillStyle = e.def.boss ? '#ff7a66' : '#fdf6ec';
    ring(g, e.x, e.y - 2, e.r + 2 + (1 - u) * 10, 0.5);
    for (let i = 0; i < 5; i++) {
      const a = G.time * 7 + (i / 5) * TAU;
      g.fillRect(Math.round(e.x + Math.cos(a) * e.r), Math.round(e.y - 2 - u * e.h * ((i * 0.37) % 1) + Math.sin(a) * e.r * 0.4), 2, 2);
    }
    return;
  }
  const acting = !CALM.has(e.state) && e.state !== 'hop' && e.state !== 'lunge';
  let name = e.def.walk[Math.floor(e.anim * (e.def.rate || 8)) % e.def.walk.length];
  if (e.def.act && acting) name = e.def.act;
  if (e.id === 'mimic' && !e.hidden && e.state === 'hop') name = 'mimicOpen';
  let x = e.x, sx = 1, sy = 1, flip = e.face < 0;
  const tell = e.state.startsWith('tell') || ['throw', 'cast', 'toss'].includes(e.state);
  if (tell) x += Math.round(Math.sin(G.time * 60)) * 0.8;
  if (e.hidden && G.time % 2.6 < 0.16) x += Math.round(Math.sin(G.time * 60));
  if (e.squash > 0) { const q = Math.min(1, e.squash / 0.14); sx = 1 + 0.2 * q; sy = 1 - 0.18 * q; }
  const hop = e.def.hop && e.stepping ? Math.abs(Math.sin(e.anim * 9)) * 3 : e.def.boss && e.stepping ? Math.abs(Math.sin(e.anim * 6)) * 2 : 0;
  if (e.state === 'spin') flip = Math.floor(G.time * 16) % 2 === 0;
  drawSprite(g, SPR[name], x, e.y - lift - hop, { flip, sx, sy, white: e.flash > 0, alpha: e.alpha });
  if (e.frozen > 0 || e.chill > 0) {
    g.globalAlpha = e.frozen > 0 ? 0.6 : 0.22;
    rect(g, e.x - e.r - 1, e.y - lift - e.h, e.r * 2 + 2, e.h, '#6fd3f2');
    g.globalAlpha = 1;
    if (e.frozen > 0) { rect(g, e.x - e.r + 1, e.y - lift - e.h + 2, 2, 5, '#fdf6ec'); rect(g, e.x - e.r + 4, e.y - lift - e.h + 2, 1, 3, '#fdf6ec'); }
  }
  if (e.shield) {
    // Nothing gets through this.
    g.fillStyle = '#6fd3f2';
    for (let k = 0; k < 3; k++) ring(g, e.x, midY(e), e.r + 9 + k + Math.sin(G.time * 5 + k) * 1.5);
    g.fillStyle = '#fdf6ec';
    for (let k = 0; k < 6; k++) { const a = G.time * 2.4 + (k / 6) * TAU; g.fillRect(Math.round(e.x + Math.cos(a) * (e.r + 10)), Math.round(midY(e) + Math.sin(a) * (e.r + 10)), 2, 2); }
  }
  if (mod('fire') && !e.hidden && !e.shield && e.spawn <= 0 && e.fire < FIRE_TELL) {
    const k = 1 - e.fire / FIRE_TELL, fy = e.y - lift - e.h - 9;
    glow(g, e.x, fy, 8 + k * 8, '#f08a24', 0.4);
    g.fillStyle = '#d8323c'; disc(g, e.x, fy, 1.5 + k * 2.5);
    g.fillStyle = '#ffd84a'; disc(g, e.x, fy + 0.5, 0.5 + k * 1.5);
  }
  if (e.state === 'dizzy') {
    for (let i = 0; i < 3; i++) { const a = G.time * 6 + (i / 3) * TAU; rect(g, e.x + Math.cos(a) * (e.r + 1), e.y - e.h - 3 + Math.sin(a) * 2, 2, 2, '#ffd84a'); }
  }
  if (!e.def.boss && e.hp < e.maxHp && !e.hidden) {
    const w = 14, y = e.y - lift - e.h - 6;
    rect(g, e.x - w / 2 - 1, y - 1, w + 2, 3, OUTLINE);
    rect(g, e.x - w / 2, y, Math.max(1, (w * e.hp) / e.maxHp), 1, '#ff7a66');
  }
}

// A gold plaque marks a capstone wherever it appears. x, y is where the bare icon would go.
function capIcon(g, id, x, y) {
  x = Math.round(x); y = Math.round(y);
  rect(g, x - 3, y - 2, 18, 15, OUTLINE); rect(g, x - 2, y - 3, 16, 17, OUTLINE);
  rect(g, x - 2, y - 1, 16, 13, '#ffd84a'); rect(g, x - 1, y - 2, 14, 15, '#ffd84a');
  rect(g, x - 1, y - 1, 14, 13, '#d69a24'); rect(g, x, y, 12, 11, '#56307a');
  rect(g, x - 1, y - 2, 4, 1, '#fdf6ec');
  const s = SPR.icon[id].c;
  g.drawImage(s, Math.round(x + 6 - s.width / 2), Math.round(y + 5.5 - s.height / 2));
}

function drawItem(g, it) {
  const bob = Math.sin(G.time * 3 + (it.t || 0) * 1.4) * 1.5;
  if (it.kind === 'portal') return drawPortal(g, it);
  if (it.kind === 'keeper') {
    drawSprite(g, SPR.penguin, it.x, it.y - (G.time % 1.6 < 0.2 ? 1 : 0), { flip: G.player.x < it.x });
    return;
  }
  if (it.kind === 'cap') {
    // Krampus's gifts stand on tall golden pillars, well apart from ordinary relics.
    drawSprite(g, SPR.goldPillar, it.x, it.y);
    capIcon(g, it.id, it.x - 6, it.y - 30 + bob);
    return;
  }
  if (it.kind === 'look') {
    glow(g, it.x, it.y - 8, 24, '#ffd84a', 0.25);
    drawSprite(g, SPR.presents[it.t % SPR.presents.length | 0] || SPR.presents[0], it.x, it.y - 2 + bob);
    return;
  }
  if (it.stand) drawSprite(g, SPR.pedestal, it.x, it.y);
  const locked = it.trial && it.trial.locked, spr = it.kind === 'brew' ? SPR.heart : it.kind === 'purse' ? SPR.purse : SPR.icon[it.id];
  drawSprite(g, spr, it.x, it.y - (it.stand ? 9 : 4) + (locked ? 0 : bob), { alpha: locked ? 0.35 : 1 });
  if (it.trial && !it.trial.cleared && !locked) {
    // Candy bars mark a relic that has to be earned.
    for (const dx of [-11, 9]) for (let k = 0; k < 8; k++) rect(g, it.x + dx, it.y - 6 - k * 2, 2, 2, k % 2 ? '#fdf6ec' : '#d8323c');
  }
  if (it.price) {
    const c = it.price > G.player.gold ? '#ff7a66' : '#ffd84a';
    drawText(g, String(it.price), it.x, it.y + 3, c, { align: 'center' });
  }
}

function drawPortal(g, it) {
  const grow = clamp(it.t, 0, 1);
  for (let b = 0; b < 6; b++) {
    for (let k = 0; k < 58 * grow; k++) {
      const u = k / 58, x = it.x + 3 + u * 60 - (5 - b) * 0.4, y = it.y - 9 - Math.sin((u * Math.PI) / 2) * (74 - b * 3) + b * 0.6;
      if (u > 0.55 && BAYER[(Math.round(y) & 3) * 4 + (Math.round(x) & 3)] / 16 > (1 - u) / 0.45) continue;
      rect(g, x, y, 2, 3, RAINBOW[b]);
    }
  }
  drawSprite(g, SPR.pot, it.x, it.y);
  if (Math.random() < 0.15) burst(it.x + rand(-7, 7), it.y - 13, ['#ffd84a', '#fdf6ec'], 1, 16, { up: 20, life: 0.6, size: 1 });
}

function drawMarkers(g) {
  // Bomb targets
  for (const b of G.bombs) {
    const u = b.t / b.dur, on = Math.floor(G.time * 14) % 2;
    g.fillStyle = b.friendly ? '#8fdc5c' : on ? '#ff7a66' : '#d8323c';
    ring(g, b.x1, b.y1, 24 * (b.friendly ? 0.6 : 1), 0.8);
    ring(g, b.x1, b.y1, Math.max(2, 22 * u), 0.8);
  }
  // Reindeer lanes
  for (const h of G.herds) {
    if (h.t <= 0) continue;
    const a = Math.min(h.x0, h.x1), b = Math.max(h.x0, h.x1), off = (G.time * 70 * h.dir) % 16;
    // Bright edges, so a lane stands out even over Santa's red carpet.
    g.globalAlpha = 0.25 + 0.2 * Math.sin(G.time * 20);
    rect(g, a, h.y - 9, b - a, 14, '#fdf6ec');
    g.globalAlpha = 0.9;
    for (let x = a + ((G.time * 60) % 8); x < b; x += 8) { rect(g, x, h.y - 10, 4, 1, '#ffd84a'); rect(g, x, h.y + 5, 4, 1, '#ffd84a'); }
    for (let x = a + 8 + off; x < b - 4; x += 16) for (let i = 0; i < 4; i++) { rect(g, x + i * h.dir, h.y - 5 + i, 1, 1, '#ffd84a'); rect(g, x + i * h.dir, h.y + 1 - i, 1, 1, '#ffd84a'); }
    g.globalAlpha = 1;
  }
  for (const e of G.enemies) {
    if (e.state === 'leap') { g.fillStyle = Math.floor(G.time * 14) % 2 ? '#ff7a66' : '#d8323c'; ring(g, e.tx, e.ty, 32, 0.75); ring(g, e.tx, e.ty, 31, 0.75); }
    if ((e.id === 'nut' && e.state === 'tell') || e.state === 'tellCharge') {
      g.fillStyle = '#ff7a66';
      for (let k = 12; k < 110; k += 7) g.fillRect(Math.round(e.x + e.ax * (k + ((G.time * 60) % 7))), Math.round(e.y - 3 + e.ay * (k + ((G.time * 60) % 7))), 3, 2);
    }
  }
}

// Every shadow lies on the floor, beneath anything that stands.
function drawShadows(g, seen) {
  const p = G.player, at = (o, w) => { if (seen(o.x, o.y)) shadow(g, o.x, o.y, w); };
  for (const c of G.map.props) at(c, 7);
  for (const r of G.map.rooms) for (const l of r.lamps) at(l, 6);
  for (const it of G.items) at(it, it.kind === 'portal' ? 10 : it.kind === 'keeper' ? 7 : 8);
  for (const e of G.enemies) if (e.spawn <= 0) at(e, Math.max(3, e.r * (1 - (e.z + e.lift) / 110)));
  for (const k of G.picks) at(k, 3);
  for (const h of G.herds) if (h.t <= 0) at(h, 9);
  for (const b of G.bombs) at(b, 4);
  for (const s of G.shots) if (s.kind === 'ball' && s.neutral) shadow(g, s.x, s.y + 4, 4);
  if (p.dashT <= 0 && G.state !== 'dead') at(p, 7);
}

// The dark over unexplored tiles: one pixel per tile, smoothed as it is scaled up.
let fogC, fogG, fogMap = null;
function drawFog(g, color, vx, vy) {
  const m = G.map;
  if (fogMap !== m || m.fogMoved) {
    if (fogMap !== m) [fogC, fogG] = makeCanvas(m.W, m.H);
    fogMap = m;
    m.fogMoved = false;
    const img = fogG.createImageData(m.W, m.H), c = parseInt(color.slice(1), 16);
    for (let i = 0; i < m.fog.length; i++) img.data.set([c >> 16, (c >> 8) & 255, c & 255, m.fog[i] * 255], i * 4);
    fogG.putImageData(img, 0, 0);
  }
  // Only the tiles in view, with a margin so the smoothing has neighbours to blend with.
  const x = Math.max(0, Math.floor(vx / TILE) - 2), y = Math.max(0, Math.floor(vy / TILE) - 2);
  const w = Math.min(m.W - x, Math.ceil(V.W / TILE) + 5), h = Math.min(m.H - y, Math.ceil(V.H / TILE) + 5);
  if (w <= 0 || h <= 0) return;
  g.imageSmoothingEnabled = true;
  g.drawImage(fogC, x, y, w, h, x * TILE, y * TILE, w * TILE, h * TILE);
  g.imageSmoothingEnabled = false;
}

function drawShot(g, s) {
  const left = s.kind === 'ball' && s.neutral && s.life < 1.5 && Math.floor(s.life * 10) % 2;
  if (!left) drawSprite(g, SPR[{ snow: 'snowball', ice: 'icicle', shard: 'icicle', ball: 'bigSnow', coal: 'coal', ember: Math.floor(G.time * 12) % 2 ? 'ember' : 'ember2', note: 'note' }[s.kind]], s.x, s.y + 3);
  if (s.friendly) { g.fillStyle = '#8fdc5c'; ring(g, s.x, s.y, 5); }
  else if (s.neutral) { g.fillStyle = '#6fd3f2'; ring(g, s.x, s.y, s.kind === 'ball' ? 6 + Math.round(Math.sin(G.time * 6)) : 4); }
}

function drawOrbit(g, p) {
  const o = p.orbit;
  for (let i = 1; i < 9; i++) {
    const a = o.a - i * 0.09;
    g.globalAlpha = 0.4 * (1 - i / 9);
    g.fillStyle = p.look().smear;
    disc(g, p.x + Math.cos(a) * o.r, p.y - 9 + Math.sin(a) * o.r * 0.8, 3.5 - i * 0.3);
  }
  g.globalAlpha = 1;
  drawPom(g, o.x, o.y, 4, p.look().pom, 0);
}

function drawWorld(g) {
  const m = G.map, p = G.player, theme = THEMES[m.theme];
  const sx = G.shake > 0.2 ? Math.round(rand(-G.shake, G.shake)) : 0, sy = G.shake > 0.2 ? Math.round(rand(-G.shake, G.shake)) : 0;
  const vx = G.view.x + sx, vy = G.view.y + sy;
  const seen = (x, y, pad = 40) => x > vx - pad && y > vy - pad && x < vx + V.W + pad && y < vy + V.H + pad;
  g.fillStyle = theme.void;
  g.fillRect(0, 0, V.W, V.H);
  g.save();
  g.translate(-vx, -vy);
  g.drawImage(m.canvas, 0, 0);

  for (const r of m.rooms) {
    for (const s of r.spikes) {
      const x = s.x * TILE, y = s.y * TILE, st = spikeState(s);
      rect(g, x + 1, y + 1, 14, 13, 'rgba(10,6,20,0.45)');
      for (const [ox, oy] of [[3, 4], [10, 4], [3, 10], [10, 10]]) {
        if (st === 0) rect(g, x + ox, y + oy, 2, 1, '#1a1423');
        else if (st === 1) rect(g, x + ox, y + oy - 1, 2, 2, Math.floor(G.time * 16) % 2 ? '#ff7a66' : '#c9d3e8');
        else { rect(g, x + ox - 1, y + oy - 6, 4, 8, OUTLINE); rect(g, x + ox, y + oy - 5, 2, 6, '#6fd3f2'); rect(g, x + ox, y + oy - 6, 1, 6, '#fdf6ec'); }
      }
    }
  }
  // Christmas lights, strung along every wall.
  const fast = p.room.locked ? 5 : 1.6, bulbs = [];
  for (const b of m.bulbs) {
    if (!seen(b.x, b.y, 4)) continue;
    const on = (b.i + Math.floor(G.time * fast)) % 3 !== 0, c = ['#ff7a66', '#ffd84a', '#8fdc5c', '#6fd3f2', '#e078b8'][b.i % 5];
    rect(g, b.x, b.y, 2, 3, on ? c : '#3a3048');
    if (!on) continue;
    bulbs.push(b);
    rect(g, b.x, b.y, 1, 1, '#fdf6ec');
    g.globalAlpha = 0.16; rect(g, b.x - 2, b.y - 1, 6, 5, c); rect(g, b.x - 1, b.y - 2, 4, 7, c); g.globalAlpha = 1;
  }
  drawMarkers(g);
  drawShadows(g, seen);
  if (G.floor === 1) {
    const r = m.rooms.find((q) => q.kind === 'start'), x = (r.x + r.w / 2) * TILE, y = (r.y + r.h) * TILE - 46;
    [['WASD: move    Space or Shift: dash', '#c9d3e8'], ['Click: whip    Hold: wind up', '#c9d3e8'], ['Hit with the very tip to CRACK', '#ffd84a']]
      .forEach(([line, c], i) => drawText(g, line, x, y + i * 11, c, { align: 'center', alpha: 0.8 }));
  }

  // Everything upright is sorted by its feet.
  const list = [];
  for (const c of m.props) if (seen(c.x, c.y)) list.push([c.y, () => drawSprite(g, c.spr, c.x, c.y)]);
  for (const r of m.rooms) {
    for (const l of r.lamps) if (seen(l.x, l.y)) list.push([l.y, () => drawBrazier(g, l, theme.lamp)]);
    if (r.locked) {
      const rise = clamp(r.gateT * 7, 0, 1);
      for (const t of r.gates) list.push([t.y * TILE + 14, () => drawSprite(g, SPR.gate, t.x * TILE + 8, t.y * TILE + 16, { sy: 0.2 + 0.8 * rise })]);
    }
  }
  for (const it of G.items) if (seen(it.x, it.y, 80)) list.push([it.y, () => drawItem(g, it)]);
  for (const e of G.enemies) if (seen(e.x, e.y, 80)) list.push([e.y, () => drawFoe(g, e)]);
  for (const k of G.picks) {
    list.push([k.y, () => {
      drawSprite(g, k.kind === 'coin' ? SPR.coin[Math.floor(G.time * 8 + k.x) % 4] : SPR.heart, k.x, k.y - k.z - (k.kind === 'heart' ? Math.sin(G.time * 4) + 1 : 0));
    }]);
  }
  for (const h of G.herds) if (h.t <= 0) list.push([h.y, () => drawSprite(g, Math.floor(G.time * 12) % 2 ? SPR.deer : SPR.deer2, h.x, h.y, { flip: h.dir < 0 })]);
  for (const s of G.shots) if (s.kind === 'ball' && s.neutral) list.push([s.y + 4, () => drawShot(g, s)]);
  if (p.cap === 'loose' && G.state === 'play') list.push([p.orbit.y + 9, () => drawOrbit(g, p)]);
  list.push([p.y + 0.1, () => drawHero(g, p)]);
  list.sort((a, b) => a[0] - b[0]);
  for (const [, fn] of list) fn();
  drawSwing(g, p);

  for (const b of G.bombs) drawSprite(g, Math.floor(b.t * 16) % 2 ? SPR.bombLive : b.hot ? SPR.bombHot : SPR.bomb, b.x, b.y - b.z);

  drawFog(g, theme.void, vx, vy);
  g.restore();

  // Darkness with dithered holes for light.
  darkG.globalCompositeOperation = 'source-over';
  darkG.clearRect(0, 0, V.W, V.H);
  darkG.fillStyle = `rgba(14,8,34,${theme.dark})`;
  darkG.fillRect(0, 0, V.W, V.H);
  darkG.globalCompositeOperation = 'destination-out';
  const light = (x, y, r, dim = 0) => {
    if (dim >= 1 || !seen(x, y, r)) return;
    darkG.globalAlpha = 1 - dim;
    darkG.drawImage(lightMask(r), Math.round(x - vx - r), Math.round(y - vy - r));
    darkG.globalAlpha = 1;
  };
  light(p.x, p.y - 8, 112);
  for (const r of m.rooms) for (const l of r.lamps) light(l.x, l.y - 10, 48 + Math.round(Math.sin(G.time * 9 + l.x) * 1.4) * 4, fogAt(l.x, l.y));
  for (const s of G.shots) light(s.x, s.y, 20);
  for (const b of G.bombs) light(b.x, b.y - b.z, 24);
  for (const it of G.items) light(it.x, it.y - 8, it.kind === 'portal' ? 60 : it.kind === 'cap' ? 48 : 32, fogAt(it.x, it.y));
  for (const b of bulbs) if (fogAt(b.x, b.y) < 0.5) darkG.clearRect(Math.round(b.x - vx), Math.round(b.y - vy), 2, 3);
  if (G.boss) light(G.boss.x, G.boss.y - 14, 64);
  g.drawImage(darkC, 0, 0);

  g.save();
  g.translate(-vx, -vy);
  for (const r of m.rooms) for (const l of r.lamps) if (seen(l.x, l.y)) glow(g, l.x, l.y - 10, 32, theme.lamp, 0.13 * (1 - fogAt(l.x, l.y)));
  for (const it of G.items) {
    if (it.kind === 'portal') glow(g, it.x, it.y - 10, 44, '#ffd84a', 0.16);
    if (it.kind !== 'cap') continue;
    // A shaft of light from above, with sparks drifting up the pillar.
    glow(g, it.x, it.y - 24, 40, '#ffd84a', 0.2);
    g.fillStyle = '#ffd84a';
    for (let k = 0; k < 14; k++) { g.globalAlpha = 0.13 * (1 - k / 14); g.fillRect(Math.round(it.x) - 9, Math.round(it.y) - 44 - k * 4, 18, 4); }
    g.globalAlpha = 1;
    for (let k = 0; k < 5; k++) {
      const u = (G.time * 0.45 + k * 0.2) % 1;
      rect(g, it.x + Math.sin(k * 2.4 + it.x) * 12, it.y - 4 - u * 44, 1, 2, u > 0.7 ? '#d69a24' : '#fdf6ec');
    }
  }

  for (const s of G.shots) if (!(s.kind === 'ball' && s.neutral)) drawShot(g, s);
  // A spin sped past full shows how far, over his head.
  if (p.hat.mode === 'spin' && p.hat.vigor >= 1.05) drawText(g, `x${p.hat.vigor.toFixed(1)}`, p.x, p.y - 38, p.hat.vigor >= 2 ? '#ff7a66' : '#ffd84a', { align: 'center' });
  if (p.hat.mode === 'spin' && p.hat.charge >= 1 && Math.floor(G.time * 12) % 2) { g.fillStyle = '#ffd84a'; ring(g, p.hat.tip.x, p.hat.tip.y, p.hat.radius() + 3); }

  for (const q of G.parts) {
    const s = q.life / q.max > 0.4 ? q.s : 1;
    g.fillStyle = q.c;
    g.fillRect(Math.round(q.x), Math.round(q.y), s, s);
  }
  for (const r of G.rings) {
    g.fillStyle = r.c;
    const rad = lerp(r.r, r.to, 1 - Math.pow(1 - r.t / r.life, 2));
    ring(g, r.x, r.y, rad); ring(g, r.x, r.y, rad - 1);
  }
  for (const z of G.zaps) {
    let x = z.x0, y = z.y0;
    g.fillStyle = z.c || '#fff3b0';
    for (let i = 1; i <= 5; i++) {
      const wob = i < 5 ? 5 : 0, nx = lerp(z.x0, z.x1, i / 5) + rand(-wob, wob), ny = lerp(z.y0, z.y1, i / 5) + rand(-wob, wob);
      pixLine(g, x, y, nx, ny, 2);
      x = nx; y = ny;
    }
  }
  for (const e of G.enemies) {
    if (e.spawn <= 0 && e.state.startsWith('tell')) drawText(g, '!', e.x, e.y - e.h - 14 - e.lift, '#ffd84a', { align: 'center' });
  }
  for (const f of G.floats) {
    const rise = 14 * (1 - Math.pow(1 - f.t / f.life, 2));
    drawText(g, f.text, f.x, f.y - rise, f.color, { align: 'center', scale: f.big && f.t < 0.07 ? 2 : 1 });
  }
  if (G.state === 'play') drawAim(g, p);
  g.restore();
}

function drawBrazier(g, l, color) {
  drawSprite(g, SPR.brazier, l.x, l.y);
  const t = Math.floor(G.time * 9 + l.x);
  for (let i = 0; i < 4; i++) {
    const h = 3 + ((t * 7 + i * 5) % 4) + (i === 1 || i === 2 ? 2 : 0);
    rect(g, l.x - 4 + i * 2, l.y - 7 - h, 2, h, i % 2 ? color : '#f08a24');
    rect(g, l.x - 4 + i * 2, l.y - 8, 2, 2, '#fdf6ec');
  }
}

// Four corner ticks show where the crack will land.
function drawAim(g, p) {
  const a = p.anchor, r = p.hat.len * 1.12 * (1 + 0.25 * p.hat.charge);
  const x = Math.round(a.x + Math.cos(p.aim) * r), y = Math.round(a.y + Math.sin(p.aim) * r);
  const s = 5 + Math.round(p.hat.charge * 3), c = p.hat.charge >= 1 ? '#ffd84a' : '#fdf6ec';
  g.globalAlpha = 0.75;
  for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    rect(g, x + i * s - (i > 0 ? 1 : 0), y + j * s, 2, 1, c);
    rect(g, x + i * s, y + j * s - (j > 0 ? 1 : 0), 1, 2, c);
  }
  g.globalAlpha = 1;
}

function drawCursor(g) {
  if (Input.aimMode !== 'mouse') return;
  const x = Math.round(Input.mouse.x), y = Math.round(Input.mouse.y);
  for (const [c, o] of [[OUTLINE, 1], ['#ffd84a', 0]]) {
    rect(g, x - 4 - o, y - o, 3 + o * 2, 1 + o * 2, c); rect(g, x + 2 - o, y - o, 3 + o * 2, 1 + o * 2, c);
    rect(g, x - o, y - 4 - o, 1 + o * 2, 3 + o * 2, c); rect(g, x - o, y + 2 - o, 1 + o * 2, 3 + o * 2, c);
  }
}

// ---------- HUD ----------
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

function drawHud(g) {
  const p = G.player;
  for (let i = 0; i < p.maxHp / 2; i++) {
    const v = p.hp - i * 2, low = p.hp <= 2 && Math.floor(G.time * 5) % 2 ? 1 : 0;
    const s = v >= 2 ? SPR.heart : v === 1 ? SPR.heartHalf : SPR.heartEmpty;
    g.drawImage(s.c, 5 + (i % 8) * 12, 5 + Math.floor(i / 8) * 11 - (v > 0 ? low : 0));
  }
  const y = 18 + Math.floor((p.maxHp / 2 - 1) / 8) * 11;
  g.drawImage(SPR.coin[0].c, 5, y);
  drawText(g, String(p.gold), 18, y + 2, '#ffd84a');
  // Dash meter
  const w = p.maxDash > 1 ? 10 : 26;
  for (let i = 0; i < p.maxDash; i++) {
    const x = 5 + i * (w + 3), ready = i < p.dashes;
    rect(g, x, y + 13, w + 2, 4, OUTLINE);
    rect(g, x + 1, y + 14, ready ? w : i === p.dashes ? w * (1 - p.dashWait / p.dashCd) : 0, 2, ready ? '#8fdc5c' : '#8a8ea8');
  }

  let rx = 5;
  let over = null;
  const point = (id, w) => { const m = Input.mouse; if (Input.aimMode === 'mouse' && m.x >= rx - 2 && m.x < rx + w && m.y >= V.H - 21) over = { id, x: rx }; };
  const badge = (id, merged) => {
    point(id, 15);
    if (merged) { rect(g, rx - 1, V.H - 19, 15, 16, '#c9d3e8'); rect(g, rx, V.H - 18, 13, 14, '#2a1f3a'); }
    g.drawImage(SPR.icon[id].c, rx, V.H - 17);
    if (id === 'steady' && p.streak > 0) drawText(g, String(Math.min(p.streak, 10)), rx + 8, V.H - 9, '#ffd84a');
    rx += 17;
  };
  if (p.cap) { point(p.cap, 19); capIcon(g, p.cap, rx, V.H - 17); rx += 21; }
  // A silver frame means merged.
  for (const id in p.relics) badge(id, p.relics[id] === 2);

  drawMinimap(g);

  if (G.boss && G.boss.spawn <= 0) {
    const bw = Math.min(220, V.W - 60), x = Math.round((V.W - bw) / 2), by = V.H - 30;
    drawText(g, G.boss.def.name, V.W / 2, by - 10, '#fdf6ec', { align: 'center' });
    rect(g, x - 1, by - 1, bw + 2, 8, OUTLINE);
    rect(g, x, by, bw, 6, '#4a2030');
    const full = (bw * Math.max(0, G.boss.hp)) / G.boss.maxHp, safe = G.boss.shield;
    rect(g, x, by, full, 6, safe ? '#5a7a9a' : '#d8323c');
    rect(g, x, by, full, 2, safe ? '#a9c4dc' : '#ff7a66');
    // Marks show where the fight changes.
    for (const k of G.boss.id === 'santa' ? [0.6, 0.25] : [0.5]) rect(g, x + bw * k, by, 1, 6, OUTLINE);
  }
  if (G.paused) return;
  if (G.tutorial) drawLesson(g);
  const far = !over && !G.near && hoveredItem();
  if (over) drawCard(g, relicCard(over.id), over.x);
  else if (G.near) drawTooltip(g, G.near); else if (far) drawTooltip(g, far, true);
  if (G.toast) drawToast(g, G.toast);
  if (G.banner) {
    const b = G.banner, a = clamp(Math.min(b.t * 4, (b.life - b.t) * 3), 0, 1);
    const s = textWidth(b.title) * 2 < V.W - 20 ? 2 : 1;
    g.globalAlpha = a * 0.6;
    rect(g, 0, V.H * 0.22 - 8, V.W, 42, '#1a1423');
    g.globalAlpha = 1;
    drawText(g, b.title, V.W / 2, V.H * 0.22, b.c, { align: 'center', scale: s, alpha: a });
    drawText(g, b.sub, V.W / 2, V.H * 0.22 + 20, '#fdf6ec', { align: 'center', alpha: a });
  }
}

function drawMinimap(g) {
  const m = G.map, cw = 10, ch = 8, x0 = V.W - GW * cw - 6, y0 = 6;
  const known = (r) => r.seen || r.links.some((l) => l.seen);
  for (const r of m.rooms) {
    if (!known(r)) continue;
    const x = x0 + r.gx * cw, y = y0 + r.gy * ch;
    for (const l of r.links) {
      if (!known(l) || !(r.seen || l.seen)) continue;
      if (l.gx > r.gx) rect(g, x + 8, y + 2, 3, 2, '#8a8ea8');
      if (l.gy > r.gy) rect(g, x + 3, y + 6, 2, 3, '#8a8ea8');
    }
  }
  for (const r of m.rooms) {
    if (!known(r)) continue;
    const x = x0 + r.gx * cw, y = y0 + r.gy * ch, here = r === G.player.room;
    rect(g, x - 1, y - 1, 10, 8, here ? '#fdf6ec' : OUTLINE);
    rect(g, x, y, 8, 6, !r.seen ? '#3a3048' : r.cleared ? '#6a5f86' : '#9c1f3a');
    const c = { shop: '#ffd84a', treasure: '#8fdc5c', trial: '#e078b8', exit: '#6fd3f2', boss: '#ff7a66' }[r.kind];
    if (c && (r.seen || r.kind === 'boss' || r.kind === 'trial')) rect(g, x + 3, y + 2, 2, 2, c);
  }
}

// The item under the mouse, so a relic can be read from across the room.
function hoveredItem() {
  if (Input.aimMode !== 'mouse') return null;
  const x = Input.mouse.x + G.view.x, y = Input.mouse.y + G.view.y;
  return G.items.find((it) => ['relic', 'cap', 'purse', 'brew', 'look'].includes(it.kind) && Math.abs(x - it.x) < 11 && y < it.y + 4 && y > it.y - 34 && fogAt(it.x, it.y) < 0.4);
}

// What a carried relic or capstone does.
function relicCard(id) {
  if (CAPS[id]) return { title: CAPS[id].name, desc: CAPS[id].desc, extra: ['From Krampus. Only one per run.'] };
  const r = RELICS[id], two = G.player.rank(id) === 2;
  return { title: r.name + (two ? ' (merged)' : ''), desc: two ? r.merged : r.desc, extra: two ? [] : ['Merged: ' + (Found.has('merged', id) ? r.merged : '???')] };
}

function drawTooltip(g, it, far) {
  let title, desc, verb;
  const extra = [];
  if (it.kind === 'relic') {
    const r = RELICS[it.id], owned = G.player.rank(it.id) === 1, known = Found.has('merged', it.id), old = replacedBy(it.id, G.player);
    title = owned ? r.name + ' (second copy)' : r.name;
    desc = owned ? 'Merges with yours: ' + (known ? r.merged : '???') : r.desc;
    if (!owned) extra.push('Merged: ' + (known ? r.merged : '???'));
    if (old) extra.push(`You can wear one wool. This replaces your ${G.player.rank(old) === 2 ? 'merged ' : ''}${RELICS[old].name}.`);
    verb = it.price ? `E: Buy for ${it.price}` : 'E: Take';
    if (it.trial && !it.trial.cleared) verb = 'E: Fight three waves for it';
  }
  if (it.kind === 'cap') { title = CAPS[it.id].name; desc = CAPS[it.id].desc; extra.push('From Krampus. Only one per run.'); verb = Found.has('caps', it.id) ? 'E: Take' : 'E: Take, and unlock for good'; }
  if (it.kind === 'purse') { title = 'Purse'; desc = `${PURSE} gold instead.`; verb = 'E: Take'; }
  if (it.kind === 'brew') { title = 'Bowl of Clover'; desc = 'Heals two shamrocks.'; verb = `E: Buy for ${it.price}`; }
  if (it.kind === 'look') { title = 'A present from Santa'; desc = `${LOOKS[it.slot][it.look].name} ${SLOTS[it.slot].toLowerCase()}, to wear from now on.`; verb = 'E: Take'; }
  if (it.kind === 'portal') { title = 'End of the rainbow'; desc = it.home ? 'Home, with the hat.' : G.tutorial ? 'Your first run starts here.' : `On to floor ${G.floor + 1}.`; verb = 'E: Jump in'; }
  if (far) verb = it.price ? `Costs ${it.price}. Walk up to it` : 'Walk up to it';
  drawCard(g, { title, desc, extra, verb, poor: it.price > G.player.gold });
}

// A panel above the relic row: centred, or at x when that is given.
function drawCard(g, { title, desc, extra = [], verb, poor }, left) {
  const lines = wrapText(desc, 190), from = lines.length;
  for (const e of extra) lines.push(...wrapText(e, 190));
  const w = Math.max(textWidth(title), verb ? textWidth(verb) : 0, ...lines.map(textWidth)) + 14, h = (verb ? 28 : 20) + lines.length * 10;
  const x = left === undefined ? Math.round((V.W - w) / 2) : clamp(left - 2, 4, V.W - w - 4), y = V.H - h - 22;
  panel(g, x, y, w, h);
  drawText(g, title, x + 7, y + 6, '#ffd84a');
  lines.forEach((l, i) => drawText(g, l, x + 7, y + 17 + i * 10, i < from ? '#fdf6ec' : '#8fa0c4', { outline: false }));
  if (verb) drawText(g, verb, x + 7, y + 17 + lines.length * 10, poor ? '#ff7a66' : '#8fdc5c', { outline: false });
}

function drawToast(g, t) {
  const a = clamp(Math.min(t.t * 5, (t.life - t.t) * 3), 0, 1);
  const lines = wrapText(t.desc, 240), w = Math.max(textWidth(t.name), ...lines.map(textWidth)) + 34, h = 18 + lines.length * 10;
  const x = Math.round((V.W - w) / 2), y = Math.round((G.near ? 40 : V.H - 22 - h) + (1 - a) * 12);
  g.globalAlpha = a;
  panel(g, x, y, w, h);
  if (CAPS[t.icon]) capIcon(g, t.icon, x + 7, y + 8); else g.drawImage(SPR.icon[t.icon].c, x + 7, y + 8);
  g.globalAlpha = 1;
  drawText(g, t.name, x + 26, y + 6, '#ffd84a', { alpha: a });
  lines.forEach((l, i) => drawText(g, l, x + 26, y + 16 + i * 10, '#fdf6ec', { alpha: a, outline: false }));
}

// ---------- screens ----------
let titleBg = null, logoC = null;

function makeLogo(text, s) {
  const gap = Math.round(s / 2), w = textWidth(text) * s + gap * (text.length - 1) + 8, h = 7 * s + 12;
  const [c, g] = makeCanvas(w, h);
  const cells = [];
  let x = 0;
  for (const ch of text) {
    glyph(ch).forEach((bits, i) => { for (let b = 0; b < 7; b++) if (bits & (1 << b)) cells.push([x + i, b, !(bits & (1 << (b - 1))) || b === 0]); });
    x += glyph(ch).length + 1 + gap / s;
  }
  const at = (cx, cy) => [Math.round(4 + cx * s), 6 + cy * s];
  for (const [cx, cy] of cells) { const [px, py] = at(cx, cy); rect(g, px - 2, py - 2, s + 4, s + 6, '#1a1423'); }
  for (const [cx, cy] of cells) { const [px, py] = at(cx, cy); rect(g, px, py + 2, s, s, '#12503c'); }
  const greens = ['#b6f06a', '#8fdc5c', '#6fcf52', '#54c04c', '#3fae4a', '#2f9448', '#1f7a45'];
  for (const [cx, cy] of cells) { const [px, py] = at(cx, cy); rect(g, px, py, s, s, greens[cy]); }
  // Snow settles on every ledge.
  const r = new RNG(7);
  for (const [cx, cy, topMost] of cells) {
    if (!topMost) continue;
    const [px, py] = at(cx, cy);
    for (let i = 0; i < s; i++) rect(g, px + i, py - 2, 1, 2 + r.int(0, 2), '#fdf6ec');
    rect(g, px, py - 2, s, 1, '#ffffff');
  }
  return c;
}

function makeTitleBg() {
  const [c, g] = makeCanvas(V.W, V.H);
  const bands = ['#0f1230', '#141a3e', '#1b2450', '#243264', '#314478', '#44608e'].map(hexRgb);
  const img = g.createImageData(V.W, V.H);
  for (let y = 0; y < V.H; y++) {
    for (let x = 0; x < V.W; x++) {
      // Dithered sky with a faint green aurora.
      const f = (y / V.H) * (bands.length - 1) + (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 0.9;
      let col = bands[clamp(Math.round(f), 0, bands.length - 1)];
      const au = Math.sin(x * 0.021 + Math.sin(x * 0.05) * 1.3) * 14 + V.H * 0.3, d = y - au;
      if (d > 0 && d < 34 && BAYER[(y & 3) * 4 + (x & 3)] / 16 < 0.42 * (1 - d / 34)) col = mix(col, [63, 174, 120], 0.55);
      const i = (y * V.W + x) * 4;
      img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const r = new RNG(11);
  for (let i = 0; i < 70; i++) rect(g, r.int(0, V.W), r.int(0, V.H * 0.55), 1, 1, r.pick(['#fdf6ec', '#8fa0c4', '#ffd84a']));
  const hill = (base, amp, f, ph, cols) => {
    for (let x = 0; x < V.W; x++) {
      const y = Math.round(base + Math.sin(x * f + ph) * amp + Math.sin(x * f * 2.7 + ph) * amp * 0.3);
      rect(g, x, y, 1, V.H - y, cols[1]);
      rect(g, x, y, 1, 3, cols[0]);
    }
  };
  const pines = (base, n, col) => {
    for (let i = 0; i < n; i++) {
      const x = r.int(0, V.W), h = r.int(10, 22), y = base + r.int(-3, 6);
      for (let k = 0; k < h; k++) { const w = 1 + Math.floor((k % 6) * 0.7 + k * 0.22); rect(g, x - w, y - h + k, w * 2 + 1, 1, k % 6 === 0 ? '#8fa0c4' : col); }
    }
  };
  hill(V.H * 0.68, 12, 0.018, 1, ['#5a73a6', '#34477a']);
  pines(V.H * 0.7, Math.round(V.W / 14), '#1c2c52');
  hill(V.H * 0.76, 8, 0.024, 3.4, ['#9fb4da', '#5f78ac']);
  hill(V.H * 0.84, 5, 0.012, 0.4, ['#fdf6ec', '#c9d3e8']);
  return c;
}

const Demo = {
  hat: null, t: 0, aim: 0.2, x: 0, y: 0, face: 1, ring: 0, n: 0,
  step(dt) {
    if (!this.hat) { this.hat = new Hat(80, 60); this.hat.len = 62; }
    this.t += dt;
    this.ring = Math.max(0, this.ring - dt);
    const h = this.hat;
    if (h.mode === 'idle' && this.t > 1.5) {
      this.t = 0; this.n++;
      if (this.n % 3 === 0) h.startSpin();
      else { this.face = this.n % 2 ? 1 : -1; this.aim = this.face > 0 ? -0.15 : Math.PI + 0.15; h.startLash(this.aim, 0, 1); Sfx.swish(); }
    }
    if (h.mode === 'spin' && this.t > 1.15) { this.t = 0; this.aim = this.face > 0 ? -0.1 : Math.PI + 0.1; h.startLash(this.aim, 1, 1); h.charge = 0; Sfx.swish(0.7); }
    h.update(dt, 110, 61, this.face, 80, this);
  },
  contact() {}, done() {}, charged() {}, crack(h) { this.ring = 0.16; Sfx.crack(h.power > 0.5); },
  draw(g, cx, footY, s) {
    const [c, q] = this.buf || (this.buf = makeCanvas(220, 100));
    q.clearRect(0, 0, 220, 100);
    shadow(q, 110, 80, 7);
    wearHat(q, this.hat, { pom: LOOK.pom, smear: LOOK.pom[0] }, 110, 80, this.face, G.time % 3 < 0.12 ? SPR.heroBlink : SPR.hero);
    if (this.ring > 0) { q.fillStyle = '#ffd84a'; const rr = 18 * (1 - this.ring / 0.16) + 4; ring(q, this.hat.tip.x, this.hat.tip.y, rr); ring(q, this.hat.tip.x, this.hat.tip.y, rr - 1); }
    g.drawImage(c, Math.round(cx - 110 * s), Math.round(footY - 80 * s), 220 * s, 100 * s);
  },
};

const flakes = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), v: rand(0.04, 0.12), s: Math.random() < 0.25 ? 2 : 1, p: rand(0, 9) }));
function drawSnow(g, n = flakes.length, c = '#fdf6ec') {
  for (const f of flakes.slice(0, n)) {
    const y = (f.y + G.time * f.v) % 1, x = (f.x + Math.sin(G.time * 0.6 + f.p) * 0.02 + G.time * 0.008 + 1) % 1;
    rect(g, x * V.W, y * V.H, f.s, f.s, c);
  }
}

function drawTitle(g) {
  if (!titleBg) { titleBg = makeTitleBg(); logoC = makeLogo('WHIPRECHAUN', clamp(Math.floor((V.W - 24) / 69), 2, 5)); }
  g.drawImage(titleBg, 0, 0);
  const ground = Math.round(V.H * 0.86);
  if (Menu.page === 'main') Demo.draw(g, V.W / 2 + 64, ground, 2);
  drawSnow(g);
  const ly = Math.round(V.H * 0.09 + Math.sin(G.time * 1.4) * 1.5);
  g.drawImage(logoC, Math.round((V.W - logoC.width) / 2), ly);
  drawText(g, 'He stole Santa\'s hat. It hits back.', V.W / 2, ly + logoC.height + 5, '#fdf6ec', { align: 'center' });
  Menu.draw(g);
}

// A two-column list. W/S, the arrows or the mouse pick an entry, and its details show below.
function drawList(g, list, top, gap = 15) {
  const rows = Math.ceil(list.length / 2), x0 = Math.round(V.W / 2 - 150);
  const spot = (i) => [x0 + Math.floor(i / rows) * 152, top + (i % rows) * gap];
  if (Input.aimMode === 'mouse') {
    list.forEach((o, i) => {
      const [x, y] = spot(i);
      if (Input.mouse.x > x - 4 && Input.mouse.x < x + 144 && Input.mouse.y > y - 4 && Input.mouse.y < y + 11) G.pick = i;
    });
  }
  G.pick = ((G.pick % list.length) + list.length) % list.length;
  list.forEach((o, i) => {
    const [x, y] = spot(i);
    if (i === G.pick) rect(g, x - 4, y - 4, 148, gap, '#4a3148');
    if (CAPS[o.icon]) capIcon(g, o.icon, x, y - 2); else if (o.icon) g.drawImage(SPR.icon[o.icon].c, x, y - 2); else drawText(g, '?', x + 4, y, '#4a4a64');
    drawText(g, o.name, x + 17, y, o.color || '#ffd84a');
  });
  let y = top + rows * gap + 6;
  for (const [text, color] of list[G.pick].notes) for (const l of wrapText(text, 290)) { drawText(g, l, V.W / 2, y, color, { align: 'center' }); y += 10; }
}

const capEntry = (id) => ({ icon: id, name: CAPS[id].name, color: '#8fdc5c', notes: [[CAPS[id].desc, '#fdf6ec']] });

function drawRecord(g) {
  g.globalAlpha = 0.94; rect(g, 0, 0, V.W, V.H, '#120c1c'); g.globalAlpha = 1;
  drawText(g, 'RECORD', V.W / 2, 8, '#ffd84a', { align: 'center', scale: 2 });
  const dim = '#8a8ea8', list = byName(RELICS).map((id) => {
    const r = RELICS[id];
    if (!Found.has('seen', id)) return { name: '???', color: dim, notes: [['Not found yet.', dim]] };
    return { icon: id, name: r.name, notes: [[r.desc, '#fdf6ec'], ['Merged: ' + (Found.has('merged', id) ? r.merged : '???'), '#8fa0c4']] };
  });
  list.push(...byName(CAPS).map((id) => (Found.has('caps', id) ? capEntry(id) : { name: '???', color: dim, notes: [['Krampus keeps this one in his sack.', dim]] })));
  drawList(g, list, 30, 14);
  drawText(g, 'Esc: Back', V.W / 2, V.H - 13, dim, { align: 'center' });
}

function drawPause(g) {
  g.globalAlpha = 0.72; rect(g, 0, 0, V.W, V.H, '#120c1c'); g.globalAlpha = 1;
  drawText(g, 'PAUSED', V.W / 2, 12, '#ffd84a', { align: 'center', scale: 2 });
  const p = G.player, ids = byName(RELICS).filter((id) => p.has(id));
  const list = ids.map((id) => {
    const r = RELICS[id], two = p.rank(id) === 2;
    return { icon: id, name: r.name + (two ? ' (merged)' : ''), notes: two ? [[r.merged, '#fdf6ec']] : [[r.desc, '#fdf6ec'], ['Merged: ' + (Found.has('merged', id) ? r.merged : '???'), '#8fa0c4']] };
  });
  if (p.cap) list.push(capEntry(p.cap));
  if (!list.length) {
    [['Move', 'W A S D'], ['Whip', 'Click, or arrows (two for diagonals)'], ['Wind up', 'Hold, then release'], ['Dash', 'Space, Shift or right click'], ['Use', 'E'], ['Mute', 'M']].forEach(([a, b], i) => {
      drawText(g, a, V.W / 2 - 12, 44 + i * 13, '#8fdc5c', { align: 'right' });
      drawText(g, b, V.W / 2, 44 + i * 13);
    });
    drawText(g, 'Hit with the very tip of the hat for double damage.', V.W / 2, 130, '#c9d3e8', { align: 'center' });
  } else {
    drawList(g, list, 38);
  }
  drawText(g, 'Esc: Resume    R: New run    Q: Main menu    M: ' + (Sfx.muted ? 'Unmute' : 'Mute'), V.W / 2, V.H - 18, '#fdf6ec', { align: 'center' });
}

function drawEnd(g, won) {
  const a = clamp((G.deadT - (won ? 0 : 0.8)) * 2, 0, 1);
  if (!won) { g.globalAlpha = a * 0.75; rect(g, 0, 0, V.W, V.H, '#120c1c'); g.globalAlpha = 1; }
  if (a <= 0) return;
  const y = Math.round(V.H * 0.14);
  drawText(g, won ? 'HAT SECURED' : 'OUT OF LUCK', V.W / 2, y, won ? '#8fdc5c' : '#ff7a66', { align: 'center', scale: 3, alpha: a });
  drawText(g, won ? 'Santa buys a new one. Yours is warmer anyway.' : 'The hat waits for the next leprechaun.', V.W / 2, y + 30, '#fdf6ec', { align: 'center', alpha: a });
  const res = G.result || { score: 0, coins: 0, reward: 1 };
  const rows = [['Score', res.score], ['Coins for the menu', `+${res.coins}${res.reward > 1 ? ` (x${res.reward.toFixed(2)})` : ''}`], ['Floor', `${G.floor} of ${LAST_FLOOR}`], ['Time', clock(G.runTime)], ['Foes whipped', G.kills], ['Cracks landed', G.cracks], ['Seed', G.seed]];
  rows.forEach(([k, v], i) => {
    drawText(g, k, V.W / 2 - 8, y + 48 + i * 12, '#c9d3e8', { align: 'right', alpha: a });
    drawText(g, String(v), V.W / 2 + 4, y + 48 + i * 12, '#ffd84a', { alpha: a });
  });
  if (res.best) drawText(g, 'New best score!', V.W / 2, y + 48 + rows.length * 12 + 2, '#8fdc5c', { align: 'center', alpha: a });
  if (G.deadT > 1.2) Menu.zones().forEach((z, i) => Menu.button(g, z, i));
}

function render() {
  const g = ctx;
  if (G.state === 'title') drawTitle(g);
  else if (G.state === 'win') {
    if (!titleBg) titleBg = makeTitleBg();
    g.drawImage(titleBg, 0, 0);
    drawSnow(g);
    drawEnd(g, true);
  } else {
    drawWorld(g);
    if (G.map.theme === 'workshop' || G.map.theme === 'hall') drawSnow(g, 40, '#9fb4da');
    if (G.flash > 0) { g.globalAlpha = G.flash; rect(g, 0, 0, V.W, V.H, '#d8323c'); g.globalAlpha = 1; }
    drawHud(g);
    if (G.state === 'dead') drawEnd(g, false);
    if (G.paused) drawPause(g);
  }
  if (G.fade > 0) {
    // Blocky iris wipe
    const n = 12, cols = Math.ceil(V.W / n), rws = Math.ceil(V.H / n);
    for (let y = 0; y < rws; y++) for (let x = 0; x < cols; x++) {
      const d = hyp(x - cols / 2, y - rws / 2) / hyp(cols / 2, rws / 2);
      const s = clamp((G.fade * 2 - (1 - d)) * n, 0, n);
      if (s > 0) rect(g, x * n + (n - s) / 2, y * n + (n - s) / 2, Math.ceil(s), Math.ceil(s), '#0d0a14');
    }
  }
  drawCursor(g);
}
