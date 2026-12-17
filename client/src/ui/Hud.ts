/** 마을 화면 위의 조작 UI — 화면을 가리지 않게 최소한만 */
import { foodDef } from '../../../shared/foods';
import { GAME_BY_ID, NEED_POINTS, PLAY_MODES, type GameId, type RoomSummary } from '../../../shared/level';
import { WORLD, type Place, type Zone } from '../../../shared/map';
import type { InputController } from '../game/InputController';
import type { InteractState } from '../game/scenes/WorldScene';
import { Storage } from '../net/Network';
import { App } from './App';
import { ChatBar } from './ChatBar';
import { btn, fill, h, icon } from './dom';
import { Joystick } from './Joystick';
import { openBag, openDraw, openFood, openInfo, openMenu, openPass, openQa, openSettings, openTree, openVr, passNo } from './menus';
import { openLobby, openRooms } from './rooms';
import { openEmoteMenu, openPlayerMenu } from './SocialMenu';

export interface HudHooks {
  toggleLite: () => void;
  leave: () => void;
  photo: () => void;
  openWorks: () => void;
  applyPrefs: () => void;
}

export class Hud {
  readonly el: HTMLElement;
  readonly chat: ChatBar;
  private joy: Joystick | null = null;
  private acts = h('div', { class: 'hud-acts' });
  private mid = h('div', { class: 'hud-mid' });
  private zoneEl: HTMLElement | null = null;
  /** 혼자 있는 사람도 한 번에 게임에 들어가게 */
  private quickBtn = h('button', { type: 'button', class: 'quick-chip hidden', onclick: async () => {
    if (await this.app.lv({ op: 'quick' })) openLobby(this.app);
  } }, '바로 놀기');
  private roomChip = h('button', { type: 'button', class: 'room-chip hidden', onclick: () => openLobby(this.app) });
  private passChip = h('button', { type: 'button', class: 'pass-chip', 'aria-label': '내 플레이어 패스', onclick: () => openPass(this.app) });
  /** 다음에 하면 좋은 것 한 줄 */
  private hint = h('button', { type: 'button', class: 'hud-hint hidden', onclick: () => openPass(this.app) });
  private hintT = 0;
  private bagBtn: HTMLButtonElement;
  private st: InteractState | null = null;
  private key = '';
  private unsubs: (() => void)[] = [];

