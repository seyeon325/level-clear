/**
 * 게임 방 관리 — 방마다 독립된 엔진·타이머를 가지며 서로의 상태를 건드리지 않습니다.
 *  - 대기실에 있는 동안은 마을에 그대로 있고, 게임이 시작되면 마을 채널에서 빠집니다(필요한 데이터만 받도록).
 *  - 갤러리('expo')도 같은 구조를 쓰는 상설 공간입니다.
 */
import { randomInt } from 'node:crypto';
import { TICK_HZ } from '../shared/constants';
import {
  GAME_BY_ID, HEAL_GOAL, type GameAct, type GameChat, type GameId, type GameResult, type Hand, type RoomOpts, type RoomPhase, type RoomSummary, type RoomView, type SpaceId,
} from '../shared/level';
import type { ActResult, Grade, MoveInput, ServerToClientEvents } from '../shared/protocol';
import { DigGame, DodgeGame, ExpoHall, HideGame, SnowGame, TerritoryGame } from './games/arena';
import { fail, OK, type Engine, type GP, type Host, type Outcome } from './games/base';
import { MafiaGame } from './games/mafia';
import { LiarGame, OmokGame, RpsGame } from './games/table';

interface Member extends GP {
  gradeText: string;
  ready: boolean;
  spectator: boolean;
  away: boolean;
}
interface GRoom {
  id: number;
  game: SpaceId;
  title: string;
  max: number;
  code: string | null;
  hostId: number;
  members: Map<number, Member>;
  phase: RoomPhase;
  engine: Engine | null;
  result: GameResult | null;
  opts: RoomOpts;
  emptyAt: number;
  lastTick: number;
}

export interface RoomHooks {
  emitTo<E extends keyof ServerToClientEvents>(playerId: number, ev: E, ...args: Parameters<ServerToClientEvents[E]>): void;
  volatileTo<E extends keyof ServerToClientEvents>(playerId: number, ev: E, ...args: Parameters<ServerToClientEvents[E]>): void;
  profile(playerId: number): { nickname: string; look: number; grade: Grade; gradeText: string } | null;
  /** 게임 화면으로 들어감/나옴 (마을 채널 구독 전환) */
  enterGame(playerId: number, game: SpaceId): void;
  exitGame(playerId: number): void;
  /** 새 게임을 시작할 수 없는 이유 */
  startBlock(): string | null;
  finished(game: GameId, o: Outcome): void;
  healed(game: GameId, playerId: number): void;
  listChanged(): void;
  /** 행사 스크린의 관전용 */
  log(msg: string): void;
}

export class RoomManager {
  private rooms = new Map<number, GRoom>();
  private of = new Map<number, number>();
  private nextId = 1;
  private timer: NodeJS.Timeout;
  readonly expo: GRoom;

  constructor(private hooks: RoomHooks) {
    this.expo = this.make('expo', '애프터 갤러리', 200, null, 0, {});
    this.expo.phase = 'playing';
    this.expo.engine = new ExpoHall(this.host(this.expo));
    this.timer = setInterval(() => this.tick(), 1000 / TICK_HZ);
    this.timer.unref();
  }

  stop() {
    clearInterval(this.timer);
  }

  private make(game: SpaceId, title: string, max: number, code: string | null, hostId: number, opts: RoomOpts): GRoom {
    const r: GRoom = { id: this.nextId++, game, title, max, code, hostId, members: new Map(), phase: 'lobby', engine: null, result: null, opts, emptyAt: 0, lastTick: Date.now() };
    this.rooms.set(r.id, r);
    return r;
  }

  roomOf(pid: number): GRoom | null {
    const id = this.of.get(pid);
    return id === undefined ? null : this.rooms.get(id) ?? null;
  }

  // ---------------------------------------------------------------- 보기

