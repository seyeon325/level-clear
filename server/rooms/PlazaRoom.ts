import { CAMPFIRE_R, EAT_MS, SEAT_RANGE } from '../../shared/constants';
import { nearSpringEdge, randomSpawn, WORLD, type Seat } from '../../shared/map';
import type { ActRequest, ActResult, ChatChannel, ChatMessage, FoodId, PlayerInfo, RoomSnapshot, ServerToClientEvents } from '../../shared/protocol';
import { EMOTES, FIRE_QUESTIONS, INTERACTION_DEF, INTERACTIONS, POSES, type EmoteId, type InteractionId, type PoseId } from '../../shared/social';
import { Room, type IO } from './Room';

export interface PlazaHooks {
  /** 특정 참가자의 소켓에만 보내기 */
  emitTo<E extends keyof ServerToClientEvents>(playerId: number, ev: E, ...args: Parameters<ServerToClientEvents[E]>): void;
  isMuted(playerId: number): boolean;
  /** 엔딩 연출 중이라 모두 제자리 */
  frozen(): boolean;
  /** 선물 수락: 실제로 옮겼으면 true */
  gift(from: number, to: number, food: FoodId): boolean;
  /** 손에 든 음식을 가방으로 되돌림 */
  stow(playerId: number, food: FoodId): void;
}

interface Req {
  id: number;
  kind: 'dance' | 'follow' | 'gift';
  food?: FoodId;
  from: number;
  to: number;
  timer: NodeJS.Timeout;
}

const SEAT_BY_ID = new Map(WORLD.seats.map((s) => [s.id, s]));

/**
 * 겨울 마을. 공용 맵 데이터로 충돌을 검사하고, 음식·온천·좌석,
 * 채팅(일반/모닥불/벤치/테이블), 이모티콘·포즈, 플레이어 상호작용을 서버에서 판정합니다.
 */
export class PlazaRoom extends Room {
  /** 좌석 id → 앉은 참가자 */
  private seats = new Map<string, number>();
  /** 테이블 위에 올려둔 음식 (좌석 id → 음식) */
  private table = new Map<string, { food: FoodId; at: number }>();
  private cooldown = new Map<string, number>();
  private reqs = new Map<number, Req>();
  private nextReq = 1;
  private fireQ = FIRE_QUESTIONS[0];
  private fireQAt = 0;
  hooks!: PlazaHooks;

  constructor(io: IO) {
    super('plaza', io);
  }

  isWalkable(x: number, y: number) {
    return WORLD.collision.canStand(x, y);
  }

  spawnPoint() {
    return randomSpawn();
  }

  protected override canStand(x: number, y: number, bath: boolean): boolean {
    return (bath ? WORLD.bathGrid : WORLD.collision).canStand(x, y);
  }

  protected override moveBlocked(id: number) {
    return this.hooks.frozen() || !!this.get(id)?.game;
  }

  protected override extraSnapshot(): Omit<RoomSnapshot, 'roomId' | 'serverTime' | 'players'> {
    return { tableFood: this.tableFood() };
  }

  /** 특정 위치로 옮김 (엔딩 집합) */
  moveTo(id: number, to: { x: number; y: number }) {
    const p = this.get(id);
    if (!p) return;
    this.releaseAll(id);
    this.patch(id, { x: to.x, y: to.y, bath: false, seat: null, followId: null });
  }

  /** 게임 방 입장·복귀 */
  setGame(id: number, game: PlayerInfo['game']) {
    const p = this.get(id);
    if (!p) return;
    if (game) this.releaseAll(id);
    this.patch(id, game ? { game, bath: false, ...(p.bath ? this.landNear(p) : {}) } : { game: null });
  }
  private landNear(p: PlayerInfo) {
    return WORLD.collision.nearest(p.x, p.y, 96) ?? randomSpawn();
  }

  // ---------------------------------------------------------------- 테이블 위 음식

