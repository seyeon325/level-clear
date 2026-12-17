/** 참가자 메뉴: 패스 · 가방 · 푸드코트 · 소원 트리 · Q&A · VR · 추첨 · 안내 · 설정 */
import { FOODS, foodDef, gradeLabel } from '../../../shared/foods';
import {
  ACTIVITY_NAME, ACTIVITY_POINT, ASK_MAX, BASE_ITEMS, GAMES, ITEM_INFO, NEED_POINTS, PRIZES, WISH_MAX, WISH_MIN, WISH_PER_PERSON, workImg,
  type ActivityId, type Question, type VrQueueRow, type Wish,
} from '../../../shared/level';
import type { FoodId } from '../../../shared/protocol';
import { buildFood } from '../game/art/foods';
import { Storage } from '../net/Network';
import { CharacterPreview } from './CharacterPreview';
import { App, whileOpen } from './App';
import { btn, fill, h, icon, pixelImg, timeText } from './dom';
import { sfx } from '../audio/Sound';
import { soundControls } from '../audio/SoundPanel';

export const passNo = (n: number) => `No.${String(n).padStart(3, '0')}`;

// ------------------------------------------------------------------ 패스

export function openPass(app: App) {
  const { store } = app;
  const s = app.sheet('플레이어 패스', '');
  const prev = new CharacterPreview(store.self?.look ?? Storage.profile?.look ?? 0, 3, 'idle');
  const draw = () => {
    const p = store.pass;
    if (!p) return;
    const acts: ActivityId[] = ['vr', 'msg', 'qa'];
    const played = p.acts.filter((a) => a.startsWith('g:'));
    fill(
      s.body,
      h(
        'section',
        { class: 'pass-card' },
        h('h3', {}, 'PLAYER PASS', h('b', {}, passNo(p.no))),
        h('div', { class: 'pass-who' }, prev.canvas, h('div', { class: 'grow' }, h('strong', {}, p.nickname), h('span', {}, gradeLabel(p.grade, store.self?.gradeText ?? Storage.profile?.gradeText))), p.vr.length ? h('span', { class: 'vr-badge' }, 'VR PLAYER') : null),
        h(
          'div',
          { class: 'stamp-row' },
          ...Array.from({ length: NEED_POINTS }, (_, i) => h('div', { class: `stamp ${p.points > i ? 'on' : ''}` }, p.points > i ? `${i + 1}P` : `${i + 1}`)),
          h('div', { class: `stamp ${p.social ? 'on' : ''}` }, '교류'),
        ),
      ),
      p.won
        ? h('div', { class: 'state-box good' }, `${p.won.rank}등 당첨! ${p.won.name}`)
        : p.eligible
          ? h('div', { class: 'state-box good' }, '경품 추첨 자격을 얻었어요. 추첨 때 자리에 있어 주세요!')
          : h('div', { class: 'state-box' }, `추첨에 참여하려면 ${NEED_POINTS}포인트 이상, 그리고 교류 활동(소원 트리·작품 방명록·Q&A) 한 번 이상이 필요해요. `, p.points < NEED_POINTS ? `앞으로 ${NEED_POINTS - p.points}포인트` : '', p.points < NEED_POINTS && !p.social ? ' · ' : '', !p.social ? '교류 활동 필요' : ''),
      p.eligible ? null : h('ul', { class: 'how' }, h('li', {}, 'VR 체험형 — VR 1회 + 소원이나 방명록'), h('li', {}, '웹 게임형 — 서로 다른 웹 게임 2종 + 소원이나 방명록'), h('li', {}, '교류 중심형 — 소원이나 방명록 + Q&A + 힐링 게임')),
      h('h3', { class: 'sub' }, '활동 기록'),
      h(
        'ul',
        { class: 'lines act-list' },
        ...acts.map((a) => h('li', { class: p.acts.includes(a) ? 'on' : 'dim' }, h('span', {}, ACTIVITY_NAME(a)), h('span', { class: 'px' }, p.acts.includes(a) ? `+${ACTIVITY_POINT(a)}P 완료` : `${ACTIVITY_POINT(a)}P`))),
        h('li', { class: played.length ? 'on' : 'dim' }, h('span', {}, played.length ? `웹 게임 — ${played.map(ACTIVITY_NAME).join(', ')}` : '웹 게임 (서로 다른 게임마다)'), h('span', { class: 'px' }, played.length ? `+${played.length}P` : '각 1P')),
      ),
      h('div', { class: 'row between' }, h('span', { class: 'coin' }, `${p.coins} 코인`), h('span', { class: 'px dim' }, `복구 코드 ${p.code}`)),
      h('p', { class: 'dim' }, '휴대폰을 바꿔서 들어올 때 패스 번호와 복구 코드를 입력하면 이어서 할 수 있어요.'),
    );
  };
  draw();
  whileOpen(s, [store.on('pass', draw), () => prev.destroy()]);
}

