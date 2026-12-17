/** 앉아서 하는 게임: 마피아 · 라이어 · 가위바위보 · 오목 · 발굴 작업실 */
import {
  beats, DIG_BINS, GEMS, HANDS, MAFIA_ROLE_NAME, MAFIA_ROLE_TEXT, MAFIA_SIDE, workImg,
  type DigPiece, type DigView, type GameAct, type GameDelta, type GameView, type Hand, type LiarView, type MafiaPhase, type MafiaRole, type MafiaView, type OmokView, type RpsView,
} from '../../../shared/level';
import { sfx } from '../audio/Sound';
import { buildFlameSheet, buildProp } from '../game/art/props';
import type { App } from '../ui/App';
import { CharacterPreview } from '../ui/CharacterPreview';
import { btn, fill, h } from '../ui/dom';
import { make } from './arenaArt';

export interface GameUi {
  readonly el: HTMLElement;
  view(v: GameView): void;
  destroy(): void;
}

abstract class TableView implements GameUi {
  readonly el: HTMLElement;
  private prevs = new Map<string, CharacterPreview>();
  protected unsubs: (() => void)[] = [];
  constructor(
    protected app: App,
    cls: string,
  ) {
    this.el = h('div', { class: `table-game ${cls}` });
  }
  abstract view(v: GameView): void;
  protected face(id: number, look: number, scale = 2) {
    const k = `${id}:${scale}`;
    let p = this.prevs.get(k);
    if (!p) this.prevs.set(k, (p = new CharacterPreview(look, scale, 'idle')));
    return p.canvas;
  }
  protected async ga(a: GameAct) {
    const r = await this.app.net.ga(a);
    if (!r.ok) this.app.toast(r.reason);
    return r.ok;
  }
  protected get me() {
    return this.app.store.selfId;
  }
  destroy() {
    this.prevs.forEach((p) => p.destroy());
    this.unsubs.forEach((u) => u());
    this.el.remove();
  }
}

// ------------------------------------------------------------------ 마피아

const PHASE: Record<MafiaPhase, string> = { role: '역할 확인', night: '밤', dawn: '아침', day: '낮 토론', vote: '투표', revote: '재투표', defense: '최후 변론', final: '찬반 투표', verdict: '투표 결과', end: '게임 종료' };
const SIDE = { mafia: '마피아 편', citizen: '시민 편', solo: '혼자 승리' } as const;
const CAST = ['mafia', 'solo', 'citizen'];
/** 가운데에서 타오르는 모닥불 (그림 4장을 돌려 씀) */
function campfire() {
  const f = buildFlameSheet();
  const k = 3;
  return h(
    'div',
    { class: 'mf-camp', 'aria-hidden': 'true' },
    h('div', { class: 'mf-flame', style: `width:${f.w * k}px;height:${f.h * k}px;background-image:url(${f.canvas.toDataURL()});background-size:${f.w * f.count * k}px ${f.h * k}px;--w:-${f.w * f.count * k}px` }),
    copy(buildProp('campfire').canvas),
  );
}
const VERB: Partial<Record<MafiaRole, string>> = { mafia: '지목', police: '조사', doctor: '보호', spy: '염탐', reporter: '취재', detective: '미행', medium: '접신' };

export class MafiaUi extends TableView {
  private v: MafiaView | null = null;
  private sel: number | null = null;
  private shown = false;
  private head = h('div', { class: 'mf-head' });
  private seats = h('div', { class: 'mf-seats' });
  private act = h('div', { class: 'mf-act' });

