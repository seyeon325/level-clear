/** 숨바꼭질 · 눈 치우기 · 점령전 · 피구 */
import {
  buildSnowField, DODGE, dodgeCanStand, nearestSpot, SEEK_VISION, SNOW, TEAM_COLORS, TERRI, TERRITORY, VILLA,
} from '../../../shared/arena';
import type { DodgeView, GameDelta, GameView, HideView, SnowView, TerritoryView } from '../../../shared/level';
import { sfx } from '../audio/Sound';
import { buildProp, snowman } from '../game/art/props';
import type { PropKind } from '../../../shared/map';
import type { App } from '../ui/App';
import { fill, h } from '../ui/dom';
import { bakeDodge, bakeSnowBase, bakeTerritory, bakeVilla, ballArt, drawChar, paintSnowCell, pillarArt, spotArt, teamTile, snap } from './arenaArt';
import { ArenaView, type Act, type G, type Item } from './ArenaView';

// ------------------------------------------------------------------ 숨바꼭질

export class HideArena extends ArenaView {
  private v!: HideView;
  private img = bakeVilla();
  private spots = VILLA.spots.map((s) => ({ s, img: spotArt(s), shake: 0 }));
  private cool = 0;
  private marks: { x: number; y: number; t0: number; kind: 'step' | 'rustle' }[] = [];
  private stat = h('div', { class: 'g-stat' });
  private near: number | null = null;