// ------------------------------------------------------------------ 푸드코트 · 가방

export function openFood(app: App) {
  const { store } = app;
  const s = app.sheet('푸드코트', '산 음식은 가방에 들어가요');
  const coin = h('span', { class: 'coin' });
  const list = h('ul', { class: 'lines food-list' });
  const draw = () => {
    const p = store.pass!;
    coin.textContent = `${p.coins} 코인`;
    fill(
      list,
      ...FOODS.map((f) =>
        h('li', {}, pixelImg(buildFood(f.id), 4), h('div', { class: 'grow' }, h('strong', {}, f.name), h('small', {}, f.desc)), h('button', { type: 'button', class: 'btn sm', disabled: p.coins < f.price, onclick: () => buy(f.id) }, h('span', { class: 'coin' }, `${f.price}`))),
      ),
    );
  };
  const buy = async (id: FoodId) => {
    if (await app.lv({ op: 'buy', food: id })) app.toast(`${foodDef(id)!.name}을(를) 가방에 넣었어요.`);
  };
  s.body.append(h('div', { class: 'row between' }, coin, btn('내 가방', () => openBag(app), 'sm')), list, h('p', { class: 'dim' }, '코인은 게임·메시지·Q&A·VR에 참여하면 받아요. 추첨 자격과는 상관없어요.'));
  draw();
  whileOpen(s, [store.on('pass', draw)]);
}

export function openBag(app: App, giftTo?: { id: number; name: string }) {
  const { store } = app;
  const s = app.sheet(giftTo ? `${giftTo.name} 님에게 선물` : '가방');
  let sel: FoodId | null = null;
  const draw = () => {
    const p = store.pass!;
    const have = FOODS.filter((f) => (p.inv[f.id] ?? 0) > 0);
    if (sel && !have.some((f) => f.id === sel)) sel = null;
    const held = store.self?.food ?? null;
    fill(
      s.body,
      held && !giftTo ? h('div', { class: 'row' }, pixelImg(buildFood(held), 3), h('span', { class: 'grow' }, `${foodDef(held)!.name} 들고 있는 중`), btn('넣기', async () => (await app.lv({ op: 'stow' })) && draw(), 'sm')) : null,
      have.length
        ? h('div', { class: 'bag' }, ...have.map((f) => h('button', { type: 'button', class: sel === f.id ? 'on' : '', onclick: () => ((sel = f.id), draw()) }, pixelImg(buildFood(f.id), 4), h('span', {}, f.name), h('span', { class: 'n' }, `${p.inv[f.id]}`))))
        : h('p', { class: 'empty' }, giftTo ? '선물할 음식이 없어요. 푸드코트에서 먼저 사 오세요.' : '가방에 음식이 없어요. 왼쪽 위 푸드코트에서 살 수 있어요.'),
      sel
        ? giftTo
          ? btn(`${foodDef(sel)!.name} 선물하기`, async () => {
              if (await app.lv({ op: 'gift', to: giftTo.id, food: sel! })) {
                app.toast(`${giftTo.name} 님에게 물어봤어요. 받으면 전달돼요.`);
                s.close();
              }
            }, 'main wide')
          : app.lite
            ? h('p', { class: 'dim' }, '간편 모드에서는 음식을 들 수 없어요.')
            : btn('손에 들기', async () => {
                if (await app.lv({ op: 'hold', food: sel! })) {
                  s.close();
                  app.toast('오른쪽 아래 버튼으로 먹거나 테이블에 놓을 수 있어요.');
                }
              }, 'main wide')
        : null,
      !giftTo ? h('h3', { class: 'sub' }, '졸업전시 수집품') : null,
      !giftTo ? itemGrid(app) : null,
      !giftTo ? h('p', { class: 'dim' }, '수집품은 기념용이에요. 추첨 확률에는 영향이 없어요.') : null,
    );
  };
  draw();
  whileOpen(s, [store.on('pass', draw), store.on('patch', (i, p) => i.id === store.selfId && p.food !== undefined && draw())]);
}

