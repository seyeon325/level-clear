/** 아레나(미니게임) 도트 그림: 캐릭터 · 아이템 · 눈밭 · 코트 */
import { DODGE, SNOW, TEAM_COLORS, TERRI, TERRITORY } from '../../../shared/arena';
import { buildCharacterSheet, FRAME_H, FRAME_W } from '../game/art/characters';
import { snowColor, valueNoise } from '../game/art/ground';
import { hash2, PixelCanvas } from '../game/art/pixel';
import { buildProp } from '../game/art/props';

type G = CanvasRenderingContext2D;
const sheets = new Map<number, HTMLCanvasElement>();
export function sheet(look: number) {
  let s = sheets.get(look);
  if (!s) sheets.set(look, (s = buildCharacterSheet(look)));
  return s;
}
/** 발 위치(x,y) 기준으로 캐릭터 한 명 */
/** 움직이는 것을 그릴 때 맞추는 격자: 화면 1px (아레나 배율에 따라 바뀜) */
let grid = 1;
export const setSnap = (z: number) => void (grid = Number.isInteger(z) ? z : 1);
export const snap = (v: number) => Math.round(v * grid) / grid;

export function drawChar(g: G, look: number, x: number, y: number, dir: number, moving: boolean, t: number, alpha = 1, sit = false) {
  const s = sheet(look);
  const row = sit ? 4 : dir === 0 ? 0 : dir === 1 ? 1 : 2;
  const col = sit ? 0 : moving ? 2 + (Math.floor(t / 100) % 4) : (t + look * 700) % 2900 < 130 ? 1 : 0;
  g.globalAlpha = 0.28 * alpha;
  g.fillStyle = '#0c111c';
  g.fillRect(snap(x) - 5, snap(y) - 2, 10, 3);
  g.fillRect(snap(x) - 4, snap(y) - 3, 8, 5);
  g.globalAlpha = alpha;
  const dx = snap(x) - FRAME_W / 2;
  const dy = snap(y) - 24;
  if (dir === 3 && !sit) {
    g.save();
    g.translate(dx * 2 + FRAME_W, 0);
    g.scale(-1, 1);
    g.drawImage(s, col * FRAME_W, row * FRAME_H, FRAME_W, FRAME_H, dx, dy, FRAME_W, FRAME_H);
    g.restore();
  } else g.drawImage(s, col * FRAME_W, row * FRAME_H, FRAME_W, FRAME_H, dx, dy, FRAME_W, FRAME_H);
  g.globalAlpha = 1;
}

export function make(w: number, h: number, fn: (g: G, R: (x: number, y: number, w: number, h: number, c: string) => void) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  fn(g, (x, y, ww, hh, col) => {
    g.fillStyle = col;
    g.fillRect(Math.round(x), Math.round(y), Math.round(ww), Math.round(hh));
  });
  return c;
}

// ------------------------------------------------------------------ 바닥 아이템

