/** 둘러앉아 하는 짧은 게임: 선물 포장 공방(협력) · 트리 사목 · 카드 짝 맞추기 */
import { GIFT_ITEMS, STAR_CARD, type FourView, type GameDelta, type GameView, type GiftOrder, type GiftView, type PairsView } from '../../../shared/level';
import { sfx } from '../audio/Sound';
import type { App } from '../ui/App';
import { btn, fill, h } from '../ui/dom';
import { boxArt, CARD_NAME, cardIcon, giftIcon } from './giftArt';
import { copy, TableView } from './tables';

// ------------------------------------------------------------------ 선물 포장 공방

interface Card {
  el: HTMLElement;
  bar: HTMLElement;
  step: number;
  o: GiftOrder;
}

export class GiftUi extends TableView {
  private v: GiftView | null = null;
  private cards = new Map<number, Card>();
  private top = h('div', { class: 'gf-top' });
  private belt = h('div', { class: 'gf-belt' });
  private news = h('p', { class: 'gf-news' }, '');
  private team = h('div', { class: 'gf-team' });
  private mine = h('div', { class: 'gf-mine' });
  private bigEl: HTMLElement | null = null;
  private mineKey = '';
  private teamKey = '';
  private newsT = 0;
  private timer: number;

  constructor(app: App) {
    super(app, 'gift');
    this.el.append(this.top, this.belt, this.news, this.team, this.mine);
    this.unsubs.push(app.store.on('delta', (d) => this.delta(d)));
    this.timer = window.setInterval(() => this.bars(), 100);
    this.unsubs.push(() => clearInterval(this.timer));
  }
  private say(t: string, cls = '') {
    this.news.textContent = t;
    this.news.className = `gf-news ${cls}`;
    clearTimeout(this.newsT);
    this.newsT = window.setTimeout(() => this.idle(), 2600);
  }
  /** 할 말이 없을 때 보이는 기본 안내 */
  private idle() {
    const v = this.v;
    this.news.className = 'gf-news';
    this.news.textContent = !v ? '' : !v.mine.length ? '함께 포장하는 중이에요.' : v.phase === 'count' ? '곧 시작해요! 아래 내 재료를 먼저 확인하세요.' : v.team.length > 1 ? '깜빡이는 재료가 다음 차례. 나한테 없으면 친구에게 알려주세요!' : '깜빡이는 재료를 순서대로 올려주세요.';
  }
  view(g: GameView) {
    const v = g as GiftView;
    const was = this.v;
    this.v = v;
    if (!was || was.phase !== v.phase) {
      this.idle();
      if (was && v.phase === 'play') sfx('go');
    }
    this.head();
    this.orders();
    this.hands();
    this.big();
    this.bars();
  }
  private head() {
    const v = this.v!;
    const max = v.goals[2];
    fill(
      this.top,
      h('div', { class: 'gf-score' }, h('b', {}, String(v.score)), h('span', {}, '점')),
      h('div', { class: 'gf-goal' }, h('i', { style: `width:${Math.min(100, (v.score / max) * 100)}%` }), ...v.goals.map((x, i) => h('em', { class: v.stars > i ? 'on' : '', style: `left:${(x / max) * 100}%` }, '★'))),
      h('div', { class: `gf-combo ${v.combo > 1 ? 'on' : ''}` }, v.combo > 1 ? `${v.combo}콤보` : `선물 ${v.sent}개`),
    );
  }
  private orders() {
    const v = this.v!;
    for (const [id, c] of this.cards)
      if (!v.orders.some((o) => o.id === id)) {
        this.cards.delete(id);
        if (!c.el.classList.contains('go')) c.el.remove();
      }
    for (const o of v.orders) {
      let c = this.cards.get(o.id);
      if (!c) {
        c = { el: h('div', { class: `gf-order ${o.rush ? 'rush' : ''}` }), bar: h('i', {}), step: -1, o };
        this.cards.set(o.id, c);
        this.belt.append(c.el);
      }
      c.o = o;
      if (c.step === o.step) continue;
      c.step = o.step;
      fill(
        c.el,
        o.rush ? h('small', {}, '급해요!') : null,
        copy(boxArt(o.need, o.step)),
        h('div', { class: 'gf-need' }, ...o.need.map((n, i) => h('span', { class: i < o.step ? 'ok' : i === o.step ? 'next' : '', title: GIFT_ITEMS[n] }, copy(giftIcon(n))))),
        h('div', { class: 'gf-bar' }, c.bar),
      );
    }
  }
  private hands() {
    const v = this.v!;
    const tk = JSON.stringify(v.team.map((t) => [t.id, t.items]));
    if (tk !== this.teamKey) {
      this.teamKey = tk;
      const others = v.team.filter((t) => t.id !== this.me);
      fill(this.team, ...others.map((t) => h('div', { class: 'gf-mate' }, this.face(t.id, t.look, 1), h('b', {}, t.nickname), h('span', {}, ...t.items.map((i) => copy(giftIcon(i)))))));
    }
    const mk = v.mine.join();
    if (mk === this.mineKey) return;
    this.mineKey = mk;
    this.mine.dataset.n = String(v.mine.length);
    fill(
      this.mine,
      ...v.mine.map((i) => {
        const b = h('button', { type: 'button', class: `k${Math.floor(i / 4)}`, 'aria-label': GIFT_ITEMS[i] }, copy(giftIcon(i)), h('span', {}, GIFT_ITEMS[i]));
        // 빠르게 누르는 게임이라 손가락이 닿는 순간 바로 반응
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          b.classList.remove('hit');
          void b.offsetWidth;
          b.classList.add('hit');
          if (this.v?.phase === 'play') void this.ga({ t: 'put', item: i });
        });
        b.addEventListener('keydown', (e) => e.key === 'Enter' && !e.repeat && void this.ga({ t: 'put', item: i }));
        return b;
      }),
    );
  }
  private big() {
    const b = this.v!.big;
    if (!b) {
      this.bigEl?.remove();
      this.bigEl = null;
      return;
    }
    if (!this.bigEl) {
      const pull = h('button', { type: 'button', class: 'btn main' }, '영차!');
      const hit = () => {
        void this.ga({ t: 'pull' });
        sfx('dig.pick');
        this.bigEl?.classList.remove('hit');
        void this.bigEl?.offsetWidth;
        this.bigEl?.classList.add('hit');
      };
      pull.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        hit();
      });
      pull.addEventListener('keydown', (e) => e.key === 'Enter' && hit());
      this.bigEl = h('div', { class: 'gf-big' }, h('h3', {}, '산타의 큰 선물!'), h('p', {}, this.v!.team.length > 1 ? '다 같이 빠르게 눌러 리본을 당겨요' : '빠르게 눌러 리본을 당겨요'), copy(boxArt([0, 4 + (b.need % 4), 8], 3)), h('div', { class: 'g-bar' }, h('i', {})), h('em', {}), this.v!.mine.length ? pull : null);
      this.el.append(this.bigEl);
    }
    this.bigEl.querySelector<HTMLElement>('.g-bar i')!.style.width = `${(b.n / b.need) * 100}%`;
  }
  private bars() {
    const v = this.v;
    if (!v) return;
    const now = this.app.store.serverNow();
    if (v.big && this.bigEl) this.bigEl.querySelector('em')!.textContent = `${Math.max(0, Math.ceil((v.big.until - now) / 1000))}초`;
    // 큰 선물을 당기는 동안에는 주문 시간이 멈춤
    if (v.big) return;
    for (const c of this.cards.values()) {
      const p = Math.max(0, Math.min(1, (c.o.until - now) / c.o.ms));
      c.bar.style.width = `${p * 100}%`;
      c.el.classList.toggle('hurry', p < 0.3);
    }
  }
  private delta(d: GameDelta) {
    if (d.k !== 'gift' || !this.v) return;
    const who = this.v.team.find((t) => t.id === d.by)?.nickname ?? '';
    const c = d.order ? this.cards.get(d.order) : undefined;
    if (d.e === 'put') sfx('stone');
    if (d.e === 'sent') {
      sfx('food.buy');
      if (c) {
        fill(c.el, copy(boxArt(c.o.need, 3)), h('strong', {}, `+${d.pts}`));
        c.el.classList.add('go');
        setTimeout(() => c.el.remove(), 420);
      }
    }
    if (d.e === 'late') {
      sfx('ui.error');
      this.say('주문 하나를 놓쳤어요. 괜찮아요, 다음 선물!', 'bad');
    }
    if (d.e === 'bad') {
      if (d.by === this.me) {
        sfx('ui.error');
        this.mine.classList.remove('shake');
        void this.mine.offsetWidth;
        this.mine.classList.add('shake');
        this.say('지금은 필요 없는 재료예요.', 'bad');
      } else this.say(`${who} 님이 헷갈렸어요!`, 'bad');
    }
    if (d.e === 'mix') {
      sfx('ui.notice');
      this.say('루돌프가 재료를 섞었어요! 내 재료를 다시 확인하세요.', 'hot');
    }
    if (d.e === 'big') sfx('ui.notice');
    if (d.e === 'bigdone') {
      sfx('find');
      this.say(`큰 선물 완성! +${d.pts}점`, 'hot');
    }
    if (d.e === 'bigfail') this.say('아깝다! 큰 선물은 다음 기회에.', 'bad');
  }
}

