/**
 * 겨울 축제 마을 맵 정의 (클라이언트 렌더링 + 서버 충돌 검사 공용).
 * 좌표 단위: 타일(16px) 또는 픽셀.
 */
import { MAP_COLS, MAP_ROWS, TILE, WORLD_H, WORLD_W } from './constants';
import { CollisionGrid, mulberry32 } from './grid';
import { GAME_BY_ID, type GameId, type PlaceAction } from './level';

export { CollisionGrid, mulberry32 };

export const T = {
  /** 눈밭 */
  GRASS: 0,
  PATH: 1,
  PLAZA: 2,
  WATER: 4,
  WALL: 5,
  DECK: 6,
  STONE: 7,
  DIRT: 8,
  /** 온천물 */
  SPRING: 9,
} as const;
export type TileType = (typeof T)[keyof typeof T];

export type PropKind =
  | 'pine' | 'pineTall' | 'pineSmall' | 'bush' | 'lamp' | 'bench' | 'sign' | 'campfire' | 'log' | 'tent' | 'lantern'
  | 'banner' | 'door' | 'foodtruck' | 'bunting' | 'picnic' | 'capyBath' | 'capyRest' | 'bucket'
  | 'bigTree' | 'house' | 'stall' | 'gifts' | 'snowman' | 'photoWall' | 'expo' | 'rpsObj' | 'rpsTable' | 'gate' | 'infoBoard' | 'woodpile' | 'rock';

export interface Prop {
  kind: PropKind;
  /** 바닥 중심 x (px) */
  x: number;
  /** 바닥 y (px) — 깊이 정렬 기준 */
  y: number;
  /** 충돌 영역 [가로, 세로] — x 중앙, y 바닥 기준 */
  foot?: [number, number];
  flip?: boolean;
  /** 표지판 문구 · 건물 종류 */
  label?: string;
  /** 바닥에 깔리는 장식 (항상 캐릭터 아래) */
  flat?: boolean;
  /** 온천 안 소품 (온천 이동 충돌에만 적용) */
  inBath?: boolean;
}

/** 건물·장소: 가까이 가면 오른쪽 아래에 버튼이 나타남 */
export interface Place {
  id: string;
  name: string;
  en: string;
  desc: string;
  action: PlaceAction;
  game?: GameId;
  button: string;
  x: number;
  y: number;
  r: number;
}

export interface Zone {
  id: string;
  name: string;
  desc: string;
  rect: { x: number; y: number; w: number; h: number };
  label: { x: number; y: number };
}

export interface Spot {
  x: number;
  y: number;
  r: number;
}

export type SeatKind = 'bench' | 'log' | 'table';
export interface Seat {
  id: string;
  kind: SeatKind;
  /** 같은 벤치/통나무/테이블 묶음 */
  group: string;
  x: number;
  y: number;
  dir: 0 | 1 | 2 | 3;
}

export interface WorldMap {
  cols: number;
  rows: number;
  tiles: Uint8Array;
  props: Prop[];
  zones: Zone[];
  places: Place[];
  collision: CollisionGrid;
  /** 온천 안에서의 충돌 (물 안쪽만 이동 가능) */
  bathGrid: CollisionGrid;
  spawn: { x: number; y: number; w: number; h: number };
  spots: { spring: Spot; campfire: Spot; tree: Spot };
  seats: Seat[];
}

const px = (t: number) => t * TILE;

/** 중앙 크리스마스 트리 바닥 중심 */
export const TREE = { x: px(36), y: px(22) };

