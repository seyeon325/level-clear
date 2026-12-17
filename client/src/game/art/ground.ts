/**
 * 눈 덮인 마을 바닥 전체를 한 장의 텍스처로 굽고, 밤 조명 지도를 만듭니다.
 */
import { TILE, WORLD_H, WORLD_W } from '../../../../shared/constants';
import { T, tileAt, TREE, WORLD, type TileType } from '../../../../shared/map';
import { P } from './palette';
import { hash2, mix, PixelCanvas } from './pixel';
import { PROP_SHADOW } from './props';

const W = WORLD_W;
const H = WORLD_H;

/** 부드러운 값 노이즈 */
export function valueNoise(x: number, y: number, scale: number, seed: number) {
  const gx = x / scale;
  const gy = y / scale;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const s = (t: number) => t * t * (3 - 2 * t);
  const a = hash2(x0, y0, seed);
  const b = hash2(x0 + 1, y0, seed);
  const c = hash2(x0, y0 + 1, seed);
  const d = hash2(x0 + 1, y0 + 1, seed);
  return a + (b - a) * s(fx) + (c - a) * s(fy) + (a - b - c + d) * s(fx) * s(fy);
}

/** 눈밭: 낱알 노이즈 대신 2px 단위로 끊어지는 넓은 덩어리 */
export function snowColor(x: number, y: number) {
  const qx = x & ~1;
  const qy = y & ~1;
  const v = valueNoise(qx, qy, 34, 7) * 0.7 + valueNoise(qx, qy, 12, 3) * 0.3;
  if (v > 0.66) return P.snowLight;
  if (v < 0.27) return P.snow2;
  // 드문드문 반짝이는 십자 결정
  const cx = Math.floor(x / 23);
  const cy = Math.floor(y / 19);
  if (hash2(cx, cy, 61) > 0.8) {
    const dx = x - cx * 23 - 11;
    const dy = y - cy * 19 - 9;
    if ((dx === 0 && Math.abs(dy) <= 1) || (dy === 0 && Math.abs(dx) <= 1)) return '#ffffff';
  }
  return P.snow;
}
/** 길 위에 남은 눈 무더기 (가장자리가 또렷한 덩어리) */
function drift(x: number, y: number, scale: number, seed: number, cut: number): string | null {
  const v = valueNoise(x & ~1, y & ~1, scale, seed);
  return v > cut + 0.04 ? P.snowLight : v > cut ? P.snowDark : null;
}

