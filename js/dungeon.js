'use strict';
// Floor generation and floor painting. Rooms sit in a coarse grid and always contain their
// cell's centre lines, so straight two-tile corridors along those lines always connect.

const TILE = 16;
const CW = 24, CH = 17, GW = 4, GH = 3;
const VOID = 0, FLOOR = 1, WALL = 2, GATE = 3, BLOCK = 4;

const THEMES = {
  cellar: {
    name: 'Clover Cellars', dark: 0.34, music: 'cellar', cap: ['#4f9a46', '#6cb84f'],
    stone: ['#3b4c49', '#425450', '#364643'], seam: '#293633', hi: '#516661', accent: '#4f9a46',
    brick: ['#66785f', '#5b6d57'], mortar: '#3a4a3c', top: '#1c2b29', void: '#0f1717', lamp: '#ffd84a',
  },
  pit: {
    name: 'Krampus\' Pit', dark: 0.4, music: 'cellar', cap: ['#5e3340', '#7a3f48'],
    stone: ['#4b3a49', '#534051', '#433442'], seam: '#322636', hi: '#68506a', accent: '#d8323c',
    brick: ['#6e4a56', '#62404d'], mortar: '#3d2938', top: '#281c2c', void: '#140e18', lamp: '#f08a24',
  },
  workshop: {
    name: 'Frozen Workshop', dark: 0.3, music: 'ice', cap: ['#dfe9fb', '#fdf6ec'],
    stone: ['#485680', '#4f5e8a', '#424f77'], seam: '#364065', hi: '#6374a6', accent: '#c9d8f0',
    brick: ['#7182b4', '#6475a6'], mortar: '#465384', top: '#29335a', void: '#131830', lamp: '#6fd3f2',
  },
  hall: {
    name: 'Santa\'s Hall', dark: 0.28, music: 'ice', cap: ['#dfe9fb', '#fdf6ec'],
    stone: ['#6d463c', '#764d41', '#643f37'], seam: '#4a2e2c', hi: '#8c6050', accent: '#d8323c',
    brick: ['#8f4a48', '#82413f'], mortar: '#5a2c33', top: '#3a2030', void: '#180f18', lamp: '#ffd84a',
  },
};
const LAST_FLOOR = 6;
const floorTheme = (f) => (f === 3 ? 'pit' : f === 6 ? 'hall' : f < 3 ? 'cellar' : 'workshop');

