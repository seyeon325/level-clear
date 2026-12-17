/**
 * 픽셀 캐릭터 생성기 — 겨울 축제 마을의 주민 20종.
 * 모자·목도리·옷차림이 서로 달라 작은 화면에서도 실루엣으로 구별됩니다.
 *
 * 시트 구성 (16×26 프레임, 가로 6칸)
 *   0행 아래(정면) · 1행 위(뒷모습) · 2행 옆(왼쪽, 오른쪽은 좌우 반전)
 *     [대기, 눈깜빡, 걷기1~4]
 *   3행 표정(정면) [행복, 뜨거워, 노곤, 냠(입 벌림), 냠(오물), 노곤2]
 * 2차의 포즈·춤 등은 같은 방식으로 행을 추가하면 됩니다.
 */
import { LOOK_COUNT } from '../../../../shared/constants';
import { mix, PixelCanvas } from './pixel';
import { BRAND_PAL, KITS } from './brandData';

export const FRAME_W = 20;
/** 16칸으로 그린 사람을 20칸 프레임 가운데로 */
const PAD_X = 2;
export const FRAME_H = 26;
/** 스프라이트 원점 y (발바닥 위치 비율) */
export const ORIGIN_Y = 24 / FRAME_H;
/** 머리 꼭대기~발까지 대략 높이 (이름표 위치 계산용) */
export const HEAD_TOP = 19;
export const SHEET_COLS = 6;
export const DIR_ROWS = ['d', 'u', 's', 'e', 'p', 'q'] as const;
/** 포즈 행 p: [앉기(정면), 손흔들기A, 손흔들기B, 브이, 놀람, 엉덩방아] / q: [앉기(뒤), 앉기(옆)] */
export const POSE_FRAMES = { sit: 'p0', waveA: 'p1', waveB: 'p2', v: 'p3', surprised: 'p4', bump: 'p5', sitBack: 'q0', sitSide: 'q1', push: 'q2', pushB: 'q3' } as const;
export const EXPR_FRAMES = { happy: 0, hot: 1, relax: 2, chew: 3, chew2: 4, relax2: 5 } as const;

type HairStyle = 'short' | 'bob' | 'long' | 'messy' | 'slick';
type TopKind = 'sweater' | 'hoodie' | 'jacket' | 'duffle' | 'padding' | 'onesie' | 'overalls' | 'santa' | 'elf' | 'soldier' | 'robe' | 'gown' | 'box';
type Hat =
  | 'santa' | 'reindeer' | 'snowman' | 'elf' | 'ginger' | 'tree' | 'penguin' | 'bear' | 'shako' | 'halo' | 'gift' | 'pom' | 'earmuffs' | 'goggles' | 'ushanka' | 'gradcap' | 'bunny' | 'beret';
type Expr = 'normal' | 'blink' | 'happy' | 'hot' | 'relax' | 'chew' | 'chew2' | 'wow';
type Pose = 'none' | 'sit' | 'waveA' | 'waveB' | 'v' | 'surprised' | 'push';

export interface LookDef {
  name: string;
  skin: 0 | 1 | 2;
  hair: string;
  hairStyle: HairStyle;
  top: TopKind;
  topColor: string;
  topDark: string;
  inner?: string;
  accent?: string;
  pants: string;
  shoes: string;
  hat?: Hat;
  hatColor?: string;
  face?: 'glasses' | 'vr';
  back?: 'wings' | 'sack';
  backColor?: string;
  scarf?: string;
  beard?: boolean;
  hand?: string;
  /** 공식 캐릭터 번호 (메타버스 키트 원본 픽셀 사용) */
  kit?: number;
}

const look = (name: string, skin: 0 | 1 | 2, hair: string, hairStyle: HairStyle, top: TopKind, topColor: string, topDark: string, pants: string, shoes: string, o: Partial<LookDef> = {}): LookDef => ({ name, skin, hair, hairStyle, top, topColor, topDark, pants, shoes, ...o });

export const LOOKS: LookDef[] = [
  look('LV.1 SPROUT', 0, '#000000', 'short', 'hoodie', '#c6f53f', '#c6f53f', '#c6f53f', '#c6f53f', { kit: 0 }),
  look('LV.2 BEAT', 0, '#000000', 'short', 'hoodie', '#ff7ac6', '#ff7ac6', '#ff7ac6', '#ff7ac6', { kit: 1 }),
  look('LV.3 SIGNAL', 0, '#000000', 'short', 'hoodie', '#3c6bff', '#3c6bff', '#3c6bff', '#3c6bff', { kit: 2 }),
  look('LV.4 GRAD', 0, '#000000', 'short', 'hoodie', '#8a5cff', '#8a5cff', '#8a5cff', '#8a5cff', { kit: 3 }),
  look('산타', 0, '#f1ece2', 'short', 'santa', '#b5403a', '#86302d', '#b5403a', '#2b2a33', { hat: 'santa', hatColor: '#b5403a', beard: true, back: 'sack', backColor: '#8d7150', hand: '#e8dfcf' }),
  look('루돌프', 1, '#7d5a41', 'short', 'onesie', '#8d6546', '#694932', '#8d6546', '#3d2c22', { hat: 'reindeer', hatColor: '#8d6546', accent: '#d8bd97', scarf: '#3f6b52' }),
  look('눈사람', 0, '#eef3f6', 'short', 'onesie', '#e9eff4', '#b4c3d0', '#e9eff4', '#b4c3d0', { hat: 'snowman', hatColor: '#f4f7f9', accent: '#f7fafb', scarf: '#b5403a', hand: '#6b4b34' }),
  look('꼬마 요정', 0, '#c9793f', 'short', 'elf', '#4a7a57', '#34593f', '#a83f3a', '#34593f', { hat: 'elf', hatColor: '#4a7a57' }),
  look('진저쿠키', 1, '#b3743f', 'short', 'onesie', '#b3743f', '#8a5429', '#b3743f', '#8a5429', { hat: 'ginger', hatColor: '#b3743f', accent: '#b3743f', hand: '#b3743f' }),
  look('트리', 0, '#5b4136', 'short', 'onesie', '#3d6b50', '#2a4c39', '#3d6b50', '#6b4b34', { hat: 'tree', hatColor: '#3d6b50', accent: '#4c8062' }),
  look('펭귄', 0, '#2f3c52', 'short', 'onesie', '#34435c', '#232f43', '#34435c', '#d98e3a', { hat: 'penguin', hatColor: '#34435c', accent: '#eef2f4', scarf: '#d9a65d', hand: '#34435c' }),
  look('북극곰', 0, '#e6ebee', 'short', 'onesie', '#e2e8ec', '#afbcc7', '#e2e8ec', '#afbcc7', { hat: 'bear', hatColor: '#e9eef1', accent: '#f8fafb', scarf: '#4a6f95', hand: '#e2e8ec' }),
  look('호두까기 병정', 0, '#3b2c26', 'short', 'soldier', '#a83a38', '#7a2a2b', '#e8dfcf', '#24242c', { hat: 'shako', hatColor: '#24242c', accent: '#d9a65d', hand: '#f1ece2' }),
  look('천사', 0, '#dcb66c', 'long', 'robe', '#eee9de', '#c9bfae', '#eee9de', '#d9a65d', { hat: 'halo', hatColor: '#f2cf7a', back: 'wings', backColor: '#f7f9fa' }),
  look('선물 상자', 1, '#5a3d2e', 'bob', 'box', '#4a6f95', '#345170', '#4b5262', '#e8dfcf', { hat: 'gift', hatColor: '#4a6f95', accent: '#e3b457' }),
  look('눈토끼', 0, '#a8714c', 'short', 'onesie', '#eee8e4', '#c8bcb8', '#eee8e4', '#c8bcb8', { hat: 'bunny', hatColor: '#f4efeb', accent: '#faf7f4', scarf: '#c9737c' }),
  look('빨간 목도리', 0, '#3d302d', 'short', 'duffle', '#8a6b4c', '#664d36', '#39445a', '#5a3d2e', { accent: '#e8dfcf', scarf: '#b5403a' }),
  look('귀마개', 0, '#6b4632', 'bob', 'sweater', '#a94a45', '#7e3533', '#4c4a58', '#e8dfcf', { hat: 'earmuffs', hatColor: '#efe6d6', accent: '#efe6d6' }),
  look('방울 털모자', 1, '#2e2a33', 'messy', 'padding', '#d0a04f', '#a27835', '#39445a', '#e8dfcf', { hat: 'pom', hatColor: '#3f6b52' }),
  look('스노보더', 2, '#4b3a33', 'messy', 'jacket', '#3f7f86', '#2c5d64', '#34343f', '#d9a65d', { hat: 'goggles', hatColor: '#2f3542', inner: '#d9a65d' }),
  look('군밤 장수', 2, '#3a2f2c', 'short', 'duffle', '#46536b', '#323d51', '#5c5348', '#33291f', { hat: 'ushanka', hatColor: '#8a6848', accent: '#d9a65d' }),
  look('졸업생', 0, '#34292a', 'long', 'gown', '#2c3346', '#1f2433', '#2c3346', '#e8dfcf', { hat: 'gradcap', hatColor: '#3a435a', accent: '#d9a65d' }),
  look('VR 플레이어', 1, '#2e2a33', 'messy', 'hoodie', '#6d7686', '#4f5766', '#39404f', '#e8dfcf', { face: 'vr', accent: '#a8dcef' }),
  look('디자이너', 0, '#4a3630', 'bob', 'overalls', '#4d5a73', '#384257', '#4d5a73', '#8a5a3c', { hat: 'beret', hatColor: '#a83f3a', inner: '#e8dfcf', face: 'glasses', scarf: '#d9a65d' }),
];

