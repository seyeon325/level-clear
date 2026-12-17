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
export interface Arena {
  w: number;
  h: number;
  grid: CollisionGrid;
  props: ArenaProp[];
  spawns: { x: number; y: number }[];
}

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
  /** 받기를 누른 뒤 공을 받을 수 있는 시간 */
  catchMs: 700,
  catchCool: 1250,
  /** 맞았다고 보는 거리 / 받는 자세일 때 공이 손에 닿는 거리 */
  hitR: 10,
  catchR: 17,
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