let baked: HTMLCanvasElement | null = null;
export function bakeGround(): HTMLCanvasElement {
  if (baked) return baked;
  const pc = new PixelCanvas(W, H);
  const ter = new Uint8Array(W * H);
  // 1) 타일 → 픽셀 지형. 눈과 만나는 경계는 노이즈로 흐트러뜨려 쌓인 눈처럼
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const t = tileAt(Math.floor(x / TILE), Math.floor(y / TILE));
      const jx = x + Math.round((valueNoise(x, y, 11, 31) - 0.5) * 9);
      const jy = y + Math.round((valueNoise(x, y, 11, 47) - 0.5) * 9);
      const j = tileAt(Math.floor(jx / TILE), Math.floor(jy / TILE));
      const soft = (v: TileType) => v !== T.DECK && v !== T.ICE && v !== T.WALL;
      ter[y * W + x] = soft(t) && soft(j) ? j : t;
    }
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? T.GRASS : ter[y * W + x]);

  // 2) 재질
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const t = ter[y * W + x];
      const n = hash2(x, y, 1);
      let c: string;
      switch (t) {
        case T.PATH: {
          // 둥근 자갈돌 길
          const row = Math.floor(y / 6);
          const off = row % 2 ? 5 : 0;
          const cell = Math.floor((x + off) / 10);
          const lx = (x + off) % 10;
          const ly = y % 6;
          const tone = hash2(cell, row, 21);
          c = tone > 0.7 ? P.paveLight : tone > 0.35 ? P.pave : P.pave2;
          if (ly === 0 || lx === 0) c = P.paveDark;
          else if (ly === 1 && lx > 1 && lx < 8) c = mix(c, '#ffffff', 0.22);
          else if ((ly === 5 && lx > 1) || lx === 9) c = mix(c, P.paveDark, 0.4);
          c = drift(x, y, 15, 12, 0.76) ?? c;
          break;
        }
        case T.PLAZA: {
          // 트리를 중심으로 둥글게 깔린 돌바닥
          const dx = x + 0.5 - TREE.x;
          const dy = (y + 0.5 - (TREE.y - 4)) * 1.35;
          const d = Math.hypot(dx, dy);
          const ring = Math.floor(d / 9);
          const ang = Math.atan2(dy, dx) / (Math.PI * 2) + 0.5;
          const segs = Math.max(8, ring * 5);
          const sa = ang * segs + (ring % 2) * 0.5;
          const tone = hash2(Math.floor(sa), ring, 5);
          c = tone > 0.72 ? P.plazaLight : tone > 0.36 ? P.plaza : P.plaza2;
          if (ring === 9 || ring === 15) c = tone > 0.5 ? P.redDark : mix(P.redDark, P.plaza2, 0.25);
          const fr = d % 9;
          const fa = (sa % 1) * ((d * Math.PI * 2) / segs);
          if (fr < 1 || fa < 1) c = P.plazaGrout;
          else if (fr < 2) c = mix(c, '#ffffff', 0.18);
          c = drift(x, y, 19, 19, 0.8) ?? c;
          break;
        }
        case T.DIRT: {
          const v = valueNoise(x & ~1, y & ~1, 9, 5);
          c = v > 0.68 ? '#a38a71' : v < 0.3 ? P.dirtDark : P.dirt;
          // 흩어진 잔돌
          if (hash2(x >> 2, y >> 2, 71) > 0.95 && (x & 3) < 2 && (y & 3) < 2) c = (y & 3) === 0 ? '#c9b59d' : '#6f5a47';
          break;
        }
        case T.DECK: {
          const board = Math.floor(y / 6);
          const seam = (x + board * 13) % 34 === 0;
          const tone = hash2(Math.floor((x + board * 13) / 34), board, 9);
          c = tone > 0.66 ? P.woodLight : tone > 0.33 ? P.wood : '#9a6f48';
          if (y % 6 === 5 || seam) c = P.woodDark;
          else if (y % 6 === 0) c = mix(c, '#ffffff', 0.15);
          else if (n > 0.965) c = P.woodDark;
          c = drift(x, y, 15, 23, 0.8) ?? c;
          break;
        }
        case T.STONE: {
          const lx = x % 16;
          const ly = y % 16;
          const tone = hash2(Math.floor(x / 16), Math.floor(y / 16), 4);
          c = tone > 0.5 ? P.stoneLight : '#b4bdc9';
          if (!lx || !ly) c = P.stoneDark;
          else if (lx === 1 || ly === 1) c = mix(c, '#ffffff', 0.3);
          c = drift(x, y, 14, 29, 0.78) ?? c;
          break;
        }
        case T.ICE: {
          // 빙판: 비스듬한 빛 띠 + 스케이트 자국
          const k = (((x + y * 2) % 92) + 92) % 92;
          c = k < 10 ? '#dff0f8' : k < 14 ? '#c3dfee' : k > 40 && k < 45 ? '#cfe6f2' : valueNoise(x & ~1, y & ~1, 22, 4) > 0.55 ? '#9fc8de' : '#acd1e4';
          const r = Math.hypot((x - 576) * 0.62, y - 648);
          const a = Math.atan2(y - 648, (x - 576) * 0.62);
          if ((Math.abs(r - 34) < 0.6 || Math.abs(r - 40) < 0.5) && Math.sin(a * 3 + r) > -0.2) c = '#e9f6fb';
          if (Math.abs(r - 37) < 0.5 && Math.sin(a * 5) > 0.5) c = '#7fb0cc';
          break;
        }
        default:
          c = snowColor(x, y);
      }
      pc.set(x, y, c);
    }

  // 3) 눈 두께: 길 쪽으로 쌓인 눈 턱
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const t = at(x, y);
      const up = at(x, y - 1);
      const dn = at(x, y + 1);
      if (t === T.GRASS) {
        if (dn !== T.GRASS && dn !== T.ICE && dn !== T.WALL) pc.set(x, y, P.snowDeep);
        else if (at(x, y + 2) !== T.GRASS && at(x, y + 2) !== T.ICE) pc.set(x, y, '#ffffff');
        else if (up !== T.GRASS && up !== T.WALL) pc.set(x, y, '#ffffff');
      } else if (t !== T.ICE && t !== T.WALL) {
        if (up === T.GRASS) pc.tint(x, y, P.ink, 0.34);
        else if (at(x, y - 2) === T.GRASS) pc.tint(x, y, P.ink, 0.16);
        if (t === T.DECK && dn !== T.DECK) pc.set(x, y, P.woodDeep);
      }
    }

  iceRim(pc, ter);
  footprints(pc, ter);
  snowDeco(pc, ter);
  backForest(pc);

  // 소품 그림자
  for (const p of WORLD.props) {
    const s = PROP_SHADOW[p.kind];
    if (!s || p.flat) continue;
    const [rx, ry] = s;
    for (let y = Math.floor(p.y - ry - 1); y <= Math.ceil(p.y + ry); y++)
      for (let x = Math.floor(p.x - rx); x <= Math.ceil(p.x + rx); x++) {
        const d = ((x + 0.5 - p.x) / rx) ** 2 + ((y + 0.5 - p.y) / ry) ** 2;
        if (d <= 1) pc.tint(x, y, '#2c3d55', d < 0.6 ? 0.34 : 0.2);
      }
  }
  return (baked = pc.flush());
}

