'use strict';
// The hat is a rope of nodes from the leprechaun's head to the pom-pom.
//   idle: a verlet rope that flops over and drags along the floor behind him
//   lash: the segments unroll from behind him to the aim direction, base first, like a real whip
//   spin: the rope whirls overhead while the attack is held, building charge. It loses vigor
//         over time, hits or not, and a spin that has run out sags, slows and barely hurts
// Landing the pom-pom near the end of its reach is a "crack", the strongest hit.

const HAT_N = 18;

class Hat {
  constructor(x, y) {
    this.nodes = [];
    for (let i = 0; i <= HAT_N; i++) this.nodes.push({ x: x - i * 2, y: y + i * 0.4, px: x - i * 2, py: y + i * 0.4 });
    this.len = 58;
    this.pomR = 4;
    this.mode = 'idle';
    this.side = 1;
    this.aim = 0;
    this.t = 0;
    this.dur = 0.2;
    this.hold = 0.07;
    this.charge = 0;
    this.power = 0;
    this.vigor = 1;
    this.stretch = 1;
    this.spinA = 0;
    this.cracked = false;
    this.hits = new Map();
    this.trail = [];
    this.from = [];
    this.wob = Math.random() * 9;
  }

  get tip() { return this.nodes[HAT_N]; }
  reach(power = this.power) { return this.len * 1.12 * (1 + 0.25 * power) * this.stretch; }
  radius() { return this.pomR * (1 + 0.35 * (this.mode === 'lash' ? this.power : this.charge)); }

  startLash(aim, power, speed) {
    const a = this.nodes[0];
    this.from = this.nodes.map((n) => ({ x: n.x - a.x, y: n.y - a.y }));
    this.mode = 'lash';
    this.t = 0;
    this.aim = this.goal = aim;
    this.side = -this.side;
    this.power = power;
    this.dur = (0.2 + 0.05 * power) / speed;
    this.cracked = false;
    this.hits.clear();
  }

  startSpin() {
    this.mode = 'spin';
    this.charge = 0;
    this.vigor = 1;
    this.stretch = 1;
    const a = this.nodes[0];
    this.spinA = Math.atan2(this.nodes[6].y - a.y, this.nodes[6].x - a.x);
    this.hits.clear();
  }

  crackPoint(ax, ay) {
    const r = this.reach();
    return { x: ax + Math.cos(this.aim) * r, y: ay + Math.sin(this.aim) * r };
  }

  place(i, x, y) {
    const n = this.nodes[i];
    n.px = n.x; n.py = n.y;
    n.x = x; n.y = y;
  }

  // Hat shape at lash progress tau. Each segment swings round after the one before it.
  pose(tau, ax, ay) {
    const lag = 1.15, sweep = 2.75, seg = this.reach() / HAT_N;
    const blend = clamp(tau * 3.5, 0, 1);
    let x = ax, y = ay;
    this.place(0, x, y);
    for (let i = 1; i <= HAT_N; i++) {
      const u = smooth(clamp(tau * (1 + lag) - (i / HAT_N) * lag, 0, 1));
      const a = this.aim - this.side * sweep * (1 - u);
      x += Math.cos(a) * seg;
      y += Math.sin(a) * seg;
      const f = this.from[i];
      this.place(i, lerp(ax + f.x, x, blend), lerp(ay + f.y, y, blend));
    }
  }

  // cb.contact(hat) runs on every substep so a fast pom-pom cannot skip over a foe.
  update(dt, ax, ay, facing, floorY, cb) {
    this.wob += dt;
    for (const s of this.trail) s.life -= dt;
    this.trail = this.trail.filter((s) => s.life > 0);

    if (this.mode === 'lash') {
      const sub = 5;
      this.aim += angDiff(this.aim, this.goal) * (this.t > this.dur * 0.75 ? 1 : 0.45);
      for (let k = 0; k < sub; k++) {
        this.t += dt / sub;
        this.pose(Math.min(1, this.t / this.dur), ax, ay);
        if (this.t < this.dur) this.trail.push({ x: this.tip.x, y: this.tip.y, r: this.radius(), life: 0.11, max: 0.11 });
        cb.contact(this);
        if (this.t >= this.dur && !this.cracked) { this.cracked = true; cb.crack(this); }
      }
      if (this.t >= this.dur + this.hold) {
        this.mode = 'idle';
        cb.done(this);
        for (const n of this.nodes) { n.px = n.x + Math.cos(this.aim) * 1.2; n.py = n.y + Math.sin(this.aim) * 1.2; }
        this.power = 0;
      }
    } else if (this.mode === 'spin') {
      const was = this.charge;
      this.charge = Math.min(1, this.charge + dt / 0.75);
      if (was < 1 && this.charge === 1) cb.charged(this);
      // A spin slows over time, from full to almost nothing in about five seconds. The faster it goes,
      // the faster it slows, so Second Wind can push it far past full but not forever.
      this.vigor = Math.max(0, this.vigor - dt * (0.15 + 0.1 * this.vigor * this.vigor));
      // A spin sped past full keeps its size but turns ever faster. However fast it goes, each step
      // turns it a quarter radian at most, so no foe slips between two looks at the hat.
      const v = this.vigor, sub = clamp(Math.ceil(((12 + 8 * this.charge) * (0.3 + 0.7 * v) * dt) / 0.25), 3, 60), seg = (this.len * (0.6 + 0.25 * this.charge) * (0.6 + 0.4 * Math.min(v, 1))) / HAT_N;
      for (let k = 0; k < sub; k++) {
        this.spinA += (this.side * (12 + 8 * this.charge) * (0.3 + 0.7 * v) * dt) / sub;
        let x = ax, y = ay - 2;
        this.place(0, ax, ay);
        for (let i = 1; i <= HAT_N; i++) {
          const a = this.spinA - this.side * (i / HAT_N) * 1.5;
          x += Math.cos(a) * seg;
          y += Math.sin(a) * seg * 0.8;
          const n = this.nodes[i];
          this.place(i, lerp(n.x, x, 0.6), lerp(n.y, y + (1 - Math.min(v, 1)) * (i / HAT_N) * 16, 0.6));
        }
        if (v > 0.25 && k % Math.ceil(sub / 3) === 0) this.trail.push({ x: this.tip.x, y: this.tip.y, r: this.radius() * 0.8 * Math.min(v, 1.4), life: 0.08, max: 0.08 });
        cb.contact(this);
      }
    } else this.simulate(ax, ay, facing, floorY);
  }

