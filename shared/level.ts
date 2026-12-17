/**
 * LEVEL CLEAR! 행사 공용 정의 (클라이언트·서버)
 *  - 플레이어 패스·코인·활동 포인트, 게임 방, 축하 메시지, Q&A, VR, 경품 추첨, 엔딩
 */
import type { FoodId, Grade } from './protocol';

// ------------------------------------------------------------------ 게임

export const GAME_IDS = ['mafia', 'gift', 'snow', 'territory', 'liar', 'dodge', 'omok', 'four', 'pairs', 'rps'] as const;
export type GameId = (typeof GAME_IDS)[number];
/** 더는 열지 않는 게임 — 이미 받은 활동 인증이 사라지지 않도록 이름만 남김 */
export const OLD_GAMES = { hide: '숨바꼭질', dig: '발굴 작업실' } as const;
/** 보드게임 룸에서 여는 게임 */
export const BOARD_GAMES: GameId[] = ['liar', 'omok', 'four', 'pairs'];

export interface GameDef {
  id: GameId;
  name: string;
  en: string;
  min: number;
  max: number;
  time: string;
  /** 힐링 게임: 혼자서도 시작, 진행 중 입장 가능, 작업량 달성으로 인증 */
  healing: boolean;
  desc: string;
  how: string[];
}

/** 게임 목록의 묶음 */
export const GAME_GROUPS: { name: string; desc: string; games: GameId[] }[] = [
  { name: '메인 추천', desc: '짧고 다 같이 하기 좋아요', games: ['territory', 'dodge'] },
  { name: '협력 · 힐링', desc: '혼자서도, 친구와도 좋아요', games: ['gift', 'snow'] },
  { name: '소셜', desc: '이야기하면서 즐겨요', games: ['mafia', 'liar'] },
  { name: '가벼운 보드게임', desc: '두 명이면 바로', games: ['rps', 'omok', 'four', 'pairs'] },
];
export const GAMES: GameDef[] = [
  {
    id: 'mafia', name: '모닥불 마피아', en: 'CAMPFIRE MAFIA', min: 6, max: 12, time: '6~12분', healing: false,
    desc: '모닥불에 둘러앉아 마피아를 찾아내는 정통 마피아 게임',
    how: ['밤에는 직업마다 다른 능력을 써요. 직업은 11가지, 매 판 구성이 달라져요.', '낮에는 이야기하고 투표로 의심되는 사람을 지목해요.', '마피아를 모두 찾으면 시민 승리, 마피아 편의 수가 나머지와 같아지면 마피아 승리. 광대는 처형당하면 혼자 승리!'],
  },
  {
    id: 'gift', name: '선물 포장 공방', en: 'GIFT WORKSHOP', min: 1, max: 4, time: '2분', healing: false,
    desc: '산타의 주문서대로 함께 포장하는 1~4인 협력 게임',
    how: ['주문서에 적힌 순서대로 선물 → 포장지 → 장식을 올려요.', '재료는 사람마다 나눠 가져요. 내게 없는 재료는 친구가! 말로 알려주세요.', '틀리지 않고 이어가면 콤보 점수가 올라가요. 중간에 루돌프가 재료를 섞어요.', '산타의 큰 선물이 오면 다 같이 ‘영차!’를 눌러 리본을 당겨요.'],
  },
  {
    id: 'snow', name: '눈 치우기', en: 'SNOW CLEAR', min: 1, max: 12, time: '자유', healing: true,
    desc: '같이 삽질하며 수다 떠는 힐링 협동 게임',
    how: ['이동하면서 삽질 버튼을 누르면 앞쪽 눈이 치워져요.', '제설기를 주우면 잠깐 동안 넓게 밀어요. 가끔 눈보라가 불면 눈이 조금 다시 쌓여요.', '눈 속 물건을 넷 모을 때마다 눈사람이 생기고, 모두가 제설기를 타요.', '일정량을 치우면 코인과 활동 인증을 받아요.'],
  },
  {
    id: 'territory', name: '타일 점령전', en: 'TERRITORY', min: 4, max: 16, time: '90초', healing: false,
    desc: '지나간 자리가 우리 팀 땅! 90초 영역 싸움',
    how: ['움직이기만 하면 지나간 타일이 팀 색으로 바뀌어요.', '물감 폭탄은 주변을, 십자 물감은 가로세로 한 줄을 한 번에 칠해요. 장화를 신으면 빨라져요.', '마지막 20초에는 아이템이 쏟아져요.', '90초 뒤 가장 넓은 팀이 이겨요.'],
  },
  {
    id: 'liar', name: '라이어 게임', en: 'LIAR', min: 4, max: 10, time: '3~5분', healing: false,
    desc: '제시어를 모르는 한 명을 찾아라',
    how: ['라이어만 제시어를 몰라요.', '차례대로 제시어를 설명하는 힌트를 한 줄씩 써요.', '투표로 라이어를 지목해요. 들킨 라이어도 제시어를 맞히면 역전.'],
  },
  {
    id: 'dodge', name: '피구', en: 'DODGEBALL', min: 4, max: 12, time: '2~3분', healing: false,
    desc: '공을 줍고 던지고 피하는 팀 대항전',
    how: ['공 가까이 가면 자동으로 주워요.', '던지기 버튼으로 바라보는 방향에 던져요. 공이 없을 때는 받기!', '날아오는 공을 받으면 던진 사람이 아웃돼요. 조금 일찍 눌러도 괜찮아요.', '맞으면 외야로. 시간이 끝났을 때 많이 남은 팀이 이겨요.'],
  },
  {
    id: 'omok', name: '오목', en: 'OMOK', min: 2, max: 2, time: '3~5분', healing: false,
    desc: '둘이서 조용히 한 판',
    how: ['번갈아 돌을 놓아요. 한 수에 30초.', '먼저 다섯 개를 이으면 승리.'],
  },
  {
    id: 'four', name: '트리 사목', en: 'CONNECT FOUR', min: 2, max: 2, time: '2~3분', healing: false,
    desc: '방울을 떨어뜨려 네 개를 먼저 잇는 한 판',
    how: ['번갈아 한 줄을 골라 방울을 떨어뜨려요. 한 수에 20초.', '가로·세로·대각선으로 네 개를 먼저 이으면 승리.'],
  },
  {
    id: 'pairs', name: '카드 짝 맞추기', en: 'XMAS PAIRS', min: 2, max: 4, time: '2~4분', healing: false,
    desc: '크리스마스 카드를 뒤집어 짝을 찾는 기억력 게임',
    how: ['내 차례에 카드 두 장을 뒤집어요. 같은 그림이면 가져가고 한 번 더!', '다르면 잠깐 보였다가 다시 덮여요. 잘 기억해두세요.', '별 카드 한 쌍은 2점. 많이 모은 사람이 이겨요.'],
  },
  {
    id: 'rps', name: '가위바위보', en: 'ROCK PAPER SCISSORS', min: 2, max: 12, time: '1~5분', healing: false,
    desc: '졸업전시 《가위, 바위, 보》를 직접 겨뤄보는 테이블',
    how: ['모두 고르면 동시에 공개돼요. 그 전에는 아무도 볼 수 없어요.', '둘이면 3판 2선승, 셋 이상이면 마지막 한 명이 남을 때까지.', '비겨도 괜찮아요. 비김은 협력, 다시 도전! (5번 연속 비기면 하나를 빼고 겨뤄요)'],
  },
];
export const GAME_BY_ID = Object.fromEntries(GAMES.map((g) => [g.id, g])) as Record<GameId, GameDef>;