// ------------------------------------------------------------------ 트리 사목

export class FourUi extends TableView {
  private v: FourView | null = null;
  private cv = h('canvas', { class: 'four-board', width: 448, height: 416, 'aria-label': '사목판' });
  private top = h('div', { class: 'omok-players' });
  private act = h('div', { class: 'mf-act' });
  private fall = 0;
  private raf = 0;
  private busy = false;

  constructor(app: App) {
    super(app, 'four');
    this.el.append(this.top, this.cv, this.act);
    this.cv.addEventListener('click', (e) => {
      const v = this.v;
      const me = v?.players.find((p) => p.id === this.me);
      if (!v || !me || v.winner || v.turn !== me.stone || this.busy) return;
      const r = this.cv.getBoundingClientRect();
      const c = Math.max(0, Math.min(v.cols - 1, Math.floor(((e.clientX - r.left) / r.width) * v.cols)));
      if (v.board[c]) return this.app.toast('이 줄은 가득 찼어요.');
      this.busy = true;
      void this.ga({ t: 'drop', c }).finally(() => (this.busy = false));
    });
    this.unsubs.push(() => cancelAnimationFrame(this.raf));
  }
  view(g: GameView) {
    const v = g as FourView;
    const fresh = this.v && this.v.last !== v.last && v.last >= 0;
    this.v = v;
    const me = v.players.find((p) => p.id === this.me);
    const mine = !v.winner && me?.stone === v.turn;
    fill(this.top, ...v.players.map((p) => h('div', { class: `seat wide ${!v.winner && v.turn === p.stone ? 'turn' : ''}` }, this.face(p.id, p.look), h('span', { class: 'grow' }, p.nickname), h('i', { class: `orn o${p.stone}` }))));
    fill(
      this.act,
      h('p', { class: 'mf-news' }, v.winner === 3 ? '비겼어요.' : v.winner ? `${v.players.find((p) => p.stone === v.winner)?.nickname} 님 승리!` : mine ? '내 차례예요. 떨어뜨릴 줄을 누르세요.' : `${v.players.find((p) => p.stone === v.turn)?.nickname ?? ''} 님 차례`),
      me && !v.winner ? btn('기권', () => void this.ga({ t: 'resign' }), '') : null,
    );
    cancelAnimationFrame(this.raf);
    if (fresh) {
      sfx('stone');
      this.fall = performance.now();
    }
    this.loop();
  }
  private loop = () => {
    const t = performance.now() - this.fall;
    this.draw(Math.min(1, t / 320));
    if (t < 320) this.raf = requestAnimationFrame(this.loop);
  };
  private draw(k: number) {
    const v = this.v!;
    const g = this.cv.getContext('2d')!;
    const S = 64;
    const R = (x: number, y: number, w: number, hh: number, c: string) => {
      g.fillStyle = c;
      g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(hh));
    };
    const disc = (cx: number, cy: number, r: number, c: (y: number) => string) => {
      for (let y = -r; y < r; y += 4) {
        const w = Math.floor(Math.sqrt(r * r - (y + 2) * (y + 2)) / 4) * 4;
        R(cx - w, cy + y, w * 2, 4, c(y));
      }
    };
    R(0, 0, 448, 416, '#1d3b2c');
    R(0, 0, 448, 24, '#e4ecf2');
    for (let x = 0; x < 448; x += 24) R(x, 24, 16, 4 + ((x * 7) % 12), '#e4ecf2');
    R(0, 24, 448, 4, '#bccbd8');
    for (let y = 40; y < 416; y += 16) for (let x = (y / 8) % 4 ? 8 : 0; x < 448; x += 24) R(x, y, 8, 4, '#25492f');
    v.board.forEach((s, i) => {
      const x = (i % v.cols) * S + S / 2;
      const y = Math.floor(i / v.cols) * S + 32 + S / 2;
      disc(x, y, 28, () => '#13261c');
      if (!s) return;
      const yy = i === v.last && k < 1 ? 32 + (y - 32) * k * k : y;
      const [a, l, d] = s === 1 ? ['#c2453f', '#ec8d86', '#8f2c2a'] : ['#eab54a', '#fbe7a4', '#a8701f'];
      disc(x, yy, 24, (q) => (q > 8 ? d : a));
      R(x - 12, yy - 16, 8, 8, l);
      R(x - 4, yy - 28, 8, 6, '#d7dde4');
      // 색 말고 무늬로도 구분: 빨강은 줄, 금색은 점
      if (s === 1) R(x - 20, yy + 2, 40, 4, '#fbf6f0');
      else for (const q of [-12, 0, 12]) R(x + q - 2, yy + 2, 4, 4, '#7a4a20');
    });
    if (k >= 1) {
      const ring = (i: number, c: string) => {
        const x = (i % v.cols) * S + 2;
        const y = Math.floor(i / v.cols) * S + 34;
        R(x, y, 60, 4, c);
        R(x, y + 56, 60, 4, c);
        R(x, y, 4, 60, c);
        R(x + 56, y, 4, 60, c);
      };
      if (v.last >= 0 && !v.line.length) ring(v.last, '#e4ecf2');
      for (const i of v.line) ring(i, '#f2d08e');
    }
  }
}

