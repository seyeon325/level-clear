/** 이동형 게임: 숨바꼭질 · 눈 치우기 · 타일 점령전 · 피구 · 애프터 갤러리 / 작업대: 발굴 */
import {
  buildSnowField, DODGE, dodgeCanStand, EXPO, nearestSpot, SEEK_VISION, SNOW, SPOT_REACH, TEAM_COLORS, TERRI, TERRITORY, terriBlocked, VILLA,
} from '../../shared/arena';
import { MOVE_SPEED, TILE } from '../../shared/constants';
import { CollisionGrid, mulberry32 } from '../../shared/grid';
import {
  GEMS, HEAL_GOAL,
  type ArenaState, type DigPiece, type DigView, type DodgeView, type ExpoView, type GameAct, type GameChat, type HidePhase, type HideView, type RoomOpts, type SnowView, type TerritoryView,
} from '../../shared/level';
import type { ActResult, Dir } from '../../shared/protocol';
import { ArenaEngine, Engine, fail, OK, shuffle, type GP, type Host, type Mover } from './base';

const FAST = Number(process.env.GAME_FAST ?? 1) || 1;
const name2 = (m: Map<number, GP>) => Object.fromEntries([...m].map(([id, p]) => [id, [p.nickname, p.look] as [string, number]]));

// ------------------------------------------------------------------ 숨바꼭질

const HIDE_MS = 30_000 / FAST;
const SEEK_MS = 90_000 / FAST;
const INSPECT_MS = 1600;

export class HideGame extends ArenaEngine {
  private phase: HidePhase = 'hiding';
  private endsAt = 0;
  private seekers = new Set<number>();
  private spotOf = new Map<number, number>();
  private found: number[] = [];
  private names: Record<number, [string, number]>;
  private cool = new Map<number, number>();
  private news = '';
  private start_: number;
  private rustleAt = 0;

