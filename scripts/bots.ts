/**
 * 부하 시험용 봇 (실제 소켓 접속)
 *   npx tsx scripts/bots.ts --n 60 --url http://localhost:3000 --sec 60            마을을 돌아다니고 게임 방을 만들어 실제로 플레이
 *   npx tsx scripts/bots.ts --n 8 --from 20 --follow                                사람이 만든 대기방에 들어가 함께 플레이 (화면 점검용)
 */
import { nearestSpot, VILLA } from '../shared/arena';
import { WORLD_H, WORLD_W } from '../shared/constants';
import { GAMES, type GameId } from '../shared/level';
import { WORLD } from '../shared/map';
import { Bot, sleep } from './lib';

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i < 0 ? d : process.argv[i + 1]?.startsWith('--') || process.argv[i + 1] === undefined ? '1' : process.argv[i + 1];
};
const N = Number(arg('n', '60'));
const FROM = Number(arg('from', '1'));
const URL = arg('url', 'http://localhost:3000');
const SEC = Number(arg('sec', '0'));
const FOLLOW = arg('follow', '') === '1';
const QUIET = arg('quiet', '') === '1';
const NAMES = ['하늘', '도윤', '서아', '지호', '유나', '민재', '소율', '이안', '채원', '건우', '나은', '시우', '다온', '은호', '가람'];
const TALK = ['여기 트리 예쁘다', '붕어빵 먹을 사람?', '한 판 더 할래요?', 'VR 줄 길어요?', '종강이다!', '선배님 안녕하세요', '모닥불로 오세요'];
const rnd = <T>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];

const lat: number[] = [];
let fails = 0;
const why = new Map<string, number>();

