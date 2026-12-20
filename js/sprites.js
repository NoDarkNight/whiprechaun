'use strict';
// Every sprite is drawn here as text, one character per pixel, then baked to canvases.
// The baker adds a dark outline and rim shading so the art can stay simple.

const PAL = {
  k: '#1a1423', K: '#2e2440', x: '#4a4a64', X: '#8a8ea8',
  W: '#fdf6ec', w: '#c9d3e8', q: '#8fa0c4',
  R: '#d8323c', r: '#9c1f3a', u: '#ff7a66',
  S: '#f7c59a', s: '#d8926a', A: '#a9c4dc', a: '#7f9dc0',
  O: '#f08a24', o: '#b8541c',
  Y: '#ffd84a', y: '#d69a24',
  G: '#3fae4a', g: '#1f7a45', l: '#8fdc5c', d: '#12503c',
  B: '#9a5b34', b: '#6a3a28', n: '#c98850',
  C: '#6fd3f2', c: '#2f7fd0', i: '#24508c',
  P: '#e078b8', p: '#8a4cae', m: '#56307a',
  f: '#8a5d76', F: '#5c3d5a',
};
const OUTLINE = '#1a1423';

const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const css = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  return [c, g];
}

function flipped(src) {
  const [c, g] = makeCanvas(src.width, src.height);
  g.translate(src.width, 0);
  g.scale(-1, 1);
  g.drawImage(src, 0, 0);
  return c;
}

// opt.mirror: rows hold only the left half. opt.flat: skip rim shading. opt.bare: no outline.
function bake(rows, opt = {}) {
  const src = opt.mirror ? rows.map((r) => r + [...r].reverse().join('')) : rows;
  const w = Math.max(...src.map((r) => r.length));
  const h = src.length;
  const pad = opt.bare ? 0 : 1;
  const W = w + pad * 2, H = h + pad * 2;
  const at = (x, y) => {
    const ch = src[y] && src[y][x];
    return ch && ch !== '.' && ch !== ' ' ? ch : null;
  };
  const img = new ImageData(W, H);
  const white = new ImageData(W, H);
  const put = (data, x, y, c) => {
    const i = (y * W + x) * 4;
    data.data[i] = c[0]; data.data[i + 1] = c[1]; data.data[i + 2] = c[2]; data.data[i + 3] = 255;
  };
  const dark = hexRgb(PAL.m), lite = [255, 255, 255], line = hexRgb(opt.line || OUTLINE);
  for (let y = -pad; y < h + pad; y++) {
    for (let x = -pad; x < w + pad; x++) {
      const ch = at(x, y);
      if (ch) {
        let c = hexRgb((opt.pal && opt.pal[ch]) || PAL[ch] || '#ff00ff');
        if (!opt.flat && ch !== 'k') {
          if (!at(x + 1, y) || !at(x, y + 1)) c = mix(c, dark, 0.28);
          else if (!at(x - 1, y) || !at(x, y - 1)) c = mix(c, lite, 0.16);
        }
        put(img, x + pad, y + pad, c);
        put(white, x + pad, y + pad, [255, 255, 255]);
      } else if (!opt.bare && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1))) {
        put(img, x + pad, y + pad, line);
        put(white, x + pad, y + pad, [255, 255, 255]);
      }
    }
  }
  const [c, g] = makeCanvas(W, H);
  g.putImageData(img, 0, 0);
  const [cw, gw] = makeCanvas(W, H);
  gw.putImageData(white, 0, 0);
  return { c, cf: flipped(c), white: cw, whitef: flipped(cw), w: W, h: H, pad };
}

// Anchored at the bottom centre, so (x, y) is where the feet touch the floor.
function drawSprite(g, s, x, y, opt = {}) {
  const img = opt.white ? (opt.flip ? s.whitef : s.white) : opt.flip ? s.cf : s.c;
  const w = Math.round(s.w * (opt.sx || 1)), h = Math.round(s.h * (opt.sy || 1));
  if (opt.alpha !== undefined) g.globalAlpha = opt.alpha;
  g.drawImage(img, Math.round(x - w / 2), Math.round(y - h + s.pad), w, h);
  if (opt.alpha !== undefined) g.globalAlpha = 1;
}

