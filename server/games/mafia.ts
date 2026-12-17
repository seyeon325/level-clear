/** 모닥불 마피아 — 원형으로 둘러앉아 진행하는 전통 마피아. 직업·조사 결과는 본인에게만 보냅니다 */
import { MAFIA_ROLE_NAME, type GameAct, type GameChat, type MafiaPhase, type MafiaRole, type MafiaView } from '../../shared/level';
import type { ActResult } from '../../shared/protocol';
import { Engine, fail, OK, shuffle, type GP, type Host } from './base';

const FAST = Number(process.env.GAME_FAST ?? 1) || 1;
const SEC: Record<MafiaPhase, number> = { role: 10, night: 20, dawn: 6, day: 60, vote: 15, revote: 15, defense: 10, final: 10, verdict: 6, end: 9999 };
const josa = (s: string, a: string, b: string) => {
  const c = s.charCodeAt(s.length - 1) - 0xac00;
  return s + (c >= 0 && c <= 11171 && c % 28 ? a : b);
};

interface Seat extends GP {
  role: MafiaRole;
  alive: boolean;
  gone: boolean;
  acts: number;
}

export class MafiaGame extends Engine {
  private seats: Seat[];
  private phase: MafiaPhase = 'role';
  private day = 0;
  private endsAt = 0;
  /** 밤 선택 · 투표 */
  private picks = new Map<number, number>();
  private votes = new Map<number, number>();
  private yes = new Map<number, boolean>();
  private skips = new Set<number>();
  private checks = new Map<number, { id: number; mafia: boolean }[]>();
  private candidates: number[] = [];
  private accused: number | null = null;
  private tally: Record<number, number> | null = null;
  private news = '직업 카드를 확인하세요. 다른 사람에게 보여주지 마세요!';
  private winner: 'citizen' | 'mafia' | null = null;

  constructor(host: Host, list: GP[]) {
    super(host, list);
    const n = list.length;
    const m = n >= 11 ? 3 : n >= 8 ? 2 : 1;
    const roles: MafiaRole[] = [...Array<MafiaRole>(m).fill('mafia'), 'police', 'doctor', ...Array<MafiaRole>(n - m - 2).fill('citizen')];
    const r = shuffle(roles);
    this.seats = shuffle(list).map((p, i) => ({ ...p, role: r[i], alive: true, gone: false, acts: 0 }));
  }

  override start() {
    this.go('role');
  }

  private seat(id: number) {
    return this.seats.find((s) => s.id === id);
  }
  private alive() {
    return this.seats.filter((s) => s.alive);
  }
  private say(text: string) {
    this.news = text;
    this.host.chat({ from: 0, nickname: '진행', text, ch: 'sys' });
  }

  private go(phase: MafiaPhase) {
    this.phase = phase;
    this.endsAt = Date.now() + (SEC[phase] * 1000) / FAST;
    this.host.views();
  }

  override tick(now: number) {
    if (this.phase === 'end') return;
    if (now >= this.endsAt || this.allDone()) this.next();
  }

  /** 필요한 행동이 모두 끝났으면 기다리지 않고 다음 단계로 */
  private allDone() {
    const here = this.alive().filter((s) => !this.away.has(s.id));
    if (!here.length) return false;
    if (this.phase === 'night') return here.every((s) => s.role === 'citizen' || this.picks.has(s.id));
    if (this.phase === 'vote' || this.phase === 'revote') return here.every((s) => this.votes.has(s.id));
    if (this.phase === 'final') return here.every((s) => s.id === this.accused || this.yes.has(s.id));
    if (this.phase === 'day') return this.skips.size >= this.skipNeed();
    if (this.phase === 'defense') return this.accused !== null && this.skips.has(this.accused);
    return false;
  }
  private skipNeed() {
    return Math.floor(this.alive().filter((s) => !this.away.has(s.id)).length / 2) + 1;
  }

  private next() {
    switch (this.phase) {
      case 'role':
        return this.night();
      case 'night':
        return this.dawn();
      case 'dawn':
        if (this.checkWin()) return;
        this.skips.clear();
        this.say(`${this.day}일째 낮이에요. 수상한 사람이 있었나요?`);
        return this.go('day');
      case 'day':
        this.votes.clear();
        this.candidates = this.alive().map((s) => s.id);
        this.say('의심되는 사람에게 투표하세요.');
        return this.go('vote');
      case 'vote':
      case 'revote':
        return this.countVote();
      case 'defense':
        this.yes.clear();
        this.say('최후의 변론이 끝났어요. 처형에 찬성하나요?');
        return this.go('final');
      case 'final':
        return this.verdict();
      case 'verdict':
        if (this.checkWin()) return;
        return this.night();
    }
  }

  private night() {
    this.day++;
    this.picks.clear();
    this.tally = null;
    this.accused = null;
    this.say('밤이 되었어요. 능력이 있는 사람은 대상을 고르세요.');
    this.go('night');
  }