  constructor(app: App, watch: boolean) {
    super(app, VILLA.w, VILLA.h, watch);
    this.hud.append(this.stat);
  }
  protected canStand(x: number, y: number) {
    return VILLA.grid.canStand(x, y);
  }
  protected info(v: GameView) {
    return (v as HideView).me;
  }
  protected override onView(view: GameView, first: boolean) {
    const v = view as HideView;
    const was = this.v;
    this.v = v;
    if (first || was?.phase !== v.phase || was.me.role !== v.me.role) {
      const role = v.me.role;
      if (first && role !== 'watch') this.app.toast(role === 'seeker' ? '당신은 술래예요. 30초 뒤에 움직일 수 있어요.' : '가구 가까이 가서 숨으세요!', '', 4000);
    }
    if (v.me.role === 'watch' && !this.watch) {
      this.watch = true;
    }
    if (was && was.left > 1 && v.left === 1 && v.phase === 'seeking') this.app.toast(v.me.role === 'hider' ? '당신이 마지막 생존자예요! 조금만 더 버텨요.' : '이제 한 명 남았어요!', v.me.role === 'hider' ? 'gain' : '', 3200);
    fill(
      this.stat,
      h('b', {}, v.me.role === 'seeker' ? '술래' : v.me.role === 'hider' ? (v.me.spot !== null ? '숨는 중' : '숨는 사람') : v.me.found ? '잡혔어요 · 관전 중' : '관전 중'),
      h('span', {}, `남은 사람 ${v.left}/${v.total}`),
      v.news ? h('em', {}, v.news) : null,
    );
  }
  protected override get selfHidden() {
    return this.v.me.spot !== null;
  }
  protected override tick(t: number) {
    const v = this.v;
    const r = v.me.role;
    this.near = null;
    const list: Act[] = [];
    if (!this.watch && v.phase !== 'end') {
      if (r === 'hider' && v.me.spot !== null) list.push({ key: 'un', label: '나오기', fn: () => void this.ga({ t: 'unhide' }), cls: 'main' });
      else if (r === 'hider' || (r === 'seeker' && v.phase === 'seeking')) {
        const s = nearestSpot(this.me.x, this.me.y);
        if (s) {
          this.near = s.id;
          if (r === 'hider') list.push({ key: `h${s.id}`, label: `${s.name}에 숨기`, fn: () => void this.ga({ t: 'hide', spot: s.id }), cls: 'main' });
          else {
            const wait = this.cool > t;
            list.push({ key: `i${s.id}${wait}`, label: wait ? '숨 고르는 중…' : `${s.name} 조사`, fn: () => !wait && void this.ga({ t: 'inspect', spot: s.id }), cls: wait ? '' : 'main' });
          }
        }
      }
    }
    this.setActs(list);
    for (const p of this.frameX) if (!this.marks.some((m) => m.x === p[0] && m.y === p[1])) this.marks.push({ x: p[0], y: p[1], t0: t, kind: 'step' });
    this.frameX = [];
    this.marks = this.marks.filter((m) => t - m.t0 < 1600);
  }
  protected override delta(d: GameDelta) {
    const now = performance.now();
    if (d.k === 'cool') this.cool = now + d.ms;
    if (d.k === 'inspect') {
      const s = this.spots[d.spot];
      if (!s) return;
      s.shake = now + 420;
      this.burst(s.s.x, s.s.y - 14, ['#d9ccb6', '#a87b52'], 8, 34);
      this.float(s.s.x, s.s.y - 10, d.hit.length ? '찾았다!' : '비어 있어요', d.hit.length ? '#f2d08e' : '#bbcbd5');
    }
    if (d.k === 'caught') {
      this.burst(d.x, d.y - 12, ['#f2d08e', '#d9796c', '#ffffff'], 16, 60);
      const n = this.v.names[d.id]?.[0];
      if (n) this.float(d.x, d.y, `${n} 발견!`);
    }
    if (d.k === 'rustle') for (const [x, y] of d.spots) this.marks.push({ x, y, t0: now, kind: 'rustle' });
  }
  protected who(id: number) {
    const n = this.v.names[id];
    return n ? { name: n[0], look: n[1], color: this.v.seekers.includes(id) ? '#f0988b' : undefined } : null;
  }
  protected ground(g: G) {
    this.base(g, this.img);
  }
  protected items(t: number): Item[] {
    const mine = this.v.me.spot;
    return this.spots.map(({ s, img, shake }) => ({
      y: s.y - 1,
      draw: (g) => {
        const dx = shake > t ? Math.round(Math.sin(t / 22) * 1.6) : 0;
        g.fillStyle = 'rgba(10,14,22,0.25)';
        g.fillRect(s.x - s.w / 2, s.y - 2, s.w, 4);
        g.drawImage(img, Math.round(s.x - img.width / 2) + dx, Math.round(s.y - img.height));
        if (this.near === s.id || mine === s.id) {
          const x = Math.round(s.x - img.width / 2) - 2;
          const y = Math.round(s.y - img.height) - 2;
          g.fillStyle = '#f2d08e';
          const w = img.width + 4;
          const hh = img.height + 4;
          for (const [a, b, c, d] of [[0, 0, 5, 1], [0, 0, 1, 5], [w - 5, 0, 5, 1], [w - 1, 0, 1, 5], [0, hh - 1, 5, 1], [0, hh - 5, 1, 5], [w - 5, hh - 1, 5, 1], [w - 1, hh - 5, 1, 5]]) g.fillRect(x + a, y + b, c, d);
        }
        if (mine === s.id) {
          const me = this.who(this.app.store.selfId!);
          if (me) {
            const by = s.y - img.height - 5 + Math.round(Math.sin(t / 400));
            drawChar(g, me.look, s.x, by, 0, false, t, 0.75);
          }
        }
      },
    }));
  }
  protected override over(g: G, t: number) {
    const seeker = this.v.me.role === 'seeker';
    const c = this.cam;
    if (seeker) {
      const gr = g.createRadialGradient(this.me.x, this.me.y - 8, SEEK_VISION * 0.62, this.me.x, this.me.y - 8, SEEK_VISION * 1.12);
      const k = this.v.phase === 'hiding' ? 1 : 0.93;
      gr.addColorStop(0, `rgba(9,12,20,${this.v.phase === 'hiding' ? 0.9 : 0.12})`);
      gr.addColorStop(1, `rgba(9,12,20,${k})`);
      g.fillStyle = gr;
    } else g.fillStyle = 'rgba(16,24,46,0.3)';
    g.fillRect(c.x, c.y, c.w, c.h);
    for (const m of this.marks) {
      const a = (t - m.t0) / 1600;
      if (a < 0) continue;
      g.globalAlpha = 1 - a;
      g.fillStyle = m.kind === 'step' ? '#bbcbd5' : '#f2d08e';
      if (m.kind === 'step') {
        g.fillRect(m.x - 4, m.y - 2, 3, 2);
        g.fillRect(m.x + 1, m.y + 1, 3, 2);
      } else {
        const r = 4 + a * 10;
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1]]) g.fillRect(Math.round(m.x + dx * r) - 1, Math.round(m.y - 10 + dy * r) - 1, 2, 2);
      }
      g.globalAlpha = 1;
    }
  }
}

