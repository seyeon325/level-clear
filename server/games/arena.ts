/** 이동형 게임: 눈 치우기 · 타일 점령전 · 피구 · 애프터 갤러리 */
import {
  buildSnowField, DODGE, dodgeCanStand, EXPO, SNOW, TEAM_COLORS, TERRI, TERRITORY, terriBlocked,
} from '../../shared/arena';
import { MOVE_SPEED, TILE } from '../../shared/constants';
import { CollisionGrid, mulberry32 } from '../../shared/grid';
import {
  HEAL_GOAL,
  type DodgeView, type ExpoView, type GameAct, type PickItem, type SnowView, type TerritoryView,
} from '../../shared/level';
import type { ActResult, Dir } from '../../shared/protocol';
import { ArenaEngine, fail, OK, shuffle, type GP, type Host, type Mover } from './base';

const FAST = Number(process.env.GAME_FAST ?? 1) || 1;
const name2 = (m: Map<number, GP>) => Object.fromEntries([...m].map(([id, p]) => [id, [p.nickname, p.look] as [string, number]]));

// ------------------------------------------------------------------ 바닥 아이템 · 잠깐 빨라지기

/** 설 수 있고 다른 아이템과 떨어진 자리 */
function itemSpot(cols: number, rows: number, ok: (x: number, y: number) => boolean, others: PickItem[]) {
  for (let k = 0; k < 40; k++) {
    const x = Math.floor(1 + Math.random() * (cols - 2)) * TILE + 8;
    const y = Math.floor(1 + Math.random() * (rows - 2)) * TILE + 11;
    if (ok(x, y) && !others.some((o) => Math.hypot(o[1] - x, o[2] - y) < 70)) return { x, y };
  }
  return null;
}
/** 시간이 정해진 효과. 끝난 뒤에도 잠깐은 빠른 이동을 봐줘서 화면이 튕기지 않음 */
class Boost {
  private on = new Map<number, number>();
  private tail = new Map<number, number>();
  give(id: number, ms: number) {
    this.on.set(id, Math.max(this.on.get(id) ?? 0, Date.now() + ms));
  }
  has(id: number) {
    return this.on.has(id);
  }
  loose(id: number) {
    return this.on.has(id) || (this.tail.get(id) ?? 0) > Date.now();
  }
  drop(id: number) {
    this.on.delete(id);
    this.tail.delete(id);
  }
  tick(now: number, ended: (id: number) => void) {
    for (const [id, t] of this.on)
      if (now >= t) {
        this.on.delete(id);
        this.tail.set(id, now + 600);
        ended(id);
      }
  }
}
const PICK_R = 15;

// ------------------------------------------------------------------ 눈 치우기

const SHOVEL_MS = 330;

/** 제설기를 타는 시간 · 눈보라 간격 */
const PLOW_MS = 8000 / FAST;
const STORM_MS = 45_000 / FAST;

export class SnowGame extends ArenaEngine {
  private round = 1;
  private seed = Math.floor(Math.random() * 1e6) + 1;
  private field = buildSnowField(this.seed);
  private depth = [...this.field.start];
  private total = this.depth.reduce((a, b) => a + b, 0);
  private left = this.total;
  private work = new Map<number, number>();
  private all = new Map<number, number>();
  private healedIds = new Set<number>();
  private last = new Map<number, number>();
  private finds = new Map<number, number>();
  private clearedAt = 0;
  private plow = new Boost();
  private items: PickItem[] = [];
  private itemId = 1;
  private nextItem = Date.now() + 12_000 / FAST;
  private storm = { at: Date.now() + STORM_MS, warned: false };
  private parts = 0;
  private men: [number, number][] = [];