function itemGrid(app: App) {
  const p = app.store.pass!;
  const posters = p.items.filter((i) => i.startsWith('poster'));
  return h(
    'div',
    { class: 'bag' },
    ...BASE_ITEMS.map((id) => {
      const it = ITEM_INFO[id];
      const on = p.items.includes(id);
      return h('button', { type: 'button', class: on ? '' : 'off', onclick: () => app.toast(on ? it.name : it.how) }, h('img', { src: `/expo/${it.img}.png`, alt: '', loading: 'lazy' }), h('span', {}, it.name));
    }),
    ...posters.map((id) => {
      const w = app.store.works.find((x) => x.id === Number(id.slice(6)));
      return h('div', {}, h('img', { src: w?.images[0] ? workImg(w.images[0], true) : '', alt: '', loading: 'lazy' }), h('span', {}, w ? `${w.title} 포스터` : '디지털 포스터'));
    }),
  );
}

// ------------------------------------------------------------------ 소원 트리

export async function openTree(app: App) {
  const { store } = app;
  const s = app.sheet('소원 트리', '하나 걸 때마다 장식이 하나씩 늘어요');
  const text = h('textarea', { class: 'field', maxlength: WISH_MAX * 2, placeholder: '내년에는 꼭 이루고 싶은 일', 'aria-label': '소원' });
  const cnt = h('span', { class: 'count' });
  const anon = h('input', { type: 'checkbox' });
  const msg = h('p', { class: 'err', role: 'status' });
  const send = btn('트리에 걸기', () => void submit(), 'main');
  const list = h('ul', { class: 'notes' });
  let editing: number | null = null;
  let mine: (Wish & { pending: boolean; hidden: boolean })[] = [];
  let hearted = new Set<number>();
  const len = () => Array.from(text.value).length;
  const upd = () => (cnt.textContent = `${len()}/${WISH_MAX}`);
  text.addEventListener('input', upd);
  upd();
  const load = async () => {
    const r = await app.lv<{ list: Wish[]; mine: typeof mine; hearted: number[] }>({ op: 'wishes' });
    if (!r) return;
    store.wishes = r.list;
    mine = r.mine;
    hearted = new Set(r.hearted);
    draw();
  };
  const submit = async () => {
    if (len() > WISH_MAX) return void (msg.textContent = `${WISH_MAX}자까지 쓸 수 있어요.`);
    send.disabled = true;
    const r = await app.net.lv(editing ? { op: 'wishEdit', id: editing, text: text.value, anon: anon.checked } : { op: 'wish', text: text.value, anon: anon.checked });
    send.disabled = false;
    msg.className = `err ${r.ok ? 'ok' : ''}`;
    if (r.ok && !editing && !r.pending) {
      fill(msg, '소원이 트리에 걸렸어요.', h('br'), '교류 활동을 완료했습니다.', h('br'), '여러분의 메시지는 마지막 엔딩에서 함께 공개됩니다.');
      sfx('tree.orn');
    } else msg.textContent = r.ok ? (r.pending ? '교류 활동을 완료했습니다. 메시지는 운영진 확인 뒤에 트리에 걸려요.' : '고쳤어요.') : r.reason;
    if (!r.ok) return;
    text.value = '';
    editing = null;
    send.textContent = '트리에 걸기';
    upd();
    void load();
  };
  const draw = () => {
    const ids = new Set(mine.map((m) => m.id));
    const others = store.wishes.filter((w) => !ids.has(w.id)).sort((a, b) => b.at - a.at);
    fill(
      list,
      ...mine.map((w) => row(w, true, w.pending ? '확인 중' : w.hidden ? '숨김' : '')),
      ...others.slice(0, 120).map((w) => row(w, false, '')),
      !mine.length && !others.length ? h('li', { class: 'empty' }, '아직 걸린 소원이 없어요. 첫 장식을 걸어주세요.') : null,
    );
  };
  const row = (w: Wish, my: boolean, tag: string) =>
    h(
      'li',
      {},
      h('p', {}, w.text),
      h(
        'footer',
        {},
        h('span', { class: 'grow' }, w.nickname),
        tag ? h('span', { class: 'tag' }, tag) : null,
        my
          ? btn('고치기', () => {
              editing = w.id;
              text.value = w.text;
              anon.checked = w.anon;
              send.textContent = '고치기';
              upd();
              s.body.scrollTop = 0;
              text.focus();
            }, 'sm ghost')
          : null,
        likeBtn(w.hearts, hearted.has(w.id), async () => {
          const r = await app.lv<{ on: boolean }>({ op: 'heart', id: w.id });
          if (r) r.on ? hearted.add(w.id) : hearted.delete(w.id);
          draw();
        }),
      ),
    );
  s.body.append(
    h('p', { class: 'wish-intro' }, '올해 좋았던 일이나 내년 소원을 적어 걸어주세요.', h('br'), '엔딩 때 트리에 불이 켜지면서 함께 공개돼요.'),
    h('div', { class: 'row wish-start' }, ...([['올해는 ', '올해 가장 좋았던 순간이나 고마웠던 사람'], ['내년에는 ', '내년에 꼭 이루고 싶은 일'], ['선배님께 ', '졸업하는 선배님께 전하고 싶은 축하']] as const).map(([t, ph]) => btn(t.trim() + '…', () => {
      // 이미 쓰던 글은 지우지 않음
      if (!text.value.trim() || ['올해는', '내년에는', '선배님께'].includes(text.value.trim())) text.value = t;
      text.placeholder = ph;
      upd();
      text.focus();
    }, 'sm ghost'))),
    text,
    h('div', { class: 'row between' }, h('label', { class: 'check' }, anon, '익명으로'), cnt),
    h('div', { class: 'row between' }, h('span', { class: 'dim grow' }, `${WISH_MIN}자 이상 · 한 사람 ${WISH_PER_PERSON}장`), send),
    msg,
    list,
  );
  whileOpen(s, [store.on('wish', draw)]);
  await load();
}

