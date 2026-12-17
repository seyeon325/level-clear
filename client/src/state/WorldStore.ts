/**
 * 클라이언트 상태 저장소.
 *  - 마을: 참가자 목록과 위치 샘플(보간용)
 *  - 행사: 내 패스, 행사 모드·추첨·엔딩, 게임 방, 축하 메시지, Q&A, 작품
 * 화면(Phaser)과 UI 는 이 저장소만 바라봅니다.
 */
import { INTERP_MAX_MS, INTERP_MIN_MS, TICK_HZ } from '../../../shared/constants';
import {
  DRAW_IDLE, ENDING_OFF, DEFAULT_SCHEDULE,
  type ArenaFrame, type EndingWork, type EventState, type GameChat, type GameDelta, type GameView, type MyPass, type Question, type RoomSummary, type RoomView, type Wish, type Work, type WorkNote,
} from '../../../shared/level';
import type {
  ChatMessage, Dir, FoodId, FxEvent, JoinOk, LeaveReason, PlayerInfo, PlayerPatch, PlayerState, PresenceStatus, RequestEvent, RoomSnapshot,
} from '../../../shared/protocol';
import type { EmoteId, PoseId } from '../../../shared/social';
import type { GameSocket } from '../net/Network';
import { Emitter } from './Emitter';

export interface Sample {
  t: number;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
}
export interface PlayerEntry {
  info: PlayerInfo;
  samples: Sample[];
}
export interface Got {
  text: string;
  coins?: number;
  points?: number;
  quest?: boolean;
}

type StoreEvents = {
  reset: [];
  join: [PlayerInfo];
  leave: [PlayerInfo, LeaveReason];
  status: [PlayerInfo, PresenceStatus];
  count: [number];
  correct: [number, number];
  patch: [PlayerInfo, PlayerPatch];
  eat: [PlayerInfo, FoodId];
  chat: [ChatMessage];
  emote: [PlayerInfo, EmoteId];
  pose: [PlayerInfo, PoseId, number];
  fx: [FxEvent];
  req: [RequestEvent];
  info: [string];
  fireQ: [string];
  notice: [string];
  muted: [boolean];
  table: [];
  pass: [MyPass, MyPass | null];
  got: [Got];
  event: [EventState, EventState];
  rooms: [RoomSummary[]];
  room: [RoomView | null, RoomView | null, string | undefined];
  view: [GameView | null, GameView | null];
  frame: [ArenaFrame];
  delta: [GameDelta];
  gchat: [GameChat];
  wish: ['add' | 'upd' | 'del', Wish];
  ask: ['add' | 'upd' | 'del', Question];
  elist: [];
  wnote: ['add' | 'upd' | 'del', WorkNote];
  works: [Work[]];
};

const TICK_MS = 1000 / TICK_HZ;
const EVENT0: EventState = {
  mode: 'entry', screen: 'start', roomsLocked: false, closedGames: [], bots: true, online: 0, wishes: 0, schedule: DEFAULT_SCHEDULE, qaLive: null, vr: { games: [], queue: [], top: [] }, draw: DRAW_IDLE, ending: ENDING_OFF, workNotes: 0,
};

function upsert<T extends { id: number }>(list: T[], op: 'add' | 'upd' | 'del', v: T) {
  const i = list.findIndex((x) => x.id === v.id);
  if (op === 'del') {
    if (i >= 0) list.splice(i, 1);
  } else if (i >= 0) list[i] = v;
  else list.push(v);
}

export class WorldStore extends Emitter<StoreEvents> {
  readonly players = new Map<number, PlayerEntry>();
  selfId: number | null = null;
  muted = false;
  pass: MyPass | null = null;
  ev: EventState = EVENT0;
  room: RoomView | null = null;
  view: GameView | null = null;
  rooms: RoomSummary[] = [];
  wishes: Wish[] = [];
  asks: Question[] = [];
  works: Work[] = [];
  tableFood: Record<string, FoodId> = {};
  /** 엔딩용 목록 */
  endWishes: Wish[] = [];
  endWorks: EndingWork[] = [];
  /** 로컬 시각 - 서버 시각 (지연 포함 추정치) */
  private offset: number | null = null;

