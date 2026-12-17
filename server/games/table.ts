/** 테이블 게임: 라이어 · 오목 · 트리 사목 · 카드 짝 맞추기 · 가위바위보 */
import { beats, STAR_CARD, type FourView, type GameAct, type GameChat, type Hand, type LiarPhase, type LiarView, type OmokView, type PairsView, type RpsView } from '../../shared/level';
import type { ActResult } from '../../shared/protocol';
import { sanitizeText } from '../validation';
import { Engine, fail, OK, shuffle, type GP, type Host } from './base';
import { drawWord } from './words';

const FAST = Number(process.env.GAME_FAST ?? 1) || 1;

// ------------------------------------------------------------------ 라이어

const LSEC: Record<LiarPhase, number> = { word: 8, hint: 25, talk: 60, vote: 20, guess: 20, end: 9999 };

export class LiarGame extends Engine {
  private order: (GP & { hint: string | null; gone: boolean; acts: number })[];
  private phase: LiarPhase = 'word';
  private endsAt = 0;
  private turn = 0;
  private liar: number;
  private word: string;
  private category: string;
  private votes = new Map<number, number>();
  private skips = new Set<number>();
  private accused: number | null = null;
  private tally: Record<number, number> | null = null;
  private guess: string | null = null;
  private news = '제시어를 확인하세요.';

