/**
 * 겨울 마을 소품·건물 픽셀 아트. 전부 코드로 그립니다.
 * 졸업전시 조형물만 공식 그래픽(client/public/expo)을 픽셀 크기로 줄여 사용합니다.
 */
import type { PropKind } from '../../../../shared/map';
import { buildFood } from './foods';
import { BRAND_PAL, LOGO } from './brandData';
import { kitFrame } from './characters';
import { P } from './palette';
import { drawPixelText, hash2, measurePixelText, mix, PixelCanvas, PIXEL_FONT, PIXEL_FONT_BOLD } from './pixel';

const OUT = P.ink;

// ------------------------------------------------------------------ 공식 그래픽 (전시)

export const EXPO_IMG = new Map<string, HTMLImageElement>();
/** 공식 픽토그램·글자 이미지를 미리 받아 둠 (실패해도 게임은 계속됨) */
export function loadExpoImages(names = ['i-scissors', 'i-rock', 'i-paper', 'w-gawi', 'w-bawi', 'w-bo', 'i-trophy', 'i-balance', 'i-mountain']): Promise<void> {
  return Promise.all(
    names.filter((n) => !EXPO_IMG.has(n)).map(
      (n) =>
        new Promise<void>((res) => {
          const im = new Image();
          const done = () => res();
          im.onload = () => {
            EXPO_IMG.set(n, im);
            done();
          };
          im.onerror = done;
          im.src = `/expo/${n}.png`;
          setTimeout(done, 5000);
        }),
    ),
  ).then(() => undefined);
}
/** 이미지를 도트 크기로 줄여 찍기 (평균 색 + 알파 이진화) */
export function stampImage(pc: PixelCanvas, name: string, x: number, y: number, w: number, h: number) {
  const im = EXPO_IMG.get(name);
  if (!im) return false;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  const k = Math.min(w / im.width, h / im.height);
  const iw = im.width * k;
  const ih = im.height * k;
  ctx.drawImage(im, (w - iw) / 2, h - ih, iw, ih);
  const d = ctx.getImageData(0, 0, w, h).data;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const o = (j * w + i) * 4;
      if (d[o + 3] < 110) continue;
      const q = (v: number) => Math.min(255, Math.round(v / 12) * 12).toString(16).padStart(2, '0');
      pc.set(x + i, y + j, `#${q(d[o])}${q(d[o + 1])}${q(d[o + 2])}`);
    }
  return true;
}

// ------------------------------------------------------------------ 나무

function pine(h: number, wide: number, seed: number): PixelCanvas {
  const W = wide * 2 + 4;
  const pc = new PixelCanvas(W, h + 6);
  const cx = W / 2;
  pc.rect(cx - 2, h - 4, 4, 9, P.woodDeep);
  pc.vline(cx - 2, h - 4, h + 4, P.woodDark);
  const tiers = h > 44 ? 5 : h > 30 ? 4 : 3;
  for (let t = tiers - 1; t >= 0; t--) {
    const top = 2 + (t * (h - 12)) / tiers;
    const hh = (h - 4) / tiers + 7;
    const half = wide * (0.42 + (0.58 * (t + 1)) / tiers);
    for (let y = 0; y < hh; y++) {
      const k = y / hh;
      const w = Math.max(0.6, half * k);
      for (let x = Math.floor(cx - w); x < Math.ceil(cx + w); x++) {
        const u = (x + 0.5 - cx) / w;
        const jag = hash2(x, t, seed) * 3;
        if (y > hh - 1 - jag) continue;
        const n = hash2(x, y + t * 40, seed + 3);
        let c: string = u < -0.35 ? P.pineLight : u > 0.35 ? P.pineDark : P.pine;
        if (n > 0.82) c = P.pineDark;
        if (k > 0.8) c = u > 0 ? P.pineDeep : P.pineDark;
        // 가지 위에 쌓인 눈
        const edge = 1 - Math.abs(u);
        if (k < 0.5 && u < 0.55 && hash2(x >> 1, t, seed + 9) > 0.25 && k < 0.2 + edge * 0.4 + (u < 0 ? 0.12 : 0)) c = u < -0.1 ? P.snowLight : P.snow2;
        pc.set(x, Math.round(top + y), c);
      }
    }
  }
  pc.outline('#18251f');
  return pc;
}

/** 광장 중앙의 대형 트리 (불빛·장식은 따로 얹음) */
export const BIG_TREE = { w: 132, h: 168 };
function bigTree(): PixelCanvas {
  const { w: W, h: H } = BIG_TREE;
  const pc = new PixelCanvas(W, H);
  const cx = W / 2;
  // 화분 받침
  pc.rect(cx - 12, H - 24, 24, 12, P.woodDeep);
  for (let y = 0; y < 14; y++) pc.hline(Math.round(cx - 25 + y * 0.4), Math.round(cx + 24 - y * 0.4), H - 16 + y, y < 3 ? P.redLight : y % 5 === 4 ? P.redDark : P.red);
  pc.hline(cx - 26, cx + 25, H - 16, P.amberLight);
  pc.hline(cx - 26, cx + 25, H - 15, P.amber);
  const tiers = 7;
  for (let t = tiers - 1; t >= 0; t--) {
    const top = 12 + t * 17.5;
    const hh = 34 + t * 1.6;
    const half = 15 + t * 8.2;
    for (let y = 0; y < hh; y++) {
      const k = y / hh;
      const w = Math.max(0.8, half * Math.pow(k, 0.85));
      for (let x = Math.floor(cx - w); x < Math.ceil(cx + w); x++) {
        const u = (x + 0.5 - cx) / w;
        const sag = 4 * u * u;
        const jag = hash2(x >> 1, t, 5) * 5 - sag + 3;
        if (y > hh - 1 - jag) continue;
        const n = hash2(x, y + t * 60, 8);
        const nn = hash2(x >> 1, (y + t * 60) >> 2, 6);
        let c: string = u < -0.4 ? P.pineLight : u > 0.4 ? P.pineDark : P.pine;
        if (nn > 0.7) c = mix(c, P.pineDeep, 0.45);
        else if (nn < 0.16) c = mix(c, '#7c9a80', 0.35);
        if (n > 0.93) c = P.pineDeep;
        if (k > 0.82) c = u > 0.1 ? P.pineDeep : P.pineDark;
        if (k < 0.42 && u < 0.6 && hash2(x >> 2, t, 17) > 0.42 && k < 0.16 + (1 - Math.abs(u)) * 0.26) c = u < 0 ? P.snowLight : P.snow2;
        pc.set(x, Math.round(top + y), c);
      }
    }
  }
  pc.outline('#14201a');
  return pc;
}
/** 트리 장식이 걸리는 자리 (아래 → 위 순서, 트리 이미지 기준 좌표) */
export const ORNAMENTS: { x: number; y: number }[] = (() => {
  const out: { x: number; y: number }[] = [];
  const cx = BIG_TREE.w / 2;
  for (let row = 0; row < 14; row++) {
    const y = BIG_TREE.h - 30 - row * 9;
    const half = 58 * (1 - row / 15.5) - 3;
    const n = Math.max(1, Math.round(half / 6));
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
      out.push({ x: Math.round(cx + u * half + (hash2(i, row, 3) - 0.5) * 5), y: Math.round(y + u * u * 4 + (hash2(i, row, 4) - 0.5) * 4) });
    }
  }
  return out;
})();

function bush(): PixelCanvas {
  const pc = new PixelCanvas(22, 16);
  for (const [x, y, r] of [[6, 9, 4.6], [15, 9, 4.8], [10.5, 7, 5.4]])
    pc.circle(x, y, r, (dx, dy) => (dy < -0.25 ? (dx < 0.2 ? P.snowLight : P.snow2) : dx + dy > 0.6 ? P.pineDeep : hash2(Math.round(dx * 9), Math.round(dy * 9), x | 0) > 0.6 ? P.pineDark : P.pine));
  for (const [x, y] of [[5, 11], [12, 10], [17, 11]]) pc.set(x, y, P.red);
  pc.outline('#18251f');
  return pc;
}