const ITEM_ART: { c: Record<string, string>; r: string[] }[] = [
  // 물감 폭탄
  { c: { k: '#2b2430', g: '#5b5068', r: '#d4505a', y: '#f2c45a', b: '#4f86c6', w: '#ffffff' }, r: ['..........yy....', '.........k.y....', '........k.......', '.....kkkkk......', '...kkgggkkkk....', '..kgwgkkkkkkk...', '..kgwkkrrkkkk...', '.kkgkkrrrkkbkk..', '.kkkkkrrkkbbkk..', '.kkkyykkkkbbkk..', '.kkyyykkkkkkkk..', '..kyykkrrkkkk...', '..kkkkkrrkkkk...', '...kkkkkkkkk....', '.....kkkkk......', '................'] },
  // 십자 물감 (네 방향 화살표)
  { c: { r: '#d4505a', b: '#4f86c6', y: '#f2c45a', g: '#4f9a67', w: '#ffffff' }, r: ['.......rr.......', '......rrrr......', '.....rrrrrr.....', '.......rr.......', '.......rr.......', '..b....rr....y..', '.bb....ww....yy.', 'bbbbbbwwwwyyyyyy', 'bbbbbbwwwwyyyyyy', '.bb....ww....yy.', '..b....gg....y..', '.......gg.......', '.......gg.......', '.....gggggg.....', '......gggg......', '.......gg.......'] },
  // 장화
  { c: { r: '#c2453f', d: '#8f2c2a', w: '#ffffff', s: '#d9e6f0', y: '#f2c45a' }, r: ['................', '...wwwwwww......', '...wssssww......', '....rrrrd.......', '....rrrrd.......', 'y...rrrrd.......', '.yy.rrrrd.......', '....rrrrrd......', 'yyy.rrrrrrrd....', '....rrrrrrrrd...', '.yy.rrrrrrrrrd..', 'y...rrrrrrrrrd..', '....ddddddddd...', '....dd....ddd...', '................', '................'] },
  // 제설기
  { c: { r: '#d4505a', d: '#9c3038', y: '#f2c45a', k: '#2b2f3a', w: '#e4ecf2', b: '#8fc3e0' }, r: ['................', '.....rrrrr......', '.....rbbbr......', '.....rbbbr...y..', '.....rrrrr..yy..', '.rrrrrrrrrryyy..', '.rdrdrdrrrryyyy.', '.rrrrrrrrrryyyy.', '.rrrrrrrrrryyyy.', '.ddddddddddyyyy.', '..kkk..kkk.yyyy.', '.kkwkkkkwkk.yyy.', '.kwwwkkwwwk..yy.', '.kkwkk.kwkk...y.', '..kkk...kkk.....', '................'] },
];
/** 바닥에 놓인 아이템 (0 물감 폭탄 · 1 십자 물감 · 2 장화 · 3 제설기) */
export const itemArt = ITEM_ART.map(({ c, r }) => {
  let img: HTMLCanvasElement | null = null;
  return () => (img ??= make(18, 18, (_g, R) => {
    const at = (x: number, y: number) => (r[y]?.[x] && r[y][x] !== '.' ? r[y][x] : '');
    for (let y = -1; y <= 16; y++) for (let x = -1; x <= 16; x++) if (!at(x, y) && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1))) R(x + 1, y + 1, 1, 1, '#141a24');
    r.forEach((l, y) => [...l].forEach((ch, x) => ch !== '.' && R(x + 1, y + 1, 1, 1, c[ch])));
  }));
});
/** 둥실 떠 있는 아이템 + 빛나는 바닥 */
export function drawItem(g: G, x: number, y: number, kind: number, t: number) {
  const b = Math.sin(t / 260 + x) * 2;
  g.globalAlpha = 0.35 + Math.sin(t / 180 + y) * 0.12;
  g.fillStyle = '#fff1c4';
  g.fillRect(Math.round(x) - 9, Math.round(y) - 3, 18, 6);
  g.fillRect(Math.round(x) - 6, Math.round(y) - 5, 12, 10);
  g.globalAlpha = 1;
  g.drawImage(itemArt[kind](), snap(x - 9), snap(y - 20 + b));
}

// ------------------------------------------------------------------ 눈 치우기

