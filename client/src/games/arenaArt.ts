/** 아레나(미니게임) 도트 그림: 캐릭터 · 별장 가구 · 벽 · 눈밭 · 코트 */
import { DODGE, SNOW, TEAM_COLORS, TERRI, TERRITORY, VILLA, type HideSpot } from '../../../shared/arena';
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

// ------------------------------------------------------------------ 별장

const FLOOR: Record<string, [string, string, string]> = {
  wood: ['#8f6a48', '#865f40', '#775336'],
  wood2: ['#7a5740', '#714f39', '#623f2c'],
  wood3: ['#6c5a4a', '#635142', '#544336'],
  tile: ['#b8b3a6', '#aaa598', '#8f8a7e'],
  stone: ['#767d87', '#6d747e', '#5b626c'],
};
const PAPER: Record<string, [string, string, string]> = {
  wood: ['#5f7367', '#566a5e', '#3f5047'],
  wood2: ['#8a4f46', '#7f473f', '#5f322c'],
  wood3: ['#4d6079', '#45576f', '#334256'],
  tile: ['#c9bfa6', '#beb398', '#978c73'],
  stone: ['#8b8f96', '#80848b', '#63676e'],
};

export function bakeVilla(): HTMLCanvasElement {
  return make(VILLA.w, VILLA.h, (_g, R) => {
    R(0, 0, VILLA.w, VILLA.h, '#191f2b');
    const T = 16;
    for (const r of VILLA.rooms) {
      const [a, b, l] = FLOOR[r.floor];
      const x0 = r.x * T;
      const y0 = r.y * T;
      const w = r.w * T;
      const h = r.h * T;
      R(x0, y0, w, h, a);
      if (r.floor.startsWith('wood'))
        for (let y = 0; y < h; y += 8) {
          R(x0, y0 + y + 7, w, 1, l);
          for (let x = (hash2(y, r.x) * 40) | 0; x < w; x += 44) {
            R(x0 + x, y0 + y, 1, 7, l);
            if (hash2(x, y, 3) > 0.6) R(x0 + x + 1, y0 + y, Math.min(43, w - x - 1), 7, b);
          }
        }
      else
        for (let y = 0; y < h; y += T)
          for (let x = 0; x < w; x += T) {
            if (((x + y) / T) % 2) R(x0 + x, y0 + y, T, T, b);
            R(x0 + x, y0 + y + T - 1, T, 1, l);
            R(x0 + x + T - 1, y0 + y, 1, T, l);
          }
      R(x0, y0, w, 5, 'rgba(10,14,24,0.28)');
    }
    // 문 자리 바닥
    for (const [x, y, w, h] of [[13, 6, 1, 2], [26, 6, 1, 2], [13, 13, 1, 2], [13, 20, 1, 2], [26, 13, 1, 2], [26, 20, 1, 2], [6, 13, 2, 2], [19, 13, 2, 2], [32, 13, 2, 2]]) {
      R(x * T, y * T, w * T, h * T, '#6f5038');
      for (let k = 0; k < h * T; k += 8) R(x * T, y * T + k + 7, w * T, 1, '#5c402b');
    }
    for (const p of VILLA.props) {
      if (p.k.startsWith('rug')) {
        const c = p.k === 'rug' ? ['#7d3b36', '#a5574a', '#d9a65d'] : ['#33506b', '#4d6f94', '#d9ccb6'];
        R(p.x, p.y, p.w, p.h, c[0]);
        R(p.x + 3, p.y + 3, p.w - 6, p.h - 6, c[2]);
        R(p.x + 4, p.y + 4, p.w - 8, p.h - 8, c[1]);
        for (let x = p.x + 12; x < p.x + p.w - 10; x += 14) R(x, p.y + p.h / 2 - 3, 6, 6, c[0]);
        for (let y = p.y; y < p.y + p.h; y += 3) {
          R(p.x - 2, y, 2, 1, c[2]);
          R(p.x + p.w, y, 2, 1, c[2]);
        }
      }
    }
    const paperAt = (x: number, y: number) => {
      const r = VILLA.rooms.find((q) => x >= q.x * T && x < (q.x + q.w) * T && y >= q.y * T && y < (q.y + q.h) * T);
      return PAPER[r?.floor ?? 'wood'];
    };
    for (const w of VILLA.walls) {
      const horizontal = w.w > w.h && w.h >= 32;
      if (horizontal) {
        R(w.x, w.y, w.w, 14, '#262c3a');
        R(w.x, w.y + 12, w.w, 2, '#3b4457');
        for (let x = w.x; x < w.x + w.w; x += 2) {
          const [a, b, d] = paperAt(x, w.y + 36);
          R(x, w.y + 14, 2, 13, (x / 2) % 6 < 3 ? a : b);
          R(x, w.y + 27, 2, 5, d);
          R(x, w.y + 27, 2, 1, b);
        }
      } else {
        R(w.x, w.y, w.w, w.h, '#262c3a');
        if (w.w <= 16) {
          R(w.x, w.y, 1, w.h, '#3b4457');
          R(w.x + w.w - 1, w.y, 1, w.h, '#1a202c');
          if (w.x > 0 && w.x < VILLA.w - 16) {
            R(w.x, w.y + w.h - 12, w.w, 12, '#57493c');
            R(w.x, w.y + w.h - 12, w.w, 1, '#6f5e4d');
          }
        }
      }
    }
    // 벽난로
    const f = VILLA.props.find((p) => p.k === 'fireplace')!;
    R(f.x - 4, 2, f.w + 8, 6, '#5a6068');
    R(f.x, 6, f.w, 26, '#757c86');
    for (let y = 0; y < 26; y += 5) for (let x = (y / 5) % 2 ? 4 : 0; x < f.w; x += 9) R(f.x + x, 6 + y + 4, 8, 1, '#5a6068');
    R(f.x + 8, 14, f.w - 16, 18, '#1a1410');
    R(f.x + 11, 22, f.w - 22, 10, '#c94a34');
    R(f.x + 13, 20, 5, 12, '#f0803f');
    R(f.x + 19, 18, 4, 14, '#ffc65a');
    R(f.x + 15, 25, 7, 7, '#fff3b0');
    R(f.x - 2, 10, f.w + 4, 3, '#a87b52');
    // 창문 (밤)
    for (const [x, y] of [[4.2, 0], [34, 0], [29.6, 0]]) {
      R(x * T, 10, 24, 18, '#4d3f32');
      R(x * T + 2, 12, 20, 14, '#22344f');
      R(x * T + 11, 12, 2, 14, '#4d3f32');
      R(x * T + 4, 15, 2, 2, '#cfe0ee');
      R(x * T + 16, 20, 2, 2, '#cfe0ee');
      void y;
    }
  });
}