// ------------------------------------------------------------------ 작은 소품

function bench(): PixelCanvas {
  const pc = new PixelCanvas(30, 19);
  pc.rect(2, 2, 26, 3, P.wood);
  pc.hline(2, 27, 4, P.woodDark);
  pc.hline(2, 27, 1, P.snowLight);
  pc.hline(4, 12, 2, P.snow2);
  pc.hline(17, 26, 2, P.snow2);
  pc.rect(2, 6, 26, 2, P.wood);
  pc.hline(2, 27, 7, P.woodDark);
  pc.rect(4, 5, 2, 1, P.slate);
  pc.rect(24, 5, 2, 1, P.slate);
  pc.rect(1, 9, 28, 4, P.woodLight);
  pc.hline(1, 28, 12, P.woodDark);
  pc.hline(1, 28, 10, P.wood);
  pc.rect(3, 13, 2, 4, P.slate);
  pc.rect(25, 13, 2, 4, P.slate);
  pc.outline(OUT);
  return pc;
}

function snowCap(pc: PixelCanvas, x0: number, x1: number, y: number, seed: number, max = 3) {
  for (let x = x0; x <= x1; x++) {
    const n = 1 + Math.round(hash2(x >> 2, 1, seed) * max * 0.6 + hash2(x, 2, seed) * 0.8);
    for (let k = -1; k < n; k++) pc.set(x, y + k, k === n - 1 ? P.snowDark : k < 0 ? '#ffffff' : P.snowLight);
  }
}

function sign(label: string): PixelCanvas {
  const tw = measurePixelText(label, PIXEL_FONT);
  const w = Math.max(30, tw + 12);
  const pc = new PixelCanvas(w + 2, 36);
  const cx = Math.floor((w + 2) / 2);
  pc.rect(cx - 1, 21, 3, 14, P.woodDeep);
  pc.vline(cx - 1, 21, 34, P.woodDark);
  pc.rect(1, 3, w, 19, '#4a3220');
  pc.hline(1, w, 21, '#33210f');
  pc.vline(1, 3, 21, P.woodDark);
  drawPixelText(pc, label, cx, 7, '#fff3d6');
  snowCap(pc, 1, w, 2, label.length, 2);
  pc.outline(OUT);
  return pc;
}

function log(): PixelCanvas {
  const W = 36;
  const pc = new PixelCanvas(W, 14);
  for (let x = 4; x < W - 4; x++)
    for (let y = 3; y <= 10; y++) {
      let c = '#8f6243';
      if (y <= 4) c = '#c29468';
      else if (y <= 6) c = '#a87850';
      else if (y >= 9) c = '#62422c';
      if ((x * 7 + y * 3) % 11 === 0 && y > 4 && y < 9) c = '#6f4b33';
      pc.set(x, y, c);
    }
  for (const cx of [11, 24]) pc.hline(cx - 3, cx + 3, 4, '#d8ad80');
  for (const [cx, flip] of [[4, -1], [W - 5, 1]] as [number, number][])
    pc.ellipse(cx, 6.5, 2.6, 4.2, (dx, dy) => {
      const d = dx * dx + dy * dy;
      if (flip < 0 && dx > 0.2) return null;
      return d < 0.18 ? '#b07a4e' : d < 0.5 ? '#dcb388' : d < 0.75 ? '#c8966a' : '#8f6243';
    });
  pc.hline(16, 20, 2, P.snowLight);
  pc.hline(15, 21, 3, P.snow2);
  pc.hline(5, 7, 2, P.snowLight);
  pc.outline(OUT);
  for (const x of [5, 13, 20, 29]) pc.hline(x, x + 3, 12, P.snow);
  return pc;
}

function tent(): PixelCanvas {
  const pc = new PixelCanvas(46, 38);
  for (let y = 4; y <= 34; y++) {
    const t = (y - 4) / 30;
    const half = 2 + t * 19;
    for (let x = Math.round(23 - half); x <= Math.round(23 + half); x++) {
      const u = (x - 23) / half;
      let c: string = x < 23 ? P.green : P.greenDark;
      if (Math.abs(u) > 0.9) c = x < 23 ? '#7f9c80' : P.green;
      if (t < 0.4 && u < 0.35 && hash2(x >> 1, 4, 3) > t * 1.9) c = P.snowLight;
      pc.set(x, y, c);
    }
  }
  for (let y = 16; y <= 34; y++) {
    const half = ((y - 16) / 18) * 7;
    for (let x = Math.round(23 - half); x <= Math.round(23 + half); x++) pc.set(x, y, Math.abs(x - 23) > half - 1.5 ? P.amber : '#f2c878');
  }
  pc.vline(23, 18, 34, '#c98f45');
  pc.vline(23, 1, 4, P.woodDark);
  pc.outline(OUT);
  return pc;
}

function bannerArt(): PixelCanvas {
  const text = 'LEVEL CLEAR!  2026-2 AR·VR미디어디자인전공 종강총회';
  const tw = measurePixelText(text, PIXEL_FONT);
  const w = tw + 34;
  const pc = new PixelCanvas(w, 26);
  pc.rect(1, 3, w - 2, 19, P.redDark);
  pc.rect(3, 5, w - 6, 15, P.red);
  pc.hline(3, w - 4, 5, P.amber);
  pc.hline(3, w - 4, 19, P.amber);
  drawPixelText(pc, text, Math.floor(w / 2), 6, P.cream, { shadow: P.redDark });
  snowCap(pc, 1, w - 2, 2, 7, 1);
  pc.outline(OUT);
  return pc;
}

function bunting(): PixelCanvas {
  const W = 224;
  const pc = new PixelCanvas(W, 40);
  pc.rect(2, 4, 2, 36, P.woodDark);
  pc.rect(W - 4, 4, 2, 36, P.woodDark);
  for (let x = 4; x < W - 4; x++) {
    const t = (x - 4) / (W - 8);
    const y = Math.round(6 + Math.sin(t * Math.PI) * 10);
    pc.set(x, y, P.slateDark);
    if ((x - 8) % 11 === 0) {
      const c = [P.glow, P.amber, P.glowLight][((x - 8) / 11) % 3 | 0];
      pc.rect(x, y + 1, 1, 1, P.slateDark);
      pc.rect(x - 1, y + 2, 3, 3, c);
      pc.set(x, y + 5, c);
    }
  }
  pc.outline(OUT);
  return pc;
}

function picnic(): PixelCanvas {
  const pc = new PixelCanvas(60, 46);
  pc.rect(6, 4, 48, 4, P.wood);
  pc.hline(6, 53, 4, P.woodLight);
  pc.hline(6, 53, 7, P.woodDark);
  pc.rect(9, 8, 2, 3, P.woodDark);
  pc.rect(49, 8, 2, 3, P.woodDark);
  for (let y = 11; y < 29; y++)
    for (let x = 3; x < 57; x++) {
      const a = Math.floor(x / 4) % 2;
      const b = Math.floor(y / 4) % 2;
      let c: string = a && b ? P.red : a || b ? '#d08f82' : '#f1e8d8';
      if (y >= 26) c = mix(c, P.ink, y === 28 ? 0.35 : 0.2);
      pc.set(x, y, c);
    }
  pc.rect(8, 29, 3, 5, P.woodDark);
  pc.rect(49, 29, 3, 5, P.woodDark);
  // 가운데 촛불 랜턴
  pc.rect(28, 15, 5, 6, P.glow);
  pc.rect(29, 16, 3, 4, P.glowLight);
  pc.hline(28, 32, 14, P.slateDark);
  pc.hline(28, 32, 21, P.slateDark);
  pc.set(30, 13, P.slateDark);
  pc.rect(6, 36, 48, 4, P.wood);
  pc.hline(6, 53, 36, P.woodLight);
  pc.hline(6, 53, 39, P.woodDark);
  pc.rect(9, 40, 2, 5, P.woodDark);
  pc.rect(49, 40, 2, 5, P.woodDark);
  pc.outline(OUT);
  return pc;
}