// Filled pixel circles, stored as half-widths per row. Used for the hat, pom-pom and effects.
const discCache = {};
function discSpans(r) {
  const key = Math.round(r * 2);
  if (discCache[key]) return discCache[key];
  const rr = key / 2, R = Math.floor(rr), out = [];
  for (let dy = -R; dy <= R; dy++) out.push([dy, Math.floor(Math.sqrt(Math.max(0, rr * rr - dy * dy)) + 0.35)]);
  return (discCache[key] = out);
}
function disc(g, x, y, r) {
  x = Math.round(x); y = Math.round(y);
  for (const [dy, half] of discSpans(r)) g.fillRect(x - half, y + dy, half * 2 + 1, 1);
}
function ring(g, x, y, r, sq = 1) {
  const n = Math.max(8, Math.ceil(r * TAU));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    g.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * sq), 1, 1);
  }
}
function pixLine(g, x0, y0, x1, y1, size = 1) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) {
    g.fillRect(Math.round(lerp(x0, x1, i / n)), Math.round(lerp(y0, y1, i / n)), size, size);
  }
}

const SPR = {};

// ---------- the leprechaun ----------
// Redrawn whenever his looks change; pal swaps the colours of his cap, suit and beard.
function bakeHero(pal) {
  const bake1 = (rows) => bake(rows, { pal });
  const body = [
    '....RRRR....',
    '...RRRRRr...',
    '..RRRRRRRr..',
    '.WWWWWWWWWw.',
    '.wWWWWWWWww.',
    '..SSSSSSSS..',
    '.OSSkSSkSS..',
    '.OOSSSSsSSO.',
    '.OOOOOOOOOO.',
    '..OOOWWOOo..',
    '..oOOOOOOo..',
    '.GGoOOOOoGg.',
    '.GGGoOOoGGg.',
    'SGkkkYYkkkgS',
    '..GGGYYGGg..',
  ];
  const blink = body.slice();
  blink[6] = '.OSSsSSsSS..';
  const legs = {
    stand: ['..ggg..ggg..', '..WR....WR..', '..kYk...kYk.'],
    left: ['..ggg..ggg..', '..kYk...WR..', '........kYk.'],
    right: ['..ggg..ggg..', '..WR...kYk..', '..kYk.......'],
  };
  SPR.hero = bake1([...body, ...legs.stand]);
  SPR.heroBlink = bake1([...blink, ...legs.stand]);
  SPR.heroL = bake1([...body, ...legs.left]);
  SPR.heroR = bake1([...body, ...legs.right]);
  SPR.heroDash = bake1([...body.slice(0, 14), '..gGGYYGGGg.', '.kYkWg..gWkY', '............']);
  SPR.heroBrim = bake1(body.slice(3, 5));
  SPR.heroDown = bake1([
    '..............RR..',
    '.............RRRR.',
    'kY....GGGOOO.WWRRr',
    'kkWRggGYGOOOSSWRRr',
    '.kWRggGYGOWOsSWRRr',
    'kYkRggGGGOOOSSWWr.',
  ]);
}

bakeHero({});

