/** 이동형 게임 화면 공통: 카메라 · 내 캐릭터 예측 이동 · 다른 사람 보간 · 이름표 · 버튼 */
import type { ArenaFrame, ArenaInfo, GameDelta, GameView } from '../../../shared/level';
import type { Dir } from '../../../shared/protocol';
import { InputController } from '../game/InputController';
import { pushSample, sampleAt, type Sample } from '../state/WorldStore';
import type { App } from '../ui/App';
import { btn, fill, h } from '../ui/dom';
import { Joystick } from '../ui/Joystick';
import { drawChar, setSnap } from './arenaArt';
import { SEND_HZ } from '../../../shared/constants';

export type G = CanvasRenderingContext2D;
export interface Item {
  y: number;
  draw: (g: G) => void;
}
interface Actor {
  s: Sample[];
  flag: number;
  seen: number;
}
export interface Act {
  key: string;
  label: string;
  fn: () => void;
  cls?: string;
  /** 누르고 있으면 반복 (ms) */
  hold?: number;
}
interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  c: string;
  s: number;
  g: number;
}

export abstract class ArenaView {
  readonly el: HTMLElement;
  protected canvas = h('canvas', { class: 'arena-canvas' });
  protected g: G;
  protected hud = h('div', { class: 'arena-hud' });
  private actsEl = h('div', { class: 'hud-acts' });
  private actKey = '';
  readonly input = new InputController();
  private joy: Joystick | null = null;

  protected me: ArenaInfo & { dir: Dir; moving: boolean } = { x: 0, y: 0, speed: 0, dir: 0, moving: false };
  protected actors = new Map<number, Actor>();
  protected Z = 3;
  protected cam = { x: 0, y: 0, w: 1, h: 1 };
  protected dpr = 1;
  private bits: Bit[] = [];
  private floats: { x: number; y: number; text: string; t0: number; c: string }[] = [];
  private bubbles = new Map<number, { text: string; until: number }>();
  private raf = 0;
  private last = 0;
  private sendAt = 0;
  private sent = '';
  protected unsubs: (() => void)[] = [];
  private started = false;
  protected frameX: number[][] = [];
  private holdT = 0;

  constructor(
    protected app: App,
    protected w: number,
    protected hgt: number,
    /** 참가자가 아니라 보기만 하는 화면 */
    protected watch: boolean,
  ) {
    this.g = this.canvas.getContext('2d', { alpha: false })!;
    this.el = h('div', { class: 'arena' }, this.canvas, this.hud, this.actsEl);
    if (!watch) {
      this.joy = new Joystick(this.input);
      if (!('ontouchstart' in window) && !navigator.maxTouchPoints) this.joy.el.classList.add('auto');
      this.el.insertBefore(this.joy.el, this.hud);
      window.addEventListener('keydown', this.onKey);
    }
    const { store } = app;
    this.unsubs.push(
      store.on('frame', (f) => this.onFrame(f)),
      store.on('delta', (d) => this.delta(d)),
      store.on('correct', (x, y) => {
        this.me.x = x;
        this.me.y = y;
      }),
      store.on('gchat', (c) => {
        if (c.from) this.bubbles.set(c.from, { text: c.text, until: performance.now() + 4200 });
      }),
    );
    this.raf = requestAnimationFrame(this.loop);
  }

  protected abstract canStand(x: number, y: number): boolean;
  protected abstract info(v: GameView): ArenaInfo;
  protected abstract ground(g: G, t: number): void;
  protected abstract items(t: number): Item[];
  protected abstract who(id: number): { name: string; look: number; color?: string } | null;
  protected over(_g: G, _t: number) {}
  protected delta(_d: GameDelta) {}
  protected onView(_v: GameView, _first: boolean) {}
  protected tick(_t: number) {}
  protected get selfHidden() {
    return false;
  }

  /** 서버가 보내준 게임 상태 */
  view(v: GameView) {
    const m = this.info(v);
    const first = !this.started;
    this.me.speed = m.speed;
    if (first || Math.hypot(m.x - this.me.x, m.y - this.me.y) > 60) {
      this.me.x = m.x;
      this.me.y = m.y;
    }
    this.started = true;
    this.onView(v, first);
  }

