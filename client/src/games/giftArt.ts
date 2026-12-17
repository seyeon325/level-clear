/** 선물 포장 · 카드 짝 맞추기에서 같이 쓰는 도트 그림 (16×16 + 테두리) */
import { make } from './arenaArt';

type R = (x: number, y: number, w: number, h: number, c: string) => void;
type C = (x: number, y: number, r: number, c: string) => void;
const INK = '#2a1c1a';

/** 그린 모양 바깥에 1px 테두리를 두름 */
function icon(fn: (R: R, C: C) => void) {
  return make(18, 18, (g, R0) => {
    const R: R = (x, y, w, h, c) => R0(x + 1, y + 1, w, h, c);
    const C: C = (cx, cy, r, c) => {
      for (let y = -r; y <= r; y++) {
        const w = Math.round(Math.sqrt(r * r + r * 0.6 - y * y));
        R(cx - w, cy + y, w * 2, 1, c);
      }
    };
    fn(R, C);
    const d = g.getImageData(0, 0, 18, 18).data;
    const on = (x: number, y: number) => x >= 0 && y >= 0 && x < 18 && y < 18 && d[(y * 18 + x) * 4 + 3] > 0;
    for (let y = 0; y < 18; y++) for (let x = 0; x < 18; x++) if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) R0(x, y, 1, 1, INK);
  });
}

/** 포장지 무늬: 색만으로 구분하지 않게 무늬도 다름 */
export function paper(k: number, x: number, y: number): string {
  if (k === 0) return (((x + y) % 6) + 6) % 6 < 2 ? '#f6e6e0' : '#c2453f';
  if (k === 1) return (x % 5 === 1 || x % 5 === 2) && (y % 5 === 1 || y % 5 === 2) ? '#f1f6ea' : '#3f8a5a';
  if (k === 2) return x % 6 < 2 && y % 6 < 2 ? '#e3eefb' : x % 6 < 2 || y % 6 < 2 ? '#7fa9dc' : '#3f6fb0';
  const [a, b] = [((x % 7) + 7) % 7, ((y % 7) + 7) % 7];
  return (a === 3 && b > 1 && b < 5) || (b === 3 && a > 1 && a < 5) ? '#a35a1c' : '#f0c04f';
}
const sheet = (k: number) =>
  icon((R) => {
    for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) if (x + y < 24) R(x, y, 1, 1, paper(k, x, y));
    // 접힌 모서리
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5 - y; x++) R(14 - 4 + x, 10 + y, 1, 1, '#fff7e6');
  });