  constructor(host: Host, list: GP[]) {
    super(host, list);
    this.order = shuffle(list).map((p) => ({ ...p, hint: null, gone: false, acts: 0 }));
    this.liar = list[Math.floor(Math.random() * list.length)].id;
    const w = drawWord();
    this.word = w.word;
    this.category = w.category;
  }
  override start() {
    this.go('word');
  }
  private go(p: LiarPhase) {
    this.phase = p;
    this.endsAt = Date.now() + (LSEC[p] * 1000) / FAST;
    this.host.views();
  }
  private say(t: string) {
    this.news = t;
    this.host.chat({ from: 0, nickname: '진행', text: t, ch: 'sys' });
  }
  private active() {
    return this.order.filter((o) => !o.gone);
  }
  private here() {
    return this.active().filter((o) => !this.away.has(o.id));
  }
  override tick(now: number) {
    if (this.phase === 'end') return;
    const done =
      (this.phase === 'vote' && this.here().length > 0 && this.here().every((o) => this.votes.has(o.id))) ||
      (this.phase === 'talk' && this.skips.size > this.here().length / 2);
    if (now >= this.endsAt || done) this.next();
  }
  private next() {
    if (this.phase === 'word') {
      this.turn = -1;
      return this.nextTurn();
    }
    if (this.phase === 'hint') {
      const cur = this.order[this.turn];
      if (cur && cur.hint === null) cur.hint = '(시간 초과)';
      return this.nextTurn();
    }
    if (this.phase === 'talk') {
      this.say('라이어로 의심되는 사람에게 투표하세요.');
      return this.go('vote');
    }
    if (this.phase === 'vote') return this.count();
    if (this.phase === 'guess') return this.end(false);
  }
  private nextTurn() {
    do this.turn++;
    while (this.order[this.turn]?.gone);
    if (this.turn >= this.order.length) {
      this.say('힌트가 모두 나왔어요. 누가 라이어일까요? 자유롭게 이야기하세요.');
      return this.go('talk');
    }
    this.news = `${this.order[this.turn].nickname} 님의 차례예요.`;
    this.go('hint');
  }
  private count() {
    const t: Record<number, number> = {};
    for (const [, v] of this.votes) t[v] = (t[v] ?? 0) + 1;
    this.tally = t;
    const max = Math.max(0, ...Object.values(t));
    const top = Object.keys(t).map(Number).filter((k) => t[k] === max);
    if (!max || top.length > 1) {
      this.say('의견이 갈렸어요. 라이어를 찾지 못했어요!');
      return this.end(true);
    }
    this.accused = top[0];
    if (this.accused !== this.liar) {
      this.say(`${this.order.find((o) => o.id === this.accused)!.nickname} 님은 라이어가 아니었어요!`);
      return this.end(true);
    }
    this.say('라이어를 찾았어요! 라이어는 제시어를 맞혀 역전할 수 있어요.');
    this.go('guess');
  }
  private end(liarWins: boolean) {
    this.phase = 'end';
    this.over = true;
    this.host.views();
    const ln = this.order.find((o) => o.id === this.liar)!;
    const win = (id: number) => (id === this.liar) === liarWins;
    this.host.finish({
      result: {
        title: liarWins ? '라이어 승리' : '시민 승리',
        sub: `제시어는 ‘${this.word}’ · 라이어는 ${ln.nickname}${this.guess ? ` (추측: ${this.guess})` : ''}`,
        lines: this.order.map((o) => ({ id: o.id, name: o.nickname, text: o.id === this.liar ? '라이어' : o.hint ?? '', win: win(o.id) })),
      },
      done: this.active().filter((o) => o.acts > 0).map((o) => o.id),
      winners: this.active().filter((o) => win(o.id)).map((o) => o.id),
    });
  }
  override act(id: number, a: GameAct): ActResult {
    const me = this.order.find((o) => o.id === id && !o.gone);
    if (!me) return fail('관전 중이에요.');
    if (a.t === 'hint') {
      if (this.phase !== 'hint' || this.order[this.turn]?.id !== id) return fail('내 차례가 아니에요.');
      const text = sanitizeText(a.text, 30);
      if (!text) return fail('힌트를 입력해주세요.');
      if (id !== this.liar && text.replace(/\s/g, '').includes(this.word.replace(/\s/g, ''))) return fail('제시어를 그대로 말하면 안 돼요!');
      me.hint = text;
      me.acts++;
      this.nextTurn();
      return OK;
    }
    if (a.t === 'vote') {
      if (this.phase !== 'vote') return fail('투표 시간이 아니에요.');
      if (a.id === id || !this.active().some((o) => o.id === a.id)) return fail('다른 사람에게 투표해주세요.');
      this.votes.set(id, a.id);
      me.acts++;
      this.host.views();
      return OK;
    }
    if (a.t === 'skip') {
      if (this.phase !== 'talk') return fail('지금은 넘길 수 없어요.');
      this.skips.add(id);
      this.host.views();
      return OK;
    }
    if (a.t === 'guess') {
      if (this.phase !== 'guess' || id !== this.liar) return fail('라이어만 맞힐 수 있어요.');
      const text = sanitizeText(a.text, 20);
      if (!text) return fail('제시어를 입력해주세요.');
      this.guess = text;
      const norm = (s: string) => s.replace(/\s/g, '').toLowerCase();
      this.end(norm(text) === norm(this.word));
      return OK;
    }
    return fail('지금은 할 수 없어요.');
  }
  override chatChannel(id: number): { ch: GameChat['ch']; block?: string } {
    if (this.phase === 'end') return { ch: 'room' };
    if (!this.order.some((o) => o.id === id && !o.gone)) return { ch: 'room', block: '관전 중에는 채팅할 수 없어요.' };
    if (this.phase === 'hint' || this.phase === 'word') return { ch: 'room', block: '힌트 시간에는 차례대로 힌트만 쓸 수 있어요.' };
    return { ch: 'room' };
  }
  override leave(id: number) {
    const o = this.order.find((x) => x.id === id);
    if (o && !o.gone) {
      o.gone = true;
      if (this.phase !== 'end') {
        this.votes.delete(id);
        for (const [k, v] of this.votes) if (v === id) this.votes.delete(k);
        if (id === this.liar) {
          this.say('라이어가 자리를 떠났어요.');
          this.end(false);
        } else if (this.active().length < 3) {
          this.say('인원이 부족해서 게임을 마쳤어요.');
          this.end(true);
        } else if (this.phase === 'hint' && this.order[this.turn]?.id === id) this.nextTurn();
        else this.host.views();
      }
    }
    super.leave(id);
  }
  view(viewer: number | null): LiarView {
    const end = this.phase === 'end';
    const playing = this.order.some((o) => o.id === viewer && !o.gone);
    const isLiar = viewer === this.liar;
    return {
      g: 'liar', phase: this.phase, endsAt: this.endsAt, category: this.category,
      word: end || (playing && !isLiar) ? this.word : null,
      isLiar: playing && isLiar,
      seats: this.order.map((o) => ({ id: o.id, nickname: o.nickname, look: o.look, hint: o.hint, voted: this.votes.has(o.id), away: this.away.has(o.id) || o.gone })),
      turn: this.phase === 'hint' ? this.order[this.turn]?.id ?? null : null,
      myVote: viewer !== null ? this.votes.get(viewer) ?? null : null,
      accused: this.accused,
      tally: this.phase === 'vote' ? null : this.tally,
      liar: end || this.phase === 'guess' ? this.liar : null,
      guess: this.guess,
      skip: { n: this.skips.size, need: Math.floor(this.here().length / 2) + 1 },
      news: this.news,
    };
  }
}