/** 링크 둘레: 얼음 쪽 그늘 + 밀어둔 눈 턱 */
function iceRim(pc: PixelCanvas, ter: Uint8Array) {
  const ice = (x: number, y: number) => ter[y * W + x] === T.ICE;
  for (let y = 560; y < H - 8; y++)
    for (let x = 440; x < 710; x++) {
      if (ice(x, y)) {
        if (!ice(x, y - 1) || !ice(x, y - 2) || !ice(x, y - 3)) pc.set(x, y, '#6f9fbe');
        else if (!ice(x - 1, y) || !ice(x + 1, y) || !ice(x, y + 1)) pc.set(x, y, '#85b3cd');
        continue;
      }
      let d = 9;
      for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) if (ice(x + i, y + j)) d = Math.min(d, Math.max(Math.abs(i), Math.abs(j)) + (Math.abs(i) > 2 && Math.abs(j) > 2 ? 1 : 0));
      if (d > 4) continue;
      pc.set(x, y, d === 1 ? P.snowDark : d < 4 ? '#ffffff' : P.snow2);
    }
}

/** 눈 위 발자국 */
function footprints(pc: PixelCanvas, ter: Uint8Array) {
  const trail = (x0: number, y0: number, x1: number, y1: number, bend: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const nx = -(y1 - y0) / len;
    const ny = (x1 - x0) / len;
    for (let d = 0, i = 0; d < len; d += 7, i++) {
      const t = d / len;
      const off = Math.sin(t * Math.PI) * bend + (i % 2 ? 2 : -2);
      const x = Math.round(x0 + (x1 - x0) * t + nx * off);
      const y = Math.round(y0 + (y1 - y0) * t + ny * off);
      if (ter[y * W + x] !== T.GRASS) continue;
      pc.rect(x, y, 2, 1, P.snowDeep);
      pc.set(x, y + 1, '#ffffff');
      pc.set(x + 1, y + 1, '#ffffff');
    }
  };
  trail(200, 360, 300, 560, 24);
  trail(330, 590, 190, 500, -18);
  trail(470, 470, 400, 570, 16);
  trail(680, 480, 830, 540, 22);
  trail(1060, 380, 1030, 560, -26);
  trail(900, 640, 985, 560, 12);
  trail(640, 590, 730, 620, -10);
  trail(110, 350, 80, 530, 14);
}

