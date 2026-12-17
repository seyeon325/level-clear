/** 엔딩 — 모든 화면이 서버 시각에 맞춰 같은 장면을 그림 (마을 엔진 없이도 동작) */
import { workImg, type EndingPhase, type Work } from '../../../shared/level';
import { gatherSpot, TREE } from '../../../shared/map';
import { sfx } from '../audio/Sound';
import { drawChar, sheet } from '../games/arenaArt';
import { FRAME_H, FRAME_W } from '../game/art/characters';
import { BIG_TREE, ORNAMENTS as ORN } from '../game/art/props';
import { buildTreeStar, paintOrnament, paintTreeLights } from '../game/textures';
import type { WorldStore } from '../state/WorldStore';
import { btn, fill, h, logo } from '../ui/dom';
import { villageStill } from '../ui/LoginScreen';

type G = CanvasRenderingContext2D;
interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  c: string;
  g: number;
  s: number;
}
const FW = ['#f2d08e', '#d4695c', '#7d9fc0', '#93c79f', '#f1e8d8', '#c9a3c4'];
const words = () => ['w-gawi', 'w-bawi', 'w-bo'].map((n) => h('img', { src: `/expo/${n}.png`, alt: '' }));

/** 크레딧: [표시 시간, 내용] */
const CREDITS: [number, () => Node[]][] = [
  [4600, () => [h('div', { class: 'sh-words' }, ...words()), h('p', { class: 'sh-big' }, '가위, 바위, 보.')]],
  [2600, () => [h('p', { class: 'sh-big' }, '때로는 지고,')]],
  [2600, () => [h('p', { class: 'sh-big' }, '때로는 이기고,')]],
  [3400, () => [h('p', { class: 'sh-big' }, '때로는 함께 나아갔던 우리.')]],
  [4200, () => [h('p', { class: 'sh-big' }, '그 모든 순간이 모여', h('br'), '지금의 우리가 되었습니다.')]],
  [4600, () => [h('p', { class: 'sh-big' }, '4학년 선배님들의', h('br'), '새로운 시작을 응원합니다.')]],
  [5000, () => [h('p', { class: 'sh-big' }, '그리고 한 학기 동안 함께한 모든 학우 여러분,', h('br'), '정말 수고 많으셨습니다.')]],
  [3400, () => [h('p', { class: 'sh-px' }, '2026 AR·VR MEDIA DESIGN')]],
  [3600, () => [h('p', { class: 'sh-px big' }, 'THANK YOU, PLAYERS.')]],
  [4200, () => [logo(6), h('p', { class: 'sh-px' }, 'SEE YOU AT THE NEXT STAGE.')]],
];
export const CREDITS_MS = CREDITS.reduce((a, c) => a + c[0], 0);

export class EndingShow {
  readonly el: HTMLElement;
  private cv = h('canvas', { class: 'sh-cv' });
  private text = h('div', { class: 'sh-text' });
  private foot = h('div', { class: 'sh-foot' });
  private still: HTMLCanvasElement | null = null;
  private star: HTMLCanvasElement | null = null;
  private raf = 0;
  private key = '';
  private on = false;
  private dismissed = false;
  private sparks: Spark[] = [];
  private nextFw = 0;
  private upT = 0;
  private last = 0;
  private frozenAt = 0;
  private unsubs: (() => void)[] = [];
  private flakes = Array.from({ length: 130 }, () => ({ x: Math.random(), y: Math.random(), v: 0.03 + Math.random() * 0.06, p: Math.random() * 6, s: Math.random() > 0.7 ? 2 : 1 }));

  constructor(
    parent: HTMLElement,
    private store: WorldStore,
    private mode: 'player' | 'screen' | 'preview',
    private onToggle: () => void = () => {},
  ) {
    this.el = h('section', { class: `show hidden m-${mode}` }, this.cv, this.text, this.foot);
    parent.append(this.el);
    this.unsubs.push(store.on('event', () => this.sync()), store.on('elist', () => this.sync()));
    this.sync();
  }

