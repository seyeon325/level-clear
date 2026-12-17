/**
 * 미니게임 아레나 맵 (서버 충돌 판정 + 클라이언트 그리기 공용)
 */
import { CollisionGrid, mulberry32 } from './grid';
import { TILE } from './constants';

const px = (t: number) => t * TILE;

export interface ArenaProp {
  k: string;
  /** 왼쪽 위 (px) */
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface HideSpot {
  id: number;
  k: string;
  name: string;
  /** 가구 바닥 중심 */
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Arena {
  w: number;
  h: number;
  grid: CollisionGrid;
  props: ArenaProp[];
  spawns: { x: number; y: number }[];
}

// ------------------------------------------------------------------ 숨바꼭질 별장

export const SPOT_NAME: Record<string, string> = {
  wardrobe: '옷장', curtain: '커튼 뒤', bed: '침대 아래', desk: '책상 아래', locker: '사물함', crate: '나무 상자', sofa: '소파 뒤', shed: '창고 선반', shelf: '책장 뒤',
};
export interface Villa extends Arena {
  walls: ArenaProp[];
  spots: HideSpot[];
  rooms: { x: number; y: number; w: number; h: number; floor: string }[];
  /** 술래 대기 장소 */
  wait: { x: number; y: number };
}

function buildVilla(): Villa {
  const W = 40;
  const H = 28;
  const grid = new CollisionGrid(px(W), px(H));
  const walls: ArenaProp[] = [];
  const wall = (x: number, y: number, w: number, h: number) => {
    walls.push({ k: 'wall', x: px(x), y: px(y), w: px(w), h: px(h) });
    grid.blockRect(px(x), px(y), px(w), px(h));
  };
  // 바깥벽
  wall(0, 0, W, 2);
  wall(0, 0, 1, H);
  wall(W - 1, 0, 1, H);
  wall(0, H - 1, W, 1);
  // 안쪽 벽 (문 틈을 비워 둠)
  wall(13, 2, 1, 4);
  wall(13, 8, 1, 5);
  wall(26, 2, 1, 4);
  wall(26, 8, 1, 5);
  wall(13, 15, 1, 5);
  wall(13, 22, 1, 5);
  wall(26, 15, 1, 5);
  wall(26, 22, 1, 5);
  wall(1, 13, 5, 2);
  wall(8, 13, 11, 2);
  wall(21, 13, 11, 2);
  wall(34, 13, 5, 2);

  const spots: HideSpot[] = [];
  const spot = (k: string, cx: number, base: number, w: number, h: number) => {
    const s: HideSpot = { id: spots.length, k, name: SPOT_NAME[k], x: px(cx), y: px(base), w, h };
    spots.push(s);
    grid.blockRect(s.x - w / 2, s.y - h, w, h);
  };
  // 침실
  spot('wardrobe', 2.5, 3.4, 28, 22);
  spot('curtain', 6, 2.6, 30, 10);
  spot('bed', 10.5, 6.2, 34, 34);
  spot('desk', 3, 11.5, 34, 16);
  spot('crate', 11.5, 12, 20, 16);
  // 거실
  spot('sofa', 19.8, 7.6, 46, 16);
  spot('curtain', 16, 2.6, 30, 10);
  spot('curtain', 23.6, 2.6, 30, 10);
  spot('shelf', 15.4, 11.6, 24, 18);
  spot('crate', 24.6, 12, 20, 16);
  // 서재
  spot('shelf', 29, 3.6, 34, 22);
  spot('shelf', 33, 3.6, 34, 22);
  spot('desk', 35.5, 8.5, 34, 16);
  spot('wardrobe', 37.4, 12.2, 28, 22);
  spot('sofa', 29, 11.5, 40, 16);
  // 부엌
  spot('shed', 2.6, 16.6, 30, 18);
  spot('locker', 6, 16.6, 20, 18);
  spot('desk', 9, 21.5, 40, 18);
  spot('crate', 2.4, 25.6, 20, 16);
  spot('crate', 11.8, 25.8, 20, 16);
  // 현관 홀
  spot('wardrobe', 15.5, 16.8, 28, 22);
  spot('wardrobe', 24.5, 16.8, 28, 22);
  spot('sofa', 17, 25.6, 44, 16);
  spot('curtain', 23.6, 15.7, 4, 4);
  // 창고
  spot('locker', 28, 16.6, 20, 18);
  spot('locker', 29.5, 16.6, 20, 18);
  spot('shed', 36.8, 17, 34, 20);
  spot('crate', 31, 21, 20, 16);
  spot('crate', 34.5, 22.5, 20, 16);
  spot('crate', 28, 25.8, 20, 16);
  spot('shed', 37, 25.8, 34, 18);
  // 홀의 네 번째 자리는 장식 커튼이라 실제로는 쓰지 않음 → 제거
  const fake = spots.findIndex((s) => s.w === 4);
  if (fake >= 0) spots.splice(fake, 1);
  spots.forEach((s, i) => (s.id = i));

  const spawns: { x: number; y: number }[] = [];
  for (let i = 0; i < 12; i++) spawns.push({ x: px(17 + (i % 6)) + 4, y: px(20 + Math.floor(i / 6) * 2) });
  return {
    w: px(W), h: px(H), grid, walls, spots, spawns,
    props: [
      { k: 'rug', x: px(16), y: px(8), w: px(8), h: px(4) },
      { k: 'rug2', x: px(16.5), y: px(19), w: px(7), h: px(5) },
      { k: 'fireplace', x: px(18.8), y: px(0.4), w: 36, h: 28 },
    ],
    rooms: [
      { x: 1, y: 2, w: 12, h: 11, floor: 'wood' },
      { x: 14, y: 2, w: 12, h: 11, floor: 'wood2' },
      { x: 27, y: 2, w: 12, h: 11, floor: 'wood3' },
      { x: 1, y: 15, w: 12, h: 12, floor: 'tile' },
      { x: 14, y: 15, w: 12, h: 12, floor: 'wood' },
      { x: 27, y: 15, w: 12, h: 12, floor: 'stone' },
    ],
    wait: { x: px(20), y: px(25.4) },
  };
}
export const VILLA = buildVilla();
/** 가구에 숨거나 조사할 수 있는 거리 */
export const SPOT_REACH = 30;
export function nearestSpot(x: number, y: number): HideSpot | null {
  let best: HideSpot | null = null;
  let bd = Infinity;
  for (const s of VILLA.spots) {
    const dx = Math.max(Math.abs(x - s.x) - s.w / 2, 0);
    const dy = Math.max(y > s.y ? y - s.y : s.y - s.h - y, 0);
    const d = Math.hypot(dx, dy);
    if (d < bd && d <= SPOT_REACH) {
      bd = d;
      best = s;
    }
  }
  return best;
}
/** 술래 시야 반지름 */
export const SEEK_VISION = 104;

// ------------------------------------------------------------------ 눈 치우기

export const SNOW = { cols: 36, rows: 24, cell: TILE };
export function buildSnowField(seed: number): Arena & { start: number[] } {
  const rnd = mulberry32(seed);
  const w = SNOW.cols * TILE;
  const h = SNOW.rows * TILE;
  const grid = new CollisionGrid(w, h);
  const props: ArenaProp[] = [];
  const put = (k: string, cx: number, base: number, fw: number, fh: number) => {
    props.push({ k, x: cx, y: base, w: fw, h: fh });
    grid.blockRect(cx - fw / 2, base - fh, fw, fh);
  };
  grid.blockRect(0, 0, w, 14);
  grid.blockRect(0, h - 8, w, 8);
  grid.blockRect(0, 0, 8, h);
  grid.blockRect(w - 8, 0, 8, h);
  // 시드마다 소품 위치가 조금씩 달라짐
  put('lamp', w * 0.25, 120 + rnd() * 20, 6, 4);
  put('lamp', w * 0.75, 120 + rnd() * 20, 6, 4);
  put('snowman', w * (0.4 + rnd() * 0.2), 92, 14, 6);
  put('pine', 70 + rnd() * 40, 300, 10, 6);
  put('pine', w - 80 - rnd() * 40, 290, 10, 6);
  put('bench', w * 0.5, h - 60, 24, 6);
  const start: number[] = [];
  for (let j = 0; j < SNOW.rows; j++)
    for (let i = 0; i < SNOW.cols; i++) {
      const edge = i === 0 || j === 0 || i === SNOW.cols - 1 || j === SNOW.rows - 1;
      const blocked = !grid.canStand(i * TILE + 8, j * TILE + 12);
      const near = Math.hypot(i - SNOW.cols / 2, j - SNOW.rows / 2) < 2.4;
      start.push(edge || blocked || near ? 0 : rnd() > 0.55 ? 3 : rnd() > 0.3 ? 2 : 1);
    }
  const spawns = Array.from({ length: 12 }, (_, i) => ({ x: w / 2 + Math.cos((i / 12) * 6.28) * 26, y: h / 2 + 6 + Math.sin((i / 12) * 6.28) * 16 }));
  return { w, h, grid, props, spawns, start };
}

// ------------------------------------------------------------------ 타일 점령전

export const TERRI = { cols: 40, rows: 26, cell: TILE, ms: 90_000 };
export const TEAM_COLORS = [
  { name: '앰버', color: '#d9963d', dark: '#a96b22', light: '#f1c27a', mark: 'sun' },
  { name: '블루', color: '#4f86c6', dark: '#2f5f99', light: '#8fb8e6', mark: 'drop' },
  { name: '그린', color: '#5aa06a', dark: '#387848', light: '#97cba3', mark: 'leaf' },
  { name: '로즈', color: '#c25d6e', dark: '#91394a', light: '#e79aa6', mark: 'heart' },
] as const;
function buildTerritory(): Arena {
  const w = TERRI.cols * TILE;
  const h = TERRI.rows * TILE;
  const grid = new CollisionGrid(w, h);
  const props: ArenaProp[] = [];
  const block = (i: number, j: number) => {
    props.push({ k: 'pillar', x: px(i), y: px(j), w: 32, h: 32 });
    grid.blockRect(px(i), px(j), 32, 32);
  };
  for (const [i, j] of [[9, 6], [29, 6], [9, 18], [29, 18], [19, 12]]) block(i, j);
  return { w, h, grid, props, spawns: [{ x: 48, y: 60 }, { x: w - 48, y: h - 48 }, { x: w - 48, y: 60 }, { x: 48, y: h - 48 }] };
}
export const TERRITORY = buildTerritory();
export function terriBlocked(i: number, j: number) {
  return TERRITORY.props.some((p) => i * TILE >= p.x && i * TILE < p.x + p.w && j * TILE >= p.y && j * TILE < p.y + p.h);
}

// ------------------------------------------------------------------ 피구

export const DODGE = {
  w: 448,
  h: 288,
  /** 내야 (공격·수비 구역) */
  court: { x: 64, y: 56, w: 320, h: 192 },
  ballR: 5,
  ballSpeed: 250,
  catchMs: 450,
  catchCool: 1400,
  ms: 150_000,
};
/** 팀·상태별로 설 수 있는 곳인지 (아웃되면 상대 코트 뒤쪽 외야) */
export function dodgeCanStand(x: number, y: number, team: number, out: boolean): boolean {
  const c = DODGE.court;
  const midX = c.x + c.w / 2;
  if (x < 14 || x > DODGE.w - 14 || y < 34 || y > DODGE.h - 8) return false;
  const inCourt = x > c.x - 2 && x < c.x + c.w + 2 && y > c.y - 2 && y < c.y + c.h + 2;
  if (!out) return inCourt && x > c.x + 4 && x < c.x + c.w - 4 && y > c.y + 6 && y < c.y + c.h - 2 && (team === 0 ? x < midX - 5 : x > midX + 5);
  if (inCourt) return false;
  return team === 0 ? x > midX : x < midX;
}

// ------------------------------------------------------------------ 졸업전시 애프터 갤러리

export interface Frame {
  /** 전시 순서 (작품 목록 순번) */
  i: number;
  x: number;
  /** 액자 아래쪽 y (벽면) */
  y: number;
}
export const FRAME_W = 64;
export const FRAME_H = 40;
/** 작품 앞에 섰다고 볼 거리 */
export const FRAME_REACH = 46;

function buildExpo(): Arena & { frames: Frame[]; walls: ArenaProp[]; photo: { x: number; y: number }; table: { x: number; y: number }; title: { x: number; y: number }; intro: { x: number; y: number }; exit: { x: number; y: number } } {
  const w = 880;
  const h = 560;
  const grid = new CollisionGrid(w, h);
  const walls: ArenaProp[] = [];
  const frames: Frame[] = [];
  /** 벽: y = 벽면 아래, 앞쪽에 작품을 건다 */
  const wall = (x: number, y: number, ww: number, n: number) => {
    walls.push({ k: 'wall', x, y: y - 64, w: ww, h: 64 });
    grid.blockRect(x, y - 16, ww, 16);
    for (let i = 0; i < n; i++) frames.push({ i: frames.length, x: x + (ww / n) * (i + 0.5), y: y - 14 });
  };
  grid.blockRect(0, 0, w, 72);
  grid.blockRect(0, 0, 12, h);
  grid.blockRect(w - 12, 0, 12, h);
  grid.blockRect(0, h - 10, w, 10);
  walls.push({ k: 'wall', x: 0, y: 0, w, h: 72 });
  // 위쪽 벽: 가운데 타이틀 월, 양옆 작품
  for (const x of [60, 144, 228, 652, 736, 820]) frames.push({ i: frames.length, x, y: 58 });
  // 안쪽 가벽 세 줄
  wall(40, 208, 344, 4);
  wall(496, 208, 344, 4);
  wall(40, 340, 264, 3);
  wall(576, 340, 264, 3);
  const props: ArenaProp[] = [];
  const obj = (k: string, x: number, y: number, fw: number, fh: number) => {
    props.push({ k, x, y, w: fw, h: fh });
    grid.blockRect(x - fw / 2, y - fh, fw, fh);
  };
  obj('bench', 440, 250, 40, 8);
  obj('scissors', 150, 440, 22, 8);
  obj('rock', 210, 440, 22, 8);
  obj('paper', 270, 440, 22, 8);
  obj('table', 660, 462, 44, 16);
  for (const px of [98, 322]) obj('post', px, 504, 6, 4);
  obj('cam', 296, 526, 10, 5);
  obj('plant', 30, 540, 12, 6);
  obj('plant', 850, 540, 12, 6);
  return {
    w, h, grid, props, frames, walls,
    photo: { x: 210, y: 480 },
    table: { x: 660, y: 470 },
    title: { x: 440, y: 84 },
    intro: { x: 440, y: 372 },
    exit: { x: 440, y: 545 },
    spawns: Array.from({ length: 12 }, (_, i) => ({ x: 385 + (i % 6) * 22, y: 490 + Math.floor(i / 6) * 22 })),
  };
}
export const EXPO = buildExpo();
/** 지금 앞에 서 있는 작품 액자 (작품 순번) */
export function frameAt(x: number, y: number): number | null {
  let best: number | null = null;
  let bd = FRAME_REACH;
  for (const f of EXPO.frames) {
    const d = Math.hypot(x - f.x, (y - (f.y + 22)) * 0.9);
    if (y > f.y && d < bd) {
      bd = d;
      best = f.i;
    }
  }
  return best;
}
