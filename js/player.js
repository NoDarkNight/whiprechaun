'use strict';
// The leprechaun: movement, dash, and what the hat does when it touches things.

class Player {
  constructor() {
    Object.assign(this, {
      x: 0, y: 0, vx: 0, vy: 0, kx: 0, ky: 0, face: 1, aim: 0, walk: 0, moving: false, room: null,
      hp: 6, maxHp: 6, inv: 0, gold: 0, goldTotal: 0, relics: {}, cap: null,
      dmg: 10, whipSpeed: 1, speed: 92, dashCd: 0.75, magnet: 30,
      dashT: 0, dashWait: 0, dashes: 1, maxDash: 1, dashA: 0, ghosts: [],
      buffer: 0, rest: 0, streak: 0, crackHit: [], mark: null,
      release: false, banked: 0, spinHits: 0, useful: false, brushed: new Map(), rush: 0, orbit: { a: 0, r: 20, x: 0, y: 0 },
    });
    this.hat = new Hat(0, 0);
  }

  has(id) { return !!this.relics[id]; }
  rank(id) { return this.relics[id] || 0; } // 0 none, 1 plain, 2 merged
  take(id) {
    const r = RELICS[id], merged = this.rank(id) > 0, old = replacedBy(id, this);
    if (old) delete this.relics[old];
    this.relics[id] = merged ? 2 : 1;
    this.count(id);
    learn('relic');
    if (!merged && r.apply) r.apply(this);
    Found.add(merged ? 'merged' : 'seen', id);
    G.toast = { icon: id, name: merged ? r.name + ' merged!' : r.name, desc: (merged ? r.merged : r.desc) + (old ? ` It replaces your ${RELICS[old].name}.` : ''), t: 0, life: merged || old ? 5.5 : 4 };
    Sfx.relic();
  }
  count(id) { const t = Save.data.stats.taken; if (!G.tutorial) t[id] = (t[id] || 0) + 1; }
  takeCap(id) {
    this.count(id);
    const isNew = !Found.has('caps', id);
    this.cap = id;
    Found.add('caps', id);
    G.toast = { icon: id, name: CAPS[id].name + (isNew ? ' unlocked!' : ''), desc: CAPS[id].desc, t: 0, life: 5.5 };
    Sfx.relic();
  }
  heal(n) {
    if (this.hp >= this.maxHp) return;
    this.hp = Math.min(this.maxHp, this.hp + n);
    Sfx.heal();
    burst(this.x, this.y - 10, ['#8fdc5c', '#3fae4a'], 12, 60, { up: 30, life: 0.7 });
  }

  // Where the hat joins the head.
  get anchor() {
    const bob = this.moving && this.dashT <= 0 ? Math.abs(Math.sin(this.walk * 9)) * 1.5 : 0;
    return { x: this.x - this.face * (this.dashT > 0 ? 2 : 0), y: this.y - 19 - bob };
  }

  update(dt) {
    const mv = Input.move(), hat = this.hat;
    for (const k of ['inv', 'dashWait', 'rest', 'buffer']) this[k] = Math.max(0, this[k] - dt);
    // Dashes come back one at a time.
    if (this.dashes < this.maxDash && this.dashWait <= 0 && ++this.dashes < this.maxDash) this.dashWait = this.dashCd;
    this.updateAim(mv, dt);
    this.updateMove(mv, dt);

    // Whip: a press lashes at once, holding past it winds up, releasing lets fly.
    // The buffer outlasts a full lash, so a click made mid-swing always queues the next one.
    // The exception is the second arrow of a diagonal: that bends the lash already under way.
    if (Input.chorded && hat.mode === 'lash' && !hat.power && hat.t <= CHORD) { hat.goal = this.aim; if (this.has('lockon')) this.findMark(); }
    else if (Input.attackPressed()) this.buffer = 0.34;
    if (hat.mode === 'idle' && this.rest <= 0) {
      if (this.buffer > 0) { this.lash(0); this.buffer = 0; } else if (Input.attackHeld()) hat.startSpin();
    } else if (hat.mode === 'spin' && !Input.attackHeld()) this.lash(hat.charge);

    if (hat.mode === 'lash' && hat.t < hat.dur * 0.6) this.followMark();
    const a = this.anchor;
    hat.update(dt, a.x, a.y, this.face, this.y, this);
    if (this.cap === 'loose') this.updateOrbit(dt);
  }