/** 힐링 게임 인증 기준 작업량 */
export const HEAL_GOAL: Partial<Record<GameId, number>> = { snow: 60 };

// ------------------------------------------------------------------ 월드 장소

export type PlaceAction = 'expo' | 'room' | 'food' | 'tree' | 'qa' | 'draw' | 'photo' | 'board' | 'info';

// ------------------------------------------------------------------ 코인·활동

export const COIN = { entry: 10, game: 3, win: 2, vr: 5, social: 2, heal: 3 } as const;

/** 활동: 'vr' · 'msg' · 'qa' · 'g:<게임>' */
export type ActivityId = 'vr' | 'msg' | 'qa' | `g:${GameId}` | `g:${keyof typeof OLD_GAMES}`;
export const ACTIVITY_IDS: ActivityId[] = ['vr', 'msg', 'qa', ...GAME_IDS.map((g) => `g:${g}` as ActivityId), 'g:hide', 'g:dig'];
export const ACTIVITY_POINT = (a: ActivityId) => (a === 'vr' ? 2 : 1);
export const ACTIVITY_NAME = (a: ActivityId): string =>
  a === 'vr' ? 'VR 게임' : a === 'msg' ? '소원 트리 · 작품 방명록' : a === 'qa' ? '선배님 Q&A' : GAME_BY_ID[a.slice(2) as GameId]?.name ?? OLD_GAMES[a.slice(2) as keyof typeof OLD_GAMES];
export const NEED_POINTS = 3;

export function passStatus(acts: Iterable<ActivityId>) {
  let points = 0;
  let social = false;
  for (const a of acts) {
    points += ACTIVITY_POINT(a);
    if (a === 'msg' || a === 'qa') social = true;
  }
  return { points, social, eligible: points >= NEED_POINTS && social };
}

export interface MyPass {
  no: number;
  nickname: string;
  grade: Grade;
  coins: number;
  inv: Partial<Record<FoodId, number>>;
  acts: ActivityId[];
  points: number;
  social: boolean;
  eligible: boolean;
  /** 다른 기기에서 이어할 때 쓰는 복구 코드 */
  code: string;
  vr: { game: string; score: number | null; at: number }[];
  won: { rank: number; name: string } | null;
  blocked: boolean;
  /** 졸업전시 기념 수집품 */
  items: ItemId[];
  /** 관람한 작품 */
  seen: number[];
}

// ------------------------------------------------------------------ 졸업전시 《가위, 바위, 보》

export type Hand = 0 | 1 | 2;
export const HANDS = [
  { id: 0, ko: '가위', en: 'Scissors', img: 'i-scissors', word: 'w-gawi' },
  { id: 1, ko: '바위', en: 'Rock', img: 'i-rock', word: 'w-bawi' },
  { id: 2, ko: '보', en: 'Paper', img: 'i-paper', word: 'w-bo' },
] as const;
/** a 가 b 를 이기는지: 바위>가위, 보>바위, 가위>보 */
export const beats = (a: Hand, b: Hand) => (a - b + 3) % 3 === 1;

