/** 프로젝터 화면 (/screen) — 서버가 정한 화면을 그대로 보여줌. 숨은 위치·역할 같은 비밀 정보는 받지도 않음 */
import QRCode from 'qrcode';
import { GAME_BY_ID, workImg, type ScreenView, type Wish } from '../../shared/level';
import { WORLD } from '../../shared/map';
import { initSound } from './audio/Sound';
import { SoundDirector } from './audio/SoundDirector';
import { unlockButton } from './audio/SoundPanel';
import type { WorldScene } from './game/scenes/WorldScene';
import { Network } from './net/Network';
import { DrawShow } from './show/DrawShow';
import { EndingShow } from './show/EndingShow';
import { WorldStore } from './state/WorldStore';
import { fill, h, logo } from './ui/dom';
import { villageStill } from './ui/LoginScreen';
import { WorldOverlay } from './ui/WorldOverlay';
import './styles/screen.css';

const no3 = (n: number) => String(n).padStart(3, '0');
const FRONT: ScreenView[] = ['start', 'qa', 'vr', 'schedule'];

export async function joinUrl(): Promise<string> {
  const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
  try {
    const i = (await (await fetch('/api/info')).json()) as { publicUrl: string | null; lanUrls: string[] };
    return i.publicUrl ?? (local && i.lanUrls[0] ? i.lanUrls[0] : location.origin);
  } catch {
    return location.origin;
  }
}
export async function qrCanvas(text: string, size: number) {
  const c = h('canvas', { class: 'qr', role: 'img', 'aria-label': '접속 QR 코드' });
  await QRCode.toCanvas(c, text, { width: size, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#161c26ff', light: '#f4ecdcff' } });
  c.removeAttribute('style');
  return c;
}

export async function runScreen(root: HTMLElement, splash: HTMLElement) {
  const net = new Network();
  const store = new WorldStore();
  store.bind(net.socket);
  const engine = initSound('screen');
  new SoundDirector(store, true);

  const url = await joinUrl();
  const shown = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const worldEl = h('div', { class: 'game-root' });
  const front = h('div', { class: 'sc-front hidden' });
  const side = h('div', { class: 'sc-side hidden' });
  const online = h('b', {}, '0');
  const bar = h('footer', { class: 'sc-bar' }, logo(1), h('span', { class: 'sc-url' }, shown), h('span', { class: 'sc-on' }, '접속 ', online, '명'), await qrCanvas(url, 240));
  const note = h('div', { class: 'sc-notice hidden' });
  const off = h('div', { class: 'sc-off hidden' }, '서버와 다시 연결하고 있어요');
  const stage = h('div', { class: 'sc' }, worldEl, side, bar, front, note, off);
  root.append(stage);

  const load = async () => {
    const r = await net.spectate();
    if (!r.ok) return false;
    store.wishes = r.wishes;
    store.asks = r.asks;
    store.rooms = r.rooms;
    store.setWorld(r.world);
    store.setEvent(r.event);
    store.emit('rooms', r.rooms);
    return true;
  };
  await net.waitConnected(15000);
  await load();
  splash.remove();

  // ------------------------------------------------------------ 마을
  let scene: (() => WorldScene | null) | null = null;
  try {
    const mod = await import('./game/createGame');
    const overlay = new WorldOverlay(worldEl);
    const ref = mod.createGame(worldEl, {
      mode: 'screen', store, net, overlay,
      onReady: () => overlay.addZoneLabels(WORLD.zones),
    });
    scene = ref.scene;
  } catch (e) {
    console.error(e);
    const c = villageStill(24);
    c.className = 'sc-still';
    worldEl.append(c);
  }

  // ------------------------------------------------------------ 화면별 내용
  let wallTimer = 0;
  let wall: Wish[] = [];
  let wi = 0;
  const wallCard = () => {
    if (!wall.length) return;
    const box = side.querySelector('.sc-wall');
    if (!box) return;
    const w = wall[wi++ % wall.length];
    box.prepend(h('article', { class: Array.from(w.text).length > 50 ? 'long' : '' }, h('p', {}, w.text), h('span', {}, w.anon ? '익명의 플레이어' : w.nickname)));
    while (box.children.length > 5) box.lastElementChild!.remove();
  };
  const rooms = () => {
    const l = store.rooms.filter((r) => r.game !== ('expo' as never));
    fill(
      side,
      h('h2', {}, '지금 열린 게임 방'),
      l.length
        ? h('ul', { class: 'sc-rooms' }, ...l.slice(0, 9).map((r) => h('li', {}, h('b', {}, GAME_BY_ID[r.game]?.name ?? r.game), h('span', {}, r.title), h('em', { class: r.phase }, r.phase === 'playing' ? '게임 중' : r.phase === 'result' ? '결과' : r.locked ? '비공개 대기' : '대기 중'), h('i', {}, `${r.count}/${r.max}`))))
        : h('p', { class: 'sc-empty' }, '아직 열린 방이 없어요. 메뉴의 ‘게임 방’에서 첫 방을 만들어보세요.'),
      l.length > 9 ? h('p', { class: 'sc-empty' }, `외 ${l.length - 9}개 방`) : null,
    );
  };
  const start = async () => {
    fill(
      front,
      h('div', { class: 'sc-start' },
        h('div', {}, logo(5), h('p', { class: 'sc-lead' }, '한 학기의 끝, 새로운 스테이지의 시작.'), h('p', { class: 'sc-kick' }, 'THANK YOU, PLAYERS.'), h('p', { class: 'sc-sub' }, '2026-2 AR·VR미디어디자인전공 종강총회')),
        h('div', { class: 'sc-join' }, await qrCanvas(url, 900), h('strong', {}, shown), h('p', {}, 'QR을 찍고 패스 번호로 입장하세요'))),
    );
  };
  const qa = () => {
    const q = store.ev.qaLive;
    const next = [...store.asks].filter((a) => a.status === 'open' && !a.preset).sort((a, b) => b.likes - a.likes).slice(0, 3);
    fill(
      front,
      h('div', { class: 'sc-qa' },
        h('p', { class: 'sc-kick' }, '선배님, 질문 있어요!'),
        q ? h('h1', { class: Array.from(q.text).length > 45 ? 'long' : '' }, q.text) : h('h1', {}, '선배님께 궁금한 걸 보내주세요'),
        h('p', { class: 'sc-sub' }, q ? (q.preset ? '' : q.anon ? '익명의 플레이어' : q.nickname) : '메뉴 → 선배님 Q&A 에서 익명으로도 보낼 수 있어요'),
        next.length ? h('div', { class: 'sc-next' }, h('small', {}, '공감 많은 질문'), ...next.map((n) => h('p', {}, h('b', {}, String(n.likes)), n.text))) : null),
    );
  };
  const vr = () => {
    const v = store.ev.vr;
    const name = (id: string) => v.games.find((g) => g.id === id)?.name ?? id;
    const play = v.queue.filter((q) => q.status === 'play');
    const wait = v.queue.filter((q) => q.status === 'wait');
    const person = (q: { no: number; nickname: string; game: string }) => h('li', {}, h('b', {}, `No.${no3(q.no)}`), h('span', {}, q.nickname), h('em', {}, name(q.game)));
    fill(
      front,
      h('div', { class: 'sc-vr' }, h('h1', {}, 'VR ARCADE'),
        h('section', {}, h('h2', {}, '지금 플레이'), play.length ? h('ul', {}, ...play.map(person)) : h('p', { class: 'sc-empty' }, '지금 비어 있어요'), h('h2', {}, `다음 차례 ${wait.length}명`), wait.length ? h('ol', {}, ...wait.slice(0, 5).map(person)) : h('p', { class: 'sc-empty' }, '바로 할 수 있어요. VR 존으로 오세요!')),
        h('section', {}, h('h2', {}, '최고 기록'), v.top.length ? h('ol', {}, ...v.top.slice(0, 8).map((r, i) => h('li', {}, h('b', {}, String(i + 1)), h('span', {}, r.nickname), h('em', {}, name(r.game)), h('i', {}, (r.score ?? 0).toLocaleString())))) : h('p', { class: 'sc-empty' }, '아직 기록이 없어요'))),
    );
  };
  const schedule = () => {
    const now = new Date(store.serverNow()).toLocaleTimeString('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' });
    const rows = store.ev.schedule;
    let cur = -1;
    rows.forEach((r, i) => r.time && r.time <= now && (cur = i));
    fill(front, h('div', { class: 'sc-sched' }, h('h1', {}, '오늘의 스테이지'), h('ul', {}, ...rows.map((r, i) => h('li', { class: i === cur ? 'on' : i < cur ? 'past' : '' }, h('b', {}, r.time), h('span', {}, r.title))))));
  };

  let view: ScreenView | '' = '';
  const render = (force = false) => {
    const v = store.ev.screen;
    online.textContent = String(store.ev.online);
    if (v !== view || force) {
      view = v;
      stage.dataset.v = v;
      front.classList.toggle('hidden', !FRONT.includes(v));
      side.classList.toggle('hidden', v !== 'rooms' && v !== 'messages');
      clearInterval(wallTimer);
      const s = scene?.();
      if (s) s.focusOn(v === 'messages' ? [{ x: WORLD.spots.campfire.x, y: WORLD.spots.campfire.y }] : null);
      if (v === 'start') void start();
      if (v === 'messages') {
        wall = [...store.wishes].reverse();
        wi = 0;
        fill(side, h('h2', {}, '4학년 선배님들의 새로운 시작을 응원해주세요.'), h('div', { class: 'sc-wall' }), wall.length ? null : h('p', { class: 'sc-empty' }, '첫 번째 메시지를 기다리고 있어요. 위시 트리에서 남길 수 있어요.'));
        for (let i = 0; i < Math.min(4, wall.length); i++) wallCard();
        if (wall.length > 4) wallTimer = window.setInterval(wallCard, 4200);
      }
    }
    if (v === 'rooms') rooms();
    if (v === 'qa') qa();
    if (v === 'vr') vr();
    if (v === 'schedule') schedule();
  };
  store.on('event', () => render());
  store.on('rooms', () => view === 'rooms' && rooms());
  store.on('ask', () => view === 'qa' && qa());
  store.on('wish', (op, w) => {
    if (view !== 'messages') return;
    if (op === 'add') {
      wall.unshift(w);
      side.querySelector('.sc-empty')?.remove();
      wi = 0;
      wallCard();
      if (wall.length === 5) render(true);
    } else render(true);
  });
  store.on('count', (n) => (online.textContent = String(n)));
  setInterval(() => view === 'schedule' && schedule(), 20_000);

  let noteT = 0;
  store.on('notice', (t) => {
    fill(note, t);
    note.classList.remove('hidden');
    clearTimeout(noteT);
    noteT = window.setTimeout(() => note.classList.add('hidden'), 9000);
  });

  new DrawShow(stage, store, 'screen');
  new EndingShow(stage, store, 'screen');
  stage.append(unlockButton(engine), off);
  render();

  net.socket.on('disconnect', () => off.classList.remove('hidden'));
  net.socket.on('connect', async () => {
    if (await load()) off.classList.add('hidden');
    render(true);
  });
  // F: 전체 화면
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyF') void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  });
  void workImg;
}