  get active() {
    return this.on;
  }
  private sync() {
    const e = this.store.ev.ending;
    if (e.phase === 'off') this.dismissed = false;
    if (this.dismissed && e.phase !== 'title') this.dismissed = false;
    const on = e.phase !== 'off' && !this.dismissed && (this.mode !== 'player' || !e.preview) && (this.mode !== 'preview' || e.preview);
    if (on === this.on) return;
    this.on = on;
    this.el.classList.toggle('hidden', !on);
    cancelAnimationFrame(this.raf);
    this.key = '';
    if (on) {
      (document.activeElement as HTMLElement | null)?.blur();
      this.raf = requestAnimationFrame(this.frame);
    } else fill(this.text);
    this.onToggle();
  }

  private elapsed() {
    const e = this.store.ev.ending;
    const now = this.store.serverNow();
    if (!e.paused) {
      this.frozenAt = now;
      return Math.max(0, now - e.at);
    }
    return Math.max(0, this.frozenAt - e.at);
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const W = this.el.clientWidth;
    const H = this.el.clientHeight;
    if (!W) return;
    const port = H > W * 1.1;
    this.el.style.setProperty('--u', `${port ? W / 750 : Math.min(W / 1920, H / 1080)}px`);
    this.el.classList.toggle('port', port);
    const e = this.store.ev.ending;
    const t = this.elapsed();
    this.compose(e.phase, e.idx, t);
    const plaza = ['gather', 'msgs', 'tree', 'fire', 'title'].includes(e.phase);
    this.cv.classList.toggle('hidden', !plaza);
    if (plaza) this.plaza(e.phase, e.idx, t, now, dt, W, H, port);
  };

