/** 게임 방: 목록 · 만들기 · 대기실 */
import { GAME_BY_ID, GAME_GROUPS, PLAY_MODES, type GameId, type RoomSummary, type RoomView } from '../../../shared/level';
import { gradeLabel } from '../../../shared/foods';
import { App, whileOpen } from './App';
import { CharacterPreview } from './CharacterPreview';
import { btn, fill, h } from './dom';

const count = (g: { min: number; max: number }) => (g.min === g.max ? `${g.max}명` : `${g.min}~${g.max}명`);

/** 혼자서 바로: 비공개 방을 만들고 봇을 채워 시작 */
const practice = (app: App, game: GameId, opts = {}) => app.lv({ op: 'practice', game, opts });

/** 묶음 순서대로 */
const ORDERED = GAME_GROUPS.flatMap((g) => g.games.map((id) => GAME_BY_ID[id]));
const canJoin = (r: RoomSummary) => !r.locked && r.count < r.max && (r.phase === 'lobby' || GAME_BY_ID[r.game].healing);

export function openRooms(app: App, only?: GameId | 'board') {
  const { store } = app;
  if (store.room && store.room.game !== 'expo' && store.room.phase === 'lobby') return openLobby(app);
  let filter: GameId | 'all' | 'board' = only ?? 'all';
  const g = only && only !== 'board' ? GAME_BY_ID[only] : null;
  const s = app.sheet(g ? g.name : only === 'board' ? '보드게임 룸' : '게임 방', g ? `${count(g)} · ${g.time}` : only === 'board' ? '라이어 게임 · 오목' : '들어가거나 새로 만들어요');
  const body = h('div', {});
  const head = h('div', {});
  const match = (r: RoomSummary) => filter === 'all' || (filter === 'board' ? r.game === 'liar' || r.game === 'omok' : r.game === filter);
  const draw = () => {
    const l = store.rooms.filter(match).sort((a, b) => (a.phase === 'lobby' ? 0 : 1) - (b.phase === 'lobby' ? 0 : 1) || a.id - b.id);
    const closed = !PLAY_MODES.includes(store.ev.mode) || store.ev.roomsLocked;
    fill(
      body,
      closed ? h('div', { class: 'state-box' }, '지금은 공식 행사 시간이라 새 게임을 시작할 수 없어요.') : null,
      filter === 'all' && l.some((r) => r.phase === 'lobby') ? h('h3', { class: 'sub' }, '지금 사람을 기다리는 방') : null,
      ...(filter === 'all'
        ? [ul(l.filter((r) => r.phase === 'lobby')), ...groups(closed), l.some((r) => r.phase !== 'lobby') ? h('h3', { class: 'sub' }, '게임 중인 방') : null, ul(l.filter((r) => r.phase !== 'lobby'))]
        : [l.length ? ul(l) : h('p', { class: 'empty' }, '열린 방이 없어요. 첫 방을 만들어 보세요.')]),
      h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { type: 'button', class: 'btn main grow', disabled: closed, onclick: () => openCreate(app, only === 'board' ? 'liar' : filter !== 'all' && filter !== 'board' ? filter : undefined) }, '방 만들기')),
      store.ev.bots && !closed && filter !== 'all' && filter !== 'board'
        ? h('div', { class: 'row' }, btn('혼자 연습하기 (봇과 바로 시작)', async () => void ((await practice(app, filter as GameId)) && s.close()), 'wide'))
        : null,
    );
  };
  const ul = (l: RoomSummary[]) => (l.length ? h('ul', { class: 'lines room-list' }, ...l.map((r) => row(r))) : null);
  /** 전체 탭: 게임 종류별로 지금 상태와 바로 들어가기 */
  const groups = (closed: boolean) =>
    GAME_GROUPS.map((gr) =>
      h(
        'section',
        { class: 'game-group' },
        h('h3', { class: 'sub' }, gr.name, h('small', {}, gr.desc)),
        h(
          'ul',
          { class: 'lines room-list' },
          ...gr.games.map((id) => {
            const d = GAME_BY_ID[id];
            const rs = store.rooms.filter((r) => r.game === id);
            const n = rs.reduce((a, r) => a + r.count, 0);
            const open = rs.filter(canJoin).sort((a, b) => b.count - a.count)[0];
            const off = closed || store.ev.closedGames.includes(id);
            return h(
              'li',
              {},
              h('div', { class: 'grow' }, h('strong', {}, d.name), h('small', {}, `${count(d)} · ${d.time}${n ? ` · 지금 ${n}명` : ''}`)),
              open ? h('span', { class: 'tag wait' }, '입장 가능') : null,
              open ? btn('입장', () => void join(open), 'sm main') : h('button', { type: 'button', class: 'btn sm', disabled: off, onclick: () => openCreate(app, id) }, off ? '마감' : '새로 열기'),
            );
          }),
        ),
      ),
    );
  const row = (r: RoomSummary) => {
    const d = GAME_BY_ID[r.game];
    const joinable = canJoin(r);
    return h(
      'li',
      {},
      h('div', { class: 'grow' }, h('strong', {}, r.title), h('small', {}, `${d.name} · ${r.members.slice(0, 4).join(', ')}${r.members.length > 4 ? ` 외 ${r.members.length - 4}명` : ''}`)),
      h('div', { style: 'text-align:right' }, h('span', { class: `tag ${r.phase === 'lobby' ? 'wait' : 'play'}` }, r.phase === 'lobby' ? '대기 중' : d.healing ? '진행 중 · 입장 가능' : '게임 중'), h('div', { class: 'px dim' }, `${r.count}/${r.max}${r.locked ? ' · 비공개' : ''}`)),
      joinable
        ? btn('입장', () => void join(r), 'sm main')
        : r.locked && r.phase === 'lobby'
          ? btn('코드', () => askCode(r), 'sm')
          : btn('관전', () => void join(r, undefined, true), 'sm'),
    );
  };
  const join = async (r: RoomSummary, code?: string, spectate = false) => {
    if (await app.lv({ op: 'join', room: r.id, code, spectate })) s.close();
  };
  const askCode = (r: RoomSummary) => {
    const i = h('input', { class: 'field', maxlength: 6, inputmode: 'numeric', placeholder: '입장 코드', 'aria-label': '입장 코드' });
    fill(head, h('form', { class: 'row', onsubmit: (e) => (e.preventDefault(), void join(r, i.value.trim())) }, i, h('button', { class: 'btn main', type: 'submit' }, '입장')));
    i.focus();
  };
  if (!only) {
    const tabs = h('div', { class: 'tabs' });
    const dt = () => fill(tabs, ...[{ id: 'all' as const, name: '전체' }, ...ORDERED].map((x) => h('button', { type: 'button', class: filter === x.id ? 'on' : '', onclick: () => ((filter = x.id), dt(), draw()) }, x.name)));
    dt();
    s.body.append(tabs);
  }
  if (g) s.body.append(h('ul', { class: 'how' }, ...g.how.map((x) => h('li', {}, x))));
  s.body.append(head, body);
  draw();
  whileOpen(s, [store.on('rooms', draw), store.on('event', (a, b) => (a.mode !== b.mode || a.roomsLocked !== b.roomsLocked || a.closedGames.length !== b.closedGames.length) && draw())]);
}