// ------------------------------------------------------------------ 오목 · 트리 사목 (한 줄로 잇는 2인 게임)

abstract class LineGame extends Engine {
  protected board: number[];
  protected who: (GP & { stone: 1 | 2; moves: number })[];
  protected turn: 1 | 2 = 1;
  protected endsAt = 0;
  protected last = -1;
  protected winner: 0 | 1 | 2 | 3 = 0;
  protected line: number[] = [];

  constructor(host: Host, list: GP[], protected cols: number, protected rows: number, private goal: number, private turnMs: number, private colors: [string, string], private winText: string) {
    super(host, list);
    this.board = new Array<number>(cols * rows).fill(0);
    this.who = shuffle(list.slice(0, 2)).map((p, i) => ({ ...p, stone: (i + 1) as 1 | 2, moves: 0 }));
  }
  override start() {
    this.endsAt = Date.now() + this.turnMs / FAST;
    this.host.views();
  }
  override tick(now: number) {
    if (!this.over && now >= this.endsAt) {
      // 시간 초과: 상대에게 차례를 넘김 (세 번 연속이면 패배)
      const p = this.who.find((w) => w.stone === this.turn)!;
      this.miss[this.turn]++;
      if (this.miss[this.turn] >= 3) return this.end((3 - this.turn) as 1 | 2, `${p.nickname} 님이 자리를 비웠어요`);
      this.turn = (3 - this.turn) as 1 | 2;
      this.start();
    }
  }
  private miss: Record<1 | 2, number> = { 1: 0, 2: 0 };
  private end(w: 1 | 2 | 3, sub: string) {
    this.winner = w;
    this.over = true;
    this.host.views();
    const ok = this.who.filter((p) => p.moves >= 3 && this.players.has(p.id));
    this.host.finish({
      result: {
        title: w === 3 ? '무승부' : `${this.who.find((p) => p.stone === w)!.nickname} 승리`, sub,
        lines: this.who.map((p) => ({ id: p.id, name: p.nickname, text: this.colors[p.stone - 1], win: p.stone === w })),
      },
      done: ok.map((p) => p.id),
      winners: ok.filter((p) => p.stone === w).map((p) => p.id),
    });
  }
  override act(id: number, a: GameAct): ActResult {
    const p = this.who.find((w) => w.id === id);
    if (!p) return fail('관전 중이에요.');
    if (this.over) return fail('끝난 대국이에요.');
    if (a.t === 'resign') {
      this.end((3 - p.stone) as 1 | 2, '기권');
      return OK;
    }
    if (p.stone !== this.turn) return fail('상대 차례예요.');
    const i = this.cell(a);
    if (!Number.isInteger(i) || i < 0 || i >= this.board.length || this.board[i]) return fail('놓을 수 없는 자리예요.');
    this.board[i] = p.stone;
    p.moves++;
    this.miss[p.stone] = 0;
    this.last = i;
    const win = this.joined(i, p.stone);
    if (win) {
      this.line = win;
      this.end(p.stone, this.winText);
    } else if (this.board.every(Boolean)) this.end(3, '판이 가득 찼어요');
    else {
      this.turn = (3 - this.turn) as 1 | 2;
      this.start();
    }
    return OK;
  }
  /** 놓으려는 칸 번호 (-1 = 놓을 수 없음) */
  protected abstract cell(a: GameAct): number;
  private joined(i: number, s: number): number[] | null {
    const { cols, rows } = this;
    const x = i % cols;
    const y = Math.floor(i / cols);
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const line = [i];
      for (const k of [1, -1])
        for (let n = 1; n < cols; n++) {
          const nx = x + dx * n * k;
          const ny = y + dy * n * k;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || this.board[ny * cols + nx] !== s) break;
          line.push(ny * cols + nx);
        }
      if (line.length >= this.goal) return line;
    }
    return null;
  }
  override leave(id: number) {
    const p = this.who.find((w) => w.id === id);
    super.leave(id);
    if (p && !this.over) this.end((3 - p.stone) as 1 | 2, `${p.nickname} 님이 나갔어요`);
  }
  protected common() {
    return {
      board: this.board, players: this.who.map(({ id, nickname, look, stone }) => ({ id, nickname, look, stone })),
      turn: this.turn, endsAt: this.endsAt, last: this.last, winner: this.winner, line: this.line,
    };
  }
}