  constructor(app: App) {
    super(app, 'mafia');
    this.el.append(h('div', { class: 'mf-sky', 'aria-hidden': 'true' }, h('i', { class: 'mf-fire' })), this.head, this.seats, this.act, campfire());
  }
  private name(id: number | null) {
    return this.v?.seats.find((s) => s.id === id)?.nickname ?? '';
  }
  view(g: GameView) {
    const v = g as MafiaView;
    const was = this.v;
    this.v = v;
    if (!was || was.phase !== v.phase || was.day !== v.day) {
      this.sel = null;
      if (v.phase === 'night') sfx('mafia.night');
      if (v.phase === 'dawn') sfx('mafia.day');
      if (v.phase === 'vote' || v.phase === 'revote' || v.phase === 'final') sfx('mafia.vote');
    }
    this.el.dataset.time = v.phase === 'night' || v.phase === 'role' ? 'night' : v.phase === 'dawn' ? 'dawn' : 'day';
    if (v.phase === 'role' && !this.shown && v.me) {
      this.shown = true;
      this.role();
    }
    this.draw();
  }
  private role() {
    const v = this.v!;
    const r = v.me!.role;
    const card = h(
      'div',
      { class: `role-card r-${r} s-${MAFIA_SIDE(r)}` },
      h(
        'button',
        { type: 'button', class: 'role-in', onclick: () => card.remove() },
        h('small', {}, `당신의 역할 · ${SIDE[MAFIA_SIDE(r)]}`),
        h('h2', {}, MAFIA_ROLE_NAME[r]),
        h('p', {}, MAFIA_ROLE_TEXT[r]),
        v.mates.length ? h('p', { class: 'mates' }, `동료: ${v.mates.map((i) => this.name(i)).join(', ')}`) : null,
        h('small', {}, '옆 사람에게 보이지 않게 확인하고 눌러서 닫으세요'),
      ),
    );
    this.el.append(card);
    setTimeout(() => card.remove(), 9000);
  }
  private draw() {
    const v = this.v!;
    const m = v.me;
    const alive = v.seats.filter((s) => s.alive).length;
    fill(
      this.head,
      h('div', { class: 'mf-phase' }, h('b', {}, v.phase === 'role' ? PHASE.role : `${v.day}일째 ${PHASE[v.phase]}`), h('span', {}, `생존 ${alive}명`)),
      m ? h('button', { type: 'button', class: 'tag gold', onclick: () => this.role() }, m.alive ? `내 역할 보기` : '탈락 · 관전 중') : h('span', { class: 'tag' }, '관전 중'),
    );
    const pickable = (id: number) => {
      const t = v.seats.find((x) => x.id === id);
      if (!m?.alive || !t) return false;
      if (v.phase === 'night') return m.canAct && m.targets.includes(id) && !(m.role === 'police' && m.acted !== null);
      return t.alive && (v.phase === 'vote' || v.phase === 'revote') && v.candidates.includes(id) && m.votes === null;
    };
    fill(
      this.seats,
      ...v.seats.map((s) => {
        const chk = v.checks.find((c) => c.id === s.id);
        const picks = Object.entries(v.picks).filter(([, t]) => t === s.id).length;
        const can = pickable(s.id);
        return h(
          'button',
          {
            type: 'button',
            disabled: !can,
            class: `seat ${s.alive ? '' : 'dead'} ${s.away ? 'away' : ''} ${can ? 'can' : ''} ${this.sel === s.id || m?.acted === s.id || m?.votes === s.id ? 'sel' : ''} ${v.accused === s.id ? 'accused' : ''} ${v.mates.includes(s.id) ? 'mate' : ''}`,
            onclick: () => ((this.sel = s.id), this.draw()),
          },
          this.face(s.id, s.look),
          h('span', {}, s.nickname),
          s.id === this.me && s.alive ? h('em', { class: 'me' }, '나') : s.role && s.id !== this.me ? h('em', { class: MAFIA_SIDE(s.role) === 'mafia' ? 'bad' : MAFIA_SIDE(s.role) === 'solo' ? 'solo' : 'good' }, MAFIA_ROLE_NAME[s.role]) : !s.alive ? h('em', {}, '탈락') : s.role && v.phase === 'end' ? h('em', {}, MAFIA_ROLE_NAME[s.role]) : chk ? h('em', { class: chk.mafia ? 'bad' : 'good' }, chk.mafia ? '마피아' : '마피아 아님') : v.mates.includes(s.id) ? h('em', { class: 'bad' }, '동료') : null,
          v.tally?.[s.id] ? h('i', { class: 'votes' }, `${v.tally[s.id]}표`) : picks ? h('i', { class: 'votes' }, `지목 ${picks}`) : s.voted ? h('i', { class: 'votes ok' }, '완료') : null,
        );
      }),
    );
    const out: (Node | null)[] = [v.news ? h('p', { class: 'mf-news' }, v.news) : null];
    if (m?.alive) {
      if (v.phase === 'night') {
        if (!m.canAct) out.push(h('p', { class: 'dim' }, m.role === 'reporter' && v.day < 2 ? '취재는 둘째 날 밤부터 할 수 있어요.' : '모두 잠든 밤이에요. 아침을 기다려주세요.'));
        else {
          const verb = VERB[m.role] ?? '선택';
          if (!(m.role === 'police' && m.acted !== null)) out.push(h('button', { type: 'button', class: 'btn main wide', disabled: this.sel === null, onclick: () => this.sel !== null && void this.ga({ t: 'pick', id: this.sel }) }, this.sel === null ? `${verb}할 사람을 고르세요` : `${this.name(this.sel)} ${verb}하기`));
          if (m.canSkip) out.push(btn('오늘은 아껴두기', () => void this.ga({ t: 'skip' }), 'wide'));
          if (m.acted !== null) out.push(h('p', { class: 'dim' }, `${this.name(m.acted)} 님을 골랐어요.${m.role === 'police' ? '' : ' 아침이 되기 전까지 바꿀 수 있어요.'}`));
        }
      } else if (v.phase === 'vote' || v.phase === 'revote') {
        if (m.votes === null)
          out.push(
            h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn main grow', disabled: this.sel === null, onclick: () => this.sel !== null && void this.ga({ t: 'vote', id: this.sel }) }, this.sel === null ? '의심되는 사람을 고르세요' : `${this.name(this.sel)}에게 투표`)),
          );
        else out.push(h('p', { class: 'dim' }, '투표했어요. 다른 사람을 기다리는 중…'));
      } else if (v.phase === 'final' && v.accused !== this.me) {
        if (m.votes === null) out.push(h('div', { class: 'row' }, btn('탈락 찬성', () => void this.ga({ t: 'yes', v: true }), 'warn grow'), btn('반대', () => void this.ga({ t: 'yes', v: false }), 'grow')));
        else out.push(h('p', { class: 'dim' }, '의견을 냈어요.'));
      } else if (v.phase === 'day') out.push(h('div', { class: 'row between' }, h('span', { class: 'dim' }, '채팅이나 말로 이야기해보세요.'), btn(`토론 끝내기 ${v.skip.n}/${v.skip.need}`, () => void this.ga({ t: 'skip' }), 'sm')));
      else if (v.phase === 'defense' && v.accused === this.me) out.push(h('div', { class: 'row between' }, h('span', { class: 'dim' }, '마지막으로 하고 싶은 말을 채팅에 적어주세요.'), btn('변론 끝', () => void this.ga({ t: 'skip' }), 'sm')));
      else if (v.phase === 'defense') out.push(h('p', { class: 'dim' }, `${this.name(v.accused)} 님의 이야기를 들어보세요.`));
    }
    if (v.memo.length) out.push(h('div', { class: 'mf-memo' }, h('small', {}, '나만 아는 것'), ...v.memo.slice(-5).map((t) => h('p', {}, t))));
    out.push(h('p', { class: 'mf-cast' }, '이번 판 직업', ...(Object.keys(MAFIA_ROLE_NAME) as MafiaRole[]).filter((r) => v.cast[r]).sort((a, b) => CAST.indexOf(MAFIA_SIDE(a)) - CAST.indexOf(MAFIA_SIDE(b))).map((r) => h('span', { class: `c-${MAFIA_SIDE(r)}` }, v.cast[r]! > 1 ? `${MAFIA_ROLE_NAME[r]} ${v.cast[r]}` : MAFIA_ROLE_NAME[r]))));
    fill(this.act, ...out);
  }
}