// ---------- foes ----------
{
  const top = [
    '...nnnnn...',
    '..nnnnnnn..',
    '..nWknWkn..',
    '..nnnnnnn..',
    '..nWkWkWn..',
    '...nnnnn...',
    'WnnnnRnnnnW',
    'Wnn.nnn.nnW',
    '....nRn....',
    '...nnnnn...',
  ];
  SPR.ginger = bake([...top, '..nnn.nnn..', '..WWW.WWW..', '..nnn.nnn..']);
  SPR.ginger2 = bake([...top, '..nnn.nnn..', '..nnn.WWW..', '......nnn..']);
  SPR.ginger3 = bake([...top, '..nnn.nnn..', '..WWW.nnn..', '..nnn......']);
}
{
  const snow = [
    '....kkkkk....',
    '....kkkkk....',
    '....kRRRk....',
    '..kkkkkkkkk..',
    '...WWWWWWW...',
    '...WkWWkWW...',
    '...WWOOOOW...',
    '...WkWkWkW...',
    '..RRRRRRRRR..',
    '..WWWWRRWWW..',
    '.WWWWWRWWWWW.',
    'bWWWWWkWWWWWb',
    '.WWWWWWWWWWW.',
    '.WWWWWkWWWWW.',
    '..WWWWWWWWW..',
  ];
  SPR.snowman = bake(snow);
  SPR.dummy = bake(snow.map((r) => r.replace(/W/g, 'n').replace(/O/g, 'b').replace(/k/g, 'B').replace(/R/g, 'r')));
  const thr = snow.slice();
  thr[7] = '...WkkkkkW...';
  thr[9] = 'b.WWWWRRWWW.b';
  thr[11] = '.WWWWWkWWWWW.';
  SPR.snowman2 = bake(thr);
  // The workshop variant wears ice.
  SPR.icemanA = bake(snow.map((r) => r.replace(/W/g, 'C').replace(/R/g, 'p').replace(/O/g, 'W')));
  SPR.icemanB = bake(thr.map((r) => r.replace(/W/g, 'C').replace(/R/g, 'p').replace(/O/g, 'W')));
}
{
  const nut = [
    '..kkkkkkk..',
    '..kkkkkkk..',
    '..kkkYkkk..',
    '..kkYYYkk..',
    '..YYYYYYY..',
    '..SkSSSkS..',
    '..SSSsSSS..',
    '..WWWWWWW..',
    '..WkWkWkW..',
    '..WWWWWWW..',
    '.YRRRYRRRY.',
    '.RRRRYRRRR.',
    '.RRWRYRWRR.',
    '.SkkkYkkkS.',
    '..ccc.ccc..',
    '..ccc.ccc..',
    '..ccc.ccc..',
    '..kkk.kkk..',
  ];
  SPR.nut = bake(nut);
  const step = nut.slice(); step[16] = '..kkk.ccc..'; step[17] = '......kkk..';
  SPR.nut2 = bake(step);
  const step3 = nut.slice(); step3[16] = '..ccc.kkk..'; step3[17] = '..kkk......';
  SPR.nut3 = bake(step3);
  const open = nut.slice(); open[7] = '..WWWWWWW..'; open[8] = '..kRRRRRk..'; open[9] = '..kkkkkkk..'; open.splice(10, 0, '..WkWkWkW..');
  SPR.nutOpen = bake(open);
}
{
  const elf = [
    '.....cW....',
    '....ccc....',
    '...ccccc...',
    '..ccccccc..',
    '..WWWWWWW..',
    'AAAAAAAAAAA',
    '.AkkAAAkkA.',
    '..AAAaAAA..',
    '..AkWkWkA..',
    '...AAAAA...',
    '..cccYccc..',
    '.ccccccccc.',
    'A.iiiYiii.A',
    '..ccccccc..',
    '...WR.WR...',
    '..kkk.kkk..',
  ];
  SPR.elf = bake(elf);
  const run = elf.slice(); run[14] = '...WR.kkk..'; run[15] = '..kkk......';
  SPR.elf2 = bake(run);
  const lift = elf.slice(); lift[9] = 'A..AAAAA..A'; lift[12] = '..iiiYiii..';
  SPR.elfThrow = bake(lift);
}
const presentRows = (a, b, ribbon) => [
  '..zz...zz..', '.z..z.z..z.', '..zzzzzzz..',
  '111111zz1111', '111111zz1111', '222222zz2222',
  '.11111zz111.', '.11111zz111.', '.zzzzzzzzzz.', '.11111zz111.', '.11111zz111.', '.22222zz222.',
].map((r) => r.replace(/1/g, a).replace(/2/g, b).replace(/z/g, ribbon));
SPR.presents = [
  bake(presentRows('R', 'r', 'Y')), bake(presentRows('G', 'g', 'W')), bake(presentRows('c', 'i', 'W')),
];
{
  const p = presentRows('p', 'm', 'Y');
  SPR.mimic = bake(p);
  SPR.mimicOpen = bake([
    ...p.slice(0, 5), 'mmmmmmYYmmmm', '.WkWkWkWkWk.', '.kkYkkkkYkk.', '.kkkkkRRkkk.', '.kWkWkRRkWk.', '.WpWpWRRWpW.',
    ...p.slice(7),
  ]);
}
{
  const ball = ['......YY......', '.....uRRR.....', '....uRRRRR....', '....RkRRkR....', '....RRRRRR....', '....RWkWkR....', '.....RRRR.....'];
  const wing = (rows) => ball.map((r, i) => {
    const l = rows[i] || '....';
    return l + r.slice(4, 10) + [...l].reverse().join('');
  });
  SPR.bat = bake(wing(['p...', 'pp..', 'ppp.', '.ppp', '...p', '....', '....']));
  SPR.bat2 = bake(wing(['....', '....', '...p', '.ppp', 'pppp', 'pp..', 'p...']));
}
SPR.wisp = bake([
  '....CCCC....', '..CCWWWWCC..', '.CWWWWWWWWC.', '.CWkkWWkkWC.', '.CWkkWWkkWC.', '.CWWWWWWWWC.', '.CWWWkkWWWC.',
  '.CWWWWWWWWC.', '.CWWWWWWWWC.', '.CCWCWWCWCC.', '..C.CC.C.C..',
], { line: '#24508c' });
SPR.wisp2 = bake([
  '....CCCC....', '..CCWWWWCC..', '.CWWWWWWWWC.', '.CWkkWWkkWC.', '.CWkkWWkkWC.', '.CWWkkkkWWC.', '.CWWkkkkWWC.',
  '.CWWWWWWWWC.', '.CWWWWWWWWC.', '..CWCWWCWC..', '.C.C.CC.C...',
], { line: '#24508c' });

