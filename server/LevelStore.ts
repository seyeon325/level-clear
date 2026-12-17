/**
 * 행사 데이터 저장소 (data/level.json)
 *  - 플레이어 패스(코인·음식·활동·수집품), 축하 메시지, Q&A, 작품·방명록, VR, 경품 추첨, 행사 설정
 *  - 모든 판정은 여기서만 하고, 화면은 결과만 받습니다.
 *  - 통째로 백업/복원할 수 있습니다 (무료 서버는 재시작하면 디스크가 지워지므로 관리자 화면이 자동으로 사본을 보관).
 */
import { randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { foodDef } from '../shared/foods';
import {
  ACTIVITY_IDS, ACTIVITY_NAME, ACTIVITY_POINT, BASE_ITEMS, COIN, DEFAULT_SCHEDULE, DEFAULT_VR, ENDING_NOTES_PER_WORK, GAME_IDS, passStatus, PRESET_QUESTIONS, PRIZE_BY_RANK, SCREEN_VIEWS,
  REPLY_PER_QUESTION, WISH_PER_PERSON,
  type ActivityId, type GameId, type AdminPass, type AdminQuestion, type AdminWish, type AdminWorkNote, type EndingWork, type ItemId, type Mode, type MyPass, type NoteKind,
  type Question, type ScheduleRow, type ScreenView, type VrGame, type VrQueueRow, type VrRecord, type VrState, type Winner, type WinnerRecord, type Wish, type Work, type WorkNote,
} from '../shared/level';
import type { FoodId, Grade } from '../shared/protocol';
import { JsonFile, type SaveState } from './JsonFile';

export interface PassRec {
  no: number;
  /** 연결된 기기 (ownerKey). null = 아직 접속 전이거나 연결 해제됨 */
  owner: string | null;
  nickname: string;
  grade: Grade;
  gradeText: string;
  look: number;
  coins: number;
  inv: Partial<Record<FoodId, number>>;
  acts: Partial<Record<ActivityId, { at: number; by: string }>>;
  code: string;
  firstAt: number;
  blocked: boolean;
  muted: boolean;
  excluded: boolean;
  items: ItemId[];
  seen: number[];
}
interface WishRec {
  id: number;
  no: number;
  nickname: string;
  anon: boolean;
  text: string;
  at: number;
  hearts: number[];
  hidden: boolean;
  pending: boolean;
  inEnding: boolean;
}
interface AskRec {
  id: number;
  no: number | null;
  nickname: string;
  anon: boolean;
  text: string;
  at: number;
  likes: number[];
  status: 'open' | 'live' | 'done';
  hidden: boolean;
  replies?: ReplyRec[];
}
interface ReplyRec {
  id: number;
  no: number;
  nickname: string;
  text: string;
  at: number;
  hidden: boolean;
}
interface NoteRec {
  id: number;
  work: number;
  kind: NoteKind;
  no: number;
  nickname: string;
  anon: boolean;
  text: string;
  at: number;
  hearts: number[];
  hidden: boolean;
  inEnding: boolean;
  answer: string | null;
}
interface WorkRec {
  id: number;
  title: string;
  category: string[];
  designers: string[];
  desc: string;
  images: string[];
  hidden: boolean;
  inEnding: boolean;
}

interface Data {
  v: 1;
  nextId: number;
  issued: [number, number];
  passes: Record<string, PassRec>;
  wishes: WishRec[];
  asks: AskRec[];
  works: WorkRec[];
  notes: NoteRec[];
  vrGames: VrGame[];
  vrQueue: VrQueueRow[];
  vrRecords: VrRecord[];
  winners: WinnerRecord[];
  drawPool: number[] | null;
  mode: Mode;
  screen: ScreenView;
  roomsLocked: boolean;
  /** 새로 시작할 수 없게 닫아 둔 게임 */
  closedGames: GameId[];
  /** 한 번만 하는 데이터 손질 표시 */
  fix: number;
  bots: boolean;
  preReview: boolean;
  schedule: ScheduleRow[];
  ending: { auto: boolean; perMs: number; workMs: number };
  /** 마지막으로 적용한 행사 전 초기화 표시 */
  resetTag?: string;
}

/**
 * 행사 전 한 번만 하는 초기화. 이 값이 저장된 기록과 다르면 켜질 때
 * 사본을 먼저 남기고 참가자 기록만 비움 (작품·시간표·게임 설정·추천 질문은 유지).
 * 관리자 화면에서 백업을 복원한 기록에는 적용하지 않음.
 */
const RESET_TAG = '2026-12-17-clean';

const here = path.dirname(fileURLToPath(import.meta.url));
function officialWorks(): WorkRec[] {
  const raw = JSON.parse(readFileSync(path.join(here, '../shared/expo-data.json'), 'utf8')) as {
    works: { id: number; title: string; category: string[]; designers: string[]; desc: string; images: string[] }[];
  };
  return raw.works.map((w) => ({ ...w, hidden: false, inEnding: true }));
}

const ISSUED: [number, number] = [Number(process.env.PASS_FROM ?? 1), Number(process.env.PASS_TO ?? 80)];

function fresh(): Data {
  return {
    v: 1,
    nextId: 1,
    issued: ISSUED,
    passes: {},
    wishes: [],
    asks: [],
    works: officialWorks(),
    notes: [],
    vrGames: DEFAULT_VR.map((g) => ({ ...g })),
    vrQueue: [],
    vrRecords: [],
    winners: [],
    drawPool: null,
    mode: 'entry',
    screen: 'start',
    roomsLocked: false,
    closedGames: [],
    fix: 2,
    bots: true,
    preReview: false,
    schedule: DEFAULT_SCHEDULE.map((r) => ({ ...r })),
    ending: { auto: true, perMs: 3500, workMs: 4200 },
    resetTag: RESET_TAG,
  };
}

type R<T = object> = ({ ok: true } & T) | { ok: false; reason: string; code?: 'bound' };
const no = (reason: string): { ok: false; reason: string } => ({ ok: false, reason });
const SAVE_FAIL = '기록을 저장하지 못했어요. 잠시 뒤 다시 해보고, 계속 안 되면 운영진에게 알려주세요.';

export interface Granted {
  text: string;
  coins?: number;
  points?: number;
  quest?: boolean;
}

export class LevelStore {
  d: Data;
  private file: JsonFile<Data>;
  /** 활동·코인·수집품이 생겼을 때 본인에게 알림 */
  onGrant: (no: number, g: Granted) => void = () => {};
  /** 패스 내용이 바뀜 */
  onPass: (no: number) => void = () => {};

  constructor(file: string) {
    this.d = fresh();
    this.file = new JsonFile(file, () => this.d);
    const raw = this.file.read((r) => LevelStore.check(r) === null);
    if (raw) {
      this.load(raw);
      this.file.snapshot('start', true); // 켜질 때 읽은 정상 기록을 먼저 사본으로
      // 사본을 못 남기면 지우지 않고 다음 부팅 때 다시 시도
      if ((raw as Partial<Data>).resetTag !== RESET_TAG && !this.cleanStart()) this.d.resetTag = undefined;
    }
    if (!this.d.asks.length) this.seedQuestions();
    this.file.flush();
    setInterval(() => this.file.snapshot('auto'), 3 * 60_000).unref();
  }
  get saving(): SaveState {
    return this.file.state;
  }
  snapshot(tag: string) {
    return this.file.snapshot(tag, true);
  }

  /** 참가자 기록만 비우기 (사본은 load 직후 'start' 로 이미 남김) */
  private cleanStart(): boolean {
    if (!this.file.snapshot('before-reset', true)) return false;
    const f = fresh();
    Object.assign(this.d, {
      passes: f.passes, wishes: f.wishes, notes: f.notes, vrQueue: f.vrQueue, vrRecords: f.vrRecords, winners: f.winners, drawPool: f.drawPool,
      mode: f.mode, screen: f.screen, roomsLocked: f.roomsLocked,
      // 운영자 추천 질문은 남기고, 공감·답글·진행 상태는 처음으로
      asks: this.d.asks.filter((q) => q.no === null).map((q) => ({ ...q, likes: [], replies: [], status: 'open' as const })),
    });
    console.log('[초기화] 행사 전 참가자 기록을 비웠어요 (사본: before-reset)');
    return true;
  }

  private seedQuestions() {
    for (const text of PRESET_QUESTIONS)
      this.d.asks.push({ id: this.id(), no: null, nickname: '예비 질문', anon: false, text, at: 0, likes: [], status: 'open', hidden: false });
  }

  /** 기록 파일의 모양 검사. 문제가 있으면 이유 */
  static check(raw: unknown): string | null {
    const r = raw as Partial<Data> | null;
    if (!r || typeof r !== 'object' || r.v !== 1) return 'LEVEL CLEAR! 백업 파일이 아니에요.';
    if (!r.passes || typeof r.passes !== 'object' || Array.isArray(r.passes)) return '참가자 기록이 없어요.';
    for (const k of ['wishes', 'asks', 'notes', 'winners', 'vrRecords', 'vrQueue'] as const) if (!Array.isArray(r[k])) return `${k} 기록이 없어요.`;
    for (const [k, p] of Object.entries(r.passes))
      if (!p || p.no !== Number(k) || typeof p.nickname !== 'string' || !Number.isFinite(p.coins) || !p.acts || typeof p.acts !== 'object' || !p.inv || typeof p.inv !== 'object') return `No.${k} 참가자 기록이 깨져 있어요.`;
    if (r.winners!.some((w) => ![1, 2, 3].includes(w?.rank) || !Number.isInteger(w?.no))) return '당첨 기록이 깨져 있어요.';
    if (!Number.isFinite(r.nextId)) return '번호 기록이 없어요.';
    return null;
  }

  load(raw: unknown): boolean {
    if (LevelStore.check(raw)) return false;
    const { savedAt: _s, app: _a, ...r } = raw as Partial<Data> & { savedAt?: number; app?: string };
    this.d = { ...fresh(), ...r, v: 1, fix: r.fix ?? 0, resetTag: RESET_TAG };
    if (!Array.isArray(this.d.closedGames)) this.d.closedGames = [];
    if (this.d.fix < 1) {
      // 첫 배포 때 기본값(1~70, 예전 시간표)이 그대로 저장돼 있으면 최종본으로
      if (this.d.issued[0] === 1 && this.d.issued[1] === 70) this.d.issued = [1, Math.max(80, ISSUED[1])];
      if (this.d.schedule.some((x) => x.time === '18:22' || x.time === '17:10')) this.d.schedule = DEFAULT_SCHEDULE.map((x) => ({ ...x }));
      this.d.fix = 1;
    }
    if (this.d.fix < 2) {
      // VR 아케이드·숨바꼭질·발굴 작업실을 뺀 구성으로. 받은 포인트와 기록은 그대로 둠
      for (const r of this.d.schedule) r.title = r.title.replace('VR 자유 체험', '자유 체험').replace('웹 게임 · VR · ', '웹 게임 · ');
      if (!SCREEN_VIEWS.includes(this.d.screen)) this.d.screen = 'start';
      this.d.closedGames = this.d.closedGames.filter((g) => GAME_IDS.includes(g));
      this.d.fix = 2;
    }
    if (!Array.isArray(this.d.works) || !this.d.works.length) this.d.works = officialWorks();
    for (const p of Object.values(this.d.passes)) {
      p.items ??= [];
      p.seen ??= [];
    }
    this.file.save();
    return true;
  }

  save() {
    this.file.save();
  }
  /** 바로 디스크에 저장하고 성공 여부 */
  flush(): boolean {
    return this.file.flush();
  }
  /** 활동 인증처럼 한꺼번에 여러 개가 생기는 중요한 기록: 같은 순간의 것을 모아 곧바로 한 번에 저장 */
  private soon: ((ok: boolean) => void)[] = [];
  private commit(done: (ok: boolean) => void) {
    this.soon.push(done);
    if (this.soon.length > 1) return;
    setImmediate(() => {
      const l = this.soon;
      this.soon = [];
      const ok = this.flush();
      for (const f of l) f(ok);
    });
  }
  backup() {
    return { app: 'level-clear', savedAt: Date.now(), ...this.d };
  }
  private id() {
    return this.d.nextId++;
  }

  // ---------------------------------------------------------------- 패스

  pass(n: number): PassRec | undefined {
    return this.d.passes[n];
  }
  passes(): PassRec[] {
    return Object.values(this.d.passes);
  }
  isIssued(n: number) {
    return Number.isInteger(n) && n >= this.d.issued[0] && n <= this.d.issued[1];
  }

  /** 입장: 발급 번호 확인 → 기기 연결. 이미 다른 기기에 연결된 번호는 복구 코드가 있어야 함 */
  enter(p: { no: number; owner: string; nickname: string; grade: Grade; gradeText: string; look: number; recover?: string }): R<{ pass: PassRec; first: boolean }> {
    if (!this.isIssued(p.no)) return no(`No.${p.no} 은(는) 발급되지 않은 번호예요. 실물 패스의 번호를 확인해주세요.`);
    const mine = this.passes().find((x) => x.owner === p.owner);
    if (mine && mine.no !== p.no) return no(`이 기기는 이미 No.${mine.no} 패스로 등록되어 있어요. 번호를 바꾸려면 운영진에게 말씀해주세요.`);
    let rec = this.d.passes[p.no];
    if (rec?.blocked) return no('입장이 제한된 패스예요. 운영진에게 문의해주세요.');
    if (rec && rec.owner && rec.owner !== p.owner) {
      if (!p.recover) return { ok: false, code: 'bound', reason: `No.${p.no} 패스는 다른 기기에서 사용 중이에요. 본인이라면 복구 코드를 입력하거나 운영진에게 연결 해제를 요청해주세요.` };
      if (p.recover !== rec.code) return { ok: false, code: 'bound', reason: '복구 코드가 맞지 않아요.' };
    }
    const first = !rec?.firstAt;
    const before = rec ? { ...rec } : null;
    if (!rec) rec = this.d.passes[p.no] = this.blank(p.no);
    rec.owner = p.owner;
    rec.nickname = p.nickname;
    rec.grade = p.grade;
    rec.gradeText = p.gradeText;
    rec.look = p.look;
    if (first) {
      rec.firstAt = Date.now();
      rec.coins += COIN.entry;
      if (!this.flush()) {
        if (before) this.d.passes[p.no] = before;
        else delete this.d.passes[p.no];
        return no(SAVE_FAIL);
      }
    } else this.save();
    return { ok: true, pass: rec, first };
  }

  private blank(n: number): PassRec {
    return {
      no: n, owner: null, nickname: '', grade: 0, gradeText: '', look: 0, coins: 0, inv: {}, acts: {}, code: String(randomInt(1000, 10000)), firstAt: 0,
      blocked: false, muted: false, excluded: false, items: [], seen: [],
    };
  }

  /** 기기 없이 현장 등록 (스마트폰 사용이 어려운 참가자) */
  register(n: number, nickname: string, grade: Grade): R {
    if (!this.isIssued(n)) return no('발급 범위 밖의 번호예요.');
    const rec = (this.d.passes[n] ??= this.blank(n));
    rec.nickname = nickname;
    rec.grade = grade;
    const ok = this.flush();
    this.onPass(n);
    return ok ? { ok: true } : no(SAVE_FAIL);
  }

  unbind(n: number): R {
    const p = this.pass(n);
    if (!p) return no('등록되지 않은 패스예요.');
    p.owner = null;
    p.code = String(randomInt(1000, 10000));
    this.save();
    return { ok: true };
  }

  actsOf(p: PassRec): ActivityId[] {
    return ACTIVITY_IDS.filter((a) => p.acts[a]);
  }

  my(n: number): MyPass {
    const p = this.pass(n)!;
    const acts = this.actsOf(p);
    const won = this.d.winners.find((w) => w.no === n && !w.voided);
    return {
      no: n, nickname: p.nickname, grade: p.grade, coins: p.coins, inv: p.inv, acts, ...passStatus(acts), code: p.code,
      vr: this.d.vrRecords.filter((r) => r.no === n).map((r) => ({ game: this.vrName(r.game), score: r.score, at: r.at })),
      won: won ? { rank: won.rank, name: PRIZE_BY_RANK[won.rank].name } : null,
      blocked: p.blocked, items: p.items, seen: p.seen,
    };
  }

  /** 활동 인증 (종류마다 한 번만 포인트) */
  grant(n: number, a: ActivityId, by = 'game'): boolean {
    const p = this.pass(n);
    if (!p || p.acts[a]) return false;
    const before = passStatus(this.actsOf(p)).eligible;
    p.acts[a] = { at: Date.now(), by };
    const after = passStatus(this.actsOf(p)).eligible;
    // 디스크에 남은 것을 확인한 뒤 본인에게 알림
    this.commit((ok) => {
      this.onGrant(n, ok ? { text: ACTIVITY_NAME(a), points: ACTIVITY_POINT(a), quest: !before && after } : { text: `${ACTIVITY_NAME(a)} 인증이 아직 저장되지 않았어요. 운영진에게 알려주세요.` });
      this.onPass(n);
    });
    return true;
  }
  revokeAct(n: number, a: ActivityId) {
    const p = this.pass(n);
    if (!p?.acts[a]) return;
    delete p.acts[a];
    this.flush();
    this.onPass(n);
  }

  coins(n: number, amount: number, text?: string) {
    const p = this.pass(n);
    if (!p || !Number.isFinite(amount)) return;
    p.coins = Math.max(0, p.coins + Math.round(amount));
    this.save();
    if (text && amount > 0) this.onGrant(n, { text, coins: amount });
    this.onPass(n);
  }

  // ---------------------------------------------------------------- 음식

  buy(n: number, food: FoodId): R {
    const p = this.pass(n);
    const def = foodDef(food);
    if (!p || !def) return no('메뉴를 찾을 수 없어요.');
    if (p.coins < def.price) return no(`코인이 모자라요. (${def.price}C 필요, 지금 ${p.coins}C)`);
    if (Object.values(p.inv).reduce((a, b) => a + (b ?? 0), 0) >= 20) return no('가방이 가득 찼어요. 먼저 먹거나 선물해주세요.');
    p.coins -= def.price;
    p.inv[food] = (p.inv[food] ?? 0) + 1;
    this.save();
    this.onPass(n);
    return { ok: true };
  }
  takeFood(n: number, food: FoodId): boolean {
    const p = this.pass(n);
    if (!p || !(p.inv[food]! > 0)) return false;
    p.inv[food]! -= 1;
    if (!p.inv[food]) delete p.inv[food];
    this.save();
    this.onPass(n);
    return true;
  }
  putFood(n: number, food: FoodId) {
    const p = this.pass(n);
    if (!p) return;
    p.inv[food] = (p.inv[food] ?? 0) + 1;
    this.save();
    this.onPass(n);
  }

  // ---------------------------------------------------------------- 수집품

  giveItem(n: number, item: ItemId, name: string): boolean {
    const p = this.pass(n);
    if (!p || p.items.includes(item)) return false;
    p.items.push(item);
    this.save();
    this.onGrant(n, { text: `수집품 · ${name}` });
    this.onPass(n);
    return true;
  }
  setItem(n: number, item: ItemId, on: boolean): R {
    const p = this.pass(n);
    if (!p) return no('등록되지 않은 패스예요.');
    if (!BASE_ITEMS.includes(item)) return no('알 수 없는 아이템이에요.');
    p.items = p.items.filter((x) => x !== item);
    if (on) p.items.push(item);
    this.save();
    this.onPass(n);
    return { ok: true };
  }

  // ---------------------------------------------------------------- 축하 메시지

  private pubWish(w: WishRec): Wish {
    return { id: w.id, nickname: w.anon ? '익명' : w.nickname, anon: w.anon, text: w.text, at: w.at, hearts: w.hearts.length };
  }
  wishes(): Wish[] {
    return this.d.wishes.filter((w) => !w.hidden && !w.pending).map((w) => this.pubWish(w));
  }
  wishesOf(n: number) {
    return {
      mine: this.d.wishes.filter((w) => w.no === n).map((w) => ({ ...this.pubWish(w), pending: w.pending, hidden: w.hidden })),
      hearted: this.d.wishes.filter((w) => w.hearts.includes(n)).map((w) => w.id),
    };
  }
  addWish(n: number, text: string, anon: boolean): R<{ wish: Wish; visible: boolean }> {
    const p = this.pass(n)!;
    if (this.d.wishes.filter((w) => w.no === n).length >= WISH_PER_PERSON) return no(`한 사람이 ${WISH_PER_PERSON}장까지 남길 수 있어요. 이미 쓴 메시지는 고칠 수 있어요.`);
    const w: WishRec = { id: this.id(), no: n, nickname: p.nickname, anon, text, at: Date.now(), hearts: [], hidden: false, pending: this.d.preReview, inEnding: true };
    this.d.wishes.push(w);
    if (!this.flush()) {
      this.d.wishes = this.d.wishes.filter((x) => x !== w);
      return no(SAVE_FAIL);
    }
    return { ok: true, wish: this.pubWish(w), visible: !w.pending };
  }
  editWish(n: number, id: number, text: string, anon: boolean): R<{ wish: Wish; visible: boolean }> {
    const w = this.d.wishes.find((x) => x.id === id && x.no === n);
    if (!w) return no('내가 쓴 메시지만 고칠 수 있어요.');
    w.text = text;
    w.anon = anon;
    if (this.d.preReview) w.pending = true;
    this.save();
    return { ok: true, wish: this.pubWish(w), visible: !w.hidden && !w.pending };
  }
  heartWish(n: number, id: number): R<{ wish: Wish; on: boolean }> {
    const w = this.d.wishes.find((x) => x.id === id && !x.hidden && !x.pending);
    if (!w) return no('메시지를 찾을 수 없어요.');
    const on = !w.hearts.includes(n);
    w.hearts = on ? [...w.hearts, n] : w.hearts.filter((x) => x !== n);
    this.save();
    return { ok: true, wish: this.pubWish(w), on };
  }
  adminWishes(): AdminWish[] {
    return this.d.wishes.map((w) => ({ ...this.pubWish(w), no: w.no, realName: w.nickname, hidden: w.hidden, pending: w.pending, inEnding: w.inEnding }));
  }
  setWish(id: number, set: { hidden?: boolean; pending?: boolean; inEnding?: boolean }): { before: boolean; after: boolean; wish: Wish } | null {
    const w = this.d.wishes.find((x) => x.id === id);
    if (!w) return null;
    const before = !w.hidden && !w.pending;
    if (typeof set.hidden === 'boolean') w.hidden = set.hidden;
    if (typeof set.pending === 'boolean') w.pending = set.pending;
    if (typeof set.inEnding === 'boolean') w.inEnding = set.inEnding;
    this.save();
    return { before, after: !w.hidden && !w.pending, wish: this.pubWish(w) };
  }
  moveWish(id: number, dir: -1 | 1) {
    const i = this.d.wishes.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= this.d.wishes.length) return;
    const a = this.d.wishes;
    [a[i], a[j]] = [a[j], a[i]];
    this.save();
  }
  deleteWish(id: number): Wish | null {
    const w = this.d.wishes.find((x) => x.id === id);
    if (!w) return null;
    this.d.wishes = this.d.wishes.filter((x) => x !== w);
    this.save();
    return this.pubWish(w);
  }
  endingWishes(): Wish[] {
    return this.d.wishes.filter((w) => !w.hidden && !w.pending && w.inEnding).map((w) => this.pubWish(w));
  }

  // ---------------------------------------------------------------- Q&A

  private pubAsk(q: AskRec): Question {
    const replies = (q.replies ?? []).filter((r) => !r.hidden).map((r) => ({ id: r.id, nickname: r.nickname, text: r.text, at: r.at }));
    return { id: q.id, nickname: q.no === null ? '예비 질문' : q.anon ? '익명' : q.nickname, anon: q.anon, preset: q.no === null, text: q.text, at: q.at, likes: q.likes.length, status: q.status, replies };
  }
  /** 4학년만 답글. 학년은 서버에 저장된 패스 기준 */
  replyAsk(n: number, id: number, text: string): R<{ q: Question }> {
    const p = this.pass(n);
    if (!p || p.grade !== 4) return no('4학년 선배님만 답글을 달 수 있어요.');
    const q = this.d.asks.find((x) => x.id === id && !x.hidden);
    if (!q) return no('질문을 찾을 수 없어요.');
    const list = (q.replies ??= []);
    if (list.filter((r) => r.no === n).length >= REPLY_PER_QUESTION) return no(`한 질문에 ${REPLY_PER_QUESTION}개까지 답글을 달 수 있어요.`);
    const r: ReplyRec = { id: this.id(), no: n, nickname: p.nickname, text, at: Date.now(), hidden: false };
    list.push(r);
    if (!this.flush()) {
      q.replies = list.filter((x) => x !== r);
      return no(SAVE_FAIL);
    }
    return { ok: true, q: this.pubAsk(q) };
  }
  hideReply(id: number, reply: number, hidden: boolean): Question | null {
    const q = this.d.asks.find((x) => x.id === id);
    const r = q?.replies?.find((x) => x.id === reply);
    if (!q || !r) return null;
    r.hidden = hidden;
    this.save();
    return this.pubAsk(q);
  }
  asks(): Question[] {
    return this.d.asks.filter((q) => !q.hidden).map((q) => this.pubAsk(q));
  }
  likedAsks(n: number) {
    return this.d.asks.filter((q) => q.likes.includes(n)).map((q) => q.id);
  }
  addAsk(n: number, text: string, anon: boolean): R<{ q: Question }> {
    const p = this.pass(n)!;
    if (this.d.asks.filter((q) => q.no === n).length >= 5) return no('한 사람이 5개까지 질문할 수 있어요.');
    const q: AskRec = { id: this.id(), no: n, nickname: p.nickname, anon, text, at: Date.now(), likes: [], status: 'open', hidden: false };
    this.d.asks.push(q);
    if (!this.flush()) {
      this.d.asks = this.d.asks.filter((x) => x !== q);
      return no(SAVE_FAIL);
    }
    return { ok: true, q: this.pubAsk(q) };
  }
  likeAsk(n: number, id: number): R<{ q: Question; on: boolean }> {
    const q = this.d.asks.find((x) => x.id === id && !x.hidden);
    if (!q) return no('질문을 찾을 수 없어요.');
    if (q.no === n) return no('내 질문에는 공감할 수 없어요.');
    const on = !q.likes.includes(n);
    q.likes = on ? [...q.likes, n] : q.likes.filter((x) => x !== n);
    this.save();
    return { ok: true, q: this.pubAsk(q), on };
  }
  adminAsks(): AdminQuestion[] {
    return this.d.asks.map((q) => ({ ...this.pubAsk(q), no: q.no, realName: q.nickname, hidden: q.hidden, allReplies: (q.replies ?? []).map((r) => ({ id: r.id, nickname: r.nickname, text: r.text, at: r.at, no: r.no, hidden: r.hidden })) }));
  }
  /** 바뀐 질문들 (live 는 하나만) */
  setAsk(id: number, set: { hidden?: boolean; status?: 'open' | 'live' | 'done' }): { q: Question; hidden: boolean }[] {
    const q = this.d.asks.find((x) => x.id === id);
    if (!q) return [];
    const out = [q];
    if (set.status) {
      if (set.status === 'live')
        for (const o of this.d.asks)
          if (o !== q && o.status === 'live') {
            o.status = 'done';
            out.push(o);
          }
      q.status = set.status;
    }
    if (typeof set.hidden === 'boolean') {
      q.hidden = set.hidden;
      if (set.hidden && q.status === 'live') q.status = 'open';
    }
    this.save();
    return out.map((x) => ({ q: this.pubAsk(x), hidden: x.hidden }));
  }
  liveAsk(): Question | null {
    const q = this.d.asks.find((x) => x.status === 'live' && !x.hidden);
    return q ? this.pubAsk(q) : null;
  }

  // ---------------------------------------------------------------- 졸업전시 작품 · 방명록

  private pubWork(w: WorkRec): Work {
    return { ...w, notes: this.d.notes.filter((n) => n.work === w.id && !n.hidden).length };
  }
  works(all = false): Work[] {
    return this.d.works.filter((w) => all || !w.hidden).map((w) => this.pubWork(w));
  }
  setWork(id: number, set: { title?: string; designers?: string[]; desc?: string; hidden?: boolean; inEnding?: boolean; image?: string }): R {
    const w = this.d.works.find((x) => x.id === id);
    if (!w) return no('작품을 찾을 수 없어요.');
    if (set.title) w.title = set.title;
    if (set.designers?.length) w.designers = set.designers;
    if (set.desc) w.desc = set.desc;
    if (typeof set.hidden === 'boolean') w.hidden = set.hidden;
    if (typeof set.inEnding === 'boolean') w.inEnding = set.inEnding;
    if (set.image) w.images = [set.image, ...w.images.filter((x) => x !== set.image)].slice(0, 5);
    this.save();
    return { ok: true };
  }
  seeWork(n: number, id: number): number {
    const p = this.pass(n);
    const visible = this.d.works.filter((w) => !w.hidden);
    if (!p || !visible.some((w) => w.id === id)) return 0;
    if (!p.seen.includes(id)) {
      p.seen.push(id);
      this.save();
      const c = p.seen.filter((x) => visible.some((w) => w.id === x)).length;
      if (c >= 6) this.giveItem(n, 'pin0', '가위 기념 핀');
      if (c >= 12) this.giveItem(n, 'pin1', '바위 기념 핀');
      if (c >= 18) this.giveItem(n, 'pin2', '보 기념 핀');
      if (c >= visible.length) this.giveItem(n, 'tour', '전시 관람 완료 배지');
      this.onPass(n);
    }
    return p.seen.length;
  }
  private pubNote(n: NoteRec): WorkNote {
    return { id: n.id, work: n.work, kind: n.kind, nickname: n.anon ? '익명' : n.nickname, anon: n.anon, text: n.text, at: n.at, hearts: n.hearts.length, answer: n.answer };
  }
  notesOf(work: number, viewer: number | null) {
    const list = this.d.notes.filter((n) => n.work === work && !n.hidden);
    return {
      notes: list.map((n) => this.pubNote(n)).reverse(),
      mine: list.filter((n) => n.no === viewer).map((n) => n.id),
      hearted: list.filter((n) => viewer !== null && n.hearts.includes(viewer)).map((n) => n.id),
    };
  }
  addNote(n: number, work: number, kind: NoteKind, text: string, anon: boolean): R<{ note: WorkNote }> {
    const p = this.pass(n)!;
    const w = this.d.works.find((x) => x.id === work && !x.hidden);
    if (!w) return no('작품을 찾을 수 없어요.');
    if (this.d.notes.filter((x) => x.no === n && x.work === work).length >= 3) return no('한 작품에 3개까지 남길 수 있어요. 다른 작품도 만나보세요!');
    const note: NoteRec = { id: this.id(), work, kind, no: n, nickname: p.nickname, anon, text, at: Date.now(), hearts: [], hidden: false, inEnding: kind !== 'ask', answer: null };
    this.d.notes.push(note);
    if (!this.flush()) {
      this.d.notes = this.d.notes.filter((x) => x !== note);
      return no(SAVE_FAIL);
    }
    this.giveItem(n, 'postcard', '졸업전시 기념 엽서');
    this.giveItem(n, `poster${work}`, `《${w.title}》 디지털 포스터`);
    return { ok: true, note: this.pubNote(note) };
  }
  deleteNote(id: number, byNo: number | null): WorkNote | null {
    const n = this.d.notes.find((x) => x.id === id && (byNo === null || x.no === byNo));
    if (!n) return null;
    this.d.notes = this.d.notes.filter((x) => x !== n);
    this.save();
    return this.pubNote(n);
  }
  heartNote(no_: number, id: number): R<{ note: WorkNote; on: boolean }> {
    const n = this.d.notes.find((x) => x.id === id && !x.hidden);
    if (!n) return no('글을 찾을 수 없어요.');
    const on = !n.hearts.includes(no_);
    n.hearts = on ? [...n.hearts, no_] : n.hearts.filter((x) => x !== no_);
    this.save();
    return { ok: true, note: this.pubNote(n), on };
  }
  setNote(id: number, set: { hidden?: boolean; inEnding?: boolean; answer?: string }): { note: WorkNote; hidden: boolean } | null {
    const n = this.d.notes.find((x) => x.id === id);
    if (!n) return null;
    if (typeof set.hidden === 'boolean') n.hidden = set.hidden;
    if (typeof set.inEnding === 'boolean') n.inEnding = set.inEnding;
    if (typeof set.answer === 'string') n.answer = set.answer || null;
    this.save();
    return { note: this.pubNote(n), hidden: n.hidden };
  }
  adminNotes(): AdminWorkNote[] {
    return this.d.notes.map((n) => ({ ...this.pubNote(n), no: n.no, realName: n.nickname, hidden: n.hidden, inEnding: n.inEnding }));
  }
  get noteCount() {
    return this.d.notes.filter((n) => !n.hidden).length;
  }
  /** 엔딩 작품 장면: 글이 많은 작품에 쏠리지 않도록 작품마다 같은 상한으로 */
  endingWorks(): EndingWork[] {
    return this.d.works
      .filter((w) => !w.hidden && w.inEnding)
      .map((w) => ({
        id: w.id, title: w.title, designers: w.designers, image: w.images[0],
        notes: this.d.notes
          .filter((n) => n.work === w.id && !n.hidden && n.inEnding)
          .sort((a, b) => b.hearts.length - a.hearts.length || a.at - b.at)
          .slice(0, ENDING_NOTES_PER_WORK)
          .map((n) => ({ nickname: n.anon ? '익명' : n.nickname, text: n.text })),
      }));
  }

  // ---------------------------------------------------------------- VR

  vrName(id: string) {
    return this.d.vrGames.find((g) => g.id === id)?.name ?? id;
  }
  vrState(): VrState {
    const best = new Map<string, VrRecord>();
    for (const r of this.d.vrRecords) {
      if (r.score === null) continue;
      const k = `${r.no}:${r.game}`;
      if (!best.has(k) || best.get(k)!.score! < r.score) best.set(k, r);
    }
    return { games: this.d.vrGames, queue: this.d.vrQueue, top: [...best.values()].sort((a, b) => b.score! - a.score!).slice(0, 30) };
  }
  vrJoin(n: number, game: string): R {
    const g = this.d.vrGames.find((x) => x.id === game);
    if (!g?.open) return no('지금은 신청을 받지 않는 게임이에요.');
    if (this.d.vrQueue.some((q) => q.no === n)) return no('이미 대기 중이에요.');
    this.d.vrQueue.push({ id: this.id(), no: n, nickname: this.pass(n)!.nickname, game, status: 'wait', at: Date.now() });
    this.save();
    return { ok: true };
  }
  vrLeave(n: number) {
    this.d.vrQueue = this.d.vrQueue.filter((q) => q.no !== n || q.status === 'play');
    this.save();
  }
  vrPlay(id: number): VrQueueRow | null {
    const q = this.d.vrQueue.find((x) => x.id === id);
    if (!q) return null;
    q.status = 'play';
    this.save();
    return q;
  }
  vrRemove(id: number) {
    this.d.vrQueue = this.d.vrQueue.filter((q) => q.id !== id);
    this.save();
  }
  vrCert(n: number, game: string, score: number | null): R {
    const p = this.pass(n);
    if (!p) return no('등록되지 않은 패스 번호예요. 먼저 참가자를 등록해주세요.');
    if (!this.d.vrGames.some((g) => g.id === game)) return no('VR 게임을 찾을 수 없어요.');
    const firstOfGame = !this.d.vrRecords.some((r) => r.no === n && r.game === game);
    const rec: VrRecord = { id: this.id(), no: n, nickname: p.nickname, game, score, at: Date.now() };
    this.d.vrRecords.push(rec);
    if (!this.flush()) {
      this.d.vrRecords = this.d.vrRecords.filter((r) => r !== rec);
      return no(SAVE_FAIL);
    }
    this.grant(n, 'vr', 'admin');
    if (firstOfGame) this.coins(n, COIN.vr, `${this.vrName(game)} 참여`);
    return { ok: true };
  }

  // ---------------------------------------------------------------- 럭키 드로우

  eligible(p: PassRec) {
    return passStatus(this.actsOf(p)).eligible && !p.excluded && !p.blocked;
  }
  /** 추첨 대상: 자격 확정(잠금) 명단 - 이미 당첨됐거나 부재로 취소된 사람 */
  pool(): number[] {
    const base = this.d.drawPool ?? this.passes().filter((p) => this.eligible(p)).map((p) => p.no);
    return base.filter((n) => {
      const p = this.pass(n);
      return !!p && !p.excluded && !p.blocked && !this.d.winners.some((w) => w.no === n);
    });
  }
  lockPool(v: boolean): R {
    const was = this.d.drawPool;
    this.d.drawPool = v ? this.passes().filter((p) => this.eligible(p)).map((p) => p.no) : null;
    if (!this.flush()) {
      this.d.drawPool = was;
      return no(SAVE_FAIL);
    }
    this.snapshot(v ? 'draw-lock' : 'draw-unlock');
    return { ok: true };
  }
  leftOf(rank: 1 | 2 | 3) {
    return PRIZE_BY_RANK[rank].count - this.d.winners.filter((w) => w.rank === rank && !w.voided).length;
  }
  /** 서버 난수로 한 명 — 모든 대상의 확률이 같음 */
  draw(rank: 1 | 2 | 3): R<{ winner: Winner }> {
    if (this.leftOf(rank) <= 0) return no(`${rank}등 경품은 모두 추첨했어요.`);
    const pool = this.pool();
    if (!pool.length) return no('추첨할 수 있는 참가자가 없어요.');
    const n = pool[randomInt(pool.length)];
    const p = this.pass(n)!;
    const w: WinnerRecord = { id: this.id(), rank, no: n, nickname: p.nickname, at: Date.now(), voided: null, claimed: false };
    this.d.winners.push(w);
    if (!this.flush()) {
      this.d.winners = this.d.winners.filter((x) => x !== w);
      return no(SAVE_FAIL);
    }
    this.snapshot(`win${w.rank}`);
    return { ok: true, winner: { id: w.id, rank, no: n, nickname: w.nickname, at: w.at } };
  }
  winners(): Winner[] {
    return this.d.winners.filter((w) => !w.voided).map(({ id, rank, no: n, nickname, at }) => ({ id, rank, no: n, nickname, at }));
  }

  // ---------------------------------------------------------------- 관리자

  adminPasses(live: (n: number) => { online: boolean; room: string | null }): AdminPass[] {
    return this.passes()
      .sort((a, b) => a.no - b.no)
      .map((p) => {
        const acts = this.actsOf(p);
        const l = live(p.no);
        return {
          no: p.no, nickname: p.nickname, grade: p.grade, gradeText: p.gradeText, online: l.online, bound: !!p.owner, coins: p.coins,
          acts: acts.map((id) => ({ id, by: p.acts[id]!.by, at: p.acts[id]!.at })), ...passStatus(acts), eligible: this.eligible(p), excluded: p.excluded,
          blocked: p.blocked, muted: p.muted, won: this.d.winners.find((w) => w.no === p.no && !w.voided)?.rank ?? null, room: l.room, code: p.code, items: p.items,
        };
      });
  }

  csv(kind: string): string | null {
    const esc = (v: unknown) => {
      let s = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // 엑셀 수식 실행 방지
      return `"${s.replace(/"/g, '""')}"`;
    };
    const t = (ms: number) => (ms ? new Date(ms).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false }) : '');
    const rows = (head: string[], body: unknown[][]) => '﻿' + [head, ...body].map((r) => r.map(esc).join(',')).join('\r\n');
    const name = (w: { anon: boolean; nickname: string }) => (w.anon ? '익명' : w.nickname);
    if (kind === 'wishes') return rows(['번호', '작성자', '메시지', '공감', '숨김', '시각'], this.d.wishes.map((w) => [w.id, name(w), w.text, w.hearts.length, w.hidden ? 'Y' : '', t(w.at)]));
    if (kind === 'asks') return rows(['질문자', '질문', '공감', '상태', '숨김', '시각', '선배님 답글'], this.d.asks.map((q) => [q.no === null ? '예비 질문' : name(q), q.text, q.likes.length, q.status, q.hidden ? 'Y' : '', t(q.at), (q.replies ?? []).filter((r) => !r.hidden).map((r) => `${r.nickname}: ${r.text}`).join('\n')]));
    if (kind === 'notes') {
      const title = new Map(this.d.works.map((w) => [w.id, w]));
      return rows(
        ['작품', '디자이너', '종류', '작성자', '내용', '답변', '공감', '숨김', '시각'],
        [...this.d.notes].sort((a, b) => a.work - b.work || a.at - b.at).map((n) => [title.get(n.work)?.title, title.get(n.work)?.designers.join(' · '), { talk: '감상', cheer: '축하', ask: '질문' }[n.kind], name(n), n.text, n.answer, n.hearts.length, n.hidden ? 'Y' : '', t(n.at)]),
      );
    }
    if (kind === 'passes')
      return rows(['패스', '닉네임', '학년', '포인트', '교류', '자격', '활동', '코인', '첫 입장'], this.passes().map((p) => {
        const a = this.actsOf(p);
        const s = passStatus(a);
        return [p.no, p.nickname, p.grade || p.gradeText || '기타', s.points, s.social ? 'Y' : '', this.eligible(p) ? 'Y' : '', a.map(ACTIVITY_NAME).join(' / '), p.coins, t(p.firstAt)];
      }));
    if (kind === 'winners') return rows(['등수', '경품', '패스', '닉네임', '시각', '취소 사유', '수령'], this.d.winners.map((w) => [w.rank, PRIZE_BY_RANK[w.rank].name, w.no, w.nickname, t(w.at), w.voided, w.claimed ? 'Y' : '']));
    if (kind === 'vr') return rows(['패스', '닉네임', '게임', '점수', '시각'], this.d.vrRecords.map((r) => [r.no, r.nickname, this.vrName(r.game), r.score, t(r.at)]));
    return null;
  }
}