// ------------------------------------------------------------------ 라이어

export class LiarUi extends TableView {
  private v: LiarView | null = null;
  private card = h('div', { class: 'liar-card' });
  private seats = h('div', { class: 'mf-seats' });
  private act = h('div', { class: 'mf-act' });
  private input = h('input', { class: 'field', maxlength: 24, 'aria-label': '입력', autocomplete: 'off' });

  constructor(app: App) {
    super(app, 'liar');
    this.el.append(this.card, this.seats, this.act);
  }
  view(g: GameView) {
    const v = g as LiarView;
    const was = this.v;
    this.v = v;
    if (was && was.phase !== v.phase) {
      this.input.value = '';
      if (v.phase === 'vote') sfx('mafia.vote');
    }
    const spec = !v.seats.some((s) => s.id === this.me);
    const nm = (id: number | null) => v.seats.find((s) => s.id === id)?.nickname ?? '';
    fill(
      this.card,
      h('small', {}, `주제 · ${v.category}`),
      h('h2', {}, v.phase === 'end' ? v.word ?? '' : spec ? '관전 중' : v.isLiar ? '당신이 라이어!' : v.word ?? ''),
      h('p', {}, v.phase === 'end' ? `라이어는 ${nm(v.liar)} 님이었어요.${v.guess ? ` 정답 추측: ${v.guess}` : ''}` : v.isLiar ? '제시어를 아는 척 설명하고 정체를 숨기세요.' : spec ? '제시어는 게임이 끝나면 공개돼요.' : '너무 쉽게 말하면 라이어가 눈치채요.'),
    );
    const voting = v.phase === 'vote' && !spec && v.myVote === null;
    fill(
      this.seats,
      ...v.seats.map((s) =>
        h(
          'button',
          { type: 'button', disabled: !voting || s.id === this.me, class: `seat wide ${v.turn === s.id ? 'turn' : ''} ${voting && s.id !== this.me ? 'can' : ''} ${v.myVote === s.id ? 'sel' : ''} ${v.accused === s.id ? 'accused' : ''} ${s.away ? 'away' : ''}`, onclick: () => void this.ga({ t: 'vote', id: s.id }) },
          this.face(s.id, s.look),
          h('div', { class: 'grow' }, h('span', {}, s.nickname + (s.id === this.me ? ' (나)' : '')), h('p', { class: 'hint' }, s.hint ?? (v.turn === s.id ? '설명하는 중…' : ''))),
          v.tally?.[s.id] ? h('i', { class: 'votes' }, `${v.tally[s.id]}표`) : s.voted ? h('i', { class: 'votes ok' }, '투표함') : null,
        ),
      ),
    );
    const form = (ph: string, label: string, fn: (t: string) => void) => {
      this.input.placeholder = ph;
      return h('form', { class: 'row', onsubmit: (e) => (e.preventDefault(), this.input.value.trim() && fn(this.input.value.trim())) }, this.input, h('button', { type: 'submit', class: 'btn main' }, label));
    };
    const focused = document.activeElement === this.input;
    const key = `${v.phase}${v.turn}${v.myVote}${v.skip.n}${v.news}`;
    if (this.act.dataset.key !== key) {
      this.act.dataset.key = key;
      fill(
        this.act,
        v.news ? h('p', { class: 'mf-news' }, v.news) : null,
        spec
          ? null
          : v.phase === 'hint' && v.turn === this.me
            ? form('제시어를 한마디로 설명', '말하기', (text) => void this.ga({ t: 'hint', text }))
            : v.phase === 'talk'
              ? h('div', { class: 'row between' }, h('span', { class: 'dim' }, '누가 라이어인지 이야기해보세요.'), btn(`바로 투표 ${v.skip.n}/${v.skip.need}`, () => void this.ga({ t: 'skip' }), 'sm'))
              : v.phase === 'vote'
                ? h('p', { class: 'dim' }, v.myVote === null ? '라이어 같은 사람을 눌러주세요.' : '투표했어요.')
                : v.phase === 'guess'
                  ? v.isLiar
                    ? form('제시어는 무엇일까요?', '정답', (text) => void this.ga({ t: 'guess', text }))
                    : h('p', { class: 'dim' }, '라이어가 제시어를 맞히면 역전이에요!')
                  : null,
      );
      if (focused || (v.phase === 'hint' && v.turn === this.me)) this.input.focus();
    }
  }
}