  updateAim(mv, dt) {
    const a = this.anchor;
    if (Input.keyAim(dt)) this.aim = Input.lastKeyAim;
    else if (Input.aimMode === 'mouse') this.aim = Math.atan2(Input.mouse.y + G.view.y - a.y, Input.mouse.x + G.view.x - a.x);
    else if (mv.any && !Input.attackHeld() && this.hat.mode === 'idle' && this.buffer <= 0) this.aim = Math.atan2(mv.y, mv.x);
    if (Math.abs(Math.cos(this.aim)) > 0.08) this.face = Math.cos(this.aim) < 0 ? -1 : 1;
  }

  updateMove(mv, dt) {
    if (Input.hit('Space', 'ShiftLeft', 'ShiftRight', 'Mouse2') && this.dashes > 0 && this.dashT <= 0) {
      this.dashA = mv.any ? Math.atan2(mv.y, mv.x) : this.aim;
      this.dashT = 0.17;
      if (this.dashes-- === this.maxDash) this.dashWait = this.dashCd;
      Sfx.dash();
      burst(this.x, this.y, ['#fdf6ec', '#8fdc5c'], 8, 60, { up: 10 });
    }
    if (this.dashT > 0) {
      this.dashT -= dt;
      this.vx = Math.cos(this.dashA) * this.speed * 3.3;
      this.vy = Math.sin(this.dashA) * this.speed * 3.3;
      this.ghosts.push({ x: this.x, y: this.y, face: this.face, life: 0.22 });
      if (this.dashT <= 0) { this.inv = Math.max(this.inv, 0.1); this.vx *= 0.3; this.vy *= 0.3; }
      for (const c of G.map.props) if (c.kind === 'crate' && hyp(c.x - this.x, c.y - this.y) < 12) breakCrate(c);
    } else {
      // Out of a fight he breaks into a run, so crossing cleared rooms is quick.
      this.rush = G.map.rooms.some((r) => r.locked) || !mv.any ? 0 : Math.min(1, this.rush + 0.04);
      const spd = this.speed * (this.hat.mode === 'spin' ? 0.72 : 1 + 0.7 * this.rush);
      this.vx += (mv.x * spd - this.vx) * 0.28;
      this.vy += (mv.y * spd - this.vy) * 0.28;
    }
    for (const g of this.ghosts) g.life -= dt;
    this.ghosts = this.ghosts.filter((g) => g.life > 0);

    this.kx *= 0.86; this.ky *= 0.86;
    moveBody(this, (this.vx + this.kx) * dt, (this.vy + this.ky) * dt, 4);
    for (const c of G.map.props) {
      if (c.kind !== 'crate') continue;
      const dx = this.x - c.x, dy = (this.y - c.y) * 1.4, d = hyp(dx, dy);
      if (d < 10 && d > 0.01) moveBody(this, (dx / d) * (10 - d), (dy / d) * (10 - d), 4);
    }
    this.moving = mv.any;
    if (mv.any) {
      const was = Math.floor(this.walk * 3);
      this.walk += dt * (1 + 0.4 * this.rush);
      if (Math.floor(this.walk * 3) !== was) burst(this.x, this.y, ['#8a8ea8'], 1, 14, { up: 6, life: 0.3, size: 1 });
    }
  }

  // ---------- whipping ----------
  lash(power) {
    const hat = this.hat;
    this.release = hat.mode === 'spin';
    this.banked = this.release ? this.spinHits : 0;
    this.spinHits = 0;
    this.useful = false;
    this.brushed = new Map();
    this.crackHit = [];
    hat.stretch = 1;
    hat.startLash(this.aim, power < 0.25 ? 0 : power, this.whipSpeed);
    hat.charge = 0;
    this.mark = null;
    if (this.has('lockon')) this.findMark();
    Sfx.swish(power > 0.5 ? 0.7 : 1);
  }

  // Lock-on: the best target in a cone around the aim, among foes and anything that can be batted.
  findMark() {
    const a = this.anchor, hat = this.hat, reach = hat.len * 1.12 * (1 + 0.25 * hat.power);
    let best = 1e9;
    this.mark = null;
    const consider = (o, x, y, bias) => {
      const d = hyp(x - a.x, y - a.y), off = Math.abs(angDiff(hat.goal, Math.atan2(y - a.y, x - a.x)));
      if (off > 1.05 || d < 24 || d > reach * 1.3) return;
      const score = d + off * 45 + bias;
      if (score < best) { best = score; this.mark = o; }
    };
    for (const e of G.enemies) if (!e.dead && !e.hidden && e.spawn <= 0 && e.z < 14) consider(e, e.x, midY(e), 0);
    for (const q of G.shots) if (!q.friendly && !q.hot) consider(q, q.x + q.vx * hat.dur, q.y + q.vy * hat.dur, q.neutral ? 20 : -25);
    this.followMark();
  }
  followMark() {
    const m = this.mark, hat = this.hat;
    if (!m || m.dead || m.life <= 0) return;
    const left = Math.max(0, hat.dur - hat.t), a = this.anchor, shot = m.life !== undefined;
    const x = m.x + (shot ? m.vx * left : 0), y = shot ? m.y + m.vy * left : midY(m);
    hat.goal = Math.atan2(y - a.y, x - a.x);
    hat.stretch = clamp(hyp(x - a.x, y - a.y) / (hat.len * 1.12 * (1 + 0.25 * hat.power)), 0.4, 1.3);
  }

