/**
 * 연습 봇 — 사람이 모자랄 때 방장이 부르는 상대. 서버 안에서만 움직이고 패스·포인트·추첨과는 아무 관계가 없습니다.
 * 봇도 참가자와 똑같이 자기에게 보이는 상태(view·frame)만 보고 판단합니다.
 */
import { buildSnowField, DODGE, dodgeCanStand, SNOW, TERRI, TERRITORY } from '../shared/arena';
import { COLLISION_CELL, TILE } from '../shared/constants';
import type { CollisionGrid } from '../shared/grid';
import type { FourView, GameAct, GameId, Hand, LiarView, MafiaView, OmokView } from '../shared/level';
import type { Dir } from '../shared/protocol';
import { ArenaEngine, type Engine } from './games/base';
import { wordsOf } from './games/words';

export const BOT_NAMES = ['눈송이', '군밤', '코코아', '목도리', '고드름', '핫팩', '호빵', '털장갑', '캐럴', '솔방울', '썰매', '종소리'];
/** '봇이랑 바로 연습'에서 채우는 전체 인원 (나 포함) */
export const BOT_FILL: Record<GameId, number> = { mafia: 7, gift: 3, snow: 3, territory: 6, liar: 5, dodge: 6, omok: 2, four: 2, pairs: 3, rps: 4 };

export interface BotMem {
  nextAct: number;
  path: { x: number; y: number }[];
  goal: string;
  until: number;
  said: string;
  seen: string;
  seenAt: number;
  /** 짝 맞추기에서 본 카드 (-1 = 본 것 같은데 기억나지 않음) */
  known: Map<number, number>;
}
export const newMem = (): BotMem => ({ nextAct: 0, path: [], goal: '', until: 0, said: '', seen: '', seenAt: 0, known: new Map() });

const rnd = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
const R = Math.random;

/** 충돌 격자 위 최단 경로 (8px 칸) */
function findPath(g: CollisionGrid, x0: number, y0: number, x1: number, y1: number, near = 0): { x: number; y: number }[] {
  const C = COLLISION_CELL;
  const at = (c: number) => ({ x: (c % g.cols) * C + C / 2, y: Math.floor(c / g.cols) * C + C / 2 + 3 });
  const s = g.nearest(x0, y0, 24) ?? { x: x0, y: y0 };
  const start = Math.floor(s.y / C) * g.cols + Math.floor(s.x / C);
  const prev = new Int32Array(g.cols * g.rows).fill(-1);
  prev[start] = start;
  let q = [start];
  let end = -1;
  let best = start;
  let bd = Infinity;
  while (q.length && end < 0) {
    const nq: number[] = [];
    for (const c of q) {
      const p = at(c);
      const d = Math.hypot(p.x - x1, p.y - y1);
      if (d < bd) {
        bd = d;
        best = c;
      }
      if (d <= Math.max(near, C)) {
        end = c;
        break;
      }
      const col = c % g.cols;
      for (const n of [c - 1, c + 1, c - g.cols, c + g.cols]) {
        if (n < 0 || n >= prev.length || prev[n] !== -1 || Math.abs((n % g.cols) - col) > 1) continue;
        const a = at(n);
        if (!g.canStand(a.x, a.y)) continue;
        prev[n] = c;
        nq.push(n);
      }
    }
    q = nq;
  }
  const out: { x: number; y: number }[] = [];
  for (let c = end < 0 ? best : end; c !== start; c = prev[c]) out.push(at(c));
  return out.reverse();
}

const snowGrids = new Map<number, CollisionGrid>();
function snowGrid(seed: number) {
  let g = snowGrids.get(seed);
  if (!g) {
    if (snowGrids.size > 20) snowGrids.clear();
    snowGrids.set(seed, (g = buildSnowField(seed).grid));
  }
  return g;
}