  private playersOf(r: GRoom) {
    return [...r.members.values()].filter((m) => !m.spectator);
  }
  list(): RoomSummary[] {
    return [...this.rooms.values()].filter((r) => r !== this.expo).map((r) => {
      const ps = this.playersOf(r);
      return {
        id: r.id, game: r.game as GameId, title: r.title, phase: r.phase, count: ps.length, max: r.max, locked: !!r.code, spectators: r.members.size - ps.length,
        host: r.members.get(r.hostId)?.nickname ?? '', members: ps.map((m) => m.nickname), ids: ps.map((m) => m.id),
      };
    });
  }
  view(r: GRoom): RoomView {
    return {
      id: r.id, game: r.game, title: r.title, phase: r.phase, max: r.max, hostId: r.hostId, code: r.code, result: r.result, opts: r.opts,
      members: r === this.expo ? [] : [...r.members.values()].map(({ id, nickname, grade, gradeText, look, ready, spectator, away }) => ({ id, nickname, grade, gradeText, look, ready, spectator, away })),
    };
  }
  snapshotFor(pid: number): { room: RoomView | null; view: ReturnType<Engine['view']> | null } {
    const r = this.roomOf(pid);
    return r ? { room: this.view(r), view: this.inGame(r, pid) ? r.engine!.view(this.viewerId(r, pid)) : null } : { room: null, view: null };
  }
  private viewerId(r: GRoom, pid: number) {
    return r.members.get(pid)?.spectator ? null : pid;
  }
  private inGame(r: GRoom, pid: number) {
    return !!r.engine && r.phase !== 'lobby' && r.members.has(pid);
  }
  isPlaying(pid: number) {
    const r = this.roomOf(pid);
    return !!r && this.inGame(r, pid);
  }
  private push(r: GRoom) {
    if (r === this.expo) return;
    const v = this.view(r);
    for (const m of r.members.values()) this.hooks.emitTo(m.id, 'room', v);
    this.hooks.listChanged();
  }

  // ---------------------------------------------------------------- 엔진 ↔ 방

  private host(r: GRoom): Host {
    const all = () => [...r.members.keys()];
    return {
      views: () => {
        if (!r.engine) return;
        for (const id of all()) this.hooks.emitTo(id, 'gv', r.engine.view(this.viewerId(r, id)));
      },
      viewTo: (id) => r.engine && this.hooks.emitTo(id, 'gv', r.engine.view(this.viewerId(r, id))),
      delta: (d, only) => (only ?? all()).forEach((id) => this.hooks.emitTo(id, 'gd', d)),
      chat: (c, only) => {
        const msg: GameChat = { ...c, at: Date.now() };
        (only ?? all()).forEach((id) => this.hooks.emitTo(id, 'gc', msg));
      },
      correct: (id, x, y) => this.hooks.emitTo(id, 'cx', x, y),
      healed: (id) => this.hooks.healed(r.game as GameId, id),
      finish: (o) => {
        if (r.phase !== 'playing') return;
        r.phase = 'result';
        r.result = o.result;
        for (const m of r.members.values()) m.ready = false;
        this.hooks.finished(r.game as GameId, o);
        this.push(r);
      },
    };
  }

  private build(r: GRoom): Engine {
    const list: GP[] = this.playersOf(r).map(({ id, nickname, look, grade }) => ({ id, nickname, look, grade }));
    const h = this.host(r);
    switch (r.game) {
      case 'mafia': return new MafiaGame(h, list);
      case 'hide': return new HideGame(h, list, r.opts);
      case 'snow': return new SnowGame(h, list);
      case 'dig': return new DigGame(h, list, r.opts);
      case 'territory': return new TerritoryGame(h, list);
      case 'liar': return new LiarGame(h, list);
      case 'dodge': return new DodgeGame(h, list);
      case 'omok': return new OmokGame(h, list);
      case 'rps': return new RpsGame(h, list);
      default: throw new Error(`unknown game ${r.game}`);
    }
  }

  private tick() {
    const now = Date.now();
    for (const r of [...this.rooms.values()]) {
      const dt = Math.min(0.2, (now - r.lastTick) / 1000);
      r.lastTick = now;
      const e = r.engine;
      if (!e) continue;
      try {
        if (!e.over) e.tick(now, dt);
        if (e.arena && r.members.size) {
          // 시야 제한이 없는 게임은 한 프레임을 모두에게 공유
          const shared = r.game !== 'hide' ? e.frame(null) : null;
          for (const m of r.members.values()) {
            if (m.away) continue;
            const f = shared ?? e.frame(this.viewerId(r, m.id));
            if (f) this.hooks.volatileTo(m.id, 'gs', { t: now, p: f.p, x: f.x });
          }
        }
      } catch (err) {
        // 한 방의 오류가 다른 방·서버로 번지지 않게
        console.error(`[방 ${r.id} ${r.game}]`, err);
        if (r !== this.expo) this.close(r.id, '방에 문제가 생겨 닫혔어요.');
      }
    }
  }

