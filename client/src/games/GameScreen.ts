/** 게임 화면 틀: 제목·남은 시간·나가기 · 방 채팅 · 결과 */
import { GAME_BY_ID, type GameChat, type GameId, type GameView } from '../../../shared/level';
import { sfx } from '../audio/Sound';
import type { App } from '../ui/App';
import { btn, fill, h, icon } from '../ui/dom';
import { DodgeArena, SnowArena, TerritoryArena } from './arenas';
import { FourUi, GiftUi, PairsUi } from './party';
import { LiarUi, MafiaUi, OmokUi, RpsUi, type GameUi } from './tables';

function build(app: App, v: GameView, watch: boolean): GameUi | null {
  switch (v.g) {
    case 'snow':
      return new SnowArena(app, watch);
    case 'territory':
      return new TerritoryArena(app, watch);
    case 'dodge':
      return new DodgeArena(app, watch);
    case 'mafia':
      return new MafiaUi(app);
    case 'liar':
      return new LiarUi(app);
    case 'rps':
      return new RpsUi(app);
    case 'omok':
      return new OmokUi(app);
    case 'four':
      return new FourUi(app);
    case 'pairs':
      return new PairsUi(app);
    case 'gift':
      return new GiftUi(app);
    default:
      return null;
  }
}

/** 대화가 중요한 게임은 채팅을 늘 펼쳐 둠 */
const TALK = new Set(['mafia', 'liar']);

export class GameScreen {
  readonly el: HTMLElement;
  private ui: GameUi | null = null;
  private body = h('div', { class: 'g-body' });
  private time = h('b', { class: 'g-time' });
  private log = h('ul', { class: 'g-log' });
  private chatForm: HTMLElement;
  private chatInput: HTMLInputElement;
  private result: HTMLElement | null = null;
  private timer: number;
  private unsubs: (() => void)[] = [];
  private lastTick = -1;
  readonly roomId: number;

  constructor(private app: App) {
    const { store } = app;
    const r = store.room!;
    this.roomId = r.id;
    const def = GAME_BY_ID[r.game as GameId];
    const me = r.members.find((m) => m.id === store.selfId);
    const watch = !me || me.spectator;
    const talk = TALK.has(r.game);
    this.chatInput = h('input', { class: 'field', maxlength: 120, placeholder: '방 채팅', autocomplete: 'off', enterkeyhint: 'send', 'aria-label': '방 채팅' });
    this.chatForm = h(
      'form',
      { class: `g-chat-form ${talk ? '' : 'hidden'}`, onsubmit: (e) => {
        e.preventDefault();
        void this.send();
      } },
      this.chatInput,
      h('button', { type: 'submit', class: 'btn main sm' }, '보내기'),
    );
    this.el = h(
      'section',
      { class: `game g-${r.game} ${talk ? 'talk' : ''}` },
      h(
        'header',
        { class: 'g-head' },
        h('button', { type: 'button', class: 'icon-btn small', 'aria-label': '게임 나가기', onclick: () => this.leave(def.healing || watch) }, icon('close')),
        h('div', { class: 'g-name' }, h('strong', {}, def.name), h('small', {}, watch ? '관전' : r.members.some((m) => m.bot) ? '연습 모드 · 포인트 획득 없음' : store.pass?.acts.includes(`g:${def.id}`) ? '활동 인증 완료' : '참여하면 +1P')),
        this.time,
        talk ? null : h('button', { type: 'button', class: 'icon-btn small', 'aria-label': '방 채팅', onclick: () => this.toggleChat() }, icon('chat')),
      ),
      this.body,
      h('div', { class: 'g-chat' }, this.log, this.chatForm),
    );
    app.root.append(this.el);
    this.ui = build(app, store.view!, watch);
    if (this.ui) {
      this.body.append(this.ui.el);
      this.ui.view(store.view!);
    }
    this.unsubs.push(
      store.on('view', (v) => v && this.ui?.view(v)),
      store.on('gchat', (c) => this.chat(c)),
      store.on('room', () => this.drawResult()),
    );
    const vv = window.visualViewport;
    if (vv) {
      const fit = () => this.el.style.setProperty('--kb', `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`);
      vv.addEventListener('resize', fit);
      vv.addEventListener('scroll', fit);
      this.unsubs.push(() => (vv.removeEventListener('resize', fit), vv.removeEventListener('scroll', fit)));
    }
    this.timer = window.setInterval(() => this.clock(), 200);
    this.clock();
    this.drawResult();
  }