  constructor(
    private app: App,
    private input: InputController | null,
    private hooks: HudHooks,
  ) {
    const { store, net } = app;
    this.bagBtn = h('button', { type: 'button', class: 'icon-btn badge-dot', 'aria-label': '가방', onclick: () => openBag(app) }, icon('bag'));
    this.chat = new ChatBar(store, net, (open) => {
      if (this.input) this.input.enabled = !open;
      this.el.classList.toggle('chatting', open);
    });
    this.mid.append(this.roomChip, this.quickBtn, this.hint);
    this.el = h(
      'div',
      { class: 'hud' },
      h('div', { class: 'hud-top' }, this.passChip, h('div', { class: 'hud-right' }, h('button', { type: 'button', class: 'icon-btn', 'aria-label': '메뉴', onclick: () => this.menu() }, icon('menu')))),
      this.mid,
      this.chat.mini,
      this.acts,
      h(
        'div',
        { class: 'hud-tools' },
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': '채팅', onclick: () => this.chat.open() }, icon('chat')),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': '표정과 동작', onclick: () => this.emotes() }, icon('smile')),
        this.bagBtn,
      ),
      this.chat.el,
    );
    if (input) {
      this.joy = new Joystick(input);
      if (!('ontouchstart' in window) && !navigator.maxTouchPoints) this.joy.el.classList.add('auto');
      this.el.prepend(this.joy.el);
    }
    app.root.append(this.el);
    this.unsubs.push(
      store.on('pass', () => this.drawPass()),
      store.on('got', (g) => g.points && this.gain(g.points)),
      store.on('room', () => this.drawRoom()),
      store.on('rooms', (l) => (this.drawRoom(), this.recruit(l))),
      store.on('notice', (t) => this.notice(t)),
      store.on('fireQ', (q) => this.fireCard(q)),
      store.on('patch', () => this.updateChat()),
      store.on('event', () => this.drawRoom()),
    );
    window.addEventListener('keydown', this.onKey);
    this.drawPass();
    this.drawRoom();
  }

  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || this.el.classList.contains('hidden')) return;
    if (e.code === 'Enter' && !this.app.sheetOpen) {
      e.preventDefault();
      this.chat.open();
    }
    if ((e.code === 'KeyE' || e.code === 'Space') && !this.app.sheetOpen) {
      e.preventDefault();
      (this.acts.lastElementChild as HTMLElement | null)?.click();
    }
  };

  private menu() {
    openMenu(this.app, {
      rooms: () => openRooms(this.app),
      settings: () => openSettings(this.app, this.hooks.applyPrefs),
      photo: this.app.lite ? undefined : this.hooks.photo,
      toggleLite: this.hooks.toggleLite,
      leave: this.hooks.leave,
    });
  }
  private emotes() {
    const { net } = this.app;
    this.app.track(openEmoteMenu(this.app.root, (e) => net.socket.emit('emote', e), (p) => net.socket.emit('pose', p)));
  }

  private drawPass() {
    const p = this.app.store.pass;
    if (!p) return;
    this.passChip.classList.toggle('done', p.eligible);
    fill(this.passChip, h('b', {}, passNo(p.no)), h('span', { class: 'pips', 'aria-label': `${p.points}포인트` }, ...Array.from({ length: NEED_POINTS }, (_, i) => h('i', { class: p.points > i ? 'on' : '' }))), h('span', { class: 'pass-p' }, `${p.points}/${NEED_POINTS}P`), h('span', { class: `pass-s ${p.social ? 'on' : ''}` }, p.eligible ? '추첨 OK' : p.social ? '교류 OK' : '교류'), h('span', { class: 'coin' }, String(p.coins)));
    const text = p.won ? '' : p.eligible ? '경품 추첨 자격 완료! 이제 자유롭게 즐기세요.' : !p.social && p.points > 0 ? '소원 트리 또는 작품 방명록에 메시지를 남겨보세요.' : '게임 한 판을 더 플레이해 보세요.';
    if (text !== this.hint.textContent) {
      this.hint.textContent = text;
      this.hint.classList.toggle('hidden', !text);
      clearTimeout(this.hintT);
      // 자격을 얻은 뒤에는 잠깐만 보여주고 더 권하지 않음
      if (p.eligible) this.hintT = window.setTimeout(() => this.hint.classList.add('hidden'), 9000);
    }
    const n = Object.values(p.inv).reduce((a, b) => a + (b ?? 0), 0);
    if (n) this.bagBtn.dataset.n = String(n);
    else delete this.bagBtn.dataset.n;
  }

  /** 포인트를 얻는 순간 패스가 반짝 */
  private gain(n: number) {
    const el = h('span', { class: 'gain-pop', 'aria-hidden': 'true' }, `+${n}P`, ...Array.from({ length: 8 }, (_, i) => h('i', { style: `--a:${i * 45}deg` })));
    this.passChip.append(el);
    this.passChip.classList.add('gain');
    setTimeout(() => (el.remove(), this.passChip.classList.remove('gain')), 1500);
  }

  private drawRoom() {
    const r = this.app.store.room;
    const on = !!r && r.game !== 'expo' && r.phase === 'lobby';
    this.roomChip.classList.toggle('hidden', !on);
    const { ev } = this.app.store;
    this.quickBtn.classList.toggle('hidden', !!r || ev.roomsLocked || !PLAY_MODES.includes(ev.mode));
    if (on) fill(this.roomChip, h('em', {}, GAME_BY_ID[r.game as GameId].name), `${r.members.filter((m) => !m.spectator).length}/${r.max}명 대기 중`);
  }

  /** 새로 열린 방 알림: 같은 방은 한 번만, 너무 자주 뜨지 않게 */
  private known: Set<number> | null = null;
  private callAt = 0;
  private callEl: HTMLElement | null = null;
  private recruit(l: RoomSummary[]) {
    const open = l.filter((r) => r.phase === 'lobby' && !r.locked && r.count < r.max);
    const first = !this.known;
    const known = (this.known ??= new Set());
    const fresh = open.filter((r) => !known.has(r.id));
    for (const r of fresh) known.add(r.id);
    if (this.callEl && !open.some((r) => String(r.id) === this.callEl!.dataset.id)) this.callEl.remove();
    const r = fresh.at(-1);
    if (first || !r || this.app.store.room || Date.now() - this.callAt < 8000) return;
    this.callAt = Date.now();
    this.callEl?.remove();
    const el = h(
      'div',
      { class: 'call-card', role: 'status' },
      h('div', {}, h('b', {}, GAME_BY_ID[r.game].name), h('small', {}, `${r.members[0] ?? ''}님이 같이 할 사람을 찾아요`)),
      btn('참가', async () => {
        el.remove();
        if (await this.app.lv({ op: 'join', room: r.id })) openLobby(this.app);
      }, 'sm main'),
    );
    el.dataset.id = String(r.id);
    this.callEl = el;
    this.mid.append(el);
    setTimeout(() => el.remove(), 12_000);
  }

  /** 모닥불 질문 카드 (뽑은 사람과 둘러앉은 사람 모두에게) */
  private fireEl: HTMLElement | null = null;
  private fireCard(q: string) {
    this.fireEl?.remove();
    const el = h(
      'div',
      { class: 'fire-card', role: 'status' },
      h('small', {}, '모닥불 질문'),
      h('p', {}, q),
      h('div', { class: 'row' }, btn('닫기', () => el.remove(), 'sm ghost'), btn('대답하기', () => (el.remove(), this.chat.open()), 'sm main')),
    );
    this.fireEl = el;
    this.mid.append(el);
    setTimeout(() => el.remove(), 20_000);
  }
  private fireBusy = false;
  private async drawFireQ() {
    if (this.fireBusy) return;
    this.fireBusy = true;
    const r = await this.app.net.req('fireQuestion', { next: true });
    this.fireBusy = false;
    if ('question' in r && r.question) this.fireCard(r.question);
    else this.app.toast('모닥불에 조금 더 가까이 가주세요.');
  }

  notice(text: string, ms = 8000) {
    const n = h('div', { class: 'notice', role: 'alert' }, text);
    this.mid.append(n);
    setTimeout(() => n.remove(), ms);
  }

  zone(z: Zone | null) {
    this.zoneEl?.remove();
    this.zoneEl = null;
    if (!z) return;
    this.zoneEl = h('div', { class: 'zone-chip' }, z.name);
    this.mid.append(this.zoneEl);
    const el = this.zoneEl;
    setTimeout(() => el.remove(), 3500);
  }

  usePlace(p: Place) {
    const a = this.app;
    switch (p.action) {
      case 'expo':
        return void a.lv({ op: 'expoEnter' });
      case 'room':
        return openRooms(a, p.game);
      case 'board':
        return openRooms(a, 'board');
      case 'food':
        return openFood(a);
      case 'tree':
        return void openTree(a);
      case 'qa':
        return void openQa(a);
      case 'vr':
        return openVr(a);
      case 'draw':
        return openDraw(a);
      case 'info':
        return openInfo(a);
      case 'photo':
        return this.hooks.photo();
    }
  }

  interact(s: InteractState) {
    this.st = s;
    this.updateChat();
    const a = this.app;
    const act = (req: Parameters<typeof a.net.act>[0]) => async () => {
      const r = await a.net.act(req);
      if (!r.ok) a.toast(r.reason);
    };
    const list: [string, string, () => void, string][] = [];
    if (!s.frozen) {
      if (s.following !== null) list.push(['unf', '따라가기 그만', () => a.net.socket.emit('unfollow'), '']);
      if (s.seated) {
        if (s.inFire) list.push(['fq', '모닥불 질문 뽑기', () => void this.drawFireQ(), '']);
        list.push(['up', '일어나기', act({ t: 'stand' }), '']);
        if (s.seated.kind === 'table') {
          if (s.food && !s.tableFood) list.push(['pl', '테이블에 놓기', () => void a.lv({ op: 'place' }), '']);
          if (!s.food && s.tableFood) list.push(['tk', `${foodDef(s.tableFood)!.name} 집기`, () => void a.lv({ op: 'take', seat: s.seated!.id }), 'main']);
        }
        if (s.food) list.push(['eat', foodDef(s.food)!.id === 'cocoa' ? '마시기' : '먹기', act({ t: 'eat' }), 'main']);
      } else {
        if (s.player) list.push([`p${s.player.id}`, `${s.player.name} 님`, () => this.openPlayer(s.player!.id), '']);
        if (s.tableFull) list.push(['full', '자리가 찼어요', () => a.toast('다른 테이블을 이용해주세요.'), '']);
        if (s.seat) list.push([`s${s.seat.id}`, '앉기', act({ t: 'sit', seat: s.seat.id }), '']);
        if (s.food) list.push(['eat', foodDef(s.food)!.id === 'cocoa' ? '마시기' : '먹기', act({ t: 'eat' }), s.place ? '' : 'main']);
        if (s.inFire && !s.place) list.push(['fq', '모닥불 질문 뽑기', () => void this.drawFireQ(), s.seat ? '' : 'main']);
        if (s.place) list.push([`pl${s.place.id}`, s.place.button, () => this.usePlace(s.place!), 'main']);
      }
    }
    const shown = list.slice(-4);
    const key = shown.map((l) => l[0] + l[1] + l[3]).join('|');
    // 같은 버튼이면 다시 만들지 않음 (누르는 도중 바뀌면 터치가 씹힘)
    if (key === this.key) return;
    this.key = key;
    fill(this.acts, ...shown.map((l) => btn(l[1], l[2], l[3])));
  }

  openPlayer(id: number) {
    const a = this.app;
    const t = a.store.players.get(id)?.info;
    const me = a.store.self;
    if (!t || !me || t.game) return;
    a.closeSheet();
    a.track(
      openPlayerMenu(
        a.root,
        t,
        Math.hypot(t.x - me.x, t.y - me.y),
        async (kind) => {
          const r = await a.net.req('interact', { kind, target: id });
          return r.ok ? null : r.reason;
        },
        () => openBag(a, { id, name: t.nickname }),
      ),
    );
  }

  private updateChat() {
    const { store } = this.app;
    const s = this.st;
    const me = store.self;
    if (!s || !me) return;
    const fire = WORLD.spots.campfire;
    let fireCount = 0;
    for (const e of store.players.values()) if (!e.info.game && Math.hypot(e.info.x - fire.x, e.info.y - fire.y) <= fire.r) fireCount++;
    let bench: string | null = null;
    let table: number | null = null;
    if (me.seat) {
      const g = me.seat.replace(/-\d$/, '');
      const mates = [...store.players.values()].filter((e) => e.info.seat?.startsWith(`${g}-`));
      if (g.startsWith('bench')) bench = mates.find((e) => e.info.id !== me.id)?.info.nickname ?? null;
      if (g.startsWith('table')) table = mates.length;
    }
    this.chat.setState({ fire: s.inFire, fireCount, bench, table });
  }

  setVisible(v: boolean) {
    this.el.classList.toggle('hidden', !v);
    if (!v) this.chat.close();
  }

  static applyPrefs(overlay: { setHidden(o: { names: boolean; bubbles: boolean }): void } | null, net: App['net']) {
    const p = Storage.prefs;
    overlay?.setHidden({ names: p.hideNames, bubbles: false });
    net.socket.emit('setPref', { noPrank: p.noPrank });
  }

  destroy() {
    window.removeEventListener('keydown', this.onKey);
    this.unsubs.forEach((u) => u());
    this.joy?.destroy();
    this.el.remove();
  }
}