function likeBtn(n: number, on: boolean, fn: () => void) {
  return h('button', { type: 'button', class: `like ${on ? 'on' : ''}`, 'aria-pressed': String(on), 'aria-label': `공감 ${n}`, onclick: fn }, icon('heart'), String(n));
}

// ------------------------------------------------------------------ Q&A

export async function openQa(app: App) {
  const { store } = app;
  const s = app.sheet('선배님 Q&A', '토크 라운지');
  const input = h('textarea', { class: 'field', maxlength: ASK_MAX * 2, placeholder: '예) 졸업작품 주제는 어떻게 정하셨어요?', 'aria-label': '질문' });
  input.style.minHeight = '66px';
  const anon = h('input', { type: 'checkbox', checked: true });
  const msg = h('p', { class: 'err', role: 'status' });
  const list = h('ul', { class: 'notes' });
  let liked = new Set<number>();
  let sort: 'like' | 'new' = 'like';
  const tabs = h('div', { class: 'tabs' });
  const drawTabs = () => fill(tabs, ...(['like', 'new'] as const).map((k) => h('button', { type: 'button', class: sort === k ? 'on' : '', onclick: () => ((sort = k), drawTabs(), draw()) }, k === 'like' ? '공감순' : '최신순')));
  const send = btn('질문하기', async () => {
    send.disabled = true;
    const r = await app.net.lv({ op: 'ask', text: input.value, anon: anon.checked });
    send.disabled = false;
    msg.className = `err ${r.ok ? 'ok' : ''}`;
    msg.textContent = r.ok ? '질문을 올렸어요. 교류 활동을 완료했습니다.' : r.reason;
    if (r.ok) {
      input.value = '';
      sort = 'new';
      drawTabs();
      draw();
    }
  }, 'main');
  const draw = () => {
    const l = [...store.asks].sort((a, b) => (a.status === 'live' ? -1 : b.status === 'live' ? 1 : a.status === 'done' && b.status !== 'done' ? 1 : b.status === 'done' && a.status !== 'done' ? -1 : sort === 'like' ? b.likes - a.likes || b.at - a.at : b.at - a.at));
    fill(
      list,
      ...l.map((q) =>
        h(
          'li',
          { class: q.status === 'live' ? 'live' : '' },
          h('p', {}, q.text),
          h(
            'footer',
            {},
            h('span', { class: 'grow' }, q.preset ? '운영진 추천 질문' : q.nickname),
            q.status !== 'open' ? h('span', { class: `tag ${q.status === 'live' ? 'gold' : ''}` }, q.status === 'live' ? '지금 답변 중' : '답변 완료') : null,
            likeBtn(q.likes, liked.has(q.id), async () => {
              const r = await app.lv<{ on: boolean }>({ op: 'askLike', id: q.id });
              if (r) r.on ? liked.add(q.id) : liked.delete(q.id);
              draw();
            }),
          ),
        ),
      ),
    );
  };
  s.body.append(input, h('div', { class: 'row between' }, h('label', { class: 'check' }, anon, '익명으로'), send), msg, tabs, list);
  drawTabs();
  whileOpen(s, [store.on('ask', draw)]);
  const r = await app.lv<{ list: Question[]; liked: number[] }>({ op: 'asks' });
  if (!r) return;
  store.asks = r.list;
  liked = new Set(r.liked);
  draw();
}