const SIZE = 13;
export class OmokGame extends LineGame {
  constructor(host: Host, list: GP[]) {
    super(host, list, SIZE, SIZE, 5, 30_000, ['흑', '백'], '다섯 개를 이었어요');
  }
  protected cell(a: GameAct) {
    return a.t === 'stone' ? a.i : -1;
  }
  view(): OmokView {
    return { g: 'omok', size: SIZE, ...this.common() };
  }
}

export class FourGame extends LineGame {
  constructor(host: Host, list: GP[]) {
    super(host, list, 7, 6, 4, 20_000, ['빨강', '금색'], '네 개를 이었어요');
  }
  /** 고른 줄에서 가장 아래 빈칸 */
  protected cell(a: GameAct) {
    if (a.t !== 'drop' || !Number.isInteger(a.c) || a.c < 0 || a.c >= this.cols) return -1;
    for (let y = this.rows - 1; y >= 0; y--) if (!this.board[y * this.cols + a.c]) return y * this.cols + a.c;
    return -1;
  }
  view(): FourView {
    return { g: 'four', cols: this.cols, rows: this.rows, ...this.common() };
  }
}

// ------------------------------------------------------------------ 카드 짝 맞추기

const FLIP_MS = 12_000 / FAST;
const SHOW_MS = 1500 / FAST;

export class PairsGame extends Engine {
  private cols: number;
  private faces: number[];
  private taken: number[];
  private open: number[] = [];
  private seats: (GP & { score: number; gone: boolean; flips: number; miss: number })[];
  private turn = 0;
  private phase: PairsView['phase'] = 'pick';
  private endsAt = 0;
  /** 아무도 뒤집지 않고 지나간 차례 */
  private idle = 0;