/** 마른 풀 · 눈 더미 */
function snowDeco(pc: PixelCanvas, ter: Uint8Array) {
  for (let ty = 4; ty < WORLD.rows; ty++)
    for (let tx = 1; tx < WORLD.cols - 1; tx++) {
      if (tileAt(tx, ty) !== T.GRASS) continue;
      const r = hash2(tx, ty, 99);
      const x = tx * TILE + 3 + Math.floor(hash2(tx, ty, 5) * 10);
      const y = ty * TILE + 4 + Math.floor(hash2(tx, ty, 6) * 9);
      if (ter[y * W + x] !== T.GRASS || ter[(y + 3) * W + x] !== T.GRASS) continue;
      if (r < 0.14) {
        for (const [ox, h] of [[-2, 3], [0, 5], [2, 4], [4, 2]]) pc.vline(x + ox, y - h, y, hash2(x + ox, y, 3) > 0.5 ? '#9b8a66' : '#7f7152');
        pc.hline(x - 3, x + 5, y + 1, P.snowDark);
      } else if (r < 0.3) {
        const w = 4 + Math.floor(hash2(tx, ty, 8) * 5);
        pc.ellipse(x, y, w, 2.6, (_dx, dy) => (dy < -0.1 ? '#ffffff' : dy > 0.5 ? P.snowDark : P.snow));
      } else if (r < 0.34) {
        pc.ellipse(x, y, 3, 2.2, (dx, dy) => (dy < -0.2 ? P.snowLight : dx > 0.2 ? '#6d7885' : '#8793a1'));
      }
    }
}

/** 맨 위: 밤 숲 */
function backForest(pc: PixelCanvas) {
  for (let y = 0; y < 48; y++) for (let x = 0; x < W; x++) pc.set(x, y, y < 14 ? '#5d7290' : y < 30 ? '#6d839f' : P.snow2);
  for (let k = 0; k < 3; k++) {
    const base = [26, 36, 47][k];
    const col = [['#4a6078', '#41556b'], ['#3a5358', '#2f464b'], [P.pineDark, P.pineDeep]][k];
    for (let cx = -6 + k * 5; cx < W + 10; cx += 11 + Math.floor(hash2(cx, k, 2) * 7)) {
      const h = 18 + Math.floor(hash2(cx, k, 4) * 12) + k * 2;
      for (let j = 0; j < h; j++) {
        const tier = (j % 7) / 7;
        const half = Math.max(0.5, (j / h) * 8 + tier * 2.2);
        for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) {
          const snowy = tier < 0.24 && x < cx + half * 0.3 && j > 2;
          pc.set(x, base - h + j, snowy ? mix(P.snowDark, col[0], 0.3 - k * 0.12) : x < cx ? col[0] : col[1]);
        }
      }
    }
  }
}

// ------------------------------------------------------------------ 밤 조명 지도