const DRAW: ((R: R, C: C) => void)[] = [
  // 곰인형
  (R, C) => {
    C(3, 4, 2, '#8a5a34');
    C(13, 4, 2, '#8a5a34');
    R(4, 11, 8, 4, '#a87043');
    R(6, 12, 4, 3, '#e0b98c');
    C(8, 7, 5, '#a87043');
    C(8, 9, 2, '#e0b98c');
    R(5, 6, 1, 2, INK);
    R(10, 6, 1, 2, INK);
    R(7, 8, 2, 1, INK);
    R(6, 12, 4, 1, '#c2453f');
  },
  // 로봇
  (R) => {
    R(7, 0, 2, 2, '#d4505a');
    R(3, 2, 10, 6, '#b9c4cf');
    R(3, 7, 10, 1, '#8794a3');
    R(5, 4, 2, 2, '#2f6f8f');
    R(9, 4, 2, 2, '#2f6f8f');
    R(3, 9, 10, 5, '#4f86c6');
    R(1, 9, 2, 4, '#8794a3');
    R(13, 9, 2, 4, '#8794a3');
    R(6, 10, 4, 2, '#f2c45a');
    R(4, 14, 3, 2, '#8794a3');
    R(9, 14, 3, 2, '#8794a3');
  },
  // 기차
  (R, C) => {
    R(2, 1, 5, 1, '#f2c45a');
    R(3, 2, 3, 4, '#4a4456');
    R(1, 6, 9, 6, '#c2453f');
    R(1, 6, 9, 1, '#e58079');
    R(9, 2, 6, 10, '#3f8a5a');
    R(9, 2, 6, 1, '#7cc096');
    R(11, 4, 3, 3, '#fbe7a4');
    R(0, 11, 16, 1, '#f2c45a');
    C(4, 13, 2, '#4a4456');
    C(12, 13, 2, '#4a4456');
    R(3, 13, 2, 1, '#d7dde4');
    R(11, 13, 2, 1, '#d7dde4');
  },
  // 눈사람
  (R, C) => {
    C(8, 12, 4, '#f3f8fc');
    C(8, 6, 3, '#f3f8fc');
    R(5, 0, 6, 2, '#3a3f55');
    R(4, 2, 8, 1, '#3a3f55');
    R(6, 5, 1, 1, INK);
    R(9, 5, 1, 1, INK);
    R(8, 6, 3, 1, '#e8853a');
    R(5, 8, 6, 2, '#c2453f');
    R(10, 9, 2, 3, '#c2453f');
    R(7, 11, 1, 1, INK);
    R(7, 13, 1, 1, INK);
  },
  // 리본
  (R) => {
    for (let i = 0; i < 6; i++) {
      R(1 + i, 3 + Math.floor(i / 2), 1, 8 - Math.floor(i / 2) * 2, '#d4505a');
      R(14 - i, 3 + Math.floor(i / 2), 1, 8 - Math.floor(i / 2) * 2, '#d4505a');
    }
    R(2, 5, 2, 3, '#f19aa0');
    R(11, 5, 2, 3, '#f19aa0');
    R(4, 10, 3, 4, '#b5383f');
    R(9, 10, 3, 4, '#b5383f');
    R(3, 13, 2, 2, '#b5383f');
    R(11, 13, 2, 2, '#b5383f');
    R(6, 5, 4, 5, '#9c2c36');
  },
  // 종
  (R, C) => {
    R(7, 0, 2, 2, '#d4505a');
    C(8, 6, 4, '#eab54a');
    R(4, 6, 8, 5, '#eab54a');
    R(2, 11, 12, 2, '#c98c2c');
    R(5, 4, 2, 6, '#fbe7a4');
    R(7, 13, 2, 2, '#7a4a20');
  },
  // 지팡이 사탕
  (R) => {
    const p = (x: number, y: number) => R(x, y, 1, 1, (((x + y) % 4) + 4) % 4 < 2 ? '#d4505a' : '#fbf6f0');
    for (let y = 3; y < 16; y++) for (let x = 9; x < 12; x++) p(x, y);
    for (let y = 1; y < 4; y++) for (let x = 4; x < 11; x++) p(x, y);
    for (let y = 2; y < 7; y++) for (let x = 3; x < 6; x++) p(x, y);
  },
  // 별
  (R) => {
    ['.......##.......', '.......##.......', '......####......', '......####......', '.....######.....', '################', '.##############.', '..############..', '...##########...', '...##########...', '...##########...', '..#####..#####..', '..####....####..', '.###........###.', '.##..........##.'].forEach((l, y) => [...l].forEach((v, x) => v === '#' && R(x, y, 1, 1, x + y < 13 ? '#fbe38a' : '#eab54a')));
  },
  // 트리
  (R) => {
    for (let k = 0; k < 3; k++) for (let y = 0; y < 5; y++) R(7 - y - k, 1 + k * 4 + y, 2 + (y + k) * 2, 1, y === 4 ? '#2f6b48' : '#469464');
    R(7, 14, 2, 2, '#7a4a20');
    for (const [x, y, c] of [[7, 0, '#f2c45a'], [6, 5, '#d4505a'], [9, 7, '#f2c45a'], [4, 11, '#f2c45a'], [8, 11, '#d4505a'], [11, 12, '#8fc3e0']] as [number, number, string][]) R(x, y, 2, 1, c);
  },
  // 양말
  (R) => {
    R(5, 4, 6, 8, '#c2453f');
    R(5, 10, 9, 5, '#c2453f');
    R(4, 1, 8, 3, '#f6f1ea');
    R(5, 6, 6, 1, '#f6f1ea');
    R(5, 8, 6, 1, '#f6f1ea');
    R(11, 10, 3, 5, '#f6f1ea');
    R(5, 13, 3, 2, '#f6f1ea');
  },
  // 벙어리장갑
  (R, C) => {
    C(7, 5, 4, '#4f86c6');
    R(3, 5, 8, 7, '#4f86c6');
    R(11, 6, 3, 5, '#4f86c6');
    R(2, 12, 10, 3, '#f6f1ea');
    R(6, 4, 2, 6, '#e3eefb');
    R(4, 6, 6, 2, '#e3eefb');
  },
  // 생강 쿠키
  (R, C) => {
    C(8, 4, 3, '#c58445');
    R(2, 7, 12, 3, '#c58445');
    R(5, 7, 6, 6, '#c58445');
    R(4, 12, 3, 4, '#c58445');
    R(9, 12, 3, 4, '#c58445');
    R(6, 3, 1, 1, '#fff7e6');
    R(9, 3, 1, 1, '#fff7e6');
    R(6, 5, 4, 1, '#fff7e6');
    R(7, 8, 2, 1, '#d4505a');
    R(7, 10, 2, 1, '#d4505a');
    R(2, 8, 1, 1, '#fff7e6');
    R(13, 8, 1, 1, '#fff7e6');
    R(4, 14, 3, 1, '#fff7e6');
    R(9, 14, 3, 1, '#fff7e6');
  },
];