function stampFood(pc: PixelCanvas, id: Parameters<typeof buildFood>[0], x: number, y: number) {
  const data = buildFood(id).getContext('2d')!.getImageData(0, 0, 12, 12).data;
  for (let j = 0; j < 12; j++)
    for (let i = 0; i < 12; i++) {
      const k = (j * 12 + i) * 4;
      if (data[k + 3] < 128) continue;
      pc.set(x + i, y + j, `#${((data[k] << 16) | (data[k + 1] << 8) | data[k + 2]).toString(16).padStart(6, '0')}`);
    }
}

function foodTruck(): PixelCanvas {
  const W = 106;
  const pc = new PixelCanvas(W, 78);
  const body = '#42604b';
  const title = '겨울 간식';
  const tw = measurePixelText(title) + 14;
  const sx = 44 - Math.round(tw / 2);
  pc.rect(sx, 3, tw, 15, P.woodDark);
  pc.hline(sx, sx + tw - 1, 17, P.woodDeep);
  drawPixelText(pc, title, sx + tw / 2, 4, P.glowLight);
  snowCap(pc, sx, sx + tw - 1, 2, 4, 2);
  pc.rect(3, 22, 84, 4, '#355040');
  pc.rect(3, 26, 84, 38, body);
  pc.vline(86, 26, 63, '#355040');
  pc.rect(3, 54, 84, 2, P.amber);
  pc.rect(3, 58, 84, 6, '#355040');
  snowCap(pc, 3, 86, 21, 9, 3);
  // 운전석
  pc.rect(87, 34, 14, 30, body);
  pc.rect(88, 36, 10, 10, '#8fa6ba');
  pc.line(89, 44, 95, 37, '#c9d8e4');
  pc.rect(87, 54, 14, 2, P.amber);
  pc.rect(98, 50, 3, 3, P.glow);
  snowCap(pc, 87, 100, 33, 3, 2);
  // 판매 창 (따뜻한 실내)
  pc.rect(15, 32, 60, 18, '#8a5c30');
  pc.rect(17, 34, 56, 14, '#f0c878');
  pc.rect(17, 34, 56, 2, '#c98f45');
  for (let x = 20; x < 72; x += 9) pc.rect(x, 36, 2, 2, P.glowLight);
  for (let x = 12; x < 78; x++) {
    const stripe = Math.floor((x - 12) / 6) % 2 === 0;
    for (let y = 26; y < 32; y++) pc.set(x, y, stripe ? P.red : P.cream);
    const sc = (x - 12) % 6;
    if (sc >= 1 && sc <= 4) pc.set(x, 32, stripe ? P.redDark : P.cream2);
  }
  pc.rect(12, 48, 66, 4, P.wood);
  pc.hline(12, 77, 48, P.woodLight);
  pc.hline(12, 77, 51, P.woodDark);
  (['cocoa', 'cake', 'cookie', 'sweetpotato', 'tangerine'] as const).forEach((f, i) => stampFood(pc, f, 15 + i * 12, 37));
  for (const cx of [20, 74]) {
    pc.circle(cx, 66, 6.5, P.slateDark);
    pc.circle(cx, 66, 3, P.slateLight);
    pc.set(cx, 66, P.cream);
  }
  pc.outline(OUT);
  return pc;
}

function stall(label: string): PixelCanvas {
  const soup = label === 'soup';
  const pc = new PixelCanvas(54, 56);
  const text = soup ? '어묵·라면' : '붕어빵';
  pc.rect(5, 18, 3, 34, P.woodDark);
  pc.rect(46, 18, 3, 34, P.woodDark);
  pc.rect(8, 20, 38, 18, '#6b4630');
  pc.rect(9, 22, 36, 14, '#eab865');
  for (let x = 2; x < 52; x++) {
    const on = Math.floor((x - 2) / 5) % 2 === 0;
    const a = soup ? P.blue : P.amberDark;
    for (let y = 12; y < 20; y++) pc.set(x, y, on ? a : P.cream);
    if ((x - 2) % 5 !== 0) pc.set(x, 20, on ? mix(a, P.ink, 0.3) : P.cream2);
  }
  snowCap(pc, 2, 51, 11, soup ? 5 : 8, 3);
  pc.rect(3, 37, 48, 4, P.woodLight);
  pc.hline(3, 50, 40, P.woodDark);
  pc.rect(5, 41, 44, 13, P.wood);
  for (let x = 5; x < 49; x += 6) pc.vline(x, 41, 53, P.woodDark);
  const tw = measurePixelText(text);
  pc.rect(27 - Math.ceil(tw / 2) - 3, 41, tw + 6, 13, P.cream);
  drawPixelText(pc, text, 27, 41, P.ink);
  if (soup) {
    pc.rect(11, 30, 14, 7, P.slateDark);
    pc.hline(10, 25, 30, P.slateLight);
    stampFood(pc, 'eomuk', 12, 21);
    stampFood(pc, 'ramen', 30, 26);
  } else {
    stampFood(pc, 'bungeo', 10, 26);
    stampFood(pc, 'bungeo', 20, 26);
    stampFood(pc, 'sumung', 33, 25);
  }
  pc.outline(OUT);
  return pc;
}

// ------------------------------------------------------------------ 건물

interface HouseStyle {
  name: string;
  wall: string;
  wallD: string;
  roof: string;
  roofD: string;
  trim: string;
  kind: 'brick' | 'plank' | 'log' | 'stone' | 'steel';
}
const HOUSE: Record<string, HouseStyle> = {
  talk: { name: '토크 라운지', wall: '#8a6a7c', wallD: '#6f5264', roof: '#4b5a78', roofD: '#39465f', trim: '#e8dfcf', kind: 'plank' },
  draw: { name: '럭키 드로우', wall: '#a54a40', wallD: '#83362f', roof: '#7a5a34', roofD: '#5e4426', trim: '#f2d08e', kind: 'plank' },
  vr: { name: 'VR 아케이드', wall: '#3d4c66', wallD: '#2e3a50', roof: '#2d3647', roofD: '#222a38', trim: '#8fc3cf', kind: 'steel' },
  board: { name: '보드게임 룸', wall: '#97664a', wallD: '#794d36', roof: '#5d8064', roofD: '#42604b', trim: '#f1e8d8', kind: 'brick' },
  hide: { name: '숨바꼭질 별장', wall: '#7d5838', wallD: '#614229', roof: '#6b3f3a', roofD: '#512e2a', trim: '#d9a65d', kind: 'log' },
  dig: { name: '발굴 작업실', wall: '#8b94a0', wallD: '#6d7683', roof: '#6f5a42', roofD: '#554431', trim: '#c79a6c', kind: 'stone' },
  sports: { name: '스포츠 클럽', wall: '#c2b49c', wallD: '#a09179', roof: '#35506f', roofD: '#283d56', trim: '#b5483f', kind: 'plank' },
  arena: { name: '점령전 아레나', wall: '#6a7688', wallD: '#525d6e', roof: '#8a332e', roofD: '#6b2622', trim: '#d9a65d', kind: 'stone' },
};

