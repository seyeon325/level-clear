/** 럭키 드로우 무대 (큰 화면) + 참가자 휴대폰 알림 */
import { DRAW_ROLL_MS, PRIZE_BY_RANK, PRIZES, type DrawState } from '../../../shared/level';
import { sfx } from '../audio/Sound';
import type { WorldStore } from '../state/WorldStore';
import { btn, fill, h } from '../ui/dom';

const no3 = (n: number) => String(n).padStart(3, '0');
const CONF: Record<number, string[]> = {
  1: ['#f2d08e', '#d9a65d', '#fff3cf', '#e8dfcf'],
  2: ['#bbcbd5', '#7d9fc0', '#ffffff', '#4f86c6'],
  3: ['#d4695c', '#93c79f', '#f2d08e', '#e8dfcf'],
};

export class DrawShow {
  readonly el: HTMLElement;
  private num = h('div', { class: 'dr-num' });
  private cv = h('canvas', { class: 'dr-cv' });
  private body = h('div', { class: 'dr-body' });
  private key = '';
  private raf = 0;
  private bits: { x: number; y: number; vx: number; vy: number; r: number; vr: number; w: number; c: string }[] = [];
  private lastTick = 0;
  private last = 0;

  constructor(
    parent: HTMLElement,
    private store: WorldStore,
    mode: 'player' | 'screen',
  ) {
    this.el = h('section', { class: `draw hidden m-${mode}` }, this.cv, this.body);
    parent.append(this.el);
    store.on('event', (e, p) => {
      if (mode === 'player') this.player(e.draw, p.draw);
      else this.sync();
    });
    if (mode === 'screen') this.sync();
  }

  // ---------------------------------------------------------------- 휴대폰
  private player(d: DrawState, p: DrawState) {
    if (d.phase === p.phase && d.startedAt === p.startedAt) return;
    const me = this.store.pass?.no;
    if (d.phase === 'rolling') this.card([h('small', {}, 'LUCKY DRAW'), h('strong', {}, `${d.rank}등 추첨 중`), h('p', {}, '큰 화면을 봐주세요!')], 'roll');
    else if (d.phase === 'reveal' && d.winner) {
      if (d.winner.no === me)
        this.card([h('small', {}, 'LUCKY DRAW'), h('strong', { class: 'win' }, `${d.winner.rank}등 당첨!`), h('p', {}, PRIZE_BY_RANK[d.winner.rank].name), h('p', {}, '무대 앞으로 나와주세요.'), btn('확인', () => this.el.classList.add('hidden'), 'main wide')], 'mine');
      else {
        this.card([h('small', {}, `${d.winner.rank}등 · ${PRIZE_BY_RANK[d.winner.rank].name}`), h('strong', {}, `No.${no3(d.winner.no)}`), h('p', {}, `${d.winner.nickname} 님 축하합니다!`)], 'roll');
        setTimeout(() => this.store.ev.draw.phase === 'reveal' && this.el.classList.add('hidden'), 6000);
      }
    } else if (!this.el.dataset.k?.includes('mine')) this.el.classList.add('hidden');
  }
  private card(nodes: Node[], k: string) {
    this.el.dataset.k = k;
    this.el.classList.remove('hidden');
    fill(this.body, h('div', { class: 'dr-card' }, ...nodes));
  }