export type ItemId = 'pin0' | 'pin1' | 'pin2' | 'ticket' | 'postcard' | 'tour' | `poster${number}`;
export const ITEM_INFO: Record<string, { name: string; how: string; img: string }> = {
  ticket: { name: '《가위, 바위, 보》 전시 티켓', how: '애프터 갤러리에 처음 입장하면 받아요.', img: 'i-pin' },
  pin0: { name: '가위 기념 핀', how: '가위바위보 게임을 가위로 마무리하거나, 작품 6점을 관람하면 받아요.', img: 'i-scissors' },
  pin1: { name: '바위 기념 핀', how: '가위바위보 게임을 바위로 마무리하거나, 작품 12점을 관람하면 받아요.', img: 'i-rock' },
  pin2: { name: '보 기념 핀', how: '가위바위보 게임을 보로 마무리하거나, 작품 18점을 관람하면 받아요.', img: 'i-paper' },
  postcard: { name: '졸업전시 기념 엽서', how: '작품 방명록에 처음 글을 남기면 받아요.', img: 'i-party' },
  tour: { name: '전시 관람 완료 배지', how: '모든 작품을 관람하면 받아요.', img: 'i-trophy' },
};
export const BASE_ITEMS: ItemId[] = ['ticket', 'pin0', 'pin1', 'pin2', 'postcard', 'tour'];

export interface Work {
  id: number;
  title: string;
  category: string[];
  designers: string[];
  desc: string;
  /** 이미지 이름(/expo/<이름>.webp) 또는 /로 시작하는 주소 */
  images: string[];
  hidden: boolean;
  inEnding: boolean;
  /** 방명록 수 */
  notes: number;
}
export const workImg = (name: string, small = false) => (name.startsWith('/') ? name : `/expo/${name}${small ? 's' : ''}.webp`);

/** 작품 방명록: 감상 · 축하 · 질문 */
export type NoteKind = 'talk' | 'cheer' | 'ask';
export const NOTE_KIND: Record<NoteKind, string> = { talk: '감상', cheer: '축하', ask: '질문' };
export const WORK_NOTE_MAX = 100;
export interface WorkNote {
  id: number;
  work: number;
  kind: NoteKind;
  nickname: string;
  anon: boolean;
  text: string;
  at: number;
  hearts: number;
  /** 질문에 대한 답변 (운영진이 작가에게 받아 입력) */
  answer: string | null;
}
export interface AdminWorkNote extends WorkNote {
  no: number;
  realName: string;
  hidden: boolean;
  inEnding: boolean;
}

// ------------------------------------------------------------------ 행사 모드

export const MODES = ['entry', 'free', 'official', 'qa', 'lucky', 'ending', 'closed'] as const;
export type Mode = (typeof MODES)[number];
export const MODE_NAME: Record<Mode, string> = {
  entry: '입장', free: '자유 활동', official: '공식 행사', qa: 'Q&A', lucky: '럭키 드로우', ending: '엔딩', closed: '행사 종료',
};
/** 새 게임을 시작할 수 있는 모드 */
export const PLAY_MODES: Mode[] = ['entry', 'free'];

export const SCREEN_VIEWS = ['start', 'world', 'rooms', 'messages', 'qa', 'draw', 'ending', 'schedule'] as const;
export type ScreenView = (typeof SCREEN_VIEWS)[number];
export const SCREEN_NAME: Record<ScreenView, string> = {
  start: '시작 화면', world: '마을 전경', rooms: '게임 방', messages: '메시지 월', qa: 'Q&A', draw: '럭키 드로우', ending: '엔딩', schedule: '시간표',
};

export interface ScheduleRow {
  time: string;
  title: string;
}
export const DEFAULT_SCHEDULE: ScheduleRow[] = [
  { time: '16:40', title: '입장 · 굿즈 · 푸드코트 · 자유 체험' },
  { time: '17:00', title: '개회 및 학생회 활동 보고' },
  { time: '17:08', title: '졸업전시 회고 · 4학년 선배님 축하' },
  { time: '17:18', title: '선후배 Q&A' },
  { time: '17:28', title: '게임 · 플레이어 패스 안내' },
  { time: '17:30', title: '자유 활동 — 웹 게임 · 애프터 갤러리' },
  { time: '18:05', title: '활동 인증 · 경품 자격 최종 확인' },
  { time: '18:10', title: '럭키 드로우' },
  { time: '18:21', title: '졸업전시 · 소원 트리 엔딩' },
  { time: '18:25', title: '단체 사진 · 폐회' },
  { time: '18:30', title: '뒤풀이 — 역전할머니맥주' },
];

// ------------------------------------------------------------------ 축하 메시지 · Q&A

export const WISH_MIN = 5;
export const WISH_MAX = 100;
export const WISH_PER_PERSON = 3;
export const ASK_MAX = 100;
/** 4학년 선배님 답글 */
export const REPLY_MAX = 200;
export const REPLY_PER_QUESTION = 3;
export interface AskReply {
  id: number;
  nickname: string;
  text: string;
  at: number;
}

export interface Wish {
  id: number;
  nickname: string;
  anon: boolean;
  text: string;
  at: number;
  hearts: number;
}
export interface AdminWish extends Wish {
  no: number;
  realName: string;
  hidden: boolean;
  /** 검토 대기 (사전 검토 모드) */
  pending: boolean;
  /** 엔딩에서 공개할지 */
  inEnding: boolean;
}