  // ---------- hat callbacks ----------
  contact(hat) {
    const lash = hat.mode === 'lash';
    if (lash && hat.t > hat.dur + 0.035) return;
    const a = hat.nodes[0], goal = hat.crackPoint(a.x, a.y), { x, y } = hat.tip, r = hat.radius();
    const away = lash ? hat.aim : Math.atan2(y - a.y, x - a.x);
    const snap = lash && hat.t / hat.dur > 0.6 && hyp(x - goal.x, y - goal.y) < 16 + r;
    for (const e of G.enemies) {
      if (!e.dead && hyp(e.x - x, midY(e) - y) < e.r + r + 2.5) this.whip(e, lash ? (snap ? 'crack' : 'pom') : 'spin');
    }
    if (lash || hat.vigor > 0.15) {
      this.batNear(x, y, r, away);
      // A spinning hat bats with its outer half too, each part sending shots outwards.
      if (!lash) for (let i = HAT_N >> 1; i < HAT_N; i += 2) { const n = hat.nodes[i]; this.batNear(n.x, n.y, 2.5, Math.atan2(n.y - a.y, n.x - a.x)); }
    }
    for (const k of G.picks) if (k.kind === 'coin' && hyp(k.x - x, k.y - k.z - y) < r + 9) k.grab = true;
    for (const c of G.map.props) if (c.kind === 'crate' && hyp(c.x - x, c.y - 5 - y) < r + 8) { this.useful = true; breakCrate(c); }

    if (lash && hat.t / hat.dur < 0.3) return;
    const brushes = (px, py, pr) => {
      for (let i = 3; i < HAT_N; i += 2) if (hyp(px - hat.nodes[i].x, py - hat.nodes[i].y) < pr + 2.5) return true;
      return false;
    };
    // While spinning the whole hat sweeps round, so the cloth hits as well as the pom-pom.
    for (const e of G.enemies) if (!e.dead && (!lash || !hat.hits.has(e)) && brushes(e.x, midY(e), e.r)) this.whip(e, lash ? 'cloth' : 'spinCloth');
    for (const c of G.map.props) if (c.kind === 'crate' && brushes(c.x, c.y - 5, 5)) { this.useful = true; breakCrate(c); }
  }

  // Bats every shot and bomb a pom-pom touches.
  batNear(x, y, r, ang) {
    for (const q of G.shots) {
      if (q.friendly || q.fresh > 0 || hyp(q.x - x, q.y - y) > r + q.r + 5) continue;
      if (q.hot) { this.sizzle(q, q.x, q.y); continue; }
      batShot(q, ang);
      this.deflected(x, y, '#ffd84a');
    }
    for (const b of G.bombs) {
      if (b.friendly || hyp(b.x - x, b.y - b.z - 4 - y) > r + 9) continue;
      if (b.hot) { this.sizzle(b, b.x, b.y - b.z - 4); continue; }
      batBomb(b, ang);
      this.deflected(x, y, '#e078b8');
    }
  }

  // Too hot to bat: the wool only sizzles.
  sizzle(q, x, y) {
    if (!(q.hiss > G.time)) { burst(x, y, ['#fdf6ec', '#8a8ea8'], 5, 40, { up: 25, life: 0.4 }); Sfx.thud(); }
    q.hiss = G.time + 0.25;
  }

  deflected(x, y, color) {
    this.useful = true;
    learn('bat');
    Sfx.deflect();
    hitStop(0.035);
    burst(x, y, ['#ffffff', color], 9, 115);
  }