// ------------------------------------------------------------------ 가위바위보 (졸업전시 그래픽)

export class RpsUi extends TableView {
  private v: RpsView | null = null;
  private board = h('div', { class: 'rps-board' });
  private hands = h('div', { class: 'rps-hands' });
  private msg = h('div', { class: 'rps-msg', role: 'status' });

  constructor(app: App) {
    super(app, 'rps');
    this.el.append(
      h('div', { class: 'rps-line', 'aria-hidden': 'true' }, h('i', { style: `background-image:url(${workImg('line0')})` })),
      h('div', { class: 'rps-title' }, ...['w-gawi', 'w-bawi', 'w-bo'].map((w) => h('img', { src: `/expo/${w}.png`, alt: '' }))),
      this.board,
      this.msg,
      this.hands,
    );
  }
  view(g: GameView) {
    const v = g as RpsView;
    const was = this.v;
    this.v = v;
    if (v.phase === 'reveal' && was?.phase !== 'reveal') sfx('rps.show');
    const mine = v.seats.find((s) => s.id === this.me);
    const alive = v.seats.filter((s) => s.alive);
    const seat = (s: RpsView['seats'][number], big: boolean) =>
      h(
        'div',
        { class: `rps-seat ${big ? 'big' : ''} ${s.alive ? '' : 'out'} ${s.won === true ? 'won' : s.won === false ? 'lost' : ''}` },
        h(
          'div',
          { class: `rps-bubble ${s.hand !== null ? 'open' : ''}` },
          s.hand !== null ? h('img', { src: `/expo/${HANDS[s.hand].img}.png`, alt: HANDS[s.hand].ko }) : h('b', {}, !s.alive ? '관전' : s.picked ? '준비 완료' : '고르는 중'),
          s.hand !== null && s.auto ? h('small', {}, '자동') : null,
        ),
        this.face(s.id, s.look, big ? 3 : 2),
        h('span', {}, s.nickname + (s.id === this.me ? ' (나)' : '')),
        v.mode === 'duo' ? h('div', { class: 'rps-score', 'aria-label': `${s.score}승` }, ...[0, 1].map((i) => h('i', { class: s.score > i ? 'on' : '' }))) : null,
      );
    this.board.className = `rps-board ${v.mode}`;
    fill(this.board, ...v.seats.map((s) => seat(s, v.mode === 'duo')));

    const r = v.phase === 'reveal' || v.phase === 'end';
    let icon = '';
    let title = `${v.round}번째 판`;
    let sub = v.mode === 'duo' ? '3판 2선승' : `남은 사람 ${alive.length}명`;
    if (v.phase === 'end') {
      const w = v.seats.find((s) => s.id === v.winner);
      icon = 'i-trophy';
      title = w ? `${w.nickname} 님 승리!` : '끝!';
      sub = v.totalDraws ? `그 사이 비긴 횟수 ${v.totalDraws}번. 함께 나아간 순간이에요.` : '멋진 승부였어요.';
    } else if (r && v.outcome === 'draw') {
      icon = 'i-balance';
      title = '비겼어요!';
      sub = ['비김은 협력. 한 번 더 가요!', '마음이 통했네요. 다시!', '이 정도면 텔레파시예요.', '또 비겼어요. 나란히 나아가는 중!'][Math.min(3, Math.max(0, v.draws - 1))];
    } else if (r && mine) {
      icon = mine.won ? 'i-trophy' : mine.won === false ? 'i-mountain' : '';
      title = mine.won ? '이겼어요!' : mine.won === false ? '졌어요' : '관전 중';
      sub = mine.won ? '하나의 성취!' : mine.won === false ? '이번 좌절도 다음 판의 패가 돼요.' : '';
    } else if (v.banned !== null) {
      title = '하나 빼기!';
      sub = `계속 비겨서 이번 판은 ${HANDS[v.banned].ko} 없이 겨뤄요.`;
    }
    fill(this.msg, icon ? h('img', { src: `/expo/${icon}.png`, alt: '' }) : null, h('strong', {}, title), h('span', {}, sub));

    const can = v.phase === 'pick' && !!mine?.alive;
    this.hands.classList.toggle('hidden', !mine?.alive || v.phase === 'end');
    fill(
      this.hands,
      ...([0, 1, 2] as Hand[]).map((i) =>
        h(
          'button',
          { type: 'button', disabled: !can || v.banned === i, class: v.myHand === i ? 'on' : v.myHand !== null && beats(v.myHand, i) ? 'weak' : '', onclick: () => void this.ga({ t: 'hand', h: i }), 'aria-label': HANDS[i].ko },
          h('img', { class: 'hd', src: `/expo/${HANDS[i].img}.png`, alt: '' }),
          h('img', { class: 'wd', src: `/expo/${HANDS[i].word}.png`, alt: '' }),
          h('small', {}, HANDS[i].en),
        ),
      ),
    );
  }
}