  private dawn() {
    // 마피아: 최다 선택, 동률이면 후보 중 무작위
    const count = new Map<number, number>();
    for (const s of this.alive()) if (s.role === 'mafia' && this.picks.has(s.id)) count.set(this.picks.get(s.id)!, (count.get(this.picks.get(s.id)!) ?? 0) + 1);
    const max = Math.max(0, ...count.values());
    const top = [...count].filter(([, c]) => c === max).map(([id]) => id);
    const target = max ? top[Math.floor(Math.random() * top.length)] : null;
    const doc = this.alive().find((s) => s.role === 'doctor');
    const saved = doc ? this.picks.get(doc.id) : undefined;
    for (const p of this.alive().filter((s) => s.role === 'police')) {
      const t = this.picks.get(p.id);
      const ts = t !== undefined ? this.seat(t) : undefined;
      if (ts) this.checks.set(p.id, [...(this.checks.get(p.id) ?? []), { id: ts.id, mafia: ts.role === 'mafia' }]);
    }
    if (target === null) this.say('아침이 밝았어요. 지난밤에는 아무 일도 없었어요.');
    else if (saved === target) this.say('아침이 밝았어요. 마피아의 습격이 있었지만, 의사가 지켜냈어요!');
    else {
      const t = this.seat(target)!;
      t.alive = false;
      this.say(`아침이 밝았어요. 지난밤 ${josa(t.nickname, '이', '가')} 마피아에게 당했어요.`);
    }
    this.go('dawn');
  }

  private countVote() {
    const t: Record<number, number> = {};
    for (const [, v] of this.votes) t[v] = (t[v] ?? 0) + 1;
    this.tally = t;
    const max = Math.max(0, ...Object.values(t));
    const top = Object.keys(t).map(Number).filter((id) => t[id] === max);
    if (!max) {
      this.say('아무도 투표하지 않았어요. 처형 없이 밤이 찾아와요.');
      this.accused = null;
      return this.go('verdict');
    }
    if (top.length > 1) {
      if (this.phase === 'vote') {
        this.candidates = top;
        this.votes.clear();
        this.say(`동률이에요! ${top.map((id) => this.seat(id)!.nickname).join(', ')} 중에서 다시 투표하세요.`);
        return this.go('revote');
      }
      this.say('다시 동률이에요. 처형 없이 밤이 찾아와요.');
      this.accused = null;
      return this.go('verdict');
    }
    this.accused = top[0];
    this.skips.clear();
    this.say(`${this.seat(top[0])!.nickname} 님, 최후의 변론을 해주세요.`);
    this.go('defense');
  }

  private verdict() {
    const a = this.seat(this.accused!)!;
    const y = [...this.yes.values()].filter(Boolean).length;
    const n = this.yes.size - y;
    if (a.alive && y > n) {
      a.alive = false;
      this.say(`찬성 ${y} : 반대 ${n} — ${josa(a.nickname, '은', '는')} 처형되었어요. 정체는… ${MAFIA_ROLE_NAME[a.role]}!`);
    } else this.say(`찬성 ${y} : 반대 ${n} — ${josa(a.nickname, '은', '는')} 살아남았어요.`);
    this.go('verdict');
  }

  private checkWin(): boolean {
    const al = this.alive();
    const m = al.filter((s) => s.role === 'mafia').length;
    if (m > 0 && m < al.length - m) return false;
    this.winner = m === 0 ? 'citizen' : 'mafia';
    this.phase = 'end';
    this.over = true;
    this.news = this.winner === 'citizen' ? '시민 승리! 마피아를 모두 찾아냈어요.' : '마피아 승리! 마을을 장악했어요.';
    this.host.views();
    const win = (s: Seat) => (s.role === 'mafia') === (this.winner === 'mafia');
    this.host.finish({
      result: {
        title: this.winner === 'citizen' ? '시민 팀 승리' : '마피아 팀 승리',
        sub: `${this.day}일 만에 끝났어요`,
        lines: this.seats.map((s) => ({ id: s.id, name: s.nickname, text: `${MAFIA_ROLE_NAME[s.role]}${s.alive ? ' · 생존' : ''}`, win: win(s) })),
      },
      done: this.seats.filter((s) => !s.gone && s.acts > 0).map((s) => s.id),
      winners: this.seats.filter((s) => !s.gone && win(s)).map((s) => s.id),
    });
    return true;
  }