// ------------------------------------------------------------------ 카드 짝 맞추기

export class PairsUi extends TableView {
  private v: PairsView | null = null;
  private top = h('div', { class: 'pr-seats' });
  private grid = h('div', { class: 'pr-grid' });
  private act = h('p', { class: 'mf-news' }, '');
  private cards: HTMLButtonElement[] = [];

  constructor(app: App) {
    super(app, 'pairs');
    this.el.append(this.top, this.act, this.grid);
  }
  view(g: GameView) {
    const v = g as PairsView;
    const was = this.v;
    this.v = v;
    const mine = v.turn === this.me && v.phase === 'pick';
    if (!this.cards.length) {
      this.grid.style.setProperty('--cols', String(v.cols));
      this.cards = v.cards.map((_, i) => h('button', { type: 'button', class: 'pr-card', onclick: () => {
        const n = this.v!;
        if (n.turn !== this.me || n.phase !== 'pick' || n.cards[i] >= 0) return;
        void this.ga({ t: 'flip', i });
      } }));
      this.grid.append(...this.cards);
    }
    v.cards.forEach((f, i) => {
      const b = this.cards[i];
      const had = was?.cards[i] ?? -1;
      if (f !== had || !was) {
        fill(b, f >= 0 ? copy(cardIcon(f)) : null);
        b.setAttribute('aria-label', f >= 0 ? CARD_NAME[f] : `${i + 1}번 카드`);
        if (f >= 0 && was) sfx('ui.tap');
      }
      const took = v.taken[i];
      b.className = `pr-card ${f >= 0 ? 'up' : ''} ${took ? (took === this.me ? 'got me' : 'got') : ''} ${f === STAR_CARD ? 'star' : ''} ${v.phase === 'show' && v.open.includes(i) ? 'no' : ''}`;
      b.disabled = !mine || f >= 0;
    });
    const a = was?.taken.filter(Boolean).length ?? 0;
    if (v.taken.filter(Boolean).length > a && was) sfx('find');
    if (was && was.turn !== v.turn && v.turn === this.me) sfx('ui.notice');
    fill(this.top, ...v.seats.map((s) => h('div', { class: `seat ${v.turn === s.id && v.phase !== 'end' ? 'turn' : ''} ${s.gone ? 'dead' : ''}` }, this.face(s.id, s.look), h('span', {}, s.nickname), h('b', {}, `${s.score}점`))));
    this.act.textContent = v.phase === 'end' ? '끝!' : v.phase === 'show' ? '다른 그림이에요. 위치를 기억해두세요.' : mine ? (v.open.length ? '짝을 찾아보세요!' : '내 차례예요. 카드 두 장을 뒤집어요.') : `${v.seats.find((s) => s.id === v.turn)?.nickname ?? ''} 님 차례`;
    this.grid.classList.toggle('mine', mine);
  }
}