  constructor(host: Host, list: GP[]) {
    super(host, list);
    list.forEach((p, i) => this.spawn(p.id, this.field.spawns[i % 12]));
    this.hideFinds();
  }
  protected override speed(id: number) {
    return MOVE_SPEED * (this.plow.loose(id) ? 1.7 : 1.25);
  }
  protected override onMove(id: number, _from: { x: number; y: number }, m: Mover) {
    const it = this.items.find((i) => Math.hypot(i[1] - m.x, i[2] - m.y) < PICK_R);
    if (!it || this.clearedAt) return;
    this.items = this.items.filter((i) => i !== it);
    this.plow.give(id, PLOW_MS);
    this.host.delta({ k: 'got', by: id, kind: it[3], x: it[1], y: it[2] });
    this.host.delta({ k: 'items', l: this.items });
    this.host.viewTo(id);
  }
  /** 눈보라: 치운 자리에 눈이 조금 다시 쌓임 (거의 다 치웠을 때는 불지 않음) */
  private blizzard(now: number) {
    if (now < this.storm.at) return;
    const p = 1 - this.left / this.total;
    if (!this.storm.warned) {
      if (p < 0.2 || p > 0.8) return void (this.storm.at = now + 8000 / FAST);
      this.storm = { at: now + 3000 / FAST, warned: true };
      return this.host.delta({ k: 'blizzard', soon: true, c: [], done: this.total - this.left });
    }
    const cells = shuffle(this.depth.map((_, i) => i).filter((i) => this.depth[i] < this.field.start[i])).slice(0, 36);
    const c = cells.map((i): [number, number] => [i, ++this.depth[i]]);
    this.left += c.length;
    this.storm = { at: now + STORM_MS, warned: false };
    this.host.delta({ k: 'blizzard', soon: false, c, done: this.total - this.left });
  }
  private hideFinds() {
    const r = mulberry32(this.seed + 7);
    this.finds.clear();
    const deep = this.depth.map((d, i) => [d, i]).filter(([d]) => d >= 2).map(([, i]) => i);
    for (let k = 0; k < 12 && deep.length; k++) this.finds.set(deep.splice(Math.floor(r() * deep.length), 1)[0], k % 6);
  }
  protected grid() {
    return this.field.grid;
  }
  override join(p: GP) {
    this.players.set(p.id, p);
    this.spawn(p.id, this.field.spawns[this.players.size % 12]);
    this.host.views();
    return true;
  }
  override leave(id: number) {
    super.leave(id);
    this.plow.drop(id);
    this.host.views();
  }
  override tick(now: number) {
    this.plow.tick(now, (id) => this.host.viewTo(id));
    if (!this.clearedAt) {
      this.blizzard(now);
      if (now >= this.nextItem) {
        this.nextItem = now + 18_000 / FAST;
        const at = this.items.length < 1 + Math.floor(this.players.size / 4) ? itemSpot(SNOW.cols, SNOW.rows, (x, y) => this.field.grid.canStand(x, y), this.items) : null;
        if (at) {
          this.items.push([this.itemId++, at.x, at.y, 3]);
          this.host.delta({ k: 'items', l: this.items });
        }
      }
    }
    if (this.clearedAt && now - this.clearedAt > 12_000 / FAST) {
      // 새 눈이 내려 다시 시작
      this.round++;
      this.seed++;
      this.field = buildSnowField(this.seed);
      this.depth = [...this.field.start];
      this.total = this.left = this.depth.reduce((a, b) => a + b, 0);
      this.clearedAt = 0;
      this.items = [];
      this.men = [];
      this.parts = 0;
      this.storm = { at: now + STORM_MS, warned: false };
      this.work.clear();
      this.healedIds.clear();
      this.hideFinds();
      for (const [id, m] of this.mv) {
        const g = this.field.grid.nearest(m.x, m.y, 60);
        if (g) Object.assign(m, g);
        this.host.correct(id, m.x, m.y);
      }
      this.host.views();
    }
  }
  override act(id: number, a: GameAct): ActResult {
    const m = this.mv.get(id);
    if (!m || a.t !== 'dig') return fail('지금은 할 수 없어요.');
    const now = Date.now();
    if (now - (this.last.get(id) ?? 0) < SHOVEL_MS) return OK;
    this.last.set(id, now);
    const [dx, dy] = [[0, 1], [0, -1], [-1, 0], [1, 0]][m.dir];
    const cells = new Set<number>();
    const cx = Math.floor((m.x + dx * 13) / TILE);
    const cy = Math.floor((m.y - 4 + dy * 12) / TILE);
    for (const [i, j] of dx ? [[cx, cy], [cx, cy - 1], [cx, cy + 1]] : [[cx, cy], [cx - 1, cy], [cx + 1, cy]])
      if (i >= 0 && j >= 0 && i < SNOW.cols && j < SNOW.rows) cells.add(j * SNOW.cols + i);
    cells.add(Math.floor((m.y - 3) / TILE) * SNOW.cols + Math.floor(m.x / TILE));
    const big = this.plow.has(id);
    // 제설기: 앞쪽 세 줄 × 두 칸을 한 번에
    if (big)
      for (let f = 0; f <= 1; f++)
        for (let k = -1; k <= 1; k++) {
          const i = cx + dx * f + (dx ? 0 : k);
          const j = cy + dy * f + (dx ? k : 0);
          if (i >= 0 && j >= 0 && i < SNOW.cols && j < SNOW.rows) cells.add(j * SNOW.cols + i);
        }
    const ch: [number, number][] = [];
    for (const c of cells) {
      if (!(this.depth[c] > 0)) continue;
      const n = big ? Math.min(2, this.depth[c]) : 1;
      this.depth[c] -= n;
      this.left -= n;
      ch.push([c, this.depth[c]]);
      if (!this.depth[c] && this.finds.has(c)) {
        const what = this.finds.get(c)!;
        this.finds.delete(c);
        const x = (c % SNOW.cols) * TILE + 8;
        const y = Math.floor(c / SNOW.cols) * TILE + 8;
        this.host.delta({ k: 'find', x, y, what, by: id });
        this.part(x, y);
      }
    }
    if (!ch.length) return OK;
    const w = (this.work.get(id) ?? 0) + ch.length;
    this.work.set(id, w);
    this.all.set(id, (this.all.get(id) ?? 0) + ch.length);
    this.host.delta({ k: 'snow', c: ch, by: id, done: this.total - this.left, work: w });
    if (w >= HEAL_GOAL.snow! && !this.healedIds.has(id)) {
      this.healedIds.add(id);
      this.host.healed(id);
    }
    if (this.left <= 0 && !this.clearedAt) {
      this.clearedAt = now;
      this.host.chat({ from: 0, nickname: '진행', text: '눈밭을 모두 치웠어요! 잠시 뒤 새 눈이 내려요.', ch: 'sys' });
      this.host.views();
    }
    return OK;
  }
  /** 찾은 물건 넷이면 눈사람 하나. 완성되면 모두 잠깐 제설기를 탐 */
  private part(x: number, y: number) {
    this.parts = (this.parts + 1) % 4;
    this.host.delta({ k: 'man', x, y, parts: this.parts });
    if (this.parts) return;
    this.men.push([x, y + 6]);
    for (const id of this.players.keys()) this.plow.give(id, PLOW_MS * 0.75);
    this.host.views();
  }
  override frame() {
    return { p: [...this.mv.keys()].map((id) => this.st(id, this.plow.has(id) ? 1 : 0)) };
  }
  view(viewer: number | null): SnowView {
    const m = viewer !== null ? this.mv.get(viewer) : undefined;
    return {
      g: 'snow', round: this.round, me: { speed: m ? MOVE_SPEED * (this.plow.has(viewer!) ? 1.7 : 1.25) : 0, x: m?.x ?? this.field.w / 2, y: m?.y ?? this.field.h / 2 },
      players: name2(this.players), depth: this.depth, seed: this.seed, done: this.total - this.left, total: this.total, work: Object.fromEntries(this.work), goal: HEAL_GOAL.snow!, clearedAt: this.clearedAt, items: this.items, parts: this.parts, men: this.men,
    };
  }
}