export function think(e: Engine, id: number, m: BotMem, now: number, dt: number, say: (t: string) => void) {
  if (e.over) return;
  const ready = now >= m.nextAct;
  const act = (a: GameAct, min: number, spread: number) => {
    const r = e.act(id, a);
    m.nextAct = now + min + R() * spread;
    return r.ok;
  };
  const me = e instanceof ArenaEngine ? e.pos(id) : null;
  const step = (dx: number, dy: number, speed: number) => {
    if (!me) return;
    const l = Math.hypot(dx, dy);
    if (l < 0.5 || speed <= 0) return void (me.moving = false);
    const d = Math.min(l, speed * dt);
    const dir = (Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 2 : 3) : dy < 0 ? 1 : 0) as Dir;
    e.move(id, [me.x + (dx / l) * d, me.y + (dy / l) * d, dir, 1]);
  };
  /** 길 따라가기. 다 왔으면 true */
  const follow = (speed: number) => {
    if (!me) return true;
    while (m.path.length && Math.hypot(m.path[0].x - me.x, m.path[0].y - me.y) < 4) m.path.shift();
    if (!m.path.length) {
      me.moving = false;
      return true;
    }
    const x = me.x;
    const y = me.y;
    step(m.path[0].x - x, m.path[0].y - y, speed);
    if (me.x === x && me.y === y) {
      const p = m.path.shift()!;
      if (e.gridOk(id, p.x, p.y)) step(p.x - x, p.y - y, speed);
    }
    return false;
  };
  const halt = () => void (me && (me.moving = false));

  const v = e.view(id);
  switch (v.g) {
    case 'rps': {
      const mine = v.seats.find((s) => s.id === id);
      const key = `${v.round}:${v.phase}:${v.totalDraws}`;
      if (m.seen !== key) {
        m.seen = key;
        m.nextAct = now + 900 + R() * 2600;
        return;
      }
      if (ready && v.phase === 'pick' && v.myHand === null && mine?.alive) act({ t: 'hand', h: rnd(([0, 1, 2] as Hand[]).filter((h) => h !== v.banned)) }, 400, 400);
      return;
    }
    case 'omok': {
      const p = v.players.find((q) => q.id === id);
      if (!p || v.winner || v.turn !== p.stone) return void (m.seen = '');
      if (m.seen !== 'turn') {
        m.seen = 'turn';
        m.nextAct = now + 900 + R() * 1600;
        return;
      }
      if (ready) act({ t: 'stone', i: omokMove(v, p.stone) }, 600, 300);
      return;
    }
    case 'mafia':
      return void mafia(v, id, m, now, act, say);
    case 'liar':
      return void liar(v, id, m, now, act, say);
    case 'four': {
      const p = v.players.find((q) => q.id === id);
      if (!p || v.winner || v.turn !== p.stone) return void (m.seen = '');
      if (m.seen !== 'turn') {
        m.seen = 'turn';
        m.nextAct = now + 900 + R() * 1400;
        return;
      }
      if (ready) act({ t: 'drop', c: fourMove(v, p.stone) }, 600, 300);
      return;
    }
    case 'pairs': {
      // 공개된 카드만 보고 기억 (가끔 잊어버림)
      v.cards.forEach((f, i) => f >= 0 && !v.taken[i] && !m.known.has(i) && m.known.set(i, R() < 0.6 ? f : -1));
      if (v.turn !== id || v.phase !== 'pick') return void (m.seen = '');
      const key = `${v.open.length}:${v.seats.find((s) => s.id === id)?.score}`;
      if (m.seen !== key) {
        m.seen = key;
        m.nextAct = now + 800 + R() * 900;
        return;
      }
      if (!ready) return;
      const free = v.cards.map((_, i) => i).filter((i) => !v.taken[i] && !v.open.includes(i));
      const know = (f: number) => free.filter((i) => m.known.get(i) === f);
      let i = -1;
      if (v.open.length) i = know(v.cards[v.open[0]])[0] ?? -1;
      else for (const f of new Set(free.map((x) => m.known.get(x) ?? -1))) if (f >= 0 && know(f).length > 1) i = know(f)[0];
      if (i < 0) i = rnd(free.filter((x) => !m.known.has(x)).length ? free.filter((x) => !m.known.has(x)) : free);
      act({ t: 'flip', i }, 700, 500);
      return;
    }
    case 'gift': {
      if (!ready || v.phase !== 'play') return;
      if (v.big) return void act({ t: 'pull' }, 170, 160);
      const want = v.orders.map((o) => o.need[o.step]).filter((i) => v.mine.includes(i));
      if (want.length) act({ t: 'put', item: want[0] }, 1300, 1300);
      else m.nextAct = now + 350 + R() * 400;
      return;
    }
    case 'snow': {
      if (!me) return;
      const g = snowGrid(v.seed);
      if (v.clearedAt) return halt();
      if (!m.path.length && now > m.until) {
        let best = -1;
        let bd = Infinity;
        for (let k = 0; k < 40; k++) {
          const c = Math.floor(R() * v.depth.length);
          const d = Math.hypot((c % SNOW.cols) * TILE + 8 - me.x, Math.floor(c / SNOW.cols) * TILE + 10 - me.y);
          if (v.depth[c] > 0 && d < bd) {
            bd = d;
            best = c;
          }
        }
        if (best >= 0) m.path = findPath(g, me.x, me.y, (best % SNOW.cols) * TILE + 8, Math.floor(best / SNOW.cols) * TILE + 12, 10);
        m.until = now + 600 + R() * 1500;
      }
      if (now < m.until && !m.path.length) halt();
      else follow(v.me.speed * 0.55);
      if (ready) act({ t: 'dig' }, 480, 420);
      return;
    }
    case 'territory': {
      if (!me || v.phase !== 'play') return;
      // 도착 직전에 다음 길을 정해 멈칫하지 않게
      if (!m.path.length || (m.path.length === 1 && Math.hypot(m.path[0].x - me.x, m.path[0].y - me.y) < 8)) {
        let best = -1;
        let bd = Infinity;
        for (let k = 0; k < 14; k++) {
          const c = Math.floor(R() * v.tiles.length);
          const d = Math.hypot((c % TERRI.cols) * TILE + 8 - me.x, Math.floor(c / TERRI.cols) * TILE + 11 - me.y);
          if (v.tiles[c] !== -2 && v.tiles[c] !== v.me.team && d < bd) {
            bd = d;
            best = c;
          }
        }
        const it = v.items.map((i) => ({ i, d: Math.hypot(i[1] - me.x, i[2] - me.y) })).sort((a, b) => a.d - b.d)[0];
        if (it && it.d < 170 && R() < 0.4) m.path = findPath(TERRITORY.grid, me.x, me.y, it.i[1], it.i[2]);
        else if (best >= 0) m.path = findPath(TERRITORY.grid, me.x, me.y, (best % TERRI.cols) * TILE + 8, Math.floor(best / TERRI.cols) * TILE + 11);
      }
      follow(v.me.speed * 0.78);
      return;
    }
    case 'dodge': {
      if (!me || v.phase !== 'play') return;
      const f = e.frame(id);
      if (!f) return;
      const ball = f.x?.find((b) => b[2] === id);
      const sp = v.me.speed * 0.8;
      const go = (dx: number, dy: number) => {
        const l = Math.hypot(dx, dy) || 1;
        const s = sp * dt;
        const ok = (x: number, y: number) => dodgeCanStand(x, y, v.me.team, v.me.out);
        if (ok(me.x + (dx / l) * s, me.y + (dy / l) * s)) return step(dx, dy, sp);
        if (dy && ok(me.x, me.y + Math.sign(dy) * s)) return step(0, Math.sign(dy) * 20, sp);
        if (dx && ok(me.x + Math.sign(dx) * s, me.y)) return step(Math.sign(dx) * 20, 0, sp);
        m.goal = '';
        halt();
      };
      if (ball) {
        const foes = f.p.filter((q) => v.players[q[0]] && v.players[q[0]][2] !== v.me.team && !v.players[q[0]][3]);
        if (m.seen !== 'ball') {
          m.seen = 'ball';
          m.nextAct = now + 600 + R() * 1100;
        }
        if (now >= m.nextAct && foes.length) {
          const t = rnd(foes.sort((a, b) => Math.hypot(a[1] - me.x, a[2] - me.y) - Math.hypot(b[1] - me.x, b[2] - me.y)).slice(0, 2));
          act({ t: 'throw', a: Math.atan2(t[2] - me.y, t[1] - me.x) + (R() - 0.5) * 0.55 }, 700, 500);
          m.seen = '';
        } else halt();
        return;
      }
      m.seen = '';
      const fly = f.x?.find((b) => b[3] && Math.hypot(b[0] - me.x, b[1] - me.y) < 70);
      if (fly && !v.me.out) {
        // 날아오는 공: 가끔 받아내고, 보통은 위아래로 피함
        if (ready) {
          if (R() < 0.22) act({ t: 'throw', a: 0 }, 1500, 600);
          else m.nextAct = now + 900;
        }
        return go(0, fly[1] > me.y - 8 ? -1 : 1);
      }
      const loose = f.x?.find((b) => !b[2] && !b[3] && dodgeCanStand(b[0], b[1] + 4, v.me.team, v.me.out));
      if (loose && (id + Math.floor(now / 3000)) % 3 !== 0) return go(loose[0] - me.x, loose[1] + 4 - me.y);
      if (!m.goal || now > m.until) {
        const c = DODGE.court;
        m.goal = `${c.x + R() * c.w},${c.y + R() * c.h}`;
        m.until = now + 700 + R() * 1400;
      }
      const [gx, gy] = m.goal.split(',').map(Number);
      if (Math.hypot(gx - me.x, gy - me.y) < 6) return halt();
      return go(gx - me.x, gy - me.y);
    }
  }
}