// ------------------------------------------------------------------ 오목

export class OmokUi extends TableView {
  private v: OmokView | null = null;
  private cv = h('canvas', { class: 'omok-board', width: 440, height: 440, 'aria-label': '오목판' });
  private top = h('div', { class: 'omok-players' });
  private act = h('div', { class: 'mf-act' });
  private hover: number | null = null;

  constructor(app: App) {
    super(app, 'omok');
    this.el.append(this.top, this.cv, this.act);
    this.cv.addEventListener('click', (e) => {
      const v = this.v;
      const me = v?.players.find((p) => p.id === this.me);
      if (!v || !me || v.winner || v.turn !== me.stone) return;
      const r = this.cv.getBoundingClientRect();
      const st = r.width / (v.size + 1);
      const x = Math.round((e.clientX - r.left) / st) - 1;
      const y = Math.round((e.clientY - r.top) / st) - 1;
      if (x < 0 || y < 0 || x >= v.size || y >= v.size) return;
      const i = y * v.size + x;
      if (v.board[i]) return;
      // 손가락으로 잘못 놓지 않도록: 한 번 누르면 미리보기, 다시 누르거나 버튼으로 확정
      if (this.hover === i || matchMedia('(hover: hover)').matches) return void this.put(i);
      this.hover = i;
      this.draw();
    });
  }
  private put(i: number) {
    this.hover = null;
    void this.ga({ t: 'stone', i });
  }
  view(g: GameView) {
    const v = g as OmokView;
    if (this.v && this.v.last !== v.last && v.last >= 0) sfx('stone');
    this.v = v;
    if (this.hover !== null && v.board[this.hover]) this.hover = null;
    this.draw();
  }
  private draw() {
    const v = this.v!;
    const me = v.players.find((p) => p.id === this.me);
    const myTurn = !v.winner && me?.stone === v.turn;
    fill(this.top, ...v.players.map((p) => h('div', { class: `seat wide ${!v.winner && v.turn === p.stone ? 'turn' : ''}` }, this.face(p.id, p.look), h('span', { class: 'grow' }, p.nickname), h('i', { class: `stone s${p.stone}` }))));
    const c = this.cv.getContext('2d')!;
    const S = 440 / (v.size + 1);
    const R = (x: number, y: number, w: number, hh: number, col: string) => {
      c.fillStyle = col;
      c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(hh));
    };
    R(0, 0, 440, 440, '#573b26');
    R(6, 6, 428, 428, '#c79a6c');
    for (let y = 6; y < 434; y += 14) R(6, y, 428, 1, y % 4 ? '#bd8f60' : '#d1a676');
    for (let i = 1; i <= v.size; i++) {
      R(S, i * S - 1, S * (v.size - 1), 2, '#7d5838');
      R(i * S - 1, S, 2, S * (v.size - 1), '#7d5838');
    }
    for (const a of [3, 6, 9]) for (const b of [3, 6, 9]) R((a + 1) * S - 3, (b + 1) * S - 3, 6, 6, '#573b26');
    const stone = (i: number, s: number, alpha = 1) => {
      const cx = ((i % v.size) + 1) * S;
      const cy = (Math.floor(i / v.size) + 1) * S;
      const r = 13;
      c.globalAlpha = alpha;
      for (let y = -r; y <= r; y += 2) {
        const w = Math.floor(Math.sqrt(r * r - y * y) / 2) * 2;
        R(cx - w, cy + y + 2, w * 2, 2, 'rgba(60,36,18,0.35)');
        R(cx - w, cy + y, w * 2, 2, s === 1 ? (y > 5 ? '#12151c' : '#262c38') : y > 5 ? '#bfc6cc' : '#eef2f4');
      }
      R(cx - 6, cy - 8, 6, 3, s === 1 ? '#5a6478' : '#ffffff');
      c.globalAlpha = 1;
    };
    v.board.forEach((s, i) => s && stone(i, s));
    if (v.last >= 0 && v.board[v.last]) R(((v.last % v.size) + 1) * S - 3, (Math.floor(v.last / v.size) + 1) * S - 3, 6, 6, '#d4695c');
    for (const i of v.line) R(((i % v.size) + 1) * S - 5, (Math.floor(i / v.size) + 1) * S - 5, 10, 10, '#d9a65d');
    if (this.hover !== null && me) stone(this.hover, me.stone, 0.6);
    fill(
      this.act,
      h('p', { class: 'mf-news' }, v.winner === 3 ? '비겼어요.' : v.winner ? `${v.players.find((p) => p.stone === v.winner)?.nickname} 님 승리!` : myTurn ? '내 차례예요.' : `${v.players.find((p) => p.stone === v.turn)?.nickname ?? ''} 님 차례`),
      me && !v.winner ? h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn main grow', disabled: this.hover === null || !myTurn, onclick: () => this.hover !== null && this.put(this.hover) }, this.hover === null ? '놓을 자리를 누르세요' : '여기에 놓기'), btn('기권', () => void this.ga({ t: 'resign' }), '')) : null,
    );
  }
}