function wallTexture(pc: PixelCanvas, x0: number, y0: number, w: number, h: number, s: HouseStyle) {
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) {
      const n = hash2(x, y, 6);
      let c = n > 0.94 ? mix(s.wall, '#ffffff', 0.12) : s.wall;
      if (s.kind === 'brick') {
        const row = Math.floor((y - y0) / 4);
        if ((y - y0) % 4 === 3 || (x + (row % 2) * 4) % 8 === 0) c = s.wallD;
        else if (hash2(Math.floor((x + (row % 2) * 4) / 8), row, 2) > 0.75) c = mix(s.wall, s.wallD, 0.5);
      } else if (s.kind === 'plank') {
        if ((x - x0) % 6 === 0) c = s.wallD;
      } else if (s.kind === 'log') {
        const k = (y - y0) % 6;
        c = k === 0 ? mix(s.wall, '#ffffff', 0.18) : k >= 4 ? s.wallD : s.wall;
      } else if (s.kind === 'stone') {
        const row = Math.floor((y - y0) / 6);
        const sx = x + (row % 2) * 6;
        const t = hash2(Math.floor(sx / 11), row, 4);
        c = t > 0.66 ? mix(s.wall, '#ffffff', 0.12) : t < 0.3 ? mix(s.wall, s.wallD, 0.5) : s.wall;
        if ((y - y0) % 6 === 5 || sx % 11 === 0) c = s.wallD;
      } else if ((y - y0) % 8 === 0) c = s.wallD;
      if (x > x0 + w - 4) c = mix(c, P.ink, 0.22);
      pc.set(x, y, c);
    }
}
function litWindow(pc: PixelCanvas, x: number, y: number, w: number, h: number, trim: string, cold = false) {
  pc.rect(x - 1, y - 1, w + 2, h + 2, trim);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) pc.set(x + i, y + j, cold ? (j < h / 2 ? '#9fdbe2' : '#5fa6b8') : j < h * 0.35 ? P.glowLight : j < h * 0.7 ? P.glow : '#eab561');
  pc.vline(x + (w >> 1), y, y + h - 1, trim);
  if (h > 8) pc.hline(x, x + w - 1, y + (h >> 1), trim);
  pc.hline(x - 1, x + w, y + h + 1, P.snowLight);
}
function roofShape(pc: PixelCanvas, cx: number, top: number, hgt: number, wTop: number, wBot: number, s: HouseStyle, seed: number) {
  for (let y = 0; y < hgt; y++) {
    const half = wTop / 2 + ((wBot - wTop) / 2) * (y / (hgt - 1));
    for (let x = Math.round(cx - half); x < Math.round(cx + half); x++) {
      const row = Math.floor(y / 4);
      let c = (y % 4 === 3 || (x + (row % 2) * 3) % 6 === 0) ? s.roofD : s.roof;
      if (x > cx + half * 0.55) c = mix(c, P.ink, 0.15);
      const u = (x - cx) / half;
      const line = hgt * 0.5 + Math.sin(x * 0.35 + seed) * 2.2 + (hash2(x >> 1, seed, 3) - 0.5) * 4 + u * 3;
      if (y < line) c = y < 2 ? '#ffffff' : y > line - 1.6 ? P.snowDark : hash2(x, y, seed) > 0.9 ? P.snow2 : P.snowLight;
      pc.set(x, top + y, c);
    }
  }
  // 처마 + 고드름
  const half = wBot / 2;
  pc.hline(Math.round(cx - half), Math.round(cx + half) - 1, top + hgt, s.roofD);
  for (let x = Math.round(cx - half) + 3; x < cx + half - 3; x += 5 + Math.floor(hash2(x, seed, 7) * 5)) {
    const l = 1 + Math.floor(hash2(x, seed, 8) * 4);
    for (let k = 0; k < l; k++) pc.set(x, top + hgt + 1 + k, k === l - 1 ? '#ffffff' : '#c9dbe8');
  }
}
function doorArt(pc: PixelCanvas, cx: number, base: number, w: number, h: number, c: string, trim: string) {
  const x = Math.round(cx - w / 2);
  pc.rect(x - 2, base - h - 2, w + 4, h + 2, trim);
  pc.rect(x, base - h, w, h, c);
  for (let i = 3; i < w; i += 4) pc.vline(x + i, base - h, base - 1, mix(c, P.ink, 0.28));
  pc.rect(x + 3, base - h + 3, w - 6, 6, P.glow);
  pc.vline(x + (w >> 1), base - h + 3, base - h + 8, trim);
  pc.set(x + w - 3, base - 8, P.glowLight);
  // 리스 장식
  pc.circle(cx, base - h + 13, 3, (dx, dy) => (dx * dx + dy * dy > 0.3 ? P.pineLight : null));
  pc.set(Math.round(cx), base - h + 16, P.red);
}

function house(id: string): PixelCanvas {
  const s = HOUSE[id];
  const W = 88;
  const H = 92;
  const pc = new PixelCanvas(W, H);
  const cx = W / 2;
  const base = H - 3;
  const top = 44;
  wallTexture(pc, 8, top, 72, base - top, s);
  // 돌 기단
  for (let x = 8; x < 80; x++) for (let y = base - 5; y < base; y++) pc.set(x, y, (x + (y & 2)) % 7 === 0 ? '#59626e' : '#7c8796');
  // 굴뚝
  if (id !== 'vr' && id !== 'arena') {
    pc.rect(63, 8, 9, 20, '#7a5a4c');
    for (let y = 10; y < 28; y += 4) pc.hline(63, 71, y, '#5e4338');
    pc.rect(62, 6, 11, 3, P.snowLight);
  }
  roofShape(pc, cx, 16, 29, id === 'vr' ? 76 : id === 'arena' ? 70 : 50, 84, s, id.length * 3 + id.charCodeAt(0));
  // 창문 · 문
  const cold = id === 'vr';
  litWindow(pc, 13, 64, 13, 12, s.trim, cold);
  litWindow(pc, 62, 64, 13, 12, s.trim, cold);
  doorArt(pc, cx, base, 16, 24, cold ? '#54637d' : id === 'draw' ? '#6b2622' : P.woodDark, s.trim);
  // 간판
  const tw = measurePixelText(s.name, PIXEL_FONT) + 10;
  const sx = Math.round(cx - tw / 2);
  pc.rect(sx, 47, tw, 14, P.woodDeep);
  pc.rect(sx + 1, 48, tw - 2, 12, '#3b2a1e');
  drawPixelText(pc, s.name, cx, 48, P.glowLight);
  decorate(pc, id);
  pc.outline(OUT);
  return pc;
}
/** 건물별 특징 — 지붕 위 상징물 */
function decorate(pc: PixelCanvas, id: string) {
  const r = (rows: string[], x: number, y: number, C: Record<string, string>) =>
    rows.forEach((l, j) => {
      for (let i = 0; i < l.length; i++) if (C[l[i]]) pc.set(x + i, y + j, C[l[i]]);
    });
  switch (id) {
    case 'talk':
      r(['.cccccccccc.', 'cccccccccccc', 'ccdcccdcccdc', 'cccccccccccc', '.cccccccccc.', '..cc........', '..c.........'], 22, 16, { c: P.cream, d: P.ink });
      break;
    case 'draw':
      r(['..yy..yy..', '.y..yy..y.', 'rrrryyrrrr', 'rrrryyrrrr', 'yyyyyyyyyy', 'rrrryyrrrr', 'rrrryyrrrr', 'rrrryyrrrr', 'rrrryyrrrr'], 22, 14, { y: P.amberLight, r: '#d4695c' });
      break;
    case 'vr':
      r(['.ssssssssssssss.', 'ssllllllllllllss', 'ssldddlllldddlss', 'ssldddlllldddlss', 'ssllllllllllllss', '.sssssss.sssssss', '..sssss...sssss.'], 35, 4, { s: '#c6ced8', l: '#22303f', d: '#8fc3cf' });
      pc.rect(42, 11, 3, 6, P.slateDark);
      break;
    case 'board':
      r(['wwwwwwwww', 'wkwwwwwkw', 'wwwwwwwww', 'wwwwkwwww', 'wwwwwwwww', 'wkwwwwwkw', 'wwwwwwwww'], 22, 18, { w: P.cream, k: P.ink });
      break;
    case 'hide':
      // 다락 창 사이로 보이는 눈
      pc.circle(44, 32, 6, P.woodDeep);
      pc.circle(44, 32, 5, P.glow);
      pc.rect(41, 31, 2, 3, P.ink);
      pc.rect(46, 31, 2, 3, P.ink);
      pc.hline(39, 48, 35, P.woodDark);
      break;
    case 'dig':
      pc.line(36, 28, 50, 14, P.woodLight);
      pc.line(37, 28, 51, 14, P.woodDark);
      r(['..sss...', '.s...s..', 's.....ss', '.......s'], 45, 11, { s: P.stoneLight });
      break;
    case 'sports':
      pc.circle(44, 24, 7, (dx, dy) => (Math.abs(dx) < 0.12 || Math.abs(dy) < 0.12 || Math.abs(Math.hypot(dx - 1.2, dy) - 0.85) < 0.1 || Math.abs(Math.hypot(dx + 1.2, dy) - 0.85) < 0.1 ? '#5c2a1d' : dx + dy > 0.6 ? '#b85f33' : '#dc7c48'));
      break;
    case 'arena':
      for (const [x, a, b] of [[20, P.amber, P.amberDark], [64, P.blueLight, P.blue]] as [number, string, string][]) {
        pc.vline(x, 2, 18, P.woodDeep);
        pc.rect(x + 1, 2, 11, 5, a);
        pc.rect(x + 1, 7, 8, 2, b);
      }
      break;
  }
}