  constructor(host: Host, list: GP[], opts: RoomOpts) {
    super(host, list);
    const n = opts.seekers === 1 || opts.seekers === 2 ? Math.min(opts.seekers, list.length - 2) : list.length >= 8 ? 2 : 1;
    const order = shuffle(list);
    order.forEach((p, i) => {
      if (i < n) {
        this.seekers.add(p.id);
        this.spawn(p.id, { x: VILLA.wait.x + i * 18, y: VILLA.wait.y });
      } else this.spawn(p.id, VILLA.spawns[i % VILLA.spawns.length]);
    });
    this.names = name2(this.players);
    this.start_ = list.length - n;
  }
  override start() {
    this.endsAt = Date.now() + HIDE_MS;
    this.news = '30초 안에 숨을 곳을 찾으세요!';
    this.host.views();
  }
  protected grid() {
    return VILLA.grid;
  }
  protected override speed(id: number) {
    if (this.phase === 'end' || this.found.includes(id) || this.spotOf.has(id)) return 0;
    if (this.seekers.has(id)) return this.phase === 'seeking' ? MOVE_SPEED * 1.35 : 0;
    return MOVE_SPEED * 1.2;
  }
  private hiders() {
    return [...this.players.keys()].filter((id) => !this.seekers.has(id) && !this.found.includes(id));
  }
  override tick(now: number) {
    if (this.over) return;
    if (this.phase === 'hiding' && now >= this.endsAt) {
      this.phase = 'seeking';
      this.endsAt = now + SEEK_MS;
      this.news = '술래가 움직이기 시작했어요!';
      this.host.views();
      return;
    }
    if (this.phase !== 'seeking') return;
    // 술래가 숨지 않은 사람과 부딪히면 바로 발견
    for (const s of this.seekers) {
      const a = this.mv.get(s);
      if (!a) continue;
      for (const id of this.hiders()) {
        if (this.spotOf.has(id)) continue;
        const b = this.mv.get(id);
        if (b && Math.hypot(a.x - b.x, a.y - b.y) < 17) this.catch(id);
      }
    }
    // 마지막 30초: 숨은 가구에서 가끔 바스락 (가짜 소리도 하나 섞음)
    if (this.endsAt - now < 30_000 / FAST && now - this.rustleAt > 8000 / FAST) {
      this.rustleAt = now;
      const real = [...new Set(this.spotOf.values())];
      if (real.length) {
        const pick = [real[Math.floor(Math.random() * real.length)], Math.floor(Math.random() * VILLA.spots.length)];
        this.host.delta({ k: 'rustle', spots: shuffle(pick).map((i) => [VILLA.spots[i].x, VILLA.spots[i].y - 10] as [number, number]) });
      }
    }
    if (!this.hiders().length) return this.finish(true);
    if (now >= this.endsAt) this.finish(false);
  }
  private catch(id: number) {
    if (this.found.includes(id)) return;
    const m = this.mv.get(id)!;
    this.found.push(id);
    this.spotOf.delete(id);
    this.news = `${this.names[id][0]} 님 발견! 남은 사람 ${this.hiders().length}명`;
    this.host.delta({ k: 'caught', id, x: m.x, y: m.y });
    this.host.views();
  }
  private finish(seekersWin: boolean) {
    if (this.over) return;
    this.phase = 'end';
    this.over = true;
    const left = this.hiders();
    this.news = seekersWin ? '모두 찾았어요!' : '끝까지 숨었어요!';
    this.host.views();
    const win = (id: number) => (this.seekers.has(id) ? seekersWin : left.includes(id));
    const active = (id: number) => (this.mv.get(id)?.dist ?? 0) > 60;
    this.host.finish({
      result: {
        title: seekersWin ? '술래 승리' : '숨은 팀 승리',
        sub: seekersWin ? `${this.start_}명을 모두 찾았어요` : `마지막까지 살아남은 사람: ${left.map((i) => this.names[i][0]).join(', ')}`,
        lines: [...this.players.keys()].map((id) => ({
          id, name: this.names[id][0], win: win(id),
          text: this.seekers.has(id) ? '술래' : left.includes(id) ? (this.spotOf.has(id) ? `${VILLA.spots[this.spotOf.get(id)!].name}에서 생존` : '생존') : `${this.found.indexOf(id) + 1}번째로 발견`,
        })),
      },
      done: [...this.players.keys()].filter(active),
      winners: [...this.players.keys()].filter((i) => win(i) && active(i)),
    });
  }
  override act(id: number, a: GameAct): ActResult {
    const m = this.mv.get(id);
    if (!m || this.phase === 'end') return fail('관전 중이에요.');
    if (a.t === 'hide') {
      if (this.seekers.has(id) || this.found.includes(id)) return fail('지금은 숨을 수 없어요.');
      if (this.spotOf.has(id)) return fail('이미 숨어 있어요.');
      const s = nearestSpot(m.x, m.y);
      if (!s || s.id !== a.spot) return fail('조금 더 가까이 가주세요.');
      if ([...this.spotOf.values()].filter((v) => v === s.id).length >= 2) return fail('여기는 꽉 찼어요!');
      this.spotOf.set(id, s.id);
      m.moving = false;
      this.host.viewTo(id);
      return OK;
    }
    if (a.t === 'unhide') {
      if (!this.spotOf.delete(id)) return fail('숨어 있지 않아요.');
      m.lastAt = Date.now();
      this.host.viewTo(id);
      return OK;
    }
    if (a.t === 'inspect') {
      if (!this.seekers.has(id) || this.phase !== 'seeking') return fail('지금은 조사할 수 없어요.');
      const now = Date.now();
      if ((this.cool.get(id) ?? 0) > now) return fail('잠깐 숨 고르는 중…');
      const s = VILLA.spots[a.spot];
      if (!s || Math.hypot(Math.max(Math.abs(m.x - s.x) - s.w / 2, 0), Math.max(m.y - s.y, s.y - s.h - m.y, 0)) > SPOT_REACH + 8) return fail('조금 더 가까이 가주세요.');
      this.cool.set(id, now + INSPECT_MS);
      const hit = [...this.spotOf].filter(([, v]) => v === s.id).map(([k]) => k);
      this.host.delta({ k: 'inspect', spot: s.id, by: id, hit });
      this.host.delta({ k: 'cool', ms: INSPECT_MS }, [id]);
      hit.forEach((h) => this.catch(h));
      return OK;
    }
    return fail('지금은 할 수 없어요.');
  }
  override chatChannel(id: number): { ch: GameChat['ch']; to?: number[]; block?: string } {
    if (this.phase === 'end') return { ch: 'room' };
    if (this.found.includes(id)) return { ch: 'dead', to: this.found };
    return { ch: 'room' };
  }
  override leave(id: number) {
    const wasSeeker = this.seekers.delete(id);
    this.spotOf.delete(id);
    super.leave(id);
    if (this.over) return;
    if (wasSeeker && !this.seekers.size) this.finish(false);
    else if (!this.hiders().length) this.finish(true);
    else this.host.views();
  }
  /**
   * 술래에게는 시야 안의 '숨지 않은' 사람만 보냄. 숨은 위치는 어떤 경우에도 술래·관전자에게 보내지 않음.
   */
  override frame(viewer: number | null) {
    const p: ArenaState[] = [];
    const x: number[][] = [];
    const me = viewer !== null ? this.mv.get(viewer) : undefined;
    const seeker = viewer !== null && this.seekers.has(viewer);
    for (const [id, m] of this.mv) {
      if (this.found.includes(id)) continue;
      const self = id === viewer;
      const hidden = this.spotOf.has(id);
      if (self) {
        p.push(this.st(id, hidden ? 1 : 0));
        continue;
      }
      if (viewer === null || !me) {
        if (this.seekers.has(id)) p.push(this.st(id));
        continue;
      }
      if (seeker) {
        if (this.phase === 'hiding') continue;
        if (this.seekers.has(id)) p.push(this.st(id));
        else if (!hidden) {
          const d = Math.hypot(m.x - me.x, m.y - me.y);
          if (d < SEEK_VISION) p.push(this.st(id));
          else if (m.moving && d < 230) x.push([Math.round(m.x / 24) * 24 + Math.round(Math.random() * 20 - 10), Math.round(m.y / 24) * 24]); // 발소리 (대략적인 위치)
        }
      } else if (!hidden && !(this.seekers.has(id) && this.phase === 'hiding')) p.push(this.st(id));
    }
    return { p, x };
  }
  view(viewer: number | null): HideView {
    const m = viewer !== null ? this.mv.get(viewer) : undefined;
    const isF = viewer !== null && this.found.includes(viewer);
    return {
      g: 'hide', phase: this.phase, endsAt: this.endsAt,
      me: {
        role: !m || isF ? 'watch' : this.seekers.has(viewer!) ? 'seeker' : 'hider', spot: viewer !== null ? this.spotOf.get(viewer) ?? null : null, found: isF,
        speed: m ? this.speed(viewer!) : 0, x: m?.x ?? VILLA.w / 2, y: m?.y ?? VILLA.h / 2,
      },
      seekers: [...this.seekers], left: this.hiders().length, total: this.start_, found: this.found, names: this.names, news: this.news,
    };
  }
}