  constructor(host: Host, list: GP[]) {
    super(host, list);
    const pairs = list.length === 2 ? 10 : 12;
    this.cols = pairs === 10 ? 5 : 6;
    // 별 카드는 늘 들어감
    const kinds = [STAR_CARD, ...shuffle(Array.from({ length: STAR_CARD }, (_, i) => i)).slice(0, pairs - 1)];
    this.faces = shuffle([...kinds, ...kinds]);
    this.taken = this.faces.map(() => 0);
    this.seats = shuffle(list).map((p) => ({ ...p, score: 0, gone: false, flips: 0, miss: 0 }));
  }
  override start() {
    this.begin();
  }
  private begin() {
    const s = this.seats[this.turn];
    this.phase = 'pick';
    this.open = [];
    // 자리를 비운 사람의 차례는 짧게
    this.endsAt = Date.now() + (this.away.has(s.id) || s.miss >= 2 ? FLIP_MS / 4 : FLIP_MS);
    this.host.views();
  }
  private pass() {
    do this.turn = (this.turn + 1) % this.seats.length;
    while (this.seats[this.turn].gone);
    this.begin();
  }
  override tick(now: number) {
    if (this.over || now < this.endsAt) return;
    if (this.phase === 'pick') {
      this.seats[this.turn].miss++;
      if (++this.idle >= this.seats.length * 4) return this.finish();
    }
    this.pass();
  }
  override act(id: number, a: GameAct): ActResult {
    const s = this.seats[this.turn];
    if (!this.seats.some((x) => x.id === id && !x.gone)) return fail('관전 중이에요.');
    if (a.t !== 'flip' || this.over) return fail('지금은 할 수 없어요.');
    if (s.id !== id) return fail('다른 친구 차례예요.');
    if (this.phase !== 'pick') return fail('잠시만요.');
    if (!Number.isInteger(a.i) || a.i < 0 || a.i >= this.faces.length || this.taken[a.i] || this.open.includes(a.i)) return fail('뒤집을 수 없는 카드예요.');
    this.open.push(a.i);
    s.flips++;
    s.miss = 0;
    this.idle = 0;
    if (this.open.length === 2) {
      const [x, y] = this.open;
      if (this.faces[x] === this.faces[y]) {
        this.taken[x] = this.taken[y] = id;
        s.score += this.faces[x] === STAR_CARD ? 2 : 1;
        if (this.taken.every(Boolean)) this.finish();
        else this.begin();
        return OK;
      }
      this.phase = 'show';
      this.endsAt = Date.now() + SHOW_MS;
    }
    this.host.views();
    return OK;
  }
  private finish() {
    this.phase = 'end';
    this.over = true;
    this.open = [];
    this.host.views();
    const here = this.seats.filter((s) => !s.gone);
    const top = Math.max(0, ...here.map((s) => s.score));
    const win = here.filter((s) => top > 0 && s.score === top);
    const ok = here.filter((s) => s.flips >= 4).map((s) => s.id);
    this.host.finish({
      result: {
        title: !win.length ? '게임 종료' : win.length > 1 ? '공동 1등' : `${win[0].nickname} 승리`,
        sub: win.length ? `${top}점 · 별 카드는 2점` : '짝을 찾지 못했어요',
        lines: [...this.seats].sort((a, b) => b.score - a.score).map((s) => ({ id: s.id, name: s.nickname, text: s.gone ? '나감' : `${s.score}점`, win: win.includes(s) })),
      },
      done: ok,
      winners: win.map((s) => s.id).filter((id) => ok.includes(id)),
    });
  }
  override leave(id: number) {
    const k = this.seats.findIndex((x) => x.id === id);
    super.leave(id);
    if (k < 0 || this.seats[k].gone) return;
    this.seats[k].gone = true;
    if (this.over) return;
    if (this.seats.filter((s) => !s.gone).length < 2) this.finish();
    else if (this.turn === k) this.pass();
    else this.host.views();
  }
  view(): PairsView {
    return {
      g: 'pairs', cols: this.cols,
      // 덮인 카드의 그림은 누구에게도 보내지 않음
      cards: this.faces.map((f, i) => (this.taken[i] || this.open.includes(i) ? f : -1)),
      taken: this.taken, open: this.open, seats: this.seats.map(({ id, nickname, look, score, gone }) => ({ id, nickname, look, score, gone })),
      turn: this.seats[this.turn].id, phase: this.phase, endsAt: this.endsAt,
    };
  }
}

// ------------------------------------------------------------------ 가위바위보

const PICK_MS = 12_000 / FAST;
const REVEAL_MS = 3600 / FAST;

export class RpsGame extends Engine {
  private seats: (GP & { alive: boolean; score: number; hand: Hand | null; auto: boolean; acts: number; gone: boolean; won: boolean | null; lastHand: Hand | null })[];
  private mode: 'duo' | 'group';
  private phase: 'pick' | 'reveal' | 'end' = 'pick';
  private round = 1;
  private endsAt = 0;
  private draws = 0;
  private totalDraws = 0;
  private banned: Hand | null = null;
  private outcome: 'draw' | 'win' | null = null;
  private winner: number | null = null;