export interface Question {
  id: number;
  nickname: string;
  anon: boolean;
  /** 운영진이 준비한 예비 질문 */
  preset: boolean;
  text: string;
  at: number;
  likes: number;
  status: 'open' | 'live' | 'done';
  /** 4학년 선배님 답글 (숨긴 것 제외) */
  replies: AskReply[];
}
export interface AdminQuestion extends Question {
  no: number | null;
  realName: string;
  hidden: boolean;
  /** 숨긴 답글까지 모두 */
  allReplies: (AskReply & { no: number; hidden: boolean })[];
}
export const PRESET_QUESTIONS = [
  '1학년으로 돌아간다면 무엇을 가장 먼저 하고 싶으신가요?',
  '대학생활에서 가장 기억에 남았던 순간은?',
  '졸업작품을 준비하며 가장 힘들었던 점은?',
  '내년 졸업작품을 준비하는 후배들에게 해주고 싶은 조언은?',
  '학교에서 배운 것 중 가장 도움이 되었던 것은?',
  '추천하고 싶은 디자인 공부 방법이나 프로그램이 있나요?',
  '대학생활 중 가장 아찔했던 마감 경험은?',
  '후배들에게 마지막으로 해주고 싶은 말은?',
];

// ------------------------------------------------------------------ VR

export interface VrGame {
  id: string;
  name: string;
  desc: string;
  open: boolean;
}
export const DEFAULT_VR: VrGame[] = [
  { id: 'beat', name: 'Beat Saber', desc: '리듬에 맞춰 블록을 베는 VR 리듬 게임', open: true },
  { id: 'sports', name: 'VR 스포츠', desc: '온몸으로 즐기는 VR 스포츠 게임', open: true },
  { id: 'horror', name: 'VR 공포 데모', desc: '여유가 있을 때만 운영해요', open: false },
];
export interface VrQueueRow {
  id: number;
  no: number;
  nickname: string;
  game: string;
  status: 'wait' | 'play';
  at: number;
}
export interface VrRecord {
  id: number;
  no: number;
  nickname: string;
  game: string;
  score: number | null;
  at: number;
}
export interface VrState {
  games: VrGame[];
  queue: VrQueueRow[];
  top: VrRecord[];
}

// ------------------------------------------------------------------ 럭키 드로우

export interface Prize {
  rank: 1 | 2 | 3;
  name: string;
  count: number;
}
export const PRIZES: Prize[] = [
  { rank: 1, name: '와콤 인튜어스 CTL-6100WL', count: 1 },
  { rank: 2, name: '로지텍 MX Vertical', count: 2 },
  { rank: 3, name: 'CJ 상품권 30,000원권', count: 5 },
];
export const PRIZE_BY_RANK = Object.fromEntries(PRIZES.map((p) => [p.rank, p])) as Record<1 | 2 | 3, Prize>;
export const DRAW_ROLL_MS = 5200;

export interface Winner {
  id: number;
  rank: 1 | 2 | 3;
  no: number;
  nickname: string;
  at: number;
}
export interface WinnerRecord extends Winner {
  /** 부재 등으로 취소된 당첨 */
  voided: string | null;
  claimed: boolean;
}
export interface DrawState {
  phase: 'idle' | 'ready' | 'rolling' | 'reveal' | 'list';
  rank: 1 | 2 | 3;
  /** rolling 시작 (서버 시각) */
  startedAt: number;
  /** reveal 단계에서만 채워짐 */
  winner: Winner | null;
  winners: Winner[];
  pool: number;
  locked: boolean;
}
export const DRAW_IDLE: DrawState = { phase: 'idle', rank: 3, startedAt: 0, winner: null, winners: [], pool: 0, locked: false };

// ------------------------------------------------------------------ 엔딩

/**
 * off → soon(안내) → expo(《가위, 바위, 보》 타이틀) → montage(키비주얼) → works(작품·방명록)
 *   → gather(중앙 광장) → msgs(축하 메시지) → tree(점등) → fire(불꽃놀이) → title(엔딩 크레딧)
 */
export type EndingPhase = 'off' | 'soon' | 'expo' | 'montage' | 'works' | 'gather' | 'msgs' | 'tree' | 'fire' | 'title';
export const ENDING_ORDER: EndingPhase[] = ['soon', 'expo', 'montage', 'works', 'gather', 'msgs', 'tree', 'fire', 'title'];
export const ENDING_NAME: Record<EndingPhase, string> = {
  off: '꺼짐', soon: '마지막 프로그램 안내', expo: '1. 전시 타이틀', montage: '1. 키비주얼 몽타주', works: '2. 작품과 방명록', gather: '3. 중앙 광장으로', msgs: '3. 소원 트리', tree: '4. 트리 점등', fire: '4. 불꽃놀이', title: '5. 엔딩 크레딧',
};
export interface EndingState {
  phase: EndingPhase;
  /** 현재 장면 시작 (서버 시각) */
  at: number;
  /** msgs: 지금 보여주는 메시지 순번 */
  idx: number;
  total: number;
  auto: boolean;
  paused: boolean;
  /** 메시지 한 장 기본 표시 시간 (ms) */
  perMs: number;
  /** 작품 한 점 기본 표시 시간 (ms) */
  workMs: number;
  /** 미리보기 (행사 스크린·관리자에만) */
  preview: boolean;
}
/** 엔딩 작품 장면 한 칸 */
export interface EndingWork {
  id: number;
  title: string;
  designers: string[];
  image: string;
  notes: { nickname: string; text: string }[];
}
export const ENDING_NOTES_PER_WORK = 3;
export const workSceneMs = (w: EndingWork, workMs: number) => workMs + w.notes.length * 1700;
export const ENDING_OFF: EndingState = { phase: 'off', at: 0, idx: -1, total: 0, auto: true, paused: false, perMs: 3500, workMs: 4200, preview: false };
export const ENDING_MS = { soon: 10_000, expo: 9500, montage: 11_000, gather: 6500, tree: 9000, fire: 12_000 } as const;
/** 긴 메시지는 더 오래 */
export function wishMs(text: string, perMs: number) {
  const n = Array.from(text).length;
  return Math.round(perMs + Math.max(0, n - 25) * 45);
}