// ------------------------------------------------------------------ VR

export function openVr(app: App) {
  const { store } = app;
  const s = app.sheet('VR 아케이드', '실제 VR은 강의실 체험 부스에서 해요');
  let tab: 'join' | 'top' = 'join';
  const draw = () => {
    const vr = store.ev.vr;
    const me = store.pass?.no;
    const name = (id: string) => vr.games.find((g) => g.id === id)?.name ?? id;
    const my = vr.queue.find((q) => q.no === me);
    const wait = vr.queue.filter((q) => q.status === 'wait');
    const order = my ? wait.findIndex((q) => q.id === my.id) + 1 : 0;
    const line = (q: VrQueueRow, i: number | null) => h('li', { class: q.no === me ? 'on' : '' }, h('span', { class: 'px' }, i === null ? '진행' : `${i}`), h('span', { class: 'grow' }, `${passNo(q.no)} ${q.nickname}`), h('span', { class: 'dim' }, name(q.game)));
    fill(
      s.body,
      h('div', { class: 'tabs' }, ...(['join', 'top'] as const).map((t) => h('button', { type: 'button', class: tab === t ? 'on' : '', onclick: () => ((tab = t), draw()) }, t === 'join' ? '신청 · 대기' : '기록'))),
      ...(tab === 'join'
        ? [
            my
              ? h('div', { class: 'state-box good' }, my.status === 'play' ? `지금 ${name(my.game)} 차례예요! VR 부스로 와주세요.` : `${name(my.game)} 대기 ${order}번째예요. 차례가 가까워지면 부스 근처에 있어 주세요.`)
              : h('div', {}, ...vr.games.map((g) => h('div', { class: 'row', style: 'padding:10px 0;border-bottom:1px solid #344053' }, h('div', { class: 'grow' }, h('strong', {}, g.name), h('div', { class: 'dim' }, g.desc)), h('button', { type: 'button', class: 'btn sm main', disabled: !g.open, onclick: async () => void ((await app.lv({ op: 'vrJoin', game: g.id })) && app.toast('신청했어요!')) }, g.open ? '신청' : '쉬는 중')))),
            my?.status === 'wait' ? btn('신청 취소', () => void app.lv({ op: 'vrLeave' }), 'sm') : null,
            h('h3', { class: 'sub' }, `대기 ${wait.length}명`),
            vr.queue.length ? h('ul', { class: 'lines' }, ...vr.queue.filter((q) => q.status === 'play').map((q) => line(q, null)), ...wait.map((q, i) => line(q, i + 1))) : h('p', { class: 'empty' }, '기다리는 사람이 없어요. 바로 할 수 있어요.'),
            h('p', { class: 'dim' }, '체험이 끝나면 담당자가 2포인트를 인증해줘요.'),
          ]
        : [vr.top.length ? h('ul', { class: 'lines' }, ...vr.top.map((r, i) => h('li', {}, h('span', { class: 'px' }, `${i + 1}`), h('span', { class: 'grow' }, r.nickname), h('span', { class: 'dim' }, name(r.game)), h('b', {}, `${r.score ?? '-'}`)))) : h('p', { class: 'empty' }, '아직 기록이 없어요.')]),
    );
  };
  draw();
  whileOpen(s, [store.on('event', draw)]);
}