// ------------------------------------------------------------------ 타일 점령전

const COUNT_MS = 4000 / FAST;
const BOOTS_MS = 6000 / FAST;

export class TerritoryGame extends ArenaEngine {
  private phase: 'count' | 'play' | 'end' = 'count';
  private endsAt = 0;
  private team = new Map<number, number>();
  private teams: number;
  private tiles: number[] = [];
  private changed = new Map<number, number>();
  private names: Record<number, [string, number, number]> = {};
  private items: PickItem[] = [];
  private itemId = 1;
  private nextItem = 0;
  private rush = false;
  private boots = new Boost();

  constructor(host: Host, list: GP[]) {
    super(host, list);
    this.teams = list.length >= 9 ? 4 : 2;
    for (let j = 0; j < TERRI.rows; j++) for (let i = 0; i < TERRI.cols; i++) this.tiles.push(terriBlocked(i, j) ? -2 : -1);
    shuffle(list).forEach((p, i) => {
      const t = i % this.teams;
      this.team.set(p.id, t);
      this.names[p.id] = [p.nickname, p.look, t];
      const s = TERRITORY.spawns[t];
      const k = Math.floor(i / this.teams);
      this.spawn(p.id, { x: s.x + ((k % 3) - 1) * 18, y: s.y + Math.floor(k / 3) * 16 });
    });
  }
  override start() {
    this.endsAt = Date.now() + COUNT_MS;
    this.host.views();
  }
  protected grid() {
    return TERRITORY.grid;
  }
  protected override speed(id: number) {
    return this.phase === 'play' ? MOVE_SPEED * (this.boots.loose(id) ? 2.3 : 1.6) : 0;
  }
  private paint(id: number, x: number, y: number) {
    this.cell(Math.floor((y - 3) / TILE) * TERRI.cols + Math.floor(x / TILE), this.team.get(id)!);
  }
  /** 아이템을 주우면 바로 씀: 폭탄(둥글게) · 십자 물감(가로세로) · 장화(빨라짐) */
  private use(id: number, [, x, y, kind]: PickItem) {
    const t = this.team.get(id)!;
    const ci = Math.floor(x / TILE);
    const cj = Math.floor((y - 3) / TILE);
    if (kind === 2) {
      this.boots.give(id, BOOTS_MS);
      this.host.viewTo(id);
    } else
      for (let j = 0; j < TERRI.rows; j++)
        for (let i = 0; i < TERRI.cols; i++) {
          const [dx, dy] = [Math.abs(i - ci), Math.abs(j - cj)];
          if (kind === 0 ? Math.hypot(dx, dy) < 3.3 : (!dx && dy <= 9) || (!dy && dx <= 9)) this.cell(j * TERRI.cols + i, t);
        }
    this.host.delta({ k: 'got', by: id, kind, x, y });
  }
  private drops(now: number) {
    const rush = this.endsAt - now < 20_000 / FAST;
    if (rush && !this.rush) {
      this.rush = true;
      this.nextItem = now;
      this.host.delta({ k: 'items', l: this.items, rush: true });
    }
    if (now < this.nextItem) return;
    this.nextItem = now + (rush ? 2000 : 6000) / FAST;
    if (this.items.length >= (rush ? 6 : 2 + this.teams / 2)) return;
    const at = itemSpot(TERRI.cols, TERRI.rows, (x, y) => TERRITORY.grid.canStand(x, y), this.items);
    if (!at) return;
    this.items.push([this.itemId, at.x, at.y, [0, 1, 2, 0, 2, 1][this.itemId++ % 6]]);
    this.host.delta({ k: 'items', l: this.items });
  }
  private cell(c: number, t: number) {
    if (this.tiles[c] === undefined || this.tiles[c] === -2 || this.tiles[c] === t) return;
    this.tiles[c] = t;
    this.changed.set(c, t);
  }
  protected override onMove(id: number, from: { x: number; y: number }, m: Mover) {
    if (this.phase !== 'play') return;
    const n = Math.max(1, Math.ceil(Math.hypot(m.x - from.x, m.y - from.y) / 8));
    for (let i = 1; i <= n; i++) this.paint(id, from.x + ((m.x - from.x) * i) / n, from.y + ((m.y - from.y) * i) / n);
    const it = this.items.find((i) => Math.hypot(i[1] - m.x, i[2] - m.y) < PICK_R);
    if (!it) return;
    this.items = this.items.filter((i) => i !== it);
    this.use(id, it);
    this.host.delta({ k: 'items', l: this.items });
  }
  private pct() {
    const c = new Array<number>(this.teams).fill(0);
    let total = 0;
    for (const t of this.tiles) {
      if (t !== -2) total++;
      if (t >= 0) c[t]++;
    }
    return c.map((n) => Math.round((n / total) * 1000) / 10);
  }
  override tick(now: number) {
    if (this.over) return;
    if (this.phase === 'count' && now >= this.endsAt) {
      this.phase = 'play';
      this.endsAt = now + TERRI.ms / FAST;
      this.nextItem = now + 5000 / FAST;
      for (const [id, m] of this.mv) this.paint(id, m.x, m.y);
      this.host.views();
      return;
    }
    if (this.phase === 'play') {
      this.boots.tick(now, (id) => this.host.viewTo(id));
      this.drops(now);
    }
    if (this.changed.size) {
      this.host.delta({ k: 'tiles', c: [...this.changed], pct: this.pct() });
      this.changed.clear();
    }
    if (this.phase === 'play' && now >= this.endsAt) this.finish();
  }
  private finish() {
    this.phase = 'end';
    this.over = true;
    this.host.views();
    const pct = this.pct();
    const max = Math.max(...pct);
    const top = pct.map((p, i) => [p, i]).filter(([p]) => p === max).map(([, i]) => i);
    const active = (id: number) => (this.mv.get(id)?.dist ?? 0) > 150;
    this.host.finish({
      result: {
        title: top.length > 1 ? '무승부' : `${TEAM_COLORS[top[0]].name} 팀 승리`,
        sub: pct.map((p, i) => `${TEAM_COLORS[i].name} ${p}%`).join('  ·  '),
        lines: [...this.players.values()].sort((a, b) => this.team.get(a.id)! - this.team.get(b.id)!).map((p) => ({ id: p.id, name: p.nickname, text: `${TEAM_COLORS[this.team.get(p.id)!].name} 팀`, win: top.length === 1 && this.team.get(p.id) === top[0] })),
      },
      done: [...this.players.keys()].filter(active),
      winners: top.length > 1 ? [] : [...this.players.keys()].filter((id) => this.team.get(id) === top[0] && active(id)),
    });
  }
  override leave(id: number) {
    super.leave(id);
    if (!this.over && this.players.size < 2) this.finish();
  }
  override frame() {
    return { p: [...this.mv.keys()].map((id) => this.st(id, this.team.get(id)! + (this.boots.has(id) ? 8 : 0))) };
  }
  view(viewer: number | null): TerritoryView {
    const m = viewer !== null ? this.mv.get(viewer) : undefined;
    return {
      g: 'territory', phase: this.phase, endsAt: this.endsAt, teams: this.teams, players: this.names, tiles: this.tiles, items: this.items,
      me: { speed: !m || this.phase !== 'play' ? 0 : MOVE_SPEED * (this.boots.has(viewer!) ? 2.3 : 1.6), x: m?.x ?? TERRITORY.w / 2, y: m?.y ?? TERRITORY.h / 2, team: viewer !== null ? this.team.get(viewer) ?? -1 : -1 },
    };
  }
}

