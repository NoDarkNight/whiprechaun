'use strict';
// All sound is synthesised: no audio files. Sfx for effects, Music for a looping jig.

const Sfx = {
  ctx: null, master: null, musicBus: null, muted: false, last: {},

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.32;
      this.musicBus.connect(this.master);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, len);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
  },

  // Stops the same sound stacking up when many things happen in one frame.
  gate(name, gap) {
    if (!this.ctx || this.muted) return false;
    const t = this.ctx.currentTime;
    if (t - (this.last[name] || -1) < gap) return false;
    this.last[name] = t;
    return true;
  },

  tone(f0, f1, dur, vol, type = 'square', delay = 0, bus) {
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(bus || this.master);
    o.start(t); o.stop(t + dur + 0.02);
  },

  hiss(freq, q, dur, vol, f1, delay = 0, type = 'bandpass', bus) {
    const t = this.ctx.currentTime + delay;
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noise; s.loop = true;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, f1 || freq), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(bus || this.master);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  },

  swish(p = 1) { if (this.gate('swish', 0.05)) this.hiss(500 * p, 1.2, 0.2, 0.3, 2600 * p); },
  crack(big) {
    if (!this.gate('crack', 0.05)) return;
    this.hiss(3600, 0.6, 0.07, big ? 0.9 : 0.55, 1500, 0, 'highpass');
    this.tone(big ? 1100 : 1700, 160, 0.07, 0.22, 'square');
    if (big) this.tone(190, 50, 0.22, 0.45, 'triangle');
  },
  thud() { if (this.gate('thud', 0.04)) { this.tone(210, 70, 0.09, 0.3, 'triangle'); this.hiss(900, 0.8, 0.06, 0.25); } },
  kill() { if (this.gate('kill', 0.05)) { this.hiss(1800, 0.7, 0.18, 0.35, 300); this.tone(420, 90, 0.16, 0.16); } },
  hurt() { if (this.gate('hurt', 0.1)) { this.tone(520, 110, 0.28, 0.35, 'sawtooth'); this.hiss(700, 0.6, 0.18, 0.35, 200); } },
  coin() { if (this.gate('coin', 0.045)) { this.tone(1318, 1318, 0.05, 0.12); this.tone(1975, 1975, 0.16, 0.12, 'square', 0.05); } },
  heal() { if (this.gate('heal', 0.1)) [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f, 0.14, 0.14, 'triangle', i * 0.06)); },
  dash() { if (this.gate('dash', 0.1)) this.hiss(1400, 0.8, 0.2, 0.35, 300); },
  charged() { if (this.gate('charged', 0.1)) { this.tone(880, 1760, 0.12, 0.16, 'triangle'); this.tone(1760, 1760, 0.2, 0.1, 'triangle', 0.1); } },
  deflect() { if (this.gate('deflect', 0.05)) { this.tone(1500, 2400, 0.08, 0.2); this.tone(700, 1300, 0.1, 0.15, 'triangle'); } },
  throwIt() { if (this.gate('throw', 0.07)) this.tone(300, 620, 0.12, 0.13, 'triangle'); },
  boom() { if (this.gate('boom', 0.06)) { this.hiss(500, 0.5, 0.4, 0.8, 60, 0, 'lowpass'); this.tone(130, 32, 0.4, 0.5, 'triangle'); } },
  lock() { if (this.gate('lock', 0.1)) { this.tone(150, 80, 0.14, 0.35); this.tone(110, 60, 0.18, 0.3, 'square', 0.09); } },
  clear() { if (this.gate('clear', 0.2)) [587, 740, 880, 1174].forEach((f, i) => this.tone(f, f, 0.18, 0.13, 'square', i * 0.08)); },
  relic() { if (this.gate('relic', 0.2)) [440, 554, 659, 880, 1108, 1318].forEach((f, i) => this.tone(f, f, 0.26, 0.12, 'triangle', i * 0.07)); },
  deny() { if (this.gate('deny', 0.15)) { this.tone(180, 170, 0.1, 0.2); this.tone(140, 130, 0.14, 0.2, 'square', 0.1); } },
  zap() { if (this.gate('zap', 0.06)) { this.hiss(4200, 2, 0.14, 0.35, 900); this.tone(1900, 300, 0.12, 0.12, 'sawtooth'); } },
  bell() { if (this.gate('bell', 0.08)) [2093, 2637, 3520].forEach((f) => this.tone(f, f, 0.4, 0.06, 'sine')); },
  roar() { if (this.gate('roar', 0.3)) { this.tone(140, 55, 0.7, 0.45, 'sawtooth'); this.hiss(400, 0.6, 0.7, 0.4, 120); } },
  ho() { if (this.gate('ho', 0.12)) { this.tone(196, 130, 0.22, 0.4, 'sawtooth'); this.tone(98, 65, 0.24, 0.4, 'triangle'); } },
};