  bind(socket: GameSocket) {
    socket.on('s', (t, states) => this.onStates(t, states));
    socket.on('pj', (info) => this.add(info, true));
    socket.on('pl', (id, reason) => {
      const e = this.players.get(id);
      if (!e) return;
      this.players.delete(id);
      this.emit('leave', e.info, reason);
      this.emit('count', this.onlineCount);
    });
    socket.on('ps', (id, status) => {
      const e = this.players.get(id);
      if (!e) return;
      e.info.status = status;
      if (status === 'away') e.info.moving = false;
      this.emit('status', e.info, status);
      this.emit('count', this.onlineCount);
    });
    socket.on('cx', (x, y) => this.emit('correct', x, y));
    socket.on('pu', (id, patch) => {
      const e = this.players.get(id);
      if (!e) return;
      Object.assign(e.info, patch);
      if (patch.x !== undefined && patch.y !== undefined) {
        const t = this.serverNow();
        e.samples = [{ t, x: patch.x, y: patch.y, dir: e.info.dir, moving: false }];
      }
      this.emit('patch', e.info, patch);
    });
    socket.on('pe', (id, food) => {
      const e = this.players.get(id);
      if (e) this.emit('eat', e.info, food);
    });
    socket.on('world', (w) => this.setWorld(w));
    socket.on('tf', (t) => {
      this.tableFood = t;
      this.emit('table');
    });
    socket.on('chat', (m) => this.emit('chat', m));
    socket.on('emote', (id, kind) => {
      const e = this.players.get(id);
      if (e) this.emit('emote', e.info, kind);
    });
    socket.on('pose', (id, kind, at) => {
      const e = this.players.get(id);
      if (e) this.emit('pose', e.info, kind, at);
    });
    socket.on('fx', (ev) => this.emit('fx', ev));
    socket.on('req', (r) => this.emit('req', r));
    socket.on('info', (t) => this.emit('info', t));
    socket.on('fireQ', (q) => this.emit('fireQ', q));
    socket.on('notice', (t) => this.emit('notice', t));
    socket.on('muted', (m) => {
      this.muted = m;
      this.emit('muted', m);
    });
    socket.on('me', (p) => this.setPass(p));
    socket.on('got', (g) => this.emit('got', g));
    socket.on('ev', (e) => this.setEvent(e));
    socket.on('rooms', (l) => {
      this.rooms = l;
      this.emit('rooms', l);
    });
    socket.on('room', (r, why) => this.setRoom(r, why));
    socket.on('gv', (v) => this.setView(v));
    socket.on('gs', (f) => this.emit('frame', f));
    socket.on('gd', (d) => this.emit('delta', d));
    socket.on('gc', (c) => this.emit('gchat', c));
    socket.on('wish', (op, w) => {
      upsert(this.wishes, op, w);
      this.emit('wish', op, w);
    });
    socket.on('ask', (op, q) => {
      upsert(this.asks, op, q);
      this.emit('ask', op, q);
    });
    socket.on('elist', (w, works) => {
      this.endWishes = w;
      this.endWorks = works;
      this.emit('elist');
    });
    socket.on('wnote', (op, n) => this.emit('wnote', op, n));
    socket.on('works', (l) => this.setWorks(l));
  }

  setWorks(l: Work[]) {
    this.works = l;
    this.emit('works', l);
  }
  setPass(p: MyPass) {
    const prev = this.pass;
    this.pass = p;
    this.emit('pass', p, prev);
  }
  setEvent(e: EventState) {
    const prev = this.ev;
    this.ev = e;
    this.emit('event', e, prev);
  }
  private setRoom(r: RoomView | null, why?: string) {
    const prev = this.room;
    this.room = r;
    if (!r || r.phase === 'lobby') this.setView(null);
    this.emit('room', r, prev, why);
  }
  private setView(v: GameView | null) {
    const prev = this.view;
    if (!v && !prev) return;
    this.view = v;
    this.emit('view', v, prev);
  }

  /** 마을 전체 상태 새로 받기 (입장·재접속·게임에서 돌아올 때) */
  setWorld(w: RoomSnapshot) {
    this.players.clear();
    this.offset = Date.now() - w.serverTime;
    this.tableFood = w.tableFood ?? {};
    for (const p of w.players) this.add(p, false);
    this.emit('reset');
    this.emit('table');
    this.emit('count', this.onlineCount);
  }
  /** 참가자 입장·복귀 */
  entered(res: JoinOk) {
    this.selfId = res.selfId;
    this.muted = res.muted;
    this.setWorld(res.world);
    this.setPass(res.pass);
    this.setEvent(res.event);
    this.rooms = res.rooms;
    this.emit('rooms', res.rooms);
    const prev = this.room;
    this.room = res.room;
    this.emit('room', res.room, prev, undefined);
    this.setView(res.view);
  }

