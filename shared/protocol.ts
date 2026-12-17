/**
 * 네트워크 프로토콜 정의 (클라이언트 ↔ 서버).
 * 이벤트를 추가할 때는 여기에 타입을 먼저 선언하면 양쪽에서 자동완성/검사가 됩니다.
 */
import type {
  AdmReq, AdminInfo, EndingWork, ArenaFrame, EventState, GameAct, GameChat, GameDelta, GameView, LvReq, LvRes, MyPass, Question, RoomSummary, RoomView, SpaceId, Wish, Work, WorkNote,
} from './level';
import type { EmoteId, InteractionId, PoseId } from './social';

/** 이름표 구분용: 4학년 = senior */
export type Role = 'senior' | 'junior';
/** 학년: 1~4, 0 = 기타(직접 입력) */
export type Grade = 0 | 1 | 2 | 3 | 4;
/** 0: 아래, 1: 위, 2: 왼쪽, 3: 오른쪽 */
export type Dir = 0 | 1 | 2 | 3;
export type PresenceStatus = 'online' | 'away';

export const FOOD_IDS = ['cocoa', 'sumung', 'bungeo', 'sweetpotato', 'eomuk', 'cookie', 'cake', 'tangerine', 'ramen'] as const;
export type FoodId = (typeof FOOD_IDS)[number];

export interface Profile {
  nickname: string;
  grade: Grade;
  /** 학년 '기타'일 때 직접 입력한 소속 (예: 교수, 조교, 졸업생) */
  gradeText?: string;
  /** 캐릭터 번호 (0 ~ LOOK_COUNT-1) */
  look: number;
  /** 실물 플레이어 패스 번호 */
  pass: number;
}

export interface PlayerInfo {
  id: number;
  nickname: string;
  role: Role;
  grade: Grade;
  gradeText: string;
  look: number;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  status: PresenceStatus;
  joinedAt: number;
  /** 손에 든 음식 */
  food: FoodId | null;
  eating: boolean;
  /** 온천에 들어가 있음 */
  bath: boolean;
  /** 앉아 있는 좌석 */
  seat: string | null;
  /** 따라가는 상대 */
  followId: number | null;
  /** 장난 받지 않기 */
  noPrank: boolean;
  /** 게임 방에서 플레이 중 (마을에서는 보이지 않음) */
  game: SpaceId | null;
  /** VR PLAYER 배지 */
  vr: boolean;
}

/** 참가자 상태 일부 변경 */
export type PlayerPatch = Partial<
  Pick<PlayerInfo, 'food' | 'eating' | 'bath' | 'x' | 'y' | 'seat' | 'followId' | 'noPrank' | 'game' | 'vr'>
>;

/** 위치 압축 표현: [id, x, y, dir, moving] */
export type PlayerState = [id: number, x: number, y: number, dir: Dir, moving: 0 | 1];
/** 클라이언트가 보내는 내 위치: [x, y, dir, moving] */
export type MoveInput = [x: number, y: number, dir: Dir, moving: 0 | 1];

export interface RoomSnapshot {
  roomId: string;
  serverTime: number;
  players: PlayerInfo[];
  /** 테이블 위 음식 (좌석 id → 음식) */
  tableFood: Record<string, FoodId>;
}

export interface JoinOk {
  ok: true;
  selfId: number;
  token: string;
  world: RoomSnapshot;
  pass: MyPass;
  event: EventState;
  room: RoomView | null;
  view: GameView | null;
  rooms: RoomSummary[];
  muted: boolean;
}
export type JoinResult = JoinOk | { ok: false; reason: string; code?: 'bound' | 'expired' };

export type SpectateResult =
  | { ok: true; world: RoomSnapshot; event: EventState; rooms: RoomSummary[]; wishes: Wish[]; asks: Question[] }
  | { ok: false; reason: string };

export type LeaveReason = 'left' | 'timeout';

/** 상호작용 요청 (먹기·온천·좌석) */
export type ActRequest = { t: 'eat' } | { t: 'bath'; on: boolean } | { t: 'sit'; seat: string } | { t: 'stand' };
export type ActResult = { ok: true } | { ok: false; reason: string };

export type ChatChannel = 'all' | 'fire' | 'bench' | 'table';
export interface ChatMessage {
  ch: ChatChannel;
  from: number;
  nickname: string;
  text: string;
  at: number;
}