  // ---------------------------------------------------------------- 글·이미지
  private compose(p: EndingPhase, idx: number, t: number) {
    let step = 0;
    if (p === 'title') {
      let a = 0;
      step = CREDITS.length;
      for (let i = 0; i < CREDITS.length; i++) {
        a += CREDITS[i][0];
        if (t < a) {
          step = i;
          break;
        }
      }
    }
    if (p === 'expo') step = t < 5200 ? 0 : 1;
    if (p === 'gather') step = t < 1200 ? 0 : 1;
    const key = `${p}:${idx}:${step}:${p === 'works' ? this.store.endWorks.length : p === 'msgs' ? this.store.endWishes.length : ''}`;
    if (key === this.key) return;
    const first = this.key === '';
    const was = this.key.split(':')[0];
    this.key = key;
    this.el.dataset.p = p;
    fill(this.foot);
    this.text.className = `sh-text s-${p}`;
    const set = (...n: Node[]) => fill(this.text, h('div', { class: `sh-in ${first ? 'now' : ''}` }, ...n));
    switch (p) {
      case 'soon':
        return void set(h('p', { class: 'sh-px' }, 'LAST STAGE'), h('p', { class: 'sh-big' }, '오늘의 마지막 장면이', h('br'), '곧 시작돼요.'), h('p', { class: 'sh-mid' }, this.mode === 'player' ? '큰 화면을 함께 봐주세요. 휴대폰에서도 같은 장면이 나와요.' : '모두 큰 화면을 봐주세요.'));
      case 'expo':
        if (step === 0) return void set(h('p', { class: 'sh-small' }, '우리의 지난 스테이지'), h('div', { class: 'sh-cycle' }, ...['scissors', 'rock', 'paper'].map((n) => h('img', { src: `/expo/i-${n}.png`, alt: '' }))), h('div', { class: 'sh-words' }, ...words()), h('p', { class: 'sh-small en' }, '2026 GRADUATION EXHIBITION'));
        return void set(h('div', { class: 'sh-words small' }, ...words()), h('p', { class: 'sh-big' }, '수많은 도전과 선택,', h('br'), '그리고 함께 만들어 온 시간.'));
      case 'montage': {
        const all = this.images();
        const row = (list: string[], cls: string) => h('div', { class: `sh-row ${cls}` }, h('div', {}, ...[...list, ...list].map((s) => h('img', { src: s, alt: '' }))));
        const k = Math.ceil(all.length / 3);
        return void fill(
          this.text,
          h('div', { class: 'sh-montage' }, h('div', { class: 'sh-lines', style: `background-image:url(${workImg('line0')})` }), row(all.slice(0, k), 'a'), row(all.slice(k, k * 2), 'b'), row(all.slice(k * 2), 'a'), h('div', { class: 'sh-lines r', style: `background-image:url(${workImg('line1')})` })),
        );
      }
      case 'works': {
        const w = this.store.endWorks[idx];
        if (!w) return void fill(this.text);
        const el = h(
          'div',
          { class: 'sh-work' },
          h('div', { class: 'sh-pic' }, h('img', { src: workImg(w.image), alt: w.title })),
          h(
            'div',
            { class: 'sh-info' },
            h('h2', {}, w.title),
            h('p', {}, w.designers.join('  ')),
            h('ul', {}, ...w.notes.map((n, i) => h('li', { style: `animation-delay:${Math.round(1100 + i * 1700 - t)}ms` }, n.text, h('small', {}, n.nickname)))),
          ),
        );
        // 다음 작품 그림을 미리 받아 둠
        const nx = this.store.endWorks[idx + 1];
        if (nx) new Image().src = workImg(nx.image);
        return void fill(this.text, el);
      }
      case 'gather':
        return void (step ? set(h('p', { class: 'sh-px big' }, 'TO OUR SENIORS'), h('p', { class: 'sh-mid' }, '그리고 오늘 함께한 모든 플레이어에게.')) : fill(this.text));
      case 'msgs': {
        const w = this.store.endWishes[idx];
        if (!w) return void fill(this.text);
        if (was === 'msgs') sfx('tree.orn');
        const long = Array.from(w.text).length > 45;
        return void fill(this.text, h('div', { class: `sh-msg ${long ? 'long' : ''}` }, h('p', {}, w.text), h('span', {}, w.anon ? '익명의 플레이어' : w.nickname)));
      }
      case 'tree':
        return void set(h('p', { class: 'sh-px big' }, 'THE NEXT STAGE'));
      case 'fire':
        if (was && was !== 'fire') sfx('crowd');
        return void fill(this.text);
      case 'title':
        if (step < CREDITS.length) return void set(...CREDITS[step][1]());
        this.finale();
        return;
      default:
        fill(this.text);
    }
  }
  private images() {
    const ws: { image: string }[] = this.store.works.length ? this.store.works.filter((w: Work) => !w.hidden).map((w) => ({ image: w.images[0] })) : this.store.endWorks;
    return ws.map((w) => workImg(w.image, !w.image.startsWith('/')));
  }
  private finale() {
    fill(
      this.text,
      h(
        'div',
        { class: 'sh-in sh-final' },
        h('div', { class: 'sh-ex' }, h('div', { class: 'sh-words' }, ...words()), h('p', {}, '2026 GRADUATION EXHIBITION')),
        logo(6),
        h('p', { class: 'sh-px' }, 'THANK YOU, PLAYERS.'),
      ),
    );
    if (this.mode === 'player')
      fill(
        this.foot,
        btn('마을로 돌아가기', () => {
          this.dismissed = true;
          this.sync();
        }, 'main'),
        btn('작품 다시 보기', () => {
          this.dismissed = true;
          this.sync();
          document.dispatchEvent(new CustomEvent('open-works'));
        }, ''),
      );
  }