type ActFn = (a: GameAct, min: number, spread: number) => boolean;
/** 단계가 바뀌면 사람처럼 잠깐 생각하고 움직임 */
function settle(m: BotMem, key: string, now: number, min: number, spread: number) {
  if (m.seen !== key) {
    m.seen = key;
    m.seenAt = now;
    m.said = '';
    m.nextAct = now + min + R() * spread;
  }
  return now >= m.nextAct;
}

const MAFIA_TALK = ['저는 시민이에요.', '누가 조사해봤어요?', '아까부터 조용한 분이 수상해요.', '음, 아직 잘 모르겠어요.', '의사님 잘 부탁드려요.', '첫날은 그냥 넘어갈까요?', '저 의심하지 마세요!', '투표로 정해봐요.'];
function mafia(v: MafiaView, id: number, m: BotMem, now: number, act: ActFn, say: (t: string) => void) {
  if (!v.me?.alive) return;
  if (!settle(m, `${v.day}:${v.phase}`, now, 2200, 5200)) return;
  const others = v.seats.filter((s) => s.alive && s.id !== id && !v.mates.includes(s.id));
  const known = v.checks.filter((c) => c.mafia && others.some((o) => o.id === c.id)).map((c) => c.id);
  if (v.phase === 'night') {
    if (!v.me.canAct || v.me.acted !== null || !v.me.targets.length) return;
    if (v.me.canSkip && R() < 0.5) return act({ t: 'skip' }, 99_000, 0);
    const fresh = v.me.targets.filter((t) => !v.checks.some((c) => c.id === t));
    act({ t: 'pick', id: v.me.role === 'doctor' && R() < 0.3 ? id : rnd(fresh.length ? fresh : v.me.targets) }, 3000, 1000);
  } else if (v.phase === 'day') {
    const dt = now - m.seenAt;
    if (!m.said && R() < 0.5) {
      const who = known.length ? v.seats.find((s) => s.id === known[0]) : null;
      say(who ? `제가 경찰인데 ${who.nickname} 님이 마피아예요!` : v.me.role === 'jester' ? rnd(['사실 제가 마피아일 수도 있어요', '저 투표하셔도 돼요', '어젯밤에 제가 좀 바빴어요']) : rnd(MAFIA_TALK));
      m.said = 'y';
      m.nextAct = now + 6000 + R() * 6000;
    } else if (dt > 24_000) act({ t: 'skip' }, 99_000, 0);
    else {
      m.said = 'y';
      m.nextAct = now + 4000;
    }
  } else if (v.phase === 'vote' || v.phase === 'revote') {
    if (v.me.votes !== null) return;
    const c = v.candidates.filter((x) => x !== id && !v.mates.includes(x));
    const k = c.filter((x) => known.includes(x));
    const pick = k.length ? k : c.length ? c : v.candidates;
    if (pick.length) act({ t: 'vote', id: rnd(pick) }, 9000, 0);
  } else if (v.phase === 'final' && v.me.votes === null && v.accused !== id)
    act({ t: 'yes', v: v.accused !== null && v.mates.includes(v.accused) ? false : v.accused !== null && known.includes(v.accused) ? true : R() < 0.6 }, 9000, 0);
  else if (v.phase === 'defense' && v.accused === id && !m.said) {
    say(rnd(['저 정말 아니에요, 믿어주세요!', '저를 보내면 후회하실 거예요.', '저는 시민이에요. 다시 생각해주세요.']));
    m.said = 'y';
  }
}