// ------------------------------------------------------------------ 행사 전체 상태 (모두에게 방송)

export interface EventState {
  mode: Mode;
  screen: ScreenView;
  /** 새 게임 시작 잠금 */
  roomsLocked: boolean;
  /** 새로 시작할 수 없는 게임 */
  closedGames: GameId[];
  /** 연습 봇을 부를 수 있는지 */
  bots: boolean;
  online: number;
  wishes: number;
  schedule: ScheduleRow[];
  qaLive: Question | null;
  vr: VrState;
  draw: DrawState;
  ending: EndingState;
  /** 작품 방명록 총 개수 */
  workNotes: number;
}

// ------------------------------------------------------------------ 게임 방

export type RoomPhase = 'lobby' | 'playing' | 'result';
export interface RoomSummary {
  id: number;
  game: GameId;
  title: string;
  phase: RoomPhase;
  count: number;
  max: number;
  locked: boolean;
  spectators: number;
  host: string;
  members: string[];
  /** 참가자 번호 (친구 찾기용) */
  ids: number[];
}
export interface RoomMember {
  id: number;
  nickname: string;
  grade: Grade;
  gradeText: string;
  look: number;
  ready: boolean;
  spectator: boolean;
  away: boolean;
  /** 연습 봇 */
  bot?: boolean;
}
export interface ResultLine {
  id: number;
  name: string;
  text: string;
  win: boolean;
}
export interface GameResult {
  title: string;
  sub: string;
  lines: ResultLine[];
}
/** 'expo' = 애프터 갤러리 (누구나 드나드는 공간) */
export type SpaceId = GameId | 'expo';
export interface RoomView {
  id: number;
  game: SpaceId;
  title: string;
  phase: RoomPhase;
  max: number;
  hostId: number;
  /** 비공개방 입장 코드 (방 안 사람에게만) */
  code: string | null;
  members: RoomMember[];
  result: GameResult | null;
  opts: RoomOpts;
  /** 바로 놀기 방: 사람이 모이면 자동으로 시작하는 시각 (서버 시각, 0 = 기다리는 중) */
  autoAt?: number;
}
/** 게임별 방 설정 (지금은 따로 고를 것이 없음) */
export type RoomOpts = Record<string, never>;

export interface GameChat {
  from: number;
  nickname: string;
  text: string;
  /** room 모두 · mafia 마피아끼리 · dead 탈락자끼리 · sys 진행 안내 */
  ch: 'room' | 'mafia' | 'dead' | 'sys';
  at: number;
}

// ------------------------------------------------------------------ 게임별 화면 상태 (서버가 사람마다 가려서 보냄)