// ------------------------------------------------------------------ 추첨 안내

export function openDraw(app: App) {
  const { store } = app;
  const s = app.sheet('럭키 드로우', '추첨은 큰 화면에서 함께 봐요');
  const draw = () => {
    const p = store.pass!;
    const w = store.ev.draw.winners;
    fill(
      s.body,
      p.won
        ? h('div', { class: 'state-box good' }, `축하해요! ${p.won.rank}등 — ${p.won.name}`)
        : p.eligible
          ? h('div', { class: 'state-box good' }, `참여 자격 완료. 추첨 번호는 패스 번호 ${passNo(p.no)} 예요.`)
          : h('div', { class: 'state-box' }, `아직 자격이 없어요. 포인트 ${p.points}/${NEED_POINTS} · 교류 활동 ${p.social ? '완료' : '필요'}`),
      h('ul', { class: 'lines prize-list' }, ...PRIZES.map((z) => h('li', {}, h('b', {}, `${z.rank}등`), h('span', {}, z.name), h('span', { class: 'dim' }, `${z.count}명`)))),
      h('p', { class: 'dim' }, '자격이 있는 사람은 모두 같은 확률이에요. 추첨 때 자리에 없으면 다시 뽑아요.'),
      w.length ? h('h3', { class: 'sub' }, '당첨자') : null,
      w.length ? h('ul', { class: 'lines' }, ...[...w].sort((a, b) => a.rank - b.rank).map((x) => h('li', {}, h('span', { class: 'tag gold' }, `${x.rank}등`), h('span', { class: 'grow' }, x.nickname), h('span', { class: 'px' }, passNo(x.no))))) : null,
      btn('내 패스 보기', () => openPass(app), 'wide'),
    );
  };
  draw();
  whileOpen(s, [store.on('event', draw), store.on('pass', draw)]);
}

// ------------------------------------------------------------------ 안내 · 메뉴 · 설정

export function scheduleList(rows: { time: string; title: string }[]) {
  const now = new Date();
  const m = now.getHours() * 60 + now.getMinutes();
  const at = rows.map((r) => Number(r.time.split(':')[0]) * 60 + Number(r.time.split(':')[1]));
  let cur = -1;
  at.forEach((v, i) => v <= m && (cur = i));
  return h('ul', { class: 'lines schedule' }, ...rows.map((r, i) => h('li', { class: i === cur ? 'now' : '' }, h('b', {}, r.time), h('span', {}, r.title))));
}