  // ---------------------------------------------------------------- 참가자 동작

  create(pid: number, game: GameId, title: string, max: number, priv: boolean, opts: RoomOpts): ActResult {
    const def = GAME_BY_ID[game];
    if (!def) return fail('알 수 없는 게임이에요.');
    if (this.of.has(pid)) return fail('먼저 지금 있는 방에서 나와주세요.');
    const block = this.hooks.startBlock();
    if (block) return fail(block);
    if (this.rooms.size > 60) return fail('방이 너무 많아요. 기존 방에 참여해주세요.');
    const m = Math.max(def.min, Math.min(def.max, Math.round(max) || def.max));
    const r = this.make(game, title, m, priv ? String(randomInt(1000, 10000)) : null, pid, this.cleanOpts(opts));
    const ok = this.add(r, pid, false);
    if (!ok.ok) {
      this.rooms.delete(r.id);
      return ok;
    }
    this.push(r);
    this.hooks.log(`방 개설: ${def.name} “${title}”`);
    return OK;
  }
  private cleanOpts(o: RoomOpts | undefined): RoomOpts {
    const s = Number(o?.seekers);
    return { seekers: s === 1 || s === 2 ? s : 0, dig: o?.dig === 'sort' ? 'sort' : 'search' };
  }

  private add(r: GRoom, pid: number, spectator: boolean): ActResult {
    const p = this.hooks.profile(pid);
    if (!p) return fail('먼저 마을에 입장해주세요.');
    r.members.set(pid, { id: pid, ...p, ready: r.hostId === pid, spectator, away: false });
    this.of.set(pid, r.id);
    r.emptyAt = 0;
    return OK;
  }

  join(pid: number, roomId: number, code: string | undefined, spectate: boolean): ActResult {
    const r = this.rooms.get(roomId);
    if (!r || r === this.expo) return fail('방이 사라졌어요. 다른 방을 골라주세요.');
    if (this.of.get(pid) === roomId) return OK;
    if (this.of.has(pid)) return fail('먼저 지금 있는 방에서 나와주세요.');
    if (r.code && code !== r.code) return fail('입장 코드가 맞지 않아요.');
    const def = GAME_BY_ID[r.game as GameId];
    const full = this.playersOf(r).length >= r.max;
    const running = r.phase === 'playing' && !def.healing;
    const spec = spectate || running;
    if (!spec && full) return fail('방이 꽉 찼어요. 관전으로 들어갈 수 있어요.');
    if (spec && r.members.size - this.playersOf(r).length >= 20) return fail('관전 자리가 꽉 찼어요.');
    const ok = this.add(r, pid, spec);
    if (!ok.ok) return ok;
    if (r.phase !== 'lobby') {
      this.hooks.enterGame(pid, r.game);
      if (!spec && def.healing && r.phase === 'playing') {
        const { id, nickname, look, grade } = r.members.get(pid)!;
        r.engine!.join({ id, nickname, look, grade });
      }
    }
    this.push(r);
    if (this.inGame(r, pid)) this.hooks.emitTo(pid, 'gv', r.engine!.view(this.viewerId(r, pid)));
    return OK;
  }

  enterExpo(pid: number): ActResult {
    const r = this.expo;
    if (this.of.has(pid)) return fail('먼저 지금 있는 방에서 나와주세요.');
    const ok = this.add(r, pid, false);
    if (!ok.ok) return ok;
    this.hooks.enterGame(pid, 'expo');
    this.hooks.emitTo(pid, 'room', this.view(r));
    const { id, nickname, look, grade } = r.members.get(pid)!;
    r.engine!.join({ id, nickname, look, grade });
    return OK;
  }
  inExpo(pid: number) {
    return this.of.get(pid) === this.expo.id;
  }