/** 접속 화면에서 묶어 보여주는 순서 */
export const LOOK_GROUPS: { name: string; from: number; to: number }[] = [
  { name: '공식 캐릭터', from: 0, to: 4 },
  { name: '겨울 친구들', from: 4, to: 16 },
  { name: '사람', from: 16, to: 24 },
];
/** 플레이어 패스 카드에 인쇄된 캐릭터 (01 SPROUT · 02 BEAT · 03 SIGNAL · 04 GRAD 반복) */
export const passLook = (no: number) => (((no - 1) % 4) + 4) % 4;

if (LOOKS.length !== LOOK_COUNT) console.warn('캐릭터 수가 shared/constants.ts LOOK_COUNT 와 다릅니다.');

const SKINS = [
  { base: '#ffe1c8', dark: '#f3c3a3' },
  { base: '#f7cfab', dark: '#e6b28b' },
  { base: '#e9bb93', dark: '#d39f77' },
];

const OUTLINE = '#1d2430';
const EYE = '#3b2e44';
const BLUSH = '#ec9a8c';
const MOUTH = '#8a3a4a';

type DirKey = 'd' | 'u' | 's';

function paintFrame(pc: PixelCanvas, L: LookDef, dir: DirKey, frame: number, expr: Expr, pose: Pose = 'none') {
  const walk = pose !== 'none' ? -1 : frame >= 2 ? frame - 2 : -1;
  const sit = pose === 'sit';
  const bob = (walk === 0 || walk === 2 ? 1 : 0) + (sit ? 2 : 0);
  const armUpR = pose === 'waveA' || pose === 'waveB' || pose === 'v' || pose === 'surprised';
  const armUpL = pose === 'surprised';
  const skin = SKINS[L.skin];
  const hair = L.hair;
  const hairDark = mix(hair, '#2a1f30', 0.28);
  const hairLight = mix(hair, '#ffffff', 0.22);
  const top = L.topColor;
  const topDark = L.topDark;
  const topLight = mix(top, '#ffffff', 0.35);
  const pants = L.pants;
  const pantsDark = mix(pants, '#20182a', 0.25);
  const shoe = L.shoes;
  const hand = L.hand ?? skin.base;
  /** 사람 얼굴 대신 탈을 쓴 캐릭터 */
  const mask = L.hat === 'bear' || L.hat === 'ginger' || L.hat === 'snowman' || L.hat === 'penguin';
  const snout = L.hat === 'bear';

  const HY = 6 + bob; // 머리 시작
  const BY = 16 + bob; // 몸 시작
  const LY = 21; // 다리 시작
  const H = (x: number, r: number, c: string) => pc.set(x, HY + r, c);
  const headRow = (r: number): [number, number] | null =>
    r === 0 ? [4, 11] : r === 1 ? [3, 12] : r >= 2 && r <= 8 ? [2, 13] : r === 9 ? [3, 12] : null;
  const hairRow = (r: number, x0: number, x1: number, c = hair) => {
    const span = headRow(r);
    if (!span) return;
    for (let x = Math.max(x0, span[0]); x <= Math.min(x1, span[1]); x++) H(x, r, c);
  };

  // ---------------------------------------------------------- 등 뒤 (날개 · 선물 자루)
  if (L.back === 'wings' && dir !== 'u') {
    const c = L.backColor!;
    const cd = mix(c, '#7d8ea3', 0.4);
    const wing = (x: number, k: 1 | -1) => {
      pc.rect(k > 0 ? x : x - 2, BY - 1, 3, 4, c);
      pc.set(x + 2 * k, BY - 2, c);
      pc.set(x + k, BY + 3, cd);
      pc.set(x + 2 * k, BY + 2, cd);
    };
    if (dir === 'd') {
      wing(13, 1);
      wing(2, -1);
    } else wing(11, 1);
  }
  if (L.back === 'sack' && dir === 's') pc.ellipse(12.5, BY + 1.5, 2.6, 3.6, (dx, dy) => (dx + dy > 0.5 ? mix(L.backColor!, '#2a1f30', 0.3) : L.backColor!));

  // ---------------------------------------------------------- 다리
  if (sit) {
    if (dir === 's') {
      pc.rect(2, LY + 1, 7, 1, pants);
      pc.rect(1, LY + 1, 2, 2, shoe);
    } else {
      pc.rect(5, LY + 1, 6, 1, dir === 'u' ? pantsDark : pants);
      pc.rect(4, LY + 2, 3, 1, shoe);
      pc.rect(9, LY + 2, 3, 1, shoe);
    }
  } else if (dir === 's') {
    const stride = walk === 0 || walk === 2;
    const back = walk === 2 ? pants : pantsDark;
    const front = walk === 2 ? pantsDark : pants;
    if (stride) {
      pc.rect(9, LY, 2, 2, back);
      pc.rect(9, LY + 2, 2, 1, shoe);
      pc.rect(5, LY, 2, 2, front);
      pc.rect(4, LY + 2, 3, 1, shoe);
      pc.rect(7, LY, 2, 1, pants);
    } else {
      pc.rect(6, LY, 4, 2, pants);
      pc.vline(8, LY + 1, LY + 1, pantsDark);
      pc.rect(5, LY + 2, 5, 1, shoe);
    }
  } else {
    const liftL = walk === 0;
    const liftR = walk === 2;
    pc.rect(5, LY, 6, 1, pants);
    if (!liftL) pc.rect(5, LY + 1, 2, 1, pants);
    if (!liftR) pc.rect(9, LY + 1, 2, 1, pants);
    pc.rect(5, liftL ? LY + 1 : LY + 2, 2, 1, shoe);
    pc.rect(9, liftR ? LY + 1 : LY + 2, 2, 1, shoe);
  }
  // ---------------------------------------------------------- 몸통
  const bodyX0 = dir === 's' ? 5 : 4;
  const bodyX1 = dir === 's' ? 10 : 11;
  const longTop = L.top === 'robe' || L.top === 'gown' || L.top === 'duffle';
  const bodyRows = longTop && !sit ? 6 : 5;
  pc.rect(bodyX0, BY, bodyX1 - bodyX0 + 1, bodyRows, top);
  pc.vline(bodyX1, BY, BY + bodyRows - 1, topDark);
  pc.hline(bodyX0, bodyX1, BY + bodyRows - 1, topDark);

  const trim = '#f1ece2';
  if (dir === 'd') {
    switch (L.top) {
      case 'sweater':
        // 노르딕 무늬
        pc.hline(4, 11, BY + 1, L.accent!);
        for (let x = 4; x <= 11; x += 2) pc.set(x, BY + 2, L.accent!);
        pc.set(7, BY + 3, L.accent!);
        pc.set(8, BY + 3, L.accent!);
        pc.hline(5, 10, BY + 4, topDark);
        break;
      case 'hoodie':
        pc.hline(4, 11, BY, topDark);
        pc.set(6, BY + 1, trim);
        pc.set(9, BY + 1, trim);
        pc.set(6, BY + 2, trim);
        pc.hline(5, 10, BY + 3, topDark);
        break;
      case 'jacket':
        pc.hline(4, 11, BY, topDark);
        pc.vline(7, BY, BY + 4, topDark);
        pc.hline(4, 11, BY + 2, L.inner!);
        break;
      case 'duffle':
        pc.vline(8, BY, BY + bodyRows - 1, topDark);
        for (const r of [1, 3]) {
          pc.set(6, BY + r, L.accent!);
          pc.set(7, BY + r, '#4a3626');
          pc.set(9, BY + r, L.accent!);
        }
        break;
      case 'padding':
        for (const r of [1, 3]) pc.hline(4, 11, BY + r, topDark);
        pc.hline(4, 6, BY, topLight);
        pc.set(5, BY + 2, topLight);
        pc.vline(8, BY, BY + 4, topDark);
        break;
      case 'onesie':
        pc.rect(6, BY + 1, 4, 3, L.accent!);
        if (L.hat === 'snowman') {
          pc.set(7, BY + 2, '#39404f');
          pc.set(7, BY + 4, '#39404f');
        } else if (L.hat === 'ginger') {
          pc.set(7, BY + 1, '#f7f2e6');
          pc.set(7, BY + 3, '#c4534c');
          for (const x of [4, 6, 8, 10]) pc.set(x, BY + 4, '#f7f2e6');
        } else if (L.hat === 'tree') {
          pc.set(6, BY + 1, '#d9a65d');
          pc.set(9, BY + 2, '#c4534c');
          pc.set(6, BY + 4, '#bbcbd5');
          pc.hline(4, 11, BY, '#eef3f6');
        }
        break;
      case 'overalls':
        pc.rect(4, BY, 8, 2, L.inner!);
        pc.rect(5, BY + 1, 6, 4, top);
        pc.set(5, BY, top);
        pc.set(10, BY, top);
        pc.hline(6, 9, BY + 3, topDark);
        pc.set(6, BY + 2, trim);
        break;
      case 'santa':
        pc.vline(7, BY, BY + 4, trim);
        pc.vline(8, BY, BY + 4, '#c6ccd2');
        pc.hline(4, 11, BY + 3, '#24242c');
        pc.set(7, BY + 3, '#d9a65d');
        pc.set(8, BY + 3, '#d9a65d');
        pc.hline(4, 11, BY + 4, trim);
        break;
      case 'elf':
        for (const x of [4, 6, 8, 10]) pc.set(x, BY, '#c4534c');
        pc.hline(4, 11, BY + 3, '#5a3d2e');
        pc.set(7, BY + 3, '#d9a65d');
        pc.set(8, BY + 3, '#d9a65d');
        for (const x of [4, 7, 10]) pc.set(x, BY + 4, topDark);
        break;
      case 'soldier':
        pc.hline(4, 5, BY, L.accent!);
        pc.hline(10, 11, BY, L.accent!);
        pc.line(5, BY + 1, 8, BY + 4, trim);
        pc.line(10, BY + 1, 7, BY + 4, trim);
        pc.set(7, BY, L.accent!);
        pc.hline(4, 11, BY + 4, '#24242c');
        break;
      case 'robe':
        pc.set(7, BY, skin.base);
        pc.set(8, BY, skin.base);
        pc.hline(4, 11, BY + 3, '#d9a65d');
        pc.vline(6, BY + 4, BY + bodyRows - 1, topDark);
        pc.vline(9, BY + 4, BY + bodyRows - 1, topDark);
        break;
      case 'gown':
        pc.vline(6, BY, BY + 4, L.accent!);
        pc.vline(9, BY, BY + 4, L.accent!);
        pc.rect(7, BY, 2, 2, trim);
        pc.set(7, BY + 1, '#a83f3a');
        pc.vline(7, BY + 2, BY + bodyRows - 1, topDark);
        break;
      case 'box':
        pc.rect(7, BY, 2, 5, L.accent!);
        pc.hline(4, 11, BY + 2, L.accent!);
        pc.set(4, BY, topLight);
        break;
    }
  } else if (dir === 'u') {
    if (L.top === 'hoodie') {
      pc.rect(5, BY, 6, 2, topDark);
      pc.hline(6, 9, BY + 2, topDark);
    }
    if (L.top === 'sweater') pc.hline(4, 11, BY + 1, L.accent!);
    if (L.top === 'padding') for (const r of [1, 3]) pc.hline(4, 11, BY + r, topDark);
    if (L.top === 'overalls') {
      pc.rect(4, BY, 8, 1, L.inner!);
      pc.set(6, BY + 1, top);
      pc.set(9, BY + 1, top);
    }
    if (L.top === 'box') {
      pc.rect(7, BY, 2, 5, L.accent!);
      pc.hline(4, 11, BY + 2, L.accent!);
    }
    if (L.top === 'santa') pc.hline(4, 11, BY + 4, trim);
    if (L.top === 'gown') pc.rect(6, BY, 4, 3, L.accent!);
    if (L.hat === 'penguin' || L.hat === 'bunny' || L.hat === 'bear') pc.rect(7, BY + 3, 2, 2, L.hat === 'penguin' ? topDark : trim);
  } else {
    if (L.top === 'hoodie') pc.rect(9, BY, 2, 2, topDark);
    if (L.top === 'jacket') pc.hline(5, 10, BY + 2, L.inner!);
    if (L.top === 'sweater') pc.hline(5, 10, BY + 1, L.accent!);
    if (L.top === 'padding') for (const r of [1, 3]) pc.hline(5, 10, BY + r, topDark);
    if (L.top === 'overalls') pc.rect(5, BY, 6, 1, L.inner!);
    if (L.top === 'onesie') pc.rect(5, BY + 1, 1, 3, L.accent!);
    if (L.top === 'box') pc.hline(5, 10, BY + 2, L.accent!);
    if (L.top === 'santa') {
      pc.hline(5, 10, BY + 3, '#24242c');
      pc.hline(5, 10, BY + 4, trim);
    }
    if (L.top === 'soldier') pc.hline(5, 10, BY + 4, '#24242c');
    if (L.top === 'robe') pc.hline(5, 10, BY + 3, '#d9a65d');
    if (L.top === 'gown') pc.vline(5, BY, BY + 4, L.accent!);
  }
  // 뒷모습은 등에 멘 것이 몸 위로
  if (L.back === 'wings' && dir === 'u') {
    const c = L.backColor!;
    const cd = mix(c, '#7d8ea3', 0.4);
    for (const [x, k] of [[6, -1], [9, 1]]) for (let i = 0; i < 6; i++) pc.rect(x + i * k, BY - 1 + Math.max(0, i - 3), 1, 4 - Math.floor(i / 2), i % 2 ? cd : c);
  }
  if (L.back === 'sack' && dir === 'u') {
    pc.ellipse(8, BY + 1.6, 4.4, 4, (dx, dy) => (dx + dy > 0.5 ? mix(L.backColor!, '#2a1f30', 0.3) : L.backColor!));
    pc.hline(7, 8, BY - 1, '#d9a65d');
  }

  // ---------------------------------------------------------- 팔
  if (dir === 's') {
    const ax = walk === 0 ? 6 : walk === 2 ? 8 : 7;
    pc.rect(ax, BY + 1, 2, 3, topDark);
    pc.rect(ax, BY + 4, 2, 1, hand);
    pc.set(ax, BY + 1, top);
  } else {
    const aL = walk === 0 ? -1 : walk === 2 ? 1 : 0;
    const aR = -aL;
    if (pose === 'push') {
      // 두 팔을 앞으로 쭉 (그네 밀기)
      pc.rect(4, BY + 1, 1, 2, topDark);
      pc.rect(11, BY + 1, 1, 2, topDark);
      pc.rect(5, BY + 3, 2, 1, hand);
      pc.rect(9, BY + 3, 2, 1, hand);
    } else if (armUpL) {
      pc.rect(3, BY - 2, 1, 3, topDark);
      pc.set(2, BY - 3, hand);
      pc.set(3, BY - 3, hand);
    } else {
      pc.rect(3, BY + 1 + aL, 1, 2, topDark);
      pc.set(3, BY + 3 + aL, hand);
    }
    if (pose === 'push') {
      /* 위에서 그림 */
    } else if (armUpR) {
      if (pose === 'waveB') {
        pc.rect(12, BY - 1, 1, 2, topDark);
        pc.set(13, BY - 2, topDark);
        pc.set(13, BY - 3, hand);
        pc.set(14, BY - 4, hand);
      } else {
        pc.rect(12, BY - 2, 1, 3, topDark);
        pc.set(12, BY - 3, hand);
        pc.set(13, BY - 3, hand);
        if (pose === 'v') {
          pc.set(12, BY - 5, hand);
          pc.set(12, BY - 4, hand);
          pc.set(14, BY - 5, hand);
          pc.set(13, BY - 4, hand);
        }
      }
    } else {
      pc.rect(12, BY + 1 + aR, 1, 2, topDark);
      pc.set(12, BY + 3 + aR, hand);
    }
  }

  // ---------------------------------------------------------- 머리
  const headBase = mask ? L.hatColor! : skin.base;
  for (let r = 0; r <= 9; r++) {
    const span = headRow(r)!;
    for (let x = span[0]; x <= span[1]; x++) H(x, r, headBase);
  }
  if (!mask) for (let x = 4; x <= 11; x++) H(x, 9, skin.dark);

  // 긴 머리: 어깨 위로 내려오는 부분
  if (L.hairStyle === 'long' && !mask) {
    if (dir === 'd') {
      for (let y = BY; y <= BY + 2; y++) {
        pc.set(2, y, hairDark);
        pc.set(3, y, hair);
        pc.set(12, y, hair);
        pc.set(13, y, hairDark);
      }
    } else if (dir === 'u') {
      pc.rect(4, BY, 8, 3, hair);
      pc.hline(4, 11, BY + 2, hairDark);
    } else {
      pc.rect(9, BY, 4, 3, hair);
      pc.vline(12, BY, BY + 2, hairDark);
    }
  }

  // ---------------------------------------------------------- 머리카락
  const style = L.hairStyle;
  const long = style === 'bob' || style === 'long';
  if (!mask) {
    if (dir === 'u') {
      const last = long ? 9 : 8;
      for (let r = 0; r <= last; r++) hairRow(r, 0, 15, r >= 7 ? hairDark : hair);
      hairRow(0, 5, 8, hairLight);
      hairRow(1, 6, 7, hairLight);
    } else if (dir === 'd') {
      hairRow(0, 0, 15);
      hairRow(1, 0, 15);
      hairRow(2, 0, 15);
      hairRow(0, 6, 9, hairLight);
      hairRow(1, 5, 7, hairLight);
      if (long) {
        hairRow(3, 2, 13);
        hairRow(3, 7, 7, skin.base);
        H(4, 4, hair);
        H(10, 4, hair);
        for (let r = 4; r <= 8; r++) {
          H(2, r, hair);
          H(3, r, r >= 6 ? hairDark : hair);
          H(13, r, hair);
          H(12, r, r >= 6 ? hairDark : hair);
        }
        H(3, 9, hairDark);
        H(12, 9, hairDark);
      } else if (style === 'slick') {
        hairRow(3, 2, 4);
        hairRow(3, 10, 13);
        H(2, 4, hair);
        H(13, 4, hair);
        hairRow(1, 4, 8, hairLight);
      } else if (style === 'messy') {
        hairRow(3, 2, 4);
        hairRow(3, 6, 7);
        hairRow(3, 9, 13);
        H(2, 4, hair);
        H(3, 4, hair);
        H(12, 4, hair);
        H(13, 4, hair);
        H(2, 5, hairDark);
      } else {
        hairRow(3, 2, 5);
        hairRow(3, 8, 13);
        H(2, 4, hair);
        H(3, 4, hair);
        H(12, 4, hair);
        H(13, 4, hair);
        H(2, 5, hairDark);
        H(13, 5, hairDark);
      }
    } else {
      hairRow(0, 0, 15);
      hairRow(1, 0, 15);
      hairRow(2, 0, 15);
      hairRow(0, 5, 8, hairLight);
      hairRow(1, 4, 6, hairLight);
      const backTo = long ? 8 : 6;
      for (let r = 3; r <= backTo; r++) hairRow(r, long ? 7 : 8, 15, r >= 6 ? hairDark : hair);
      if (style !== 'slick') hairRow(3, 2, 4);
      if (long) H(13, 9, hairDark);
      else {
        H(8, 5, skin.dark);
        H(8, 6, skin.dark);
      }
    }
    if (style === 'messy') {
      // 삐죽 솟은 머리
      for (const x of dir === 's' ? [5, 8, 11] : [4, 7, 10]) H(x, -1, hair);
      H(dir === 's' ? 12 : 11, 0, hair);
    }
  }

  // ---------------------------------------------------------- 얼굴
  const eyeR = mask ? 4 : 5;
  const eL = mask ? 4 : 5;
  const eR = mask ? 11 : 10;
  if (dir === 'd') {
    if (snout) {
      pc.ellipse(8, HY + 7, 2.8, 2, L.accent!);
      H(7, 6, '#39404f');
      H(8, 6, '#39404f');
    }
    if (L.hat === 'penguin') {
      // 하얀 얼굴과 부리
      for (let r = 3; r <= 8; r++) for (let x = r === 3 ? 4 : 3; x <= (r === 3 ? 11 : 12); x++) if (!(r === 3 && (x === 7 || x === 8))) H(x, r, '#f1f4f5');
    }
    const showEyes = L.face !== 'vr';
    if (showEyes) {
      switch (expr) {
        case 'normal':
          H(eL, eyeR, EYE);
          H(eL, eyeR + 1, EYE);
          H(eR, eyeR, EYE);
          H(eR, eyeR + 1, EYE);
          break;
        case 'blink':
        case 'chew2':
          H(eL - 1, eyeR + 1, EYE);
          H(eL, eyeR + 1, EYE);
          H(eR, eyeR + 1, EYE);
          H(eR + 1, eyeR + 1, EYE);
          break;
        case 'happy':
        case 'chew':
          for (const cx of [eL, eR]) {
            H(cx - 1, eyeR + 1, EYE);
            H(cx, eyeR, EYE);
            H(cx + 1, eyeR + 1, EYE);
          }
          break;
        case 'hot':
          H(eL - 1, eyeR - 1, EYE);
          H(eL, eyeR, EYE);
          H(eL - 1, eyeR + 1, EYE);
          H(eR + 1, eyeR - 1, EYE);
          H(eR, eyeR, EYE);
          H(eR + 1, eyeR + 1, EYE);
          break;
        case 'wow':
          for (const cx of [eL, eR]) {
            H(cx, eyeR - 1, EYE);
            H(cx, eyeR, EYE);
            H(cx, eyeR + 1, EYE);
          }
          break;
        case 'relax':
          for (const cx of [eL, eR]) {
            H(cx - 1, eyeR, EYE);
            H(cx, eyeR + 1, EYE);
            H(cx + 1, eyeR, EYE);
          }
          break;
      }
    }
    // 볼
    if (!snout) {
      const bl = expr === 'hot' ? '#ff6b6b' : BLUSH;
      H(4, 7, bl);
      H(11, 7, bl);
      if (expr === 'hot' || expr === 'relax' || expr === 'chew2') {
        H(3, 7, bl);
        H(12, 7, bl);
      }
    }
    // 입
    const my = mask ? 7 : 8;
    if (expr === 'wow') {
      H(7, my, MOUTH);
      H(8, my, MOUTH);
      H(7, my + 1 > 9 ? my : my - 1, MOUTH);
      H(8, my + 1 > 9 ? my : my - 1, MOUTH);
    } else if (expr === 'happy' || expr === 'hot' || expr === 'chew') {
      H(7, my, MOUTH);
      H(8, my, MOUTH);
      if (expr !== 'happy') H(7, my - 1, MOUTH);
      if (expr === 'chew') H(8, my - 1, MOUTH);
    } else if (expr === 'relax' || expr === 'chew2') {
      H(7, my, mix(MOUTH, '#ffffff', 0.35));
      H(8, my, mix(MOUTH, '#ffffff', 0.35));
    }
    // 탈·수염은 표정 위에
    if (L.hat === 'penguin') {
      H(7, 7, '#e09a3e');
      H(8, 7, '#e09a3e');
      H(7, 8, '#b87428');
      H(8, 8, '#b87428');
    }
    if (L.hat === 'snowman') {
      H(7, 7, '#e0853a');
      H(8, 7, '#e0853a');
      H(9, 7, '#b8642a');
      for (const x of [5, 10]) H(x, 8, '#39404f');
      for (const x of [6, 7, 8, 9]) H(x, 9, '#39404f');
      H(7, 8, hairLight);
      H(8, 8, hairLight);
    }
    if (L.hat === 'ginger') {
      for (let x = 3; x <= 12; x++) H(x, x % 2 ? 1 : 2, '#f7f2e6');
      for (const [x, r] of [[6, 7], [7, 8], [8, 8], [9, 7]]) H(x, r, '#f7f2e6');
    }
    if (L.hat === 'reindeer') {
      H(7, 7, '#c9463f');
      H(8, 7, '#c9463f');
      H(7, 6, '#e88a80');
      H(8, 6, '#c9463f');
    }
    if (L.beard) {
      for (let x = 3; x <= 12; x++) for (let r = 7; r <= 9; r++) if (!(r === 7 && x > 5 && x < 10)) H(x, r, r === 9 ? '#cfd3d6' : '#f1ece2');
      H(7, 8, MOUTH);
      H(8, 8, MOUTH);
      pc.hline(5, 10, BY, '#f1ece2');
      pc.hline(6, 9, BY + 1, '#cfd3d6');
    }
  } else if (dir === 's') {
    if (mask) {
      if (snout) {
        pc.ellipse(4, HY + 7, 2.2, 1.8, L.accent!);
        H(2, 6, '#39404f');
      }
      if (L.hat === 'penguin') {
        for (let r = 3; r <= 8; r++) for (let x = 2; x <= 6; x++) H(x, r, '#f1f4f5');
        pc.rect(1, HY + 6, 2, 1, '#e09a3e');
        pc.rect(1, HY + 7, 2, 1, '#b87428');
      }
      if (L.hat === 'snowman') {
        pc.rect(0, HY + 6, 3, 1, '#e0853a');
        H(3, 8, '#39404f');
      }
      if (L.hat === 'ginger') for (let x = 3; x <= 12; x++) H(x, x % 2 ? 1 : 2, '#f7f2e6');
      H(4, 4, EYE);
      H(4, 5, EYE);
    } else if (L.face !== 'vr') {
      if (expr === 'blink') {
        H(3, 6, EYE);
        H(4, 6, EYE);
      } else {
        H(4, 5, EYE);
        H(4, 6, EYE);
      }
      H(5, 7, BLUSH);
      if (L.hat === 'reindeer') pc.rect(1, HY + 6, 2, 2, '#c9463f');
      if (L.beard) {
        for (let r = 7; r <= 9; r++) for (let x = 2; x <= 8; x++) H(x, r, r === 9 ? '#cfd3d6' : '#f1ece2');
        pc.rect(4, BY, 4, 1, '#f1ece2');
      }
    }
  }

  // ---------------------------------------------------------- 얼굴 소품
  if (L.face === 'glasses' && dir !== 'u') {
    const G = '#5b4f6e';
    if (dir === 'd') {
      for (const x0 of [4, 9]) {
        for (let x = x0; x <= x0 + 2; x++) {
          H(x, 4, G);
          H(x, 7, G);
        }
        H(x0, 5, G);
        H(x0, 6, G);
        H(x0 + 2, 5, G);
        H(x0 + 2, 6, G);
      }
      H(7, 5, G);
      H(8, 5, G);
      H(6, 5, '#ffffff');
      H(11, 5, '#ffffff');
    } else {
      for (let x = 3; x <= 5; x++) {
        H(x, 4, G);
        H(x, 7, G);
      }
      H(3, 5, G);
      H(3, 6, G);
      H(5, 5, G);
      H(5, 6, G);
      H(6, 5, G);
      H(7, 5, G);
    }
  }
  if (L.face === 'vr') {
    const S = '#eceff1';
    if (dir === 'd') {
      pc.rect(2, HY + 3, 12, 5, S);
      pc.hline(2, 13, HY + 7, '#aab4bf');
      pc.rect(4, HY + 4, 8, 2, '#2b3446');
      pc.hline(5, 7, HY + 4, L.accent!);
      H(8, 5, '#5f87a8');
    } else if (dir === 's') {
      pc.rect(1, HY + 3, 5, 5, S);
      pc.vline(1, HY + 4, HY + 6, '#2b3446');
      pc.hline(1, 5, HY + 7, '#aab4bf');
      pc.rect(6, HY + 4, 8, 2, '#39404f');
    } else pc.rect(2, HY + 4, 12, 2, '#39404f');
  }

  // ---------------------------------------------------------- 모자
  const hc = L.hatColor ?? '#ffffff';
  const hcD = mix(hc, '#2a1f30', 0.22);
  const hcL = mix(hc, '#ffffff', 0.3);
  // 목도리: 턱 밑을 한 바퀴 두르고 끝자락이 늘어짐
  if (L.scarf) {
    const c = L.scarf;
    const cd = mix(c, '#2a1f30', 0.3);
    const cl = mix(c, '#ffffff', 0.25);
    const x0 = dir === 's' ? 4 : 3;
    const x1 = dir === 's' ? 11 : 12;
    for (let x = x0; x <= x1; x++) {
      pc.set(x, BY - 1, x % 3 === 0 ? cl : c);
      pc.set(x, BY, cd);
    }
    if (dir === 'd') {
      pc.rect(9, BY + 1, 2, 3, c);
      pc.set(9, BY + 2, cl);
      pc.set(10, BY + 3, cd);
    } else if (dir === 's') {
      pc.rect(11, BY + 1, 2, 2, c);
      pc.set(12, BY + 2, cd);
    } else pc.rect(5, BY + 1, 2, 3, c);
  }
  const cap = (from: number, to: number, fn?: (x: number, r: number) => string) => {
    for (let r = from; r <= to; r++) {
      const [a, b] = r <= -1 ? [4, 11] : r === 0 ? [3, 12] : [2, 13];
      for (let x = a; x <= b; x++) H(x, r, fn ? fn(x, r) : x < 6 ? hcL : x > 11 ? hcD : hc);
    }
  };
  const brim = (r: number, c: string, d2: string) => {
    for (let x = 1; x <= 14; x++) H(x, r, x > 11 ? d2 : c);
  };
  /** 얼굴만 남기고 머리 전체를 감싸는 후드 */
  const hood = () => {
    for (let r = -1; r <= 9; r++) {
      const span = headRow(r) ?? [4, 11];
      for (let x = span[0]; x <= span[1]; x++) {
        const inFace = dir === 'd' && r >= 3 && r <= 8 && x >= 4 && x <= 11;
        const inSide = dir === 's' && r >= 3 && r <= 8 && x >= 2 && x <= 6;
        if (!inFace && !inSide) H(x, r, r <= 0 ? hcL : x >= 12 ? hcD : hc);
      }
    }
    if (dir === 'd') {
      hairRow(3, 5, 10);
      H(6, 4, hair);
      H(9, 4, hair);
    }
  };
  switch (L.hat) {
    case 'santa':
    case 'elf': {
      const isSanta = L.hat === 'santa';
      const W1 = isSanta ? '#f1ece2' : '#c4534c';
      const W2 = isSanta ? '#c6ccd2' : '#8f3835';
      const ball = isSanta ? '#f1ece2' : '#e3b457';
      cap(-1, 1);
      // 뒤로 접힌 고깔
      for (let x = 5; x <= 11; x++) H(x, -2, x < 7 ? hcL : hc);
      for (let x = 7; x <= 12; x++) H(x, -3, hc);
      for (let x = 10; x <= 13; x++) H(x, -4, x > 11 ? hcD : hc);
      H(13, -3, hcD);
      pc.rect(13, HY - 2, 2, 2, ball);
      H(14, -1, W2);
      brim(2, W1, W2);
      if (isSanta) brim(3, W2, W2);
      else if (dir === 'd') {
        // 뾰족 귀
        H(1, 5, skin.base);
        H(0, 4, skin.base);
        H(14, 5, skin.base);
        H(15, 4, skin.base);
      } else if (dir === 's') {
        H(9, 5, skin.base);
        H(10, 4, skin.base);
        H(11, 3, skin.base);
      }
      break;
    }
    case 'reindeer': {
      hood();
      const A = '#c9a57c';
      const AD = '#94724f';
      const horn = (x: number, k: 1 | -1) => {
        pc.vline(x, HY - 5, HY - 2, A);
        H(x + k, -4, A);
        H(x + 2 * k, -5, A);
        H(x + k, -2, AD);
      };
      if (dir === 's') {
        horn(6, -1);
        horn(10, 1);
      } else {
        horn(4, -1);
        horn(11, 1);
        H(1, 1, hc);
        H(1, 2, hcD);
        H(14, 1, hc);
        H(14, 2, hcD);
      }
      break;
    }
    case 'snowman': {
      const B = '#2c313d';
      const BL = '#4a5263';
      pc.rect(4, HY - 5, 8, 5, B);
      pc.vline(4, HY - 5, HY - 1, BL);
      pc.vline(5, HY - 5, HY - 3, BL);
      pc.hline(4, 11, HY - 2, '#b5403a');
      pc.hline(2, 13, HY, B);
      for (let r = 2; r <= 8; r++) H(13, r, '#c3d0da');
      break;
    }
    case 'ginger':
      H(13, 5, hcD);
      H(13, 6, hcD);
      H(4, 0, hcL);
      H(5, 0, hcL);
      if (dir === 'u') for (let x = 4; x <= 11; x += 2) H(x, 8, '#f7f2e6');
      break;
    case 'tree': {
      hood();
      // 세 단 나무 + 별
      for (const [r, a, b] of [[-1, 2, 13], [-2, 4, 11], [-3, 5, 10], [-4, 6, 9]] as const) for (let x = a; x <= b; x++) H(x, r, x < 7 ? hcL : x > 10 ? hcD : hc);
      H(3, -1, '#eef3f6');
      H(5, -2, '#eef3f6');
      H(6, -3, '#eef3f6');
      H(10, -1, '#c4534c');
      H(8, -2, '#e3b457');
      H(7, -6, '#f2cf7a');
      H(8, -6, '#f2cf7a');
      for (let x = 6; x <= 9; x++) H(x, -5, '#f2cf7a');
      H(4, 1, '#bbcbd5');
      H(11, 2, '#e3b457');
      break;
    }
    case 'penguin':
      H(5, 0, hcL);
      H(6, 0, hcL);
      H(8, -1, hc);
      H(9, -2, hc);
      break;
    case 'bear': {
      const earsX = dir === 's' ? [6, 10] : [3.5, 12.5];
      for (const ex of earsX) {
        pc.circle(ex, HY + 0.5, 2.2, hc);
        pc.set(Math.floor(ex), HY, '#b4a3a3');
      }
      for (let r = 2; r <= 8; r++) H(13, r, hcD);
      if (dir === 'u') for (let x = 4; x <= 11; x++) H(x, 8, hcD);
      break;
    }
    case 'shako': {
      pc.rect(3, HY - 6, 10, 8, hc);
      pc.vline(3, HY - 6, HY + 1, hcL);
      pc.vline(4, HY - 6, HY + 1, hcL);
      pc.hline(3, 12, HY - 6, L.accent!);
      pc.hline(3, 12, HY + 1, L.accent!);
      pc.hline(2, 13, HY + 2, '#15151b');
      if (dir !== 'u') pc.rect(dir === 's' ? 4 : 7, HY - 4, 2, 3, L.accent!);
      // 콧수염
      if (dir === 'd') for (const x of [5, 6, 7, 8, 9, 10]) H(x, 7, hair);
      break;
    }
    case 'halo':
      pc.hline(5, 10, HY - 5, hc);
      pc.hline(5, 10, HY - 3, hcD);
      H(4, -4, hc);
      H(11, -4, hcD);
      break;
    case 'gift': {
      const R2 = L.accent!;
      const RD = mix(R2, '#2a1f30', 0.3);
      pc.rect(2, HY - 1, 12, 4, hc);
      pc.rect(1, HY - 2, 14, 2, hcL);
      pc.hline(2, 13, HY + 2, hcD);
      pc.rect(7, HY - 2, 2, 5, R2);
      pc.rect(4, HY - 5, 3, 3, R2);
      pc.rect(9, HY - 5, 3, 3, R2);
      H(5, -4, RD);
      H(10, -4, RD);
      pc.rect(7, HY - 4, 2, 2, RD);
      break;
    }
    case 'pom':
    case 'goggles': {
      const pom = L.hat === 'pom';
      cap(-1, 2, (x) => (pom ? (x % 2 ? hc : hcD) : x < 6 ? hcL : hc));
      for (let x = 2; x <= 13; x++) H(x, 3, pom ? '#e8dfcf' : hcD);
      if (pom) {
        for (let x = 2; x <= 13; x++) H(x, 1, '#e8dfcf');
        pc.circle(8, HY - 3, 2.2, (dx, dy) => (dx + dy > 0.5 ? '#c4bba9' : '#f1ece2'));
      } else if (dir === 'd') {
        pc.rect(3, HY, 10, 3, '#d9a65d');
        pc.rect(4, HY, 8, 2, '#4f8fa8');
        pc.hline(5, 7, HY, '#bfe3ee');
      } else if (dir === 's') {
        pc.rect(2, HY, 4, 3, '#d9a65d');
        pc.rect(2, HY, 3, 2, '#4f8fa8');
        pc.hline(6, 12, HY + 1, '#d9a65d');
      } else pc.hline(2, 13, HY + 1, '#d9a65d');
      break;
    }
    case 'earmuffs': {
      pc.hline(4, 11, HY - 1, '#a94a45');
      H(3, 0, '#a94a45');
      H(12, 0, '#a94a45');
      const pad = (x: number) => pc.ellipse(x, HY + 5, 2, 2.6, (dx, dy) => (dx + dy > 0.5 ? mix(hc, '#7d7266', 0.35) : hc));
      if (dir === 's') pad(9);
      else {
        pad(2);
        pad(14);
      }
      break;
    }
    case 'ushanka': {
      cap(-2, 0);
      const F = '#d8c5a6';
      const FD = '#b09a78';
      const fur = (x: number, r: number) => H(x, r, (x * 3 + r * 5) % 7 < 2 ? FD : F);
      for (let x = 1; x <= 14; x++) for (let r = 1; r <= 3; r++) fur(x, r);
      const flap = (x: number) => {
        for (let r = 4; r <= 8; r++) for (let i = 0; i < 2; i++) fur(x + i, r);
      };
      if (dir === 'd') {
        flap(1);
        flap(13);
        pc.rect(7, HY + 1, 2, 2, '#b5403a');
      } else if (dir === 's') {
        flap(8);
        flap(9);
      } else for (let x = 2; x <= 13; x++) for (let r = 4; r <= 6; r++) fur(x, r);
      break;
    }
    case 'gradcap': {
      cap(-1, 1);
      // 사각 판과 술
      [4, 8, 8, 4].forEach((w, r) => pc.hline(8 - w, 7 + w, HY - 4 + r, r === 0 ? hcL : r === 3 ? hcD : hc));
      const tx = dir === 's' ? 2 : 14;
      pc.hline(Math.min(8, tx), Math.max(8, tx), HY - 2, L.accent!);
      pc.vline(tx, HY - 1, HY + 3, L.accent!);
      H(tx, 4, mix(L.accent!, '#2a1f30', 0.3));
      break;
    }
    case 'bunny': {
      // 후드 테두리
      for (let r = -1; r <= 9; r++) {
        const span = headRow(r) ?? (r === -1 ? [4, 11] : null);
        if (!span) continue;
        for (let x = span[0]; x <= span[1]; x++) {
          const inFace = dir === 'd' && r >= 3 && r <= 8 && x >= 4 && x <= 11;
          const inSide = dir === 's' && r >= 3 && r <= 8 && x >= 2 && x <= 6;
          if (!inFace && !inSide) H(x, r, r <= 0 ? hcL : hc);
        }
      }
      if (dir === 'd') {
        hairRow(3, 5, 10);
        H(6, 4, hair);
        H(9, 4, hair);
      }
      // 긴 귀
      const ear = (x0: number, tilt: number) => {
        for (let r = -6; r <= -1; r++) {
          const ox = r <= -5 ? tilt : 0;
          H(x0 + ox, r, hc);
          H(x0 + 1 + ox, r, r >= -5 && r <= -2 ? '#ffb1c2' : hc);
          H(x0 + 2 + ox, r, hcD);
        }
      };
      if (dir === 's') {
        ear(8, 1);
        ear(5, 0);
      } else {
        ear(3, -1);
        ear(10, 1);
      }
      break;
    }
    case 'beret': {
      const tilt = dir === 's' ? -1 : 1;
      for (let r = -2; r <= 1; r++) {
        const a = r === -2 ? 5 : 2;
        const b = r === -2 ? 11 : 13 + (r >= -1 && r <= 0 ? tilt : 0);
        for (let x = Math.max(1, a + (r === 1 ? 1 : 0)); x <= Math.min(14, b); x++) H(x, r, r === 1 ? hcD : r === -2 ? hcL : hc);
      }
      H(8, -3, hcD);
      break;
    }
  }
}