export type MafiaRole = 'citizen' | 'mafia' | 'police' | 'doctor' | 'spy' | 'soldier' | 'politician' | 'reporter' | 'detective' | 'medium' | 'jester';
export const MAFIA_ROLE_NAME: Record<MafiaRole, string> = {
  citizen: '시민', mafia: '마피아', police: '경찰', doctor: '의사', spy: '스파이', soldier: '군인', politician: '정치인', reporter: '기자', detective: '탐정', medium: '영매', jester: '광대',
};
export const MAFIA_ROLE_TEXT: Record<MafiaRole, string> = {
  mafia: '밤마다 동료와 한 명을 골라 탈락시켜요. 정체를 들키지 마세요.',
  spy: '마피아 편이에요. 밤마다 한 명의 직업을 알아내고, 마피아를 찾으면 한패가 돼요.',
  police: '밤마다 한 명을 조사해 마피아인지 알 수 있어요.',
  doctor: '밤마다 한 명을 지켜요. 마피아의 공격을 막을 수 있어요.',
  soldier: '마피아의 공격을 한 번 버텨내요. 대신 정체가 모두에게 알려져요.',
  politician: '투표로는 처형되지 않아요. 대신 그때 정체가 모두에게 알려져요.',
  reporter: '둘째 날 밤부터 딱 한 번, 한 명을 취재해 다음 날 아침 직업을 모두에게 보도해요.',
  detective: '밤마다 한 명을 미행해 그 사람이 누구를 찾아갔는지 알아내요.',
  medium: '밤마다 탈락한 사람 한 명과 이야기해 직업을 알아내요.',
  jester: '투표로 처형당하면 혼자 승리해요. 수상하게 굴어보세요.',
  citizen: '낮에 이야기를 나누고 투표로 마피아를 찾아내세요.',
};
/** 어느 편인지 (광대는 혼자) */
export const MAFIA_SIDE = (r: MafiaRole): 'mafia' | 'solo' | 'citizen' => (r === 'mafia' || r === 'spy' ? 'mafia' : r === 'jester' ? 'solo' : 'citizen');
/** 인원별 구성: 특수 직업은 매 판 무작위로 섞임 */
export function mafiaRoles(n: number, rnd: () => number = Math.random): MafiaRole[] {
  const special: MafiaRole[] = ['soldier', 'politician', 'reporter', 'detective', 'medium'];
  for (let i = special.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [special[i], special[j]] = [special[j], special[i]];
  }
  const out: MafiaRole[] = ['mafia', 'police', 'doctor'];
  if (n >= 8) out.push('mafia', 'jester');
  if (n >= 11) out.push('spy');
  out.push(...special.slice(0, n >= 12 ? 4 : n >= 10 ? 3 : n >= 7 ? 2 : 1));
  while (out.length < n) out.push('citizen');
  return out;
}
export type MafiaPhase = 'role' | 'night' | 'dawn' | 'day' | 'vote' | 'revote' | 'defense' | 'final' | 'verdict' | 'end';
export interface MafiaView {
  g: 'mafia';
  phase: MafiaPhase;
  day: number;
  endsAt: number;
  seats: { id: number; nickname: string; look: number; alive: boolean; away: boolean; role: MafiaRole | null; voted: boolean }[];
  /** targets: 오늘 밤 고를 수 있는 사람 · canSkip: 능력을 아껴도 되는지 */
  me: { role: MafiaRole; alive: boolean; acted: number | null; votes: number | null; canAct: boolean; targets: number[]; canSkip: boolean } | null;
  /** 마피아 동료 (마피아에게만) */
  mates: number[];
  /** 마피아끼리 보는 지목 현황 */
  picks: Record<number, number>;
  /** 경찰 조사 기록 (경찰에게만) */
  checks: { id: number; mafia: boolean }[];
  /** 내 능력으로 알아낸 것 (본인에게만) */
  memo: string[];
  /** 이번 판에 들어 있는 직업과 수 (누구인지는 비공개) */
  cast: Partial<Record<MafiaRole, number>>;
  candidates: number[];
  accused: number | null;
  tally: Record<number, number> | null;
  news: string;
  skip: { n: number; need: number };
  winner: 'citizen' | 'mafia' | null;
}

export type LiarPhase = 'word' | 'hint' | 'talk' | 'vote' | 'guess' | 'end';
export interface LiarView {
  g: 'liar';
  phase: LiarPhase;
  endsAt: number;
  category: string;
  /** 라이어·관전자에게는 null */
  word: string | null;
  isLiar: boolean;
  seats: { id: number; nickname: string; look: number; hint: string | null; voted: boolean; away: boolean }[];
  turn: number | null;
  myVote: number | null;
  accused: number | null;
  tally: Record<number, number> | null;
  liar: number | null;
  guess: string | null;
  skip: { n: number; need: number };
  news: string;
}

export interface RpsView {
  g: 'rps';
  mode: 'duo' | 'group';
  phase: 'pick' | 'reveal' | 'end';
  round: number;
  endsAt: number;
  /** 하나 빼기 라운드에서 빠진 손 */
  banned: Hand | null;
  seats: { id: number; nickname: string; look: number; alive: boolean; picked: boolean; hand: Hand | null; auto: boolean; score: number; away: boolean; won: boolean | null }[];
  myHand: Hand | null;
  /** 이번 판 결과 */
  outcome: 'draw' | 'win' | null;
  /** 연속 무승부 */
  draws: number;
  totalDraws: number;
  winner: number | null;
}

/** 애프터 갤러리 (걸어 다니는 전시장) */
export interface ExpoView {
  g: 'expo';
  me: ArenaInfo;
  players: Record<number, [nickname: string, look: number, grade: number]>;
}

export interface OmokView {
  g: 'omok';
  size: number;
  /** 0 빈칸 · 1 흑 · 2 백 */
  board: number[];
  players: { id: number; nickname: string; look: number; stone: 1 | 2 }[];
  turn: 1 | 2;
  endsAt: number;
  last: number;
  winner: 0 | 1 | 2 | 3;
  line: number[];
}

export interface FourView {
  g: 'four';
  cols: number;
  rows: number;
  /** 0 빈칸 · 1 빨강 · 2 금색 (위에서부터) */
  board: number[];
  players: { id: number; nickname: string; look: number; stone: 1 | 2 }[];
  turn: 1 | 2;
  endsAt: number;
  last: number;
  winner: 0 | 1 | 2 | 3;
  line: number[];
}

/** 짝 맞추기 카드 그림: 0~11 */
export const STAR_CARD = 11;
export interface PairsView {
  g: 'pairs';
  cols: number;
  /** 카드 그림. -1 = 덮여 있음 (덮인 카드의 그림은 보내지 않음) */
  cards: number[];
  /** 가져간 사람 (0 = 아직) */
  taken: number[];
  open: number[];
  seats: { id: number; nickname: string; look: number; score: number; gone: boolean }[];
  turn: number;
  phase: 'pick' | 'show' | 'end';
  endsAt: number;
}

