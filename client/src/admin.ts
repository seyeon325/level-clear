/** 운영자 화면 (/admin) — 모든 조작은 서버가 로그인 토큰을 확인한 뒤 처리 */
import {
  GAMES,
  ACTIVITY_IDS, ACTIVITY_NAME, BASE_ITEMS, ENDING_NAME, ENDING_ORDER, GAME_BY_ID, ITEM_INFO, MODE_NAME, MODES, NOTE_KIND, PRIZES, SCREEN_NAME, SCREEN_VIEWS, workImg, workSceneMs, wishMs, ENDING_MS,
  type AdminInfo, type AdminPass, type AdmReq, type ItemId, type Mode, type ScreenView,
} from '../../shared/level';
import { gradeLabel } from '../../shared/foods';
import { Network } from './net/Network';
import { EndingShow } from './show/EndingShow';
import { WorldStore } from './state/WorldStore';
import { joinUrl, qrCanvas } from './screen';
import { fill, h } from './ui/dom';
import './styles/screen.css';

const TOKEN = 'level.admin.v1';
const BACKUP = 'level.admin.backup';
const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const put = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
    return true;
  } catch {
    return false;
  }
};
const hm = (t: number) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
const TABS = ['진행', '플레이어', '게임 방', '소원 트리', 'Q&A', 'VR', '럭키 드로우', '졸업전시', '엔딩', '자료'] as const;
type Tab = (typeof TABS)[number];
interface SavedBackup {
  at: number;
  n: number;
  body: string;
}

/** 자유 활동 시간대별 추천 문구 */
const TIPS: [string, string][] = [
  ['17:30', '자유 활동 시작! 위쪽 ‘바로 놀기’로 타일 점령전이나 피구부터 해보세요.'],
  ['17:37', '숨바꼭질, 마피아, 라이어 게임을 할 차례! 게임 방에서 골라보세요.'],
  ['17:45', '잠깐 쉬어가요. 눈 치우기, 발굴 작업실, 애프터 갤러리, 푸드코트가 열려 있어요.'],
  ['17:53', '왼쪽 위 패스를 눌러보세요. 3포인트와 교류 활동 한 번이면 추첨에 들어가요.'],
  ['18:00', '마지막 게임 시간이에요. 하던 판을 마무리해주세요. VR도 곧 마감해요.'],
  ['18:05', '추첨 자격을 확인합니다. 안 된 활동이 있으면 지금 운영진에게 알려주세요.'],
];