// ---------- bosses (left half, mirrored) ----------
{
  const k = [
    '...n.........',
    '..nB.........',
    '.nBB.........',
    '.nBB.......ff',
    '.nBBn...fffff',
    '..nBBn.ffffff',
    '...nBBBffffff',
    '....nBFffffff',
    '....ffFffffff',
    '...fffFFFffff',
    '....ffFYYFfff',
    '.....fFkYYFff',
    '.....ffffffFF',
    '.....ffffFFFF',
    '......ffWFkkF',
    '......FffWkkk',
    '....ffFFfffkR',
    '..fffffFFFFRR',
    '.ffffffffFFRR',
    'ffffffXffffRR',
    'ffffffxXfffFR',
    'fffFfffxXfffF',
    'fff.Fffffxxxx',
    'fff.FFfffffff',
    'Fff.Frrrrrrrr',
    'WFf.FRRRRRRRY',
    'W.W..rrRRRRRR',
    '.....ffffFrRR',
    '.....fffF..rr',
    '.....FffF....',
    '....FFFF.....',
    '....kkkk.....',
  ];
  SPR.krampus = bake(k, { mirror: true });
  const kb = k.slice();
  kb[13] = '.....fffWkWkW'; kb[14] = '......ffkkkkk'; kb[15] = '......FfkkkRR'; kb[10] = '....ffFWWFfff'; kb[11] = '.....fFRWWFff';
  SPR.krampusRoar = bake(kb, { mirror: true });
}
{
  const s = [
    '..........SSSS',
    '........SSSSSS',
    '.......SSSSSSS',
    '......SSSSSSSS',
    '......SSSSSSSS',
    '.....WSSSSSSSS',
    '.....WSWWWWSSS',
    '....WWSSkkSSSS',
    '....WWSSkkSSSs',
    '....WWPPPSSSss',
    '....WWPWWWWWWW',
    '....WWWWWWWWWW',
    '....WWWWWWWkkk',
    '.....WWWWWWWWW',
    '...RRWWWWWWWWW',
    '..RRRRWWWWWWWW',
    '.RRRRRRWWWWWWW',
    '.RRRRRRRWWWWWW',
    'RRRRRRRRRRWWWW',
    'RRRRRRRRRRRRWW',
    'RRRRrRRRRRRRWW',
    'RRRr.RRRRRRRWW',
    'WWWW.RRRRRRRWW',
    'kkk..kkkkkkkYY',
    'kkk..kkkkkkkYk',
    '.....RRRRRRRWW',
    '.....WWWWWWWWW',
    '.....RRRRRRr..',
    '.....rRRRRr...',
    '.....WWWWW....',
    '.....kkkkk....',
    '....kkkkkk....',
  ];
  SPR.santa = bake(s, { mirror: true });
  const ho = s.slice();
  ho[6] = '.....WWWWSSSSS'; ho[7] = '....WWSSRkSSSS'; ho[12] = '....WWWWWWkkkk'; ho[13] = '.....WWWWWkRRR'; ho[14] = '...RRWWWWWkkkk';
  SPR.santaHo = bake(ho, { mirror: true });
}
{
  const body = [
    '..............b..b..', '.............bb.bb..', '..............bbb...', '..............BBBB..', '.............BBBkBB.',
    '.............BBBBBRR', '...BBBBBBBBBRRBBnn..', 'W.BBBBBBBBBBYRBB....', 'WBBBBBBBBBBBRRB.....', '.BBBBBBBBBBBBB......',
    '.BBnnnnnnnnBBB......',
  ];
  SPR.deer = bake([...body, '.BB.BB...BB.BB......', 'BB...BB.BB...BB.....', 'k.....k.k.....k.....']);
  SPR.deer2 = bake([...body, '..BBB.....BBB.......', '..BB.B....BB.B......', '...k..k....k..k.....']);
}
SPR.penguin = bake([
  '...kkkkkk...', '..kkkkkkkk..', '.kkWWkkWWkk.', '.kWkWWWkWWk.', '.kWWWOOWWWk.', '.GGGGGGGGGG.', '.kGGWWWWGkk.',
  'kkkWWWWWWkkk', 'kkWWWWWWWWkk', 'k.WWWWWWWW.k', '..WWWWWWWW..', '..kWWWWWWk..', '..OOO..OOO..',
]);