function makeFrame(L: LookDef, dir: DirKey, frame: number, expr: Expr, pose: Pose = 'none'): PixelCanvas {
  if (L.kit !== undefined) return kitPose(L.kit, dir, frame, expr, pose);
  const body = new PixelCanvas(16, FRAME_H);
  paintFrame(body, L, dir, frame, expr, pose);
  const pc = new PixelCanvas(FRAME_W, FRAME_H);
  pc.blit(body, PAD_X, 0);
  pc.outline(OUTLINE);
  return pc;
}

/** 공식 캐릭터 원본 프레임(24×24)을 게임 프레임(20×26, 발끝 24)에 맞춰 놓음 */
export function kitFrame(kit: number, anim: string, i: number): PixelCanvas {
  const list = KITS[kit][anim];
  const pc = new PixelCanvas(FRAME_W, FRAME_H);
  let at = 0;
  for (const [, ch, n] of list[i % list.length].matchAll(/([A-Z.])(\d*)/g)) {
    const len = n ? Number(n) : 1;
    if (ch !== '.') for (let k = at; k < at + len; k++) pc.set((k % 24) - 2, Math.floor(k / 24) + 2, BRAND_PAL[ch.charCodeAt(0) - 65]);
    at += len;
  }
  return pc;
}
function kitPose(kit: number, dir: DirKey, frame: number, expr: Expr, pose: Pose): PixelCanvas {
  const side = dir === 'd' ? 'front' : dir === 'u' ? 'back' : 'left';
  switch (pose) {
    case 'sit':
      return kitFrame(kit, expr === 'hot' ? 'cheer' : `${side}_idle`, expr === 'hot' ? 0 : 1);
    case 'waveA':
    case 'push':
      return kitFrame(kit, 'cheer', pose === 'push' ? frame : 0);
    case 'waveB':
      return kitFrame(kit, 'cheer', 1);
    case 'v':
      return kitFrame(kit, 'emote', 4);
    case 'surprised':
      return kitFrame(kit, 'emote', 1);
  }
  if (frame >= 2) return kitFrame(kit, `${side}_walk`, frame - 2);
  if (expr === 'blink') return kitFrame(kit, `${side}_idle`, dir === 'd' ? 2 : 1);
  if (expr === 'normal') return kitFrame(kit, `${side}_idle`, 0);
  if (expr === 'chew' || expr === 'chew2') return kitFrame(kit, 'front_idle', expr === 'chew' ? 0 : 1);
  return kitFrame(kit, 'emote', expr === 'happy' ? 0 : expr === 'wow' ? 1 : expr === 'hot' ? 2 : 3);
}

