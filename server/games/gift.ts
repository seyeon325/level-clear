/** 선물 포장 공방 — 1~4인 협력. 주문서 순서대로 선물 → 포장지 → 장식을 올림 (판정은 모두 서버) */
import type { GameAct, GiftOrder, GiftView } from '../../shared/level';
import type { ActResult } from '../../shared/protocol';
import { Engine, fail, OK, shuffle, type GP, type Host } from './base';

const FAST = Number(process.env.GAME_FAST ?? 1) || 1;
const COUNT_MS = 4000 / FAST;
const PLAY_MS = 120_000 / FAST;
const BIG_MS = 9000 / FAST;
/** 큰 선물이 오는 시각 · 재료를 섞는 시각 (시작 뒤) */
const BIG_AT = [34_000 / FAST, 88_000 / FAST];
const MIX_AT = 60_000 / FAST;
const BAD_MS = 600;
const PULL_MS = 70;
const BIG_PTS = 40;
/** 인원별 별 1·2·3개 점수 */
const GOALS: [number, number, number][] = [[90, 200, 320], [120, 260, 420], [150, 320, 520], [180, 380, 600]];
const pick = (n: number) => Math.floor(Math.random() * n);

export class GiftGame extends Engine {
  private phase: GiftView['phase'] = 'count';
  private endsAt = 0;
  private from = 0;
  private hands = new Map<number, number[]>();
  private orders: GiftOrder[] = [];
  private nextId = 1;
  private nextOrder = 0;
  private lock = new Map<number, number>();
  private work = new Map<number, number>();
  private pulls = new Map<number, number>();
  private score = 0;
  private combo = 0;
  private best = 0;
  private sent = 0;
  private missed = 0;
  private big: { n: number; need: number; until: number; at: number } | null = null;
  private bigN = 0;
  private mixed = false;
  private dirty = false;
  private size: number;