export function openCreate(app: App, preset?: GameId) {
  const s = app.sheet('방 만들기');
  let game: GameId = preset ?? 'territory';
  let max = GAME_BY_ID[game].max;
  const title = h('input', { class: 'field', maxlength: 20, placeholder: `${app.store.pass?.nickname ?? ''}의 방`, 'aria-label': '방 제목' });
  const priv = h('input', { type: 'checkbox' });
  const pick = h('div', { class: 'game-pick' });
  const opt = h('div', {});
  let dig: 'search' | 'sort' = 'search';
  const draw = () => {
    const d = GAME_BY_ID[game];
    fill(pick, ...ORDERED.map((g) => h('button', { type: 'button', class: g.id === game ? 'on' : '', onclick: () => ((game = g.id), (max = g.max), draw()) }, h('b', {}, g.name), h('span', {}, `${count(g)} · ${g.time}`))));
    fill(
      opt,
      h('p', { class: 'dim' }, d.desc),
      d.min !== d.max
        ? h('div', { class: 'row between' }, h('span', {}, '최대 인원'), h('div', { class: 'row' }, btn('−', () => ((max = Math.max(d.min, max - 1)), draw()), 'sm'), h('b', { class: 'px' }, `${max}명`), btn('+', () => ((max = Math.min(d.max, max + 1)), draw()), 'sm')))
        : null,
      game === 'dig' ? h('div', { class: 'row' }, ...(['search', 'sort'] as const).map((m) => btn(m === 'search' ? '보석 찾기' : '정리하기', () => ((dig = m), draw()), dig === m ? 'main sm' : 'sm'))) : null,
    );
  };
  draw();
  const go = btn('만들기', async () => {
    go.disabled = true;
    const r = await app.lv({ op: 'create', game, title: title.value, max, priv: priv.checked, opts: game === 'dig' ? { dig } : {} });
    go.disabled = false;
    if (r) {
      s.close();
      setTimeout(() => app.store.room?.phase === 'lobby' && openLobby(app), 60);
    }
  }, 'main wide');
  const solo = btn('혼자 연습하기 (봇과 바로 시작)', async () => void ((await practice(app, game, game === 'dig' ? { dig } : {})) && s.close()), 'wide');
  s.body.append(...(preset ? [] : [pick]), title, opt, h('label', { class: 'check' }, priv, '비공개 (코드를 아는 사람만)'), go, ...(app.store.ev.bots ? [solo, h('p', { class: 'dim' }, '봇이 낀 판은 연습이라 포인트와 코인은 없어요.')] : []));
}