// ------------------------------------------------------------------ 눈 치우기

const FINDS = ['동전', '장갑 한 짝', '별 장식', '솔방울', '방울', '얼음 조각'];

export class SnowArena extends ArenaView {
  private v!: SnowView;
  private field = buildSnowField(1);
  private img = bakeSnowBase();
  private layer = document.createElement('canvas');
  private lg: G;
  private sprites: { y: number; x: number; img: HTMLCanvasElement }[] = [];
  private swing = new Map<number, number>();
  private bar = h('i', {});
  private label = h('span', {});
  private mine = h('b', {});

  constructor(app: App, watch: boolean) {
    super(app, SNOW.cols * 16, SNOW.rows * 16, watch);
    this.layer.width = this.w;
    this.layer.height = this.hgt;
    this.lg = this.layer.getContext('2d')!;
    this.hud.append(h('div', { class: 'g-stat' }, this.mine, h('div', { class: 'g-bar' }, this.bar), this.label));
    if (!watch) this.setActs([{ key: 'dig', label: '눈 치우기', fn: () => this.dig(), cls: 'main big', hold: 340 }]);
  }
  private dig() {
    void this.ga({ t: 'dig' }, true);
    this.swing.set(this.app.store.selfId!, performance.now());
  }
  protected canStand(x: number, y: number) {
    return this.field.grid.canStand(x, y);
  }
  protected info(v: GameView) {
    return (v as SnowView).me;
  }
  protected override onView(view: GameView, first: boolean) {
    const v = view as SnowView;
    const re = first || this.v.seed !== v.seed;
    this.v = v;
    if (re) {
      this.field = buildSnowField(v.seed);
      this.sprites = this.field.props.map((p) => {
        const img = p.k === 'snowman' ? snowman().flush() : buildProp(({ lamp: 'lamp', pine: 'pine', bench: 'bench' } as Record<string, PropKind>)[p.k]).canvas;
        return { x: p.x, y: p.y, img };
      });
    }
    this.lg.clearRect(0, 0, this.w, this.hgt);
    for (let j = 0; j < SNOW.rows; j++) for (let i = 0; i < SNOW.cols; i++) paintSnowCell(this.lg, v.depth, i, j);
    this.stats();
  }
  private stats() {
    const { done, total, goal, work, clearedAt } = this.v;
    const my = work[this.app.store.selfId ?? -1] ?? 0;
    this.mine.textContent = clearedAt ? '모두 치웠어요!' : my >= goal ? '활동 인증 완료' : `인증까지 ${goal - my}`;
    this.bar.style.width = `${(done / total) * 100}%`;
    this.label.textContent = `함께 ${Math.round((done / total) * 100)}%`;
  }
  protected override delta(d: GameDelta) {
    if (d.k === 'snow') {
      for (const [c, v] of d.c) {
        this.v.depth[c] = v;
        const i = c % SNOW.cols;
        const j = Math.floor(c / SNOW.cols);
        for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (i + x >= 0 && j + y >= 0 && i + x < SNOW.cols && j + y < SNOW.rows) paintSnowCell(this.lg, this.v.depth, i + x, j + y);
        this.burst(i * 16 + 8, j * 16 + 6, ['#ffffff', '#e4ecf2', '#bccbd8'], 4, 46);
      }
      this.v.done = d.done;
      this.v.work[d.by] = d.work;
      this.swing.set(d.by, performance.now());
      this.stats();
    }
    if (d.k === 'find') {
      const n = this.v.players[d.by]?.[0] ?? '';
      this.float(d.x, d.y, d.by === this.app.store.selfId ? `${FINDS[d.what]} 발견!` : `${n} · ${FINDS[d.what]}`);
      this.burst(d.x, d.y, ['#f2d08e', '#ffffff'], 10, 50);
    }
  }
  protected who(id: number) {
    const n = this.v.players[id];
    return n ? { name: n[0], look: n[1] } : null;
  }
  protected ground(g: G) {
    this.base(g, this.img);
    this.base(g, this.layer);
  }
  protected override actor(g: G, id: number, _f: number, look: number, x: number, y: number, dir: number, moving: boolean, t: number) {
    const s = t - (this.swing.get(id) ?? -9e9);
    const sw = s < 260 ? Math.sin((s / 260) * Math.PI) : 0;
    const shovel = () => {
      const [dx, dy] = [[5, 2], [5, -4], [-9, 0], [9, 0]][dir];
      const px = Math.round(x + dx * (1 + sw * 0.5));
      const py = Math.round(y - 5 + dy - sw * 5);
      g.fillStyle = '#573b26';
      g.fillRect(px, py - 9, 2, 10);
      g.fillStyle = '#2f3a48';
      g.fillRect(px - 3, py, 8, 6);
      g.fillStyle = '#8fa3b5';
      g.fillRect(px - 2, py, 6, 5);
      if (sw > 0.2) {
        g.fillStyle = '#ffffff';
        g.fillRect(px - 2, py - 1, 6, 2);
      }
    };
    if (dir === 1) shovel();
    drawChar(g, look, x, y, dir, moving, t);
    if (dir !== 1) shovel();
  }
  protected items(): Item[] {
    return this.sprites.map((s) => ({ y: s.y, draw: (g) => g.drawImage(s.img, Math.round(s.x - s.img.width / 2), Math.round(s.y - s.img.height)) }));
  }
  protected override over(g: G, t: number) {
    const c = this.cam;
    g.fillStyle = 'rgba(24,38,74,0.26)';
    g.fillRect(c.x, c.y, c.w, c.h);
    for (const s of this.sprites.slice(0, 2)) {
      const gr = g.createRadialGradient(s.x, s.y - 30, 4, s.x, s.y - 14, 70);
      gr.addColorStop(0, 'rgba(255,212,130,0.34)');
      gr.addColorStop(1, 'rgba(255,212,130,0)');
      g.fillStyle = gr;
      g.fillRect(s.x - 80, s.y - 90, 160, 160);
    }
    g.fillStyle = '#fff';
    for (let i = 0; i < 40; i++) {
      const x = c.x + ((((i * 97.3 + t * 0.006 * (1 + (i % 3))) % c.w) + c.w) % c.w);
      const y = c.y + ((i * 53.7 + t * 0.018 * (1 + (i % 4) * 0.4)) % c.h);
      g.globalAlpha = 0.6;
      g.fillRect(Math.round(x), Math.round(y), 1 + (i % 5 === 0 ? 1 : 0), 1 + (i % 5 === 0 ? 1 : 0));
    }
    g.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------ 카운트다운

function countdown(app: App, endsAt: number) {
  return Math.max(0, Math.ceil((endsAt - app.store.serverNow()) / 1000));
}
function drawCount(g: G, app: App, endsAt: number, k: number, w: number, hh: number) {
  const n = countdown(app, endsAt);
  if (!n) return;
  g.font = `${48 * k}px "Galmuri11 Bold", Galmuri11`;
  g.fillStyle = '#12161e';
  for (const [x, y] of [[-3, 0], [3, 0], [0, 3], [0, -3]]) g.fillText(String(n), w / 2 + x * k, hh / 2 - 60 * k + y * k);
  g.fillStyle = '#f2d08e';
  g.fillText(String(n), w / 2, hh / 2 - 60 * k);
}

// ------------------------------------------------------------------ 점령전

export class TerritoryArena extends ArenaView {
  private v!: TerritoryView;
  private img = bakeTerritory();
  private layer = document.createElement('canvas');
  private lg: G;
  private tile = TEAM_COLORS.map((_, i) => teamTile(i));
  private pillar = pillarArt();
  private bar = h('div', { class: 'g-teams' });
  private lastN = 0;

  constructor(app: App, watch: boolean) {
    super(app, TERRITORY.w, TERRITORY.h, watch);
    this.layer.width = this.w;
    this.layer.height = this.hgt;
    this.lg = this.layer.getContext('2d')!;
    this.hud.append(this.bar);
  }
  protected canStand(x: number, y: number) {
    return TERRITORY.grid.canStand(x, y);
  }
  protected info(v: GameView) {
    return (v as TerritoryView).me;
  }
  private set(c: number, t: number) {
    if (t < 0) return;
    this.lg.drawImage(this.tile[t], (c % TERRI.cols) * 16, Math.floor(c / TERRI.cols) * 16);
  }
  protected override onView(view: GameView, first: boolean) {
    const v = view as TerritoryView;
    const was = this.v;
    this.v = v;
    this.lg.clearRect(0, 0, this.w, this.hgt);
    v.tiles.forEach((t, c) => this.set(c, t));
    if (first && v.me.team >= 0) this.app.toast(`${TEAM_COLORS[v.me.team].name} 팀이에요. 달린 자리가 우리 색으로 바뀌어요!`, '', 4000);
    if (was?.phase === 'count' && v.phase === 'play') sfx('go');
    let total = 0;
    const n = new Array<number>(v.teams).fill(0);
    for (const t of v.tiles) {
      if (t !== -2) total++;
      if (t >= 0) n[t]++;
    }
    this.pct(n.map((x) => (x / total) * 100));
  }
  private pct(p: number[]) {
    fill(this.bar, ...p.map((x, i) => h('div', { class: i === this.v.me.team ? 'me' : '', style: `flex:${Math.max(x, 6)};background:${TEAM_COLORS[i].dark}` }, h('span', {}, `${TEAM_COLORS[i].name} ${Math.round(x)}%`))));
  }
  protected override delta(d: GameDelta) {
    if (d.k !== 'tiles') return;
    for (const [c, t] of d.c) {
      this.v.tiles[c] = t;
      this.set(c, t);
      if (d.c.length < 30) this.burst((c % TERRI.cols) * 16 + 8, Math.floor(c / TERRI.cols) * 16 + 8, [TEAM_COLORS[t].light], 2, 20);
    }
    if (d.pct) this.lead(d.pct);
    if (d.pct) this.pct(d.pct);
  }
  /** 1위가 바뀌면 알려줌 (너무 잦지 않게) */
  private top1 = -1;
  private leadAt = 0;
  private lead(p: number[]) {
    const best = Math.max(...p);
    const i = p.indexOf(best);
    if (i === this.top1 || p.filter((x) => best - x < 1).length > 1) return;
    const first = this.top1 < 0;
    this.top1 = i;
    const now = performance.now();
    if (first || this.v.phase !== 'play' || now - this.leadAt < 5000) return;
    this.leadAt = now;
    this.app.toast(`${TEAM_COLORS[i].name} 팀이 앞서 나가요!`, i === this.v.me.team ? 'gain' : '', 1800);
  }
  protected override tick() {
    if (this.v.phase === 'play') {
      const n = countdown(this.app, this.v.endsAt);
      if (n !== this.lastN && n && n <= 10) sfx('count');
      this.lastN = n;
    }
    if (this.v.phase !== 'count') return;
    const n = countdown(this.app, this.v.endsAt);
    if (n !== this.lastN && n) sfx('count');
    this.lastN = n;
  }
  protected who(id: number) {
    const n = this.v.players[id];
    return n ? { name: n[0], look: n[1], color: TEAM_COLORS[n[2]].light } : null;
  }
  protected ground(g: G) {
    this.base(g, this.img);
    this.base(g, this.layer);
  }
  protected override actor(g: G, id: number, _f: number, look: number, x: number, y: number, dir: number, moving: boolean, t: number) {
    const c = TEAM_COLORS[this.v.players[id]?.[2] ?? 0];
    g.fillStyle = c.light;
    g.fillRect(snap(x) - 7, snap(y) - 2, 14, 4);
    g.fillStyle = c.dark;
    g.fillRect(snap(x) - 6, snap(y) - 1, 12, 2);
    drawChar(g, look, x, y, dir, moving, t);
  }
  protected items(): Item[] {
    return TERRITORY.props.map((p) => ({ y: p.y + p.h, draw: (g) => g.drawImage(this.pillar, p.x - 2, p.y + p.h - 64) }));
  }
  protected override top(g: G, _x: unknown, _y: unknown, k: number) {
    if (this.v.phase === 'count') drawCount(g, this.app, this.v.endsAt, k, this.canvas.width, this.canvas.height);
    else if (this.v.phase === 'play' && countdown(this.app, this.v.endsAt) <= 10) drawCount(g, this.app, this.v.endsAt, k * 0.6, this.canvas.width, this.canvas.height * 0.62);
  }
}

// ------------------------------------------------------------------ 피구

export class DodgeArena extends ArenaView {
  private v!: DodgeView;
  private img = bakeDodge();
  private ball = ballArt();
  private balls: { x: number; y: number; held: number; fly: boolean }[] = [];
  private trail: { x: number; y: number; t: number }[] = [];
  private cool = 0;
  private stat = h('div', { class: 'g-teams' });
  private aim: number | null = null;
  private lastN = 0;

  constructor(app: App, watch: boolean) {
    super(app, DODGE.w, DODGE.h, watch);
    this.hud.append(this.stat);
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.watch || !this.holding) return;
      const p = this.toWorld(e);
      this.throwAt(Math.atan2(p.y - (this.me.y - 8), p.x - this.me.x));
    });
  }
  private get holding() {
    return this.balls.some((b) => b.held === this.app.store.selfId);
  }
  private throwAt(a: number) {
    void this.ga({ t: 'throw', a });
  }
  protected canStand(x: number, y: number) {
    return dodgeCanStand(x, y, this.v.me.team, this.v.me.out);
  }
  protected info(v: GameView) {
    return (v as DodgeView).me;
  }
  protected override onView(view: GameView, first: boolean) {
    const v = view as DodgeView;
    const was = this.v;
    this.v = v;
    if (first && v.me.team >= 0) this.app.toast(`${TEAM_COLORS[v.me.team].name} 팀! 공에 닿으면 주워요.`, '', 4000);
    if (was?.phase === 'count' && v.phase === 'play') sfx('go');
    fill(this.stat, ...v.alive.map((n, i) => h('div', { class: i === v.me.team ? 'me' : '', style: `flex:1;background:${TEAM_COLORS[i].dark}` }, h('span', {}, `${TEAM_COLORS[i].name} ${n}명`))));
  }
  /** 가장 가까운 상대 쪽으로 (버튼으로 던질 때) */
  private target(): number {
    let best = NaN;
    let bd = Infinity;
    for (const [id, p] of Object.entries(this.v.players)) {
      if (p[2] === this.v.me.team || p[3]) continue;
      const q = this.actorPos(Number(id));
      if (!q) continue;
      const d = Math.hypot(q.x - this.me.x, q.y - this.me.y);
      if (d < bd) {
        bd = d;
        best = Math.atan2(q.y - this.me.y, q.x - this.me.x);
      }
    }
    return Number.isFinite(best) ? best : this.v.me.team === 0 ? 0 : Math.PI;
  }
  protected override tick(t: number) {
    this.balls = this.frameX.map(([x, y, held, fly]) => {
      const i = this.frameX.findIndex((b) => b[0] === x && b[1] === y);
      const o = this.balls[i];
      const far = !o || Math.hypot(o.x - x, o.y - y) > 90;
      return { x: far ? x : o.x + (x - o.x) * 0.4, y: far ? y : o.y + (y - o.y) * 0.4, held, fly: !!fly };
    });
    for (const b of this.balls) if (b.fly) this.trail.push({ x: b.x, y: b.y, t });
    this.trail = this.trail.filter((p) => t - p.t < 180);
    if (this.v.phase === 'count') {
      const n = countdown(this.app, this.v.endsAt);
      if (n !== this.lastN && n) sfx('count');
      this.lastN = n;
    }
    this.aim = null;
    if (this.watch || this.v.phase !== 'play') return this.setActs([]);
    if (this.holding) {
      this.aim = this.target();
      this.setActs([{ key: 'th', label: '던지기', fn: () => this.throwAt(this.target()), cls: 'main big' }]);
    } else if (!this.v.me.out) {
      const wait = this.cool > t;
      this.setActs([{ key: `ca${wait}`, label: wait ? '준비 중…' : '받기', fn: () => !wait && void this.ga({ t: 'throw', a: 0 }, true), cls: wait ? 'big' : 'main big' }]);
    } else this.setActs([]);
  }
  protected override delta(d: GameDelta) {
    if (d.k === 'cool') this.cool = performance.now() + d.ms;
    if (d.k === 'hit' || d.k === 'catch') {
      const p = this.actorPos(d.id);
      if (!p) return;
      this.burst(p.x, p.y - 10, d.k === 'hit' ? ['#d9796c', '#ffffff'] : ['#f2d08e', '#ffffff'], 14, 60);
      this.float(p.x, p.y, d.k === 'hit' ? '아웃!' : '받았다!', d.k === 'hit' ? '#f0988b' : '#f2d08e');
    }
  }
  protected who(id: number) {
    const n = this.v.players[id];
    return n ? { name: n[0], look: n[1], color: n[3] ? '#9aa4b0' : TEAM_COLORS[n[2]].light } : null;
  }
  protected ground(g: G) {
    this.base(g, this.img);
  }
  protected override actor(g: G, id: number, flag: number, look: number, x: number, y: number, dir: number, moving: boolean, t: number) {
    const c = TEAM_COLORS[flag & 1];
    if (this.balls.some((b) => b.held === id)) {
      // 공을 든 사람은 발밑에 금색 테두리
      g.fillStyle = '#f2d08e';
      g.fillRect(snap(x) - 9, snap(y) - 4, 18, 8);
    }
    g.fillStyle = c.light;
    g.fillRect(snap(x) - 7, snap(y) - 2, 14, 4);
    drawChar(g, look, x, y, dir, moving, t, flag & 2 ? 0.6 : 1);
    if (flag & 4) {
      g.fillStyle = '#f2d08e';
      for (let i = 0; i < 8; i++) g.fillRect(Math.round(x + Math.cos((i / 8) * 6.28) * 13) - 1, Math.round(y - 10 + Math.sin((i / 8) * 6.28) * 13) - 1, 2, 2);
    }
  }
  protected items(): Item[] {
    return this.balls.map((b) => {
      let { x, y } = b;
      const p = b.held ? this.actorPos(b.held) : null;
      if (p) {
        x = p.x + 7;
        y = p.y - 8;
      }
      return {
        y: y + 9,
        draw: (g) => {
          g.fillStyle = 'rgba(12,17,28,0.3)';
          if (!p) g.fillRect(snap(x) - 4, snap(y) + 6, 8, 2);
          for (const q of b.fly ? this.trail : []) {
            g.globalAlpha = 0.25;
            g.fillStyle = '#f4b5a8';
            g.fillRect(Math.round(q.x) - 3, Math.round(q.y) - 3, 6, 6);
          }
          g.globalAlpha = 1;
          g.drawImage(this.ball, snap(x) - 5, snap(y) - 5);
        },
      };
    });
  }
  protected override over(g: G) {
    if (this.aim === null) return;
    g.fillStyle = '#f2d08e';
    for (let i = 2; i < 8; i++) g.fillRect(Math.round(this.me.x + Math.cos(this.aim) * i * 8) - 1, Math.round(this.me.y - 8 + Math.sin(this.aim) * i * 8) - 1, 2, 2);
  }
  protected override top(g: G, _x: unknown, _y: unknown, k: number) {
    if (this.v.phase === 'count') drawCount(g, this.app, this.v.endsAt, k, this.canvas.width, this.canvas.height);
  }
}