async function brain(b: Bot, i: number, stop: () => boolean) {
  let dir = Math.random() * 6.28;
  let lastWalk = Date.now();
  let nextTalk = Date.now() + 4000 + Math.random() * 30000;
  let nextRoom = Date.now() + 3000 + Math.random() * 9000;
  let nextAct = 0;
  while (!stop()) {
    await sleep(66);
    const now = Date.now();
    const dt = Math.min(0.12, (now - lastWalk) / 1000);
    lastWalk = now;
    if (FOLLOW && b.room && bots.some((o) => o.id === b.room!.hostId)) {
      await b.lv({ op: 'leave' }).catch(() => {});
      continue;
    }
    const v = b.view;
    if (!v) {
      // 마을 산책
      if (Math.random() < 0.03) dir = Math.random() * 6.28;
      const moving = Math.floor(now / 5000 + i) % 3 !== 0;
      if (moving) {
        const m = WORLD.collision.move(b.x, b.y, Math.cos(dir) * 62 * dt, Math.sin(dir) * 62 * dt);
        if (m.x === b.x && m.y === b.y) dir = Math.random() * 6.28;
        b.x = Math.min(WORLD_W - 10, Math.max(10, m.x));
        b.y = Math.min(WORLD_H - 10, Math.max(10, m.y));
        const d = Math.abs(Math.cos(dir)) > Math.abs(Math.sin(dir)) ? (Math.cos(dir) < 0 ? 2 : 3) : Math.sin(dir) < 0 ? 1 : 0;
        b.sock.volatile.emit('m', [Math.round(b.x * 10) / 10, Math.round(b.y * 10) / 10, d, 1]);
      }
      if (now > nextTalk) {
        nextTalk = now + 15000 + Math.random() * 45000;
        b.sock.emit('chat', { ch: 'all', text: rnd(TALK) }, () => {});
      }
      if (now > nextRoom) {
        nextRoom = FOLLOW ? now + 1000 : now + 4000 + Math.random() * 8000;
        const t0 = Date.now();
        if (!b.room) {
          const r = await b.lv({ op: 'rooms' }).catch(() => null);
          lat.push(Date.now() - t0);
          const l = (r as { list?: { id: number; game: GameId; phase: string; count: number; max: number; locked: boolean }[] } | null)?.list ?? b.rooms;
          const open = l.filter((x) => x.phase === 'lobby' && !x.locked && x.count < x.max);
          if (open.length) {
            const j = await b.lv({ op: 'join', room: rnd(open).id }).catch(() => null);
            if (j?.ok) await b.lv({ op: 'ready', v: true }).catch(() => {});
          } else if (!FOLLOW) {
            const g = rnd(GAMES);
            await b.lv({ op: 'create', game: g.id, title: `${b.nick} 방`, max: Math.min(g.max, 6), priv: false }).catch(() => {});
          }
        } else if (b.room.phase === 'lobby') {
          if (b.room.hostId === b.id) await b.lv({ op: 'start' }).catch(() => {});
          else if (!b.room.members.find((m) => m.id === b.id)?.ready) await b.lv({ op: 'ready', v: true }).catch(() => {});
        }
      }
      continue;
    }
    if (b.room?.phase === 'result') {
      await sleep(3000 + Math.random() * 2000);
      if (!b.room || b.room.phase !== 'result') continue;
      if (b.room.hostId === b.id && !FOLLOW) await b.lv({ op: 'again' }).catch(() => {});
      else if (!FOLLOW && Math.random() < 0.4) await b.lv({ op: 'leave' }).catch(() => {});
      continue;
    }
    // 게임
    const slow = now > nextAct;
    if (slow) nextAct = now + 500 + Math.random() * 900;
    const go = (a: Parameters<Bot['ga']>[0]) => {
      const t0 = Date.now();
      void b.ga(a).then(
        (r) => {
          lat.push(Date.now() - t0);
          if (!r.ok) why.set(r.reason, (why.get(r.reason) ?? 0) + 1);
        },
        () => fails++,
      );
    };
    const roam = (speed: number) => {
      if (Math.random() < 0.05) dir = Math.random() * 6.28;
      if (speed) b.step(Math.cos(dir), Math.sin(dir), speed * 0.92, dt);
    };
    switch (v.g) {
      case 'hide':
        if (v.me.role === 'hider' && v.me.spot === null) {
          const s = nearestSpot(b.x, b.y);
          if (s && slow && Math.random() < 0.5) go({ t: 'hide', spot: s.id });
          else roam(v.me.speed);
        } else if (v.me.role === 'seeker') {
          roam(v.me.speed);
          const s = nearestSpot(b.x, b.y);
          if (s && slow && v.phase === 'seeking') go({ t: 'inspect', spot: s.id });
        }
        if (b.x < 20 || b.x > VILLA.w - 20) dir = Math.random() * 6.28;
        break;
      case 'snow':
        roam(v.me.speed * 0.6);
        if (Math.random() < 0.18) go({ t: 'dig' });
        break;
      case 'territory':
      case 'expo':
        roam(v.me.speed);
        break;
      case 'dodge':
        roam(v.me.speed);
        if (slow && b.frame?.x?.some((q) => q[2] === b.id)) go({ t: 'throw', a: v.me.team === 0 ? (Math.random() - 0.5) * 0.7 : Math.PI + (Math.random() - 0.5) * 0.7 });
        break;
      case 'mafia':
        if (!slow || !v.me?.alive) break;
        if (v.phase === 'night' && v.me.canAct && v.me.acted === null) {
          const t = v.seats.filter((s) => s.alive && s.id !== b.id && !v.mates.includes(s.id));
          if (t.length) go({ t: 'pick', id: rnd(t).id });
        } else if ((v.phase === 'vote' || v.phase === 'revote') && v.me.votes === null && v.candidates.length) go({ t: 'vote', id: rnd(v.candidates) });
        else if (v.phase === 'final' && v.me.votes === null && v.accused !== b.id) go({ t: 'yes', v: Math.random() < 0.6 });
        else if (v.phase === 'day' && Math.random() < 0.1) {
          if (Math.random() < 0.4) go({ t: 'skip' });
          else void b.lv({ op: 'gchat', text: rnd(['저 시민이에요', '음… 수상한데요', '누구 조사했어요?', '저는 아니에요!']) }).catch(() => {});
        }
        break;
      case 'liar':
        if (!slow) break;
        if (v.phase === 'hint' && v.turn === b.id) go({ t: 'hint', text: rnd(['자주 봐요', '맛있어요', '겨울에 생각나요', '저는 좋아해요']) });
        else if (v.phase === 'vote' && v.myVote === null) go({ t: 'vote', id: rnd(v.seats.filter((s) => s.id !== b.id)).id });
        else if (v.phase === 'talk' && Math.random() < 0.2) go({ t: 'skip' });
        else if (v.phase === 'guess' && v.isLiar) go({ t: 'guess', text: '붕어빵' });
        break;
      case 'rps':
        if (slow && v.phase === 'pick' && v.myHand === null && v.seats.find((s) => s.id === b.id)?.alive) go({ t: 'hand', h: rnd([0, 1, 2].filter((h) => h !== v.banned)) as 0 | 1 | 2 });
        break;
      case 'omok': {
        const me = v.players.find((p) => p.id === b.id);
        if (slow && me && !v.winner && v.turn === me.stone) {
          const empty = v.board.map((s, k) => (s ? -1 : k)).filter((k) => k >= 0);
          const near = empty.filter((k) => v.last >= 0 && Math.abs((k % v.size) - (v.last % v.size)) < 3 && Math.abs(Math.floor(k / v.size) - Math.floor(v.last / v.size)) < 3);
          go({ t: 'stone', i: rnd(near.length ? near : empty) });
        }
        break;
      }
      case 'dig': {
        if (!slow) break;
        const gone = new Set(b.deltas.flatMap((d) => (d.k === 'piece' || d.k === 'gem' ? [d.id] : [])));
        const l = v.pieces.filter((p) => !gone.has(p.id)).slice(-4);
        if (l.length) {
          const p = rnd(l);
          go(p.k >= 10 ? { t: 'gem', id: p.id } : { t: 'sort', id: p.id, bin: p.k });
        }
        break;
      }
    }
  }
}

