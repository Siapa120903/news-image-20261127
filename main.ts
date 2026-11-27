// Friday 27 November 2026, drawn from scratch in code.
// A Node program using only the standard library. No network, no
// clock, no randomness and no file reads, so two runs write
// identical bytes. One big scene, not a newspaper page: a Saudi
// oil refinery burning at night after Houthi strikes, a tanker
// burning in the Strait of Hormuz below it, and three small
// panels underneath for the rest of the day. Letters come from a
// 5 by 7 bitmap font stored here as bit rows, and the PNG bytes
// are assembled by hand at the end of this file.
//
// The day's news, as reported on 27 November 2026:
//   LEAD  Houthi strikes hit Saudi refineries (Ras Tanura claimed,
//         Jazan hit, one worker killed); Brent crude $96.57, its
//         strongest close since 6 November. Two tankers hit mines
//         in the Strait of Hormuz and caught fire.
//   Sanofi buys Insmed for $41 billion in cash.
//   Bitcoin holds $60,000 as record outflows rattle crypto.
//   A Thanksgiving blizzard cuts power on the US East Coast.
//   Also: Ukraine hits a Russian Su-34 base; Sinner has knee
//   surgery and misses three months; Mount Mayon erupts.

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const W = 1024;
const H = 1024;

// Palette, packed 0xRRGGBB.
const SKY_HIGH = 0x071224;
const SKY_LOW = 0x1a3a5e;
const SEA_DEEP = 0x0a1c30;
const SEA_GLOW = 0x7a3a08;
const FIRE_OUT = 0xd94808;
const FIRE_MID = 0xf57d0a;
const FIRE_HOT = 0xffc21a;
const FIRE_CORE = 0xffe98a;
const EMBER_RED = 0x9e2b06;
const TOWER = 0x101d30;
const TOWER_LIT = 0x2a4258;
const TANK = 0x16273e;
const SMOKE_DARK = 0x3c414c;
const SMOKE_PALE = 0x878c96;
const MOON = 0xe9e5d2;
const STAR = 0xcfd8e6;
const PAPER = 0xf2ecdd;
const PAPER_EDGE = 0xd8d0b8;
const INK = 0x191919;
const SCARLET = 0xa31f1f;
const NAVY = 0x14324e;
const TEAL = 0x1e6f6a;
const GOLD = 0xd9a514;
const WHITE = 0xffffff;
const HEADER_BG = 0x0a1424;
const GOLD_LINE = 0xc9962e;