/** 선물 포장 재료: 0~3 선물 · 4~7 포장지 · 8~11 장식 */
export const GIFT_ITEMS = ['곰인형', '로봇', '기차', '눈사람', '빨강 줄무늬', '초록 물방울', '파랑 체크', '노랑 별무늬', '리본', '종', '지팡이 사탕', '별'] as const;
export interface GiftOrder {
  id: number;
  need: [number, number, number];
  /** 몇 개까지 올렸는지 0~3 */
  step: number;
  until: number;
  ms: number;
  rush: boolean;
}
export interface GiftView {
  g: 'gift';
  phase: 'count' | 'play' | 'end';
  endsAt: number;
  orders: GiftOrder[];
  /** 내가 들고 있는 재료 */
  mine: number[];
  team: { id: number; nickname: string; look: number; items: number[]; n: number }[];
  score: number;
  combo: number;
  sent: number;
  missed: number;
  /** 산타의 큰 선물 */
  big: { n: number; need: number; until: number } | null;
  stars: number;
  /** 별 1·2·3개 기준 점수 */
  goals: [number, number, number];
}

export interface ArenaInfo {
  /** 내 이동 속도 (px/s), 0 = 이동 불가 */
  speed: number;
  x: number;
  y: number;
}

/** 바닥 아이템 [번호, x, y, 종류] — 점령전: 0 물감 폭탄 · 1 십자 물감 · 2 장화 / 눈 치우기: 3 제설기 */
export type PickItem = [id: number, x: number, y: number, kind: number];

export interface TerritoryView {
  g: 'territory';
  phase: 'count' | 'play' | 'end';
  endsAt: number;
  me: ArenaInfo & { team: number };
  teams: number;
  players: Record<number, [nickname: string, look: number, team: number]>;
  tiles: number[];
  /** 바닥에 놓인 아이템 */
  items: PickItem[];
}

export interface SnowView {
  g: 'snow';
  round: number;
  me: ArenaInfo;
  players: Record<number, [nickname: string, look: number]>;
  depth: number[];
  seed: number;
  done: number;
  total: number;
  work: Record<number, number>;
  goal: number;
  clearedAt: number;
  items: PickItem[];
  /** 눈사람 부품 (4개마다 하나 완성) */
  parts: number;
  men: [x: number, y: number][];
}

export interface DodgeView {
  g: 'dodge';
  phase: 'count' | 'play' | 'end';
  endsAt: number;
  me: ArenaInfo & { team: number; out: boolean };
  players: Record<number, [nickname: string, look: number, team: number, out: boolean]>;
  alive: [number, number];
}

export type GameView = RpsView | ExpoView | MafiaView | LiarView | OmokView | FourView | PairsView | GiftView | TerritoryView | SnowView | DodgeView;

/** 아레나 빠른 상태: [id, x, y, dir, moving, flag] */
export type ArenaState = [id: number, x: number, y: number, dir: 0 | 1 | 2 | 3, moving: 0 | 1, flag: number];
export interface ArenaFrame {
  t: number;
  p: ArenaState[];
  /** 게임별 추가 (공 위치, 발소리 등) */
  x?: number[][];
}
/** 변화분·연출 */
export type GameDelta =
  | { k: 'tiles'; c: [idx: number, v: number][]; pct?: number[] }
  | { k: 'snow'; c: [idx: number, d: number][]; by: number; done: number; work: number }
  | { k: 'find'; x: number; y: number; what: number; by: number }
  | { k: 'blizzard'; soon: boolean; c: [idx: number, d: number][]; done: number }
  | { k: 'man'; x: number; y: number; parts: number }
  | { k: 'items'; l: PickItem[]; rush?: boolean }
  | { k: 'got'; by: number; kind: number; x: number; y: number }
  | { k: 'gift'; e: 'put' | 'sent' | 'bad' | 'late' | 'mix' | 'big' | 'bigdone' | 'bigfail'; by?: number; order?: number; pts?: number }
  | { k: 'throw'; by: number }
  | { k: 'hit'; id: number; by: number }
  | { k: 'catch'; id: number; by: number }
  | { k: 'cool'; ms: number };

export type GameAct =
  | { t: 'hand'; h: Hand }
  | { t: 'pick'; id: number }
  | { t: 'vote'; id: number }
  | { t: 'yes'; v: boolean }
  | { t: 'skip' }
  | { t: 'hint'; text: string }
  | { t: 'guess'; text: string }
  | { t: 'stone'; i: number }
  | { t: 'resign' }
  | { t: 'dig' }
  /** 선물 포장: 재료 올리기 · 큰 선물 함께 당기기 */
  | { t: 'put'; item: number }
  | { t: 'pull' }
  /** 사목: 줄 고르기 */
  | { t: 'drop'; c: number }
  /** 짝 맞추기: 카드 뒤집기 */
  | { t: 'flip'; i: number }
  | { t: 'throw'; a: number };

// ------------------------------------------------------------------ 요청 (참가자)

