/**
 * 서버 기능 자동 시험 — 시험용 서버를 따로 띄우고 실제 소켓으로 확인합니다.  npm run selftest [항목,항목]
 * (게임 시간은 GAME_FAST 배로 줄여서 진행)
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DODGE } from '../shared/arena';
import { DEFAULT_SCHEDULE, MAFIA_ROLE_NAME, MAFIA_SIDE, mafiaRoles } from '../shared/level';
import type { MafiaRole } from '../shared/level';
import { DodgeGame, SnowGame, TerritoryGame } from '../server/games/arena';
import { MafiaGame } from '../server/games/mafia';
import { LevelStore } from '../server/LevelStore';
import type { DodgeView, FourView, GameDelta, GameId, GiftView, LiarView, MafiaView, OmokView, PairsView, RpsView, SnowView, TerritoryView } from '../shared/level';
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
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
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
  // 윈도우의 kill 은 강제 종료라서, 정상 종료(SIGTERM)와 같은 동작은 메시지로 부탁
  srv?.send('shutdown');
  await done;
}
/** 전원이 나간 것처럼 강제 종료 */
async function crash() {
  const done = new Promise((r) => srv?.once('exit', r));
  srv?.kill('SIGKILL');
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

/** 기믹과 기록 이전을 서버 없이 확인 */
/* eslint-disable @typescript-eslint/no-explicit-any */
function partyUnit() {
  const mk = (G: any, n: number) => {
    const deltas: GameDelta[] = [];
    const host = new Proxy({}, { get: (_t, k) => (k === 'delta' ? (d: GameDelta) => deltas.push(d) : () => undefined) });
    const g = new G(host, Array.from({ length: n }, (_, i) => ({ id: i + 1, nickname: `P${i + 1}`, look: 0, grade: 1 }))) as any;
    g.start();
    return { g, deltas };
  };
  const walk = (g: any, id: number, dx: number) => {
    const m = g.mv.get(id);
    m.lastAt = Date.now() - 500;
    m.budget = 40;
    g.move(id, [m.x + dx, m.y, 3, 1]);
  };
  const { g: t, deltas: td } = mk(TerritoryGame, 4);
  t.phase = 'play';
  t.endsAt = Date.now() + 60_000;
  const count = () => t.tiles.filter((x: number) => x === t.team.get(1)).length;
  const [x0, y0] = [t.mv.get(1).x, t.mv.get(1).y];
  const dir = x0 < 300 ? 4 : -4;
  for (const [kind, name, min] of [[0, '물감 폭탄', 10], [1, '십자 물감', 8]] as [number, string, number][]) {
    const was = count();
    t.items = [[kind + 1, t.mv.get(1).x + dir, y0, kind]];
    walk(t, 1, dir);
    ok(count() - was >= min && !t.items.length, `점령전 ${name}: 줍자마자 주변이 칠해짐`, count() - was);
  }
  const sp = t.view(1).me.speed;
  t.items = [[9, t.mv.get(1).x + dir, y0, 2]];
  walk(t, 1, dir);
  ok(t.view(1).me.speed > sp && t.view(2).me.speed === sp && td.some((d) => d.k === 'got' && d.kind === 2), '점령전 장화: 주운 사람만 빨라짐');
  t.boots.tick(Date.now() + 99_000, () => undefined);
  ok(t.view(1).me.speed === sp, '장화 시간이 끝나면 원래 속도');
  t.nextItem = 0;
  t.tick(Date.now(), 0.05);
  ok(t.items.length === 1 && t.items[0][1] % 16 === 8, '점령전 아이템이 시간마다 놓임', t.items);

  const { g: s, deltas: sd } = mk(SnowGame, 2);
  s.items = [[1, s.mv.get(1).x + 4, s.mv.get(1).y, 3]];
  walk(s, 1, 4);
  ok(s.plow.has(1) && !s.plow.has(2) && s.frame().p.find((q: number[]) => q[0] === 1)[5] === 1, '눈 치우기 제설기: 주운 사람만 탐');
  const cells = () => s.depth.filter((d: number, i: number) => d !== s.field.start[i]).length;
  s.depth = s.field.start.map((d: number) => (d ? 3 : 0));
  s.field.start = [...s.depth];
  s.total = s.left = s.depth.reduce((a: number, b: number) => a + b, 0);
  s.act(1, { t: 'dig' });
  ok(cells() >= 3, '제설기는 한 번에 넓게 치움', cells());
  s.depth = s.depth.map((d: number, i: number) => (i % 2 ? 0 : d));
  s.left = s.depth.reduce((a: number, b: number) => a + b, 0);
  const left = s.left;
  s.storm.at = 0;
  s.tick(Date.now(), 0.05);
  ok(s.left === left && sd.some((d) => d.k === 'blizzard' && d.soon), '눈보라: 먼저 알려줌');
  s.storm.at = 0;
  s.tick(Date.now(), 0.05);
  ok(s.left > left && s.left - left <= 36 && s.left === s.depth.reduce((a: number, b: number) => a + b, 0), '눈보라: 치운 자리에 조금만 다시 쌓임', s.left - left);
  for (let k = 0; k < 4; k++) s.part(100, 100);
  ok(s.men.length === 1 && s.plow.has(2), '눈사람 완성: 모두 제설기');

  const toss = (catching: boolean, gap: number) => {
    const { g: d } = mk(DodgeGame, 4);
    d.phase = 'play';
    d.endsAt = Date.now() + 60_000;
    const by = [...d.team.entries()].find(([, tm]: any) => tm === 0)![0];
    const to = [...d.team.entries()].find(([, tm]: any) => tm === 1)![0];
    const m = d.mv.get(to);
    if (catching) d.act(to, { t: 'throw', a: 0 });
    Object.assign(d.balls[0], { x: m.x - 4, y: m.y - 9 - gap, vx: 60, vy: 0, held: null, by });
    d.tick(Date.now(), 0.05);
    return d.out.has(to) ? 'hit' : d.out.has(by) ? 'catch' : 'miss';
  };
  ok(toss(false, 0) === 'hit' && toss(true, 0) === 'catch', '피구: 받는 자세면 받고, 아니면 아웃');
  ok(toss(true, 14) === 'catch' && toss(false, 14) === 'miss' && DODGE.catchMs >= 650, '피구: 받을 때는 조금 빗나간 공도 손에 닿음');

  const st = new LevelStore(path.join(mkdtempSync(path.join(tmpdir(), 'level-old-')), 'level.json'));
  const old = JSON.parse(JSON.stringify(st.d));
  old.fix = 1;
  old.screen = 'vr';
  old.closedGames = ['hide', 'mafia'];
  old.schedule = [{ time: '16:40', title: '입장 · 굿즈 · 푸드코트 · VR 자유 체험' }, { time: '17:30', title: '자유 활동 — 웹 게임 · VR · 애프터 갤러리' }];
  old.passes = { 7: { no: 7, owner: null, nickname: '옛기록', grade: 1, gradeText: '', look: 0, firstAt: 1, blocked: false, muted: false, excluded: false, code: 'ABCD', coins: 22, inv: { cake: 1 }, acts: { 'g:hide': { by: 'play', at: 1 }, 'g:dig': { by: 'play', at: 1 }, vr: { by: 'admin', at: 1 }, msg: { by: 'play', at: 1 } }, items: [], seen: [] } };
  old.vrRecords = [{ id: 1, no: 7, nickname: '옛기록', game: 'beat', score: 100, at: 1 }];
  ok(st.load(old), '이전 기록 불러오기');
  const me = st.my(7) as any;
  ok(me.points === 5 && me.coins === 22 && me.acts.includes('g:hide') && me.acts.includes('g:dig') && me.eligible && me.vr.length === 1, '없앤 게임으로 받은 포인트·코인·VR 기록 유지', me);
  ok(st.d.screen === 'start' && st.d.closedGames.join() === 'mafia' && st.d.schedule[0].title === DEFAULT_SCHEDULE[0].title && st.d.schedule[1].title === DEFAULT_SCHEDULE[5].title, '시간표·화면 설정만 새 구성으로', [st.d.screen, st.d.schedule]);
}

/** 직업 능력을 하나씩 확인 (서버 없이 게임 규칙만) */
function mafiaUnit() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const make = (roles: MafiaRole[]): any => {
    const host = new Proxy({}, { get: () => () => undefined });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = new MafiaGame(host as any, roles.map((_, i) => ({ id: i + 1, nickname: `P${i + 1}`, look: 0 })) as any) as any;
    g.seats.sort((x: { id: number }, y: { id: number }) => x.id - y.id);
    g.seats.forEach((s: { role: MafiaRole }, i: number) => (s.role = roles[i]));
    g.start();
    g.next();
    return g;
  };
  const alive = (g: { seats: { alive: boolean }[] }, i: number) => g.seats[i - 1].alive;
  let g = make(['mafia', 'soldier', 'doctor', 'police', 'citizen', 'citizen']);
  g.act(1, { t: 'pick', id: 2 });
  g.next();
  ok(alive(g, 2) && g.view(5).seats[1].role === 'soldier', '군인: 첫 공격을 버티고 정체 공개');
  g.next();
  g.next();
  g.next();
  g.next();
  ok(g.phase === 'night', '다음 밤으로');
  g.act(1, { t: 'pick', id: 2 });
  g.next();
  ok(!alive(g, 2), '군인: 두 번째 공격에는 탈락');
  const hang = (x: typeof g, who: number) => {
    x.phase = 'day';
    x.next();
    for (const s of x.seats) if (s.alive) x.act(s.id, { t: 'vote', id: who });
    x.next();
    x.next();
    for (const s of x.seats) if (s.alive && s.id !== who) x.act(s.id, { t: 'yes', v: true });
    x.next();
  };
  g = make(['mafia', 'politician', 'jester', 'police', 'citizen', 'citizen', 'citizen']);
  hang(g, 2);
  ok(alive(g, 2) && g.seats[1].open, '정치인: 투표로 처형되지 않고 정체 공개');
  hang(g, 3);
  ok(!alive(g, 3) && g.seats[2].jestWin && g.phase !== 'end', '광대: 처형되면 승리, 게임은 계속');
  g = make(['mafia', 'reporter', 'detective', 'spy', 'doctor', 'citizen', 'citizen', 'medium', 'citizen']);
  ok(!g.act(2, { t: 'pick', id: 1 }).ok, '기자: 첫날 밤에는 취재 불가');
  ok(!g.act(8, { t: 'pick', id: 6 }).ok, '영매: 살아 있는 사람은 고를 수 없음');
  g.act(3, { t: 'pick', id: 1 });
  g.act(1, { t: 'pick', id: 6 });
  g.act(4, { t: 'pick', id: 1 });
  g.next();
  ok(g.view(3).memo[0]?.includes('P6'), '탐정: 누구를 찾아갔는지 알아냄');
  ok(g.view(4).mates.includes(1) && g.view(1).mates.includes(4), '스파이: 마피아를 찾으면 서로 알아봄');
  ok(!g.view(5).memo.length && !g.view(5).seats[3].role, '다른 사람은 접선 사실을 모름');
  g.phase = 'verdict';
  g.next();
  g.act(2, { t: 'pick', id: 1 });
  g.act(8, { t: 'pick', id: 6 });
  g.next();
  ok(g.view(5).seats[0].role === 'mafia' && g.news.includes('특종'), '기자: 다음 날 아침 직업 보도');
  ok(g.view(8).memo[0]?.includes('시민') && !g.view(5).seats[5].role, '영매: 탈락자의 직업을 혼자 알아냄');
}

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
    for (let n = 6; n <= 12; n++) {
      const r = mafiaRoles(n);
      const evil = r.filter((x) => MAFIA_SIDE(x) === 'mafia').length;
      ok(r.length === n && evil < n / 2 && evil <= 3 && new Set(r.filter((x) => x !== 'mafia' && x !== 'citizen')).size === r.filter((x) => x !== 'mafia' && x !== 'citizen').length, `${n}명 구성: ${r.map((x) => MAFIA_ROLE_NAME[x]).join(' ')}`);
    }
    mafiaUnit();
    for (const n of [6, 9, 12]) {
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
            const m = v(b).me!;
            if (v(b).phase !== 'night' || !m.canAct || m.acted !== null || !m.targets.length) continue;
            await b.ga({ t: 'pick', id: m.targets[Math.floor(Math.random() * m.targets.length)] });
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
      // 공지로 모두에게 알려진 직업이 아니면, 자기 편도 조사한 사람도 아닌 사람의 직업이 보이면 안 됨
      const leaks: string[] = [];
      for (const b of bs) {
        const told = new Set<string>();
        for (const raw of b.views) {
          const x = raw as MafiaView;
          if (x.phase === 'end') break;
          for (const s of x.seats) {
            if (!s.role || s.id === b.id) continue;
            if (x.news.includes(s.nickname) && x.news.includes(MAFIA_ROLE_NAME[s.role])) told.add(`${s.id}`);
            const gang = (role(b) === 'mafia' || role(b) === 'spy') && MAFIA_SIDE(s.role) === 'mafia';
            const found = (role(b) === 'spy' || role(b) === 'medium') && x.memo.some((t) => t.includes(s.nickname));
            if (!told.has(`${s.id}`) && !gang && !found) leaks.push(`${MAFIA_ROLE_NAME[role(b)]}에게 ${MAFIA_ROLE_NAME[s.role]}`);
          }
        }
      }
      ok(!leaks.length, '알면 안 되는 직업은 누구에게도 전송되지 않음', [...new Set(leaks)]);
      ok(bs.every((b) => ['spy', 'medium', 'detective', 'mafia'].includes(role(b)) || !b.views.some((x) => (x as MafiaView).memo.length)), '알아낸 정보는 본인에게만');
      const police = bs.find((b) => role(b) === 'police')!;
      ok(bs.every((b) => b === police || !b.views.some((x) => (x as MafiaView).checks.length)), '조사 결과는 경찰에게만');
      ok(v(bs[0]).seats.every((s) => s.role), '종료 후 최종 역할 공개');
      ok(bs.filter((b) => b.pass.acts.includes('g:mafia')).length >= 3, '게임 참여 활동 인증');
      bye(bs);
      await sleep(150);
    }
  },
  async party() {
    partyUnit();
    const bs = await party(3);
    await roomOf(bs, 'gift');
    const v = (b: Bot) => b.view as GiftView;
    const all = bs.flatMap((b) => v(b).mine);
    ok(all.length === 12 && new Set(all).size === 12 && bs.every((b) => v(b).mine.length === 4), '선물 포장: 재료 12가지를 셋이 겹치지 않게 나눔', bs.map((b) => v(b).mine));
    await until(() => v(bs[0]).phase === 'play', 3000, '포장 시작');
    ok(!(await bs[0].ga({ t: 'put', item: v(bs[1]).mine[0] })).ok, '다른 사람이 가진 재료는 올릴 수 없음');
    const first = v(bs[0]).mine.join();
    let big = false;
    const playing = () => bs[0].room?.phase === 'playing';
    while (playing()) {
      if (v(bs[0]).big) {
        big = true;
        await Promise.all(bs.map((b) => b.ga({ t: 'pull' })));
      } else
        for (const b of bs) {
          const item = v(b).orders.map((o) => o.need[o.step]).find((x) => v(b).mine.includes(x));
          if (item !== undefined) await b.ga({ t: 'put', item });
        }
      await sleep(25);
    }
    await sleep(150);
    ok(big && bs[0].deltas.some((d) => d.k === 'gift' && d.e === 'sent') && bs[0].deltas.some((d) => d.k === 'gift' && d.e === 'mix'), '주문 배달 · 큰 선물 · 재료 섞기가 모두 일어남');
    ok(bs.some((b) => b.views.some((x) => x.g === 'gift' && (x as GiftView).mine.join() !== first)), '섞인 뒤 재료가 바뀜');
    ok(bs.every((b) => b.pass.acts.includes('g:gift')), `협력 게임 인증 (${bs[0].room?.result?.title} · ${bs[0].room?.result?.sub})`);
    for (const b of bs) await b.lv({ op: 'leave' });

    await roomOf(bs.slice(0, 2), 'four');
    const f = () => bs[0].view as FourView;
    const at = (s: number) => bs.find((b) => b.id === f().players.find((p) => p.stone === s)!.id)!;
    ok(!(await at(2).ga({ t: 'drop', c: 0 })).ok, '사목: 상대 차례에는 놓을 수 없음');
    for (let k = 0; k < 7; k++) {
      await at((k % 2) + 1).ga({ t: 'drop', c: k % 2 });
      await sleep(30);
    }
    ok(f().winner === 1 && f().line.length === 4 && f().board[5 * 7] === 1, '사목: 아래부터 쌓이고 네 개를 이으면 승리', f().board);
    await sleep(120);
    ok(bs[0].pass.acts.includes('g:four') && bs[1].pass.acts.includes('g:four'), '사목 인증');
    for (const b of bs) await b.lv({ op: 'leave' });

    for (const b of bs) b.views.length = 0;
    await roomOf(bs, 'pairs');
    const p = () => bs[0].view as PairsView;
    const seen = new Map<number, number>();
    const t0 = Date.now();
    while (playing() && Date.now() - t0 < 60_000) {
      const w = p();
      w.cards.forEach((c, i) => c >= 0 && seen.set(i, c));
      const b = bs.find((x) => x.id === w.turn)!;
      if (w.phase === 'pick') {
        const free = w.cards.map((c, i) => (c < 0 ? i : -1)).filter((i) => i >= 0);
        const want = w.open.length ? w.cards[w.open[0]] : -1;
        const i = free.find((x) => want >= 0 && seen.get(x) === want) ?? free.find((x) => !seen.has(x)) ?? free[0];
        await b.ga({ t: 'flip', i });
      }
      await sleep(20);
    }
    await sleep(150);
    const leak = bs.some((b) => b.views.some((x) => x.g === 'pairs' && (x as PairsView).cards.some((c, i) => c >= 0 && !(x as PairsView).taken[i] && !(x as PairsView).open.includes(i))));
    ok(!leak && bs[0].views.length > 10, '짝 맞추기: 덮인 카드의 그림은 전송되지 않음');
    ok(p().phase === 'end' && p().seats.reduce((a, s) => a + s.score, 0) === 13, `짝 맞추기 끝까지 진행 (${bs[0].room?.result?.title})`, p().seats);
    for (const b of bs) await b.lv({ op: 'leave' });

    const solo = bs[0];
    await roomOf([solo], 'gift');
    ok(v(solo).mine.length === 12, '혼자 하면 모든 재료를 가짐');
    ok(!(await solo.lv({ op: 'leave' })).ok === false && !(await solo.lv({ op: 'create', game: 'hide' as GameId, title: 'x', max: 4, priv: false })).ok, '없앤 게임은 새로 열 수 없음');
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
    const no4 = await b.lv({ op: 'askReply', id: real.id, text: '저학년은 답글 못 닮' });
    ok(!no4.ok, '1학년은 답글 불가');
    const sr = new Bot(next++, '선배', 4);
    ok((await sr.join()).ok, '4학년 입장');
    const rp = await sr.lv({ op: 'askReply', id: real.id, text: '하고 싶은 걸 하세요!' });
    ok(rp.ok, '4학년 답글 등록', rp);
    const q3 = (await a.lv({ op: 'asks' })) as unknown as { list: { id: number; replies: { id: number; nickname: string; text: string }[] }[] };
    const got = q3.list.find((x) => x.id === real.id)!;
    ok(got.replies.length === 1 && got.replies[0].nickname === '선배', '답글이 모두에게 보임', got.replies);
    ok(sr.pass.acts.includes('qa'), '답글 → Q&A 인증');
    await ad.adm({ op: 'askReplyHide', id: real.id, reply: got.replies[0].id, hidden: true });
    const q4 = (await a.lv({ op: 'asks' })) as unknown as { list: { id: number; replies: unknown[] }[] };
    ok(q4.list.find((x) => x.id === real.id)!.replies.length === 0, '운영자가 답글 숨김');
    sr.sock.close();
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
    await sleep(80);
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
  async safe() {
    const file = path.join(dir, 'level.json');
    const ad = new Bot(0);
    let tok = await ad.admin(PW);
    const read = () => JSON.parse(readFileSync(file, 'utf8')) as { passes: Record<string, { acts: object; coins: number }>; wishes: { text: string }[]; winners: { id: number; no: number }[] };
    // 1) 성공했다고 답한 직후 강제 종료해도 남아 있어야 함
    const a = new Bot(next++, '저장');
    await a.join();
    ok((await a.lv({ op: 'wish', text: '전원이 나가도 남는 소원', anon: false })).ok, '소원 등록');
    await ad.adm({ op: 'vrCert', no: a.no, game: 'beat', score: 1 });
    await until(() => a.pass.acts.includes('vr') && a.pass.acts.includes('msg'), 2000, '인증');
    const kept = { acts: [...a.pass.acts].sort(), coins: a.pass.coins, code: a.pass.code };
    await crash();
    ok(read().wishes.some((w) => w.text === '전원이 나가도 남는 소원'), '등록 직후 강제 종료 → 소원이 파일에 있음');
    a.close();
    ad.close();
    await boot();
    const a2 = new Bot(a.no, '저장', 1, a.uid);
    ok((await a2.join()).ok && JSON.stringify([...a2.pass.acts].sort()) === JSON.stringify(kept.acts) && a2.pass.coins === kept.coins && a2.pass.code === kept.code, '강제 종료 뒤 재접속 → 활동·코인·복구 코드 그대로', [a2.pass.acts, a2.pass.coins]);
    // 2) 저장할 수 없으면 성공이라고 하지 않음
    const ad2 = new Bot(0);
    tok = await ad2.admin(PW);
    await sleep(500);
    mkdirSync(`${file}.tmp`);
    const bad = await a2.lv({ op: 'wish', text: '저장되지 않을 소원', anon: false });
    ok(!bad.ok && bad.reason.includes('저장하지 못했어요'), '저장에 실패하면 실패라고 안내');
    type I = { info: { saving: { error: string | null; snaps: number }; wishes: { text: string }[]; winners: { id: number }[] } };
    const i1 = (await ad2.adm({ op: 'info' })) as unknown as I;
    ok(i1.info.saving.error && !i1.info.wishes.some((w) => w.text === '저장되지 않을 소원'), '운영 화면에 저장 실패 표시 · 실패한 글은 남지 않음');
    ok(((await (await fetch(`${URL_}/healthz`)).json()) as { saving: boolean }).saving === false, '상태 주소에도 저장 실패 표시');
    rmSync(`${file}.tmp`, { recursive: true });
    await sleep(2600);
    const i2 = (await ad2.adm({ op: 'info' })) as unknown as I;
    ok(!i2.info.saving.error, '저장이 가능해지면 스스로 회복');
    // 3) 백업·복원
    const auth = { authorization: `Bearer ${tok}` };
    ok((await fetch(`${URL_}/api/admin/backup.json`)).status === 401, '운영진이 아니면 백업을 받을 수 없음');
    const bk = (await (await fetch(`${URL_}/api/admin/backup.json`, { headers: auth })).json()) as { savedAt: number; winners: { id: number }[]; passes: Record<string, unknown> };
    ok(bk.savedAt > 0, '백업에 저장 시각 포함');
    const post = (body: unknown, q = '') => fetch(`${URL_}/api/admin/restore${q}`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const count = () => Object.keys(read().passes).length;
    const n0 = count();
    ok((await post({ v: 1, passes: {}, wishes: [] })).status === 400 && (await post({ ...bk, passes: { 5: { no: 7 } } })).status === 400 && count() === n0, '깨진 백업은 거부하고 지금 기록을 건드리지 않음');
    const w = { id: 9999, rank: 3, no: a.no, nickname: '저장', at: Date.now(), voided: null, claimed: false, prize: '' };
    ok((await post({ ...bk, winners: [...bk.winners, w] })).ok, '복원');
    const r409 = await post(bk);
    ok(r409.status === 409 && read().winners.some((x) => x.id === 9999), '이미 뽑힌 당첨 기록이 사라지는 복원은 먼저 멈춤');
    ok((await post(bk, '?force=1')).ok && !read().winners.some((x) => x.id === 9999), '한 번 더 확인하면 복원');
    const { [String(a.no)]: _drop, ...rest } = bk.passes;
    let out = false;
    a2.sock.on('disconnect', () => (out = true));
    ok((await post({ ...bk, passes: rest })).ok, '내 패스가 없는 기록으로 복원');
    await sleep(300);
    ok(out && (await fetch(`${URL_}/healthz`)).ok, '기록에 없는 접속자는 내보내고 서버는 계속 동작');
    ok((await post(bk)).ok, '원래 기록으로 되돌리기');
    ok(readdirSync(path.join(dir, 'backups')).filter((f) => f.includes('before-restore')).length >= 3, '복원할 때마다 직전 기록의 사본을 남김');
    a2.close();
    ad2.close();
    await halt();
    ok(readdirSync(path.join(dir, 'backups')).some((f) => f.includes('-stop')), '정상 종료 때 사본');
    const full = read();
    // 4) 기록 파일이 깨졌을 때
    writeFileSync(file, readFileSync(file, 'utf8').slice(0, 300));
    await boot();
    ok(Object.keys(read().passes).length === Object.keys(full.passes).length && read().wishes.length === full.wishes.length, '깨진 파일 대신 최근 사본으로 시작');
    ok(readdirSync(dir).some((f) => f.includes('.broken-')), '깨진 원본은 지우지 않고 보관');
    await halt();
    // 5) 기록 파일이 통째로 없어졌을 때
    rmSync(file);
    await boot();
    ok(existsSync(file) && Object.keys(read().passes).length === Object.keys(full.passes).length, '파일이 없어져도 사본에서 되살림');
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