  constructor(host: Host, list: GP[]) {
    super(host, list);
    this.size = Math.max(1, Math.min(4, list.length));
    this.deal();
  }
  /** 열두 가지 재료를 종류별로 고르게 나눔. 누군가는 꼭 갖고 있음 */
  private deal() {
    const ids = shuffle([...this.players.keys()]);
    this.hands = new Map(ids.map((id) => [id, []]));
    let k = 0;
    for (const base of [0, 4, 8]) for (const i of shuffle([0, 1, 2, 3])) this.hands.get(ids[k++ % ids.length])?.push(base + i);
    for (const h of this.hands.values()) h.sort((a, b) => a - b);
  }
  private handKey() {
    return JSON.stringify([...this.hands].sort((a, b) => a[0] - b[0]));
  }
  override start() {
    this.endsAt = Date.now() + COUNT_MS;
    this.host.views();
  }
  private slots(now: number) {
    return Math.min(4, this.size + 1 + (now - this.from > PLAY_MS * 0.4 ? 1 : 0));
  }
  private order(now: number) {
    const p = Math.min(1, (now - this.from) / PLAY_MS);
    const rush = this.sent > 2 && Math.random() < 0.16;
    const ms = ((rush ? 12_000 : 24_000 - 8000 * p) * (this.size === 1 ? 1.1 : 1)) / FAST;
    // 같은 주문이 겹치거나 같은 선물만 몰리지 않게
    let need: GiftOrder['need'];
    do need = [pick(4), 4 + pick(4), 8 + pick(4)];
    while (this.orders.filter((o) => o.need[0] === need[0]).length > 1 || this.orders.some((o) => o.need.join() === need.join()));
    this.orders.push({ id: this.nextId++, need, step: 0, until: now + ms, ms, rush });
  }
  override tick(now: number) {
    if (this.over) return;
    if (this.phase === 'count') {
      if (now < this.endsAt) return;
      this.phase = 'play';
      this.from = now;
      this.endsAt = now + PLAY_MS;
      for (let i = this.slots(now); i > 0; i--) this.order(now);
      return this.host.views();
    }
    if (now >= this.endsAt) return this.finish();
    if (this.big) {
      if (now >= this.big.until) this.bigEnd(now, false);
      else if (this.dirty) this.flush();
      return;
    }
    const t = now - this.from;
    if (this.bigN < BIG_AT.length && t >= BIG_AT[this.bigN]) {
      this.bigN++;
      this.big = { n: 0, need: 9 * this.players.size, until: now + BIG_MS, at: now };
      this.host.delta({ k: 'gift', e: 'big' });
      return this.host.views();
    }
    if (!this.mixed && t >= MIX_AT) {
      this.mixed = true;
      if (this.players.size > 1) {
        const was = this.handKey();
        for (let i = 0; i < 6 && this.handKey() === was; i++) this.deal();
        this.host.delta({ k: 'gift', e: 'mix' });
        this.dirty = true;
      }
    }
    const late = this.orders.filter((o) => now >= o.until);
    if (late.length) {
      this.orders = this.orders.filter((o) => now < o.until);
      this.missed += late.length;
      this.combo = 0;
      for (const o of late) this.host.delta({ k: 'gift', e: 'late', order: o.id });
      this.nextOrder = Math.max(this.nextOrder, now + 500 / FAST);
      this.dirty = true;
    }
    if (this.orders.length < this.slots(now) && now >= this.nextOrder) {
      this.order(now);
      this.nextOrder = now + 700 / FAST;
      this.dirty = true;
    }
    if (this.dirty) this.flush();
  }
  private flush() {
    this.dirty = false;
    this.host.views();
  }
  /** 큰 선물을 당기는 동안 다른 주문의 시간은 멈춤 */
  private bigEnd(now: number, done: boolean) {
    const b = this.big!;
    this.big = null;
    for (const o of this.orders) o.until += now - b.at;
    if (done) this.score += BIG_PTS;
    this.host.delta({ k: 'gift', e: done ? 'bigdone' : 'bigfail', pts: done ? BIG_PTS : 0 });
    this.host.views();
  }
  override act(id: number, a: GameAct): ActResult {
    if (!this.players.has(id)) return fail('관전 중이에요.');
    if (this.phase !== 'play') return fail('잠시 뒤 시작해요.');
    const now = Date.now();
    if (a.t === 'pull') {
      if (!this.big || now - (this.pulls.get(id) ?? 0) < PULL_MS) return OK;
      this.pulls.set(id, now);
      this.work.set(id, (this.work.get(id) ?? 0) + 0.25);
      this.big.n++;
      this.dirty = true;
      if (this.big.n >= this.big.need) this.bigEnd(now, true);
      return OK;
    }
    if (a.t !== 'put') return fail('지금은 할 수 없어요.');
    if (this.big) return fail('큰 선물 먼저! 다 같이 당겨주세요.');
    if (!this.hands.get(id)?.includes(a.item)) return fail('다른 친구가 가진 재료예요.');
    if ((this.lock.get(id) ?? 0) > now) return OK;
    // 급한 주문부터 채움
    const o = this.orders.filter((x) => x.need[x.step] === a.item).sort((x, y) => x.until - y.until)[0];
    if (!o) {
      this.lock.set(id, now + BAD_MS);
      this.combo = 0;
      this.host.delta({ k: 'gift', e: 'bad', by: id });
      this.host.views();
      return OK;
    }
    o.step++;
    this.work.set(id, (this.work.get(id) ?? 0) + 1);
    if (o.step < 3) this.host.delta({ k: 'gift', e: 'put', by: id, order: o.id });
    else {
      this.orders = this.orders.filter((x) => x !== o);
      this.sent++;
      this.combo++;
      this.best = Math.max(this.best, this.combo);
      const pts = 10 + Math.round(Math.max(0, (o.until - now) / o.ms) * 5) + Math.min(10, this.combo - 1) + (o.rush ? 10 : 0);
      this.score += pts;
      this.nextOrder = Math.max(this.nextOrder, now + 450 / FAST);
      this.host.delta({ k: 'gift', e: 'sent', by: id, order: o.id, pts });
    }
    this.host.views();
    return OK;
  }
  private get goals() {
    return GOALS[this.size - 1];
  }
  private stars() {
    return this.goals.filter((g) => this.score >= g).length;
  }
  private finish() {
    this.phase = 'end';
    this.over = true;
    this.big = null;
    this.host.views();
    const s = this.stars();
    const n = (id: number) => Math.round(this.work.get(id) ?? 0);
    const active = [...this.players.keys()].filter((id) => n(id) >= 4);
    this.host.finish({
      result: {
        title: ['다음엔 더 잘할 수 있어요', '★ 포장 합격!', '★★ 솜씨 좋은 요정들', '★★★ 산타가 감동했어요'][s],
        sub: `선물 ${this.sent}개 · ${this.score}점 · 최고 콤보 ${this.best}`,
        lines: [...this.players.values()].sort((a, b) => n(b.id) - n(a.id)).map((p) => ({ id: p.id, name: p.nickname, text: `손길 ${n(p.id)}번`, win: s >= 2 })),
      },
      done: active,
      winners: s >= 2 ? active : [],
    });
  }
  override leave(id: number) {
    super.leave(id);
    if (this.over || !this.players.size) return;
    this.deal();
    if (this.big) this.big.need = Math.max(this.big.n + 1, 9 * this.players.size);
    this.host.views();
  }
  view(viewer: number | null): GiftView {
    return {
      g: 'gift', phase: this.phase, endsAt: this.endsAt, orders: this.orders, mine: (viewer !== null && this.hands.get(viewer)) || [],
      team: [...this.players.values()].map((p) => ({ id: p.id, nickname: p.nickname, look: p.look, items: this.hands.get(p.id) ?? [], n: Math.round(this.work.get(p.id) ?? 0) })),
      score: this.score, combo: this.combo, sent: this.sent, missed: this.missed,
      big: this.big ? { n: this.big.n, need: this.big.need, until: this.big.until } : null, stars: this.stars(), goals: this.goals,
    };
  }
}
