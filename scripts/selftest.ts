/**
 * 서버 기능 자동 시험 — 시험용 서버를 따로 띄우고 실제 소켓으로 확인합니다.  npm run selftest [항목,항목]
 * (게임 시간은 GAME_FAST 배로 줄여서 진행)
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { nearestSpot, SEEK_VISION, VILLA } from '../shared/arena';
import type { DigView, DodgeView, GameId, HideView, LiarView, MafiaView, OmokView, RpsView, SnowView, TerritoryView } from '../shared/level';
import { Bot, sleep, until, URL_ } from './lib';

const PW = 'selftest-pw';
const dir = mkdtempSync(path.join(tmpdir(), 'level-'));
const only = process.argv[2];
let pass = 0;
const fails: string[] = [];
function ok(c: unknown, name: string, extra: unknown = '') {
  if (c) pass++;
  else fails.push(name);
  console.log(`${c ? '  ok ' : 'FAIL '} ${name}${c ? '' : ` ${typeof extra === 'string' ? extra : JSON.stringify(extra)}`}`);
}
let srv: ReturnType<typeof spawn> | null = null;
async function boot() {
  srv = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
    env: { ...process.env, PORT: new URL(URL_).port, DATA_DIR: dir, ADMIN_PASSWORD: PW, NODE_ENV: 'production', GAME_FAST: '10', RECONNECT_GRACE_SEC: '3', PASS_TO: '90' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  srv.stderr!.on('data', (d) => console.log('[server]', String(d)));
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${URL_}/healthz`)).ok) return;
    } catch {
      /* 켜지는 중 */
    }
    await sleep(100);
  }
  throw new Error('서버가 켜지지 않음');
}
async function halt() {
  const done = new Promise((r) => srv?.once('exit', r));
  srv?.kill('SIGTERM');
  await done;
}
let next = 1;
const party = async (n: number) => {
  const bs = Array.from({ length: n }, () => new Bot(next++));
  for (const b of bs) {
    const r = await b.join();
    if (!r.ok) throw new Error(r.reason);
  }
  return bs;
};
async function roomOf(bs: Bot[], game: GameId, opts = {}) {
  const c = await bs[0].lv({ op: 'create', game, title: '시험방', max: 16, priv: false, opts });
  if (!c.ok) throw new Error(c.reason);
  await until(() => bs[0].room, 3000, '방 생성');
  for (const b of bs.slice(1)) {
    const r = await b.lv({ op: 'join', room: bs[0].room!.id });
    if (!r.ok) throw new Error(r.reason);
    await b.lv({ op: 'ready', v: true });
  }
  const s = await bs[0].lv({ op: 'start' });
  if (!s.ok) throw new Error(s.reason);
  await until(() => bs.every((b) => b.view), 3000, '게임 시작');
}
const bye = (bs: Bot[]) =>
  bs.forEach((b) => {
    b.sock.emit('leave');
    setTimeout(() => b.close(), 100);
  });