// ---------- scenery ----------
SPR.tree = bake([
  '.......YY.......', '......YYYY......', '.......GG.......', '......GGGG......', '.....GGlGGG.....', '....GGGGGRGg....',
  '......GGGG......', '.....GGGGGG.....', '....GCGGGGGg....', '...GGGGGGYGgg...', '..GGGlGGGGGGgg..', '....GGGGGGGG....',
  '...GGGGGGGGGg...', '..GGRGGGGCGGgg..', '.GGGGGGGGGGGggg.', 'GGGGGYGGGGGRGggg', '.ggGGGGGGGGGggg.', '......bBBb......',
  '......bBBb......', '....bbbBBbbb....',
]);
SPR.barrel = bake([
  '..BBBBBBBB..', '.BbbbbbbbbB.', '.BBBBBBBBBB.', 'XXXXXXXXXXXX', 'BBbBBbBBbBBb', 'BBbBBbBBbBBb', 'BBbBBbBBbBBb', 'BBbBBbBBbBBb',
  'XXXXXXXXXXXX', '.BbBBbBBbBb.', '.BBBBBBBBBB.', '..bbbbbbbb..',
]);
SPR.pillar = bake([
  '..CCCCCCCCCC..', '.CWWCCCCCCCCC.', 'CWWCCCCCCCCCcC', 'CWCCCCCCCWCCcC', 'CCCCCCCCWCCCcc', 'CCCWCCCCCCCCcc', 'CCWCCCCCCCCccc',
  'CCCCCCCCCCCccc', 'cCCCCCCWCCCccc', 'cCCCCCWCCCCcci', 'ccCCCCCCCCCcci', 'cccCCCCCCcccii', 'ccccCCCcccciii', '.cccccccciiii.',
  '..cciiiiiiii..',
], { line: '#1c3560' });
SPR.brazier = bake(['.XXXXXXXX.', 'xXXXXXXXXx', '.xxxxxxxx.', '..xxxxxx..', '....xx....', '....xx....', '...xxxx...', '..xxxxxx..']);
SPR.pedestal = bake(['.XXXXXXXXXXXX.', 'XXXXXXXXXXXXXX', 'xxxxxxxxxxxxxx', '.xXXXXXXXXXXx.', '.xXXXXXXXXXXx.', 'xxxxxxxxxxxxxx']);
SPR.goldPillar = bake([
  '.YYYYYYYYYYYY.', 'YWWYYYYYYYYYyy', 'yYYYYYYYYYYyyo', '..yYYYYYYyyo..', '...YWYyYyyo...', '...YWYyYyyo...', '...YWYyYyyo...', '...YWYyYyyo...',
  '...YWYyYyyo...', '...YWYyYyyo...', '...YWYyYyyo...', '...YWYyYyyo...', '..YYYYYYyyyo..', '.YWYYYYYYYyyo.', 'YYYYYYYYYYyyyo', 'yyyyyyyyyyyooo',
]);
SPR.chest = bake([
  '..BBBBBBBBBB..', '.BBBBBBBBBBBB.', 'BBBBBBBBBBBBBB', 'YYYYYYYYYYYYYY', 'BBBBBBYYBBBBBB', 'BBBBBBYkBBBBBB', 'BBBBBBYYBBBBBB',
  'bBBBBBBBBBBBBb', 'YYYYYYYYYYYYYY',
]);
SPR.chestOpen = bake([
  '.bbbbbbbbbbbb.', 'BkkkkkkkkkkkkB', 'BkkkkkkkkkkkkB', 'YYYYYYYYYYYYYY', 'BBBBBBYYBBBBBB', 'BBBBBBYkBBBBBB', 'bBBBBBBBBBBBBb',
  'YYYYYYYYYYYYYY',
]);
SPR.pot = bake([
  '....YYyYYYYy....', '..YYYyYYYYYyYY..', '.YyYYYYyYYYYYyY.', 'xxxxxxxxxxxxxxxx', 'xXXKKKKKKKKKKKxx', '.xXKKKKKKKKKKKx.',
  'xXKKKKKKKKKKKKKx', 'xXKKKKKKKKKKKKKx', 'xKKKKKKKKKKKKKKx', 'xKKKKKKKKKKKKKKx', '.xKKKKKKKKKKKKx.', '..xxKKKKKKKKxx..',
  '...xx......xx...',
]);
SPR.gate = bake([
  '...WR...', '..RWWR..', '..WRRW..', '..WWRR..', '..RWWR..', '..RRWW..', '..WRRW..', '..WWRR..', '..RWWR..', '..RRWW..',
  '..WRRW..', '..WWRR..', '..RWWR..', '..RRWW..', '..WRRW..', '..WWRR..',
]);