const Music = {
  // Melody in eighth notes, six to a bar (6/8), as MIDI numbers. 0 is a rest.
  A: [
    62, 66, 69, 69, 66, 69, 71, 67, 71, 69, 66, 62, 62, 66, 69, 74, 69, 66, 64, 66, 64, 64, 66, 67,
    62, 66, 69, 69, 66, 69, 71, 67, 71, 69, 71, 74, 76, 74, 73, 74, 69, 67, 66, 64, 64, 62, 0, 0,
  ],
  B: [
    78, 78, 78, 78, 76, 74, 76, 76, 76, 76, 74, 71, 74, 74, 74, 74, 71, 69, 71, 69, 66, 64, 0, 69,
    78, 78, 78, 78, 76, 74, 76, 79, 78, 76, 74, 71, 69, 71, 74, 76, 73, 69, 74, 0, 74, 74, 0, 0,
  ],
  bassA: [38, 43, 38, 45, 38, 43, 45, 38],
  bassB: [38, 45, 43, 45, 38, 43, 45, 38],
  mode: null, step: 0, next: 0,

  play(mode) {
    if (this.mode === mode) return;
    this.mode = mode; this.step = 0; this.next = 0;
  },

  tick() {
    const ctx = Sfx.ctx;
    if (!ctx || !this.mode || Sfx.muted) { this.next = 0; return; }
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.05;
    const boss = this.mode === 'boss', title = this.mode === 'title';
    const eighth = boss ? 0.145 : title ? 0.21 : 0.178;
    while (this.next < ctx.currentTime + 0.18) {
      const delay = this.next - ctx.currentTime;
      const i = this.step % 192, part = i < 96 ? 'A' : 'B', n = i % 48, bar = Math.floor(n / 6);
      // Boss fights use the same jig in a minor key.
      const bend = (m) => (boss ? ({ 66: 65, 78: 77, 71: 70 }[m] || m) - 2 : m);
      const note = this[part][n], bass = (part === 'A' ? this.bassA : this.bassB)[bar];
      const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
      if (note) {
        const f = hz(bend(note));
        Sfx.tone(f, f, eighth * 1.3, 0.13, boss ? 'sawtooth' : 'square', delay, Sfx.musicBus);
        if (this.mode === 'ice' || title) Sfx.tone(f * 2, f * 2, eighth * 3, 0.09, 'sine', delay, Sfx.musicBus);
      }
      if (n % 3 === 0) {
        const f = hz(bend(bass + (n % 6 === 3 ? 7 : 0)));
        Sfx.tone(f, f, eighth * 2.2, 0.34, 'triangle', delay, Sfx.musicBus);
      }
      if (!title || n % 3 === 0) Sfx.hiss(7000, 1, 0.04, n % 3 === 0 ? 0.16 : 0.07, 7000, delay, 'highpass', Sfx.musicBus);
      if (boss && n % 6 === 0) Sfx.tone(120, 40, 0.12, 0.5, 'triangle', delay, Sfx.musicBus);
      this.step++;
      this.next += eighth * (n % 3 === 0 ? 1.12 : 0.94);
    }
  },
};