/** 숨는 가구 한 점 (아래쪽 가운데가 기준) */
export function spotArt(s: HideSpot): HTMLCanvasElement {
  const W = s.w + 4;
  const HH: Record<string, number> = { wardrobe: 42, curtain: 34, bed: 42, desk: 28, locker: 36, crate: 22, sofa: 28, shed: 34, shelf: 42 };
  const H = HH[s.k];
  const o = '#2a1f1a';
  return make(W, H, (_g, R) => {
    const box = (x: number, y: number, w: number, h: number, c: string, l: string, d: string) => {
      R(x, y, w, h, o);
      R(x + 1, y + 1, w - 2, h - 2, c);
      R(x + 1, y + 1, w - 2, 1, l);
      R(x + 1, y + h - 3, w - 2, 2, d);
    };
    switch (s.k) {
      case 'wardrobe':
        box(1, 0, W - 2, H - 1, '#7d5838', '#a87b52', '#573b26');
        R(4, 5, W / 2 - 5, H - 13, '#6a482d');
        R(W / 2 + 1, 5, W / 2 - 5, H - 13, '#6a482d');
        R(5, 6, W / 2 - 7, 1, '#8f6743');
        R(W / 2 + 2, 6, W / 2 - 7, 1, '#8f6743');
        R(W / 2 - 1, 4, 1, H - 10, o);
        R(W / 2 - 4, 19, 2, 4, '#d9a65d');
        R(W / 2 + 2, 19, 2, 4, '#d9a65d');
        break;
      case 'curtain':
        R(0, 0, W, 3, '#573b26');
        R(0, 0, W, 1, '#a87b52');
        for (let x = 1; x < W - 1; x += 1) R(x, 3, 1, H - 6 + (x % 6 < 3 ? 1 : 0), x % 6 === 0 ? '#742f2c' : x % 6 < 3 ? '#a5463f' : '#8d3b36');
        R(1, 4, W - 2, 1, '#742f2c');
        R(1, H - 6, W - 2, 1, '#d9a65d');
        break;
      case 'bed':
        box(1, 0, W - 2, 12, '#7d5838', '#a87b52', '#573b26');
        R(1, 9, W - 2, H - 13, o);
        R(2, 10, W - 4, H - 16, '#e8e2d4');
        R(6, 12, W - 12, 7, '#ffffff');
        R(6, 18, W - 12, 1, '#c9c2b2');
        R(2, 21, W - 4, H - 27, '#4d6f94');
        R(2, 21, W - 4, 2, '#7d9fc0');
        for (let x = 5; x < W - 5; x += 7) R(x, 26, 2, H - 34, '#41617f');
        R(2, H - 6, W - 4, 3, '#15100d');
        R(1, H - 5, 3, 5, '#573b26');
        R(W - 4, H - 5, 3, 5, '#573b26');
        break;
      case 'desk':
        R(1, 6, W - 2, 8, o);
        R(2, 7, W - 4, 5, '#a87b52');
        R(2, 7, W - 4, 1, '#c79a6c');
        R(2, 14, W - 4, H - 16, '#120d0b');
        R(1, 13, 4, H - 13, '#7d5838');
        R(W - 5, 13, 4, H - 13, '#7d5838');
        R(W / 2 - 8, 1, 10, 7, '#e8e2d4');
        R(W / 2 - 7, 3, 7, 1, '#9c9484');
        R(W / 2 + 6, 2, 4, 5, '#b5483f');
        R(6, 0, 3, 7, '#d9a65d');
        R(4, 0, 7, 3, '#f2d08e');
        break;
      case 'locker':
        box(1, 0, W - 2, H - 1, '#5f7385', '#8ba0b2', '#415262');
        R(W / 2, 2, 1, H - 6, '#415262');
        for (const x of [4, W / 2 + 3]) for (let y = 5; y < 12; y += 3) R(x, y, 5, 1, '#33424f');
        R(W / 2 - 3, 17, 1, 4, '#dfe8ee');
        R(W / 2 + 2, 17, 1, 4, '#dfe8ee');
        break;
      case 'crate':
        box(1, 2, W - 2, H - 3, '#a87b52', '#c79a6c', '#7d5838');
        for (let y = 7; y < H - 4; y += 5) R(2, y, W - 4, 1, '#7d5838');
        R(3, 3, 3, H - 6, '#8f6743');
        R(W - 6, 3, 3, H - 6, '#8f6743');
        R(4, 5, 1, 1, '#e8e2d4');
        R(W - 5, 5, 1, 1, '#e8e2d4');
        break;
      case 'sofa':
        box(3, 0, W - 6, 17, '#5d8064', '#7fa185', '#42604b');
        R(W / 2 - 1, 2, 1, 12, '#42604b');
        box(0, 8, 8, H - 10, '#527259', '#7fa185', '#3b5643');
        box(W - 8, 8, 8, H - 10, '#527259', '#7fa185', '#3b5643');
        box(7, 14, W - 14, H - 17, '#6f9275', '#93b298', '#42604b');
        R(W / 2 - 1, 15, 1, H - 20, '#42604b');
        R(3, H - 2, 3, 2, o);
        R(W - 6, H - 2, 3, 2, o);
        break;
      case 'shed':
        box(1, 0, W - 2, H - 1, '#6f767f', '#98a0aa', '#4d545d');
        for (const y of [4, 14, 24]) {
          R(3, y, W - 6, 8, '#262c36');
          for (let x = 4; x < W - 7; ) {
            const w = 4 + Math.floor(hash2(x + s.id, y) * 4);
            const hh = 4 + Math.floor(hash2(x, y + s.id, 2) * 4);
            if (hash2(x, y, s.id) > 0.2) R(x, y + 8 - hh, Math.min(w, W - 4 - x), hh, ['#b5483f', '#d9a65d', '#8d7660', '#4d6f94', '#d9ccb6'][Math.floor(hash2(x, y, 7 + s.id) * 5)]);
            x += w + 1;
          }
        }
        break;
      case 'shelf':
        box(1, 0, W - 2, H - 1, '#7d5838', '#a87b52', '#573b26');
        for (const y of [4, 16, 28]) {
          R(3, y, W - 6, 10, '#33231a');
          for (let x = 4; x < W - 5; ) {
            const w = 2 + Math.floor(hash2(x + s.id, y, 5) * 2);
            const hh = 6 + Math.floor(hash2(x, y + s.id, 4) * 4);
            R(x, y + 10 - hh, w, hh, ['#8a332e', '#4d6f94', '#5d8064', '#d9ccb6', '#a9763a', '#573b50'][Math.floor(hash2(x, y, 9 + s.id) * 6)]);
            x += w + (hash2(x, y, 1) > 0.86 ? 3 : 0);
          }
        }
        break;
    }
  });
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