export const LIGHT_SCALE = 2;
/** 밤 색 (곱하기로 덮음) */
const NIGHT = [98, 116, 160];
export interface Light {
  x: number;
  y: number;
  r: number;
  /** 0~1 */
  a: number;
  c?: [number, number, number];
}
const WARM: [number, number, number] = [255, 208, 138];
export function worldLights(): Light[] {
  const out: Light[] = [];
  for (const p of WORLD.props) {
    if (p.kind === 'lamp') out.push({ x: p.x, y: p.y - 14, r: 76, a: 0.85 });
    if (p.kind === 'lantern') out.push({ x: p.x, y: p.y - 8, r: 46, a: 0.8 });
    if (p.kind === 'campfire') out.push({ x: p.x, y: p.y, r: 104, a: 1, c: [255, 178, 104] });
    if (p.kind === 'house') out.push({ x: p.x, y: p.y + 2, r: 70, a: 0.9 }, { x: p.x, y: p.y - 34, r: 48, a: 0.5 });
    if (p.kind === 'foodtruck') out.push({ x: p.x, y: p.y + 8, r: 108, a: 0.95 });
    if (p.kind === 'stall') out.push({ x: p.x, y: p.y + 4, r: 64, a: 0.8 });
    if (p.kind === 'picnic') out.push({ x: p.x, y: p.y - 14, r: 56, a: 0.5 });
    if (p.kind === 'expo') out.push({ x: p.x, y: p.y - 30, r: 120, a: 0.95, c: [225, 240, 255] }, { x: p.x, y: p.y + 14, r: 80, a: 0.7, c: [225, 240, 255] });
    if (p.kind === 'bigTree') out.push({ x: p.x, y: p.y - 40, r: 130, a: 0.8 }, { x: p.x, y: p.y + 16, r: 150, a: 0.55 });
    if (p.kind === 'photoWall') for (const dx of [-52, 0, 52]) out.push({ x: p.x + dx, y: p.y - 34, r: 62, a: 1, c: [240, 236, 226] }, { x: p.x + dx, y: p.y + 10, r: 56, a: 0.5 });
    if (p.kind === 'sign') out.push({ x: p.x, y: p.y - 18, r: 44, a: 0.7 });
    if (p.kind === 'sleigh') out.push({ x: p.x, y: p.y - 6, r: 40, a: 0.5 });
    if (p.kind === 'tent') out.push({ x: p.x, y: p.y - 6, r: 40, a: 0.6 });
    if (p.kind === 'gate') out.push({ x: p.x - 38, y: p.y - 20, r: 48, a: 0.7 }, { x: p.x + 38, y: p.y - 20, r: 48, a: 0.7 });
  }
  return out;
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export function bakeLight(w: number, h: number, lights: Light[], night = NIGHT, scale = LIGHT_SCALE): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w / scale);
  c.height = Math.ceil(h / scale);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = `rgb(${night.join(',')})`;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.globalCompositeOperation = 'lighter';
  for (const l of lights) {
    const [r, g, b] = l.c ?? WARM;
    const x = l.x / scale;
    const y = l.y / scale;
    const rr = l.r / scale;
    const grd = ctx.createRadialGradient(x, y, 0, x, y, rr);
    const col = (a: number) => `rgba(${r},${g},${b},${(a * l.a).toFixed(3)})`;
    grd.addColorStop(0, col(0.62));
    grd.addColorStop(0.35, col(0.36));
    grd.addColorStop(0.7, col(0.1));
    grd.addColorStop(1, col(0));
    ctx.fillStyle = grd;
    ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
  // 밝기를 몇 단계로 끊고 경계만 디더로 섞어 도트 조명으로
  const im = ctx.getImageData(0, 0, c.width, c.height);
  const d = im.data;
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++) {
      const i = (y * c.width + x) * 4;
      const lum = (d[i] + d[i + 1] + d[i + 2]) / 3;
      const base = (night[0] + night[1] + night[2]) / 3;
      const t = Math.max(0, (lum - base) / (255 - base)) * 7;
      const q = Math.floor(t + 0.28 + (BAYER[(y & 3) * 4 + (x & 3)] / 16) * 0.44) / 7;
      if (t < 0.01) continue;
      const k = Math.min(1, q);
      const s = t > 0 ? k / (t / 7) : 0;
      for (let ch = 0; ch < 3; ch++) d[i + ch] = Math.min(255, night[ch] + (d[i + ch] - night[ch]) * Math.min(2, s));
    }
  ctx.putImageData(im, 0, 0);
  return c;
}
let lightMap: HTMLCanvasElement | null = null;
export function worldLightMap() {
  return (lightMap ??= bakeLight(WORLD_W, WORLD_H, worldLights()));
}