function buildMap(): WorldMap {
  const cols = MAP_COLS;
  const rows = MAP_ROWS;
  const tiles = new Uint8Array(cols * rows);
  const set = (x: number, y: number, t: TileType) => {
    if (x >= 0 && y >= 0 && x < cols && y < rows) tiles[y * cols + x] = t;
  };
  const fill = (x: number, y: number, w: number, h: number, t: TileType) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(i, j, t);
  };
  const ellipse = (cx: number, cy: number, rx: number, ry: number, t: TileType) => {
    for (let j = Math.floor(cy - ry); j <= Math.ceil(cy + ry); j++)
      for (let i = Math.floor(cx - rx); i <= Math.ceil(cx + rx); i++) {
        const dx = (i + 0.5 - cx) / rx;
        const dy = (j + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) set(i, j, t);
      }
  };
  const roundRect = (x: number, y: number, w: number, h: number, r: number, t: TileType) => {
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) {
        const cx = Math.max(x + r, Math.min(i + 0.5, x + w - r));
        const cy = Math.max(y + r, Math.min(j + 0.5, y + h - r));
        const dx = i + 0.5 - cx;
        const dy = j + 0.5 - cy;
        if (dx * dx + dy * dy <= r * r) set(i, j, t);
      }
  };

  fill(0, 0, cols, rows, T.GRASS);
  fill(0, 0, cols, 3, T.WALL);

  // 길 (눈을 치운 돌길)
  fill(34, 12, 4, 4, T.PATH);
  fill(20, 12, 48, 2, T.PATH); // 북쪽 상가 길
  fill(5, 21, 62, 2, T.PATH); // 동서 큰길
  fill(10, 13, 2, 22, T.PATH); // 서쪽 세로길
  fill(60, 13, 2, 22, T.PATH); // 동쪽 세로길
  fill(35, 28, 2, 8, T.PATH);
  fill(11, 33, 50, 2, T.PATH); // 남쪽 길

  roundRect(26, 15, 20, 14, 3, T.PLAZA); // 중앙 광장
  fill(3, 4, 17, 10, T.DECK); // 푸드코트 나무 데크
  ellipse(11, 39, 5.4, 4, T.DIRT); // 모닥불 쉼터
  ellipse(50, 38.6, 5.6, 4.2, T.DIRT); // 마피아 캠프
  roundRect(19, 36, 9, 6, 1.6, T.STONE); // 포토존
  ellipse(36, 40.2, 5, 3.1, T.SPRING); // 노천온천

  // ------------------------------------------------------------ 소품
  const props: Prop[] = [];
  const add = (p: Prop) => props.push(p);

  add({ kind: 'banner', x: px(36), y: px(1) + 12, flat: true });

  // 중앙 광장
  add({ kind: 'bigTree', x: TREE.x, y: TREE.y, foot: [58, 18] });
  add({ kind: 'gifts', x: TREE.x - 46, y: TREE.y + 8, foot: [30, 8] });
  add({ kind: 'gifts', x: TREE.x + 46, y: TREE.y + 8, foot: [30, 8], flip: true });
  for (const [x, y] of [
    [px(27) + 8, px(16) + 4], [px(45) - 8, px(16) + 4], [px(27) + 8, px(28) - 2],
    [px(45) - 8, px(28) - 2], [px(33) + 4, px(15) + 2], [px(39) - 4, px(15) + 2],
  ])
    add({ kind: 'lamp', x, y, foot: [6, 4] });
  for (const [x, y] of [
    [px(29), px(18)], [px(43), px(18)], [px(29), px(27) + 2], [px(43), px(27) + 2], [px(33), px(28) + 4], [px(39), px(28) + 4],
  ])
    add({ kind: 'bench', x, y, foot: [24, 6] });
  add({ kind: 'infoBoard', x: px(30), y: px(24) + 4, foot: [34, 6] });
  add({ kind: 'snowman', x: px(44) + 4, y: px(24) + 8, foot: [14, 6] });

  // 푸드코트
  add({ kind: 'bunting', x: px(11) + 8, y: px(4) + 2 });
  add({ kind: 'foodtruck', x: px(11) + 8, y: px(7) + 4, foot: [90, 16] });
  add({ kind: 'stall', x: px(5) + 4, y: px(7) + 2, foot: [44, 14], label: 'bun' });
  add({ kind: 'stall', x: px(17) + 12, y: px(7) + 2, foot: [44, 14], label: 'soup' });
  for (const x of [px(6), px(11) + 8, px(17)]) add({ kind: 'picnic', x, y: px(11) + 8, foot: [56, 28] });

  const house = (id: string, cx: number, base: number) => add({ kind: 'house', x: cx, y: base, foot: [72, 34], label: id });
  // 졸업전시 애프터 갤러리 (중앙 광장 바로 위)
  add({ kind: 'expo', x: px(36), y: px(11) + 8, foot: [140, 44] });
  add({ kind: 'rpsObj', x: px(31), y: px(12) + 2, foot: [14, 6], label: 'scissors' });
  add({ kind: 'rpsObj', x: px(41), y: px(12) + 2, foot: [14, 6], label: 'rock' });
  add({ kind: 'rpsObj', x: px(42) + 6, y: px(12) + 2, foot: [14, 6], label: 'paper' });
  add({ kind: 'rpsTable', x: px(31), y: px(15) - 2, foot: [30, 10] });
  house('talk', px(26), px(11) + 8);
  house('draw', px(47) - 8, px(11) + 8);
  house('vr', px(55), px(11) + 8);
  house('board', px(65), px(11) + 8);
  house('hide', px(7), px(20) + 8);
  house('dig', px(18), px(20) + 8);
  house('sports', px(53), px(20) + 8);
  house('arena', px(65), px(20) + 8);

  const camp = (cx: number, cy: number) => {
    add({ kind: 'campfire', x: cx, y: cy, foot: [16, 8] });
    add({ kind: 'log', x: cx, y: cy - 28, foot: [26, 5] });
    add({ kind: 'log', x: cx, y: cy + 32, foot: [26, 5] });
    add({ kind: 'log', x: cx - 46, y: cy + 2, foot: [26, 5] });
    add({ kind: 'log', x: cx + 46, y: cy + 2, foot: [26, 5], flip: true });
  };
  // 모닥불 쉼터
  const fx = px(11);
  const fy = px(39);
  camp(fx, fy);
  add({ kind: 'lantern', x: px(5) + 8, y: px(37), foot: [4, 4] });
  add({ kind: 'lantern', x: px(16) + 8, y: px(41), foot: [4, 4] });
  add({ kind: 'woodpile', x: px(5), y: px(41), foot: [24, 8] });
  add({ kind: 'sign', x: px(14) + 6, y: px(36) + 4, foot: [4, 4], label: '모닥불 쉼터' });

  // 마피아 캠프 (숲속 캠핑장)
  const mx = px(50);
  const my = px(38) + 8;
  camp(mx, my);
  add({ kind: 'tent', x: px(45) - 4, y: px(37), foot: [34, 12] });
  add({ kind: 'tent', x: px(55) + 4, y: px(37), foot: [34, 12], flip: true });
  add({ kind: 'sign', x: px(53) + 8, y: px(35) + 14, foot: [4, 4], label: '마피아 캠프' });
  for (const [x, y] of [
    [px(43) + 8, px(40)], [px(44), px(43)], [px(56) + 8, px(41)], [px(57), px(43) + 8], [px(48), px(44)], [px(53), px(44)],
  ])
    add({ kind: 'pineTall', x, y, foot: [10, 6] });

  // 눈밭 입구
  add({ kind: 'gate', x: px(64), y: px(38), foot: [86, 8] });
  add({ kind: 'snowman', x: px(69), y: px(40), foot: [14, 6] });

  add({ kind: 'photoWall', x: px(23) + 8, y: px(37) + 10, foot: [120, 8] });

  // 노천온천
  add({ kind: 'capyBath', x: px(39) + 4, y: px(39) + 12, foot: [20, 8], inBath: true });
  add({ kind: 'capyRest', x: px(30), y: px(41), foot: [22, 7] });
  add({ kind: 'bucket', x: px(41) + 12, y: px(37) + 12, foot: [10, 5] });
  add({ kind: 'lantern', x: px(31), y: px(37) + 6, foot: [4, 4] });
  add({ kind: 'rock', x: px(41) + 8, y: px(42) + 4, foot: [18, 6] });
  add({ kind: 'sign', x: px(33), y: px(36) + 4, foot: [4, 4], label: '노천온천' });

  const trees: [number, number, PropKind][] = [
    [px(21) + 8, px(7), 'pineTall'], [px(51), px(7), 'pineTall'], [px(60), px(8), 'pine'],
    [px(22), px(18), 'pineTall'], [px(24) + 4, px(26), 'pine'], [px(47) + 8, px(18), 'pine'], [px(48), px(26) + 4, 'pineTall'],
    [px(4), px(26), 'pineTall'], [px(7), px(30), 'pine'], [px(15), px(27), 'pine'], [px(19), px(30), 'pineTall'], [px(23), px(31) + 8, 'pineSmall'],
    [px(30), px(31) + 4, 'pine'], [px(42), px(31) + 4, 'pine'], [px(52), px(27), 'pineTall'], [px(56), px(30), 'pine'], [px(65), px(27), 'pine'], [px(68), px(31), 'pineTall'],
    [px(28) + 8, px(43), 'pine'], [px(42), px(37), 'pineSmall'], [px(18), px(44), 'pineTall'], [px(60), px(43), 'pineTall'], [px(67), px(43) + 8, 'pine'],
  ];
  for (const [x, y, kind] of trees) add({ kind, x, y, foot: [10, 6] });
  for (const [x, y] of [
    [px(13), px(19)], [px(23), px(24)], [px(49), px(24)], [px(58), px(19)], [px(14), px(31)],
    [px(27), px(31)], [px(45), px(31)], [px(58), px(26)], [px(63), px(31)], [px(3) + 8, px(33)],
  ])
    add({ kind: 'bush', x, y, foot: [12, 5] });

  // 가장자리 숲 (울타리 역할)
  const rnd = mulberry32(20261217);
  for (let y = px(3) + 20; y < px(rows - 2); y += 24) {
    add({ kind: rnd() > 0.5 ? 'pine' : 'pineTall', x: 10 + rnd() * 4, y: y + rnd() * 6 });
    add({ kind: rnd() > 0.5 ? 'pine' : 'pineTall', x: WORLD_W - 10 - rnd() * 4, y: y + 11 + rnd() * 6, flip: true });
  }
  for (let x = 26; x < WORLD_W - 20; x += 26)
    add({ kind: rnd() > 0.4 ? 'pineTall' : 'pine', x: x + rnd() * 6, y: WORLD_H - 2 - rnd() * 4, flip: rnd() > 0.5 });

  // ------------------------------------------------------------ 충돌
  const collision = new CollisionGrid(WORLD_W, WORLD_H);
  const bathGrid = new CollisionGrid(WORLD_W, WORLD_H);
  bathGrid.data.fill(1);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const t = tiles[j * cols + i];
      if (t === T.WALL || t === T.WATER || t === T.SPRING) collision.blockRect(px(i), px(j), TILE, TILE);
      if (t === T.SPRING) bathGrid.clearRect(px(i), px(j), TILE, TILE);
    }
  collision.blockRect(0, 0, px(2), WORLD_H);
  collision.blockRect(WORLD_W - px(2), 0, px(2), WORLD_H);
  collision.blockRect(0, px(rows - 2) - 6, WORLD_W, WORLD_H);
  for (const p of props) {
    if (!p.foot) continue;
    const [w, h] = p.foot;
    (p.inBath ? bathGrid : collision).blockRect(p.x - w / 2, p.y - h, w, h);
  }

  // ------------------------------------------------------------ 장소
  const door = (cx: number, base: number) => ({ x: cx, y: base + 10, r: 34 });
  const north = px(11) + 8;
  const mid = px(20) + 8;
  const places: Place[] = [
    { id: 'tree', name: '위시 트리', en: 'WISH TREE', desc: '4학년 선배님들께 축하 메시지를 남겨요.', action: 'tree', button: '축하 메시지 남기기', x: TREE.x, y: TREE.y + 4, r: 58 },
    { id: 'expo', name: '졸업전시 애프터 갤러리', en: 'AFTER GALLERY', desc: '2026 졸업전시 《가위, 바위, 보》. 작품을 걸어 다니며 보고 방명록을 남겨요.', action: 'expo', button: '전시장 들어가기', x: px(36), y: px(12) + 6, r: 44 },
    { id: 'rps', name: '가위바위보 테이블', en: 'ROCK PAPER SCISSORS', desc: GAME_BY_ID.rps.desc, action: 'room', game: 'rps', button: '가위바위보 방 보기', x: px(31), y: px(15) - 4, r: 30 },
    { id: 'info', name: '행사 안내판', en: 'INFORMATION', desc: '오늘의 시간표와 마을 안내를 볼 수 있어요.', action: 'info', button: '안내판 보기', x: px(30), y: px(24) + 12, r: 28 },
    { id: 'truck', name: '푸드코트', en: 'FOOD COURT', desc: '코인으로 겨울 간식을 사서 먹거나 선물해요.', action: 'food', button: '메뉴 보기', x: px(11) + 8, y: px(7) + 14, r: 46 },
    { id: 'stallBun', name: '푸드코트', en: 'FOOD COURT', desc: '따끈한 붕어빵과 수뭉이빵', action: 'food', button: '메뉴 보기', x: px(5) + 4, y: px(7) + 12, r: 32 },
    { id: 'stallSoup', name: '푸드코트', en: 'FOOD COURT', desc: '어묵과 라면', action: 'food', button: '메뉴 보기', x: px(17) + 12, y: px(7) + 12, r: 32 },
    { id: 'talk', name: '토크 라운지', en: 'TALK LOUNGE', desc: '선배님께 궁금한 것을 물어봐요.', action: 'qa', button: '선배님 Q&A', ...door(px(26), north) },
    { id: 'draw', name: '럭키 드로우', en: 'LUCKY DRAW', desc: '경품과 내 추첨 자격을 확인해요.', action: 'draw', button: '경품 · 자격 확인', ...door(px(47) - 8, north) },
    { id: 'vr', name: 'VR 아케이드', en: 'VR ARCADE', desc: '강의실 VR 체험을 신청해요. 패스 2포인트!', action: 'vr', button: 'VR 참가 신청', ...door(px(55), north) },
    { id: 'board', name: '보드게임 룸', en: 'BOARD GAME ROOM', desc: '라이어 게임과 오목', action: 'board', button: '보드게임 방 보기', ...door(px(65), north) },
    { id: 'hide', name: '숨바꼭질 별장', en: 'HIDEOUT', desc: GAME_BY_ID.hide.desc, action: 'room', game: 'hide', button: '숨바꼭질 방 보기', ...door(px(7), mid) },
    { id: 'dig', name: '발굴 작업실', en: 'WORKSHOP', desc: GAME_BY_ID.dig.desc, action: 'room', game: 'dig', button: '작업실 방 보기', ...door(px(18), mid) },
    { id: 'sports', name: '스포츠 클럽', en: 'SPORTS CLUB', desc: GAME_BY_ID.dodge.desc, action: 'room', game: 'dodge', button: '피구 방 보기', ...door(px(53), mid) },
    { id: 'arena', name: '점령전 아레나', en: 'TERRITORY ARENA', desc: GAME_BY_ID.territory.desc, action: 'room', game: 'territory', button: '점령전 방 보기', ...door(px(65), mid) },
    { id: 'mafia', name: '마피아 캠프', en: 'CAMPFIRE MAFIA', desc: GAME_BY_ID.mafia.desc, action: 'room', game: 'mafia', button: '마피아 방 보기', x: mx, y: my, r: 54 },
    { id: 'snow', name: '눈밭', en: 'SNOWFIELD', desc: GAME_BY_ID.snow.desc, action: 'room', game: 'snow', button: '눈 치우기 방 보기', x: px(64), y: px(38) - 8, r: 50 },
    { id: 'photo', name: '포토존', en: 'PHOTO ZONE', desc: '다 같이 모여 한 장! 화면을 사진으로 저장해요.', action: 'photo', button: '사진 찍기', x: px(23) + 8, y: px(39), r: 60 },
  ];

  const desc = (id: string) => places.find((p) => p.id === id)!.desc;
  const zone = (id: string, name: string, d: string, x: number, y: number, w: number, h: number, lx = x + w / 2, ly = y): Zone => ({
    id, name, desc: d, rect: { x: px(x), y: px(y), w: px(w), h: px(h) }, label: { x: px(lx), y: px(ly) },
  });
  const zones: Zone[] = [
    zone('food', '푸드코트', desc('truck'), 2, 3, 18, 11, 11.5, 3.2),
    zone('expo', '졸업전시 애프터 갤러리', desc('expo'), 30, 4, 12, 10, 36, 4.6),
    zone('talk', '토크 라운지', desc('talk'), 22, 5, 8, 9, 26),
    zone('draw', '럭키 드로우', desc('draw'), 42, 5, 8, 9, 46.5),
    zone('vr', 'VR 아케이드', desc('vr'), 51, 5, 8, 9),
    zone('board', '보드게임 룸', desc('board'), 61, 5, 9, 9, 65),
    zone('hide', '숨바꼭질 별장', desc('hide'), 2, 14, 10, 8, 7),
    zone('dig', '발굴 작업실', desc('dig'), 14, 14, 8, 8),
    zone('sports', '스포츠 클럽', desc('sports'), 49, 14, 8, 8),
    zone('arena', '점령전 아레나', desc('arena'), 61, 14, 9, 8, 65),
    zone('campfire', '모닥불 쉼터', '통나무에 둘러앉아 쉬어요. 여기서 하는 채팅은 모닥불 주변 사람에게만 전달돼요.', 3, 35, 15, 9, 11, 43.6),
    zone('photo', '포토존', desc('photo'), 18, 35, 10, 8, 23.5, 42.6),
    zone('spring', '노천온천', '눈 내리는 온천에 몸을 담그고 쉬어가요.', 29, 36, 14, 8, 36, 43.8),
    zone('mafia', '마피아 캠프', desc('mafia'), 43, 35, 15, 9, 50, 43.2),
    zone('snow', '눈밭', desc('snow'), 59, 35, 11, 9, 64, 41.5),
    zone('plaza', '중앙 광장', '모두가 모이는 마을 한가운데. 마지막 엔딩도 여기서 함께해요.', 26, 15, 20, 14, 36, 29.4),
  ];

  // ------------------------------------------------------------ 좌석
  const seats: Seat[] = [];
  let benchN = 0;
  let logN = 0;
  let tableN = 0;
  for (const p of props) {
    if (p.kind === 'bench') {
      const g = `bench${benchN++}`;
      seats.push({ id: `${g}-0`, kind: 'bench', group: g, x: p.x - 7, y: p.y + 1, dir: 0 });
      seats.push({ id: `${g}-1`, kind: 'bench', group: g, x: p.x + 7, y: p.y + 1, dir: 0 });
    }
    if (p.kind === 'picnic') {
      const g = `table${tableN++}`;
      seats.push({ id: `${g}-0`, kind: 'table', group: g, x: p.x - 11, y: p.y - 30, dir: 0 });
      seats.push({ id: `${g}-1`, kind: 'table', group: g, x: p.x + 11, y: p.y - 30, dir: 0 });
      seats.push({ id: `${g}-2`, kind: 'table', group: g, x: p.x - 11, y: p.y - 1, dir: 1 });
      seats.push({ id: `${g}-3`, kind: 'table', group: g, x: p.x + 11, y: p.y - 1, dir: 1 });
    }
    if (p.kind === 'log') {
      const cy = p.x < px(30) ? fy : my;
      const g = `log${logN++}`;
      const dir = p.y > cy + 10 ? 1 : 0;
      seats.push({ id: `${g}-0`, kind: 'log', group: g, x: p.x - 7, y: p.y + 1, dir });
      seats.push({ id: `${g}-1`, kind: 'log', group: g, x: p.x + 7, y: p.y + 1, dir });
    }
  }

  return {
    seats, cols, rows, tiles, props, zones, places, collision, bathGrid,
    spawn: { x: px(30), y: px(25) + 8, w: px(12), h: px(2) },
    spots: {
      spring: { x: px(36), y: px(40), r: 104 },
      campfire: { x: fx, y: fy - 4, r: 72 },
      tree: { x: TREE.x, y: TREE.y + 4, r: 58 },
    },
  };
}