const cache = new Map<string, HTMLCanvasElement>();
const once = (k: string, f: () => HTMLCanvasElement) => cache.get(k) ?? (cache.set(k, f()), cache.get(k)!);

/** 선물 재료 0~11 (0~3 선물 · 4~7 포장지 · 8~11 장식) */
export const giftIcon = (i: number) => once(`g${i}`, () => (i >= 4 && i < 8 ? sheet(i - 4) : icon(DRAW[i < 4 ? i : i - 4])));
/** 카드 그림 0~11 — 11번이 별 */
const CARD = [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 7];
export const cardIcon = (i: number) => once(`c${i}`, () => icon(DRAW[CARD[i]]));
export const CARD_NAME = ['곰인형', '로봇', '기차', '눈사람', '리본', '종', '지팡이 사탕', '트리', '양말', '장갑', '생강 쿠키', '별'];

/** 포장 중인 상자 (step 0 빈 상자 · 1 선물 넣음 · 2 포장함 · 3 장식까지) */
export const boxArt = (need: readonly number[], step: number) =>
  once(`b${need.slice(0, step).join()}:${step}`, () =>
    make(36, 36, (g, R) => {
      R(4, 33, 28, 2, 'rgba(20,12,8,0.35)');
      if (step < 2) {
        R(5, 15, 26, 4, '#5e4026');
        if (step === 1) g.drawImage(giftIcon(need[0]), 9, 3);
        R(4, 18, 28, 16, INK);
        R(5, 19, 26, 14, '#b98a58');
        R(5, 19, 26, 2, '#d8ab78');
        R(5, 31, 26, 2, '#93693f');
        R(16, 19, 4, 14, '#cf9f6a');
        R(2, 16, 8, 4, INK);
        R(3, 17, 6, 2, '#d8ab78');
        R(26, 16, 8, 4, INK);
        R(27, 17, 6, 2, '#d8ab78');
        return;
      }
      const k = need[1] - 4;
      R(4, 14, 28, 20, INK);
      for (let y = 15; y < 33; y++) for (let x = 5; x < 31; x++) R(x, y, 1, 1, paper(k, x, y));
      R(3, 11, 30, 6, INK);
      for (let y = 12; y < 16; y++) for (let x = 4; x < 32; x++) R(x, y, 1, 1, paper(k, x + 2, y + 3));
      R(4, 16, 28, 1, 'rgba(20,12,8,0.35)');
      R(28, 17, 3, 16, 'rgba(20,12,8,0.18)');
      if (step < 3) return;
      R(16, 12, 4, 21, '#fff1c4');
      g.drawImage(giftIcon(need[2]), 9, 0);
    }),
  );