  private onFrame(f: ArenaFrame) {
    this.app.store.syncClock(f.t);
    const now = performance.now();
    for (const [id, x, y, dir, moving, flag] of f.p) {
      let a = this.actors.get(id);
      if (!a || now - a.seen > 600) this.actors.set(id, (a = { s: [], flag, seen: now }));
      a.seen = now;
      a.flag = flag;
      pushSample(a.s, { t: f.t, x, y, dir, moving: !!moving });
    }
    for (const [id, a] of this.actors) if (now - a.seen > 350) this.actors.delete(id);
    this.frameX = f.x ?? [];
  }

  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || e.repeat) return;
    if (e.code === 'Space' || e.code === 'KeyE') {
      e.preventDefault();
      const b = this.actsEl.lastElementChild as HTMLElement | null;
      if (!b) return;
      if (b.dataset.hold) {
        b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        window.addEventListener('keyup', () => b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })), { once: true });
      } else b.click();
    }
  };

  protected setActs(list: Act[]) {
    const key = list.map((l) => l.key + l.label + (l.cls ?? '')).join('|');
    if (key === this.actKey) return;
    this.actKey = key;
    clearInterval(this.holdT);
    fill(
      this.actsEl,
      ...list.map((l) => {
        if (!l.hold) return btn(l.label, l.fn, l.cls ?? '');
        const b = h('button', { type: 'button', class: `btn ${l.cls ?? ''}` }, l.label);
        b.dataset.hold = '1';
        const stop = () => clearInterval(this.holdT);
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          stop();
          l.fn();
          this.holdT = window.setInterval(l.fn, l.hold);
        });
        for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, stop);
        b.addEventListener('contextmenu', (e) => e.preventDefault());
        return b;
      }),
    );
  }

  protected async ga(a: Parameters<App['net']['ga']>[0], quiet = false) {
    const r = await this.app.net.ga(a);
    if (!r.ok && !quiet) this.app.toast(r.reason);
    return r.ok;
  }

  // ---------------------------------------------------------------- 연출
  burst(x: number, y: number, colors: string[], n = 8, power = 40, size = 2, grav = 90) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      const p = power * (0.4 + Math.random() * 0.8);
      this.bits.push({ x, y, vx: Math.cos(a) * p, vy: Math.sin(a) * p - power * 0.6, life: 0.35 + Math.random() * 0.4, c: colors[i % colors.length], s: size, g: grav });
    }
    if (this.bits.length > 260) this.bits.splice(0, this.bits.length - 260);
  }
  float(x: number, y: number, text: string, c = '#f2d08e') {
    this.floats.push({ x, y, text, t0: performance.now(), c });
  }
  protected actorFlag(id: number) {
    return this.actors.get(id)?.flag ?? 0;
  }
  actorPos(id: number) {
    if (id === this.app.store.selfId && !this.watch) return { x: this.me.x, y: this.me.y };
    const a = this.actors.get(id);
    return a ? sampleAt(a.s, this.app.store.renderTime()) : null;
  }
  /** 화면 좌표 → 아레나 좌표 */
  protected toWorld(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: this.cam.x + ((e.clientX - r.left) * this.dpr) / this.Z, y: this.cam.y + ((e.clientY - r.top) * this.dpr) / this.Z };
  }

  // ---------------------------------------------------------------- 프레임
  private loop = (t: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (t - this.last) / 1000 || 0.016);
    this.last = t;
    if (!this.started || !this.canvas.clientWidth) return;
    this.move(dt, t);
    this.tick(t);
    this.render(t, dt);
  };

  private move(dt: number, t: number) {
    const m = this.me;
    if (this.watch) return;
    const v = m.speed > 0 ? this.input.vector() : { x: 0, y: 0 };
    const len = Math.hypot(v.x, v.y);
    m.moving = len > 0.01;
    if (m.moving) {
      m.dir = (Math.abs(v.x) > Math.abs(v.y) ? (v.x < 0 ? 2 : 3) : v.y < 0 ? 1 : 0) as Dir;
      let left = m.speed * dt;
      while (left > 0) {
        const s = Math.min(left, 3);
        left -= s;
        const dx = v.x * s;
        const dy = v.y * s;
        if (this.canStand(m.x + dx, m.y)) m.x += dx;
        else if (dx && !dy) for (const n of [2, -2, 4, -4]) if (this.canStand(m.x + dx, m.y + n) && this.canStand(m.x, m.y + n)) { m.y += n * 0.5; break; }
        if (this.canStand(m.x, m.y + dy)) m.y += dy;
        else if (dy && !dx) for (const n of [2, -2, 4, -4]) if (this.canStand(m.x + n, m.y + dy) && this.canStand(m.x + n, m.y)) { m.x += n * 0.5; break; }
      }
    }
    if (t - this.sendAt > 1000 / SEND_HZ - 4) {
      const key = `${m.x.toFixed(1)},${m.y.toFixed(1)},${m.dir},${m.moving}`;
      if (key !== this.sent) {
        this.sent = key;
        this.sendAt = t;
        this.app.net.sendArena([Math.round(m.x * 10) / 10, Math.round(m.y * 10) / 10, m.dir, m.moving ? 1 : 0] as never);
      }
    }
  }

  private resize() {
    const c = this.canvas;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(c.clientWidth * this.dpr);
    const H = Math.round(c.clientHeight * this.dpr);
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }
    if (this.watch) this.Z = Math.min(W / this.w, H / this.hgt);
    else this.Z = Math.max(2, Math.round(Math.min(W / 190, H / 210)));
    const vw = W / this.Z;
    const vh = H / this.Z;
    // 위쪽 끝에 서도 점수판에 가려지지 않게 그만큼 더 올려 봄
    const head = this.watch ? 0 : (58 * this.dpr) / this.Z;
    const at = (p: number, v: number, full: number, min = 0) => (v >= full + min ? (full - v) / 2 : Math.max(-min, Math.min(full - v, p - v / 2)));
    const cx = at(this.me.x, vw, this.w);
    const cy = at(this.me.y - 8, vh, this.hgt, head);
    this.cam = { x: Math.round(cx * this.Z) / this.Z, y: Math.round(cy * this.Z) / this.Z, w: vw, h: vh };
  }

  private render(t: number, dt: number) {
    this.resize();
    this.paint(t, dt);
  }
  private paint(t: number, dt: number) {
    setSnap(this.Z);
    const g = this.g;
    const c = this.cam;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#161c28';
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    g.setTransform(this.Z, 0, 0, this.Z, -c.x * this.Z, -c.y * this.Z);
    g.imageSmoothingEnabled = false;
    this.ground(g, t);
    const list = this.items(t);
    const names: { x: number; y: number; id: number; name: string; self: boolean; color?: string }[] = [];
    const rt = this.app.store.renderTime();
    const selfId = this.app.store.selfId;
    for (const [id, a] of this.actors) {
      if (id === selfId && !this.watch) continue;
      const s = sampleAt(a.s, rt);
      const w = this.who(id);
      if (!s || !w) continue;
      list.push({ y: s.y, draw: (q) => this.actor(q, id, a.flag, w.look, s.x, s.y, s.dir, s.moving, t) });
      names.push({ x: s.x, y: s.y, id, name: w.name, self: false, color: w.color });
    }
    if (!this.watch && selfId !== null && !this.selfHidden) {
      const w = this.who(selfId);
      const m = this.me;
      if (w) {
        list.push({ y: m.y, draw: (q) => this.actor(q, selfId, this.actors.get(selfId)?.flag ?? 0, w.look, m.x, m.y, m.dir, m.moving, t) });
        names.push({ x: m.x, y: m.y, id: selfId, name: w.name, self: true, color: w.color });
      }
    }
    list.sort((a, b) => a.y - b.y);
    for (const i of list) i.draw(g);
    for (const b of this.bits) {
      b.life -= dt;
      b.vy += b.g * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      g.fillStyle = b.c;
      g.fillRect(Math.round(b.x), Math.round(b.y), b.s, b.s);
    }
    this.bits = this.bits.filter((b) => b.life > 0);
    this.over(g, t);

    // 글자는 선명하게 (도트 글꼴 원래 크기의 정수배)
    g.setTransform(1, 0, 0, 1, 0, 0);
    const k = Math.max(1, Math.round(this.dpr));
    g.font = `${12 * k}px Galmuri11, sans-serif`;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    const sx = (x: number) => Math.round((x - c.x) * this.Z);
    const sy = (y: number) => Math.round((y - c.y) * this.Z);
    for (const n of names) {
      const x = sx(n.x);
      const y = sy(n.y + 5) + 7 * k;
      const w = Math.ceil(g.measureText(n.name).width) + 8 * k;
      g.fillStyle = 'rgba(16,21,31,0.72)';
      g.fillRect(x - w / 2, y - 8 * k, w, 16 * k);
      g.fillStyle = n.color ?? (n.self ? '#f2d08e' : '#e8dfcf');
      g.fillText(n.name, x, y + k);
      const b = this.bubbles.get(n.id);
      if (b && b.until > t) {
        const txt = Array.from(b.text).slice(0, 22).join('') + (Array.from(b.text).length > 22 ? '…' : '');
        const bw = Math.ceil(g.measureText(txt).width) + 12 * k;
        const by = sy(n.y - 34) - 4 * k;
        g.fillStyle = '#f4ecdc';
        g.fillRect(x - bw / 2, by - 10 * k, bw, 20 * k);
        g.fillRect(x - 3 * k, by + 10 * k, 6 * k, 3 * k);
        g.fillStyle = '#33291d';
        g.fillText(txt, x, by + k);
      }
    }
    for (const f of this.floats) {
      const a = (t - f.t0) / 1500;
      g.globalAlpha = Math.max(0, 1 - a * a);
      const x = sx(f.x);
      const y = sy(f.y - 22 - a * 14);
      g.fillStyle = '#12161e';
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1], [0, -1]]) g.fillText(f.text, x + dx * k, y + dy * k);
      g.fillStyle = f.c;
      g.fillText(f.text, x, y);
    }
    g.globalAlpha = 1;
    this.floats = this.floats.filter((f) => t - f.t0 < 1500);
    if (!this.shooting) this.top(g, sx, sy, k, t);
    setSnap(1);
  }
  /** 글자 층에 추가로 그릴 것 */
  protected top(_g: G, _sx: (x: number) => number, _sy: (y: number) => number, _k: number, _t: number) {}
  protected actor(g: G, _id: number, _flag: number, look: number, x: number, y: number, dir: number, moving: boolean, t: number) {
    drawChar(g, look, x, y, dir, moving, t);
  }
  /** 배경 그림에서 보이는 부분만 */
  protected base(g: G, img: HTMLCanvasElement) {
    const c = this.cam;
    const x = Math.max(0, Math.floor(c.x));
    const y = Math.max(0, Math.floor(c.y));
    const w = Math.min(img.width - x, Math.ceil(c.w) + 2);
    const hh = Math.min(img.height - y, Math.ceil(c.h) + 2);
    if (w > 0 && hh > 0) g.drawImage(img, x, y, w, hh, x, y, w, hh);
  }
  /** 사진용으로 그리는 중 (안내 글자·카메라 같은 건 빼고 그림) */
  protected shooting = false;
  /** 화면 크기와 상관없이 정해진 자리를 정수 배율로 다시 그린 사진 */
  protected shoot(x: number, y: number, w: number, h: number, Z: number) {
    const keep = { canvas: this.canvas, g: this.g, cam: this.cam, Z: this.Z, dpr: this.dpr };
    const c = document.createElement('canvas');
    c.width = w * Z;
    c.height = h * Z;
    Object.assign(this, { canvas: c, g: c.getContext('2d')!, cam: { x, y, w, h }, Z, dpr: 2 });
    this.shooting = true;
    try {
      this.paint(performance.now(), 0);
    } finally {
      this.shooting = false;
      Object.assign(this, keep);
    }
    return c;
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    clearInterval(this.holdT);
    window.removeEventListener('keydown', this.onKey);
    this.unsubs.forEach((u) => u());
    this.joy?.destroy();
    this.input.destroy();
    this.el.remove();
  }
}