/** 졸업전시 애프터 갤러리 — 흰 화이트큐브 + 공식 시안 간판 */
function expoBuilding(): PixelCanvas {
  const W = 172;
  const H = 118;
  const pc = new PixelCanvas(W, H);
  const base = H - 3;
  const L = 14;
  const R = W - 14;
  for (let y = 30; y < base; y++)
    for (let x = L; x < R; x++) {
      let c = '#eceff1';
      if ((x - L) % 24 === 0 || (y - 30) % 20 === 19) c = '#d3d9dd';
      if (x > R - 5) c = '#c3cacf';
      pc.set(x, y, c);
    }
  // 평지붕
  pc.rect(L - 5, 24, R - L + 10, 7, P.expoDark);
  pc.hline(L - 5, R + 4, 30, '#000000');
  snowCap(pc, L - 5, R + 4, 22, 12, 3);
  // 공식 타이틀 간판 (시안 바탕 + 공식 로고 글자)
  const bx = 24;
  const bw = W - 48;
  pc.rect(bx, 34, bw, 30, '#ffffff');
  pc.rect(bx, 34, bw, 2, P.expo);
  pc.rect(bx, 62, bw, 2, P.expo);
  const ok = stampImage(pc, 'w-gawi', bx + 5, 39, 34, 19) && stampImage(pc, 'w-bawi', bx + 45, 39, 34, 19) && stampImage(pc, 'w-bo', bx + 86, 40, 20, 18);
  if (ok) {
    pc.rect(bx + 41, 55, 2, 3, P.expo);
    pc.rect(bx + 81, 55, 2, 3, P.expo);
  } else drawPixelText(pc, '가위, 바위, 보', W / 2, 42, P.expo, { font: PIXEL_FONT_BOLD });
  // 유리 출입구
  pc.rect(W / 2 - 18, 76, 36, base - 76, P.expoDark);
  for (const dx of [-16, 1]) {
    for (let y = 78; y < base; y++) for (let x = 0; x < 15; x++) pc.set(W / 2 + dx + x, y, y < 86 ? '#ffffff' : y < 100 ? '#eaf6fb' : '#cfe6ef');
    pc.line(W / 2 + dx + 2, 96, W / 2 + dx + 10, 82, '#ffffff');
  }
  pc.vline(W / 2 - 2, 94, 102, P.expo);
  pc.vline(W / 2 + 1, 94, 102, P.expo);
  // 전시 창 (안쪽 작품이 보임)
  for (const [x, cols] of [[24, ['#00b0ec', '#f2c94c', '#2e2826']], [W - 60, ['#d4695c', '#00b0ec', '#5d8064']]] as [number, string[]][]) {
    pc.rect(x - 1, 72, 38, 28, P.expoDark);
    pc.rect(x, 73, 36, 26, '#fdfdfb');
    cols.forEach((c, i) => {
      pc.rect(x + 3 + i * 11, 79, 9, 11, '#c3cacf');
      pc.rect(x + 4 + i * 11, 80, 7, 9, c);
    });
    pc.hline(x, x + 35, 96, '#d3d9dd');
  }
  // 세로 현수막
  for (const [x, img] of [[4, 'i-scissors'], [W - 16, 'i-paper']] as [number, string][]) {
    pc.rect(x, 38, 12, 40, P.expo);
    pc.hline(x - 1, x + 12, 37, P.expoDark);
    stampImage(pc, img, x + 1, 42, 10, 14);
    pc.rect(x + 3, 60, 6, 1, '#ffffff');
    pc.rect(x + 3, 63, 6, 1, '#ffffff');
    pc.rect(x + 3, 66, 4, 1, '#ffffff');
  }
  pc.outline(OUT);
  return pc;
}
/** 석고로 빚은 듯한 손 (24×30) — 전시의 가위·바위·보 조형물 */
export function plasterHand(kind: string): PixelCanvas {
  const pc = new PixelCanvas(26, 31);
  const A = '#ffffff';
  const B = '#e4ebf0';
  const C = '#b7c6d3';
  const D = '#7c90a5';
  const block = (x: number, y: number, w: number, hh: number) => {
    for (let j = 0; j < hh; j++)
      for (let i = 0; i < w; i++) {
        if ((i === 0 || i === w - 1) && (j === 0 || j === hh - 1)) continue;
        pc.set(x + i, y + j, i <= 1 || j === 0 ? A : i >= w - 2 || j >= hh - 2 ? C : B);
      }
  };
  // 손가락 하나: 끝이 둥글고 마디에 그늘
  const finger = (x: number, y: number, hh: number, lean = 0) => {
    for (let j = 0; j < hh; j++) {
      const o = Math.round(((hh - j) / hh) * lean);
      for (let i = 0; i < 4; i++) if (!(j === 0 && (i === 0 || i === 3))) pc.set(x + i + o, y + j, i === 0 ? A : i === 3 ? C : B);
    }
    const k = Math.round((hh - hh * 0.45) / hh * lean);
    pc.hline(x + 1 + k, x + 2 + k, y + Math.round(hh * 0.45), C);
  };
  const wrist = () => {
    block(9, 22, 9, 9);
    pc.rect(8, 26, 11, 3, P.expo);
    pc.hline(8, 18, 28, '#0086b5');
  };
  wrist();
  if (kind === 'rock') {
    block(4, 8, 18, 16);
    for (const x of [8, 13, 17]) pc.vline(x, 8, 14, D);
    for (const x of [4, 9, 14, 18]) pc.hline(x + 1, x + 2, 9, A);
    pc.hline(5, 20, 15, C);
    block(5, 15, 12, 5);
    pc.hline(6, 16, 20, D);
    pc.vline(17, 16, 19, D);
    pc.rect(13, 16, 2, 2, A);
  } else if (kind === 'scissors') {
    finger(8, 1, 14, -4);
    finger(13, 1, 14, 4);
    block(5, 12, 16, 12);
    pc.vline(12, 12, 14, D);
    for (const x of [13, 17]) {
      block(x, 14, 4, 6);
      pc.hline(x, x + 3, 20, D);
    }
    block(5, 16, 10, 4);
    pc.hline(6, 13, 20, D);
    pc.set(12, 17, A);
  } else {
    finger(4, 5, 13, -1);
    finger(9, 1, 16);
    finger(14, 2, 15);
    finger(19, 6, 12, 1);
    block(4, 14, 18, 10);
    for (const x of [8, 13, 18]) pc.vline(x, 13, 15, D);
    // 엄지
    for (let j = 0; j < 8; j++) pc.rect(Math.round(j * 0.5), 14 + j, 4, 1, j < 2 ? A : B);
    pc.line(8, 18, 12, 21, C);
    pc.line(13, 17, 18, 19, C);
  }
  pc.outline(OUT);
  return pc;
}
/** 좌대 위의 손 조형물 */
function rpsObj(label: string): PixelCanvas {
  const pc = new PixelCanvas(30, 50);
  pc.rect(2, 46, 26, 3, '#8d9bab');
  pc.rect(4, 31, 22, 15, '#dbe3e9');
  pc.rect(4, 31, 3, 15, '#f3f6f8');
  pc.rect(21, 31, 5, 15, '#a9b8c6');
  pc.rect(2, 29, 26, 4, '#f3f6f8');
  pc.hline(2, 27, 32, '#a9b8c6');
  pc.rect(9, 37, 11, 5, '#2c3a4e');
  pc.hline(11, 17, 39, P.expo);
  pc.outline(OUT);
  pc.blit(plasterHand(label), 2, 0);
  return pc;
}
function rpsTable(): PixelCanvas {
  const pc = new PixelCanvas(40, 28);
  pc.rect(17, 12, 6, 13, '#c3cacf');
  pc.rect(12, 24, 16, 2, '#8b949b');
  pc.ellipse(20, 9, 18, 7.5, (_dx, dy) => (dy > 0.6 ? P.expo : '#ffffff'));
  // 가위·바위·보 카드 세 장
  [[7, '#ff7ac6'], [17, '#c6f53f'], [27, '#3c6bff']].forEach(([x, c], i) => {
    pc.rect(x as number, 4, 7, 8, '#1c1838');
    pc.rect((x as number) + 1, 5, 5, 6, c as string);
    const k = (x as number) + 2;
    if (i === 0) {
      pc.vline(k, 6, 7, '#1c1838');
      pc.vline(k + 2, 6, 7, '#1c1838');
      pc.rect(k, 8, 3, 2, '#1c1838');
    } else if (i === 1) pc.rect(k, 7, 3, 3, '#1c1838');
    else pc.rect(k, 6, 3, 4, '#1c1838');
  });
  pc.outline(OUT);
  return pc;
}