// Split a packed colour into its channels.
function rgb(c: number): [number, number, number] {
  return [(c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff];
}

// Blend two packed colours: t = 0 gives a, t = 1 gives b.
function mix(a: number, b: number, t: number): number {
  const [ar, ag, ab] = rgb(a);
  const [br, bg, bb] = rgb(b);
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

// A tiny deterministic hash, used only to scatter stars and
// smoke puffs so the picture never changes between runs.
function hash(n: number): number {
  let x = (n * 2654435761) >>> 0;
  x ^= x >>> 13;
  x = (x * 1274126177) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

// A canvas of packed RGB pixels with small drawing helpers.
class Canvas {
  readonly w: number;
  readonly h: number;
  private readonly px: Uint8Array;

  constructor(w: number, h: number, fill: number) {
    this.w = w;
    this.h = h;
    this.px = new Uint8Array(w * h * 3);
    this.rect(0, 0, w, h, fill);
  }

  put(x: number, y: number, c: number): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const at = (y * this.w + x) * 3;
    this.px[at] = (c >> 16) & 0xff;
    this.px[at + 1] = (c >> 8) & 0xff;
    this.px[at + 2] = c & 0xff;
  }

  // Put a pixel blended over what is already there.
  putOver(x: number, y: number, c: number, t: number): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const at = (y * this.w + x) * 3;
    const cur = (this.px[at]! << 16) | (this.px[at + 1]! << 8) | this.px[at + 2]!;
    this.put(x, y, mix(cur, c, t));
  }

  rect(x: number, y: number, w: number, h: number, c: number): void {
    const x0 = Math.max(0, x);
    const y0 = Math.max(0, y);
    const x1 = Math.min(this.w, x + w);
    const y1 = Math.min(this.h, y + h);
    for (let yy = y0; yy < y1; yy += 1) {
      for (let xx = x0; xx < x1; xx += 1) this.put(xx, yy, c);
    }
  }

  frame(x: number, y: number, w: number, h: number, c: number, t = 2): void {
    this.rect(x, y, w, t, c);
    this.rect(x, y + h - t, w, t, c);
    this.rect(x, y, t, h, c);
    this.rect(x + w - t, y, t, h, c);
  }

  // Bresenham line, drawn as small squares so thick lines stay solid.
  line(x0: number, y0: number, x1: number, y1: number, c: number, t = 2): void {
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0;
    let y = y0;
    for (;;) {
      this.rect(x - Math.floor(t / 2), y - Math.floor(t / 2), t, t, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
    }
  }

  disc(cx: number, cy: number, r: number, c: number): void {
    for (let y = cy - r; y <= cy + r; y += 1) {
      for (let x = cx - r; x <= cx + r; x += 1) {
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) this.put(x, y, c);
      }
    }
  }

  // A filled triangle, by barycentric test.
  tri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: number): void {
    const minX = Math.min(x0, x1, x2);
    const maxX = Math.max(x0, x1, x2);
    const minY = Math.min(y0, y1, y2);
    const maxY = Math.max(y0, y1, y2);
    const d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (d === 0) return;
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const a = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / d;
        const b = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / d;
        if (a >= 0 && b >= 0 && 1 - a - b >= 0) this.put(x, y, c);
      }
    }
  }

  // A vertical gradient painted over rows y0..y1, full width.
  vgrad(y0: number, y1: number, top: number, bottom: number): void {
    for (let y = y0; y <= y1; y += 1) {
      const f = (y - y0) / Math.max(1, y1 - y0);
      this.rect(0, y, this.w, 1, mix(top, bottom, f));
    }
  }

  scanline(y: number): Uint8Array {
    return this.px.subarray(y * this.w * 3, (y + 1) * this.w * 3);
  }
}

const img = new Canvas(W, H, SKY_HIGH);