  tableFood(): Record<string, FoodId> {
    return Object.fromEntries([...this.table].map(([k, v]) => [k, v.food]));
  }
  private sendTable() {
    this.io.to(this.channel).emit('tf', this.tableFood());
  }
  placeFood(id: number): ActResult {
    const p = this.get(id);
    const seat = this.seatOf(id);
    if (!p?.food || p.eating) return { ok: false, reason: '손에 든 음식이 없어요.' };
    if (seat?.kind !== 'table') return { ok: false, reason: '테이블에 앉아야 올려둘 수 있어요.' };
    if (this.table.has(seat.id)) return { ok: false, reason: '이미 음식이 놓여 있어요.' };
    this.table.set(seat.id, { food: p.food, at: Date.now() });
    this.patch(id, { food: null });
    this.sendTable();
    return { ok: true };
  }
  /** 같은 테이블에 앉은 사람은 누구나 집을 수 있음 */
  takeFood(id: number, seatId: string): ActResult {
    const p = this.get(id);
    const seat = this.seatOf(id);
    const item = this.table.get(seatId);
    if (!p || !item) return { ok: false, reason: '음식이 없어요.' };
    if (p.food) return { ok: false, reason: '손에 든 음식을 먼저 먹거나 넣어주세요.' };
    if (seat?.group !== seatId.split('-')[0]) return { ok: false, reason: '같은 테이블에 앉아야 집을 수 있어요.' };
    this.table.delete(seatId);
    this.patch(id, { food: item.food });
    this.sendTable();
    return { ok: true };
  }
  /** 오래된 음식 정리 (1분마다 호출) */
  cleanTable() {
    let n = 0;
    for (const [k, v] of this.table) if (Date.now() - v.at > 10 * 60_000) n += Number(this.table.delete(k));
    if (n) this.sendTable();
  }

  /** 퇴장·연결 끊김 시 좌석·따라가기·요청 정리 */
  releaseAll(id: number) {
    const p = this.get(id);
    if (!p) return;
    if (p.seat) this.leaveSeat(id, false);
    if (p.followId !== null) this.patch(id, { followId: null });
    for (const other of this.all()) if (other.followId === id) this.patch(other.id, { followId: null });
    for (const r of [...this.reqs.values()]) if (r.from === id || r.to === id) this.dropReq(r.id);
  }

  override removePlayer(id: number, reason: 'left' | 'timeout') {
    this.releaseAll(id);
    const p = this.get(id);
    if (p?.food && !p.eating) this.hooks.stow(id, p.food);
    super.removePlayer(id, reason);
  }

  private cool(id: number, key: string, ms: number): boolean {
    const k = `${id}:${key}`;
    const now = Date.now();
    if ((this.cooldown.get(k) ?? 0) > now) return false;
    this.cooldown.set(k, now + ms);
    return true;
  }

  // ---------------------------------------------------------------- 상호작용 요청 (음식·온천·좌석·놀이기구)