  constructor(host: Host, list: GP[]) {
    super(host, list);
    this.mode = list.length === 2 ? 'duo' : 'group';
    this.seats = list.map((p) => ({ ...p, alive: true, score: 0, hand: null, auto: false, acts: 0, gone: false, won: null, lastHand: null }));
  }
  override start() {
    this.pick();
  }
  private alive() {
    return this.seats.filter((s) => s.alive && !s.gone);
  }
  private pick() {
    this.phase = 'pick';
    this.outcome = null;
    // 5번 연속 비기면 '하나 빼기': 한 종류를 빼고 겨뤄 승부가 나기 쉽게
    this.banned = this.mode === 'group' && this.draws >= 5 ? (Math.floor(Math.random() * 3) as Hand) : null;
    for (const s of this.seats) {
      s.hand = null;
      s.auto = false;
      s.won = null;
    }
    this.endsAt = Date.now() + PICK_MS;
    this.host.views();
  }
  override tick(now: number) {
    if (this.over) return;
    if (this.phase === 'pick') {
      const al = this.alive();
      if (now >= this.endsAt || al.every((s) => s.hand !== null)) this.reveal();
    } else if (this.phase === 'reveal' && now >= this.endsAt) this.after();
  }
  private reveal() {
    const al = this.alive();
    for (const s of al)
      if (s.hand === null) {
        const opts = ([0, 1, 2] as Hand[]).filter((h) => h !== this.banned);
        s.hand = opts[Math.floor(Math.random() * opts.length)];
        s.auto = true;
      }
    for (const s of al) s.lastHand = s.hand;
    const kinds = [...new Set(al.map((s) => s.hand!))];
    if (kinds.length === 2) {
      const win = beats(kinds[0], kinds[1]) ? kinds[0] : kinds[1];
      this.outcome = 'win';
      this.draws = 0;
      for (const s of al) {
        s.won = s.hand === win;
        if (s.won) s.score++;
      }
    } else {
      this.outcome = 'draw';
      this.draws++;
      this.totalDraws++;
    }
    this.phase = 'reveal';
    this.endsAt = Date.now() + REVEAL_MS;
    this.host.views();
  }
  private after() {
    if (this.outcome === 'win') {
      if (this.mode === 'group') for (const s of this.alive()) if (s.won === false) s.alive = false;
      const champ = this.mode === 'duo' ? this.seats.find((s) => s.score >= 2) : this.alive().length === 1 ? this.alive()[0] : undefined;
      if (champ) return this.end(champ.id);
    }
    this.round++;
    this.pick();
  }
  private end(winner: number | null) {
    this.winner = winner;
    this.phase = 'end';
    this.over = true;
    this.host.views();
    const w = this.seats.find((s) => s.id === winner);
    const ok = this.seats.filter((s) => !s.gone && s.acts > 0);
    this.host.finish({
      result: {
        title: w ? `${w.nickname} 승리` : '게임 종료',
        sub: `${this.round}판을 겨뤘고, ${this.totalDraws}번 비겼어요.${this.totalDraws ? ' 비김은 협력!' : ''}`,
        lines: this.seats.map((s) => ({ id: s.id, name: s.nickname, text: this.mode === 'duo' ? `${s.score}승` : `${s.score}번 이김`, win: s.id === winner })),
      },
      done: ok.map((s) => s.id),
      winners: winner === null ? [] : ok.filter((s) => s.id === winner).map((s) => s.id),
      hands: Object.fromEntries(ok.filter((s) => s.lastHand !== null).map((s) => [s.id, s.lastHand!])),
    });
  }
  override act(id: number, a: GameAct): ActResult {
    const s = this.seats.find((x) => x.id === id && !x.gone);
    if (!s) return fail('관전 중이에요.');
    if (a.t !== 'hand' || ![0, 1, 2].includes(a.h)) return fail('지금은 할 수 없어요.');
    if (!s.alive) return fail('이번 판은 관전이에요.');
    if (this.phase !== 'pick') return fail('다음 판을 기다려주세요.');
    if (a.h === this.banned) return fail('이번 판에서는 빠진 손이에요.');
    s.hand = a.h;
    s.acts++;
    this.host.views();
    return OK;
  }
  override leave(id: number) {
    const s = this.seats.find((x) => x.id === id);
    if (s && !s.gone) {
      s.gone = true;
      s.alive = false;
      if (!this.over) {
        const al = this.alive();
        if (al.length <= 1) this.end(al[0]?.id ?? null);
        else this.host.views();
      }
    }
    super.leave(id);
  }
  view(viewer: number | null): RpsView {
    const open = this.phase !== 'pick';
    return {
      g: 'rps', mode: this.mode, phase: this.phase, round: this.round, endsAt: this.endsAt, banned: this.banned,
      seats: this.seats.map((s) => ({
        id: s.id, nickname: s.nickname, look: s.look, alive: s.alive, picked: s.hand !== null,
        // 상대의 선택은 공개 전까지 절대 보내지 않음
        hand: open ? s.hand : null, auto: open && s.auto, score: s.score, away: this.away.has(s.id) || s.gone, won: open ? s.won : null,
      })),
      myHand: this.seats.find((s) => s.id === viewer)?.hand ?? null,
      outcome: this.outcome, draws: this.draws, totalDraws: this.totalDraws, winner: this.winner,
    };
  }
}