const bots: Bot[] = [];
let stopped = false;
let bytes = 0;
for (let i = 0; i < N; i++) {
  const b = new Bot(FROM + i, `${NAMES[i % NAMES.length]}${Math.floor(i / NAMES.length) || ''}`, ((i % 4) + 1) as 1 | 2 | 3 | 4, `bot-uid-${FROM + i}-0000-0000`, URL);
  const r = await b.join().catch((e: Error) => ({ ok: false as const, reason: e.message }));
  if (!r.ok) {
    console.log(`입장 실패 ${FROM + i}: ${r.reason}`);
    b.close();
    fails++;
    continue;
  }
  b.sock.io.engine.on('packet', (p: { data?: string | ArrayBuffer }) => (bytes += typeof p.data === 'string' ? p.data.length : p.data?.byteLength ?? 0));
  bots.push(b);
  void brain(b, i, () => stopped);
  await sleep(30);
}
console.log(`봇 ${bots.length}/${N}명 입장`);
const t0 = Date.now();
const gaps: number[] = [];
let lastS = 0;
bots[0]?.sock.on('s', () => {
  const n = Date.now();
  if (lastS) gaps.push(n - lastS);
  lastS = n;
});
const report = () => {
  const s = [...lat].sort((a, b) => a - b);
  const q = (p: number) => s[Math.floor(s.length * p)] ?? 0;
  const on = bots.filter((b) => b.sock.connected).length;
  const playing = bots.filter((b) => b.view && b.room?.phase === 'playing').length;
  const kinds = new Map<string, number>();
  for (const b of bots) if (b.view && b.room?.phase === 'playing') kinds.set(b.view.g, (kinds.get(b.view.g) ?? 0) + 1);
  const sec = (Date.now() - t0) / 1000;
  console.log(`${Math.round(sec)}초 · 연결 ${on}/${bots.length} · 게임 중 ${playing} (${[...kinds].map(([k, n]) => `${k} ${n}`).join(', ')}) · 응답 p50 ${q(0.5)}ms p95 ${q(0.95)}ms 최대 ${q(1 - 1e-9)}ms · 수신 1인 평균 ${(bytes / bots.length / sec / 1024).toFixed(1)}KB/s · 실패 ${fails}`);
};
const iv = QUIET ? null : setInterval(report, 10000);
if (SEC) {
  await sleep(SEC * 1000);
  stopped = true;
  if (iv) clearInterval(iv);
  report();
  if (why.size) console.log('거절 사유', Object.fromEntries([...why].sort((a, b) => b[1] - a[1]).slice(0, 8)));
  for (const b of bots) b.close();
  await sleep(200);
  process.exit(0);
}