function generateFloor(floor, rng) {
  const boss = floor % 3 === 0;
  const W = CW * GW, H = CH * GH;
  const tiles = new Uint8Array(W * H);
  const cells = new Map(), rooms = [], edges = [];
  const key = (x, y) => y * GW + x;

  const addRoom = (gx, gy, kind) => {
    const cx = gx * CW + 11, cy = gy * CH + 8;
    let w, h;
    if (kind === 'boss') { w = 20; h = 13; }
    else if (kind === 'small') { w = rng.int(10, 12); h = 8; }
    else { w = rng.int(13, 19); h = rng.int(9, 12); }
    const x = clamp(rng.int(cx + 6 - w, cx - 4), gx * CW + 2, gx * CW + CW - 2 - w);
    const y = clamp(rng.int(cy + 4 - h, cy - 3), gy * CH + 3, gy * CH + CH - 1 - h);
    const room = {
      i: rooms.length, gx, gy, cx, cy, x, y, w, h, kind: 'fight', links: [], gates: [],
      seen: false, cleared: false, locked: false, spikes: [], lamps: [],
    };
    rooms.push(room);
    cells.set(key(gx, gy), room);
    return room;
  };
  const link = (a, b) => { edges.push([a, b]); a.links.push(b); b.links.push(a); };

  if (floor === 0) {
    // The tutorial: four rooms in a row.
    const row = [0, 1, 2, 3].map((x) => addRoom(x, 1, 'lesson'));
    row.forEach((r, i) => { r.kind = i ? 'lesson' : 'start'; if (i) link(row[i - 1], r); });
  } else if (boss) {
    const a = addRoom(0, 1, 'small'), b = addRoom(1, 1, 'small'), c = addRoom(2, 1, 'boss');
    a.kind = 'start'; b.kind = 'shop'; c.kind = 'boss';
    link(a, b); link(b, c);
  } else {
    const count = Math.min(10, 8 + Math.floor(floor / 2));
    const first = addRoom(rng.int(0, GW - 1), rng.int(0, GH - 1));
    let guard = 0;
    while (rooms.length < count && guard++ < 900) {
      const from = rng.pick(rooms);
      const [dx, dy] = rng.pick([[1, 0], [-1, 0], [0, 1], [0, -1]]);
      const nx = from.gx + dx, ny = from.gy + dy;
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH || cells.has(key(nx, ny))) continue;
      if (from.links.length >= 3 && rng.chance(0.7)) continue;
      link(from, addRoom(nx, ny));
    }
    // Breadth-first distances from the start decide where the exit goes.
    const far = new Map([[first, 0]]);
    for (const queue = [first]; queue.length;) {
      const r = queue.shift();
      for (const n of r.links) if (!far.has(n)) { far.set(n, far.get(r) + 1); queue.push(n); }
    }
    first.kind = 'start';
    const byDist = rooms.filter((r) => r !== first).sort((a, b) => far.get(b) - far.get(a));
    const exit = byDist.shift();
    exit.kind = 'exit';
    const leavesFirst = rng.shuffle(byDist).sort((a, b) => a.links.length - b.links.length);
    leavesFirst[0].kind = 'treasure';
    leavesFirst[1].kind = 'shop';
    leavesFirst[2].kind = 'trial';
    // A few extra corridors make loops.
    for (const r of rooms) {
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        const n = r.gx + dx < GW && r.gy + dy < GH && cells.get(key(r.gx + dx, r.gy + dy));
        if (n && !r.links.includes(n) && n !== exit && r !== exit && rng.chance(0.3)) link(r, n);
      }
    }
  }

  const set = (x, y, t) => { tiles[y * W + x] = t; };
  const get = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? VOID : tiles[y * W + x]);
  for (const r of rooms) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) set(x, y, FLOOR);
  for (const [p, q] of edges) {
    if (p.gy === q.gy) {
      const [a, b] = p.gx < q.gx ? [p, q] : [q, p];
      for (let x = a.x + a.w; x < b.x; x++) for (let k = 0; k < 2; k++) set(x, a.cy + k, FLOOR);
      for (let k = 0; k < 2; k++) {
        a.gates.push({ x: a.x + a.w, y: a.cy + k });
        b.gates.push({ x: b.x - 1, y: a.cy + k });
      }
    } else {
      const [a, b] = p.gy < q.gy ? [p, q] : [q, p];
      for (let y = a.y + a.h; y < b.y; y++) for (let k = 0; k < 2; k++) set(a.cx + k, y, FLOOR);
      for (let k = 0; k < 2; k++) {
        a.gates.push({ x: a.cx + k, y: a.y + a.h });
        b.gates.push({ x: a.cx + k, y: b.y - 1 });
      }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (get(x, y) !== VOID) continue;
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (get(x + dx, y + dy) === FLOOR) near = true;
      if (near) set(x, y, WALL);
    }
  }

  const map = { W, H, tiles, get, set, rooms, theme: floorTheme(floor), props: [], bulbs: [], fog: new Float32Array(W * H).fill(1), dim: new Float32Array(W * H).fill(1), litFrom: -1 };
  for (const r of rooms) furnish(map, r, floor, rng);
  paintFloor(map, rng);
  return map;
}