// ---------- pickups, shots and HUD ----------
SPR.coin = [
  ['..YYYY..', '.YYYYYY.', 'YYyyyYYY', 'YYyYYYYY', 'YYyYYYYY', 'YYyyyYYY', '.YYYYYY.', '..yyyy..'],
  ['...YY...', '..YYYY..', '..YyYY..', '..YyYY..', '..YyYY..', '..YyYY..', '..YYYY..', '...yy...'],
  ['...YY...', '...YY...', '...YY...', '...YY...', '...YY...', '...YY...', '...YY...', '...yy...'],
].map((r) => bake(r.map((x) => x)));
SPR.coin.push(SPR.coin[1]);
const shamrock = ['...GGG...', '...GGG...', '..GGlGG..', 'GGGGGGGGG', 'GGlGGGlGG', 'GGGGGGGGG', '.GG.g.GG.', '....g....', '...gg....'];
SPR.heart = bake(shamrock);
SPR.heartEmpty = bake(shamrock.map((r) => r.replace(/[GgLl]/g, 'K')), { flat: true });
SPR.heartHalf = bake(shamrock.map((r) => r.slice(0, 5) + r.slice(5).replace(/[GgLl]/g, 'K')), { flat: true });
SPR.snowball = bake(['.WWW.', 'WWWWW', 'WWWWw', 'WWWww', '.www.'], { line: '#4a5c94' });
SPR.icicle = bake(['..W..', '.WCW.', 'WCCCW', '.WCW.', '..W..'], { line: '#24508c' });
SPR.coal = bake(['.XXx.', 'XWXxK', 'XXxxK', 'xxKKk', '.KKk.'], { line: '#c9d3e8' });
SPR.ember = bake(['...Y...', '.O.YO..', '.OYYOR.', 'OYWWYOR', 'OYWWWYR', 'ROYYYOR', '.RROOR.'], { line: '#9c1f3a' });
SPR.ember2 = bake(['..Y....', '..OY.O.', '.ROYYO.', 'ROYWWYO', 'RYWWWYO', 'ROYYYOR', '.ROORR.'], { line: '#9c1f3a' });
SPR.note = bake(['.YYY.', 'YYWYY', 'YWWWY', 'YYWYY', '.YYY.'], { line: '#9c1f3a' });
SPR.bomb = bake(['...XX...', '..XYYX..', '..pppp..', '.pPPppp.', 'ppPppppp', 'YYYYYYYY', 'pppppppm', '.pppppm.', '..pmmm..']);
SPR.bombHot = bake(['...YY...', '..OYYO..', '..RRRR..', '.RuRRRR.', 'RuRRRRRR', 'OYOYOYOY', 'RRRRRRRr', '.RRRRrr.', '..rrrr..'], { line: '#5a1020' });
SPR.bombLive = bake(['...XX...', '..XYYX..', '..WWWW..', '.WWWWWW.', 'WWWWWWWW', 'RRRRRRRR', 'WWWWWWWW', '.WWWWWW.', '..WWWW..']);