export function openInfo(app: App) {
  const s = app.sheet('행사 안내', '2026. 12. 17 · D101');
  let tab = 0;
  const draw = () =>
    fill(
      s.body,
      h('div', { class: 'tabs' }, ...['시간표', '추첨 자격', '게임'].map((t, i) => h('button', { type: 'button', class: tab === i ? 'on' : '', onclick: () => ((tab = i), draw()) }, t))),
      ...(tab === 0
        ? [scheduleList(app.store.ev.schedule)]
        : tab === 1
          ? [
              h('ul', { class: 'how' }, h('li', {}, 'VR 게임 2포인트'), h('li', {}, '웹 게임 1포인트 — 서로 다른 게임마다'), h('li', {}, '소원 트리 또는 작품 방명록 1포인트'), h('li', {}, '선배님 Q&A 1포인트')),
              h('div', { class: 'state-box' }, `${NEED_POINTS}포인트 이상 모으고, 교류 활동(소원 트리·작품 방명록·Q&A)에 한 번 이상 참여하면 추첨에 들어가요. 이기고 지는 건 상관없어요.`),
            ]
          : GAMES.map((g) => h('div', {}, h('strong', {}, g.name), h('span', { class: 'dim' }, `  ${g.min === g.max ? g.max : `${g.min}~${g.max}`}명 · ${g.time}`), h('ul', { class: 'how' }, ...g.how.map((x) => h('li', {}, x)))))),
    );
  draw();
}

export function openSettings(app: App, applyPrefs: () => void) {
  const s = app.sheet('설정');
  const prefs = Storage.prefs;
  const chk = (k: 'hideNames' | 'noPrank', label: string) => {
    const i = h('input', { type: 'checkbox', checked: prefs[k], onchange: () => {
      prefs[k] = i.checked;
      Storage.prefs = prefs;
      applyPrefs();
    } });
    return h('label', { class: 'check' }, i, label);
  };
  s.body.append(h('h3', { class: 'sub' }, '소리'), soundControls(), h('h3', { class: 'sub' }, '화면'), h('div', {}, chk('hideNames', '이름표 숨기기')), h('div', {}, chk('noPrank', '장난(물풍선·뿅망치) 받지 않기')));
}

export function openMenu(app: App, o: { rooms: () => void; settings: () => void; photo?: () => void; toggleLite: () => void; leave: () => void }) {
  const s = app.sheet('메뉴', `지금 ${app.store.ev.online}명이 함께 있어요`);
  const go = (label: string, fn: () => void) =>
    h('button', { type: 'button', class: 'btn wide', onclick: () => {
      s.close();
      setTimeout(fn, 0);
    } }, label);
  s.body.append(
    h(
      'div',
      { class: 'menu-grid' },
      go('플레이어 패스', () => openPass(app)),
      go('게임 방', o.rooms),
      go('소원 트리', () => void openTree(app)),
      go('선배님 Q&A', () => void openQa(app)),
      go('졸업전시 작품', () => document.dispatchEvent(new CustomEvent('open-works'))),
      go('VR 신청', () => openVr(app)),
      go('가방', () => openBag(app)),
      go('푸드코트', () => openFood(app)),
      go('경품 · 자격', () => openDraw(app)),
      go('행사 안내', () => openInfo(app)),
      o.photo ? go('사진 찍기', o.photo) : go('마을로 돌아가기', o.toggleLite),
      go('설정 · 소리', o.settings),
    ),
    app.lite ? h('p', { class: 'dim' }, '간편 모드예요. 메시지·Q&A·패스·추첨은 모두 그대로 쓸 수 있어요.') : btn('화면이 느리면 간편 모드로', () => (s.close(), o.toggleLite()), 'ghost wide'),
    btn('나가기', () => (s.close(), o.leave()), 'ghost wide'),
    h('p', { class: 'dim px' }, `${timeText(Date.now())} · 2026-2 LEVEL CLEAR!`),
  );
}