  simulate(ax, ay, facing, floorY) {
    const N = this.nodes, seg = this.len / HAT_N;
    this.place(0, ax, ay);
    for (let i = 1; i <= HAT_N; i++) {
      const n = N[i], s = i / HAT_N;
      let vx = clamp(n.x - n.px, -6, 6) * 0.84, vy = clamp(n.y - n.py, -6, 6) * 0.84;
      const onFloor = n.y >= floorY - 1;
      if (!onFloor) vy += 0.32; else { vx *= 0.86; vy *= 0.8; }
      // The stiff cone stands up, then tips over backwards.
      if (i <= 4) {
        vx += (ax - facing * i * 1.9 - n.x) * 0.3;
        vy += (ay - Math.sin(i * 0.7) * 3.5 - n.y) * 0.3;
      } else {
        const rx = ax - facing * (9 + s * this.len * 0.5);
        const ry = floorY - 2 + Math.sin(s * 8 + this.wob * 1.5) * 2;
        vx += (rx - n.x) * 0.012;
        if (onFloor) vy += (ry - n.y) * 0.02;
      }
      n.px = n.x; n.py = n.y;
      n.x += vx; n.y += vy;
    }
    for (let k = 0; k < 9; k++) {
      for (let i = 1; i <= HAT_N; i++) {
        const a = N[i - 1], b = N[i];
        const dx = b.x - a.x, dy = b.y - a.y, d = hyp(dx, dy) || 0.001;
        if (d <= seg && d >= seg * 0.55) continue;
        const want = d > seg ? seg : seg * 0.55;
        const pull = (d - want) / d;
        if (i === 1) { b.x -= dx * pull; b.y -= dy * pull; }
        else { a.x += dx * pull * 0.35; a.y += dy * pull * 0.35; b.x -= dx * pull * 0.65; b.y -= dy * pull * 0.65; }
      }
    }
  }

  // look: { pom: [light, shade], smear }
  draw(g, look, trail = true) {
    if (trail) for (const s of this.trail) {
      const f = s.life / s.max;
      g.globalAlpha = 0.55 * f;
      g.fillStyle = look.smear;
      disc(g, s.x, s.y, s.r * (0.35 + 0.65 * f));
    }
    g.globalAlpha = 1;

    const pts = [];
    for (let i = 0; i < HAT_N; i++) {
      const a = this.nodes[i], b = this.nodes[i + 1];
      const n = Math.max(1, Math.ceil(hyp(b.x - a.x, b.y - a.y) / 1.4));
      for (let k = 0; k < n; k++) {
        const s = (i + k / n) / HAT_N;
        pts.push([lerp(a.x, b.x, k / n), lerp(a.y, b.y, k / n), lerp(4, 1.5, Math.pow(s, 0.7)), s]);
      }
    }
    g.fillStyle = OUTLINE;
    for (const [x, y, r] of pts) disc(g, x, y, r + 1);
    // The worn look decides the colours, in bands along the hat.
    const { c: sets, bands = 1 } = LOOK.hat, shade = (s) => sets[Math.floor(s * bands) % sets.length];
    for (const [x, y, r, s] of pts) { g.fillStyle = shade(s)[1]; disc(g, x, y, r); }
    for (const [x, y, r, s] of pts) { g.fillStyle = shade(s)[0]; disc(g, x - 0.5, y - 0.6, Math.max(0.5, r - 0.8)); }
    for (const [x, y, r, s] of pts) if (s < 0.75) { g.fillStyle = shade(s)[2]; g.fillRect(Math.round(x - r * 0.45), Math.round(y - r * 0.55), 1, 1); }
    drawPom(g, this.tip.x, this.tip.y, this.radius(), look.pom, this.wob);
  }
}

function drawPom(g, x, y, r, [light, shade], t) {
  const tufts = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.3;
    tufts.push([x + Math.cos(a) * (r - 0.6), y + Math.sin(a) * (r - 0.6)]);
  }
  g.fillStyle = OUTLINE;
  disc(g, x, y, r + 1);
  for (const [tx, ty] of tufts) disc(g, tx, ty, 2);
  g.fillStyle = shade;
  disc(g, x, y, r);
  for (const [tx, ty] of tufts) disc(g, tx, ty, 1);
  g.fillStyle = light;
  disc(g, x - r * 0.2, y - r * 0.25, r * 0.78);
  g.fillStyle = shade;
  g.fillRect(Math.round(x + r * 0.15), Math.round(y - r * 0.1), 1, 1);
  g.fillRect(Math.round(x - r * 0.45), Math.round(y + r * 0.2), 1, 1);
  g.fillStyle = '#ffffff';
  g.fillRect(Math.round(x - r * 0.5), Math.round(y - r * 0.6), 2, 1);
}