  act(id: number, req: ActRequest): ActResult {
    const p = this.get(id);
    if (!p) return { ok: false, reason: '아지트에 입장한 뒤 이용할 수 있어요.' };
    const busy = () => (p.seat ? '먼저 일어나 주세요.' : null);
    if (this.hooks.frozen() || p.game) return { ok: false, reason: '지금은 할 수 없어요.' };

    switch (req.t) {
      case 'eat': {
        if (!p.food) return { ok: false, reason: '들고 있는 음식이 없어요.' };
        if (p.eating) return { ok: true };
        if (p.bath) return { ok: false, reason: '온천에서는 먹을 수 없어요.' };
        const food = p.food;
        this.patch(id, { eating: true });
        this.io.to(this.channel).emit('pe', id, food);
        const rec = this.players.get(id)!;
        const t = setTimeout(() => {
          rec.timers = rec.timers.filter((x) => x !== t);
          if (this.players.get(id) === rec) {
            this.patch(id, { food: null, eating: false });
          }
        }, EAT_MS);
        rec.timers.push(t);
        return { ok: true };
      }
      case 'bath': {
        if (req.on) {
          if (p.bath) return { ok: true };
          const b = busy();
          if (b) return { ok: false, reason: b };
          if (p.eating) return { ok: false, reason: '다 먹고 들어가요!' };
          if (!nearSpringEdge(p.x, p.y)) return { ok: false, reason: '온천 가까이에서 들어갈 수 있어요.' };
          const spot = WORLD.bathGrid.nearest(p.x, p.y + 26, 64) ?? WORLD.bathGrid.nearest(p.x, p.y + 6, 64);
          if (!spot) return { ok: false, reason: '온천이 꽉 찼어요. 다른 쪽으로 가볼까요?' };
          this.patch(id, { bath: true, x: spot.x, y: spot.y, followId: null });
          return { ok: true };
        }
        if (!p.bath) return { ok: true };
        const land = WORLD.collision.nearest(p.x, p.y, 96) ?? randomSpawn();
        this.patch(id, { bath: false, x: land.x, y: land.y });
        return { ok: true };
      }
      case 'sit': {
        const seat = SEAT_BY_ID.get(req.seat);
        if (!seat) return { ok: false, reason: '앉을 수 없는 곳이에요.' };
        const b = busy();
        if (b) return { ok: false, reason: b };
        if (p.bath) return { ok: false, reason: '온천에서 나온 뒤 앉을 수 있어요.' };
        if (p.eating) return { ok: false, reason: '다 먹고 앉아요!' };
        if (Math.hypot(p.x - seat.x, p.y - seat.y) > SEAT_RANGE + 10) return { ok: false, reason: '조금 더 가까이 가주세요.' };
        if (this.seats.has(seat.id)) return { ok: false, reason: '누가 이미 앉아 있어요.' };
        this.seats.set(seat.id, id);
        this.patch(id, { seat: seat.id, x: seat.x, y: seat.y, followId: null });
        return { ok: true };
      }
      case 'stand': {
        if (!p.seat) return { ok: true };
        this.leaveSeat(id, true);
        return { ok: true };
      }
    }
  }

  private leaveSeat(id: number, broadcast: boolean) {
    const p = this.get(id);
    if (!p?.seat) return;
    const seat = SEAT_BY_ID.get(p.seat);
    this.seats.delete(p.seat);
    // 테이블 안쪽(뒤 벤치) 자리는 테이블 뒤쪽으로 일어남
    const up = seat?.kind === 'table' && seat.dir === 0;
    const land = seat ? WORLD.collision.nearest(seat.x, up ? seat.y - 16 : seat.y + 12, 80) ?? randomSpawn() : { x: p.x, y: p.y };
    void broadcast;
    this.patch(id, { seat: null, x: land.x, y: land.y });
  }

  seatOf(id: number): Seat | null {
    const s = this.get(id)?.seat;
    return s ? SEAT_BY_ID.get(s) ?? null : null;
  }

  benchPartner(id: number): number | null {
    const seat = this.seatOf(id);
    if (!seat || seat.kind !== 'bench') return null;
    return this.seatMates(id)[0] ?? null;
  }

  /** 같은 벤치·테이블(같은 묶음)에 앉은 다른 사람들 — 서버 좌석 기록 기준 */
  seatMates(id: number): number[] {
    const seat = this.seatOf(id);
    if (!seat) return [];
    const out: number[] = [];
    for (const s of WORLD.seats) {
      if (s.group !== seat.group || s.id === seat.id) continue;
      const other = this.seats.get(s.id);
      if (other !== undefined && other !== id) out.push(other);
    }
    return out;
  }

  inCampfire(p: PlayerInfo) {
    const c = WORLD.spots.campfire;
    return Math.hypot(p.x - c.x, p.y - c.y) <= CAMPFIRE_R;
  }

  // ---------------------------------------------------------------- 채팅

  private chatWindow = new Map<number, number[]>();