  get self(): PlayerInfo | null {
    return this.selfId == null ? null : this.players.get(this.selfId)?.info ?? null;
  }
  get onlineCount() {
    let n = 0;
    for (const e of this.players.values()) if (e.info.status === 'online') n++;
    return n;
  }
  /** 엔딩 연출 중 (캐릭터가 트리 앞에 모여 있음) */
  get endingOn() {
    const p = this.ev.ending.phase;
    return p !== 'off' && p !== 'soon';
  }
  get frozen() {
    return this.endingOn && this.ev.ending.phase !== 'title' && !this.ev.ending.preview;
  }

  serverNow(now = Date.now()) {
    return now - (this.offset ?? 0);
  }
  /** 보간에 사용할 '서버 기준' 렌더 시각 */
  renderTime(now = Date.now()) {
    const want = (this.offset ?? 0) + this.delay;
    const dt = now - this.lagAt;
    this.lagAt = now;
    const d = want - this.lag;
    // 목표가 바뀌어도 한 번에 건너뛰지 않고, 재생 속도를 최대 10%만 조절해 따라감
    if (dt < 0 || dt > 1000 || Math.abs(d) > 800) this.lag = want;
    else this.lag += Math.max(-dt * 0.1, Math.min(dt * 0.1, d));
    return now - this.lag;
  }
  private lag = 0;
  private lagAt = 0;
  /** 최근 패킷 도착이 얼마나 들쭉날쭉한지 (ms) */
  private jitter = 0;
  private get delay() {
    return Math.min(INTERP_MAX_MS, Math.max(INTERP_MIN_MS, TICK_MS * 1.4 + this.jitter));
  }
  /** 게임 프레임에서도 시각 차이를 계속 보정 */
  syncClock(t: number) {
    const o = Date.now() - t;
    if (this.offset == null || o < this.offset) this.offset = o;
    else this.offset += (o - this.offset) * 0.004;
    const late = o - this.offset;
    this.jitter = late > this.jitter ? this.jitter + (late - this.jitter) * 0.5 : this.jitter * 0.992;
  }

  private add(info: PlayerInfo, announce: boolean) {
    const existing = this.players.get(info.id);
    const t = this.serverNow();
    const sample: Sample = { t, x: info.x, y: info.y, dir: info.dir, moving: info.moving };
    if (existing) {
      existing.info = info;
      existing.samples = [sample];
      return;
    }
    this.players.set(info.id, { info, samples: [sample] });
    if (announce) {
      this.emit('join', info);
      this.emit('count', this.onlineCount);
    }
  }

  private onStates(t: number, states: PlayerState[]) {
    this.syncClock(t);
    for (const [id, x, y, dir, moving] of states) {
      const e = this.players.get(id);
      if (!e) continue;
      e.info.x = x;
      e.info.y = y;
      e.info.dir = dir;
      e.info.moving = !!moving;
      if (id === this.selfId) continue;
      pushSample(e.samples, { t, x, y, dir, moving: !!moving });
    }
  }

  sample(e: PlayerEntry, renderT: number): Sample {
    return sampleAt(e.samples, renderT) ?? { t: renderT, x: e.info.x, y: e.info.y, dir: e.info.dir, moving: false };
  }
}

export function pushSample(s: Sample[], v: Sample) {
  const last = s[s.length - 1];
  // 한동안 멈춰 있다가 움직이기 시작하면, 직전 위치를 한 틱 전에 복제해 끊김 방지
  if (last && !last.moving && v.t - last.t > TICK_MS * 1.5) s.push({ ...last, t: v.t - TICK_MS });
  s.push(v);
  if (s.length > 40) s.splice(0, s.length - 40);
}

/** 렌더 시각 기준으로 보간된 위치 */
export function sampleAt(s: Sample[], renderT: number): Sample | null {
  if (!s.length) return null;
  while (s.length > 2 && s[1].t <= renderT) s.shift();
  const a = s[0];
  const b = s[1];
  if (!b || renderT <= a.t) return !b && renderT - a.t > 250 ? { ...a, moving: false } : a;
  const span = Math.max(1, b.t - a.t);
  let k = Math.max(0, (renderT - a.t) / span);
  // 순간 이동(부활·자리 이동)은 미끄러지지 않게 바로 옮김
  if (Math.hypot(b.x - a.x, b.y - a.y) / span > 0.45) k = k > 0 ? 1 : 0;
  else if (k > 1) {
    // 다음 패킷이 늦으면 가던 방향으로 잠깐만 이어서 걷게 함
    const late = renderT - b.t;
    if (!b.moving) k = 1;
    else if (late < 400) k = 1 + Math.min(late, 110) / span;
    else return { ...b, t: renderT, moving: false };
  }
  return { t: renderT, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, dir: k < 0.5 ? a.dir : b.dir, moving: b.moving || a.moving };
}