  // kind: 'cloth' (the rope), 'pom', 'crack' (the pom at full stretch), or 'spin' and 'spinCloth' while spinning
  whip(e, kind) {
    const hat = this.hat, seen = hat.hits.get(e);
    if (e.spawn > 0 || e.z > 14) return;
    const a = hat.nodes[0], out = Math.atan2(midY(e) - a.y, e.x - a.x);
    // The cloth hits harder the nearer the foe is to the tip, so standing a step too close is not a dud.
    // While spinning, "near the tip" means near the edge of the circle the hat sweeps.
    const spinning = kind === 'spin' || kind === 'spinCloth', reach = spinning ? hyp(hat.tip.x - a.x, hat.tip.y - a.y) : hat.reach();
    const near = clamp((hyp(e.x - a.x, midY(e) - a.y) / reach - 0.2) / 0.6, 0, 1);
    if (spinning) {
      // Each foe is hit at most once a turn, even one so close it touches the hat all the way round.
      // If the cloth got there first, the pom-pom only adds the difference.
      const cloth = kind === 'spinCloth', now = seen && Math.abs(hat.spinA - seen.a) < TAU * 0.8 ? seen : null;
      if (now && (now.pom || cloth)) return;
      const v = hat.vigor;
      let mul = 1.1 * (0.1 + 0.9 * v);
      if (cloth) mul *= (0.45 + 0.75 * near) * (this.has('yarn') ? 0.5 : 1);
      if (now) {
        now.pom = true;
        if (mul - now.mul > 0.02) this.spinHit(e, mul - now.mul, out);
        return;
      }
      hat.hits.set(e, { a: hat.spinA, mul, pom: !cloth });
      this.spinHits++;
      // Hits tire a spin. With Second Wind they do not, and merged, every hit speeds it up.
      if (this.has('wind')) hat.vigor = this.rank('wind') === 2 ? v + 0.1 : v;
      else hat.vigor = Math.max(0, v - 0.11);
      this.spinHit(e, mul, out, !cloth);
      return;
    }
    if (seen === 'crack' || seen === 'pom' || (seen && kind === 'cloth')) return;
    hat.hits.set(e, kind);

    const brushed = this.brushed.get(e), fresh = e.hp >= e.maxHp || (brushed && brushed.fresh);
    let mul = { cloth: 0.45 + 0.75 * near, pom: 1, crack: 2 }[kind] * (1 + 1.4 * hat.power) * (1 + 0.2 * Math.min(this.banked, 10) * (this.has('finish') ? 1 : 0));
    let kb = { cloth: 70, pom: 140, crack: 210 }[kind];
    if (this.rank('lockon') === 1) mul *= 0.75;
    if (this.has('snowpom')) mul *= 0.75;
    if (this.has('heavy') && !this.release) mul *= 0.7;
    if (this.has('yarn') && kind === 'cloth') mul *= 0.5;
    if (kind === 'crack') {
      if (this.has('steady')) mul *= 1 + 0.12 * Math.min(this.streak, 10);
      if (this.rank('yarn') === 2) kb *= 2.6;
      if (this.cap === 'gambit' && fresh) { mul *= 2.5; floatText(e.x, midY(e) - e.h, 'x2.5', '#ff7a66', { big: true, life: 0.8 }); }
    }
    // If the cloth brushed this foe first, the pom-pom only adds the difference.
    if (kind === 'cloth') this.brushed.set(e, { mul, fresh });
    else if (brushed) mul = Math.max(0.1, mul - brushed.mul);
    if (!hitEnemy(e, this.dmg * mul, kind === 'cloth' ? out : hat.aim, kb, kind)) return;
    if (kind !== 'cloth') this.status(e);
    if (kind === 'crack') {
      this.crackHit.push(e);
      G.cracks++;
      learn('crack');
      if (this.release && hat.power >= 0.95) learn('big');
      hitStop(0.045 + 0.04 * hat.power);
      addShake(2.5 + 3 * hat.power);
    } else if (kind === 'pom') hitStop(0.02);
  }

  // Shared by the whirling hat and the loose pom-pom.
  // Only the pom-pom carries a wool's effect, as when whipping.
  spinHit(e, mul, ang, wool = true) {
    if (hitEnemy(e, this.dmg * mul * (this.has('heavy') ? 2 : 1), ang, this.rank('heavy') === 2 ? 290 : 100, 'spin') && wool) this.status(e);
  }

  status(e) {
    if (this.has('storm')) this.spark(e);
    if (e.dead) return;
    if (this.has('venom')) { e.dose = e.venom > 0 ? Math.min(5, e.dose + 1) : 1; e.venom = 4; }
    if (this.has('ember')) e.burn = 3;
    if (this.has('frost')) {
      if (this.rank('frost') === 2 && e.chill > 0 && e.thaw <= 0 && !e.def.boss) { e.frozen = 1.3; e.thaw = 4.5; Sfx.bell(); }
      e.chill = 2.4;
    }
  }