// ------------------------------------------------------------------ 눈 치우기

const SHOVEL_MS = 330;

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

  constructor(host: Host, list: GP[]) {
    super(host, list);
    list.forEach((p, i) => this.spawn(p.id, this.field.spawns[i % 12]));
    this.hideFinds();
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
    this.host.views();
  }
  override tick(now: number) {
    if (this.clearedAt && now - this.clearedAt > 12_000 / FAST) {
      // 새 눈이 내려 다시 시작
      this.round++;
      this.seed++;
      this.field = buildSnowField(this.seed);
      this.depth = [...this.field.start];
      this.total = this.left = this.depth.reduce((a, b) => a + b, 0);
      this.clearedAt = 0;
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
    const ch: [number, number][] = [];
    for (const c of cells) {
      if (!(this.depth[c] > 0)) continue;
      this.depth[c]--;
      this.left--;
      ch.push([c, this.depth[c]]);
      if (!this.depth[c] && this.finds.has(c)) {
        const what = this.finds.get(c)!;
        this.finds.delete(c);
        this.host.delta({ k: 'find', x: (c % SNOW.cols) * TILE + 8, y: Math.floor(c / SNOW.cols) * TILE + 8, what, by: id });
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
  override frame() {
    return { p: [...this.mv.keys()].map((id) => this.st(id)) };
  }
  view(viewer: number | null): SnowView {
    const m = viewer !== null ? this.mv.get(viewer) : undefined;
    return {
      g: 'snow', round: this.round, me: { speed: m ? this.speed(viewer!) : 0, x: m?.x ?? this.field.w / 2, y: m?.y ?? this.field.h / 2 },
      players: name2(this.players), depth: this.depth, seed: this.seed, done: this.total - this.left, total: this.total, work: Object.fromEntries(this.work), goal: HEAL_GOAL.snow!, clearedAt: this.clearedAt,
    };
  }
}

// ------------------------------------------------------------------ 발굴 작업실

const DIG_W = 320;
const DIG_H = 200;

export class DigGame extends Engine {
  private round = 1;
  private pieces: DigPiece[] = [];
  private total = 0;
  private work = new Map<number, number>();
  private healedIds = new Set<number>();
  private gems: { by: number; k: number }[] = [];
  private clearedAt = 0;
  private cool = new Map<number, number>();

  constructor(host: Host, list: GP[], private opts: RoomOpts) {
    super(host, list);
    this.fill();
  }
  private get mode() {
    return this.opts.dig === 'sort' ? 'sort' : 'search';
  }
  private fill() {
    const pieces: DigPiece[] = [];
    let id = 1;
    const put = (k: number, spread: number): DigPiece => {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * spread;
      return { id: id++, k, v: Math.floor(Math.random() * 3), x: Math.round(DIG_W / 2 + Math.cos(a) * r * 1.5), y: Math.round(DIG_H / 2 + Math.sin(a) * r), r: Math.round(Math.random() * 7) };
    };
    // 보석은 맨 아래, 잡동사니가 그 위에 쌓임 (배열 뒤쪽이 위)
    const gemN = this.mode === 'search' ? 12 : 5;
    for (let i = 0; i < gemN; i++) {
      const x = Math.random();
      const k = x < 0.3 ? 0 : x < 0.5 ? 1 : x < 0.64 ? 2 : x < 0.76 ? 3 : x < 0.87 ? 4 : x < 0.94 ? 5 : x < 0.98 ? 6 : 7;
      pieces.push(put(10 + k, 55));
    }
    const n = this.mode === 'search' ? 110 : 90;
    for (let i = 0; i < n; i++) pieces.push(put(Math.floor(Math.random() * 5), this.mode === 'search' ? 66 + (i / n) * 12 : 82));
    this.pieces = pieces;
    this.total = pieces.length;
  }
  override start() {
    this.host.views();
  }
  override join(p: GP) {
    this.players.set(p.id, p);
    this.host.views();
    return true;
  }
  override leave(id: number) {
    super.leave(id);
    this.host.views();
  }
  override tick(now: number) {
    if (this.clearedAt && now - this.clearedAt > 10_000 / FAST) {
      this.round++;
      this.clearedAt = 0;
      this.gems = [];
      this.work.clear();
      this.healedIds.clear();
      this.fill();
      this.host.views();
    }
  }
  /** 위에 다른 물건이 덮여 있는지 */
  private covered(p: DigPiece, limit: number) {
    const i = this.pieces.indexOf(p);
    let n = 0;
    for (let j = i + 1; j < this.pieces.length; j++) if (Math.hypot(this.pieces[j].x - p.x, this.pieces[j].y - p.y) < 13) n++;
    return n > limit;
  }
  override act(id: number, a: GameAct): ActResult {
    if (!this.players.has(id)) return fail('관전 중이에요.');
    if (a.t !== 'sort' && a.t !== 'gem') return fail('지금은 할 수 없어요.');
    const now = Date.now();
    if (now - (this.cool.get(id) ?? 0) < 120) return fail('천천히!');
    this.cool.set(id, now);
    const p = this.pieces.find((x) => x.id === a.id);
    if (!p) return fail('다른 사람이 먼저 가져갔어요.');
    if (a.t === 'gem') {
      if (p.k < 10) return fail('보석이 아니에요.');
      if (this.covered(p, 1)) return fail('아직 다른 물건에 덮여 있어요.');
      this.pieces = this.pieces.filter((x) => x !== p);
      const k = p.k - 10;
      this.gems.push({ by: id, k });
      this.host.delta({ k: 'gem', id: p.id, by: id, gem: k });
      if (k >= 5) this.host.chat({ from: 0, nickname: '진행', text: `${this.players.get(id)!.nickname} 님이 ${GEMS[k]}을(를) 발견했어요!`, ch: 'sys' });
      this.progress(id, 2);
      return OK;
    }
    if (p.k >= 10) return fail('보석은 눌러서 주워주세요.');
    if (this.covered(p, 3)) return fail('위에 쌓인 것부터 치워주세요.');
    if (this.mode === 'sort' && a.bin !== p.k) return fail('다른 상자예요. 종류를 다시 봐주세요.');
    this.pieces = this.pieces.filter((x) => x !== p);
    const w = this.progress(id, 1);
    this.host.delta({ k: 'piece', id: p.id, by: id, bin: p.k, work: w });
    return OK;
  }
  private progress(id: number, n: number) {
    const w = (this.work.get(id) ?? 0) + n;
    this.work.set(id, w);
    if (w >= HEAL_GOAL.dig! && !this.healedIds.has(id)) {
      this.healedIds.add(id);
      this.host.healed(id);
    }
    if (!this.pieces.length && !this.clearedAt) {
      this.clearedAt = Date.now();
      this.host.chat({ from: 0, nickname: '진행', text: '작업대를 모두 정리했어요! 잠시 뒤 새 상자가 도착해요.', ch: 'sys' });
      this.host.views();
    }
    return w;
  }
  view(): DigView {
    return {
      g: 'dig', mode: this.mode, round: this.round, pieces: this.pieces, total: this.total, players: name2(this.players), work: Object.fromEntries(this.work), gems: this.gems,
      goal: HEAL_GOAL.dig!, clearedAt: this.clearedAt,
    };
  }
}

// ------------------------------------------------------------------ 타일 점령전

const COUNT_MS = 4000 / FAST;

export class TerritoryGame extends ArenaEngine {
  private phase: 'count' | 'play' | 'end' = 'count';
  private endsAt = 0;
  private team = new Map<number, number>();
  private teams: number;
  private tiles: number[] = [];
  private changed = new Map<number, number>();
  private names: Record<number, [string, number, number]> = {};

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
  protected override speed() {
    return this.phase === 'play' ? MOVE_SPEED * 1.6 : 0;
  }
  private paint(id: number, x: number, y: number) {
    const c = Math.floor((y - 3) / TILE) * TERRI.cols + Math.floor(x / TILE);
    const t = this.team.get(id)!;
    if (this.tiles[c] === undefined || this.tiles[c] === -2 || this.tiles[c] === t) return;
    this.tiles[c] = t;
    this.changed.set(c, t);
  }
  protected override onMove(id: number, from: { x: number; y: number }, m: Mover) {
    if (this.phase !== 'play') return;
    const n = Math.max(1, Math.ceil(Math.hypot(m.x - from.x, m.y - from.y) / 8));
    for (let i = 1; i <= n; i++) this.paint(id, from.x + ((m.x - from.x) * i) / n, from.y + ((m.y - from.y) * i) / n);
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
      for (const [id, m] of this.mv) this.paint(id, m.x, m.y);
      this.host.views();
      return;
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
    return { p: [...this.mv.keys()].map((id) => this.st(id, this.team.get(id))) };
  }
  view(viewer: number | null): TerritoryView {
    const m = viewer !== null ? this.mv.get(viewer) : undefined;
    return {
      g: 'territory', phase: this.phase, endsAt: this.endsAt, teams: this.teams, players: this.names, tiles: this.tiles,
      me: { speed: m ? this.speed() : 0, x: m?.x ?? TERRITORY.w / 2, y: m?.y ?? TERRITORY.h / 2, team: viewer !== null ? this.team.get(viewer) ?? -1 : -1 },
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
            if (Math.hypot(m.x - b.x, m.y - 9 - b.y) > 10) continue;
            if ((this.catching.get(id) ?? 0) > now) {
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