/** 눈이 걷힌 뒤 드러나는 돌바닥 */
export function bakeSnowBase(): HTMLCanvasElement {
  const w = SNOW.cols * 16;
  const h = SNOW.rows * 16;
  const pc = new PixelCanvas(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const row = Math.floor(y / 10);
      const bx = Math.floor((x + (row % 2) * 9) / 18);
      const seam = y % 10 === 9 || (x + (row % 2) * 9) % 18 === 17;
      const n = hash2(bx, row, 4);
      pc.set(x, y, seam ? '#7f7668' : y % 10 === 0 ? '#b9ad9b' : n > 0.7 ? '#a69a88' : n > 0.35 ? '#aea291' : '#9d917f');
      if (!seam && valueNoise(x, y, 26, 8) > 0.72) pc.set(x, y, '#c5cdd2');
    }
  const c = pc.flush();
  const g = c.getContext('2d')!;
  // 가장자리 생울타리
  const hedge = (x: number, y: number, ww: number, hh: number) => {
    g.fillStyle = '#1e3029';
    g.fillRect(x, y, ww, hh);
    for (let j = 0; j < hh; j += 4)
      for (let i = (j / 4) % 2 ? 2 : 0; i < ww; i += 5) {
        g.fillStyle = hash2(x + i, y + j) > 0.5 ? '#2c4439' : '#3d5a4c';
        g.fillRect(x + i, y + j, 4, 3);
      }
    g.fillStyle = '#e4ecf2';
    for (let i = 0; i < ww; i += 3) g.fillRect(x + i, y, 3, 2 + Math.floor(hash2(i, y) * 3));
  };
  hedge(0, 0, w, 14);
  hedge(0, 14, 8, h - 14);
  hedge(w - 8, 14, 8, h - 14);
  hedge(0, h - 8, w, 8);
  return c;
}
/** 깊이 1~3 눈 타일 (이웃에 따라 가장자리 둥글림) */
export function paintSnowCell(g: G, depth: number[], i: number, j: number) {
  const d = (a: number, b: number) => (a < 0 || b < 0 || a >= SNOW.cols || b >= SNOW.rows ? 0 : depth[b * SNOW.cols + a]);
  const v = d(i, j);
  const x = i * 16;
  const y = j * 16;
  g.clearRect(x, y, 16, 16);
  if (!v) return;
  const c = v === 3 ? ['#f7fafc', '#ffffff', '#c3d1dd'] : v === 2 ? ['#dfe8ef', '#eef4f8', '#aebfce'] : ['#bfccd6', '#cdd8e0', '#93a5b5'];
  g.globalAlpha = v === 1 ? 0.86 : 1;
  g.fillStyle = c[0];
  g.fillRect(x, y, 16, 16);
  g.fillStyle = c[1];
  for (let k = 0; k < 5; k++) g.fillRect(x + Math.floor(hash2(i * 5 + k, j, 2) * 13), y + Math.floor(hash2(i, j * 7 + k, 3) * 12), 3, 1);
  g.fillStyle = c[2];
  if (d(i, j + 1) < v) g.fillRect(x, y + 13, 16, 3);
  if (d(i + 1, j) < v) g.fillRect(x + 15, y, 1, 16);
  if (d(i - 1, j) < v) g.fillRect(x, y, 1, 16);
  if (d(i, j - 1) < v) {
    g.fillStyle = '#ffffff';
    g.fillRect(x, y, 16, 1);
  }
  g.globalAlpha = 1;
  for (const [a, b, cx, cy] of [[-1, -1, 0, 0], [1, -1, 14, 0], [-1, 1, 0, 14], [1, 1, 14, 14]]) if (!d(i + a, j) && !d(i, j + b)) g.clearRect(x + cx, y + cy, 2, 2);
}

// ------------------------------------------------------------------ 점령전

export function bakeTerritory(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = TERRITORY.w;
  c.height = TERRITORY.h;
  const g = c.getContext('2d')!;
  for (let j = 0; j < TERRI.rows; j++)
    for (let i = 0; i < TERRI.cols; i++) {
      g.fillStyle = (i + j) % 2 ? '#8e98a6' : '#99a3b0';
      g.fillRect(i * 16, j * 16, 16, 16);
      g.fillStyle = '#7d8795';
      g.fillRect(i * 16, j * 16 + 15, 16, 1);
      g.fillRect(i * 16 + 15, j * 16, 1, 16);
      if (hash2(i, j) > 0.8) {
        g.fillStyle = '#aeb8c4';
        g.fillRect(i * 16 + 3 + Math.floor(hash2(i, j, 2) * 8), j * 16 + 4, 4, 1);
      }
    }
  return c;
}
const MARK: Record<string, string[]> = {
  sun: ['..#..', '#.#.#', '.###.', '#.#.#', '..#..'],
  drop: ['..#..', '..#..', '.###.', '#####', '.###.'],
  leaf: ['...##', '..###', '.###.', '###..', '#....'],
  heart: ['##.##', '#####', '#####', '.###.', '..#..'],
};
/** 색만으로 구분하지 않도록 팀마다 무늬를 함께 새김 */
export function teamTile(t: number): HTMLCanvasElement {
  const c = TEAM_COLORS[t];
  return make(16, 16, (_g, R) => {
    R(0, 0, 16, 16, c.color);
    R(0, 0, 16, 1, c.light);
    R(0, 0, 1, 16, c.light);
    R(0, 15, 16, 1, c.dark);
    R(15, 0, 1, 16, c.dark);
    MARK[c.mark].forEach((r, j) => [...r].forEach((v, i) => v === '#' && R(5 + i, 5 + j, 1, 1, c.light)));
  });
}
export function pillarArt(): HTMLCanvasElement {
  return make(36, 66, (g, R) => {
    R(2, 38, 32, 26, '#2a1f1a');
    R(3, 39, 30, 24, '#78634e');
    R(3, 39, 30, 2, '#a58a6c');
    for (let y = 46; y < 62; y += 6) R(3, y, 30, 1, '#5d4c3c');
    R(3, 36, 30, 4, '#e4ecf2');
    const p = buildProp('pineSmall').canvas;
    const s = Math.min(30 / p.width, 44 / p.height, 1);
    g.imageSmoothingEnabled = false;
    g.drawImage(p, 18 - (p.width * s) / 2, 42 - p.height * s, p.width * s, p.height * s);
  });
}