const HINTS: Record<string, string[]> = {
  음식: ['배고플 때 생각나요', '호불호가 조금 있어요', '친구랑 먹기 좋아요', '냄새가 좋아요', '자주 먹는 편이에요'],
  디자인: ['과제할 때 꼭 필요해요', '처음엔 어려웠어요', '잘 쓰면 티가 나요', '교수님이 좋아하세요'],
  'AR·VR': ['컴퓨터가 힘들어해요', '수업 때 들어봤어요', '시간이 오래 걸려요', '알고 보면 재밌어요'],
  게임: ['한번 하면 못 멈춰요', '친구랑 하면 더 재밌어요', '저는 잘 못해요', '유명해요'],
  학교생활: ['학생이면 다 알아요', '매 학기 있어요', '생각만 해도 떨려요', '친구들이랑 자주 얘기해요'],
  일상: ['집에 하나쯤 있어요', '없으면 불편해요', '매일 만나요', '가끔 잊어버려요'],
  겨울: ['추울 때 생각나요', '손이 시려요', '12월이 떠올라요', '따뜻한 느낌이에요'],
  동물: ['귀여워요', '실제로 보고 싶어요', '느릿느릿할 것 같아요', '인형으로도 많아요'],
  장소: ['사람이 많아요', '주말에 가요', '오래 있으면 지쳐요', '한 번쯤 가봤어요'],
};
function liar(v: LiarView, id: number, m: BotMem, now: number, act: ActFn, say: (t: string) => void) {
  if (v.phase === 'end') return;
  if (!settle(m, `${v.phase}:${v.turn}`, now, 2500, 3500)) return;
  if (v.phase === 'hint' && v.turn === id) {
    const used = new Set(v.seats.map((s) => s.hint));
    const l = (HINTS[v.category] ?? ['다들 아는 거예요']).filter((h) => !used.has(h));
    act({ t: 'hint', text: l.length ? rnd(l) : '앞에서 다 말했네요' }, 2000, 0);
  } else if (v.phase === 'talk') {
    if (!m.said) {
      const s = rnd(v.seats.filter((q) => q.id !== id && !q.away));
      say(rnd([`${s.nickname} 님 힌트가 애매한데요?`, '저는 제시어 알아요.', '힌트가 다 비슷하네요.', `${s.nickname} 님 한마디 해주세요.`]));
      m.said = 'y';
      m.nextAct = now + 14_000 + R() * 8000;
    } else act({ t: 'skip' }, 99_000, 0);
  } else if (v.phase === 'vote' && v.myVote === null) {
    const l = v.seats.filter((s) => s.id !== id && !s.away);
    if (l.length) act({ t: 'vote', id: rnd(l).id }, 5000, 0);
  } else if (v.phase === 'guess' && v.isLiar) act({ t: 'guess', text: rnd(wordsOf(v.category)) }, 5000, 0);
}