const tests: Record<string, () => Promise<void>> = {
  async smooth() {
    const a = new Bot(next++);
    await a.join();
    let n = 0;
    (a.sock as unknown as { on(e: string, f: () => void): void }).on('gs', () => n++);
    await a.lv({ op: 'practice', game: 'territory' });
    await until(() => (a.view as { phase?: string } | null)?.phase === 'play', 8000, '점령전 시작');
    n = 0;
    await sleep(2000);
    ok(n >= 24, '타일이 계속 바뀌는 중에도 위치가 끊김 없이 전송됨', n);
    bye([a]);
  },
  async quick() {
    const bs = Array.from({ length: 4 }, () => new Bot(next++));
    for (const b of bs) await b.join();
    for (const b of bs) ok((await b.lv({ op: 'quick' })).ok, '바로 놀기');
    ok(new Set(bs.map((b) => b.room!.id)).size === 1, '바로 놀기: 흩어지지 않고 한 방에 모임');
    await until(() => bs.every((b) => b.room?.phase === 'playing'), 8000, '자동 시작');
    ok(true, '바로 놀기: 인원이 모이면 방장이 누르지 않아도 시작');
    bye(bs);
  },
  async bots() {
    const a = new Bot(next++);
    const b = new Bot(next++);
    await a.join();
    await b.join();
    ok((await a.lv({ op: 'create', game: 'omok', title: '봇 확인', max: 2, priv: false })).ok, '방 만들기');
    ok((await a.lv({ op: 'bots', n: 5 })).ok && a.room!.members.filter((m) => m.bot).length === 1, '연습 봇은 빈자리까지만');
    const full = await b.lv({ op: 'join', room: a.room!.id });
    await sleep(200);
    ok(full.ok && a.room!.members.length === 2 && !a.room!.members.some((m) => m.bot), '사람이 오면 봇이 자리를 비킴', full);
    ok(!(await b.lv({ op: 'bots', n: 1 })).ok, '방장이 아니면 봇을 못 부름');
    await b.lv({ op: 'leave' });
    await a.lv({ op: 'leave' });
    const [pt, co] = [a.pass.points, a.pass.coins];
    ok((await a.lv({ op: 'practice', game: 'rps' })).ok, '혼자 연습 시작');
    const t0 = Date.now();
    while (a.room?.phase !== 'result' && Date.now() - t0 < 60_000) {
      const v = a.view as { g: string; phase: string; myHand: number | null; banned: number | null } | null;
      if (v?.g === 'rps' && v.phase === 'pick' && v.myHand === null) await a.ga({ t: 'hand', h: v.banned === 0 ? 1 : 0 });
      await sleep(120);
    }
    await sleep(300);
    ok(a.room?.phase === 'result' && a.pass.points === pt && a.pass.coins === co, '봇과 한 판은 포인트·코인 없음', [a.room?.phase, a.pass.points, a.pass.coins]);
    const id = a.room!.id;
    await a.lv({ op: 'leave' });
    await sleep(300);
    ok(!b.rooms.some((r) => r.id === id), '사람이 나가면 봇만 남은 방은 사라짐');
    bye([a, b]);
  },
  async pass() {
    const a = new Bot(next++);
    const r = await a.join();
    ok(r.ok && a.pass.coins === 10, '입장 · 첫 코인 10');
    const x = new Bot(a.no);
    const rx = await x.join();
    ok(!rx.ok && rx.code === 'bound', '다른 기기가 같은 번호 사용 거부');
    const bad = new Bot(999);
    ok(!(await bad.join()).ok, '발급 안 된 번호 거부');
    const other = new Bot(next++, '둘째', 1, a.uid);
    ok(!(await other.join()).ok, '한 기기로 번호 두 개 사용 거부');
    await sleep(600);
    const rr = await x.join(a.pass.code);
    ok(rr.ok && x.pass.coins === 10, '복구 코드로 다른 기기에서 이어하기 (코인 중복 지급 없음)', rr);
    const b = new Bot(next++);
    await b.join();
    await b.lv({ op: 'buy', food: 'tangerine' });
    const tok = b.token;
    b.close();
    await sleep(300);
    const b2 = new Bot(b.no, b.nick, 1, b.uid);
    const rb = await b2.resume(tok);
    ok(rb.ok && b2.id === b.id && b2.pass.inv.tangerine === 1 && b2.pass.coins === 9, '새로고침 뒤 복귀 · 음식과 코인 유지');
    b2.close();
    await sleep(3600);
    const b3 = new Bot(b.no, b.nick, 1, b.uid);
    const rc = await b3.join();
    ok(rc.ok && b3.pass.coins === 9 && b3.pass.inv.tangerine === 1, '세션 만료 뒤 재입장해도 코인·음식 유지', rc);
    ok((await fetch(`${URL_}/api/admin/csv/passes`)).status === 401, '로그인 없이 명단 내려받기 거부');
    ok(!(await b3.adm({ op: 'coins', no: b.no, n: 100 })).ok, '일반 참가자의 관리자 명령 거부');
    bye([x, b3]);
    [a, bad, other].forEach((v) => v.close());
  },
  async food() {
    const [a, b] = await party(2);
    ok((await a.lv({ op: 'buy', food: 'sumung' })).ok && a.pass.coins === 7, '수뭉이빵 구매 −3C');
    const all = await Promise.all(Array.from({ length: 8 }, () => a.lv({ op: 'buy', food: 'cake' })));
    await sleep(50);
    ok(all.filter((r) => r.ok).length === 1 && a.pass.coins === 3, '동시 구매 연타에도 코인이 음수가 되지 않음', a.pass.coins);
    ok((await a.lv({ op: 'hold', food: 'sumung' })).ok, '손에 들기');
    const eat = await a.sock.emitWithAck('act', { t: 'eat' });
    ok(eat.ok, '먹기', eat);
    await sleep(2500);
    ok(!(await a.lv({ op: 'hold', food: 'sumung' })).ok, '먹은 음식은 사라짐');
    let req = 0;
    b.sock.on('req', (q) => void (req = q.reqId));
    const g = await a.lv({ op: 'gift', to: b.id, food: 'cake' });
    if (g.ok) {
      await until(() => req, 2000, '선물 요청');
      b.sock.emit('respond', { reqId: req, accept: true });
      await until(() => b.pass.inv.cake === 1, 2000, '선물 도착');
      ok(!a.pass.inv.cake, '선물: 받은 사람 +1, 보낸 사람 −1');
    } else ok(/가까이/.test((g as { reason: string }).reason), '멀리 있으면 선물 불가', g);
    bye([a, b]);
  },
  async rooms() {
    const bs = await party(6);
    await roomOf(bs.slice(0, 2), 'omok');
    await roomOf(bs.slice(2, 4), 'omok');
    ok(bs[0].room!.id !== bs[2].room!.id, '같은 게임의 방 두 개 동시 진행');
    const v = () => bs[0].view as OmokView;
    const t1 = bs.slice(0, 2).find((b) => b.id === v().players.find((p) => p.stone === (v().turn as 1 | 2))!.id)!;
    const r = await t1.ga({ t: 'stone', i: 5 });
    await sleep(80);
    ok(r.ok && v().board[5] > 0 && (bs[2].view as OmokView).board[5] === 0, '한 방의 수가 다른 방에 영향 없음', r);
    const w0 = bs[0].worldStates;
    const w4 = bs[4].worldStates;
    bs[5].sock.emit('m', [bs[5].x, bs[5].y, 1, 0]);
    await sleep(400);
    ok(bs[0].worldStates === w0, '게임 중에는 마을 위치 데이터를 받지 않음', [w4, bs[4].worldStates]);
    await bs[4].lv({ op: 'create', game: 'snow', title: '<script>x</script>', max: 3, priv: true });
    await until(() => bs[4].room, 2000);
    const pub = (await bs[5].lv({ op: 'rooms' })) as unknown as { rooms: { code?: string }[] };
    ok(pub.rooms.every((x) => !('code' in x)), '방 목록에 입장 코드 없음');
    ok(!(await bs[5].lv({ op: 'join', room: bs[4].room!.id })).ok, '비공개 방은 코드 필요');
    ok((await bs[5].lv({ op: 'join', room: bs[4].room!.id, code: bs[4].room!.code! })).ok, '코드로 입장');
    await bs[4].lv({ op: 'leave' });
    await sleep(100);
    ok(bs[5].room?.hostId === bs[5].id, '방장이 나가면 다음 사람이 방장');
    if (bs[0].room?.phase === 'playing') bs[0].sock.emit('leave');
    await until(() => bs[1].room?.phase === 'result', 3000, '상대 이탈 시 종료');
    ok(bs[1].room!.result!.title.includes('승리'), '상대가 나가면 게임이 안전하게 끝남');
    await bs[1].lv({ op: 'leave' });
    await sleep(50);
    ok(bs[1].room === null, '결과 화면에서 마을로');
    bye(bs);
  },
  async mafia() {
    for (const n of [6, 9]) {
      const bs = await party(n);
      await roomOf(bs, 'mafia');
      const v = (b: Bot) => b.view as MafiaView;
      const role = (b: Bot) => v(b).me!.role;
      const maf = bs.filter((b) => role(b) === 'mafia');
      ok(
        maf.length === (n >= 8 ? 2 : 1) && bs.filter((b) => role(b) === 'police').length === 1 && bs.filter((b) => role(b) === 'doctor').length === 1,
        `${n}명 직업 배정 (마피아 ${maf.length})`,
      );
      const start = Date.now();
      let secret = false;
      while (v(bs[0]).phase !== 'end' && Date.now() - start < 60_000) {
        const alive = bs.filter((b) => v(b).me?.alive);
        const ph = v(bs[0]).phase;
        if (ph === 'night') {
          if (!secret) {
            secret = true;
            await maf[0].lv({ op: 'gchat', text: '우리끼리' });
            await sleep(30);
            ok(!bs.some((b) => !maf.includes(b) && b.chats.some((c) => c.text === '우리끼리')), '마피아 밤 채팅은 마피아에게만');
            const cz = bs.find((b) => role(b) === 'citizen')!;
            ok(!(await cz.lv({ op: 'gchat', text: '밤인데' })).ok, '시민은 밤에 채팅 불가');
          }
          for (const b of alive) {
            if (v(b).phase !== 'night' || role(b) === 'citizen' || v(b).me!.acted !== null) continue;
            const t = alive.filter((x) => role(b) === 'doctor' || (x !== b && !(role(b) === 'mafia' && role(x) === 'mafia')));
            await b.ga({ t: 'pick', id: t[Math.floor(Math.random() * t.length)].id });
          }
        } else if (ph === 'vote' || ph === 'revote') {
          for (const b of alive) if (v(b).candidates.length && v(b).me!.votes === null) await b.ga({ t: 'vote', id: v(b).candidates[0] });
        } else if (ph === 'final') {
          for (const b of alive) if (b.id !== v(b).accused) await b.ga({ t: 'yes', v: true });
        } else if (ph === 'day') for (const b of alive) await b.ga({ t: 'skip' });
        await sleep(40);
      }
      ok(v(bs[0]).phase === 'end' && v(bs[0]).winner, `${n}명 게임 끝까지 진행 (${v(bs[0]).winner} 승)`);
      await until(() => bs[0].room?.phase === 'result', 2000);
      const leak = bs
        .filter((b) => role(b) !== 'mafia')
        .some((b) =>
          b.views.some((raw) => {
            const x = raw as MafiaView;
            return x.phase !== 'end' && x.seats.some((s) => s.id !== b.id && s.role && s.alive);
          }),
        );
      ok(!leak, '시민·경찰·의사에게 살아 있는 사람의 직업이 전송되지 않음');
      const police = bs.find((b) => role(b) === 'police')!;
      ok(bs.every((b) => b === police || !b.views.some((x) => (x as MafiaView).checks.length)), '조사 결과는 경찰에게만');
      ok(v(bs[0]).seats.every((s) => s.role), '종료 후 최종 역할 공개');
      ok(bs.filter((b) => b.pass.acts.includes('g:mafia')).length >= 3, '게임 참여 활동 인증');
      bye(bs);
      await sleep(150);
    }
  },
  async hide() {
    const bs = await party(5);
    await roomOf(bs, 'hide', { seekers: 1 });
    const v = (b: Bot) => b.view as HideView;
    const sk = bs.find((b) => v(b).me.role === 'seeker')!;
    const hs = bs.filter((b) => b !== sk);
    for (const b of bs) Object.assign(b, { x: v(b).me.x, y: v(b).me.y });
    ok(v(sk).me.speed === 0, '준비 시간에는 술래 이동 불가');
    const walk = async (b: Bot, gx: number, gy: number, sp: number, stop: () => boolean) => {
      const C = 8;
      const g = VILLA.grid;
      const key = (i: number, j: number) => j * 1000 + i;
      const s = [Math.round(b.x / C), Math.round(b.y / C)];
      const prev = new Map<number, number>([[key(s[0], s[1]), -1]]);
      const q = [s];
      let end = -1;
      while (q.length) {
        const [i, j] = q.shift()!;
        if (Math.hypot(i * C - gx, j * C - gy) < 14) {
          end = key(i, j);
          break;
        }
        for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ni = i + a;
          const nj = j + c;
          if (ni < 0 || nj < 0 || prev.has(key(ni, nj)) || !g.canStand(ni * C, nj * C)) continue;
          prev.set(key(ni, nj), key(i, j));
          q.push([ni, nj]);
        }
      }
      if (end < 0) return false;
      const steps: number[] = [];
      for (let k = end; k !== -1; k = prev.get(k)!) steps.unshift(k);
      for (const k of steps) {
        if (stop()) return false;
        b.x = (k % 1000) * C;
        b.y = Math.floor(k / 1000) * C;
        b.sock.emit('gi', [b.x, b.y, 0, 1]);
        await sleep((C / sp) * 1000);
      }
      return true;
    };
    const near = VILLA.spots.map((s) => ({ s, d: Math.hypot(s.x - hs[0].x, s.y - hs[0].y) })).sort((a, b) => a.d - b.d).map((e) => e.s);
    let spot: ReturnType<typeof nearestSpot> = null;
    for (const s of near.slice(0, 5)) {
      if (!(await walk(hs[0], s.x, s.y + 6, 110, () => false))) continue;
      spot = nearestSpot(hs[0].x, hs[0].y);
      if (spot) break;
    }
    const hid = spot ? await hs[0].ga({ t: 'hide', spot: spot.id }) : { ok: false };
    ok(hid.ok, '가구에 숨기', hid);
    ok(sk.frames.filter(() => v(sk).phase === 'hiding').every((f) => f.p.every((p) => p[0] === sk.id)), '숨는 시간에 술래에게 다른 사람 위치가 전송되지 않음');
    await until(() => v(sk).phase === 'seeking', 5000, '탐색 시작');
    sk.frames.length = 0;
    ok(!hs.some((h) => h !== hs[0] && v(h).me.spot === spot?.id) && v(sk).me.spot === null, '숨은 위치는 본인만 앎');
    Object.assign(sk, { x: v(sk).me.x, y: v(sk).me.y });
    if (spot) await walk(sk, spot.x, spot.y + 6, 118, () => v(sk).phase !== 'seeking');
    ok(!sk.frames.some((f) => f.p.some((p) => p[0] === hs[0].id)), '숨은 사람의 위치가 술래에게 전송되지 않음');
    ok(
      !sk.frames.some((f) => {
        const me = f.p.find((p) => p[0] === sk.id);
        return f.p.some((p) => p[0] !== sk.id && me && Math.hypot(p[1] - me[1], p[2] - me[2]) > SEEK_VISION + 30);
      }),
      '시야 밖 참가자의 위치가 전송되지 않음',
    );
    if (v(sk).phase === 'seeking' && spot) {
      const r = await sk.ga({ t: 'inspect', spot: spot.id });
      await sleep(80);
      ok(r.ok && v(sk).found.includes(hs[0].id), '조사하면 발견', r);
      ok(!(await sk.ga({ t: 'inspect', spot: spot.id })).ok, '조사 대기 시간');
    } else console.log('  (시간이 짧아 조사 단계는 건너뜀)');
    await until(() => bs[0].room?.phase === 'result', 14_000, '숨바꼭질 종료');
    ok(bs[0].room!.result!.title.length > 0, `결과: ${bs[0].room!.result!.title}`);
    bye(bs);
  },
  async arena() {
    const bs = await party(4);
    await roomOf(bs, 'territory');
    const v = () => bs[0].view as TerritoryView;
    for (const b of bs) Object.assign(b, { x: (b.view as TerritoryView).me.x, y: (b.view as TerritoryView).me.y });
    await until(() => v().phase === 'play', 4000);
    for (let k = 0; k < 40; k++) {
      for (const b of bs) b.step(b.x < 200 ? 1 : -1, k % 8 < 4 ? 0.3 : -0.3, 120, 0.05);
      await sleep(50);
    }
    ok(bs[0].deltas.some((d) => d.k === 'tiles' && d.pct), '이동만으로 타일 점령 · 점유율 전송');
    const bx = bs[0].x;
    bs[0].x += 300;
    bs[0].sock.emit('gi', [bs[0].x, bs[0].y, 3, 1]);
    await sleep(100);
    ok(Math.abs(bs[0].x - bx) < 120, '순간이동 시도 차단');
    await until(() => bs[0].room?.phase === 'result', 14_000);
    const c = bs.map((b) => b.pass.coins);
    ok(bs.every((b) => b.pass.acts.includes('g:territory')) && c.every((n) => n === 13 || n === 15), '점령전 완료 보상 (+3, 승리 +2)', c);
    await bs[0].lv({ op: 'again' });
    for (const b of bs.slice(1)) await b.lv({ op: 'ready', v: true });
    const st = await bs[0].lv({ op: 'start' });
    ok(st.ok, '결과 → 대기실 → 다시 시작', st);
    await until(() => bs[0].room?.phase === 'result', 20_000);
    ok(bs.every((b) => b.pass.points === 1), '같은 게임을 반복해도 포인트는 1점');
    const bot = bs[0];
    await bot.lv({ op: 'leave' });
    await roomOf([bot], 'snow');
    const sv = () => bot.view as SnowView;
    ok(sv().g === 'snow', '눈 치우기 혼자 시작');
    Object.assign(bot, { x: sv().me.x, y: sv().me.y });
    let dx = 1;
    let dy = 0.4;
    for (let k = 0; k < 600 && !bot.pass.acts.includes('g:snow'); k++) {
      const ox = bot.x;
      const oy = bot.y;
      bot.step(dx, dy, 100, 0.06);
      const nx = bot.x;
      await sleep(60);
      if (Math.abs(bot.x - nx) > 3 || Math.hypot(bot.x - ox, bot.y - oy) < 1) {
        dx = Math.random() * 2 - 1;
        dy = Math.random() * 2 - 1;
      }
      if (k % 6 === 0) await bot.ga({ t: 'dig' });
    }
    ok(bot.pass.acts.includes('g:snow'), '눈 치우기 작업량 달성 → 인증', sv().work);
    await bs[1].lv({ op: 'leave' });
    const jr = await bs[1].lv({ op: 'join', room: bot.room!.id });
    await sleep(100);
    ok(jr.ok && bs[1].view?.g === 'snow', '진행 중인 힐링 게임에 합류', jr);
    bye(bs);
  },
  async dig() {
    const [a, b] = await party(2);
    await roomOf([a, b], 'dig', { dig: 'sort' });
    const v = a.view as DigView;
    const top = [...v.pieces].reverse().filter((p) => p.k < 10);
    ok(!(await a.ga({ t: 'sort', id: top[0].id, bin: (top[0].k + 1) % 5 })).ok, '틀린 상자는 거부');
    await sleep(130);
    const [r1, r2] = await Promise.all([a.ga({ t: 'sort', id: top[0].id, bin: top[0].k }), b.ga({ t: 'sort', id: top[0].id, bin: top[0].k })]);
    ok(r1.ok !== r2.ok, '같은 물건을 동시에 잡아도 한 명만 획득');
    for (const p of top.slice(1, 60)) {
      await sleep(125);
      await a.ga({ t: 'sort', id: p.id, bin: p.k });
      if (a.pass.acts.includes('g:dig')) break;
    }
    ok(a.pass.acts.includes('g:dig') && !b.pass.acts.includes('g:dig'), '작업량 달성한 사람만 인증');
    bye([a, b]);
  },
  async liar() {
    const bs = await party(4);
    await roomOf(bs, 'liar');
    const v = (b: Bot) => b.view as LiarView;
    const liar = bs.find((b) => v(b).isLiar)!;
    ok(bs.filter((b) => v(b).isLiar).length === 1 && v(liar).word === null && bs.filter((b) => v(b).word).length === 3, '라이어에게만 제시어가 가지 않음');
    const word = v(bs.find((b) => b !== liar)!).word!;
    const t = Date.now();
    while (v(bs[0]).phase !== 'end' && Date.now() - t < 20_000) {
      const p = v(bs[0]).phase;
      if (p === 'hint') await bs.find((b) => b.id === v(bs[0]).turn)?.ga({ t: 'hint', text: '음 그거' });
      if (p === 'talk') for (const b of bs) await b.ga({ t: 'skip' });
      if (p === 'vote') for (const b of bs) if (v(b).myVote === null) await b.ga({ t: 'vote', id: b === liar ? bs.find((x) => x !== liar)!.id : liar.id });
      if (p === 'guess') await liar.ga({ t: 'guess', text: word });
      await sleep(30);
    }
    ok(v(bs[0]).phase === 'end' && v(bs[0]).guess === word, '라이어가 제시어를 맞혀 역전');
    ok(!liar.views.some((x) => (x as LiarView).phase !== 'end' && (x as LiarView).word), '진행 중 라이어에게 제시어 유출 없음');
    bye(bs);
  },
  async rps() {
    const [a, b] = await party(2);
    await roomOf([a, b], 'rps');
    const v = (x: Bot) => x.view as RpsView;
    await a.ga({ t: 'hand', h: 1 });
    await sleep(60);
    ok(v(b).seats.find((s) => s.id === a.id)!.picked && v(b).seats.every((s) => s.hand === null), '상대 선택은 공개 전까지 숨김');
    await b.ga({ t: 'hand', h: 1 });
    await until(() => v(a).phase === 'reveal', 2000);
    ok(v(a).outcome === 'draw', '같은 손 → 비김');
    const t = Date.now();
    while (v(a).phase !== 'end' && Date.now() - t < 15_000) {
      if (v(a).phase === 'pick' && v(a).myHand === null) {
        await Promise.all([a.ga({ t: 'hand', h: 1 }), b.ga({ t: 'hand', h: 0 })]);
      }
      await sleep(30);
    }
    ok(v(a).winner === a.id && v(a).seats.find((s) => s.id === a.id)!.score === 2, '바위가 가위를 이김 · 2선승');
    await until(() => a.pass.items.includes('pin1'), 2000, '핀');
    ok(b.pass.items.includes('pin0'), '마지막 손의 기념 핀 획득');
    const g = await party(6);
    await roomOf(g, 'rps');
    const t2 = Date.now();
    while (v(g[0]).phase !== 'end' && Date.now() - t2 < 40_000) {
      if (v(g[0]).phase === 'pick')
        for (const x of g) {
          const vx = v(x);
          const s = vx.seats.find((q) => q.id === x.id)!;
          const hands = ([0, 1, 2] as const).filter((h) => h !== vx.banned);
          if (s.alive && vx.myHand === null) await x.ga({ t: 'hand', h: hands[Math.floor(Math.random() * hands.length)] });
        }
      await sleep(25);
    }
    ok(v(g[0]).winner !== null, `6명 단체전 우승자 결정 (비김 ${v(g[0]).totalDraws}번)`);
    bye([a, b, ...g]);
  },
  async dodge() {
    const bs = await party(4);
    await roomOf(bs, 'dodge');
    const v = (b: Bot) => b.view as DodgeView;
    for (const b of bs) Object.assign(b, { x: v(b).me.x, y: v(b).me.y });
    await until(() => v(bs[0]).phase === 'play', 4000);
    const t = Date.now();
    let threw = 0;
    while (bs[0].room?.phase !== 'result' && Date.now() - t < 30_000) {
      for (const b of bs) {
        const ball = b.frame?.x?.[0];
        if (!ball) continue;
        const foe = b.frame!.p.find((p) => v(b).players[p[0]]?.[2] !== v(b).me.team && !v(b).players[p[0]]?.[3]);
        if (ball[2] === b.id) {
          if (foe && (await b.ga({ t: 'throw', a: Math.atan2(foe[2] - b.y, foe[1] - b.x) })).ok) threw++;
        } else if (!ball[2]) b.step(ball[0] - b.x, ball[1] + 4 - b.y, 100, 0.05);
      }
      await sleep(50);
    }
    ok(threw > 0 && bs[0].room?.phase === 'result', `피구 진행 (던지기 ${threw}번, 아웃 ${bs[0].deltas.filter((d) => d.k === 'hit').length}번)`);
    bye(bs);
  },
  async quest() {
    const ad = new Bot(0);
    await ad.admin(PW);
    const [a, b, c] = await party(3);
    const q = (await a.lv({ op: 'asks' })) as unknown as { list: { id: number; preset: boolean }[] };
    await a.lv({ op: 'askLike', id: q.list[0].id });
    ok(!a.pass.acts.includes('qa'), '예비 질문 공감은 인증되지 않음');
    await b.lv({ op: 'ask', text: '졸업 후 가장 하고 싶은 일은?', anon: true });
    ok(b.pass.acts.includes('qa') && b.pass.points === 1, '질문 등록 → Q&A 1P');
    const q2 = (await a.lv({ op: 'asks' })) as unknown as { list: { id: number; preset: boolean; nickname: string }[] };
    const real = q2.list.find((x) => !x.preset)!;
    ok(real.nickname === '익명', '익명 질문의 작성자 비공개');
    await a.lv({ op: 'askLike', id: real.id });
    ok(a.pass.acts.includes('qa'), '참가자 질문 공감 → Q&A 1P');
    await ad.adm({ op: 'vrCert', no: c.no, game: 'beat', score: 120000 });
    await sleep(50);
    ok(c.pass.points === 2 && c.pass.coins === 15, 'VR 인증 2P + 5C', [c.pass.points, c.pass.coins]);
    await ad.adm({ op: 'vrCert', no: c.no, game: 'beat', score: 130000 });
    await sleep(50);
    ok(c.pass.points === 2 && c.pass.coins === 15, 'VR 중복 인증에도 포인트·코인 한 번만');
    await ad.adm({ op: 'act', no: c.no, act: 'g:omok', on: true });
    await sleep(50);
    ok(c.pass.points === 3 && !c.pass.eligible, '3P여도 교류 활동이 없으면 자격 없음');
    await c.lv({ op: 'wish', text: '<img src=x onerror=alert(1)> 졸업 축하해요', anon: false });
    ok(c.pass.eligible && c.got.some((g) => g.quest), '축하 메시지까지 → 추첨 자격 + QUEST 알림');
    ok(!(await b.lv({ op: 'wish', text: '짧', anon: false })).ok, '너무 짧은 메시지 거부');
    const wl = (await a.lv({ op: 'wishes' })) as unknown as { list: { id: number; hearts: number }[] };
    await a.lv({ op: 'heart', id: wl.list[0].id });
    const wl2 = (await a.lv({ op: 'wishes' })) as unknown as { list: { hearts: number }[] };
    ok(wl2.list[0].hearts === 1, '메시지 공감');
    ok((await a.lv({ op: 'expoEnter' })).ok, '갤러리 입장');
    await until(() => a.view?.g === 'expo', 2000);
    ok(a.pass.items.includes('ticket'), '전시 티켓');
    const w = (await a.lv({ op: 'works' })) as unknown as { works: { id: number; title: string }[] };
    ok(w.works.length === 19, '실제 작품 19점');
    await a.lv({ op: 'workNote', id: w.works[0].id, kind: 'cheer', text: '선배님 작품 정말 멋져요!', anon: false });
    ok(a.pass.acts.includes('msg') && a.pass.items.includes(`poster${w.works[0].id}`) && a.pass.items.includes('postcard'), '방명록 → 교류 인증 · 포스터 · 엽서');
    await a.lv({ op: 'leave' });
    for (const x of [a, b]) for (const g of ['g:omok', 'g:rps', 'g:snow'] as const) await ad.adm({ op: 'act', no: x.no, act: g, on: true });
    ok(!(await ad.adm({ op: 'drawGo' })).ok, '자격 확정 전에는 추첨 불가');
    await ad.adm({ op: 'drawLock', v: true });
    await ad.adm({ op: 'drawReady', rank: 1 });
    ok((await ad.adm({ op: 'drawGo' })).ok, '1등 추첨 시작');
    ok(!(await ad.adm({ op: 'drawGo' })).ok, '추첨 버튼 연타 방지');
    await sleep(200);
    ok(a.ev.draw.phase === 'rolling' && !a.ev.draw.winner && !a.ev.draw.winners.length, '굴러가는 동안 당첨자를 화면에 보내지 않음');
    await until(() => a.ev.draw.phase === 'reveal', 8000);
    const w1 = a.ev.draw.winner!;
    ok([a, b, c].some((x) => x.no === w1.no), '자격 있는 사람이 당첨');
    await ad.adm({ op: 'drawReady', rank: 1 });
    ok(!(await ad.adm({ op: 'drawGo' })).ok, '1등은 한 명만');
    await ad.adm({ op: 'drawVoid', id: w1.id, reason: '부재' });
    await ad.adm({ op: 'drawGo' });
    await until(() => a.ev.draw.phase === 'reveal', 8000);
    const w2 = a.ev.draw.winner!;
    ok(w2.no !== w1.no, '부재 재추첨 · 취소된 사람 제외');
    await ad.adm({ op: 'drawReady', rank: 2 });
    await ad.adm({ op: 'drawGo' });
    await until(() => a.ev.draw.phase === 'reveal', 8000);
    ok(![w1.no, w2.no].includes(a.ev.draw.winner!.no), '다른 등수에서도 중복 당첨 없음');
    type Info = { info: { winners: unknown[]; wishes: unknown[] } };
    const before = (await ad.adm({ op: 'info' })) as unknown as Info;
    [a, b, c, ad].forEach((x) => x.close());
    await halt();
    await boot();
    const ad2 = new Bot(0);
    const tok = await ad2.admin(PW);
    const after = (await ad2.adm({ op: 'info' })) as unknown as Info;
    ok(JSON.stringify(after.info.winners) === JSON.stringify(before.info.winners) && after.info.wishes.length === before.info.wishes.length, '서버를 껐다 켜도 당첨·메시지 유지');
    const a2 = new Bot(a.no, '다시', 1, a.uid);
    ok((await a2.join()).ok && a2.pass.eligible, '재시작 뒤에도 자격 유지');
    const auth = { authorization: `Bearer ${tok}` };
    const csv = await (await fetch(`${URL_}/api/admin/csv/wishes`, { headers: auth })).text();
    ok(csv.includes('졸업 축하해요'), '메시지 CSV 내보내기');
    const bk = await (await fetch(`${URL_}/api/admin/backup.json`, { headers: auth })).text();
    const rs = await fetch(`${URL_}/api/admin/restore`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: bk });
    ok(rs.ok, '백업 → 복원');
    bye([a2]);
    ad2.close();
  },
  async ending() {
    const ad = new Bot(0);
    await ad.admin(PW);
    const bs = await party(5);
    for (const [i, b] of bs.entries()) await b.lv({ op: 'wish', text: `선배님 졸업 축하드려요 ${i}`, anon: i % 2 === 0 });
    await roomOf(bs.slice(0, 2), 'omok');
    await bs[2].lv({ op: 'expoEnter' });
    await ad.adm({ op: 'endingSet', auto: true, perMs: 1500, workMs: 1500 });
    await ad.adm({ op: 'endingPreview', phase: 'works' });
    await sleep(100);
    ok(ad.ev.ending.preview && bs[3].ev.ending.phase === 'off', '미리보기는 참가자 화면에 나타나지 않음');
    await ad.adm({ op: 'ending', cmd: 'end' });
    await ad.adm({ op: 'ending', cmd: 'start' });
    await until(() => bs.every((b) => b.ev.ending.phase === 'soon'), 2000);
    ok(!/닫|모였/.test(bs[0].why), '안내 중에는 게임을 강제 종료하지 않음');
    await ad.adm({ op: 'ending', cmd: 'next' });
    await until(() => bs.every((b) => b.ev.ending.phase === 'expo' && !b.room), 3000);
    const spread = Math.max(...bs.map((b) => b.at.ev)) - Math.min(...bs.map((b) => b.at.ev));
    ok(spread < 200, `모든 접속자가 동시에 엔딩 전환 (차이 ${spread}ms)`);
    await ad.adm({ op: 'endingGo', phase: 'works' });
    await until(() => bs[0].ev.ending.phase === 'works' && bs[0].ev.ending.idx === 1, 15_000);
    ok(bs[0].works.length === 19 && bs[0].wishes.length >= 5, `작품 19점 · 메시지 ${bs[0].wishes.length}개 전달, 자동 넘김`);
    ok(!JSON.stringify(bs[0].wishes).includes('realName'), '엔딩 목록에 실명 정보 없음');
    await ad.adm({ op: 'ending', cmd: 'skip' });
    await sleep(60);
    ok(bs[0].ev.ending.phase === 'gather', '구간 건너뛰기');
    await ad.adm({ op: 'ending', cmd: 'pause' });
    await sleep(60);
    ok(bs[0].ev.ending.paused, '일시정지');
    await ad.adm({ op: 'ending', cmd: 'resume' });
    await ad.adm({ op: 'endingGo', phase: 'title' });
    await sleep(60);
    ok(bs[0].ev.ending.phase === 'title', '크레딧');
    const late = new Bot(next++);
    await late.join();
    await until(() => late.wishes.length > 0, 2000);
    ok(late.ev.ending.phase === 'title', '도중에 들어온 사람도 같은 장면');
    await ad.adm({ op: 'ending', cmd: 'end' });
    await ad.adm({ op: 'mode', mode: 'free' });
    bye([...bs, late]);
    ad.close();
  },
};

(async () => {
  await boot();
  for (const [name, f] of Object.entries(tests)) {
    if (only && !only.split(',').includes(name)) continue;
    console.log(`\n[${name}]`);
    try {
      await f();
    } catch (e) {
      ok(false, `${name} 중단`, String(e instanceof Error ? e.stack : e));
    }
  }
  await halt();
  console.log(`\n통과 ${pass} · 실패 ${fails.length}${fails.length ? '\n - ' + fails.join('\n - ') : ''}`);
  process.exit(fails.length ? 1 : 0);
})();