// ------------------------------------------------------------------ 피구

export function bakeDodge(): HTMLCanvasElement {
  const pc = new PixelCanvas(DODGE.w, DODGE.h);
  const c = DODGE.court;
  for (let y = 0; y < DODGE.h; y++)
    for (let x = 0; x < DODGE.w; x++) {
      const inC = x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h;
      if (inC) {
        const left = x < c.x + c.w / 2;
        const stripe = Math.floor((x - c.x) / 32) % 2;
        pc.set(x, y, left ? (stripe ? '#8d7a5d' : '#95816a') : stripe ? '#5f7590' : '#677d98');
        if (hash2(x >> 2, y >> 2, 3) > 0.93 && (x & 3) < 2 && (y & 3) === 0) pc.set(x, y, '#a89680');
      } else pc.set(x, y, snowColor(x + 300, y + 40));
    }
  const can = pc.flush();
  const g = can.getContext('2d')!;
  g.fillStyle = '#f1f5f8';
  g.fillRect(c.x - 2, c.y - 2, c.w + 4, 3);
  g.fillRect(c.x - 2, c.y + c.h - 1, c.w + 4, 3);
  g.fillRect(c.x - 2, c.y, 3, c.h);
  g.fillRect(c.x + c.w - 1, c.y, 3, c.h);
  g.fillRect(c.x + c.w / 2 - 1, c.y, 3, c.h);
  // 뒤쪽 펜스와 조명
  g.fillStyle = '#4d3f32';
  for (let x = 4; x < DODGE.w; x += 20) g.fillRect(x, 8, 3, 22);
  g.fillStyle = '#78634e';
  g.fillRect(0, 12, DODGE.w, 4);
  g.fillRect(0, 21, DODGE.w, 4);
  g.fillStyle = '#e4ecf2';
  g.fillRect(0, 10, DODGE.w, 2);
  for (let x = 14; x < DODGE.w; x += 26) {
    g.fillStyle = '#2a2420';
    g.fillRect(x - 13, 4 + ((x / 26) % 2 ? 1 : 0), 26, 1);
    g.fillStyle = ['#ffc65a', '#d4695c', '#7d9fc0'][Math.floor(x / 26) % 3];
    g.fillRect(x, 5, 3, 4);
  }
  return can;
}
export const ballArt = () =>
  make(11, 11, (g) => {
    const px = ['...#####...', '.##sssss##.', '.#sswwssss#', '#sswwsssss#', '#ssssssssd#', '#sssssssdd#', '#ssssssddd#', '.#ssssddd#.', '.##ddddd##.', '...#####...'];
    const m: Record<string, string> = { '#': '#5a1f1c', s: '#cf5548', w: '#f4b5a8', d: '#a13c34' };
    px.forEach((r, j) =>
      [...r].forEach((v, i) => {
        if (v === '.') return;
        g.fillStyle = m[v];
        g.fillRect(i, j, 1, 1);
      }),
    );
  });