// ------------------------------------------------------------------ 광장 · 기타

function gifts(): PixelCanvas {
  const pc = new PixelCanvas(36, 24);
  const box = (x: number, y: number, w: number, h: number, c: string, d: string, r: string) => {
    pc.rect(x, y, w, h, c);
    pc.rect(x, y + h - 3, w, 3, d);
    pc.rect(x - 1, y, w + 2, 3, mix(c, '#ffffff', 0.18));
    pc.rect(x + (w >> 1) - 1, y, 3, h, r);
    pc.set(x + (w >> 1) - 2, y - 1, r);
    pc.set(x + (w >> 1) + 2, y - 1, r);
    pc.set(x + (w >> 1) - 1, y - 2, r);
    pc.set(x + (w >> 1) + 1, y - 2, r);
  };
  box(4, 7, 13, 13, P.green, P.greenDark, P.amberLight);
  box(19, 4, 12, 16, P.red, P.redDark, P.cream);
  box(12, 13, 11, 9, P.blue, P.blueDark, P.amber);
  pc.outline(OUT);
  return pc;
}
export function snowman(): PixelCanvas {
  const pc = new PixelCanvas(24, 34);
  const sh = (dx: number, dy: number) => (dx + dy > 0.6 ? P.snowDark : dx + dy < -0.5 ? '#ffffff' : P.snowLight);
  pc.circle(12, 24, 8, sh);
  pc.circle(12, 12, 5.8, sh);
  pc.rect(7, 2, 10, 5, P.slateDark);
  pc.hline(5, 18, 7, P.slateDark);
  pc.hline(7, 16, 5, P.red);
  pc.set(10, 11, P.ink);
  pc.set(14, 11, P.ink);
  pc.rect(12, 13, 3, 1, '#ee9638');
  pc.rect(7, 16, 10, 2, P.red);
  pc.rect(15, 18, 2, 4, P.redDark);
  for (const y of [21, 25]) pc.set(12, y, P.ink);
  pc.line(3, 18, 6, 22, P.woodDark);
  pc.line(20, 18, 18, 22, P.woodDark);
  pc.outline(OUT);
  return pc;
}
function photoWall(): PixelCanvas {
  const W = 156;
  const pc = new PixelCanvas(W, 70);
  // 기둥과 판
  for (const x of [5, W - 10]) {
    pc.rect(x, 6, 5, 62, P.wood);
    pc.vline(x, 6, 67, P.woodLight);
    pc.vline(x + 4, 6, 67, P.woodDeep);
  }
  pc.rect(8, 6, W - 16, 54, P.woodDark);
  pc.hline(8, W - 9, 6, P.woodLight);
  pc.hline(8, W - 9, 59, P.woodDeep);
  pc.rect(11, 9, W - 22, 48, '#1c1838');
  // 별과 눈 언덕
  for (const [x, y] of [[17, 13], [26, 24], [20, 33], [134, 14], [141, 27], [128, 35], [78, 32], [52, 31], [106, 30]]) pc.set(x, y, '#8f93c4');
  for (let x = 11; x < W - 11; x++) {
    const t = 51 - Math.round(2 + 2 * Math.sin(x * 0.09) + 1.4 * Math.sin(x * 0.21 + 1));
    for (let y = t; y < 57; y++) pc.set(x, y, y === t ? '#ffffff' : y < t + 3 ? P.snowLight : P.snow);
  }
  // 공식 로고 한 줄: LEVEL + CLEAR!
  const put = (from: number, x0: number) => {
    for (let r = 0; r < 10; r++) for (let c = 0; c < 45; c++) if (LOGO[from + r][c] !== '.') pc.set(x0 + c, 14 + r, BRAND_PAL[LOGO[from + r].charCodeAt(c) - 65]);
  };
  put(0, 32);
  put(13, 77);
  [2, 5, 9, 11].forEach((c, i) => pc.rect(33 + i * 23, 27, 20, 2, BRAND_PAL[c]));
  // 공식 캐릭터 4종이 글자 양옆에
  [14, 33].forEach((x, i) => pc.blit(kitFrame(i, 'front_idle', 0), x - 2, 30));
  [W - 50, W - 31].forEach((x, i) => pc.blit(kitFrame(i + 2, 'front_idle', 0), x - 2, 30));
  drawPixelText(pc, '종강총회', W / 2, 33, P.cream);
  // 전구 줄
  for (let x = 14; x < W - 12; x += 9) {
    const y = 8 + (Math.floor(x / 9) % 2);
    pc.rect(x, y, 2, 2, Math.floor(x / 9) % 2 ? P.glow : P.glowLight);
  }
  snowCap(pc, 5, W - 6, 4, 21, 3);
  pc.outline(OUT);
  return pc;
}
function gate(): PixelCanvas {
  const W = 94;
  const pc = new PixelCanvas(W, 52);
  pc.rect(6, 12, 6, 38, P.woodDark);
  pc.rect(W - 12, 12, 6, 38, P.woodDark);
  pc.rect(2, 8, W - 4, 15, P.wood);
  pc.hline(2, W - 3, 22, P.woodDeep);
  drawPixelText(pc, '눈밭 — 눈 치우기', W / 2, 9, P.cream, { shadow: P.woodDeep });
  snowCap(pc, 2, W - 3, 7, 31, 4);
  // 기대 놓은 삽
  pc.line(W - 22, 30, W - 17, 48, P.woodLight);
  pc.rect(W - 20, 43, 6, 6, P.stoneLight);
  for (let x = 12; x < W - 12; x += 1) if (x < 26 || x > W - 34) pc.rect(x, 40, 1, 2, P.woodDark);
  pc.outline(OUT);
  return pc;
}
function infoBoard(): PixelCanvas {
  const pc = new PixelCanvas(46, 44);
  pc.rect(6, 12, 3, 30, P.woodDeep);
  pc.rect(37, 12, 3, 30, P.woodDeep);
  pc.rect(2, 6, 42, 28, P.woodDark);
  pc.rect(4, 8, 38, 24, '#2d4036');
  drawPixelText(pc, '안내', 23, 8, P.glowLight);
  for (const [y, w] of [[22, 26], [25, 20], [28, 24]]) pc.hline(10, 10 + w, y, '#a9bbaa');
  snowCap(pc, 2, 43, 5, 14, 3);
  pc.outline(OUT);
  return pc;
}
function woodpile(): PixelCanvas {
  const pc = new PixelCanvas(30, 20);
  for (const [x, y] of [[5, 15], [12, 15], [19, 15], [26, 15], [8, 9], [15, 9], [22, 9]] as [number, number][])
    pc.circle(x - 1, y, 3.4, (dx, dy) => { const d = dx * dx + dy * dy; return d < 0.25 ? '#b07a4e' : d < 0.65 ? '#dcb388' : '#7d5838'; });
  snowCap(pc, 5, 24, 6, 2, 2);
  pc.outline(OUT);
  return pc;
}
function rock(): PixelCanvas {
  const pc = new PixelCanvas(26, 18);
  pc.ellipse(10, 11, 8, 5.6, (dx, dy) => (dy < -0.35 ? P.snowLight : dx + dy > 0.5 ? '#5d6773' : '#828d9a'));
  pc.ellipse(18, 12, 5.5, 4, (dx, dy) => (dy < -0.3 ? P.snow2 : dx > 0.3 ? '#5d6773' : '#76818e'));
  pc.outline(OUT);
  return pc;
}