  private clock() {
    const v = this.app.store.view;
    const end = v && 'endsAt' in v ? v.endsAt : 0;
    const playing = this.app.store.room?.phase === 'playing';
    if (!end || !playing) return void (this.time.textContent = '');
    const s = Math.max(0, Math.ceil((end - this.app.store.serverNow()) / 1000));
    this.time.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    this.time.classList.toggle('hurry', s <= 10);
    if (s !== this.lastTick && s <= 5 && s > 0) sfx('ui.tap');
    this.lastTick = s;
  }

  private leave(free: boolean) {
    if (free || this.app.store.room?.phase === 'result') return void this.app.lv({ op: 'leave' });
    const s = this.app.sheet('게임에서 나갈까요?');
    s.body.append(h('p', {}, '나가면 이 판은 끝까지 하지 않은 것으로 처리돼요.'), h('div', { class: 'row' }, btn('계속하기', () => s.close(), 'main grow'), btn('나가기', () => (s.close(), void this.app.lv({ op: 'leave' })), 'warn')));
  }

  private toggleChat() {
    const on = this.chatForm.classList.toggle('hidden') === false;
    if (on) this.chatInput.focus();
  }
  private async send() {
    const t = this.chatInput.value.trim();
    if (!t) return;
    this.chatInput.value = '';
    if (!(await this.app.lv({ op: 'gchat', text: t }))) this.chatInput.value = t;
    if (!TALK.has(this.app.store.room?.game ?? '')) {
      this.chatForm.classList.add('hidden');
      this.chatInput.blur();
    }
  }
  private chat(c: GameChat) {
    const tag = c.ch === 'mafia' ? '마피아' : c.ch === 'dead' ? '탈락자' : '';
    const li = h('li', { class: `c-${c.ch}` }, tag ? h('em', {}, tag) : null, c.ch === 'sys' ? null : h('b', {}, c.nickname), c.text);
    this.log.append(li);
    while (this.log.children.length > 60) this.log.firstElementChild?.remove();
    this.log.scrollTop = this.log.scrollHeight;
    if (!TALK.has(this.app.store.room?.game ?? '')) setTimeout(() => li.remove(), 7000);
  }

  private drawResult() {
    const { store } = this.app;
    const r = store.room;
    if (!r || r.phase !== 'result' || !r.result) {
      this.result?.remove();
      this.result = null;
      return;
    }
    const first = !this.result;
    const host = r.hostId === store.selfId;
    const res = r.result;
    const mine = res.lines.find((l) => l.id === store.selfId);
    if (first && mine) sfx(mine.win ? 'win' : 'lose');
    const el = h(
      'div',
      { class: 'g-result' },
      h(
        'div',
        { class: 'g-result-in' },
        mine ? h('small', {}, mine.win ? 'STAGE CLEAR' : 'NICE PLAY') : null,
        h('h2', {}, res.title),
        h('p', { class: 'dim' }, res.sub),
        r.members.some((m) => m.bot) ? h('p', { class: 'dim' }, '연습 모드 · 포인트 획득 없음') : mine && store.pass?.acts.includes(`g:${r.game as GameId}`) ? h('p', { class: 'ok' }, '이 게임 활동 인증 완료') : null,
        h('ul', { class: 'lines' }, ...res.lines.map((l) => h('li', { class: l.win ? 'win' : '' }, h('span', { class: 'grow' }, l.name), h('span', { class: 'dim' }, l.text), l.win ? h('span', { class: 'tag gold' }, '승리') : null))),
        h(
          'div',
          { class: 'row' },
          btn('마을로', () => void this.app.lv({ op: 'leave' }), ''),
          host ? btn('한 번 더', () => void this.app.lv({ op: 'again' }), 'main grow') : h('span', { class: 'dim grow' }, '방장이 이어서 하면 대기실로 함께 가요.'),
        ),
      ),
    );
    // 마지막 장면을 잠깐 보여준 뒤 결과
    if (first) {
      el.classList.add('wait');
      setTimeout(() => el.classList.remove('wait'), 1600);
    }
    if (this.result) this.result.replaceWith(el);
    else this.el.append(el);
    this.result = el;
  }

  destroy() {
    clearInterval(this.timer);
    this.unsubs.forEach((u) => u());
    this.ui?.destroy();
    fill(this.body);
    this.el.remove();
  }
}