export function openLobby(app: App) {
  const { store } = app;
  const r0 = store.room;
  if (!r0 || r0.game === 'expo') return;
  const s = app.sheet(r0.title, GAME_BY_ID[r0.game].name);
  const prev = new Map<number, CharacterPreview>();
  const autoText = (r: RoomView) => (r.autoAt ? `${Math.max(0, Math.ceil((r.autoAt - store.serverNow()) / 1000))}초 뒤 자동으로 시작해요` : `${GAME_BY_ID[r.game as GameId].min}명이 모이면 자동으로 시작해요`);
  const draw = () => {
    const r = store.room;
    if (!r || r.id !== r0.id || r.phase !== 'lobby') return void s.close();
    const d = GAME_BY_ID[r.game as GameId];
    const host = r.hostId === store.selfId;
    const me = r.members.find((m) => m.id === store.selfId);
    const ps = r.members.filter((m) => !m.spectator);
    const waiting = ps.filter((m) => !m.ready && m.id !== r.hostId);
    const short = ps.length < d.min;
    fill(
      s.body,
      r.code ? h('div', { class: 'code-box' }, '입장 코드', h('b', {}, r.code)) : null,
      h('div', { class: 'row between' }, h('span', { class: 'px' }, `${ps.length} / ${r.max}명`), h('span', { class: 'px dim' }, d.min > 1 ? `${d.min}명부터 시작` : '혼자서도 시작 가능')),
      h('div', { class: 'member-grid' }, ...r.members.map((m) => member(r, m, host))),
      hostOpts(r, host),
      r.autoAt !== undefined ? h('p', { class: 'auto-start', role: 'status' }, autoText(r)) : host ? null : h('p', { class: 'auto-start' }, '방장이 시작 버튼을 누르면 게임이 열려요.'),
      botRow(r, host),
      h('details', {}, h('summary', { class: 'sub' }, '게임 방법'), h('ul', { class: 'how' }, ...d.how.map((x) => h('li', {}, x)))),
      h(
        'div',
        { class: 'row' },
        btn('나가기', async () => ((await app.lv({ op: 'leave' })), s.close()), ''),
        btn('다른 게임', async () => {
          await app.lv({ op: 'leave' });
          openRooms(app);
        }, ''),
        host
          ? h('button', { type: 'button', class: 'btn main grow', disabled: short, onclick: () => void app.lv({ op: 'start' }) }, short ? `${d.min - ps.length}명 더 필요해요` : waiting.length ? `시작 (준비 안 됨 ${waiting.length}명)` : '게임 시작')
          : me && !me.spectator
            ? btn(me.ready ? '준비 취소' : '준비', () => void app.lv({ op: 'ready', v: !me.ready }), me.ready ? 'grow' : 'main grow')
            : h('span', { class: 'dim' }, '관전 중'),
      ),
      h('p', { class: 'dim' }, '이 창을 닫아도 방에 남아 있어요. 기다리는 동안 마을을 돌아다녀도 돼요.'),
    );
  };
  const member = (r: RoomView, m: RoomView['members'][number], host: boolean) => {
    let p = prev.get(m.id);
    if (!p) prev.set(m.id, (p = new CharacterPreview(m.look, 2, 'idle')));
    const mine = m.id === store.selfId;
    const el = h(
      host && !mine ? 'button' : 'div',
      { class: `member ${m.ready || m.id === r.hostId ? 'ready' : ''} ${m.away ? 'away' : ''}` },
      p.canvas,
      h('span', {}, m.nickname),
      h('span', { class: `tag ${m.id === r.hostId ? 'gold' : m.ready ? 'wait' : ''}` }, m.bot ? '봇' : m.spectator ? '관전' : m.id === r.hostId ? '방장' : m.away ? '연결 끊김' : m.ready ? '준비' : gradeLabel(m.grade, m.gradeText)),
    );
    if (host && !mine)
      el.addEventListener('click', () => {
        fill(el, h('span', {}, m.nickname), m.bot ? null : btn('방장 넘기기', () => void app.lv({ op: 'host', to: m.id }), 'sm'), btn('내보내기', () => void app.lv({ op: 'kick', id: m.id }), 'sm warn'));
      }, { once: true });
    return el;
  };
  const botRow = (r: RoomView, host: boolean) => {
    const n = r.members.filter((m) => m.bot).length;
    if (!n && (!host || !store.ev.bots)) return null;
    return h(
      'div',
      {},
      host
        ? h('div', { class: 'row between' }, h('span', {}, '연습 봇'), h('div', { class: 'row' }, btn('−', () => void app.lv({ op: 'bots', n: n - 1 }), 'sm'), h('b', { class: 'px' }, `${n}명`), btn('+', () => void app.lv({ op: 'bots', n: n + 1 }), 'sm')))
        : null,
      n ? h('div', { class: 'state-box practice' }, h('b', {}, '연습 모드 · 포인트 획득 없음'), h('br'), '봇을 모두 빼거나 사람이 자리를 채우면 포인트를 받을 수 있어요.') : null,
    );
  };
  const hostOpts = (r: RoomView, host: boolean) => {
    if (r.game === 'hide') {
      const v = r.opts.seekers ?? 0;
      return h('div', { class: 'row between' }, h('span', {}, '술래 수'), host ? h('div', { class: 'row' }, ...[0, 1, 2, 3].map((n) => btn(n ? `${n}명` : '자동', () => void app.lv({ op: 'opts', opts: { ...r.opts, seekers: n } }), v === n ? 'sm main' : 'sm'))) : h('span', { class: 'px' }, v ? `${v}명` : '자동'));
    }
    if (r.game === 'dig') {
      const v = r.opts.dig ?? 'search';
      return h('div', { class: 'row between' }, h('span', {}, '놀이 방식'), host ? h('div', { class: 'row' }, ...(['search', 'sort'] as const).map((n) => btn(n === 'search' ? '보석 찾기' : '정리하기', () => void app.lv({ op: 'opts', opts: { ...r.opts, dig: n } }), v === n ? 'sm main' : 'sm'))) : h('span', { class: 'px' }, v === 'search' ? '보석 찾기' : '정리하기'));
    }
    return null;
  };
  draw();
  const auto = setInterval(() => {
    const el = s.body.querySelector('.auto-start');
    if (el && store.room) el.textContent = autoText(store.room);
  }, 500);
  whileOpen(s, [store.on('room', draw), () => clearInterval(auto), () => prev.forEach((p) => p.destroy())]);
}
