'use strict';
// Maths helpers, seeded random numbers, and keyboard/mouse input.

const TAU = Math.PI * 2;
const DT = 1 / 60;
const hyp = Math.hypot;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const irand = (a, b) => Math.floor(rand(a, b + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const smooth = (t) => t * t * (3 - 2 * t);
const angDiff = (a, b) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

// Seeded generator: the dungeon layout and relic order depend only on the run's seed.
class RNG {
  constructor(seed) { this.s = seed >>> 0; }
  next() {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
}

const CHORD = 0.09;

const Input = {
  keys: new Set(),
  pressed: new Set(),
  mouse: { x: 0, y: 0, down: false },
  aimMode: 'mouse',
  lastKeyAim: 0,

  init(canvas, toView) {
    const swallow = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
    addEventListener('keydown', (e) => {
      if (swallow.has(e.code)) e.preventDefault();
      if (!e.repeat) { this.keys.add(e.code); this.pressed.add(e.code); }
      if (e.code.startsWith('Arrow')) this.aimMode = 'keys';
      Sfx.unlock();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('mousemove', (e) => {
      const p = toView(e.clientX, e.clientY);
      this.mouse.x = p.x; this.mouse.y = p.y;
      this.aimMode = 'mouse';
    });
    canvas.addEventListener('mousedown', (e) => {
      const p = toView(e.clientX, e.clientY);
      this.mouse.x = p.x; this.mouse.y = p.y;
      this.aimMode = 'mouse';
      if (e.button === 0) { this.mouse.down = true; this.pressed.add('Mouse0'); }
      if (e.button === 2) this.pressed.add('Mouse2');
      Sfx.unlock();
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.down = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('blur', () => { this.reset(); if (typeof onBlur === 'function') onBlur(); });
  },

  reset() { this.keys.clear(); this.pressed.clear(); this.mouse.down = false; },
  hit(...codes) { return codes.some((c) => this.pressed.has(c)); },
  held(...codes) { return codes.some((c) => this.keys.has(c)); },

  move() {
    let x = 0, y = 0;
    if (this.held('KeyA')) x--;
    if (this.held('KeyD')) x++;
    if (this.held('KeyW')) y--;
    if (this.held('KeyS')) y++;
    const m = hyp(x, y) || 1;
    return { x: x / m, y: y / m, any: x !== 0 || y !== 0 };
  },

  // Arrow keys aim and whip, for playing without a mouse. Two at once aim diagonally.
  // Fingers never land or lift together, so presses within CHORD seconds count as one,
  // and an arrow let go that recently still counts towards the aim.
  arrows: [['ArrowLeft', -1, 0], ['ArrowRight', 1, 0], ['ArrowUp', 0, -1], ['ArrowDown', 0, 1]]
    .map(([code, x, y]) => ({ code, x, y, age: 9, gone: 9 })),
  chorded: false, // true on the tick a press turns a recent arrow into a diagonal

  // Call once per update. Returns true while arrows are setting the aim.
  keyAim(dt) {
    const fresh = this.arrows.filter((k) => this.pressed.has(k.code));
    for (const k of this.arrows) {
      k.age += dt;
      k.gone = this.keys.has(k.code) ? 0 : k.gone + dt;
    }
    for (const k of fresh) k.age = k.gone = 0;
    // A new press that is not part of a chord drops arrows already let go.
    if (fresh.length) for (const k of this.arrows) if (k.gone > 0 && k.age > CHORD) k.gone = 9;
    this.chorded = fresh.some((k) => this.arrows.some((o) => o !== k && o.gone <= CHORD && o.age <= CHORD && o.x * k.x + o.y * k.y === 0));
    if (!fresh.length && !this.arrows.some((k) => this.keys.has(k.code))) return false;

    // On each axis the newest press wins, so rolling from left to right works.
    const live = this.arrows.filter((k) => k.gone <= CHORD).sort((p, q) => p.age - q.age);
    const x = (live.find((k) => k.x) || { x: 0 }).x, y = (live.find((k) => k.y) || { y: 0 }).y;
    this.lastKeyAim = Math.atan2(y, x);
    return true;
  },
  attackPressed() { return this.hit('Mouse0', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'); },
  attackHeld() {
    return this.mouse.down || this.held('ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown');
  },
};
