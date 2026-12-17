/** 참가자 화면: 접속 → 마을 ⇄ 게임·갤러리 → 추첨·엔딩 */
import type { JoinOk } from '../../shared/protocol';
import type { Work } from '../../shared/level';
import { initSound, sfx } from './audio/Sound';
import { SoundDirector } from './audio/SoundDirector';
import { Gallery, openWorks } from './expo/Gallery';
import { GameScreen } from './games/GameScreen';
import { InputController } from './game/InputController';
import type { WorldScene } from './game/scenes/WorldScene';
import { Network, Storage } from './net/Network';
import { openPhotoResult } from './photo';
import { WorldStore } from './state/WorldStore';
import { App } from './ui/App';
import { btn, h } from './ui/dom';
import { Hud } from './ui/Hud';
import { showLogin, showMessage, VillageBackdrop } from './ui/LoginScreen';
import { openPass, openTree } from './ui/menus';
import { openLobby } from './ui/rooms';
import { showRequest } from './ui/SocialMenu';
import { WorldOverlay } from './ui/WorldOverlay';
import { DrawShow } from './show/DrawShow';
import { EndingShow } from './show/EndingShow';

export async function runPlayer(root: HTMLElement, splash: HTMLElement, forceLite: boolean) {
  const net = new Network();
  const store = new WorldStore();
  store.bind(net.socket);
  initSound('player');
  const app = new App(root, store, net);

  let entered = false;
  let replaced = false;
  const connected = await net.waitConnected(8000);
  let res: JoinOk | null = null;
  let reason = connected ? '' : '서버 연결이 늦어지고 있어요. 잠시 뒤 입장 버튼을 눌러주세요.';
  if (connected && Storage.token) {
    const r = await net.resume(Storage.token);
    if (r.ok) res = r;
    else {
      // 서버가 다시 켜진 경우: 저장된 정보로 조용히 재입장
      const again = r.code === 'expired' && Storage.profile ? await net.join(Storage.profile) : r;
      if (again.ok) res = again;
      else {
        Storage.token = null;
        if (again.code !== 'expired') reason = again.reason;
      }
    }
  }
  splash.remove();
  // 정보를 적는 동안 마을 엔진을 미리 받아 둠
  const engine = forceLite ? null : import('./game/createGame').catch(() => null);
  if (!res) res = (await showLogin(root, net, reason)).res;

  Storage.token = res.token;
  store.entered(res);
  entered = true;

  // ------------------------------------------------------------ 마을
  let hud: Hud | null = null;
  let overlay: WorldOverlay | null = null;
  let gameRef: { game: Phaser.Game; scene: () => WorldScene | null } | null = null;
  let stage: HTMLElement | null = null;
  let input: InputController | null = null;
  let bg: VillageBackdrop | null = null;
  const director = new SoundDirector(store);
  const applyPrefs = () => Hud.applyPrefs(overlay, net);

  const hooks = {
    toggleLite: () => {
      const u = new URL(location.href);
      u.pathname = app.lite ? '/' : '/lite';
      location.href = u.toString();
    },
    leave: () => {
      const s = app.sheet('나갈까요?');
      s.body.append(h('p', {}, '기록은 패스에 남아 있어요. 같은 번호로 다시 들어오면 이어서 할 수 있어요.'), btn('나가기', () => {
        net.leave();
        Storage.token = null;
        setTimeout(() => location.reload(), 250);
      }, 'warn wide'));
    },
    photo: () => void worldPhoto(),
    openWorks: () => void openWorks(app),
    applyPrefs,
  };
  document.addEventListener('open-works', () => void openWorks(app));

  const startLite = () => {
    app.lite = true;
    bg = new VillageBackdrop(store.ev.wishes);
    stage = h('div', { class: 'game-root lite' }, bg.canvas);
    root.prepend(stage);
    hud = new Hud(app, null, hooks);
  };
  const startWorld = async () => {
    const mod = await engine;
    if (!mod) throw new Error('engine');
    stage = h('div', { class: 'game-root' });
    root.prepend(stage);
    overlay = new WorldOverlay(stage);
    input = new InputController();
    await new Promise<void>((ok, no) => {
      const t = setTimeout(() => no(new Error('timeout')), 20000);
      gameRef = mod.createGame(stage!, {
        mode: 'player',
        store,
        net,
        overlay: overlay!,
        input: input!,
        onZoneChange: (z) => {
          hud?.zone(z);
          director.setZone(z);
        },
        onInteract: (s) => hud?.interact(s),
        onPlaceTap: (p) => hud?.usePlace(p),
        onPlayerTap: (id) => hud?.openPlayer(id),
        onReady: () => {
          clearTimeout(t);
          ok();
        },
      });
    });
    hud = new Hud(app, input, hooks);
  };
  if (forceLite) startLite();
  else
    try {
      await startWorld();
    } catch (e) {
      // 마을 화면을 그릴 수 없는 기기에서도 메시지·Q&A·패스는 쓸 수 있게
      console.error(e);
      (stage as HTMLElement | null)?.remove();
      overlay = null;
      input = null;
      startLite();
      app.toast('이 기기에서는 간편 모드로 열었어요. 메시지·Q&A·패스·추첨은 그대로 쓸 수 있어요.', '', 6000);
    }
  applyPrefs();

  // ------------------------------------------------------------ 게임 · 갤러리 전환
  let play: GameScreen | Gallery | null = null;
  const sync = () => {
    const r = store.room;
    const inPlay = !!r && !!store.view && r.phase !== 'lobby';
    const same = play instanceof Gallery ? r?.game === 'expo' : play instanceof GameScreen ? play.roomId === r?.id && r?.game !== 'expo' : false;
    if (play && (!inPlay || !same)) {
      play.destroy();
      play = null;
    }
    if (inPlay && !play) {
      app.closeSheet();
      root.querySelector('.first-tip')?.remove();
      play = r!.game === 'expo' ? new Gallery(app) : new GameScreen(app);
      sfx('door');
    }
    hud?.setVisible(!play);
    if (input) input.enabled = !play;
    const g = gameRef?.game;
    if (g) play || ending.active ? g.loop.sleep() : g.loop.wake();
  };
  const ending = new EndingShow(root, store, 'player', () => sync());
  new DrawShow(root, store, 'player');
  store.on('room', (r, prev, why) => {
    if (why) app.toast(why);
    sync();
    // 게임이 끝나고 대기실로 돌아오면 방 창을 다시 열어 줌
    if (r && prev && r.id === prev.id && r.phase === 'lobby' && prev.phase !== 'lobby') setTimeout(() => openLobby(app), 200);
  });
  store.on('view', sync);
  sync();

  // ------------------------------------------------------------ 알림
  store.on('got', (g) => {
    const parts = [g.text, g.points ? `+${g.points}P` : '', g.coins ? `+${g.coins} 코인` : ''].filter(Boolean);
    app.toast(parts.join('  '), 'gain', 3400);
    if (g.quest) quest();
  });
  store.on('info', (t) => app.toast(t));
  store.on('chat', (m) => overlay?.bubble(m.from, m.text, 4500, m.ch === 'all' ? '' : m.ch));
  store.on('req', (r) => showRequest(root, r, (accept) => net.socket.emit('respond', { reqId: r.reqId, accept })));
  store.on('event', (e, p) => {
    if (e.qaLive && e.qaLive.id !== p.qaLive?.id && store.asks.some((q) => q.id === e.qaLive!.id)) app.toast('지금 답변 중인 질문이 바뀌었어요.');
    const q = e.vr.queue.find((x) => x.no === store.pass?.no);
    const was = p.vr.queue.find((x) => x.no === store.pass?.no);
    if (q?.status === 'play' && was?.status !== 'play') hud?.notice('VR 차례예요! 체험 부스로 와주세요.', 15000);
  });
  store.on('notice', (t) => play && app.toast(t, '', 7000));

  const quest = () => {
    const el = h(
      'div',
      { class: 'quest', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'quest-in' }, h('h2', {}, 'QUEST COMPLETE!'), h('h3', {}, 'LUCKY DRAW UNLOCKED'), h('p', {}, '경품 추첨 참여 자격을 획득했습니다.'), btn('내 패스 보기', () => (el.remove(), openPass(app)), 'main wide'), btn('계속 놀기', () => el.remove(), 'ghost wide')),
    );
    root.append(el);
  };

  // ------------------------------------------------------------ 사진
  const worldPhoto = async () => {
    const sc = gameRef?.scene();
    if (!sc || !stage) return app.toast('간편 모드에서는 사진을 찍을 수 없어요.');
    app.closeSheet();
    root.classList.add('photo-mode');
    let names = true;
    const ui = h(
      'div',
      { class: 'photo-ui' },
      h(
        'div',
        { class: 'row' },
        btn('닫기', () => close(), ''),
        btn('찰칵', async () => {
          sfx('shutter');
          const at = sc.selfOnScreen();
          const img = await sc.snapshot();
          const c = document.createElement('canvas');
          c.width = img.width;
          c.height = img.height;
          c.getContext('2d')!.drawImage(img, 0, 0);
          close();
          openPhotoResult(app, c, 'level', at);
        }, 'main big'),
        btn('이름표', () => ((names = !names), overlay?.setHidden({ names: !names, bubbles: true })), ''),
      ),
      h('div', { class: 'row' }, ...(['wave', 'v', 'jump', 'dance'] as const).map((p) => btn({ wave: '손 흔들기', v: '브이', jump: '점프', dance: '춤' }[p], () => net.socket.emit('pose', p as never), 'sm'))),
    );
    const close = () => {
      ui.remove();
      root.classList.remove('photo-mode');
      applyPrefs();
    };
    root.append(ui);
  };
  app.openPhoto = hooks.photo;

  // ------------------------------------------------------------ 연결
  let conn: HTMLElement | null = null;
  const setConn = (t: string | null) => {
    conn?.remove();
    conn = null;
    if (t) root.append((conn = h('div', { class: 'conn', role: 'status' }, t)));
  };
  let lostT = 0;
  net.socket.on('disconnect', (why) => {
    if (!entered || replaced || why === 'io client disconnect') return;
    clearTimeout(lostT);
    lostT = window.setTimeout(() => setConn('연결이 끊겼어요. 다시 연결하는 중…'), 700);
  });
  net.socket.on('connect', async () => {
    if (!entered || replaced) return;
    clearTimeout(lostT);
    let r = Storage.token ? await net.resume(Storage.token) : null;
    const restarted = !!r && !r.ok && r.code === 'expired';
    const had = store.pass;
    if (!r?.ok && Storage.profile) {
      const me = store.self;
      r = await net.join(Storage.profile, { pos: me ? { x: me.x, y: me.y } : undefined });
    }
    if (r?.ok) {
      Storage.token = r.token;
      setConn(null);
      store.entered(r);
      applyPrefs();
      sync();
      // 서버가 다시 켜졌을 때: 기록이 정말 남아 있는지 비교해 보고 안내
      if (restarted && had) {
        const kept = had.acts.every((a) => r!.ok && r!.pass.acts.includes(a));
        if (kept) app.toast('서버 연결이 복구되었습니다. 기존 활동 기록은 유지됩니다. 중단된 게임은 다시 시작해 주세요.', '', 7000);
        else app.toast('다시 연결됐지만 활동 기록 일부가 보이지 않아요. 운영진에게 알려주세요.', '', 9000);
      }
    } else {
      setConn(null);
      const m = showMessage(root, '다시 들어와 주세요', r && !r.ok ? r.reason : '연결을 되찾지 못했어요.', '새로고침', () => location.reload());
      m.style.zIndex = '99';
    }
  });
  net.socket.on('replaced', () => {
    replaced = true;
    setConn(null);
    const m = showMessage(root, '다른 화면에서 접속했어요', '같은 패스로 다른 탭이나 기기에서 들어갔어요.', '이 화면에서 계속하기', () => location.reload());
    m.style.zIndex = '99';
  });

  // ------------------------------------------------------------ 첫 안내
  void app.lv<{ works: Work[] }>({ op: 'works' }, true).then((r) => r && store.setWorks(r.works));
  try {
    if (!localStorage.getItem('level.help')) {
      localStorage.setItem('level.help', '1');
      const touch = navigator.maxTouchPoints > 0;
      const go = (fn: () => void) => () => (tip.remove(), fn());
      const tip = h(
        'div',
        { class: 'first-tip', role: 'dialog', 'aria-label': '처음 안내' },
        h('button', { type: 'button', class: 'tip-x', 'aria-label': '안내 닫기', onclick: () => tip.remove() }, '건너뛰기'),
        h(
          'ol',
          {},
          h('li', {}, app.lite ? '간편 모드예요. 오른쪽 위 메뉴에서 모두 할 수 있어요.' : touch ? '왼쪽 아래를 밀어서 걷고, 가까이 가면 오른쪽에 버튼이 나와요.' : 'WASD·방향키로 걷고, E 또는 Space로 상호작용해요.'),
          h('li', {}, '위쪽 ‘바로 놀기’를 누르면 같이 할 사람을 찾아줘요.'),
          h('li', {}, '게임과 교류로 3포인트를 모으면 경품 추첨에 참여해요.'),
        ),
        btn('바로 놀기', go(async () => void ((await app.lv({ op: 'quick' })) && openLobby(app))), 'main wide'),
        btn('소원·축하 남기기', go(() => void openTree(app)), 'wide'),
        btn('겨울 마을 둘러보기', go(() => {}), 'ghost wide'),
      );
      root.append(tip);
    }
  } catch {
    /* 안내는 없어도 됨 */
  }
}