  chat(id: number, ch: ChatChannel, text: string): ActResult {
    const p = this.get(id);
    if (!p) return { ok: false, reason: '아지트에 입장한 뒤 이용할 수 있어요.' };
    if (this.hooks.isMuted(id)) return { ok: false, reason: '운영자가 채팅을 잠시 제한했어요.' };
    if (p.game) return { ok: false, reason: '게임 중에는 게임 채팅을 써주세요.' };
    const now = Date.now();
    const recent = (this.chatWindow.get(id) ?? []).filter((t) => now - t < 10_000);
    if (recent.length && now - recent[recent.length - 1] < 600) return { ok: false, reason: '조금 천천히 보내주세요.' };
    if (recent.length >= 8) return { ok: false, reason: '메시지를 너무 많이 보냈어요. 잠시 뒤에 다시 해주세요.' };
    recent.push(now);
    this.chatWindow.set(id, recent);
    const msg: ChatMessage = { ch, from: id, nickname: p.nickname, text, at: now };

    if (ch === 'all') {
      this.io.to(this.channel).emit('chat', msg);
      return { ok: true };
    }
    if (ch === 'fire') {
      if (!this.inCampfire(p)) return { ok: false, reason: '모닥불 가까이에서만 모닥불 대화를 할 수 있어요.' };
      for (const o of this.all()) if (o.status === 'online' && this.inCampfire(o)) this.hooks.emitTo(o.id, 'chat', msg);
      return { ok: true };
    }
    if (ch === 'table') {
      // 테이블: 같은 테이블에 앉은 사람에게만 (다른 테이블·서 있는 사람·관전 화면 제외)
      if (this.seatOf(id)?.kind !== 'table') return { ok: false, reason: '테이블에 앉아야 테이블 대화를 할 수 있어요.' };
      const mates = this.seatMates(id);
      if (!mates.length) return { ok: false, reason: '같은 테이블에 다른 사람이 앉으면 대화할 수 있어요.' };
      this.hooks.emitTo(id, 'chat', msg);
      for (const m of mates) this.hooks.emitTo(m, 'chat', msg);
      return { ok: true };
    }
    // 벤치: 같은 벤치에 앉은 두 사람만
    const partner = this.benchPartner(id);
    if (partner === null) return { ok: false, reason: '같은 벤치에 두 사람이 앉아야 벤치 대화를 할 수 있어요.' };
    this.hooks.emitTo(id, 'chat', msg);
    this.hooks.emitTo(partner, 'chat', msg);
    return { ok: true };
  }

  // ---------------------------------------------------------------- 이모티콘·포즈

  emote(id: number, kind: EmoteId) {
    if (!EMOTES.includes(kind) || !this.has(id)) return;
    if (this.get(id)!.game) return;
    if (!this.cool(id, 'emote', 500)) return;
    this.io.to(this.channel).emit('emote', id, kind);
  }

  pose(id: number, kind: PoseId) {
    if (!(POSES as readonly string[]).includes(kind) || !this.has(id)) return;
    const p = this.get(id)!;
    if (p.seat || p.bath || p.game) return;
    if (!this.cool(id, 'pose', 700)) return;
    this.io.to(this.channel).emit('pose', id, kind, Date.now());
  }

  // ---------------------------------------------------------------- 플레이어 대상 상호작용

  interact(id: number, kind: InteractionId, target: number): ActResult {
    if (!INTERACTIONS.includes(kind)) return { ok: false, reason: '알 수 없는 동작이에요.' };
    const p = this.get(id);
    const t = this.get(target);
    if (!p || !t || id === target) return { ok: false, reason: '상대를 찾을 수 없어요.' };
    if (p.game || t.game) return { ok: false, reason: `${t.nickname} 님은 지금 게임 중이에요.` };
    if (t.status !== 'online') return { ok: false, reason: `${t.nickname} 님은 지금 연결이 끊겨 있어요.` };
    const def = INTERACTION_DEF[kind];
    if (Math.hypot(p.x - t.x, p.y - t.y) > def.range) return { ok: false, reason: '조금 더 가까이 가주세요.' };
    if (def.prank && t.noPrank) return { ok: false, reason: `${t.nickname} 님은 장난을 받지 않는 중이에요.` };
    if (!this.cool(id, kind, def.cooldown)) return { ok: false, reason: '잠시 뒤에 다시 해보세요.' };

    if (def.request) {
      if (kind === 'follow' && (p.seat || p.bath)) return { ok: false, reason: '지금은 따라갈 수 없어요.' };
      const reqId = this.nextReq++;
      const r: Req = {
        id: reqId,
        kind: kind as 'dance' | 'follow',
        from: id,
        to: target,
        timer: setTimeout(() => this.dropReq(reqId), 15_000),
      };
      this.reqs.set(reqId, r);
      this.hooks.emitTo(target, 'req', { reqId, kind: r.kind, from: id, nickname: p.nickname });
      return { ok: true };
    }
    if (kind === 'greet') this.io.to(this.channel).emit('pose', id, 'wave', Date.now());
    this.io.to(this.channel).emit('fx', { kind, from: id, to: target, at: Date.now() });
    return { ok: true };
  }