export async function runAdmin(root: HTMLElement, splash: HTMLElement) {
  const net = new Network();
  const store = new WorldStore();
  store.bind(net.socket);
  await net.waitConnected(15000);
  splash.remove();

  let token = get(TOKEN) ?? '';
  const auth = async () => !!token && (await net.req('adminAuth', { token })).ok;
  const login = () =>
    new Promise<void>((done) => {
      const pw = h('input', { class: 'field', type: 'password', autocomplete: 'current-password', placeholder: '운영자 비밀번호', 'aria-label': '운영자 비밀번호' });
      const err = h('p', { class: 'err' });
      const form = h('form', { class: 'ad-log', onsubmit: async (e) => {
        e.preventDefault();
        err.textContent = '';
        try {
          const r = (await (await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw.value }) })).json()) as { ok: boolean; token: string; reason?: string };
          if (!r.ok) return void (err.textContent = r.reason ?? '로그인하지 못했어요.');
          token = r.token;
          put(TOKEN, token);
          if (!(await auth())) return void (err.textContent = '서버에 다시 연결하고 있어요. 한 번 더 눌러주세요.');
          form.remove();
          done();
        } catch {
          err.textContent = '서버에 연결하지 못했어요.';
        }
      } }, h('h2', { class: 'sheet-title' }, 'LEVEL CLEAR! 운영'), pw, h('button', { class: 'btn main', type: 'submit' }, '로그인'), err);
      root.append(form);
      pw.focus();
    });
  if (!(await auth())) await login();

  // ------------------------------------------------------------ 공통
  let info!: AdminInfo;
  let tab: Tab = (TABS as readonly string[]).includes(decodeURIComponent(location.hash.slice(1))) ? (decodeURIComponent(location.hash.slice(1)) as Tab) : '진행';
  const top = h('header', { class: 'ad-top' });
  const warn = h('div', { class: 'ad-warn hidden' });
  const nav = h('nav', { class: 'ad-nav' });
  const body = h('main', { class: 'ad-body' });
  const page = h('div', { class: 'ad' }, top, nav, body);
  root.append(page, warn);
  page.prepend(warn);

  let msgT = 0;
  const say = (t: string, bad = false) => {
    document.querySelector('.ad-msg')?.remove();
    const m = h('div', { class: `ad-msg ${bad ? 'bad' : ''}`, role: 'status' }, t);
    root.append(m);
    clearTimeout(msgT);
    msgT = window.setTimeout(() => m.remove(), bad ? 6000 : 2200);
  };
  const run = async (req: AdmReq, done?: string) => {
    const r = await net.adm(req);
    if (!r.ok) {
      if (/로그인/.test(r.reason)) location.reload();
      say(r.reason, true);
    } else if (done) say(done);
    await refresh(true);
    return r.ok;
  };
  const b = (label: string, fn: () => unknown, cls = '', attrs: Record<string, string | boolean> = {}) => h('button', { type: 'button', class: `btn ${cls}`, onclick: () => void fn(), ...attrs }, label);
  const inp = (a: Record<string, string | boolean>) => h('input', { class: 'field', ...a });
  const ask = (t: string) => window.confirm(t);
  const table = (heads: string[], rows: HTMLElement[], empty: string) => (rows.length ? h('div', { class: 'ad-scroll' }, h('table', { class: 'ad-tb' }, h('thead', {}, h('tr', {}, ...heads.map((x) => h('th', {}, x)))), h('tbody', {}, ...rows))) : h('p', { class: 'dim' }, empty));
  const tr = (cls: string, ...cells: (Node | string | null)[]) => h('tr', { class: cls }, ...cells.map((c) => (c instanceof HTMLTableCellElement ? c : h('td', {}, c))));
  const tx = (...c: (Node | string | null)[]) => h('td', { class: 't' }, ...c);
  const row = (...c: (Node | string | null)[]) => h('div', { class: 'row' }, ...c);
  const playing = () => info.rooms.filter((r) => r.phase === 'playing');

  // ------------------------------------------------------------ 위 막대: 모드 · 큰 화면
  const setMode = async (m: Mode) => {
    const n = playing().length;
    if ((m === 'lucky' || m === 'official' || m === 'ending' || m === 'closed') && n && !ask(`지금 게임 ${n}개가 진행 중이에요.\n'${MODE_NAME[m]}'(으)로 바꾸면 새 게임은 시작할 수 없고, 진행 중인 게임은 끝까지 할 수 있어요. 바꿀까요?`)) return;
    await run({ op: 'mode', mode: m }, `${MODE_NAME[m]} 모드로 바꿨어요`);
  };
  const drawTop = () => {
    const e = store.ev;
    const seg = (label: string, list: readonly string[], cur: string, name: (x: string) => string, fn: (x: string) => void) => h('div', { class: 'ad-seg' }, h('small', {}, label), ...list.map((x) => h('button', { type: 'button', class: x === cur ? 'on' : '', onclick: () => fn(x) }, name(x))));
    fill(
      top,
      h('strong', {}, 'LEVEL CLEAR! 운영'),
      seg('행사', MODES, e.mode, (m) => MODE_NAME[m as Mode], (m) => void setMode(m as Mode)),
      seg('큰 화면', SCREEN_VIEWS.filter((v) => v !== 'ending'), e.screen, (v) => SCREEN_NAME[v as ScreenView], (v) => void run({ op: 'screen', view: v as ScreenView }, `큰 화면: ${SCREEN_NAME[v as ScreenView]}`)),
    );
  };
  const drawNav = () => {
    const c: Partial<Record<Tab, number>> = { 플레이어: info.passes.length, '게임 방': info.rooms.length, '소원 트리': info.wishes.length, 'Q&A': info.questions.filter((q) => q.no !== null && !q.hidden).length, VR: store.ev.vr.queue.length, '럭키 드로우': info.passes.filter((p) => p.eligible).length, 졸업전시: info.workNotes.length };
    fill(nav, ...TABS.map((t) => h('button', { type: 'button', class: t === tab ? 'on' : '', onclick: () => {
      tab = t;
      history.replaceState(null, '', `#${encodeURIComponent(t)}`);
      show(true);
      body.scrollTop = 0;
    } }, t, h('i', {}, c[t] !== undefined ? String(c[t]) : ''))));
  };

  // ------------------------------------------------------------ 탭
  let find = '';
  const views: Record<Tab, () => (Node | null)[]> = {
    진행: () => {
      const e = store.ev;
      const text = inp({ placeholder: '모든 참가자와 큰 화면에 뜰 공지 (80자)', maxlength: '80', style: 'flex:1;min-width:240px' });
      const send = async () => {
        if (text.value.trim() && (await run({ op: 'notice', text: text.value }, '공지를 보냈어요'))) text.value = '';
      };
      text.addEventListener('keydown', (ev) => ev.key === 'Enter' && !ev.isComposing && void send());
      const rows = e.schedule.map((r) => ({ ...r }));
      const sched = h('div', {});
      const paint = (): HTMLElement => fill(sched, ...rows.map((r, i) => {
        const t = inp({ value: r.time, style: 'width:84px', maxlength: '8', 'aria-label': '시각' });
        const n = inp({ value: r.title, style: 'flex:1;min-width:180px', maxlength: '50', 'aria-label': '내용' });
        t.addEventListener('input', () => (rows[i].time = t.value));
        n.addEventListener('input', () => (rows[i].title = n.value));
        return row(t, n, b('삭제', () => (rows.splice(i, 1), paint())));
      }), row(b('줄 추가', () => (rows.push({ time: '', title: '' }), paint())), b('시간표 저장', () => run({ op: 'schedule', rows }, '시간표를 저장했어요'), 'main')));
      paint();
      return [
        h('div', { class: 'ad-nums' }, ...([['지금 접속', e.online], ['등록 패스', info.passes.length], ['경품 자격', info.passes.filter((p) => p.eligible && !p.excluded).length], ['소원 트리', info.wishes.length], ['작품 방명록', info.workNotes.length], ['게임 중인 방', playing().length]] as [string, number][]).map(([k, v]) => h('div', {}, h('b', {}, String(v)), k))),
        h('h2', {}, '공지'), row(text, b('보내기', send, 'main')),
        h('h2', {}, '게임 방'),
        row(h('span', {}, e.roomsLocked ? '새 게임 시작이 잠겨 있어요.' : '새 게임을 시작할 수 있어요.'), b(e.roomsLocked ? '잠금 풀기' : '새 게임 잠그기', () => run({ op: 'lockRooms', v: !e.roomsLocked })), b(e.bots ? '연습 봇 끄기' : '연습 봇 켜기', () => run({ op: 'botsOn', v: !e.bots }, e.bots ? '연습 봇을 껐어요' : '연습 봇을 켰어요')), b('모든 방 닫기', () => ask(`방 ${info.rooms.length}개를 모두 닫고 참가자를 마을로 돌려보낼까요?\n진행 중인 게임 ${playing().length}개는 결과 없이 끝나요.`) && run({ op: 'closeAll' }, '모든 방을 닫았어요'), 'warn')),
        row(...GAMES.map((g) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !info.closedGames.includes(g.id), onchange: (ev) => {
          const on = (ev.target as HTMLInputElement).checked;
          void run({ op: 'closeGames', games: on ? info.closedGames.filter((x) => x !== g.id) : [...info.closedGames, g.id] }, `${g.name} 새로 시작을 ${on ? '열었어요' : '막았어요'}`);
        } }), g.name))),
        row(b('17:48 마피아 새로 시작 막기', () => run({ op: 'closeGames', games: [...new Set([...info.closedGames, 'mafia' as const])] }, '마피아 새로 시작을 막았어요')), b('18:00 힐링 게임만 남기기', () => run({ op: 'closeGames', games: GAMES.filter((g) => !g.healing).map((g) => g.id) }, '힐링 게임만 새로 시작할 수 있어요')), b('모두 열기', () => run({ op: 'closeGames', games: [] }, '모든 게임을 열었어요'))),
        h('p', { class: 'dim' }, '체크를 끄면 새로 시작만 막혀요. 하고 있던 판은 끝까지 할 수 있어요.'),
        h('h2', {}, '시간대별 추천 (누르면 모두에게 공지돼요)'),
        ...TIPS.map(([t, msg]) => row(h('b', {}, t), h('span', { style: 'flex:1;min-width:220px' }, msg), b('보내기', () => run({ op: 'notice', text: msg }, '공지를 보냈어요')))),
        h('h2', {}, '시간표'), sched,
      ];
    },
    플레이어: () => {
      const q = inp({ value: find, placeholder: '번호·닉네임 검색', 'aria-label': '검색' });
      const list = h('div', {});
      const from = inp({ type: 'number', value: String(info.issued[0]), style: 'width:84px', 'aria-label': '시작 번호' });
      const to = inp({ type: 'number', value: String(info.issued[1]), style: 'width:84px', 'aria-label': '끝 번호' });
      const rn = inp({ type: 'number', placeholder: '번호', style: 'width:84px' });
      const rk = inp({ placeholder: '닉네임', maxlength: '10', style: 'width:140px' });
      const rg = h('select', { class: 'field' }, ...[1, 2, 3, 4, 0].map((g) => h('option', { value: String(g) }, g ? `${g}학년` : '기타')));
      const paint = () => {
        const l = info.passes.filter((p) => !find || String(p.no) === find || no3(p.no).includes(find) || p.nickname.includes(find));
        fill(list, table(['번호', '닉네임', '학년', '상태', '코인', '포인트', '자격', ''], l.map((p) => tr(p.blocked ? 'off' : '', `No.${no3(p.no)}`, p.nickname, gradeLabel(p.grade, p.gradeText), p.blocked ? '차단됨' : p.online ? p.room ?? '마을' : '접속 안 함', String(p.coins), `${p.points}P`, p.won ? h('span', { class: 'ok' }, `${p.won}등 당첨`) : p.excluded ? '추첨 제외' : p.eligible ? h('span', { class: 'ok' }, '가능') : p.social ? '포인트 부족' : p.points >= 3 ? '소셜 필요' : '-', b('관리', () => openPass(p.no)))), find ? '찾는 사람이 없어요.' : '아직 등록한 사람이 없어요.'));
      };
      q.addEventListener('input', () => ((find = q.value.trim()), paint()));
      paint();
      return [
        row(q), list,
        h('h2', {}, '발급한 패스 번호'), h('p', { class: 'dim' }, '이 범위 안의 번호만 입장할 수 있어요.'), row(from, '~', to, b('저장', () => run({ op: 'issued', from: Number(from.value), to: Number(to.value) }, '번호 범위를 저장했어요'))),
        h('h2', {}, '휴대폰이 없는 참가자 등록'), h('p', { class: 'dim' }, '현장에서 대신 등록하면 활동 인증과 추첨에 똑같이 들어가요.'), row(rn, rk, rg, b('등록', () => run({ op: 'register', no: Number(rn.value), nickname: rk.value, grade: Number(rg.value) as 0 }, '등록했어요'))),
      ];
    },
    '게임 방': () => [
      h('p', { class: 'dim' }, '숨은 위치나 마피아 역할은 운영 화면에도 표시하지 않아요.'),
      table(['게임', '방 제목', '상태', '인원', '방장', '참가자', ''], info.rooms.map((r) => tr('', GAME_BY_ID[r.game]?.name ?? '갤러리', r.title + (r.locked ? ' (비공개)' : ''), r.phase === 'playing' ? '게임 중' : r.phase === 'result' ? '결과' : '대기', `${r.count}/${r.max}`, r.host, tx(r.members.join(', ')), b('방 닫기', () => ask(`'${r.title}' 방을 닫을까요?${r.phase === 'playing' ? '\n지금 게임 중이라 결과 없이 끝나요.' : ''}`) && run({ op: 'closeRoom', id: r.id }, '방을 닫았어요'), 'warn'))), '열린 방이 없어요.'),
    ],
    '소원 트리': () => [
      row(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: info.preReview, onchange: (e) => void run({ op: 'preReview', v: (e.target as HTMLInputElement).checked }) }), '새 메시지를 확인한 뒤 공개하기')),
      h('p', { class: 'dim' }, '위에서부터 엔딩에 나오는 순서예요. 익명 메시지의 작성자는 여기에서만 보여요.'),
      table(['', '메시지', '작성자', '상태', '공개', '엔딩', ''], info.wishes.map((w) => tr(w.hidden || w.pending ? 'off' : '', h('span', {}, b('↑', () => run({ op: 'wishMove', id: w.id, dir: -1 }), '', { 'aria-label': '위로' }), b('↓', () => run({ op: 'wishMove', id: w.id, dir: 1 }), '', { 'aria-label': '아래로' })), tx(w.text), `No.${no3(w.no)} ${w.realName}${w.anon ? ' (익명)' : ''}`, w.pending ? '확인 대기' : w.hidden ? '숨김' : '공개', w.pending ? b('승인', () => run({ op: 'wish', id: w.id, set: { pending: false } }), 'main') : b(w.hidden ? '다시 공개' : '숨기기', () => run({ op: 'wish', id: w.id, set: { hidden: !w.hidden } })), b(w.inEnding ? '포함' : '제외', () => run({ op: 'wish', id: w.id, set: { inEnding: !w.inEnding } }), w.inEnding ? 'main' : ''), b('삭제', () => ask(`이 메시지를 완전히 지울까요? 되돌릴 수 없어요.\n\n${w.text}`) && run({ op: 'wishDelete', id: w.id }, '지웠어요'), 'warn'))), '아직 메시지가 없어요.'),
    ],
    'Q&A': () => [
      h('p', { class: 'dim' }, '‘화면에 띄우기’를 누르면 큰 화면이 Q&A로 바뀌어요.'),
      table(['공감', '질문', '작성자', '상태', ''], [...info.questions].sort((a, c) => Number(c.status === 'live') - Number(a.status === 'live') || Number(a.status === 'done') - Number(c.status === 'done') || Number(a.preset) - Number(c.preset) || c.likes - a.likes).map((q) => tr(q.status === 'live' ? 'live' : q.hidden || q.status === 'done' ? 'off' : '', String(q.likes), tx(q.text), q.preset ? '예비 질문' : `No.${no3(q.no ?? 0)} ${q.realName}${q.anon ? ' (익명)' : ''}`, q.hidden ? '숨김' : q.status === 'live' ? '화면에 나오는 중' : q.status === 'done' ? '답변 완료' : '대기', h('span', {}, q.status === 'live' ? b('내리기', () => run({ op: 'ask', id: q.id, set: { status: 'open' } })) : b('화면에 띄우기', () => run({ op: 'ask', id: q.id, set: { status: 'live' } }), 'main'), q.status !== 'done' ? b('답변 완료', () => run({ op: 'ask', id: q.id, set: { status: 'done' } })) : null, b(q.hidden ? '다시 공개' : '숨기기', () => run({ op: 'ask', id: q.id, set: { hidden: !q.hidden } })))) ), '질문이 없어요.'),
    ],
    VR: () => {
      const v = store.ev.vr;
      const name = (id: string) => v.games.find((g) => g.id === id)?.name ?? id;
      const n = inp({ type: 'number', placeholder: '패스 번호', style: 'width:110px' });
      const g = h('select', { class: 'field' }, ...v.games.map((x) => h('option', { value: x.id }, x.name)));
      const s = inp({ type: 'number', placeholder: '점수 (없으면 비움)', style: 'width:170px' });
      return [
        h('h2', {}, '대기열'),
        table(['순서', '플레이어', '게임', '상태', '점수', ''], v.queue.map((q, i) => {
          const sc = inp({ type: 'number', placeholder: '점수', style: 'width:110px' });
          return tr(q.status === 'play' ? 'live' : '', String(i + 1), `No.${no3(q.no)} ${q.nickname}`, name(q.game), q.status === 'play' ? '플레이 중' : `대기 (${hm(q.at)})`, sc, h('span', {}, q.status === 'wait' ? b('차례 부르기', () => run({ op: 'vrPlay', id: q.id }, '차례 알림을 보냈어요'), 'main') : null, b('체험 완료 · 인증', () => run({ op: 'vrDone', id: q.id, score: sc.value === '' ? null : Number(sc.value) }, 'VR 2포인트를 줬어요'), q.status === 'play' ? 'main' : ''), b('빼기', () => run({ op: 'vrRemove', id: q.id }))));
        }), '기다리는 사람이 없어요.'),
        h('h2', {}, '직접 인증'), h('p', { class: 'dim' }, '대기열 없이 체험한 사람은 번호로 바로 인증하세요. 포인트와 코인은 한 번만 들어가요.'),
        row(n, g, s, b('인증', async () => {
          if (await run({ op: 'vrCert', no: Number(n.value), game: g.value, score: s.value === '' ? null : Number(s.value) }, '인증했어요')) ((n.value = ''), (s.value = ''));
        }, 'main')),
        h('h2', {}, '기록'), table(['시각', '플레이어', '게임', '점수', ''], [...info.vrRecords].reverse().map((r) => tr('', hm(r.at), `No.${no3(r.no)} ${r.nickname}`, name(r.game), r.score === null ? '-' : r.score.toLocaleString(), b('기록 삭제', () => ask('점수판에서 이 기록을 지울까요? 포인트는 그대로 남아요.') && run({ op: 'vrRecordDelete', id: r.id })))), '아직 기록이 없어요.'),
        h('h2', {}, 'VR 게임 목록'),
        ...v.games.map((x) => {
          const nm = inp({ value: x.name, maxlength: '24', 'aria-label': '게임 이름' });
          const ds = inp({ value: x.desc, maxlength: '60', style: 'flex:1;min-width:200px', 'aria-label': '설명' });
          return row(nm, ds, b('저장', () => run({ op: 'vrGame', id: x.id, name: nm.value, desc: ds.value }, '저장했어요')), b(x.open ? '신청 받는 중' : '닫힘', () => run({ op: 'vrGame', id: x.id, open: !x.open }), x.open ? 'main' : ''));
        }),
      ];
    },
    '럭키 드로우': () => {
      const d = store.ev.draw;
      const left = (r: number) => PRIZES.find((p) => p.rank === r)!.count - info.winners.filter((w) => w.rank === r && !w.voided).length;
      const pool = info.passes.filter((p) => p.eligible && !p.excluded && !p.won);
      return [
        h('p', { class: 'dim' }, '자격 확정 → 등수 선택 → 추첨 시작 순서예요. 3등부터 1등까지, 한 명씩 뽑아요. 확률은 모두 같고 한 번 당첨되면 다시 뽑히지 않아요.'),
        h('h2', {}, '1. 추첨 대상'),
        row(d.locked ? h('strong', { class: 'ok' }, `확정됨 · 남은 대상 ${d.pool}명`) : h('span', {}, `지금 자격이 되는 사람 ${pool.length}명`), d.locked ? b('확정 풀기', () => ask('확정을 풀면 지금 자격 기준으로 다시 확정해야 해요. 이미 뽑힌 당첨자는 그대로예요.') && run({ op: 'drawLock', v: false })) : b('자격 확정', () => ask(`지금 자격이 되는 ${pool.length}명으로 추첨 대상을 확정할까요?`) && run({ op: 'drawLock', v: true }, '추첨 대상을 확정했어요'), 'main')),
        h('h2', {}, '2. 추첨'),
        row(...[...PRIZES].reverse().map((p) => b(`${p.rank}등 준비 (${left(p.rank)}명 남음)`, () => run({ op: 'drawReady', rank: p.rank }), d.phase === 'ready' && d.rank === p.rank ? 'main' : '', { disabled: left(p.rank) <= 0 || d.phase === 'rolling' }))),
        row(b(d.phase === 'rolling' ? '추첨 중…' : `${d.rank}등 추첨 시작`, () => run({ op: 'drawGo' }), 'main big', { disabled: !d.locked || d.phase === 'rolling' || left(d.rank) <= 0 }), b('당첨자 목록 띄우기', () => run({ op: 'drawList' }), 'big')),
        d.winner ? h('p', { class: 'ok' }, `방금 당첨: ${d.winner.rank}등 No.${no3(d.winner.no)} ${d.winner.nickname}`) : null,
        h('h2', {}, '3. 당첨자'),
        table(['등수', '경품', '당첨자', '시각', '상태', ''], info.winners.map((w) => tr(w.voided ? 'off' : '', `${w.rank}등`, PRIZES.find((p) => p.rank === w.rank)!.name, `No.${no3(w.no)} ${w.nickname}`, hm(w.at), w.voided ? `취소: ${w.voided}` : w.claimed ? h('span', { class: 'ok' }, '수령 완료') : '수령 전', w.voided ? null : h('span', {}, b(w.claimed ? '수령 취소' : '수령 완료', () => run({ op: 'drawClaim', id: w.id, v: !w.claimed }), w.claimed ? '' : 'main'), b('당첨 취소', () => {
          const why = window.prompt(`No.${no3(w.no)} ${w.nickname} 님의 당첨을 취소하고 다시 뽑을까요?\n사유를 적어주세요.`, '현장에 없음');
          if (why) void run({ op: 'drawVoid', id: w.id, reason: why }, '취소했어요. 같은 등수를 다시 뽑을 수 있어요.');
        }, 'warn')))), '아직 당첨자가 없어요.'),
      ];
    },
    졸업전시: () => [
      h('p', { class: 'dim' }, '공식 전시 사이트(2026arvrmd.com)의 작품 정보예요. 작품 순위나 투표는 없어요.'),
      table(['', '작품', '디자이너', '방명록', '갤러리', '엔딩', ''], info.works.map((w) => tr(w.hidden ? 'off' : '', h('img', { src: workImg(w.images[0], !w.images[0].startsWith('/')), alt: '', loading: 'lazy' }), tx(w.title), w.designers.join(', '), String(info.workNotes.filter((n) => n.work === w.id).length), b(w.hidden ? '숨김' : '공개', () => run({ op: 'work', id: w.id, set: { hidden: !w.hidden } }), w.hidden ? '' : 'main'), b(w.inEnding ? '포함' : '제외', () => run({ op: 'work', id: w.id, set: { inEnding: !w.inEnding } }), w.inEnding ? 'main' : ''), b('수정', () => editWork(w.id)))), '작품이 없어요.'),
      h('h2', {}, '방명록 · 질문'),
      table(['작품', '구분', '내용', '작성자', '공개', '엔딩', ''], [...info.workNotes].reverse().map((n) => tr(n.hidden ? 'off' : '', info.works.find((w) => w.id === n.work)?.title ?? '', NOTE_KIND[n.kind], tx(n.text, n.answer ? h('p', { class: 'ok' }, `답변: ${n.answer}`) : null), `No.${no3(n.no)} ${n.realName}${n.anon ? ' (익명)' : ''}`, b(n.hidden ? '숨김' : '공개', () => run({ op: 'workNote', id: n.id, set: { hidden: !n.hidden } }), n.hidden ? '' : 'main'), n.kind === 'ask' ? b('답변 입력', () => {
        const a = window.prompt(`질문: ${n.text}\n\n작가에게 받은 답변을 적어주세요.`, n.answer ?? '');
        if (a !== null) void run({ op: 'workNote', id: n.id, set: { answer: a } }, '답변을 저장했어요');
      }) : b(n.inEnding ? '포함' : '제외', () => run({ op: 'workNote', id: n.id, set: { inEnding: !n.inEnding } }), n.inEnding ? 'main' : ''), b('삭제', () => ask(`이 글을 완전히 지울까요? 되돌릴 수 없어요.\n\n${n.text}`) && run({ op: 'workNoteDelete', id: n.id }, '지웠어요'), 'warn'))), '아직 남긴 글이 없어요.'),
    ],
    엔딩: () => {
      const e = store.ev.ending;
      const on = e.phase !== 'off';
      const ws = info.wishes.filter((w) => w.inEnding && !w.hidden && !w.pending);
      const wk = info.works.filter((w) => w.inEnding && !w.hidden);
      const notes = (id: number) => info.workNotes.filter((n) => n.work === id && n.inEnding && !n.hidden && n.kind !== 'ask').slice(0, 3).map((n) => ({ nickname: '', text: n.text }));
      const length = (perMs: number, workMs: number) =>
        ENDING_MS.soon + ENDING_MS.expo + ENDING_MS.montage + ENDING_MS.gather + ENDING_MS.tree + ENDING_MS.fire + 38_000 + wk.reduce((a, w) => a + workSceneMs({ id: w.id, title: '', designers: [], image: '', notes: notes(w.id) }, workMs), 0) + ws.reduce((a, w) => a + wishMs(w.text, perMs), 0);
      const ms = length(e.perMs, e.workMs);
      const fit = async () => {
        let f = 1;
        const at = () => [Math.max(2000, Math.round(35 * f) * 100), Math.max(2000, Math.round(42 * f) * 100)] as const;
        while (f > 0.4 && length(...at()) > 240_000) f -= 0.02;
        const [p, w] = at();
        const left = length(p, w) - 240_000;
        await run({ op: 'endingSet', perMs: p, workMs: w }, '길이를 맞췄어요');
        if (left > 0) say(`가장 빠르게 해도 4분을 ${Math.ceil(left / 1000)}초 넘어요. 메시지나 작품을 조금 빼주세요.`, true);
      };
      const per = inp({ type: 'number', step: '0.5', min: '2', max: '10', value: String(e.perMs / 1000), style: 'width:90px' });
      const wm = inp({ type: 'number', step: '0.5', min: '2', max: '15', value: String(e.workMs / 1000), style: 'width:90px' });
      const cmd = (label: string, c: 'next' | 'prev' | 'replay' | 'skip') => b(label, () => run({ op: 'ending', cmd: c }), '', { disabled: !on });
      return [
        h('p', {}, `메시지 ${ws.length}개, 작품 ${wk.length}점 · 자동으로 틀면 약 ${Math.floor(ms / 60000)}분 ${Math.round((ms % 60000) / 1000)}초`),
        ms > 240_000 ? row(h('span', { class: 'dim' }, '시간표(4분)보다 길어요.'), b('4분에 맞추기', fit, '', { disabled: on })) : null,
        row(on && !e.preview ? null : b('엔딩 시작', () => ask(`모든 휴대폰과 큰 화면에서 엔딩을 시작할까요?${playing().length ? `\n진행 중인 게임 ${playing().length}개는 멈춰요.` : ''}`) && run({ op: 'ending', cmd: 'start' }), 'main big'), on ? b('엔딩 끝내기', () => (e.preview || ask('엔딩을 끝내고 마을로 돌아갈까요?')) && run({ op: 'ending', cmd: 'end' }), 'warn big') : null),
        row(h('strong', {}, `지금: ${ENDING_NAME[e.phase]}${e.total ? ` ${e.idx + 1}/${e.total}` : ''}${e.preview ? ' (미리보기)' : ''}${e.paused ? ' · 멈춤' : ''}`)),
        row(cmd('이전', 'prev'), b(e.paused ? '계속' : '일시정지', () => run({ op: 'ending', cmd: e.paused ? 'resume' : 'pause' }), '', { disabled: !on }), cmd('다음', 'next'), cmd('이 장면 처음부터', 'replay'), cmd('이 장면 건너뛰기', 'skip')),
        h('h2', {}, '장면 바로가기'), row(...ENDING_ORDER.map((p) => b(ENDING_NAME[p], () => run({ op: 'endingGo', phase: p }), e.phase === p ? 'main' : '', { disabled: !on || e.preview }))),
        h('h2', {}, '넘기는 방식'),
        row(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: e.auto, onchange: (ev) => void run({ op: 'endingSet', auto: (ev.target as HTMLInputElement).checked }) }), '자동으로 넘기기'), h('span', { class: 'dim' }, '끄면 사회자가 ‘다음’으로 넘겨요')),
        row('메시지 한 장', per, '초 · 작품 한 점', wm, '초', b('저장', () => run({ op: 'endingSet', perMs: Number(per.value) * 1000, workMs: Number(wm.value) * 1000 }, '저장했어요'))),
        h('h2', {}, '미리보기'), h('p', { class: 'dim' }, '이 화면에만 나와요. 참가자 휴대폰과 큰 화면은 바뀌지 않아요.'),
        row(...(['expo', 'works', 'msgs', 'tree', 'title'] as const).map((p) => b(ENDING_NAME[p], () => run({ op: 'endingPreview', phase: p }), '', { disabled: on && !e.preview }))),
        prevBox,
      ];
    },
    자료: () => {
      const bk = readBackup();
      const file = h('input', { type: 'file', accept: 'application/json,.json', class: 'field' });
      const links = h('div', {});
      void joinUrl().then(async (u) => {
        const qr = await qrCanvas(u, 1200);
        qr.style.cssText = 'width:200px;height:200px';
        fill(links, row('참가자', h('strong', {}, u)), row('큰 화면', h('strong', {}, `${u}/screen`)), row('간편 모드', h('strong', {}, `${u}/lite`)), qr, row(b('QR 이미지 저장', () => qr.toBlob((x) => x && saveAs(x, 'levelclear-qr.png')))));
      });
      return [
        h('h2', {}, '접속 주소'), links,
        h('h2', {}, '내보내기 (엑셀에서 열려요)'),
        row(...([['wishes', '소원 트리'], ['notes', '작품 방명록'], ['asks', 'Q&A'], ['passes', '참가자·활동'], ['winners', '당첨자'], ['vr', 'VR 기록']] as const).map(([k, n]) => b(n, () => download(`/api/admin/csv/${k}`, `levelclear-${k}.csv`)))),
        h('h2', {}, '백업'), h('p', { class: 'dim' }, '이 화면을 켜 두면 1분마다 이 브라우저에 자동으로 저장돼요. 서버가 재시작돼 기록이 사라지면 맨 위에 복원 버튼이 떠요.'),
        row(h('span', { class: info.saving.error ? 'err' : 'ok' }, info.saving.error ? `저장 실패 ${info.saving.fails}번: ${info.saving.error}` : `서버 저장 정상 · 마지막 ${hm(info.saving.okAt)}`), h('span', {}, `서버 사본 ${info.saving.snaps}개${info.saving.snapAt ? ` (마지막 ${hm(info.saving.snapAt)})` : ''}`), h('span', { class: info.saving.disk === false ? 'err' : '' }, info.saving.disk === null ? '이 컴퓨터에 저장 중' : info.saving.disk ? '별도 디스크에 저장 중' : '임시 공간에 저장 중'), b('서버에 사본 남기기', () => run({ op: 'snapshot' }, '사본을 남겼어요'))),
        h('p', { class: 'dim' }, '파일로 받아두면 좋은 때: 행사 시작 · Q&A 끝 · 자유 활동 중간 · 자격 확정 뒤 · 추첨 직전 · 추첨 직후 · 행사 끝'),
        row(h('span', {}, bk ? `마지막 자동 저장 ${hm(bk.at)} · 패스 ${bk.n}개` : '아직 자동 저장이 없어요'), b('지금 저장', async () => ((await autoBackup(true)) ? say('저장했어요') : say('저장하지 못했어요', true), show(true))), b('파일로 받기', () => download('/api/admin/backup.json', 'levelclear-backup.json'))),
        row(file, b('이 파일로 복원', async () => {
          const f = file.files?.[0];
          if (!f) return say('백업 파일을 골라주세요.', true);
          await restore(await f.text());
        }, 'warn')),
        h('h2', {}, '로그인'), row(b('로그아웃', async () => {
          await fetch('/api/admin/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
          put(TOKEN, null);
          location.reload();
        })),
      ];
    },
  };

  // ------------------------------------------------------------ 창
  const modal = (title: string, build: (close: () => void) => (Node | null)[]) => {
    const back = h('div', { class: 'sheet-backdrop open' });
    const inner = h('div', { class: 'sheet-body' });
    const close = () => {
      back.remove();
      modalPaint = null;
    };
    back.append(h('div', { class: 'sheet ad-modal', style: 'background:var(--night)' }, h('div', { class: 'sheet-head' }, h('h2', { class: 'sheet-title' }, title), b('닫기', close)), inner));
    back.addEventListener('click', (e) => e.target === back && close());
    page.append(back);
    modalPaint = () => !inner.contains(typing()) && fill(inner, ...build(close));
    modalPaint();
  };
  let modalPaint: (() => void) | null = null;
  const openPass = (n: number) =>
    modal(`No.${no3(n)}`, (close) => {
      const p = info.passes.find((x) => x.no === n) as AdminPass | undefined;
      if (!p) return [h('p', {}, '기록이 없어요.')];
      const has = new Set(p.acts.map((a) => a.id));
      const c = inp({ type: 'number', value: '5', style: 'width:90px' });
      return [
        h('p', {}, `${p.nickname} · ${gradeLabel(p.grade, p.gradeText)} · ${p.points}포인트 · ${p.coins}코인`), h('p', { class: 'dim' }, `복구 코드 ${p.code} (휴대폰을 바꿔 들어올 때 본인에게만 알려주세요)`),
        h('h2', {}, '활동 인증'), row(...ACTIVITY_IDS.map((a) => b(`${has.has(a) ? '✓ ' : ''}${ACTIVITY_NAME(a)}`, () => (!has.has(a) || ask(`${ACTIVITY_NAME(a)} 인증을 취소할까요?`)) && run({ op: 'act', no: n, act: a, on: !has.has(a) }), has.has(a) ? 'main' : ''))),
        h('h2', {}, '코인'), row(c, b('주기', () => run({ op: 'coins', no: n, n: Math.abs(Number(c.value)) }, '코인을 줬어요')), b('빼기', () => run({ op: 'coins', no: n, n: -Math.abs(Number(c.value)) }, '코인을 뺐어요'))),
        h('h2', {}, '전시 수집품'), row(...BASE_ITEMS.map((i: ItemId) => b(`${p.items.includes(i) ? '✓ ' : ''}${ITEM_INFO[i].name}`, () => run({ op: 'item', no: n, item: i, on: !p.items.includes(i) }), p.items.includes(i) ? 'main' : ''))),
        h('h2', {}, '관리'),
        row(
          b(p.excluded ? '추첨에 다시 포함' : '추첨에서 제외', () => run({ op: 'exclude', no: n, v: !p.excluded })),
          b(p.muted ? '채팅 제한 풀기' : '채팅 제한', () => run({ op: 'mute', no: n, v: !p.muted })),
          b('기기 연결 풀기', () => ask('이 번호를 다른 휴대폰에서 쓸 수 있게 풀까요? 지금 접속 중이면 연결이 끊겨요. 기록은 남아요.') && run({ op: 'unbind', no: n }, '풀었어요')),
          b(p.blocked ? '차단 풀기' : '차단', () => (p.blocked || ask(`${p.nickname} 님을 내보내고 다시 못 들어오게 할까요?`)) && run({ op: 'block', no: n, v: !p.blocked }), 'warn'),
        ),
        row(b('닫기', close)),
      ];
    });
  const editWork = (id: number) =>
    modal('작품 수정', (close) => {
      const w = info.works.find((x) => x.id === id)!;
      const t = inp({ value: w.title, maxlength: '60', style: 'width:100%' });
      const d = inp({ value: w.designers.join(', '), style: 'width:100%' });
      const ds = h('textarea', { class: 'field', maxlength: '800', rows: '8' });
      ds.value = w.desc;
      const f = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'field' });
      return [
        h('h2', {}, '제목'), t, h('h2', {}, '디자이너 (쉼표로 구분)'), d, h('h2', {}, '설명'), ds,
        row(b('저장', async () => (await run({ op: 'work', id, set: { title: t.value, designers: d.value.split(',').map((x) => x.trim()).filter(Boolean), desc: ds.value } }, '저장했어요')) && close(), 'main')),
        h('h2', {}, '대표 이미지 교체 (PNG·JPG·WebP, 6MB까지)'),
        row(f, b('올리기', async () => {
          const file = f.files?.[0];
          if (!file) return say('이미지를 골라주세요.', true);
          const r = (await (await fetch(`/api/admin/work-image/${id}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': file.type }, body: file })).json().catch(() => ({ ok: false }))) as { ok: boolean; reason?: string };
          if (r.ok) say('이미지를 바꿨어요');
          else say(r.reason ?? '올리지 못했어요. 파일 크기를 확인해주세요.', true);
          await refresh(true);
        })),
      ];
    });

  // ------------------------------------------------------------ 파일 · 백업
  const saveAs = (x: Blob, name: string) => {
    const a = h('a', { href: URL.createObjectURL(x), download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const authed = (u: string) => fetch(u, { headers: { Authorization: `Bearer ${token}` } });
  const download = async (u: string, name: string) => {
    const r = await authed(u).catch(() => null);
    if (!r?.ok) return say('받지 못했어요. 다시 로그인해주세요.', true);
    saveAs(await r.blob(), name);
  };
  const readBackup = (): SavedBackup | null => {
    try {
      return JSON.parse(get(BACKUP) ?? 'null') as SavedBackup | null;
    } catch {
      return null;
    }
  };
  /** 서버가 백업 이후에 새로 켜졌고 기록이 줄어 있으면 = 데이터가 날아간 것 → 덮어쓰지 않고 복원을 권함 */
  let ignoreLoss = false;
  const lost = () => {
    const k = readBackup();
    return !ignoreLoss && k && Date.now() - info.uptime > k.at && info.passes.length < k.n ? k : null;
  };
  const autoBackup = async (force = false) => {
    if (!force && lost()) return false;
    const r = await authed('/api/admin/backup.json').catch(() => null);
    if (!r?.ok) return false;
    const text = await r.text();
    return put(BACKUP, JSON.stringify({ at: Date.now(), n: info.passes.length, body: text } satisfies SavedBackup));
  };
  const restore = async (text: string, force = false): Promise<void> => {
    let sum = '';
    try {
      const d = JSON.parse(text) as { passes: object; wishes: unknown[]; winners: unknown[]; savedAt?: number };
      sum = `${d.savedAt ? `${hm(d.savedAt)}에 저장한 ` : ''}패스 ${Object.keys(d.passes).length}개, 메시지 ${d.wishes.length}개, 당첨 ${d.winners.length}건`;
    } catch {
      return say('백업 파일을 읽지 못했어요.', true);
    }
    if (!force && !ask(`지금 서버 기록(패스 ${info.passes.length}개, 메시지 ${info.wishes.length}개, 당첨 ${info.winners.length}건)을\n${sum}으로 바꿀까요?\n\n지금 기록은 서버에 사본을 남긴 뒤 바꿔요.${playing().length ? `\n진행 중인 게임 ${playing().length}개는 결과 없이 끝나요.` : ''}`)) return;
    const r = (await fetch(`/api/admin/restore${force ? '?force=1' : ''}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: text }).then((x) => x.json()).catch(() => ({ ok: false }))) as { ok: boolean; reason?: string; code?: string };
    if (r.code === 'winners' && ask(`${r.reason}\n\n그래도 복원하면 이 당첨 기록은 사라지고, 같은 사람이 다시 뽑힐 수 있어요. 정말 복원할까요?`)) return restore(text, true);
    if (r.ok) say('복원했어요');
    else say(r.reason ?? '복원하지 못했어요.', true);
    ignoreLoss = r.ok;
    await refresh(true);
  };
  let bootOk = false;
  const drawWarn = () => {
    const k = lost();
    const s = info.saving;
    const t = s.error ? `서버가 기록을 저장하지 못하고 있어요! 바로 ‘자료’ 탭에서 백업 파일을 받아두세요. (${s.error})` : s.boot && !bootOk ? s.boot : s.disk === false ? '지금 서버는 임시 공간에 저장하고 있어요. 다시 배포하면 기록이 사라져요. Render에서 디스크(/var/data)를 연결해주세요.' : '';
    warn.classList.toggle('hidden', !k && !t);
    if (!k && t) return void fill(warn, t, s.error ? b('백업 파일 받기', () => download('/api/admin/backup.json', 'levelclear-backup.json'), 'main') : s.boot && !bootOk ? b('확인했어요', () => ((bootOk = true), drawWarn())) : null);
    if (k) fill(warn, `서버가 다시 켜지면서 기록이 줄었어요. (지금 ${info.passes.length}명 / ${hm(k.at)} 저장본 ${k.n}명)`, b('저장본으로 복원', () => restore(k.body), 'main'), b('이대로 두기', () => {
      ignoreLoss = true;
      drawWarn();
    }));
  };

  // ------------------------------------------------------------ 갱신
  const prevBox = h('div', { class: 'ad-prev' });
  const typing = () => {
    const a = document.activeElement;
    return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && (a as HTMLInputElement).type !== 'checkbox' ? a : null;
  };
  const show = (force = false) => {
    drawTop();
    drawNav();
    drawWarn();
    modalPaint?.();
    if (!force && body.contains(typing())) return;
    const y = body.scrollTop;
    fill(body, ...views[tab]());
    body.scrollTop = y;
  };
  const refresh = async (force = false) => {
    const r = await net.adm({ op: 'info' });
    if (!r.ok || !r.info) return;
    info = r.info;
    show(force);
  };
  const connect = async () => {
    const s = await net.spectate();
    if (s.ok) {
      store.setWorld(s.world);
      store.setEvent(s.event);
    }
    await refresh(true);
    store.setWorks(info.works);
  };
  await connect();
  new EndingShow(prevBox, store, 'preview');
  let soon = 0;
  store.on('event', () => {
    drawTop();
    clearTimeout(soon);
    soon = window.setTimeout(() => void refresh(), 250);
  });
  net.socket.on('connect', async () => {
    if (await auth()) await connect();
    else location.reload();
  });
  net.socket.on('disconnect', () => say('서버와 연결이 끊겼어요. 다시 연결하고 있어요.', true));
  setInterval(() => net.connected && void refresh(), 4000);
  void autoBackup();
  setInterval(() => net.connected && void autoBackup(), 60_000);
}
const no3 = (n: number) => String(n).padStart(3, '0');