export interface FxEvent {
  kind: InteractionId | 'gift';
  from: number;
  to?: number;
  at: number;
}

export interface RequestEvent {
  reqId: number;
  kind: 'dance' | 'follow' | 'gift';
  from: number;
  nickname: string;
  food?: FoodId;
}

export type AdmRes = { ok: true; info?: AdminInfo } | { ok: false; reason: string };

export interface ClientToServerEvents {
  /** 입장. uid = 브라우저에 저장된 기기 키, recover = 다른 기기에서 이어할 때 복구 코드 */
  join: (
    payload: { profile: Profile; uid?: string; recover?: string; pos?: { x: number; y: number } },
    ack: (res: JoinResult) => void,
  ) => void;
  /** 새로고침/재접속 시 기존 세션으로 복귀 */
  resume: (payload: { token: string; uid?: string }, ack: (res: JoinResult) => void) => void;
  /** 행사 스크린으로 접속 (인원 수에 포함되지 않음) */
  spectate: (ack: (res: SpectateResult) => void) => void;
  m: (input: MoveInput) => void;
  act: (req: ActRequest, ack: (res: ActResult) => void) => void;

  chat: (payload: { ch: ChatChannel; text: string }, ack: (res: ActResult) => void) => void;
  emote: (kind: EmoteId) => void;
  pose: (kind: PoseId) => void;
  interact: (payload: { kind: InteractionId; target: number }, ack: (res: ActResult) => void) => void;
  respond: (payload: { reqId: number; accept: boolean }) => void;
  unfollow: () => void;
  setPref: (payload: { noPrank?: boolean }) => void;
  fireQuestion: (payload: { next: boolean }, ack: (res: { question: string }) => void) => void;

  /** 코인·음식·방·메시지·Q&A·VR */
  lv: (req: LvReq, ack: (res: LvRes) => void) => void;
  /** 게임 행동 */
  ga: (act: GameAct, ack: (res: ActResult) => void) => void;
  /** 아레나 이동 */
  gi: (input: MoveInput) => void;

  adminAuth: (payload: { token: string }, ack: (res: ActResult) => void) => void;
  adm: (req: AdmReq, ack: (res: AdmRes) => void) => void;

  leave: () => void;
}

export interface ServerToClientEvents {
  s: (serverTime: number, states: PlayerState[]) => void;
  pj: (info: PlayerInfo) => void;
  pl: (id: number, reason: LeaveReason) => void;
  ps: (id: number, status: PresenceStatus) => void;
  pu: (id: number, patch: PlayerPatch) => void;
  pe: (id: number, food: FoodId) => void;
  cx: (x: number, y: number) => void;
  replaced: () => void;
  /** 게임에서 마을로 돌아올 때 최신 상태 */
  world: (room: RoomSnapshot) => void;
  tf: (table: Record<string, FoodId>) => void;

  chat: (msg: ChatMessage) => void;
  emote: (id: number, kind: EmoteId) => void;
  pose: (id: number, kind: PoseId, at: number) => void;
  fx: (ev: FxEvent) => void;
  req: (ev: RequestEvent) => void;
  info: (text: string) => void;
  fireQ: (question: string) => void;
  notice: (text: string) => void;
  muted: (muted: boolean) => void;

  me: (p: MyPass) => void;
  /** 새로 얻은 활동·코인 알림 */
  got: (g: { text: string; coins?: number; points?: number; quest?: boolean }) => void;
  ev: (e: EventState) => void;
  rooms: (list: RoomSummary[]) => void;
  room: (r: RoomView | null, why?: string) => void;
  gv: (v: GameView | null) => void;
  gs: (f: ArenaFrame) => void;
  gd: (d: GameDelta) => void;
  gc: (c: GameChat) => void;
  wish: (op: 'add' | 'upd' | 'del', w: Wish) => void;
  ask: (op: 'add' | 'upd' | 'del', q: Question) => void;
  /** 엔딩에서 보여줄 메시지 전체 */
  elist: (list: Wish[], works: EndingWork[]) => void;
  /** 작품 방명록 변경 */
  wnote: (op: 'add' | 'upd' | 'del', n: WorkNote) => void;
  /** 작품 정보가 바뀜 (관리자 수정) */
  works: (list: Work[]) => void;
}
