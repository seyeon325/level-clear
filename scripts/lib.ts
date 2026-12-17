/** 시험용 참가자 — 실제 서버에 소켓으로 접속합니다 */
import { randomUUID } from 'node:crypto';
import { io, type Socket } from 'socket.io-client';
import type { AdmReq, ArenaFrame, EndingWork, EventState, GameAct, GameChat, GameDelta, GameView, LvReq, LvRes, MyPass, RoomSummary, RoomView, Wish } from '../shared/level';
import type { ActResult, AdmRes, ClientToServerEvents, Grade, JoinResult, PlayerState, RoomSnapshot, ServerToClientEvents } from '../shared/protocol';

export const URL_ = process.env.URL ?? 'http://localhost:3100';
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function until(f: () => unknown, ms = 8000, what = '조건') {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (f()) return;
    await sleep(25);
  }
  throw new Error(`시간 초과: ${what}`);
}

export class Bot {
  sock: Socket<ServerToClientEvents, ClientToServerEvents>;
  id = 0;
  token = '';
  pass!: MyPass;
  room: RoomView | null = null;
  rooms: RoomSummary[] = [];
  why = '';
  view: GameView | null = null;
  frame: ArenaFrame | null = null;
  ev!: EventState;
  world!: RoomSnapshot;
  worldStates = 0;
  states: PlayerState[] = [];
  deltas: GameDelta[] = [];
  chats: GameChat[] = [];
  views: GameView[] = [];
  frames: ArenaFrame[] = [];
  got: { text: string; coins?: number; points?: number; quest?: boolean }[] = [];
  wishes: Wish[] = [];
  works: EndingWork[] = [];
  at: Record<string, number> = {};
  x = 0;
  y = 0;
  constructor(public no: number, public nick = `봇${no}`, public grade: Grade = 1, public uid: string = randomUUID(), url = URL_) {
    this.sock = io(url, { transports: ['websocket'], forceNew: true });
    const s = this.sock;
    s.on('me', (p) => void (this.pass = p));
    s.on('room', (r, why) => {
      this.room = r;
      this.why = why ?? '';
      if (!r || r.phase === 'lobby') this.view = null;
    });
    s.on('gv', (v) => {
      this.view = v;
      if (v && this.views.length < 3000) this.views.push(v);
    });
    s.on('gs', (f) => {
      this.frame = f;
      if (this.frames.length < 4000) this.frames.push(f);
    });
    s.on('rooms', (l) => void (this.rooms = l));
    s.on('gd', (d) => void this.deltas.push(d));
    s.on('gc', (c) => void this.chats.push(c));
    s.on('ev', (e) => {
      this.ev = e;
      this.at.ev = Date.now();
    });
    s.on('got', (g) => void this.got.push(g));
    s.on('s', (_t, st) => {
      this.worldStates++;
      this.states = st;
    });
    s.on('cx', (x, y) => {
      this.x = x;
      this.y = y;
    });
    s.on('elist', (w, k) => {
      this.wishes = w;
      this.works = k;
    });
    s.on('world', (w) => void (this.world = w));
  }
  private applyJoin(r: JoinResult) {
    if (!r.ok) return r;
    this.id = r.selfId;
    this.token = r.token;
    this.pass = r.pass;
    this.ev = r.event;
    this.room = r.room;
    this.view = r.view;
    this.world = r.world;
    this.rooms = r.rooms;
    const me = r.world.players.find((p) => p.id === r.selfId)!;
    this.x = me.x;
    this.y = me.y;
    return r;
  }
  async join(recover?: string): Promise<JoinResult> {
    const r = await this.sock.timeout(8000).emitWithAck('join', { profile: { nickname: this.nick, grade: this.grade, look: this.no % 12, pass: this.no }, uid: this.uid, recover });
    return this.applyJoin(r);
  }
  async resume(token: string) {
    return this.applyJoin(await this.sock.timeout(8000).emitWithAck('resume', { token, uid: this.uid }));
  }
  lv(r: LvReq): Promise<LvRes> {
    return this.sock.timeout(8000).emitWithAck('lv', r);
  }
  ga(a: GameAct): Promise<ActResult> {
    return this.sock.timeout(8000).emitWithAck('ga', a);
  }
  adm(r: AdmReq): Promise<AdmRes> {
    return this.sock.timeout(8000).emitWithAck('adm', r);
  }
  async admin(pw: string, url = URL_) {
    const res = await fetch(`${url}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) });
    const r = (await res.json()) as { ok: boolean; token: string; reason?: string };
    if (!r.ok) throw new Error(r.reason);
    await this.sock.timeout(8000).emitWithAck('adminAuth', { token: r.token });
    return r.token;
  }
  /** 아레나 안에서 한 걸음 (서버 속도 제한 안에서) */
  step(dx: number, dy: number, speed: number, dt: number) {
    const l = Math.hypot(dx, dy) || 1;
    this.x += (dx / l) * speed * dt;
    this.y += (dy / l) * speed * dt;
    const dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 2 : 3) : dy < 0 ? 1 : 0;
    this.sock.emit('gi', [Math.round(this.x * 10) / 10, Math.round(this.y * 10) / 10, dir, 1]);
  }
  close() {
    this.sock.disconnect();
  }
}
