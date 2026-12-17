/** 게임 엔진 공통: 방(RoomManager)이 엔진을 만들고 틱·입력·보기 상태를 중계합니다 */
import { MOVE_SPEED } from '../../shared/constants';
import type { CollisionGrid } from '../../shared/grid';
import type { ArenaState, GameAct, GameChat, GameDelta, GameResult, GameView, Hand } from '../../shared/level';
import type { ActResult, Dir, Grade, MoveInput } from '../../shared/protocol';

export interface GP {
  id: number;
  nickname: string;
  look: number;
  grade: Grade;
}

export interface Outcome {
  result: GameResult;
  /** 실제로 참여를 마친 사람 → 활동 인증·코인 */
  done: number[];
  winners: number[];
  /** 가위바위보: 마지막에 낸 손 (기념 핀) */
  hands?: Record<number, Hand>;
}

export interface Host {
  /** 사람마다 가려진 화면을 다시 보냄 */
  views(): void;
  viewTo(id: number): void;
  delta(d: GameDelta, only?: number[]): void;
  chat(c: Omit<GameChat, 'at'>, only?: number[]): void;
  finish(o: Outcome): void;
  /** 힐링 게임: 작업량 기준 달성 */
  healed(id: number): void;
  correct(id: number, x: number, y: number): void;
}

export const OK: ActResult = { ok: true };
export const fail = (reason: string): ActResult => ({ ok: false, reason });
export const shuffle = <T>(a: T[]): T[] => {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
};

export abstract class Engine {
  protected players = new Map<number, GP>();
  protected away = new Set<number>();
  over = false;

  constructor(protected host: Host, list: GP[]) {
    for (const p of list) this.players.set(p.id, p);
  }

  /** 생성 직후 호출 */
  start() {}
  abstract view(viewer: number | null): GameView;
  act(_id: number, _a: GameAct): ActResult {
    return fail('지금은 할 수 없어요.');
  }
  move(_id: number, _m: MoveInput) {}
  /** 초당 TICK_HZ 회 */
  tick(_now: number, _dt: number) {}
  /** 아레나 프레임 (null = 보낼 것 없음) */
  frame(_viewer: number | null): { p: ArenaState[]; x?: number[][] } | null {
    return null;
  }
  get arena() {
    return false;
  }
  gridOk(_id: number, _x: number, _y: number) {
    return true;
  }
  has(id: number) {
    return this.players.has(id);
  }
  /** 진행 중 참가 (힐링 게임·갤러리) */
  join(_p: GP): boolean {
    return false;
  }
  leave(id: number) {
    this.players.delete(id);
    this.away.delete(id);
  }
  setAway(id: number, v: boolean) {
    if (v) this.away.add(id);
    else this.away.delete(id);
  }
  /** 지금 말할 수 있는 채널 (null = 말할 수 없음) */
  chatChannel(_id: number): { ch: GameChat['ch']; to?: number[]; block?: string } {
    return { ch: 'room' };
  }
  stop() {
    this.over = true;
  }
}

// ------------------------------------------------------------------ 이동형 게임

export interface Mover {
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  lastAt: number;
  /** 실제 이동한 거리 (무활동 판정) */
  dist: number;
  win: number;
  count: number;
  /** 쌓인 이동 허용 거리 */
  budget?: number;
}

export abstract class ArenaEngine extends Engine {
  protected mv = new Map<number, Mover>();
  override get arena() {
    return true;
  }
  protected abstract grid(): CollisionGrid;
  /** 연습 봇이 자기 위치를 읽을 때만 사용 */
  pos(id: number) {
    return this.mv.get(id) ?? null;
  }
  gridOk(id: number, x: number, y: number) {
    return this.canStand(id, x, y);
  }
  protected speed(_id: number) {
    return MOVE_SPEED * 1.25;
  }
  protected canStand(_id: number, x: number, y: number) {
    return this.grid().canStand(x, y);
  }
  protected onMove(_id: number, _from: { x: number; y: number }, _m: Mover) {}

  protected spawn(id: number, at: { x: number; y: number }, dir: Dir = 0) {
    const g = this.grid().nearest(at.x, at.y, 60) ?? at;
    this.mv.set(id, { x: g.x, y: g.y, dir, moving: false, lastAt: Date.now(), dist: 0, win: 0, count: 0 });
  }
  override leave(id: number) {
    super.leave(id);
    this.mv.delete(id);
  }

  override move(id: number, [x, y, dir, moving]: MoveInput) {
    const m = this.mv.get(id);
    if (!m || this.over) return;
    const now = Date.now();
    if (now - m.win > 1000) {
      m.win = now;
      m.count = 0;
    }
    if (++m.count > 40) return;
    const sp = this.speed(id);
    const dt = Math.min(1, (now - m.lastAt) / 1000);
    m.lastAt = now;
    const d = Math.hypot(x - m.x, y - m.y);
    m.budget = Math.min(sp * 1.6 + 16, (m.budget ?? 16) + sp * dt * 1.6);
    if (sp <= 0 || d > m.budget || !this.canStand(id, x, y)) {
      if (d > 0.5) this.host.correct(id, m.x, m.y);
      m.moving = false;
      return;
    }
    m.budget = Math.max(16, m.budget - d);
    const from = { x: m.x, y: m.y };
    m.x = x;
    m.y = y;
    m.dir = dir;
    m.moving = !!moving;
    m.dist += d;
    if (d > 0) this.onMove(id, from, m);
  }

  protected st(id: number, flag = 0): ArenaState {
    const m = this.mv.get(id)!;
    return [id, Math.round(m.x * 10) / 10, Math.round(m.y * 10) / 10, m.dir, m.moving ? 1 : 0, flag];
  }
}