export const WORLD: WorldMap = buildMap();

export function tileAt(x: number, y: number): TileType {
  if (x < 0 || y < 0 || x >= WORLD.cols || y >= WORLD.rows) return T.GRASS;
  return WORLD.tiles[y * WORLD.cols + x] as TileType;
}

export function zoneAt(x: number, y: number): Zone | null {
  for (const z of WORLD.zones) {
    const r = z.rect;
    if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return z;
  }
  return null;
}

export function nearSpot(spot: Spot, x: number, y: number) {
  return Math.hypot(spot.x - x, spot.y - y) <= spot.r;
}

/** 지금 자리에서 이용할 수 있는 가장 가까운 장소 */
export function placeAt(x: number, y: number): { place: Place; d: number } | null {
  let best: { place: Place; d: number } | null = null;
  for (const p of WORLD.places) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d <= p.r && (!best || d < best.d)) best = { place: p, d };
  }
  return best;
}

/** 엔딩: 트리 앞에 둘러선 자리 (i 번째) */
export function gatherSpot(i: number): { x: number; y: number } {
  const perRow = 13;
  const row = Math.floor(i / perRow);
  const k = i % perRow;
  const side = k % 2 ? 1 : -1;
  const x = TREE.x + side * Math.ceil(k / 2) * 17 + (row % 2 ? 8 : 0);
  const y = TREE.y + 34 + row * 13;
  return WORLD.collision.nearest(x, y, 60) ?? randomSpawn();
}

/** 온천 가장자리(물에서 36px 이내)에 서 있는지 */
export function nearSpringEdge(x: number, y: number) {
  if (!nearSpot(WORLD.spots.spring, x, y)) return false;
  for (let r = 0; r <= 36; r += 4)
    for (let a = 0; a < 16; a++) {
      const cx = x + Math.cos((a / 16) * Math.PI * 2) * r;
      const cy = y - 3 + Math.sin((a / 16) * Math.PI * 2) * r;
      if (tileAt(Math.floor(cx / TILE), Math.floor(cy / TILE)) === T.SPRING) return true;
    }
  return false;
}

/** 스폰 영역에서 서 있을 수 있는 무작위 위치 */
export function randomSpawn(rand: () => number = Math.random): { x: number; y: number } {
  const s = WORLD.spawn;
  for (let i = 0; i < 50; i++) {
    const x = Math.round(s.x + rand() * s.w);
    const y = Math.round(s.y + rand() * s.h);
    if (WORLD.collision.canStand(x, y)) return { x, y };
  }
  return { x: px(36), y: px(26) };
}