// Obstacles, spikes and breakables. The centre lines stay clear so every door is reachable.
function furnish(map, r, floor, rng) {
  const onPath = (x, y) => Math.abs(x - r.cx - 0.5) < 1.6 || Math.abs(y - r.cy - 0.5) < 1.6;
  const used = new Set();
  const free = (x, y) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h && !used.has(y * map.W + x);
  const block = (x, y) => {
    if (!free(x, y) || onPath(x, y)) return;
    used.add(y * map.W + x);
    map.set(x, y, BLOCK);
    const cold = map.theme === 'workshop' && rng.chance(0.55);
    map.props.push({ kind: 'block', spr: cold ? SPR.pillar : SPR.tree, x: x * TILE + 8, y: y * TILE + 15, cold });
  };
  const fight = ['fight', 'exit', 'trial'].includes(r.kind);

  if (fight) {
    const L = r.x + 2, R = r.x + r.w - 3, T = r.y + 2, B = r.y + r.h - 3;
    const style = rng.int(0, 4);
    if (style === 0) [[L, T], [R, T], [L, B], [R, B]].forEach(([x, y]) => block(x, y));
    if (style === 1) [[L, T], [L + 1, T], [R, B], [R - 1, B], [R, T], [L, B]].forEach(([x, y]) => block(x, y));
    if (style === 2) for (let x = L; x <= R; x += 3) { block(x, T); block(x, B); }
    if (style === 3) for (let k = 0; k < 6; k++) block(rng.int(L, R), rng.int(T, B));
    if (floor >= 2 && rng.chance(0.45)) {
      const hw = rng.int(1, 2), side = rng.chance(0.5) ? -1 : 1;
      const sx = r.cx + side * rng.int(3, 5);
      for (let y = r.cy - 2; y <= r.cy + 3; y++) {
        for (let x = sx; x < sx + hw; x++) if (free(x, y) && map.get(x, y) === FLOOR) { r.spikes.push({ x, y, room: r }); used.add(y * map.W + x); }
      }
    }
  }
  if (r.kind !== 'boss') {
    const n = rng.int(2, fight ? 6 : 4);
    for (let k = 0; k < n; k++) {
      const edge = rng.int(0, 3);
      const x = edge === 0 ? r.x : edge === 1 ? r.x + r.w - 1 : rng.int(r.x, r.x + r.w - 1);
      const y = edge === 2 ? r.y : edge === 3 ? r.y + r.h - 1 : rng.int(r.y, r.y + r.h - 1);
      if (!free(x, y) || onPath(x, y)) continue;
      used.add(y * map.W + x);
      const barrel = map.theme === 'cellar' && rng.chance(0.5);
      map.props.push({ kind: 'crate', spr: barrel ? SPR.barrel : rng.pick(SPR.presents), x: x * TILE + 8, y: y * TILE + 13, r: 6, hp: 1, barrel });
    }
  }
  // Braziers on the floor light the corners.
  for (const [x, y] of [[r.x, r.y], [r.x + r.w - 1, r.y], [r.x, r.y + r.h - 1], [r.x + r.w - 1, r.y + r.h - 1]]) {
    if (!free(x, y) || (!rng.chance(0.5) && r.kind !== 'boss')) continue;
    used.add(y * map.W + x);
    map.set(x, y, BLOCK);
    r.lamps.push({ x: x * TILE + 8, y: y * TILE + 12 });
  }
}