  // ---------------------------------------------------------------- 중앙 광장
  private plaza(p: EndingPhase, idx: number, t: number, now: number, dt: number, W: number, H: number, port: boolean) {
    this.still ??= villageStill(0, false);
    this.star ??= buildTreeStar();
    const d = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(W * d);
    const ch = Math.round(H * d);
    if (this.cv.width !== cw || this.cv.height !== ch) {
      this.cv.width = cw;
      this.cv.height = ch;
    }
    const Z = Math.min(cw / 244, ch / 330);
    const vw = cw / Z;
    const vh = ch / Z;
    const cx = TREE.x - vw / 2;
    const rise = p === 'gather' ? 46 * Math.pow(1 - Math.min(1, t / 5200), 2) : 0;
    const cy = TREE.y - (port ? 236 : 206) + rise;
    const g = this.cv.getContext('2d')! as G;
    g.imageSmoothingEnabled = false;
    g.setTransform(Z, 0, 0, Z, 0, 0);
    g.fillStyle = '#141a26';
    g.fillRect(0, 0, vw, vh);
    g.setTransform(Z, 0, 0, Z, Math.round(-cx * Z), Math.round(-cy * Z));
    g.drawImage(this.still, 0, 0);

    // 트리: 메시지 수만큼 장식, 점등 단계에서 아래 → 위
    const ox = TREE.x - BIG_TREE.w / 2;
    const oy = TREE.y - BIG_TREE.h;
    const total = this.store.endWishes.length;
    const orn = p === 'gather' ? 0 : p === 'msgs' ? idx + (t > 700 ? 1 : 0) : Math.max(total, 14);
    const lit = p === 'tree' ? Math.min(1, t / 6200) : p === 'fire' || p === 'title' ? 1 : 0.06;
    if (lit > 0.1) {
      const gr = g.createRadialGradient(TREE.x, TREE.y - 70, 8, TREE.x, TREE.y - 40, 190);
      gr.addColorStop(0, `rgba(255,214,130,${0.34 * lit})`);
      gr.addColorStop(1, 'rgba(255,214,130,0)');
      g.fillStyle = gr;
      g.fillRect(TREE.x - 200, TREE.y - 240, 400, 400);
    }
    paintTreeLights(g, ox, oy, lit, Math.floor(now / 500));
    for (let i = 0; i < orn; i++) paintOrnament(g, i, ox, oy);
    if (p === 'msgs' && t < 1400) this.halo(g, idx, t, ox, oy);
    if (p === 'tree' && lit < 1 && now - this.upT > 260) {
      this.upT = now;
      sfx('tree.up');
      const y = oy + BIG_TREE.h - 26 - lit * 128;
      for (let i = 0; i < 6; i++) this.sparks.push({ x: TREE.x + (Math.random() - 0.5) * 110 * (1 - lit), y, vx: (Math.random() - 0.5) * 14, vy: -8 - Math.random() * 16, life: 1, max: 1, c: '#ffe9b0', g: 12, s: 1 });
    }
    if (lit >= 0.97) {
      const k = p === 'tree' ? Math.min(1, (t - 6000) / 900) : 1;
      g.globalAlpha = Math.max(0, k) * (0.55 + Math.sin(now / 500) * 0.12);
      const sg = g.createRadialGradient(TREE.x, oy + 10, 2, TREE.x, oy + 10, 44);
      sg.addColorStop(0, 'rgba(255,236,170,0.9)');
      sg.addColorStop(1, 'rgba(255,236,170,0)');
      g.fillStyle = sg;
      g.fillRect(TREE.x - 46, oy - 36, 92, 92);
      g.globalAlpha = 1;
    }
    g.globalAlpha = lit >= 0.97 ? 1 : 0.35;
    g.drawImage(this.star, TREE.x - 8, oy + 2);
    g.globalAlpha = 1;

    // 참가자 모두 트리 앞에
    const list = [...this.store.players.values()].map((e) => e.info).sort((a, b) => a.id - b.id);
    const cheer = p === 'fire' || (p === 'title' && t < CREDITS_MS + 60_000) || (p === 'tree' && t > 6200);
    list
      .map((info, i) => ({ info, s: this.spot(i), i }))
      .sort((a, b) => a.s.y - b.s.y)
      .forEach(({ info, s, i }) => {
        let { x, y } = s;
        let moving = false;
        if (p === 'gather') {
          const k = Math.min(1, Math.max(0, (t - (i % 9) * 110) / 3600));
          x += (x < TREE.x ? -1 : 1) * (1 - k) * 120;
          y += (1 - k) * 60;
          moving = k < 1;
        }
        if (cheer) {
          const jump = p === 'fire' ? Math.max(0, Math.sin(now / 190 + i * 1.7)) * 4 * (i % 3 ? 1 : 0) : 0;
          const col = Math.floor(now / 260 + i) % 2 ? 1 : 2;
          g.globalAlpha = 0.28;
          g.fillStyle = '#0c111c';
          g.fillRect(Math.round(x) - 5, Math.round(y) - 2, 10, 3);
          g.globalAlpha = 1;
          g.drawImage(sheet(info.look), col * FRAME_W, 4 * FRAME_H, FRAME_W, FRAME_H, Math.round(x) - 8, Math.round(y - jump) - 24, FRAME_W, FRAME_H);
        } else drawChar(g, info.look, x, y, moving ? (x < TREE.x ? 3 : 2) : 1, moving, now);
      });

    // 불꽃놀이 · 반짝임 · 눈
    if ((p === 'fire' || (p === 'title' && t < CREDITS_MS && t > 1000)) && now > this.nextFw) {
      this.nextFw = now + (p === 'fire' ? 620 : 2600) + Math.random() * 500;
      this.firework(cx + vw * (0.12 + Math.random() * 0.76), cy + vh * (0.08 + Math.random() * 0.24));
    }
    for (const s of this.sparks) {
      s.life -= dt;
      s.vy += s.g * dt;
      s.vx *= 1 - dt * 1.4;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      g.globalAlpha = Math.max(0, Math.min(1, (s.life / s.max) * 1.6));
      g.fillStyle = s.c;
      g.fillRect(Math.round(s.x), Math.round(s.y), s.s, s.s);
    }
    this.sparks = this.sparks.filter((s) => s.life > 0);
    g.globalAlpha = 0.9;
    g.fillStyle = '#ffffff';
    const heavy = p === 'fire' || p === 'title' || p === 'tree' ? 1 : 0.55;
    this.flakes.forEach((f, i) => {
      if (i > this.flakes.length * heavy) return;
      f.y += f.v * dt;
      if (f.y > 1) f.y = 0;
      g.fillRect(Math.round(cx + ((f.x + Math.sin(now / 1700 + f.p) * 0.01 + 1) % 1) * vw), Math.round(cy + f.y * vh), f.s, f.s);
    });
    g.globalAlpha = 1;
    // 글이 잘 읽히도록 크레딧에서는 배경을 살짝 어둡게
    if (p === 'title') {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = `rgba(14,18,28,${Math.min(0.62, (t / 1500) * 0.62)})`;
      g.fillRect(0, 0, cw, ch);
    }
  }
  private spots: { x: number; y: number }[] = [];
  private spot(i: number) {
    return (this.spots[i] ??= gatherSpot(i));
  }
  private halo(g: G, i: number, t: number, ox: number, oy: number) {
    // 메시지 카드에서 떠오른 빛이 트리의 자기 자리로
    const o = this.ornAt(i);
    const k = Math.min(1, t / 700);
    const e = 1 - Math.pow(1 - k, 3);
    const x = TREE.x + (ox + o.x - TREE.x) * e;
    const y = TREE.y + 60 + (oy + o.y - TREE.y - 60) * e;
    const r = k < 1 ? 6 : 6 + (t - 700) / 60;
    g.globalAlpha = k < 1 ? 0.9 : Math.max(0, 1 - (t - 700) / 700);
    const gr = g.createRadialGradient(x, y, 0, x, y, r * 1.6);
    gr.addColorStop(0, 'rgba(255,240,190,1)');
    gr.addColorStop(1, 'rgba(255,220,140,0)');
    g.fillStyle = gr;
    g.fillRect(x - r * 2, y - r * 2, r * 4, r * 4);
    g.globalAlpha = 1;
  }
  private ornAt(i: number) {
    return ORN[i % ORN.length];
  }
  private firework(x: number, y: number) {
    sfx('fw.boom', { vol: 0.5 + Math.random() * 0.4 });
    const c = FW[Math.floor(Math.random() * FW.length)];
    const n = 46;
    const pow = 46 + Math.random() * 30;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283;
      const r = i % 2 ? pow : pow * 0.6;
      const life = 1.2 + Math.random() * 0.7;
      this.sparks.push({ x, y, vx: Math.cos(a) * r, vy: Math.sin(a) * r, life, max: life, c: i % 5 ? c : '#fff3cf', g: 26, s: i % 3 ? 1 : 2 });
    }
    if (this.sparks.length > 700) this.sparks.splice(0, this.sparks.length - 700);
  }
  destroy() {
    cancelAnimationFrame(this.raf);
    this.unsubs.forEach((u) => u());
    this.el.remove();
  }
}