  // ---------------------------------------------------------------- 큰 화면
  private sync() {
    const on = this.store.ev.screen === 'draw' && this.store.ev.ending.phase === 'off';
    this.el.classList.toggle('hidden', !on);
    if (!on) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.key = '';
      return;
    }
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
    const d = this.store.ev.draw;
    const key = `${d.phase}${d.rank}${d.startedAt}${d.winner?.id ?? ''}${d.winners.length}${d.pool}${d.locked}`;
    if (key === this.key) return;
    const was = this.key;
    this.key = key;
    this.el.dataset.rank = String(d.rank);
    const z = PRIZE_BY_RANK[d.rank];
    const got = d.winners.filter((w) => w.rank === d.rank).length;
    const head = h('header', {}, h('p', { class: 'dr-kicker' }, 'LUCKY DRAW'), h('h2', {}, `${d.rank}등`), h('p', { class: 'dr-prize' }, z.name));
    switch (d.phase) {
      case 'idle':
        fill(this.body, h('div', { class: 'dr-idle' }, h('h1', {}, 'LUCKY DRAW'), h('ul', {}, ...PRIZES.map((p) => h('li', {}, h('b', {}, `${p.rank}등`), h('span', {}, p.name), h('em', {}, `${p.count}명`)))), h('p', {}, `추첨 대상 ${d.pool}명${d.locked ? ' 확정' : ''} · 자격이 있으면 모두 같은 확률이에요`)));
        break;
      case 'ready':
        fill(this.num, 'No.', h('b', {}, '???'));
        fill(this.body, head, this.num, h('p', { class: 'dr-note' }, `추첨 대상 ${d.pool}명 · ${Math.min(got + 1, z.count)}번째 당첨자를 뽑습니다`));
        break;
      case 'rolling':
        fill(this.body, head, this.num, h('p', { class: 'dr-note' }, '두구두구…'));
        this.bits = [];
        break;
      case 'reveal':
        if (d.winner) {
          fill(this.num, 'No.', h('b', {}, no3(d.winner.no)));
          fill(this.body, head, this.num, h('p', { class: 'dr-name' }, d.winner.nickname), h('p', { class: 'dr-note' }, '축하합니다! 무대 앞으로 나와주세요.'));
          this.num.classList.add('hit');
          setTimeout(() => this.num.classList.remove('hit'), 900);
          if (was) this.confetti(d.winner.rank);
        }
        break;
      case 'list':
        this.bits = [];
        fill(this.body, h('div', { class: 'dr-list' }, h('h1', {}, '당첨자'), h('ul', {}, ...[...d.winners].sort((a, b) => a.rank - b.rank || a.at - b.at).map((w) => h('li', { class: `r${w.rank}` }, h('b', {}, `${w.rank}등`), h('span', {}, `No.${no3(w.no)}`), h('strong', {}, w.nickname), h('em', {}, PRIZE_BY_RANK[w.rank].name)))), d.winners.length ? null : h('p', { class: 'dr-note' }, '아직 당첨자가 없어요.')));
        break;
    }
  }

  private confetti(rank: 1 | 2 | 3) {
    const n = rank === 1 ? 260 : rank === 2 ? 170 : 110;
    const W = this.el.clientWidth;
    for (let i = 0; i < n; i++) {
      const left = i % 2 === 0;
      this.bits.push({ x: left ? -10 : W + 10, y: this.el.clientHeight * (0.55 + Math.random() * 0.3), vx: (left ? 1 : -1) * (300 + Math.random() * 900), vy: -500 - Math.random() * 800, r: Math.random() * 6, vr: (Math.random() - 0.5) * 10, w: rank === 1 ? 14 : 11, c: CONF[rank][i % 4] });
    }
    if (rank === 1) setTimeout(() => this.store.ev.draw.phase === 'reveal' && this.bits.length < 400 && this.confetti(2), 900);
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const u = Math.min(this.el.clientWidth / 1920, this.el.clientHeight / 1080);
    this.el.style.setProperty('--u', `${u}px`);
    const d = this.store.ev.draw;
    if (d.phase === 'rolling') {
      const k = Math.min(1, (this.store.serverNow() - d.startedAt) / DRAW_ROLL_MS);
      // 점점 느려짐
      const gap = 45 + Math.pow(k, 4) * 420;
      if (now - this.lastTick > gap) {
        this.lastTick = now;
        fill(this.num, 'No.', h('b', {}, no3(1 + Math.floor(Math.random() * 70))));
        sfx('draw.tick');
      }
    }
    const c = this.cv;
    if (c.width !== this.el.clientWidth || c.height !== this.el.clientHeight) {
      c.width = this.el.clientWidth;
      c.height = this.el.clientHeight;
    }
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    for (const b of this.bits) {
      b.vy += 900 * dt;
      b.vx *= 1 - dt * 1.3;
      b.vy = Math.min(b.vy, 260);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.r += b.vr * dt;
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.r);
      g.fillStyle = b.c;
      g.fillRect(-b.w / 2, (-b.w / 4) * Math.abs(Math.cos(b.r * 2)), b.w, (b.w / 2) * Math.max(0.2, Math.abs(Math.cos(b.r * 2))));
      g.restore();
    }
    this.bits = this.bits.filter((b) => b.y < c.height + 30);
  };
}