  leave(pid: number, why?: string) {
    const r = this.roomOf(pid);
    this.of.delete(pid);
    if (!r) return;
    const wasPlaying = this.inGame(r, pid);
    const m = r.members.get(pid);
    r.members.delete(pid);
    // 엔진이 결과를 낼 수 있으므로 방에서 먼저 빼고 알림
    if (r.engine && m && !m.spectator) r.engine.leave(pid);
    this.hooks.emitTo(pid, 'room', null, why);
    if (wasPlaying) this.hooks.exitGame(pid);
    if (r === this.expo) return;
    if (r.hostId === pid) this.passHost(r);
    if (!r.members.size) this.drop(r);
    else if (r.phase === 'playing' && !this.playersOf(r).length) this.close(r.id, '참가자가 모두 나가서 방이 닫혔어요.');
    else this.push(r);
  }
  private passHost(r: GRoom) {
    const next = this.playersOf(r).find((m) => !m.away) ?? this.playersOf(r)[0] ?? [...r.members.values()][0];
    if (!next) return;
    r.hostId = next.id;
    next.ready = true;
    this.hooks.emitTo(next.id, 'info', '이제 내가 방장이에요.');
  }
  private drop(r: GRoom) {
    r.engine?.stop();
    this.rooms.delete(r.id);
    this.hooks.listChanged();
  }

  ready(pid: number, v: boolean): ActResult {
    const r = this.roomOf(pid);
    const m = r?.members.get(pid);
    if (!r || !m || r === this.expo) return fail('방에 있지 않아요.');
    if (m.spectator) {
      // 관전자가 '참가하기'
      if (r.phase === 'playing') return fail('이번 판이 끝난 뒤에 참가할 수 있어요.');
      if (this.playersOf(r).length >= r.max) return fail('참가 자리가 꽉 찼어요.');
      m.spectator = false;
    }
    m.ready = v;
    this.push(r);
    return OK;
  }

  start(pid: number): ActResult {
    const r = this.roomOf(pid);
    if (!r || r === this.expo) return fail('방에 있지 않아요.');
    if (r.hostId !== pid) return fail('방장만 시작할 수 있어요.');
    if (r.phase === 'playing') return fail('이미 진행 중이에요.');
    const block = this.hooks.startBlock();
    if (block) return fail(block);
    const def = GAME_BY_ID[r.game as GameId];
    const ps = this.playersOf(r);
    if (ps.length < def.min) return fail(`${def.min}명부터 시작할 수 있어요. (지금 ${ps.length}명)`);
    const wait = ps.filter((m) => m.id !== pid && !m.ready && !m.away);
    if (!def.healing && wait.length) return fail(`아직 준비 중인 사람이 있어요: ${wait.map((m) => m.nickname).join(', ')}`);
    // 연결이 끊긴 사람은 빼고 시작
    for (const m of ps) if (m.away) this.leave(m.id, '연결이 끊긴 사이에 게임이 시작됐어요.');
    if (this.playersOf(r).length < def.min) return fail(`${def.min}명부터 시작할 수 있어요.`);
    const fromLobby = r.phase === 'lobby';
    r.engine?.stop();
    r.phase = 'playing';
    r.result = null;
    r.engine = this.build(r);
    if (fromLobby) for (const m of r.members.values()) this.hooks.enterGame(m.id, r.game);
    this.push(r);
    r.engine.start();
    for (const m of r.members.values()) this.hooks.emitTo(m.id, 'gv', r.engine.view(this.viewerId(r, m.id)));
    this.hooks.log(`게임 시작: ${def.name} “${r.title}” ${this.playersOf(r).length}명`);
    return OK;
  }

  /** 결과 화면에서 대기실로 */
  again(pid: number): ActResult {
    const r = this.roomOf(pid);
    if (!r || r === this.expo) return fail('방에 있지 않아요.');
    if (r.phase !== 'result') return fail('아직 게임이 끝나지 않았어요.');
    if (r.hostId !== pid) return fail('방장이 대기실로 돌아가면 함께 이동해요.');
    r.engine?.stop();
    r.engine = null;
    r.phase = 'lobby';
    r.result = null;
    for (const m of r.members.values()) m.ready = m.id === r.hostId;
    for (const m of r.members.values()) this.hooks.exitGame(m.id);
    this.push(r);
    return OK;
  }