// ------------------------------------------------------------------ 발굴 작업실

const DW = 320;
const DH = 200;
const PIECE_COLORS = [
  ['#8ba0b2', '#c3d1dc', '#55687a'],
  ['#8e8a82', '#b5b1a8', '#635f58'],
  ['#a87b52', '#c79a6c', '#6d4a2e'],
  ['#86b5bd', '#d6eef0', '#4f7f88'],
  ['#b9783d', '#e0a967', '#7a4a20'],
];
const GEM_COLORS = ['#9aa3ad', '#b9a5d8', '#d4505a', '#4fae7c', '#4a7fd0', '#d9f2f7', '#e0b050', '#f1c27a'];
const artCache = new Map<string, HTMLCanvasElement>();
function pieceArt(k: number, v: number) {
  const key = `${k}:${v}`;
  let c = artCache.get(key);
  if (c) return c;
  if (k >= 10) {
    const col = GEM_COLORS[k - 10];
    c = make(16, 16, (_g, R) => {
      const o = '#141a24';
      const rows = k === 16 ? ['....######....', '...#LLLLLL#...', '...#LccccL#...', '....#LccL#....', '.....#cc#.....', '....#cccc#....', '...#cccccc#...', '...########...'] : k === 17 ? ['..##......##..', '.#cc#....#cc#.', '.#cc######cc#.', '.#cLcccccccc#.', '.#cc#cccc#cc#.', '.#cccc##cccc#.', '..#cccccccc#..', '...########...'] : ['....######....', '..##LLccdd##..', '.#LLLLccdddd#.', '.##########d#.', '..#LLccccdd#..', '...#LccccD#...', '....#LccD#....', '.....####.....'];
      rows.forEach((r, j) => [...r].forEach((ch, i) => ch !== '.' && R(1 + i, 2 + j * 1.5, 1, 2, ch === '#' ? o : ch === 'L' ? '#ffffff' : ch === 'c' ? col : shade(col))));
    });
  } else {
    const [a, l, d] = PIECE_COLORS[k];
    c = make(26, 26, (_g, R) => {
      const o = '#1c1712';
      const B = (x: number, y: number, w: number, hh: number) => {
        R(x - 1, y - 1, w + 2, hh + 2, o);
        R(x, y, w, hh, a);
        R(x, y, w, 1, l);
        R(x, y, 1, hh, l);
        R(x, y + hh - 1, w, 1, d);
      };
      if (k === 0) {
        if (v === 0) {
          B(4, 10, 18, 5);
          R(7, 11, 2, 2, d);
          R(17, 11, 2, 2, d);
        } else if (v === 1) {
          B(6, 6, 14, 14);
          R(10, 10, 6, 6, o);
          R(11, 11, 4, 4, d);
        } else {
          B(11, 3, 4, 20);
          B(8, 3, 10, 4);
        }
      } else if (k === 1) {
        const w = [18, 14, 20][v];
        const hh = [13, 15, 10][v];
        B(13 - w / 2, 13 - hh / 2, w, hh);
        R(13 - w / 2, 13 - hh / 2, 2, 2, o);
        R(13 + w / 2 - 2, 13 - hh / 2, 2, 2, o);
        R(12, 11, 5, 1, d);
        R(9, 15, 4, 1, l);
      } else if (k === 2) {
        B(v === 2 ? 8 : 3, v === 2 ? 3 : 9, v === 2 ? 8 : 20, v === 2 ? 20 : 7);
        if (v !== 2) {
          R(5, 11, 12, 1, d);
          R(9, 13, 11, 1, d);
        } else {
          R(10, 6, 1, 13, d);
          R(13, 8, 1, 12, d);
        }
      } else if (k === 3) {
        if (v === 0) {
          B(10, 8, 7, 14);
          B(12, 3, 3, 5);
        } else {
          B(6, 7, 14, 12);
          R(17, 7, 3, 3, o);
          R(6, 16, 3, 3, o);
        }
        R(11, 10, 2, 6, '#ffffff');
      } else {
        B(7, 7, 12, 12);
        for (const [x, y] of [[11, 3], [11, 20], [3, 11], [20, 11]]) B(x, y, 3, 3);
        R(11, 11, 4, 4, o);
      }
    });
  }
  artCache.set(key, c);
  return c;
}
function shade(c: string) {
  const n = parseInt(c.slice(1), 16);
  return `rgb(${[16, 8, 0].map((s) => Math.round(((n >> s) & 255) * 0.68)).join(',')})`;
}