  /** 음식 선물 제안 (상대가 수락해야 전달) */
  offerGift(id: number, target: number, food: FoodId): ActResult {
    const p = this.get(id);
    const t = this.get(target);
    if (!p || !t || id === target || p.game || t.game) return { ok: false, reason: '지금은 선물할 수 없는 상대예요.' };
    if (t.status !== 'online') return { ok: false, reason: `${t.nickname} 님은 지금 연결이 끊겨 있어요.` };
    if (Math.hypot(p.x - t.x, p.y - t.y) > 130) return { ok: false, reason: '조금 더 가까이 가주세요.' };
    if (!this.cool(id, 'gift', 2000)) return { ok: false, reason: '잠시 뒤에 다시 해보세요.' };
    const reqId = this.nextReq++;
    this.reqs.set(reqId, { id: reqId, kind: 'gift', food, from: id, to: target, timer: setTimeout(() => this.dropReq(reqId), 15_000) });
    this.hooks.emitTo(target, 'req', { reqId, kind: 'gift', from: id, nickname: p.nickname, food });
    return { ok: true };
  }

  private dropReq(reqId: number) {
    const r = this.reqs.get(reqId);
    if (!r) return;
    clearTimeout(r.timer);
    this.reqs.delete(reqId);
  }

  respond(id: number, reqId: number, accept: boolean) {
    const r = this.reqs.get(reqId);
    if (!r || r.to !== id) return;
    this.dropReq(reqId);
    const from = this.get(r.from);
    const to = this.get(r.to);
    if (!from || !to) return;
    if (!accept) {
      this.hooks.emitTo(r.from, 'info', `${to.nickname} 님이 ${r.kind === 'dance' ? '춤 신청을' : r.kind === 'gift' ? '선물을' : '따라가기를'} 사양했어요.`);
      return;
    }
    if (r.kind === 'gift') {
      if (this.hooks.gift(r.from, r.to, r.food!)) this.io.to(this.channel).emit('fx', { kind: 'gift', from: r.from, to: r.to, at: Date.now() });
      return;
    }
    if (r.kind === 'dance') {
      const at = Date.now();
      this.io.to(this.channel).emit('pose', r.from, 'dance', at);
      this.io.to(this.channel).emit('pose', r.to, 'dance', at);
      return;
    }
    if (from.seat || from.bath) return;
    this.patch(r.from, { followId: r.to });
    this.hooks.emitTo(r.from, 'info', `${to.nickname} 님을 따라가요. 움직이면 따라가기가 끝나요.`);
    this.hooks.emitTo(r.to, 'info', `${from.nickname} 님이 나를 따라와요.`);
  }

  unfollow(id: number) {
    const p = this.get(id);
    if (!p) return;
    if (p.followId !== null) this.patch(id, { followId: null });
    for (const o of this.all()) if (o.followId === id) this.patch(o.id, { followId: null });
  }

  setPref(id: number, noPrank: boolean) {
    if (this.has(id)) this.patch(id, { noPrank });
  }

  // ---------------------------------------------------------------- 모닥불 질문

  fireQuestion(id: number, next: boolean): string {
    const p = this.get(id);
    if (next && p && this.inCampfire(p) && Date.now() - this.fireQAt > 2500) {
      let q = this.fireQ;
      while (q === this.fireQ) q = FIRE_QUESTIONS[Math.floor(Math.random() * FIRE_QUESTIONS.length)];
      this.fireQ = q;
      this.fireQAt = Date.now();
      for (const o of this.all()) if (o.id !== id && this.inCampfire(o)) this.hooks.emitTo(o.id, 'fireQ', q);
    }
    return this.fireQ;
  }
}