const sheetCache = new Map<string, HTMLCanvasElement>();

export function characterKey(look: number) {
  return `char-v4-${look}`;
}

/** 캐릭터 스프라이트 시트(캔버스) 생성 — 결과는 캐시됩니다 */
export function buildCharacterSheet(lookIdx: number): HTMLCanvasElement {
  const look = LOOKS[lookIdx] ? lookIdx : 0;
  const key = characterKey(look);
  const hit = sheetCache.get(key);
  if (hit) return hit;
  const L = LOOKS[look];
  const sheet = new PixelCanvas(FRAME_W * SHEET_COLS, FRAME_H * DIR_ROWS.length);
  (['d', 'u', 's'] as const).forEach((dir, row) => {
    for (let f = 0; f < SHEET_COLS; f++) sheet.blit(makeFrame(L, dir, f, f === 1 ? 'blink' : 'normal'), f * FRAME_W, row * FRAME_H);
  });
  const exprs: Expr[] = ['happy', 'hot', 'relax', 'chew', 'chew2', 'relax'];
  exprs.forEach((e, f) => sheet.blit(makeFrame(L, 'd', f === 5 ? 3 : 0, e), f * FRAME_W, 3 * FRAME_H));
  const poses: [Pose, Expr][] = [
    ['sit', 'normal'],
    ['waveA', 'happy'],
    ['waveB', 'happy'],
    ['v', 'happy'],
    ['surprised', 'wow'],
    ['sit', 'hot'],
  ];
  poses.forEach(([p, e], f) => sheet.blit(makeFrame(L, 'd', 0, e, p), f * FRAME_W, 4 * FRAME_H));
  sheet.blit(makeFrame(L, 'u', 0, 'normal', 'sit'), 0, 5 * FRAME_H);
  sheet.blit(makeFrame(L, 's', 0, 'normal', 'sit'), FRAME_W, 5 * FRAME_H);
  sheet.blit(makeFrame(L, 'd', 0, 'happy', 'push'), 2 * FRAME_W, 5 * FRAME_H);
  sheet.blit(makeFrame(L, 'd', 1, 'happy', 'push'), 3 * FRAME_W, 5 * FRAME_H);
  const canvas = sheet.flush();
  sheetCache.set(key, canvas);
  return canvas;
}