SPR.bigSnow = bake(['..WWW..', '.WWWWW.', 'WWWWWWw', 'WWqWWWw', 'WWWWwww', '.Wwwww.', '..www..'], { line: '#4a5c94' });
SPR.purse = bake(['...BB.BB...', '....YYY....', '...BBBBB...', '..BBnBBBb..', '.BBnYYBBBb.', '.BnBYyBBBb.', '.BBBYYBBBb.', '.BBBBBBBbb.', '..bbbbbbb..']);

// ---------- relic icons ----------
// Some belong to relics that are out of the game for now (see DESIGN.md).
const ICONS = {
  lockon: ['....RR....', '..RR..RR..', '.R..RR..R.', '.R......R.', 'R..R..R..R', 'R..R..R..R', '.R......R.', '.R..RR..R.', '..RR..RR..', '....RR....'],
  steady: ['..S.S.S...', '..S.S.S.S.', '..S.S.S.S.', '..SSSSSSS.', 'SsSSSSSSS.', 'SSsSSSSSs.', '.SSSSSSSs.', '..SSSSSs..', '..GGGGGg..', '..YYYYYy..'],
  wind: ['...CCC....', '..C...C...', '......C...', 'WWWWWC..CC', '.........C', 'CCCCCCCCC.', '..........', 'WWWWWW....', '......W...', '....WW....'],
  finish: ['....Y.....', '.Y..Y..Y..', '..YYOYY...', '..YOWOY...', 'YYOWWWOYY.', '..YOWOY...', '..YYOYY...', '.Y..Y..Y..', '....Y.....'],
  splitter: ['......CCC.', '......WCC.', '.....C.CC.', 'WW..C.....', 'WWCC......', 'WW..C.....', '.....C.CC.', '......WCC.', '......CCC.'],
  powder: ['......Y...', '.....O.Y..', '....x.....', '..BBBBBB..', '.XXXXXXXX.', '.BBRRRBbb.', '.BBRRRBbb.', '.XXXXXXXX.', '.BBBBBBbb.', '..bbbbbb..'],
  venom: ['....GG....', '....GG....', '...GllG...', '...GlGG...', '..GlGGGG..', '.GllGGGGg.', '.GlkGGkGg.', '.GGkGGkGg.', '.GGGGGGgg.', '..gGGGgg..', '...gggg...'],
  gambit: ['RRRRRRRRR.', 'RWWWWWWWR.', 'RWWRWRWWR.', 'RWRRRRRWR.', 'RWRRRRRWR.', 'RWWRRRWWR.', 'RWWWRWWWR.', 'RWWWWWWWR.', 'RRRRRRRRR.'],
  ricochet: ['WW......CC', 'WW.....CC.', '..C...C...', '..C...C...', '...C.C....', '...C.C....', '....C.....', 'xxxxxxxxxx', 'XXXXXXXXXX'],
  yarn: ['...RRRR....', '..RuRRrR...', '.RuRrRRRr..', '.RRrRRrRr..', '.RrRRrRRr..', '.RRRrRRrr..', '..RrRRrr...', '...rrrr.RR.', '.........RR', '......RRRR.'],
  bauble: ['....XX.....', '...XYYX....', '..xXXXxx...', '.xXXXxxxx..', 'xXXXxxxxxx.', 'xXXxxxxxxK.', 'xxxxxxxxxK.', 'xxxxxxxxKK.', '.xxxxxxKK..', '..xxKKKK...'],
  bell: ['....YY.....', '...YYYY....', '..YWYYYy...', '..YWYYYy...', '..YWYYYy...', '.YYYYYYyy..', '.YYYYYYyy..', 'YYYYYYYYyy.', '....kk.....', '....yy.....'],
  frost: ['....C......', '.C..C..C...', '..C.C.C....', '...CWC.....', 'CCCWWWCCC..', '...CWC.....', '..C.C.C....', '.C..C..C...', '....C......'],
  ember: ['....R......', '...RR......', '...ROR.R...', '.R.ROORR...', '.RROOOOR...', 'RROOYYOOR..', 'ROOYYYYOR..', 'ROYYWWYOR..', '.ROYWWYR...', '..RRRRR....'],
  static: ['.....YYY...', '....YYY....', '...YYY.....', '..YYY......', '.YYYYYY....', '....YYY....', '...YYY.....', '..YYY......', '..YY.......', '..Y........'],
  twin: ['.WWW.......', 'WWWWW......', 'WWWWw.R....', '.Www..RR...', '...RRRRR...', '...RR..WWW.', '......WWWWW', '......WWWWw', '.......Www.'],
  rainbow: ['...RRRRR...', '..ROOOOOR..', '.ROYYYYYOR.', 'ROYGGGGGYOR', 'ROYGcccGYOR', 'ROYGc.cGYOR', 'WWWWW.WWWWW', 'WWWWW.WWWWW', '.WWW...WWW.'],
  shoe: ['.XX....XX..', 'XXx....XXx.', 'XKx....XKx.', 'XXx....XXx.', 'XKx....XKx.', 'XXXx..XXXx.', '.XXKXXKXx..', '..XXXXXx...', '...xxxx....'],
  boots: ['..kkkk.....', '..gggg.....', '..gGGg.....', '..gGGg.....', '..YYYY.....', '..YkkY.....', '..YYYYggg..', '..gGGGGGGg.', '..gGGGGGGg.', '..kkk.kkkk.'],
  stout: ['.WWWWWW....', 'WWWWWWWW...', '.WWWWWWXXX.', '.KbbbbKX.X.', '.KbbbbKX.X.', '.KbbbbKX.X.', '.KbbbbKXXX.', '.KbbbbK....', '.KbbbbK....', '.KKKKKK....'],
  miser: ['...YYYY....', '.YYYyYYYY..', 'xxxxxxxxxx.', '.xXKKKKKx..', 'xXKKKKKKKx.', 'xXKKKKKKKx.', 'xKKKKKKKKx.', '.xKKKKKKx..', '..xxxxxx...'],
  barbed: ['g..X...X..g', '.gXgg.gXgg.', '..Xg.gXg.gX', '.gRgg.gRg..', 'gXg..gXg.gX', '..ggXg.ggg.', '..X.gg..X..', '.gRg.gXgRg.', 'gg.gXg..g.g'],
  grip: ['.......BBB.', '......BBnB.', '......BBBB.', '.....BBBB..', '....BBB....', '...BBB.....', '..RRB......', '.RWR.......', 'RWR........', 'BR.........'],
  snowball: ['....WWW....', '..WWWWWWW..', '.WWWWWWWWw.', '.WWqWWWWww.', 'WWWWWWWWWww', 'WWWWWWqWWww', 'WWWWWWWWwww', '.WWWWWWwww.', '..WwwwwwW..', 'qqqwwwwqqqq'],
  mistle: ['.....B.....', '.....B.....', '..G..B..G..', '.GGG.B.GGG.', 'GGlGGBGGlGG', '.GGGGBGGGG.', '..GGWRWGG..', '...WWWWW...', '....WRW....'],
  clover: ['..GG.GG....', '.GGGGGGG...', '.GlGGGlG...', '..GGGGG....', '.GlGGGlG...', '.GGGGGGG...', '..GG.GG....', '....g......', '....gg.....', '.....g.....'],
  buckle: ['YYYYYYYYYYY', 'YWWYYYYYYYy', 'YY.......Yy', 'YY..YYY..Yy', 'YY.......Yy', 'YY..YYY..Yy', 'YY.......Yy', 'YYYYYYYYYYy', '.yyyyyyyyyy'],
};
SPR.icon = {};
Object.assign(ICONS, { heavy: ICONS.bauble, snowpom: ICONS.snowball, loose: ICONS.twin, storm: ICONS.static });
for (const k in ICONS) SPR.icon[k] = bake(ICONS[k]);
SPR.icon.present = SPR.presents[0];

// ---------- light masks: soft circles turned into ordered dither, so light stays pixelated ----------
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const lightCache = {};
function lightMask(r) {
  r = Math.round(r / 4) * 4;
  if (lightCache[r]) return lightCache[r];
  const [c, g] = makeCanvas(r * 2, r * 2);
  const img = g.createImageData(r * 2, r * 2);
  for (let y = 0; y < r * 2; y++) {
    for (let x = 0; x < r * 2; x++) {
      const d = hyp(x - r + 0.5, (y - r + 0.5)) / r;
      const v = clamp(1.25 - d * 1.25, 0, 1) * 5 + (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
      img.data[(y * r * 2 + x) * 4 + 3] = clamp(Math.floor(v) / 5, 0, 1) * 255;
    }
  }
  g.putImageData(img, 0, 0);
  return (lightCache[r] = c);
}