function campfireBase(): PixelCanvas {
  const pc = new PixelCanvas(28, 18);
  // 장작
  pc.line(6, 11, 21, 6, P.woodDeep);
  pc.line(6, 12, 21, 7, '#a8714f');
  pc.line(6, 6, 21, 11, '#a8714f');
  pc.line(6, 7, 21, 12, P.woodDeep);
  pc.rect(12, 8, 4, 2, '#5c3b2c');
  // 돌 테두리
  const stones: [number, number][] = [
    [3, 10],
    [6, 14],
    [11, 15],
    [17, 15],
    [22, 14],
    [25, 10],
    [5, 6],
    [23, 6],
  ];
  for (const [x, y] of stones)
    pc.ellipse(x, y, 2.6, 2, (dx, dy) => (dx + dy > 0.4 ? P.stoneDark : dx + dy < -0.6 ? P.stoneLight : P.stone));
  pc.outline(OUT);
  return pc;
}

function flameSheet(): PixelCanvas {
  const fw = 16;
  const fh = 20;
  const sheet = new PixelCanvas(fw * 4, fh);
  for (let f = 0; f < 4; f++) {
    const pc = new PixelCanvas(fw, fh);
    const sway = [0, 1, 0, -1][f];
    for (let y = 2; y < fh - 1; y++)
      for (let x = 1; x < fw - 1; x++) {
        const t = (y - 2) / (fh - 3); // 0 위 ~ 1 아래
        const half = 1 + t * 5.5;
        const cx = 8 + sway * (1 - t) * 1.6;
        const wob = Math.sin(y * 0.9 + f * 1.7) * (1 - t) * 1.2;
        const d = Math.abs(x + 0.5 - cx - wob);
        if (d > half) continue;
        const flick = hash2(x, y, f * 13);
        if (t < 0.25 && flick > 0.55) continue;
        const k = d / half;
        let c: string = P.fire3;
        if (k < 0.35 && t > 0.35) c = P.fire1;
        else if (k < 0.65) c = P.fire2;
        else if (t > 0.75) c = P.fire4;
        pc.set(x, y, c);
      }
    // 불씨
    pc.set(4 + f, 2 + (f % 2), P.fire2);
    pc.set(12 - f, 4 - (f % 2), P.fire1);
    sheet.blit(pc, f * fw, 0);
  }
  return sheet;
}

export function buildFlameSheet() {
  return { canvas: flameSheet().flush(), w: 16, h: 20, count: 4 };
}

export function buildGlow(size = 64, color = '255,214,140'): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  // 2px 블록으로 끊은 네 겹의 동그라미
  for (let y = 0; y < size; y += 2)
    for (let x = 0; x < size; x += 2) {
      const d = Math.hypot(x + 1 - size / 2, y + 1 - size / 2) / (size / 2);
      const a = d < 0.2 ? 0.8 : d < 0.42 ? 0.42 : d < 0.68 ? 0.2 : d < 0.96 ? 0.08 : 0;
      if (!a) continue;
      g.fillStyle = `rgba(${color},${a})`;
      g.fillRect(x, y, 2, 2);
    }
  return c;
}

export function buildShadow(): HTMLCanvasElement {
  const pc = new PixelCanvas(14, 6);
  pc.ellipse(7, 3, 6.5, 2.6, '#1d243044');
  pc.ellipse(7, 3, 4.5, 1.6, '#1d243066');
  return pc.flush();
}

export function buildSparkle(): HTMLCanvasElement {
  const pc = new PixelCanvas(5, 5);
  pc.set(2, 0, '#ffffff');
  pc.set(2, 4, '#ffffff');
  pc.set(0, 2, '#ffffff');
  pc.set(4, 2, '#ffffff');
  pc.rect(1, 1, 3, 3, '#fff6c8');
  pc.set(2, 2, '#ffffff');
  return pc.flush();
}

export function buildDot(color: string, size = 2): HTMLCanvasElement {
  const pc = new PixelCanvas(size, size);
  pc.rect(0, 0, size, size, color);
  return pc.flush();
}

function lantern(): PixelCanvas {
  const pc = new PixelCanvas(12, 26);
  pc.rect(5, 9, 2, 15, P.woodDark);
  pc.rect(3, 23, 6, 2, P.woodDark);
  pc.hline(3, 8, 3, P.woodDeep);
  pc.rect(3, 4, 6, 6, '#ffd77d');
  pc.rect(4, 5, 4, 4, '#fff3c2');
  pc.hline(3, 8, 9, '#e9b05a');
  pc.outline(OUT);
  return pc;
}

function lamp(): PixelCanvas {
  const pc = new PixelCanvas(14, 44);
  // 기둥
  pc.rect(6, 13, 2, 27, P.slate);
  pc.vline(7, 13, 39, P.slateDark);
  pc.rect(4, 39, 6, 3, P.slate);
  pc.hline(4, 9, 41, P.slateDark);
  pc.rect(5, 24, 4, 1, P.slateLight);
  // 등
  pc.rect(4, 1, 6, 1, P.slate);
  pc.rect(3, 2, 8, 2, P.slate);
  pc.rect(3, 4, 8, 7, '#ffe9a6');
  pc.rect(5, 5, 4, 5, '#fff8d8');
  pc.vline(3, 4, 10, P.slateDark);
  pc.vline(10, 4, 10, P.slateDark);
  pc.vline(7, 4, 10, '#f5d27c');
  pc.rect(3, 11, 8, 2, P.slate);
  pc.outline(OUT);
  return pc;
}

// ------------------------------------------------------------------ 링크 · 크리스마스 장식

