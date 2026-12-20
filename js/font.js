'use strict';
// A 5x7 bitmap font. Canvas text is anti-aliased, which would break the pixel look.
// Each glyph is five column bytes, lowest bit at the top, for ASCII 32 to 126.

const FONT_HEX =
  '0000000000' + '00005F0000' + '0007000700' + '147F147F14' + '242A7F2A12' + '2313086462' + '3649562050' +
  '0008070300' + '001C224100' + '0041221C00' + '2A1C7F1C2A' + '08083E0808' + '0080703000' + '0808080808' +
  '0000606000' + '2010080402' + '3E5149453E' + '00427F4000' + '7249494946' + '2141494D33' + '1814127F10' +
  '2745454539' + '3C4A494931' + '4121110907' + '3649494936' + '464949291E' + '0000140000' + '0040340000' +
  '0008142241' + '1414141414' + '0041221408' + '0201590906' + '3E415D594E' + '7C1211127C' + '7F49494936' +
  '3E41414122' + '7F4141413E' + '7F49494941' + '7F09090901' + '3E41415173' + '7F0808087F' + '00417F4100' +
  '2040413F01' + '7F08142241' + '7F40404040' + '7F021C027F' + '7F0408107F' + '3E4141413E' + '7F09090906' +
  '3E4151215E' + '7F09192946' + '2649494932' + '03017F0103' + '3F4040403F' + '1F2040201F' + '3F4038403F' +
  '6314081463' + '0304780403' + '6159494D43' + '007F414141' + '0204081020' + '004141417F' + '0402010204' +
  '4040404040' + '0003070800' + '2054547840' + '7F28444438' + '3844444428' + '384444287F' + '3854545418' +
  '00087E0902' + '18A4A49C78' + '7F08040478' + '00447D4000' + '2040403D00' + '7F10284400' + '00417F4000' +
  '7C04780478' + '7C08040478' + '3844444438' + 'FC18242418' + '18242418FC' + '7C08040408' + '4854545424' +
  '04043F4424' + '3C4040207C' + '1C2040201C' + '3C4030403C' + '4428102844' + '4C9090907C' + '4464544C44' +
  '0008364100' + '0000770000' + '0041360800' + '0201020402';

const GLYPHS = [];
for (let i = 0; i < FONT_HEX.length; i += 10) {
  const cols = [];
  for (let c = 0; c < 5; c++) cols.push(parseInt(FONT_HEX.substr(i + c * 2, 2), 16));
  while (cols.length > 1 && cols[0] === 0) cols.shift();
  while (cols.length > 1 && cols[cols.length - 1] === 0) cols.pop();
  GLYPHS.push(i === 0 ? [0, 0] : cols);
}
const glyph = (ch) => GLYPHS[ch.charCodeAt(0) - 32] || GLYPHS[31];

function textWidth(str) {
  let w = 0;
  for (const ch of str) w += glyph(ch).length + 1;
  return Math.max(0, w - 1);
}

const textCache = new Map();
function textCanvas(str, color, outline) {
  const key = color + '|' + (outline || '') + '|' + str;
  let c = textCache.get(key);
  if (c) return c;
  if (textCache.size > 500) textCache.clear();
  c = document.createElement('canvas');
  c.width = textWidth(str) + 2;
  c.height = 10;
  const g = c.getContext('2d');
  const plot = (ox, oy) => {
    let x = 1;
    for (const ch of str) {
      const cols = glyph(ch);
      cols.forEach((bits, i) => {
        for (let b = 0; b < 8; b++) if (bits & (1 << b)) g.fillRect(x + i + ox, 1 + b + oy, 1, 1);
      });
      x += cols.length + 1;
    }
  };
  if (outline) {
    g.fillStyle = outline;
    for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1]]) plot(ox, oy);
  }
  g.fillStyle = color;
  plot(0, 0);
  textCache.set(key, c);
  return c;
}

// opt: align 'left' | 'center' | 'right', scale, outline colour (false for none), alpha
function drawText(g, str, x, y, color = '#fdf6ec', opt = {}) {
  const c = textCanvas(str, color, opt.outline === false ? null : opt.outline || '#1a1423');
  const s = opt.scale || 1;
  let dx = x - s;
  if (opt.align === 'center') dx = x - (c.width * s) / 2;
  else if (opt.align === 'right') dx = x - (c.width - 1) * s;
  if (opt.alpha !== undefined) g.globalAlpha = opt.alpha;
  g.drawImage(c, Math.round(dx), Math.round(y - s), c.width * s, c.height * s);
  if (opt.alpha !== undefined) g.globalAlpha = 1;
}

function wrapText(str, maxW) {
  const lines = [];
  let line = '';
  for (const word of str.split(' ')) {
    const next = line ? line + ' ' + word : word;
    if (line && textWidth(next) > maxW) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}