  give(pid: number, to: number): ActResult {
    const r = this.roomOf(pid);
    if (!r || r.hostId !== pid) return fail('방장만 할 수 있어요.');
    const m = r.members.get(to);
    if (!m) return fail('방에 없는 사람이에요.');
    r.hostId = to;
    m.ready = true;
    this.hooks.emitTo(to, 'info', '방장이 되었어요.');
    this.push(r);
    return OK;
  }
  kick(pid: number, id: number): ActResult {
    const r = this.roomOf(pid);
    if (!r || r.hostId !== pid || r.phase === 'playing') return fail('대기 중에 방장만 할 수 있어요.');
    if (id === pid || !r.members.has(id)) return fail('방에 없는 사람이에요.');
    this.leave(id, '방장이 방에서 내보냈어요.');
    return OK;
  }
  setOpts(pid: number, o: RoomOpts): ActResult {
    const r = this.roomOf(pid);
    if (!r || r.hostId !== pid || r.phase === 'playing') return fail('대기 중에 방장만 바꿀 수 있어요.');
    r.opts = this.cleanOpts({ ...r.opts, ...o });
    this.push(r);
    return OK;
  }

  act(pid: number, a: GameAct): ActResult {
    const r = this.roomOf(pid);
    if (!r?.engine || r.phase === 'lobby') return fail('게임 중이 아니에요.');
    if (r.members.get(pid)?.spectator) return fail('관전 중이에요.');
    if (r.engine.over) return fail('끝난 게임이에요.');
    return r.engine.act(pid, a);
  }
  move(pid: number, m: MoveInput) {
    const r = this.roomOf(pid);
    if (r?.engine?.arena && !r.members.get(pid)?.spectator) r.engine.move(pid, m);
  }

  chat(pid: number, text: string): ActResult {
    const r = this.roomOf(pid);
    const m = r?.members.get(pid);
    if (!r || !m) return fail('방에 있지 않아요.');
    let ch: GameChat['ch'] = 'room';
    let to: number[] | undefined;
    if (r.engine && r.phase === 'playing') {
      if (m.spectator) return fail('관전 중에는 채팅할 수 없어요.');
      const c = r.engine.chatChannel(pid);
      if (c.block) return fail(c.block);
      ch = c.ch;
      to = c.to;
    }
    const msg: GameChat = { from: pid, nickname: m.nickname, text, ch, at: Date.now() };
    (to ?? [...r.members.keys()]).forEach((id) => this.hooks.emitTo(id, 'gc', msg));
    return OK;
  }

  // ---------------------------------------------------------------- 연결 · 관리자

  setAway(pid: number, v: boolean) {
    const r = this.roomOf(pid);
    const m = r?.members.get(pid);
    if (!r || !m) return;
    m.away = v;
    r.engine?.setAway(pid, v);
    if (v && r.hostId === pid && r.phase !== 'playing') {
      // 방장이 끊긴 채 대기실이 멈추지 않게 잠시 뒤 넘김
      setTimeout(() => {
        if (this.rooms.has(r.id) && r.hostId === pid && m.away && r.members.size > 1) {
          this.passHost(r);
          this.push(r);
        }
      }, 8000).unref();
    }
    this.push(r);
  }

  close(id: number, why = '운영진이 방을 닫았어요.'): boolean {
    const r = this.rooms.get(id);
    if (!r || r === this.expo) return false;
    const was = r.phase !== 'lobby';
    const ids = [...r.members.keys()];
    r.engine?.stop();
    r.members.clear();
    this.rooms.delete(id);
    for (const pid of ids) {
      this.of.delete(pid);
      this.hooks.emitTo(pid, 'room', null, why);
      if (was) this.hooks.exitGame(pid);
    }
    this.hooks.listChanged();
    return true;
  }
  /** 엔딩: 갤러리 포함 모두 마을로 */
  closeAll(why: string) {
    for (const id of [...this.rooms.keys()]) this.close(id, why);
    for (const pid of [...this.expo.members.keys()]) this.leave(pid, why);
  }
  nameOf(pid: number): string | null {
    const r = this.roomOf(pid);
    return r ? (r === this.expo ? '애프터 갤러리' : `${GAME_BY_ID[r.game as GameId].name} · ${r.title}`) : null;
  }
}

export { HEAL_GOAL };
export type { Hand };