// ------------------------------------------------------------------ 피구

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 들고 있는 사람 */
  held: number | null;
  /** 던진 사람 (날아가는 동안) */
  by: number | null;
  until: number;
}
const FREE = new CollisionGrid(DODGE.w, DODGE.h);

export class DodgeGame extends ArenaEngine {
  private phase: 'count' | 'play' | 'end' = 'count';
  private endsAt = 0;
  private team = new Map<number, number>();
  private out = new Set<number>();
  private balls: Ball[] = [];
  private catching = new Map<number, number>();
  private coolCatch = new Map<number, number>();
  private grabLock = new Map<number, number>();
  private throws = new Map<number, number>();
  private hits = new Map<number, number>();
  private overtime = false;

  constructor(host: Host, list: GP[]) {
    super(host, list);
    const c = DODGE.court;
    shuffle(list).forEach((p, i) => {
      const t = i % 2;
      const k = Math.floor(i / 2);
      this.team.set(p.id, t);
      this.spawn(p.id, { x: t === 0 ? c.x + 40 + (k % 2) * 34 : c.x + c.w - 40 - (k % 2) * 34, y: c.y + 36 + k * 26 }, t === 0 ? 3 : 2);
    });
    const n = list.length >= 8 ? 2 : 1;
    for (let i = 0; i < n; i++) this.balls.push({ x: DODGE.w / 2, y: c.y + (c.h * (i + 1)) / (n + 1), vx: 0, vy: 0, held: null, by: null, until: 0 });
  }
  override start() {
    this.endsAt = Date.now() + COUNT_MS;
    this.host.views();
  }
  protected grid() {
    return FREE;
  }
  protected override speed() {
    return this.phase === 'play' ? MOVE_SPEED * 1.45 : 0;
  }
  protected override canStand(id: number, x: number, y: number) {
    return dodgeCanStand(x, y, this.team.get(id)!, this.out.has(id));
  }
  private alive(t: number) {
    return [...this.team].filter(([id, tm]) => tm === t && !this.out.has(id) && this.players.has(id)).length;
  }
  override tick(now: number, dt: number) {
    if (this.over) return;
    if (this.phase === 'count') {
      if (now >= this.endsAt) {
        this.phase = 'play';
        this.endsAt = now + DODGE.ms / FAST;
        this.host.views();
      }
      return;
    }
    const c = DODGE.court;
    for (const b of this.balls) {
      if (b.held !== null) {
        const m = this.mv.get(b.held);
        if (!m) b.held = null;
        else {
          b.x = m.x + [0, 0, -7, 7][m.dir];
          b.y = m.y - 8;
        }
        continue;
      }
      if (b.by !== null) {
        // 날아가는 공: 촘촘히 나눠서 판정
        const steps = 3;
        for (let k = 0; k < steps && b.by !== null; k++) {
          b.x += (b.vx * dt) / steps;
          b.y += (b.vy * dt) / steps;
          const t = this.team.get(b.by)!;
          for (const [id, m] of this.mv) {
            if (this.team.get(id) === t || this.out.has(id) || !this.players.has(id)) continue;
            const ready = (this.catching.get(id) ?? 0) > now;
            if (Math.hypot(m.x - b.x, m.y - 9 - b.y) > (ready ? DODGE.catchR : DODGE.hitR)) continue;
            if (ready) {
              this.host.delta({ k: 'catch', id, by: b.by });
              if (!this.out.has(b.by)) this.knock(b.by);
              b.held = id;
              b.by = null;
            } else {
              this.host.delta({ k: 'hit', id, by: b.by });
              this.hits.set(b.by, (this.hits.get(b.by) ?? 0) + 1);
              this.knock(id);
              b.by = null;
              b.vx *= -0.2;
              b.vy *= -0.2;
            }
            break;
          }
        }
        if (b.by !== null && (b.x < 10 || b.x > DODGE.w - 10 || b.y < 26 || b.y > DODGE.h - 6)) {
          b.x = Math.min(DODGE.w - 18, Math.max(18, b.x));
          b.y = Math.min(DODGE.h - 14, Math.max(36, b.y));
          b.by = null;
          b.vx *= -0.35;
          b.vy *= -0.35;
        }
        continue;
      }
      // 굴러다니는 공
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= 0.9;
      b.vy *= 0.9;
      b.x = Math.min(DODGE.w - 16, Math.max(16, b.x));
      b.y = Math.min(DODGE.h - 12, Math.max(36, b.y));
      // 아무도 못 닿는 곳에 오래 있으면 가운데로
      if (!b.until) b.until = now + 9000;
      if (now > b.until) Object.assign(b, { x: DODGE.w / 2, y: c.y + c.h / 2, vx: (Math.random() - 0.5) * 60, vy: 0, until: 0 });
      for (const [id, m] of this.mv) {
        if (!this.players.has(id) || (this.grabLock.get(id) ?? 0) > now || this.balls.some((o) => o.held === id)) continue;
        if (Math.hypot(m.x - b.x, m.y - 4 - b.y) < 15) {
          b.held = id;
          b.until = 0;
          break;
        }
      }
    }
    const [a0, a1] = [this.alive(0), this.alive(1)];
    if (!a0 || !a1) return this.finish();
    if (now >= this.endsAt) {
      if (a0 === a1 && !this.overtime) {
        this.overtime = true;
        this.endsAt = now + 25_000 / FAST;
        this.host.chat({ from: 0, nickname: '진행', text: '동점! 25초 연장전', ch: 'sys' });
        this.host.views();
      } else this.finish();
    }
  }
  private knock(id: number) {
    this.out.add(id);
    const t = this.team.get(id)!;
    for (const b of this.balls) if (b.held === id) b.held = null;
    const m = this.mv.get(id)!;
    const c = DODGE.court;
    m.x = t === 0 ? c.x + c.w + 28 : c.x - 28;
    m.y = c.y + 40 + Math.random() * (c.h - 80);
    this.host.correct(id, m.x, m.y);
    this.host.views();
  }
  override act(id: number, a: GameAct): ActResult {
    const m = this.mv.get(id);
    if (!m || a.t !== 'throw' || this.phase !== 'play') return fail('지금은 할 수 없어요.');
    const now = Date.now();
    const b = this.balls.find((x) => x.held === id);
    if (!b) {
      if (this.out.has(id)) return fail('공을 먼저 주워주세요.');
      if ((this.coolCatch.get(id) ?? 0) > now) return fail('잡기 준비 중');
      this.catching.set(id, now + DODGE.catchMs);
      this.coolCatch.set(id, now + DODGE.catchCool);
      this.host.delta({ k: 'cool', ms: DODGE.catchCool }, [id]);
      return OK;
    }
    const ang = Number.isFinite(a.a) ? a.a : [Math.PI / 2, -Math.PI / 2, Math.PI, 0][m.dir];
    b.held = null;
    b.by = id;
    b.until = 0;
    b.x = m.x + Math.cos(ang) * 10;
    b.y = m.y - 8 + Math.sin(ang) * 10;
    b.vx = Math.cos(ang) * DODGE.ballSpeed;
    b.vy = Math.sin(ang) * DODGE.ballSpeed;
    this.grabLock.set(id, now + 500);
    this.throws.set(id, (this.throws.get(id) ?? 0) + 1);
    this.host.delta({ k: 'throw', by: id });
    return OK;
  }
  private finish() {
    this.phase = 'end';
    this.over = true;
    this.host.views();
    const a = [this.alive(0), this.alive(1)];
    const w: number = a[0] === a[1] ? -1 : a[0] > a[1] ? 0 : 1;
    const active = (id: number) => (this.mv.get(id)?.dist ?? 0) > 120 || (this.throws.get(id) ?? 0) > 0;
    this.host.finish({
      result: {
        title: w < 0 ? '무승부' : `${TEAM_COLORS[w].name} 팀 승리`, sub: `남은 인원 ${a[0]} : ${a[1]}`,
        lines: [...this.players.values()].sort((x, y) => this.team.get(x.id)! - this.team.get(y.id)!).map((p) => ({ id: p.id, name: p.nickname, text: `${TEAM_COLORS[this.team.get(p.id)!].name} · 아웃시킨 사람 ${this.hits.get(p.id) ?? 0}명`, win: this.team.get(p.id) === w })),
      },
      done: [...this.players.keys()].filter(active),
      winners: w < 0 ? [] : [...this.players.keys()].filter((id) => this.team.get(id) === w && active(id)),
    });
  }
  override frame() {
    const now = Date.now();
    return {
      p: [...this.mv.keys()].filter((id) => this.players.has(id)).map((id) => this.st(id, this.team.get(id)! + (this.out.has(id) ? 2 : 0) + ((this.catching.get(id) ?? 0) > now ? 4 : 0))),
      x: this.balls.map((b) => [Math.round(b.x), Math.round(b.y), b.held ?? 0, b.by ? 1 : 0]),
    };
  }
  view(viewer: number | null): DodgeView {
    const m = viewer !== null ? this.mv.get(viewer) : undefined;
    return {
      g: 'dodge', phase: this.phase, endsAt: this.endsAt, alive: [this.alive(0), this.alive(1)],
      me: { speed: m ? this.speed() : 0, x: m?.x ?? DODGE.w / 2, y: m?.y ?? DODGE.h / 2, team: viewer !== null ? this.team.get(viewer) ?? -1 : -1, out: viewer !== null && this.out.has(viewer) },
      players: Object.fromEntries([...this.players.values()].map((p) => [p.id, [p.nickname, p.look, this.team.get(p.id)!, this.out.has(p.id)] as [string, number, number, boolean]])),
    };
  }
}

// ------------------------------------------------------------------ 졸업전시 애프터 갤러리

export class ExpoHall extends ArenaEngine {
  constructor(host: Host) {
    super(host, []);
  }
  protected grid() {
    return EXPO.grid;
  }
  override join(p: GP) {
    this.players.set(p.id, p);
    this.spawn(p.id, EXPO.spawns[Math.floor(Math.random() * EXPO.spawns.length)], 1 as Dir);
    this.host.views();
    return true;
  }
  override leave(id: number) {
    super.leave(id);
    this.host.views();
  }
  where(id: number) {
    return this.mv.get(id) ?? null;
  }
  override frame() {
    return { p: [...this.mv.keys()].map((id) => this.st(id)) };
  }
  view(viewer: number | null): ExpoView {
    const m = viewer !== null ? this.mv.get(viewer) : undefined;
    return {
      g: 'expo', me: { speed: m ? this.speed(viewer!) : 0, x: m?.x ?? EXPO.title.x, y: m?.y ?? EXPO.title.y + 120 },
      players: Object.fromEntries([...this.players].map(([id, p]) => [id, [p.nickname, p.look, p.grade] as [string, number, number]])),
    };
  }
}