export class DigUi extends TableView {
  private v: DigView | null = null;
  private cv = h('canvas', { class: 'dig-table', width: DW * 2, height: DH * 2, 'aria-label': '작업대' });
  private bins = h('div', { class: 'dig-bins' });
  private stat = h('div', { class: 'g-stat' });
  private gems = h('div', { class: 'dig-gems' });
  private tip = h('p', { class: 'dim' });
  private drag: { p: DigPiece; dx: number; dy: number; ox: number; oy: number; moved: boolean } | null = null;
  private sel: number | null = null;
  private raf = 0;

  constructor(app: App) {
    super(app, 'dig');
    this.el.append(this.stat, this.cv, this.tip, this.bins, this.gems);
    this.cv.addEventListener('pointerdown', this.down);
    this.cv.addEventListener('pointermove', this.move);
    this.cv.addEventListener('pointerup', this.up);
    this.cv.addEventListener('pointercancel', this.up);
    this.unsubs.push(app.store.on('delta', (d) => this.delta(d)), () => cancelAnimationFrame(this.raf));
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      this.draw();
    };
    this.raf = requestAnimationFrame(loop);
  }
  private at(e: PointerEvent) {
    const r = this.cv.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * DW, y: ((e.clientY - r.top) / r.height) * DH };
  }
  private down = (e: PointerEvent) => {
    const v = this.v;
    if (!v || !v.players[this.me ?? -1]) return;
    const q = this.at(e);
    for (let i = v.pieces.length - 1; i >= 0; i--) {
      const p = v.pieces[i];
      if (Math.hypot(p.x - q.x, p.y - q.y) > 12) continue;
      if (p.k >= 10) return void this.ga({ t: 'gem', id: p.id });
      this.cv.setPointerCapture(e.pointerId);
      this.drag = { p, dx: p.x - q.x, dy: p.y - q.y, ox: p.x, oy: p.y, moved: false };
      this.sel = p.id;
      sfx('dig.pick');
      this.hint();
      return;
    }
    this.sel = null;
    this.hint();
  };
  private move = (e: PointerEvent) => {
    const d = this.drag;
    if (!d) return;
    const q = this.at(e);
    d.p.x = q.x + d.dx;
    d.p.y = q.y + d.dy;
    if (Math.hypot(d.p.x - d.ox, d.p.y - d.oy) > 5) d.moved = true;
    const b = this.binAt(e);
    [...this.bins.children].forEach((c, i) => c.classList.toggle('hot', i === b));
  };
  private binAt(e: PointerEvent) {
    return [...this.bins.children].findIndex((c) => {
      const r = c.getBoundingClientRect();
      return e.clientX >= r.left - 4 && e.clientX <= r.right + 4 && e.clientY >= r.top - 10 && e.clientY <= r.bottom + 10;
    });
  }
  private up = (e: PointerEvent) => {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    [...this.bins.children].forEach((c) => c.classList.remove('hot'));
    const b = this.binAt(e);
    const back = () => {
      d.p.x = d.ox;
      d.p.y = d.oy;
    };
    if (d.moved && b >= 0) void this.put(d.p, b, back);
    else if (d.moved && this.v?.mode === 'search' && Math.hypot(d.p.x - d.ox, d.p.y - d.oy) > 46) void this.put(d.p, d.p.k, back);
    else back();
  };
  private async put(p: DigPiece, bin: number, back: () => void) {
    if (!(await this.ga({ t: 'sort', id: p.id, bin }))) back();
    else if (this.sel === p.id) this.sel = null;
    this.hint();
  }
  private hint() {
    const v = this.v;
    if (!v) return;
    this.tip.textContent = v.clearedAt ? '모두 정리했어요! 새 상자가 오는 중…' : this.sel !== null ? '상자를 눌러도 담을 수 있어요.' : v.mode === 'search' ? '잡동사니를 옆으로 치우고 밑에 숨은 보석을 눌러 주우세요.' : '같은 종류의 상자로 끌어다 담아주세요.';
  }
  view(g: GameView) {
    const v = g as DigView;
    this.v = v;
    this.drag = null;
    if (this.sel !== null && !v.pieces.some((p) => p.id === this.sel)) this.sel = null;
    if (!this.bins.children.length)
      DIG_BINS.forEach((n, i) =>
        this.bins.append(
          h('button', { type: 'button', onclick: () => {
            const p = this.v?.pieces.find((x) => x.id === this.sel);
            if (p) void this.put(p, i, () => {});
            else this.app.toast('먼저 물건을 눌러 고르세요.');
          } }, pieceArt(i, 0), h('span', {}, n)),
        ),
      );
    this.stats();
    this.hint();
  }
  private stats() {
    const v = this.v!;
    const my = v.work[this.me ?? -1] ?? 0;
    const done = v.total - v.pieces.length;
    fill(this.stat, h('b', {}, my >= v.goal ? '활동 인증 완료' : `인증까지 ${v.goal - my}`), h('div', { class: 'g-bar' }, h('i', { style: `width:${(done / v.total) * 100}%` })), h('span', {}, `남은 물건 ${v.pieces.length}`));
    const c = new Map<number, number>();
    for (const x of v.gems) c.set(x.k, (c.get(x.k) ?? 0) + 1);
    fill(this.gems, ...[...c].sort((a, b) => b[0] - a[0]).map(([k, n]) => h('span', {}, copy(pieceArt(10 + k, 0)), `${GEMS[k]} ${n}`)));
  }
  private delta(d: GameDelta) {
    const v = this.v;
    if (!v || (d.k !== 'piece' && d.k !== 'gem')) return;
    v.pieces = v.pieces.filter((p) => p.id !== d.id);
    if (this.drag?.p.id === d.id) this.drag = null;
    if (d.k === 'piece') v.work[d.by] = d.work;
    else {
      v.gems.push({ by: d.by, k: d.gem });
      v.work[d.by] = (v.work[d.by] ?? 0) + 2;
      const n = v.players[d.by]?.[0];
      this.app.toast(d.by === this.me ? `${GEMS[d.gem]}을(를) 찾았어요!` : `${n} 님이 ${GEMS[d.gem]} 발견!`);
    }
    this.stats();
  }
  private draw() {
    const v = this.v;
    if (!v) return;
    const g = this.cv.getContext('2d')!;
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(table(), 0, 0);
    for (const p of v.pieces) {
      if (this.drag?.p === p) continue;
      this.piece(g, p, p.id === this.sel);
    }
    if (this.drag) this.piece(g, this.drag.p, true);
  }
  private piece(g: CanvasRenderingContext2D, p: DigPiece, sel: boolean) {
    const a = pieceArt(p.k, p.v);
    g.save();
    g.translate(Math.round(p.x), Math.round(p.y) - (sel ? 3 : 0));
    g.globalAlpha = 0.3;
    g.fillStyle = '#1c120a';
    g.fillRect(-9, 6 + (sel ? 4 : 0), 18, 4);
    g.globalAlpha = 1;
    g.rotate(((p.r % 4) * Math.PI) / 2);
    g.drawImage(a, -a.width / 2, -a.height / 2);
    g.restore();
    if (p.k >= 10 && Math.floor(performance.now() / 260 + p.id) % 9 === 0) {
      g.fillStyle = '#fff';
      g.fillRect(p.x - 1, p.y - 8, 1, 5);
      g.fillRect(p.x - 3, p.y - 6, 5, 1);
    }
  }
}
function copy(c: HTMLCanvasElement) {
  const o = h('canvas', { width: c.width, height: c.height });
  o.getContext('2d')!.drawImage(c, 0, 0);
  return o;
}
let tableImg: HTMLCanvasElement | null = null;
function table() {
  return (tableImg ??= make(DW, DH, (g, R) => {
    R(0, 0, DW, DH, '#573b26');
    R(4, 4, DW - 8, DH - 8, '#7d5838');
    for (let y = 4; y < DH - 4; y += 24) {
      R(4, y, DW - 8, 1, '#5f422a');
      for (let x = 10; x < DW - 20; x += 37) R(x + ((y * 7) % 23), y + 8 + (x % 9), 18, 1, '#73502f');
    }
    R(4, 4, DW - 8, 2, '#a87b52');
    const gr = g.createRadialGradient(DW / 2, DH / 2, 10, DW / 2, DH / 2, 170);
    gr.addColorStop(0, 'rgba(255,214,140,0.22)');
    gr.addColorStop(1, 'rgba(20,14,10,0.35)');
    g.fillStyle = gr;
    g.fillRect(0, 0, DW, DH);
  }));
}