  override act(id: number, a: GameAct): ActResult {
    const s = this.seat(id);
    if (!s || s.gone) return fail('관전 중이에요.');
    if (!s.alive) return fail('탈락한 뒤에는 행동할 수 없어요.');
    const target = 'id' in a ? this.seat(a.id) : undefined;
    if (a.t === 'pick') {
      if (this.phase !== 'night' || s.role === 'citizen') return fail('지금은 능력을 쓸 수 없어요.');
      if (!target?.alive) return fail('살아 있는 사람을 골라주세요.');
      if (s.role === 'mafia' && target.role === 'mafia') return fail('동료 마피아는 고를 수 없어요.');
      if (s.role === 'police' && target.id === id) return fail('자기 자신은 조사할 수 없어요.');
      if (s.role === 'police' && this.picks.has(id)) return fail('조사는 하룻밤에 한 번이에요.');
      this.picks.set(id, target.id);
      s.acts++;
      this.host.views();
      return OK;
    }
    if (a.t === 'vote') {
      if (this.phase !== 'vote' && this.phase !== 'revote') return fail('투표 시간이 아니에요.');
      if (!target?.alive || !this.candidates.includes(target.id)) return fail('투표할 수 없는 사람이에요.');
      this.votes.set(id, target.id);
      s.acts++;
      this.host.views();
      return OK;
    }
    if (a.t === 'yes') {
      if (this.phase !== 'final') return fail('지금은 투표 시간이 아니에요.');
      if (id === this.accused) return fail('본인은 투표할 수 없어요.');
      this.yes.set(id, !!a.v);
      s.acts++;
      this.host.views();
      return OK;
    }
    if (a.t === 'skip') {
      if (this.phase !== 'day' && !(this.phase === 'defense' && id === this.accused)) return fail('지금은 넘길 수 없어요.');
      this.skips.add(id);
      this.host.views();
      return OK;
    }
    return fail('지금은 할 수 없어요.');
  }

  override chatChannel(id: number): { ch: GameChat['ch']; to?: number[]; block?: string } {
    const s = this.seat(id);
    if (this.phase === 'end') return { ch: 'room' };
    if (!s || s.gone) return { ch: 'room', block: '관전 중에는 채팅할 수 없어요.' };
    if (!s.alive) return { ch: 'dead', to: this.seats.filter((x) => !x.alive).map((x) => x.id) };
    s.acts++;
    if (this.phase === 'night') {
      if (s.role === 'mafia') return { ch: 'mafia', to: this.seats.filter((x) => x.role === 'mafia').map((x) => x.id) };
      return { ch: 'room', block: '밤에는 조용히 해주세요.' };
    }
    if (this.phase === 'defense' && id !== this.accused) return { ch: 'room', block: '최후의 변론 중이에요.' };
    return { ch: 'room' };
  }

  override leave(id: number) {
    const s = this.seat(id);
    if (s) {
      s.gone = true;
      if (s.alive && this.phase !== 'end') {
        s.alive = false;
        this.say(`${s.nickname} 님이 자리를 떠났어요. (${MAFIA_ROLE_NAME[s.role]})`);
        this.candidates = this.candidates.filter((c) => c !== id);
        for (const m of [this.picks, this.votes]) for (const [k, v] of m) if (v === id || k === id) m.delete(k);
        if (this.accused === id && (this.phase === 'defense' || this.phase === 'final')) this.go('verdict');
        else if (!this.checkWin()) this.host.views();
      }
    }
    super.leave(id);
  }

  view(viewer: number | null): MafiaView {
    const me = viewer !== null ? this.seat(viewer) : undefined;
    const end = this.phase === 'end';
    const mafia = me?.role === 'mafia';
    const executed = this.phase === 'verdict' && this.accused !== null ? this.accused : null;
    return {
      g: 'mafia',
      phase: this.phase,
      day: this.day,
      endsAt: this.endsAt,
      seats: this.seats.map((s) => ({
        id: s.id, nickname: s.nickname, look: s.look, alive: s.alive, away: this.away.has(s.id),
        role: end || s.id === viewer || (mafia && s.role === 'mafia') || s.gone || (executed === s.id && !s.alive) ? s.role : null,
        voted: this.phase === 'final' ? this.yes.has(s.id) : this.votes.has(s.id),
      })),
      me: me && !me.gone
        ? {
            role: me.role, alive: me.alive, acted: this.picks.get(me.id) ?? null,
            votes: this.phase === 'final' ? (this.yes.has(me.id) ? Number(this.yes.get(me.id)) : null) : this.votes.get(me.id) ?? null,
            canAct: me.alive && this.phase === 'night' && me.role !== 'citizen',
          }
        : null,
      mates: mafia ? this.seats.filter((s) => s.role === 'mafia' && s.id !== viewer).map((s) => s.id) : [],
      picks: mafia && this.phase === 'night' ? Object.fromEntries([...this.picks].filter(([k]) => this.seat(k)?.role === 'mafia')) : {},
      checks: me?.role === 'police' ? this.checks.get(me.id) ?? [] : [],
      candidates: this.phase === 'vote' || this.phase === 'revote' ? this.candidates : [],
      accused: this.accused,
      tally: this.phase === 'vote' || this.phase === 'revote' ? null : this.tally,
      news: this.news,
      skip: { n: this.skips.size, need: this.skipNeed() },
      winner: this.winner,
    };
  }
}