// --- The 5 by 7 font ---------------------------------------------------
// Each glyph is seven 5-bit rows, top to bottom, most significant
// bit on the left. Only capitals, digits and a few marks are
// needed: every label is written in capitals.
const GLYPHS: Record<string, number[]> = {
  A: [0b01110, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  B: [0b11110, 0b10001, 0b10001, 0b11110, 0b10001, 0b10001, 0b11110],
  C: [0b01110, 0b10001, 0b10000, 0b10000, 0b10000, 0b10001, 0b01110],
  D: [0b11110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b11110],
  E: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b11111],
  F: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b10000],
  G: [0b01110, 0b10001, 0b10000, 0b10111, 0b10001, 0b10001, 0b01111],
  H: [0b10001, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  I: [0b01110, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  J: [0b00111, 0b00010, 0b00010, 0b00010, 0b00010, 0b10010, 0b01100],
  K: [0b10001, 0b10010, 0b10100, 0b11000, 0b10100, 0b10010, 0b10001],
  L: [0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b11111],
  M: [0b10001, 0b11011, 0b10101, 0b10101, 0b10001, 0b10001, 0b10001],
  N: [0b10001, 0b11001, 0b10101, 0b10011, 0b10001, 0b10001, 0b10001],
  O: [0b01110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  P: [0b11110, 0b10001, 0b10001, 0b11110, 0b10000, 0b10000, 0b10000],
  Q: [0b01110, 0b10001, 0b10001, 0b10001, 0b10101, 0b10010, 0b01101],
  R: [0b11110, 0b10001, 0b10001, 0b11110, 0b10100, 0b10010, 0b10001],
  S: [0b01111, 0b10000, 0b10000, 0b01110, 0b00001, 0b00001, 0b11110],
  T: [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100],
  U: [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  V: [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01010, 0b00100],
  W: [0b10001, 0b10001, 0b10001, 0b10101, 0b10101, 0b11011, 0b10001],
  X: [0b10001, 0b10001, 0b01010, 0b00100, 0b01010, 0b10001, 0b10001],
  Y: [0b10001, 0b10001, 0b01010, 0b00100, 0b00100, 0b00100, 0b00100],
  Z: [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b10000, 0b11111],
  '0': [0b01110, 0b10001, 0b10011, 0b10101, 0b11001, 0b10001, 0b01110],
  '1': [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  '2': [0b01110, 0b10001, 0b00001, 0b00110, 0b01000, 0b10000, 0b11111],
  '3': [0b11111, 0b00010, 0b00100, 0b00010, 0b00001, 0b10001, 0b01110],
  '4': [0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010],
  '5': [0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b10001, 0b01110],
  '6': [0b00110, 0b01000, 0b10000, 0b11110, 0b10001, 0b10001, 0b01110],
  '7': [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000],
  '8': [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
  '9': [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00010, 0b01100],
  ' ': [0, 0, 0, 0, 0, 0, 0],
  '.': [0, 0, 0, 0, 0, 0b01100, 0b01100],
  ',': [0, 0, 0, 0, 0b01100, 0b00100, 0b01000],
  ':': [0, 0b01100, 0b01100, 0, 0b01100, 0b01100, 0],
  '$': [0b00100, 0b01111, 0b10100, 0b01110, 0b00101, 0b11110, 0b00100],
  '%': [0b11001, 0b11010, 0b00010, 0b00100, 0b01000, 0b01011, 0b10011],
  '+': [0, 0b00100, 0b00100, 0b01110, 0b00100, 0b00100, 0],
  '-': [0, 0, 0, 0b01110, 0, 0, 0],
  "'": [0b00100, 0b00100, 0b01000, 0, 0, 0, 0],
  '(': [0b00010, 0b00100, 0b01000, 0b01000, 0b01000, 0b00100, 0b00010],
  ')': [0b01000, 0b00100, 0b00010, 0b00010, 0b00010, 0b00100, 0b01000],
  '!': [0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0, 0b00100],
  '/': [0b00001, 0b00010, 0b00010, 0b00100, 0b01000, 0b01000, 0b10000],
  '•': [0, 0, 0b01100, 0b01100, 0, 0, 0],
};

function glyphRows(ch: string): number[] {
  return GLYPHS[ch] ?? GLYPHS[' ']!;
}

function textW(text: string, size: number): number {
  return text.length * 6 * size - size;
}

function drawText(x: number, y: number, text: string, size: number, colour: number): void {
  let cursor = x;
  for (const ch of text.toUpperCase()) {
    const rows = glyphRows(ch);
    for (let row = 0; row < 7; row += 1) {
      const bits = rows[row]!;
      for (let col = 0; col < 5; col += 1) {
        if ((bits >> (4 - col)) & 1) {
          img.rect(cursor + col * size, y + row * size, size, size, colour);
        }
      }
    }
    cursor += 6 * size;
  }
}

function centred(y: number, text: string, size: number, colour: number): void {
  drawText(Math.floor((W - textW(text, size)) / 2), y, text, size, colour);
}

// A flame tongue: stacked discs narrowing toward the top, hot
// core inside a cooler shell, so the fire reads as one shape.
function flame(cx: number, baseY: number, height: number, width: number): void {
  const steps = 22;
  for (let i = 0; i < steps; i += 1) {
    const f = i / (steps - 1); // 0 at the base, 1 at the tip
    const y = baseY - Math.round(f * height);
    const wobble = Math.round(Math.sin(f * 5.2 + cx * 0.05) * width * 0.16 * (1 - f));
    const r = Math.max(2, Math.round((width / 2) * (1 - f * 0.82)));
    const c = f < 0.35 ? FIRE_OUT : f < 0.65 ? FIRE_MID : f < 0.88 ? FIRE_HOT : FIRE_CORE;
    img.disc(cx + wobble, y, r, c);
    if (f < 0.55) img.disc(cx + wobble, y, Math.max(2, Math.round(r * 0.55)), FIRE_CORE);
  }
}

// A rising smoke column: soft overlapping discs that drift with
// height, pale where the fire lights them from below.
function smoke(cx: number, baseY: number, height: number, drift: number): void {
  const puffs = 16;
  for (let i = 0; i < puffs; i += 1) {
    const f = i / (puffs - 1);
    const y = baseY - Math.round(f * height);
    const x = cx + Math.round(drift * f * f) + Math.round(Math.sin(f * 6 + cx) * 5);
    const r = Math.round(16 + f * 38);
    const shade = mix(SMOKE_DARK, SMOKE_PALE, Math.min(0.55, f * 0.5 + 0.12));
    for (let yy = y - r; yy <= y + r; yy += 1) {
      for (let xx = x - r; xx <= x + r; xx += 1) {
        if ((xx - x) * (xx - x) + (yy - y) * (yy - y) <= r * r) {
          img.putOver(xx, yy, shade, 0.25);
        }
      }
    }
  }
}

// --- The picture ---------------------------------------------------------
const SCENE_TOP = 64;
const SHORE = 560;
const PANELS_TOP = 748;

// Sky.
img.vgrad(SCENE_TOP, SHORE, SKY_HIGH, SKY_LOW);

// Header band with the date.
img.rect(0, 0, W, SCENE_TOP, HEADER_BG);
img.rect(0, SCENE_TOP - 3, W, 3, GOLD_LINE);
drawText(28, 15, 'FRIDAY 27 NOVEMBER 2026', 5, WHITE);

// Stars, kept out of the fire glow in the middle.
for (let i = 0; i < 110; i += 1) {
  const x = 30 + (hash(i * 3 + 11) % 950);
  const y = 78 + (hash(i * 5 + 7) % 330);
  if (x > 330 && x < 700 && y > 140) continue;
  const s = hash(i + 101) % 3;
  img.rect(x, y, s === 2 ? 2 : 1, s === 2 ? 2 : 1, s === 0 ? STAR : WHITE);
}

// Moon, top right.
img.disc(882, 148, 34, MOON);
img.disc(872, 140, 7, mix(MOON, NAVY, 0.25));
img.disc(894, 158, 5, mix(MOON, NAVY, 0.25));
img.disc(884, 132, 4, mix(MOON, NAVY, 0.18));

// Sea below the shore.
for (let y = SHORE; y < PANELS_TOP; y += 1) {
  const f = (y - SHORE) / (PANELS_TOP - SHORE);
  img.rect(0, y, W, 1, mix(SEA_DEEP, mix(SEA_DEEP, SEA_GLOW, 0.25), f));
}

// Fire glow behind the refinery.
for (const [gx, gy, gr, ga] of [
  [500, 500, 190, 0.30],
  [430, 520, 140, 0.25],
  [600, 300, 90, 0.22],
] as const) {
  for (let y = gy - gr; y <= gy + gr; y += 1) {
    for (let x = gx - gr; x <= gx + gr; x += 1) {
      const d2 = (x - gx) * (x - gx) + (y - gy) * (y - gy);
      if (d2 <= gr * gr) img.putOver(x, y, FIRE_MID, ga * (1 - Math.sqrt(d2) / gr));
    }
  }
}

// Storage tanks on the left.
function tank(x: number, w: number, top: number): void {
  img.rect(x, top, w, SHORE - top, TANK);
  img.rect(x, top, w, 8, TOWER_LIT);
  img.rect(x + 6, top + 16, 3, SHORE - top - 16, TOWER_LIT);
  img.rect(x + w - 9, top + 16, 3, SHORE - top - 16, TOWER_LIT);
}
tank(52, 74, 492);
tank(140, 74, 478);
tank(228, 74, 496);

// Distillation columns with lit bands.
function column(x: number, w: number, top: number): void {
  img.rect(x, top, w, SHORE - top, TOWER);
  for (let y = top + 18; y < SHORE - 8; y += 26) {
    img.rect(x, y, w, 4, TOWER_LIT);
  }
  img.rect(x - 4, top - 6, w + 8, 6, TOWER_LIT);
}
column(348, 46, 352);
column(408, 34, 300);
column(458, 52, 382);

// Flare stack with cross braces.
img.rect(598, 250, 18, SHORE - 250, TOWER);
for (let y = 270; y < SHORE - 20; y += 34) {
  img.line(598, y, 616, y + 34, TOWER_LIT, 3);
  img.line(616, y, 598, y + 34, TOWER_LIT, 3);
}

// The main blaze at the foot of the columns.
flame(440, SHORE, 190, 62);
flame(505, SHORE, 245, 74);
flame(566, SHORE, 155, 50);
// Fire on the middle tank and on the flare stack.
flame(177, 480, 110, 44);
flame(607, 252, 120, 46);

// Smoke rising and drifting right.
smoke(490, 400, 270, 110);
smoke(177, 430, 210, 60);
smoke(607, 240, 190, 130);

// Burning tanker in the strait, bow to the right.
img.rect(664, 640, 296, 42, 0x1d3249);
img.tri(960, 640, 1004, 664, 960, 682, 0x1d3249);
img.rect(664, 682, 340, 3, FIRE_HOT);
img.rect(700, 612, 118, 28, TOWER_LIT);
for (let i = 0; i < 5; i += 1) img.rect(710 + i * 22, 620, 12, 10, FIRE_HOT);
img.rect(896, 600, 26, 40, SCARLET);
img.rect(896, 600, 26, 8, TOWER);
flame(978, 650, 85, 38);
smoke(978, 620, 150, 70);
// Firelight shimmering on the water.
for (let i = 0; i < 42; i += 1) {
  const x = 390 + (hash(i * 13 + 5) % 280);
  const y = SHORE + 30 + (hash(i * 7 + 3) % 60);
  const len = 14 + (hash(i + 41) % 36);
  img.rect(x, y, 3, len, hash(i) % 2 ? FIRE_HOT : FIRE_MID);
}
for (let i = 0; i < 26; i += 1) {
  const x = 660 + (hash(i * 17 + 9) % 320);
  const y = SHORE + 10 + (hash(i * 11 + 2) % 50);
  img.rect(x, y, 3, 20 + (hash(i + 77) % 46), FIRE_MID);
}

// The day's headline, big and few words, over the sky.
drawText(40, 92, 'BRENT $96.57', 8, FIRE_HOT);
drawText(42, 170, 'SAUDI REFINERIES HIT', 4, WHITE);
drawText(42, 204, 'HORMUZ TANKERS MINED', 3, STAR);

// --- The three small panels --------------------------------------------
img.rect(0, PANELS_TOP, W, H - PANELS_TOP, PAPER);
img.rect(0, PANELS_TOP, W, 4, GOLD_LINE);

function panel(x: number, head: string, sub: string, drawIcon: (cx: number, cy: number) => void): void {
  const w = 314;
  const y0 = 772;
  const y1 = 996;
  img.frame(x, y0, w, y1 - y0, PAPER_EDGE, 2);
  const cx = x + Math.floor(w / 2);
  drawIcon(cx, 832);
  drawText(cx - Math.floor(textW(head, 3) / 2), 888, head, 3, INK);
  drawText(cx - Math.floor(textW(sub, 3) / 2), 922, sub, 3, SCARLET);
}

// Sanofi's $41B buyout of Insmed: a capsule.
panel(24, 'SANOFI BUYS INSMED', '$41 BILLION DEAL', (cx, cy) => {
  img.line(cx - 36, cy, cx + 36, cy, SCARLET, 30);
  img.line(cx, cy, cx + 36, cy, WHITE, 30);
  img.disc(cx - 36, cy, 15, SCARLET);
  img.disc(cx + 36, cy, 15, WHITE);
  img.disc(cx - 36, cy, 15, SCARLET);
});

// Bitcoin holds $60,000: a gold coin.
panel(355, 'BITCOIN HOLDS', '$60,000', (cx, cy) => {
  img.disc(cx, cy, 36, GOLD);
  img.disc(cx, cy, 28, FIRE_HOT);
  drawText(cx - 12, cy - 17, 'B', 5, NAVY);
});

// Thanksgiving blizzard on the US East Coast: a snowflake.
panel(686, 'BLIZZARD HITS', 'US EAST COAST', (cx, cy) => {
  for (const [dx, dy] of [[0, -1], [1, 0], [1, -1], [1, 1]] as const) {
    img.line(cx - dx * 34, cy - dy * 34, cx + dx * 34, cy + dy * 34, TEAL, 5);
  }
  img.disc(cx, cy, 7, TEAL);
});

centred(1006, 'ALSO: UKRAINE HITS RUSSIAN AIRBASE • SINNER OUT 3 MONTHS • MAYON ERUPTS', 2, INK);

// --- PNG encoding, written by hand -------------------------------------
const CRC_TABLE = new Int32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function u32be(value: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(value >>> 0, 0);
  return b;
}

function pngChunk(kind: string, data: Buffer): Buffer {
  const head = Buffer.concat([u32be(data.length), Buffer.from(kind, 'ascii'), data]);
  return Buffer.concat([head, u32be(crc32(head.subarray(4)))]);
}

function encodePng(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type 2: RGB
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y += 1) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    raw.set(img.scanline(y), y * (1 + W * 3) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'entry.png'), encodePng());