  // Storm Wool: a spark leaps from foe to foe. With nobody else near, it strikes the first one again.
  spark(e) {
    const hit = new Set([e]);
    let from = e;
    for (let n = this.rank('storm') === 2 ? 4 : 1; n > 0; n--) {
      let next = null, best = 85;
      for (const o of this.foesUp()) {
        const d = hyp(o.x - from.x, midY(o) - midY(from));
        if (!hit.has(o) && o.z < 14 && d < best) { best = d; next = o; }
      }
      if (!next) break;
      hit.add(next);
      G.zaps.push({ x0: from.x, y0: midY(from), x1: next.x, y1: midY(next), t: 0, life: 0.14 });
      hitEnemy(next, this.dmg * 0.5, Math.atan2(next.y - from.y, next.x - from.x), 30, 'zap');
      from = next;
    }
    Sfx.zap();
    if (hit.size > 1 || e.dead) return;
    G.zaps.push({ x0: e.x, y0: midY(e) - 34, x1: e.x, y1: midY(e), t: 0, life: 0.14 });
    hitEnemy(e, this.dmg * 0.3, 0, 0, 'zap');
  }

  crack(hat) {
    const { x, y } = hat.tip, any = this.crackHit.length > 0;
    if (this.foesUp().some((e) => hyp(e.x - x, midY(e) - y) < e.r + hat.radius() + 16)) this.useful = true;
    Sfx.crack(any || hat.power > 0.5);
    G.rings.push({ x, y, r: 2, to: any ? 16 : 9, t: 0, life: 0.14, c: any ? '#ffd84a' : '#fdf6ec' });
    burst(x, y, any ? ['#ffd84a', '#fdf6ec', '#f08a24'] : ['#fdf6ec', '#c9d3e8'], any ? 12 : 5, any ? 150 : 80, { life: 0.28 });
    if (hat.power > 0.8) {
      burst(x, y, ['#fdf6ec', '#ff7a66', '#d8323c'], 18, 170, { life: 0.35 });
      addShake(5);
    }
    if (this.release && this.rank('finish') === 2) G.blasts.push({ x, y, r: 50, dmg: this.dmg * (1 + 0.15 * Math.min(this.banked, 10)), t: 0 });
    const n = this.rank('snowpom');
    for (let i = 0; i < n; i++) {
      const s = n === 1 ? 0 : i * 2 - 1;
      dropBall(x - Math.sin(hat.aim) * s * 9, y + Math.cos(hat.aim) * s * 9);
    }
  }

  done() {
    this.rest = 0.05 / this.whipSpeed;
    this.mark = null;
    this.hat.stretch = 1;
    // Only a clear miss breaks the streak. A weaker hit, a near miss, a batted shot, a broken box,
    // a lash that leads into a spin, or a swing with nobody to hit all leave it alone.
    if (this.crackHit.length) this.streak++;
    else if (!this.useful && !this.hat.hits.size && this.foesUp().length && !Input.attackHeld()) this.streak = this.rank('steady') === 2 ? Math.floor(Math.min(this.streak, 10) / 2) : 0;
  }

  foesUp() { return G.enemies.filter((e) => !e.dead && !e.hidden && e.spawn <= 0); }

  charged() {
    Sfx.charged();
    burst(this.x, this.y - 18, ['#ffd84a', '#fdf6ec'], 12, 90);
  }

  // Loose Thread: a pom-pom circling on its own.
  updateOrbit(dt) {
    const o = this.orbit, spin = this.hat.mode === 'spin';
    o.r = lerp(o.r, spin ? this.hat.len * 0.95 : 32, 0.08);
    o.a += (spin ? 7.5 : 4.5) * dt;
    o.x = this.x + Math.cos(o.a) * o.r;
    o.y = this.y - 9 + Math.sin(o.a) * o.r * 0.8;
    for (const e of G.enemies) {
      if (e.dead || e.hidden || e.spawn > 0 || e.orbT > G.time || hyp(e.x - o.x, midY(e) - o.y) > e.r + 6) continue;
      e.orbT = G.time + 0.4;
      this.spinHit(e, 0.45, o.a);
    }
    this.batNear(o.x, o.y, 4, o.a);
  }

  // The pom-pom shows the look you chose, unless a wool colours it.
  look() {
    let pom = LOOK.pom, smear = LOOK.pom[0];
    if (this.has('frost')) { pom = ['#dff6ff', '#6fd3f2']; smear = '#6fd3f2'; }
    if (this.has('ember')) { pom = ['#ffd84a', '#f08a24']; smear = '#f08a24'; }
    if (this.has('storm')) { pom = ['#fff3b0', '#8a7cf0']; smear = '#ffd84a'; }
    if (this.has('venom')) { pom = ['#c8f08a', '#3fae4a']; smear = '#8fdc5c'; }
    return { pom, smear };
  }
}