export type LvReq =
  | { op: 'buy'; food: FoodId }
  | { op: 'hold'; food: FoodId }
  | { op: 'stow' }
  | { op: 'gift'; to: number; food: FoodId }
  | { op: 'place' }
  | { op: 'take'; seat: string }
  | { op: 'rooms' }
  | { op: 'create'; game: GameId; title: string; max: number; priv: boolean; opts?: RoomOpts }
  | { op: 'join'; room: number; code?: string; spectate?: boolean }
  | { op: 'leave' }
  | { op: 'ready'; v: boolean }
  | { op: 'start' }
  | { op: 'host'; to: number }
  | { op: 'kick'; id: number }
  | { op: 'opts'; opts: RoomOpts }
  | { op: 'again' }
  | { op: 'bots'; n: number }
  /** 바로 놀기: 사람이 모인 방에 들어가고, 없으면 새로 엶 */
  | { op: 'quick' }
  | { op: 'practice'; game: GameId; opts?: RoomOpts }
  | { op: 'gchat'; text: string }
  | { op: 'wishes' }
  | { op: 'wish'; text: string; anon: boolean }
  | { op: 'wishEdit'; id: number; text: string; anon: boolean }
  | { op: 'heart'; id: number }
  | { op: 'asks' }
  | { op: 'ask'; text: string; anon: boolean }
  | { op: 'askLike'; id: number }
  | { op: 'askReply'; id: number; text: string }
  | { op: 'endingList' }
  | { op: 'expoEnter' }
  | { op: 'works' }
  | { op: 'workSeen'; id: number }
  | { op: 'workNotes'; id: number }
  | { op: 'workNote'; id: number; kind: NoteKind; text: string; anon: boolean }
  | { op: 'workNoteDelete'; id: number }
  | { op: 'workHeart'; id: number };

export type LvRes = { ok: true; [k: string]: unknown } | { ok: false; reason: string };

// ------------------------------------------------------------------ 운영자

export interface AdminPass {
  no: number;
  nickname: string;
  grade: Grade;
  gradeText: string;
  online: boolean;
  bound: boolean;
  coins: number;
  acts: { id: ActivityId; by: string; at: number }[];
  points: number;
  social: boolean;
  eligible: boolean;
  excluded: boolean;
  blocked: boolean;
  muted: boolean;
  won: number | null;
  room: string | null;
  code: string;
  items: ItemId[];
}

export interface AdminInfo {
  issued: [from: number, to: number];
  passes: AdminPass[];
  rooms: RoomSummary[];
  wishes: AdminWish[];
  questions: AdminQuestion[];
  winners: WinnerRecord[];
  drawPool: number[] | null;
  vrRecords: VrRecord[];
  works: Work[];
  workNotes: AdminWorkNote[];
  preReview: boolean;
  closedGames: GameId[];
  /** 저장 상태 */
  saving: { okAt: number; error: string | null; fails: number; boot: string | null; snapAt: number; snaps: number; disk: boolean | null };
  uptime: number;
  spectators: number;
}

export type AdmReq =
  | { op: 'info' }
  | { op: 'mode'; mode: Mode }
  | { op: 'screen'; view: ScreenView }
  | { op: 'lockRooms'; v: boolean }
  | { op: 'closeGames'; games: GameId[] }
  | { op: 'snapshot' }
  | { op: 'botsOn'; v: boolean }
  | { op: 'notice'; text: string }
  | { op: 'issued'; from: number; to: number }
  | { op: 'act'; no: number; act: ActivityId; on: boolean }
  | { op: 'coins'; no: number; n: number }
  | { op: 'unbind'; no: number }
  | { op: 'exclude'; no: number; v: boolean }
  | { op: 'block'; no: number; v: boolean }
  | { op: 'mute'; no: number; v: boolean }
  | { op: 'register'; no: number; nickname: string; grade: Grade }
  | { op: 'closeRoom'; id: number }
  | { op: 'closeAll' }
  | { op: 'preReview'; v: boolean }
  | { op: 'wish'; id: number; set: { hidden?: boolean; pending?: boolean; inEnding?: boolean } }
  | { op: 'wishMove'; id: number; dir: -1 | 1 }
  | { op: 'wishDelete'; id: number }
  | { op: 'ask'; id: number; set: { hidden?: boolean; status?: 'open' | 'live' | 'done' } }
  | { op: 'askReplyHide'; id: number; reply: number; hidden: boolean }
  | { op: 'vrGame'; id: string; name?: string; desc?: string; open?: boolean }
  | { op: 'vrPlay'; id: number }
  | { op: 'vrDone'; id: number; score: number | null }
  | { op: 'vrRemove'; id: number }
  | { op: 'vrCert'; no: number; game: string; score: number | null }
  | { op: 'vrRecordDelete'; id: number }
  | { op: 'drawLock'; v: boolean }
  | { op: 'drawReady'; rank: 1 | 2 | 3 }
  | { op: 'drawGo' }
  | { op: 'drawList' }
  | { op: 'drawVoid'; id: number; reason: string }
  | { op: 'drawClaim'; id: number; v: boolean }
  | { op: 'ending'; cmd: 'start' | 'next' | 'prev' | 'pause' | 'resume' | 'replay' | 'skip' | 'end' }
  | { op: 'endingGo'; phase: EndingPhase }
  | { op: 'endingPreview'; phase: EndingPhase }
  | { op: 'work'; id: number; set: { title?: string; designers?: string[]; desc?: string; hidden?: boolean; inEnding?: boolean; image?: string } }
  | { op: 'workNote'; id: number; set: { hidden?: boolean; inEnding?: boolean; answer?: string } }
  | { op: 'workNoteDelete'; id: number }
  | { op: 'item'; no: number; item: ItemId; on: boolean }
  | { op: 'endingSet'; auto?: boolean; perMs?: number; workMs?: number }
  | { op: 'schedule'; rows: ScheduleRow[] };