/** 오목: 내 줄과 상대 줄의 길이를 함께 보는 간단한 점수 (일부러 조금 실수함) */
export function omokMove(v: OmokView, me: 1 | 2): number {
  const n = v.size;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= n || y >= n ? -1 : v.board[y * n + x]);
  const line = (x: number, y: number, dx: number, dy: number, s: number) => {
    let len = 1;
    let open = 0;
    for (const k of [1, -1]) {
      let i = 1;
      while (at(x + dx * i * k, y + dy * i * k) === s) i++;
      len += i - 1;
      if (at(x + dx * i * k, y + dy * i * k) === 0) open++;
    }
    return len >= 5 ? 100_000 : !open ? 0 : [0, 1, 12, 130, 2400][len] * (open === 2 ? 2.4 : 1);
  };
  const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
  let best = -1;
  let bs = -1;
  const c = (n - 1) / 2;
  for (let i = 0; i < v.board.length; i++) {
    if (v.board[i]) continue;
    const x = i % n;
    const y = Math.floor(i / n);
    let s = (n - Math.hypot(x - c, y - c)) * 0.3 + R() * 6;
    for (const [dx, dy] of DIRS) s += line(x, y, dx, dy, me) * 1.1 + line(x, y, dx, dy, 3 - me) * 0.95;
    if (s > bs) {
      bs = s;
      best = i;
    }
  }
  return best;
}

/** 사목: 이기는 수 → 막는 수 → 바로 위를 내주지 않는 가운데 쪽 (가끔 실수) */
export function fourMove(v: FourView, me: 1 | 2): number {
  const { cols, rows, board } = v;
  const row = (c: number, b = board) => {
    for (let y = rows - 1; y >= 0; y--) if (!b[y * cols + c]) return y;
    return -1;
  };
  const wins = (b: number[], c: number, y: number, s: number) => {
    const at = (x: number, yy: number) => (x < 0 || yy < 0 || x >= cols || yy >= rows ? 0 : x === c && yy === y ? s : b[yy * cols + x]);
    return [[1, 0], [0, 1], [1, 1], [1, -1]].some(([dx, dy]) => {
      let n = 1;
      for (const k of [1, -1]) for (let i = 1; i < 4 && at(c + dx * i * k, y + dy * i * k) === s; i++) n++;
      return n >= 4;
    });
  };
  const can = Array.from({ length: cols }, (_, c) => c).filter((c) => row(c) >= 0);
  for (const s of [me, 3 - me]) for (const c of can) if (wins(board, c, row(c), s) && (s === me || R() < 0.85)) return c;
  const score = (c: number) => {
    const y = row(c);
    return -Math.abs(c - 3) + R() * 2.5 - (y > 0 && wins(board, c, y - 1, 3 - me) && R() < 0.85 ? 10 : 0);
  };
  return can.map((c) => [score(c), c]).sort((a, b) => b[0] - a[0])[0]?.[1] ?? 0;
}