/** 링크를 도는 꼬마 펭귄 (2프레임, 왼쪽 보기) */
export function buildPenguinSheet() {
  const w = 18;
  const h = 18;
  const pc = new PixelCanvas(w * 2, h);
  for (let f = 0; f < 2; f++) {
    const one = new PixelCanvas(w, h);
    one.ellipse(9, 10, 5, 6, '#2f3c52');
    one.ellipse(7.5, 11, 3.2, 4.4, '#f1f4f5');
    one.circle(8.5, 5, 4, '#2f3c52');
    one.rect(5, 4, 4, 3, '#f1f4f5');
    one.set(6, 5, '#1d2430');
    one.rect(3, 6, 3, 1, '#e09a3e');
    one.rect(4, 8, 9, 2, '#b5403a');
    one.rect(11, 9 + f, 3, 2, '#b5403a');
    one.line(12, 9, 14, f ? 7 : 12, '#232f43');
    one.rect(f ? 4 : 6, 16, 4, 1, '#e09a3e');
    one.rect(f ? 10 : 9, 16, 4, 1, '#e09a3e');
    one.outline(OUT);
    pc.blit(one, f * w, 0);
  }
  return { canvas: pc.flush(), w, h, count: 2 };
}
function candyCane(): PixelCanvas {
  const pc = new PixelCanvas(18, 34);
  const put = (x: number, y: number, k: number) => {
    const red = Math.floor(k / 4) % 2;
    pc.set(x, y, red ? '#d4655f' : '#ffffff');
    pc.set(x + 1, y, red ? '#b5403a' : '#f1ece2');
    pc.set(x + 2, y, red ? '#b5403a' : '#f1ece2');
    pc.set(x + 3, y, red ? '#86302d' : '#bbcbd5');
  };
  for (let y = 9; y < 31; y++) for (let i = 0; i < 4; i++) {
    const red = Math.floor((y + i) / 4) % 2;
    pc.set(3 + i, y, red ? ['#d4655f', '#b5403a', '#b5403a', '#86302d'][i] : ['#ffffff', '#f1ece2', '#f1ece2', '#bbcbd5'][i]);
  }
  for (let a = 0; a <= 26; a++) {
    const t = Math.PI + (a / 26) * Math.PI;
    put(Math.round(7.5 + Math.cos(t) * 4.5), Math.round(8 + Math.sin(t) * 5), 8 + a * 0.7);
  }
  for (let y = 8; y < 12; y++) put(12, y, 26 + y);
  // 리본
  pc.rect(1, 15, 3, 3, '#3f6b52');
  pc.rect(6, 15, 3, 3, '#3f6b52');
  pc.rect(4, 15, 2, 3, '#5b9073');
  pc.ellipse(5, 31, 6, 2, (_x, dy) => (dy > 0.3 ? P.snowDark : '#ffffff'));
  pc.outline(OUT);
  return pc;
}
/** 선물을 실은 썰매 */
function sleigh(): PixelCanvas {
  const pc = new PixelCanvas(48, 36);
  // 선물
  for (const [x, y, w, hh, c, r] of [[14, 6, 10, 11, '#4a6f95', '#e3b457'], [24, 3, 11, 14, '#3f6b52', '#f1ece2'], [33, 9, 8, 9, '#c9a04f', '#b5403a']] as const) {
    pc.rect(x, y, w, hh, c);
    pc.vline(x, y, y + hh - 1, mix(c, '#ffffff', 0.25));
    pc.vline(x + w - 1, y, y + hh - 1, mix(c, '#1d2430', 0.3));
    pc.rect(x + (w >> 1) - 1, y, 2, hh, r);
    pc.rect(x + (w >> 1) - 3, y - 2, 2, 2, r);
    pc.rect(x + (w >> 1) + 1, y - 2, 2, 2, r);
  }
  // 몸체
  for (let y = 0; y < 13; y++) {
    const l = y < 4 ? 8 - (3 - y) : 8 + Math.floor((y - 4) / 3);
    const r = 43 - Math.floor(y / 4);
    for (let x = l; x <= r; x++) pc.set(x, 14 + y, y < 2 ? '#e3b457' : y > 10 ? '#86302d' : x < l + 2 ? '#d4655f' : '#b5403a');
  }
  pc.rect(40, 8, 4, 8, '#b5403a');
  pc.hline(40, 43, 8, '#e3b457');
  for (let x = 14; x < 38; x += 6) {
    pc.set(x, 20, '#e3b457');
    pc.set(x + 1, 21, '#e3b457');
    pc.set(x - 1, 21, '#e3b457');
    pc.set(x, 22, '#e3b457');
  }
  // 날
  pc.rect(15, 27, 2, 4, P.woodDark);
  pc.rect(34, 27, 2, 4, P.woodDark);
  pc.rect(6, 31, 37, 2, '#e3b457');
  pc.hline(6, 42, 32, '#a27835');
  pc.rect(3, 26, 2, 4, '#e3b457');
  pc.rect(4, 29, 3, 2, '#e3b457');
  pc.rect(3, 24, 4, 2, '#e3b457');
  pc.outline(OUT);
  return pc;
}
/** 스케이트 대여대 */
function skates(): PixelCanvas {
  const pc = new PixelCanvas(36, 30);
  for (const x of [3, 30]) pc.rect(x, 8, 3, 20, P.woodDark);
  for (const y of [13, 23]) {
    pc.rect(2, y, 32, 3, P.wood);
    pc.hline(2, 33, y, P.woodLight);
    pc.hline(2, 33, y + 2, P.woodDeep);
  }
  const boot = (x: number, y: number, c: string) => {
    pc.rect(x, y, 3, 5, c);
    pc.rect(x, y + 3, 5, 2, c);
    pc.hline(x, x + 2, y, '#ffffff');
    pc.hline(x - 1, x + 5, y + 6, '#cfdbe4');
    pc.set(x + 1, y + 5, '#7d90a5');
    pc.set(x + 4, y + 5, '#7d90a5');
  };
  [[6, '#e8dfcf'], [14, '#b5403a'], [22, '#4a6f95']].forEach(([x, c]) => boot(x as number, 6, c as string));
  [[6, '#3f6b52'], [14, '#e8dfcf'], [22, '#b5403a']].forEach(([x, c]) => boot(x as number, 16, c as string));
  snowCap(pc, 2, 33, 4, 8, 2);
  pc.outline(OUT);
  return pc;
}

// ------------------------------------------------------------------ 공개 API

export interface PropArt {
  canvas: HTMLCanvasElement;
  frames?: { w: number; h: number; count: number };
}
const cache = new Map<string, PropArt>();
const LABELED: PropKind[] = ['sign', 'house', 'stall', 'rpsObj'];

export function propTextureKey(kind: PropKind, label?: string) {
  return LABELED.includes(kind) ? `prop-${kind}-${label ?? ''}` : `prop-${kind}`;
}

export function buildProp(kind: PropKind, label?: string): PropArt {
  const key = propTextureKey(kind, label);
  const hit = cache.get(key);
  if (hit) return hit;
  const make: Record<PropKind, () => PixelCanvas> = {
    pine: () => pine(34, 13, 11), pineTall: () => pine(48, 15, 23), pineSmall: () => pine(24, 9, 37), bush, lamp, bench, sign: () => sign(label ?? ''), campfire: campfireBase, log, tent, lantern,
    banner: bannerArt, door: () => new PixelCanvas(2, 2), foodtruck: foodTruck, bunting, picnic, candyCane, sleigh, skates, bigTree, house: () => house(label!), stall: () => stall(label!), gifts, snowman, photoWall,
    expo: expoBuilding, rpsObj: () => rpsObj(label!), rpsTable, gate, infoBoard, woodpile, rock,
  };
  const art = { canvas: make[kind]().flush() };
  cache.set(key, art);
  return art;
}

/** 바닥에 굽는 그림자 반지름 */
export const PROP_SHADOW: Partial<Record<PropKind, [number, number]>> = {
  pine: [13, 4], pineTall: [15, 5], pineSmall: [9, 3], bush: [10, 3], lamp: [5, 2], bench: [14, 3], foodtruck: [50, 5], stall: [26, 4], picnic: [28, 5], candyCane: [7, 2], sleigh: [22, 3], skates: [17, 3], sign: [6, 2],
  campfire: [13, 4], log: [17, 3], tent: [22, 4], lantern: [4, 2], bigTree: [58, 14], house: [44, 6], expo: [84, 7], gifts: [17, 3], snowman: [9, 3], photoWall: [74, 4], rpsObj: [12, 3], rpsTable: [17, 4],
  gate: [44, 3], infoBoard: [20, 3], woodpile: [14, 3], rock: [12, 3],
};
