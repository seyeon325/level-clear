/** 눈 치우기 · 점령전 · 피구 */
import {
  buildSnowField, DODGE, dodgeCanStand, SNOW, TEAM_COLORS, TERRI, TERRITORY,
} from '../../../shared/arena';
import type { DodgeView, GameDelta, GameView, SnowView, TerritoryView } from '../../../shared/level';
import { sfx } from '../audio/Sound';
import { buildProp, snowman } from '../game/art/props';
import type { PropKind } from '../../../shared/map';
import type { App } from '../ui/App';
import { fill, h } from '../ui/dom';
import { bakeDodge, bakeSnowBase, bakeTerritory, ballArt, drawChar, drawItem, paintSnowCell, pillarArt, teamTile, snap } from './arenaArt';
import { ArenaView, type G, type Item } from './ArenaView';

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
  private man = snowman().flush();
  /** 눈보라가 몰아치는 동안 (performance.now) */
  private storm = 0;

  constructor(app: App, watch: boolean) {
    super(app, SNOW.cols * 16, SNOW.rows * 16, watch);
    this.layer.width = this.w;
    this.layer.height = this.hgt;
    this.lg = this.layer.getContext('2d')!;
    this.hud.append(h('div', { class: 'g-stat' }, this.mine, h('div', { class: 'g-bar' }, this.bar), this.label));
    this.tick();
  }
  private get plow() {
    return !!this.actorFlag(this.app.store.selfId ?? -1);
  }
  protected override tick() {
    if (!this.watch) this.setActs([{ key: 'dig', label: this.plow ? '제설기!' : '눈 치우기', fn: () => this.dig(), cls: 'main big', hold: 340 }]);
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
    this.label.textContent = `함께 ${Math.round((done / total) * 100)}% · 눈사람 부품 ${this.v.parts}/4`;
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
    if (d.k === 'blizzard') {
      this.storm = performance.now() + (d.soon ? 3200 : 3800);
      if (d.soon) {
        this.app.toast('눈보라가 몰려와요! 치운 길에 눈이 조금 쌓여요.', '', 3000);
        sfx('act.plane');
        return;
      }
      for (const [c, n] of d.c) this.v.depth[c] = n;
      for (const [c] of d.c) {
        const i = c % SNOW.cols;
        const j = Math.floor(c / SNOW.cols);
        for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (i + x >= 0 && j + y >= 0 && i + x < SNOW.cols && j + y < SNOW.rows) paintSnowCell(this.lg, this.v.depth, i + x, j + y);
      }
      this.v.done = d.done;
      this.stats();
    }
    if (d.k === 'items') this.v.items = d.l;
    if (d.k === 'got') {
      this.burst(d.x, d.y - 8, ['#f2d08e', '#d4505a', '#ffffff'], 16, 70);
      this.float(d.x, d.y, '제설기 출동!');
      sfx('find');
    }
    if (d.k === 'man') {
      this.v.parts = d.parts;
      if (!d.parts) {
        this.burst(d.x, d.y, ['#ffffff', '#e4ecf2', '#f2d08e'], 30, 90);
        this.app.toast('눈사람 완성! 모두 잠깐 제설기를 타요.', 'gain', 3000);
        sfx('quest');
      }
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
  protected override actor(g: G, id: number, flag: number, look: number, x: number, y: number, dir: number, moving: boolean, t: number) {
    const s = t - (this.swing.get(id) ?? -9e9);
    const sw = s < 260 ? Math.sin((s / 260) * Math.PI) : 0;
    const shovel = () => {
      if (flag & 1) {
        // 제설기: 넓은 노란 날
        const [bx, by, w, hh] = [[-11, 1, 22, 7], [-11, -13, 22, 6], [-17, -12, 6, 16], [11, -12, 6, 16]][dir];
        const X = Math.round(x + bx);
        const Y = Math.round(y + by + sw * 2);
        g.fillStyle = '#141a24';
        g.fillRect(X - 1, Y - 1, w + 2, hh + 2);
        g.fillStyle = '#f2c45a';
        g.fillRect(X, Y, w, hh);
        g.fillStyle = '#d4505a';
        if (w > hh) for (let i = 2; i < w; i += 6) g.fillRect(X + i, Y, 3, hh);
        else for (let i = 2; i < hh; i += 6) g.fillRect(X, Y + i, w, 3);
        g.fillStyle = '#fff1c4';
        g.fillRect(X, Y, w, 1);
        return;
      }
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
    const t = performance.now();
    return [
      ...this.sprites.map((s) => ({ y: s.y, draw: (g: G) => g.drawImage(s.img, Math.round(s.x - s.img.width / 2), Math.round(s.y - s.img.height)) })),
      ...this.v.men.map(([x, y]) => ({ y, draw: (g: G) => g.drawImage(this.man, Math.round(x - this.man.width / 2), Math.round(y - this.man.height)) })),
      ...this.v.items.map(([, x, y, k]) => ({ y, draw: (g: G) => drawItem(g, x, y, k, t) })),
    ];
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
    const wild = this.storm > performance.now();
    if (wild) {
      g.fillStyle = 'rgba(226,236,246,0.16)';
      g.fillRect(c.x, c.y, c.w, c.h);
    }
    g.fillStyle = '#fff';
    for (let i = 0; i < (wild ? 130 : 40); i++) {
      const x = c.x + ((((i * 97.3 + t * (wild ? 0.16 : 0.006) * (1 + (i % 3))) % c.w) + c.w) % c.w);
      const y = c.y + ((i * 53.7 + t * (wild ? 0.07 : 0.018) * (1 + (i % 4) * 0.4)) % c.h);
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
    if (first && v.me.team >= 0) this.app.toast(`${TEAM_COLORS[v.me.team].name} 팀이에요. 달린 자리가 우리 색으로 바뀌고, 아이템을 주우면 바로 써요!`, '', 4500);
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
    if (d.k === 'items') {
      this.v.items = d.l;
      if (d.rush) {
        this.app.toast('마지막 20초! 아이템이 쏟아져요!', 'gain', 2600);
        sfx('ui.notice');
      }
      return;
    }
    if (d.k === 'got') {
      const c = TEAM_COLORS[this.v.players[d.by]?.[2] ?? 0];
      this.float(d.x, d.y, ['펑!', '쫙!', '슝~'][d.kind], c.light);
      this.burst(d.x, d.y - 6, [c.color, c.light, '#ffffff'], d.kind === 2 ? 14 : 34, d.kind === 2 ? 60 : 130, 3);
      const near = Math.hypot(d.x - this.me.x, d.y - this.me.y) < 160;
      if (near || d.by === this.app.store.selfId) sfx(d.kind === 0 ? 'fw.boom' : d.kind === 1 ? 'ball.throw' : 'pose.jump');
      if (d.by === this.app.store.selfId && d.kind === 2) this.app.toast('장화를 신었어요! 6초 동안 빨라요.', 'gain', 2000);
      return;
    }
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
  protected override actor(g: G, id: number, flag: number, look: number, x: number, y: number, dir: number, moving: boolean, t: number) {
    const c = TEAM_COLORS[this.v.players[id]?.[2] ?? 0];
    if (flag & 8) {
      // 장화를 신으면 뒤로 바람 줄
      const [bx, by] = [[0, -1], [0, 1], [1, 0], [-1, 0]][dir];
      g.fillStyle = '#fff1c4';
      for (let i = 0; i < 4; i++) {
        const k = 8 + ((t / 24 + i * 7) % 18);
        g.fillRect(Math.round(x + bx * k + (by ? (i - 1.5) * 5 : 0)), Math.round(y - 8 + by * k + (bx ? (i - 1.5) * 5 : 0)), bx ? 5 : 1, bx ? 1 : 5);
      }
    }
    g.fillStyle = c.light;
    g.fillStyle = c.dark;
    g.fillRect(snap(x) - 6, snap(y) - 1, 12, 2);
    drawChar(g, look, x, y, dir, moving, t);
  }
  protected items(): Item[] {
    const t = performance.now();
    return [
      ...TERRITORY.props.map((p) => ({ y: p.y + p.h, draw: (g: G) => g.drawImage(this.pillar, p.x - 2, p.y + p.h - 64) })),
      ...this.v.items.map(([, x, y, k]) => ({ y, draw: (g: G) => drawItem(g, x, y, k, t) })),
    ];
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
    if (first && v.me.team >= 0) this.app.toast(`${TEAM_COLORS[v.me.team].name} 팀! 공에 닿으면 주워요. 날아오면 ‘받기’!`, '', 4500);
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