function paintFloor(map, rng) {
  const t = THEMES[map.theme];
  const [c, g] = makeCanvas(map.W * TILE, map.H * TILE);
  map.canvas = c; map.g = g;
  g.fillStyle = t.void;
  g.fillRect(0, 0, c.width, c.height);
  const px = (col, x, y, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(x, y, w, h); };

  const slab = (x, y, w, h) => {
    px(rng.pick(t.stone), x, y, w, h);
    px(t.hi, x, y, w - 1, 1);
    px(t.seam, x, y + h - 1, w, 1);
    px(t.seam, x + w - 1, y, 1, h);
    for (let i = 0; i < (w * h) / 60; i++) px(rng.chance(0.5) ? t.seam : t.hi, x + rng.int(1, w - 3), y + rng.int(2, h - 3));
    if (rng.chance(0.08)) {
      let cx = x + rng.int(2, w - 3), cy = y + 1;
      for (let i = 0; i < h - 3; i++) { px(t.seam, cx, cy++); cx = clamp(cx + rng.int(-1, 1), x + 1, x + w - 2); }
    }
  };

  for (let ty = 0; ty < map.H; ty++) {
    for (let tx = 0; tx < map.W; tx++) {
      const tile = map.get(tx, ty), x = tx * TILE, y = ty * TILE;
      if (tile === FLOOR || tile === BLOCK) {
        const k = rng.next();
        if (map.theme === 'hall') for (let i = 0; i < 4; i++) slab(x, y + i * 4, 16, 4);
        else if (k < 0.45) slab(x, y, 16, 16);
        else if (k < 0.75) { slab(x, y, 8, 8); slab(x + 8, y, 8, 8); slab(x, y + 8, 8, 8); slab(x + 8, y + 8, 8, 8); }
        else if (k < 0.9) { slab(x, y, 16, 8); slab(x, y + 8, 16, 8); }
        else { slab(x, y, 8, 16); slab(x + 8, y, 8, 16); }
        if (rng.chance(0.07)) decorate(px, map.theme, x + rng.int(2, 9), y + rng.int(2, 9), rng);
      } else if (tile === WALL) {
        px(t.top, x, y, 16, 16);
      }
    }
  }

  // Red carpet through Santa's hall.
  if (map.theme === 'hall') {
    for (const r of map.rooms) {
      const y = r.cy * TILE, x0 = r.x * TILE, w = r.w * TILE;
      px('#a52a3a', x0, y - 4, w, 40); px('#c23644', x0, y - 1, w, 34);
      px('#ffd84a', x0, y - 3, w, 1); px('#ffd84a', x0, y + 34, w, 1);
      for (let x = x0 + 8; x < x0 + w; x += 16) { px('#a52a3a', x, y + 15, 3, 3); px('#e0525a', x + 1, y + 14, 1, 1); }
    }
  }

  // Wall faces, where a wall has floor directly below it.
  const open = (x, y) => map.get(x, y) === FLOOR || map.get(x, y) === BLOCK;
  for (let ty = 0; ty < map.H; ty++) {
    for (let tx = 0; tx < map.W; tx++) {
      if (map.get(tx, ty) !== WALL) continue;
      const x = tx * TILE, y = ty * TILE;
      if (open(tx, ty + 1)) {
        px(t.mortar, x, y, 16, 16);
        for (let row = 0; row < 4; row++) {
          for (let i = -1; i < 2; i++) {
            const bx = x + i * 8 + (row % 2 ? 4 : 0);
            const a = Math.max(bx, x), b = Math.min(bx + 7, x + 16);
            if (b > a) { px(rng.pick(t.brick), a, y + row * 4, b - a, 3); if (rng.chance(0.3)) px(t.hi, a, y + row * 4, Math.min(3, b - a), 1); }
          }
        }
        // Grass or snow spills over the top edge.
        px(t.cap[0], x, y - 3, 16, 5);
        px(t.cap[1], x, y - 3, 16, 2);
        for (let i = 0; i < 16; i += 2) px(t.cap[0], x + i, y + 2, 2, rng.int(0, 3));
        px('rgba(10,6,20,0.35)', x, y + 16, 16, 3);
        map.bulbs.push({ x: x + 3, y: y + 7, i: tx * 2 }, { x: x + 11, y: y + 7, i: tx * 2 + 1 });
        px('#1f3a2c', x, y + 5, 3, 1); px('#1f3a2c', x + 3, y + 6, 8, 1); px('#1f3a2c', x + 11, y + 5, 5, 1);
      } else {
        const rim = t.cap[0];
        if (open(tx, ty - 1)) { px(rim, x, y, 16, 3); px(t.cap[1], x, y, 16, 1); for (let i = 0; i < 16; i += 2) px(rim, x + i, y + 3, 2, rng.int(0, 2)); }
        if (open(tx + 1, ty)) px(rim, x + 14, y, 2, 16);
        if (open(tx - 1, ty)) px(rim, x, y, 2, 16);
      }
    }
  }
}

function decorate(px, theme, x, y, rng) {
  if (theme === 'cellar') {
    if (rng.chance(0.7)) {
      px('#2f6b3a', x + 1, y + 3, 1, 3);
      px('#4f9a46', x, y, 1, 2); px('#4f9a46', x + 2, y, 1, 2); px('#6cb84f', x, y + 1, 3, 1); px('#4f9a46', x + 1, y + 2);
    } else { px('#d8926a', x, y, 4, 1); px('#d8323c', x, y - 1, 4, 1); px('#fdf6ec', x + 1, y - 1); px('#f7c59a', x + 1, y + 1, 2, 2); }
  } else if (theme === 'pit') {
    px('#2a1e2c', x, y, 4, 3); px('#14101a', x + 1, y + 1, 2, 2); if (rng.chance(0.5)) px('#d8323c', x + 2, y + 1);
  } else {
    px('#c9d8f0', x, y, 5, 2); px('#fdf6ec', x + 1, y - 1, 3, 1); px('#8fa0c4', x + 1, y + 2, 4, 1);
  }
}
