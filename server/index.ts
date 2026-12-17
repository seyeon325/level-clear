/**
 * LEVEL CLEAR! — 실시간 서버
 *  - HTTP: 빌드된 클라이언트, /api/info, 운영자 로그인·내보내기·백업/복원·작품 이미지 등록
 *  - WebSocket(Socket.IO): 입장·재접속·이동·음식·좌석·채팅, 게임 방, 메시지·Q&A·VR·추첨·엔딩
 *
 * 채널: 'all' = 접속한 모두 / plaza.channel = 마을에 있는 사람(게임 중이면 빠짐) / 개인 소켓
 */
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server, type Socket } from 'socket.io';
import { CHAT_MAX, NICK_MAX } from '../shared/constants';
import { foodDef } from '../shared/foods';
import {
  ACTIVITY_IDS, ASK_MAX, COIN, ENDING_OFF, GAME_BY_ID, GAME_IDS, ITEM_INFO, MODE_NAME, MODES, NOTE_KIND, PLAY_MODES, PRIZE_BY_RANK, REPLY_MAX, SCREEN_VIEWS, WISH_MAX, WISH_MIN, WORK_NOTE_MAX,
  type AdmReq, type EndingPhase, type EventState, type GameId, type ItemId, type LvReq, type LvRes, type Mode, ENDING_ORDER,
} from '../shared/level';
import { gatherSpot } from '../shared/map';
import { FOOD_IDS, type AdmRes, type ChatChannel, type ClientToServerEvents, type FoodId, type JoinOk, type PlayerInfo, type ServerToClientEvents } from '../shared/protocol';
import { LevelStore } from './LevelStore';
import { PlazaRoom } from './rooms/PlazaRoom';
import { backedUp } from './rooms/Room';
import { RoomManager } from './Rooms';
import { SessionStore, type Session } from './sessions';
import { Show } from './Show';
import { parseAct, parseMove, sanitizeNickname, sanitizeNote, sanitizeProfile, sanitizeText } from './validation';

const PORT = Number(process.env.PORT ?? 3000);
const PUBLIC_URL = (process.env.PUBLIC_URL ?? process.env.RENDER_EXTERNAL_URL ?? '').trim().replace(/\/$/, '');
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS ?? 90);
const GRACE_MS = Number(process.env.RECONNECT_GRACE_SEC ?? 90) * 1000;
const IS_PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(process.cwd(), process.env.DATA_DIR ?? 'data');
const ADMIN_TTL_MS = 14 * 60 * 60 * 1000;
const ALL = 'all';

// 운영자 비밀번호 — 코드·저장소에는 절대 적지 않고 호스팅 환경변수로만 받음
//  1) ADMIN_PASSWORD_HASH = scrypt$<salt>$<hash>  (npm run hashpw)
//  2) ADMIN_PASSWORD      = 비밀번호 문자열 (켜질 때 해시로 바꿔 비교)
//  3) 둘 다 없으면 켜질 때마다 임시 비밀번호를 만들어 서버 로그에만 표시
const ENV_HASH = String(process.env.ADMIN_PASSWORD_HASH ?? '').trim();
const ENV_PW = String(process.env.ADMIN_PASSWORD ?? '').trim();
const TEMP_PW = parseAdminHash(ENV_HASH) || ENV_PW ? '' : randomBytes(4).toString('hex');
const ADMIN_KEY = (() => {
  const parsed = parseAdminHash(ENV_HASH);
  if (parsed) return parsed;
  const salt = randomBytes(16);
  return { salt, hash: scryptSync(ENV_PW || TEMP_PW, salt, 32) };
})();
function parseAdminHash(v: string): { salt: Buffer; hash: Buffer } | null {
  const m = /^scrypt\$([0-9a-f]{16,})\$([0-9a-f]{64})$/i.exec(v);
  return m ? { salt: Buffer.from(m[1], 'hex'), hash: Buffer.from(m[2], 'hex') } : null;
}
function passwordOk(input: string) {
  if (!input || input.length > 128) return false;
  return timingSafeEqual(scryptSync(input.trim(), ADMIN_KEY.salt, ADMIN_KEY.hash.length), ADMIN_KEY.hash);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIR = path.resolve(__dirname, '../dist/client');
const UPLOAD_DIR = path.join(DATA_DIR, 'expo');
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const startedAt = Date.now();

const store = new LevelStore(path.join(DATA_DIR, 'level.json'));
/** 기록 폴더가 재배포에도 남는 별도 디스크인지 (Render 등 리눅스에서만 판단, 모르면 null) */
const onDisk: boolean | null = (() => {
  if (process.platform !== 'linux') return null;
  try {
    return statSync(DATA_DIR).dev !== statSync('/').dev;
  } catch {
    return false;
  }
})();
let closing = false;
const adminTokens = new Map<string, number>();
function adminTokenValid(token: unknown): boolean {
  if (typeof token !== 'string') return false;
  const exp = adminTokens.get(token);
  if (!exp) return false;
  if (exp < Date.now()) {
    adminTokens.delete(token);
    return false;
  }
  return true;
}

// ------------------------------------------------------------------ HTTP

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

function lanUrls(port: number) {
  const urls: string[] = [];
  for (const list of Object.values(networkInterfaces()))
    for (const ni of list ?? []) if (ni.family === 'IPv4' && !ni.internal) urls.push(`http://${ni.address}:${port}`);
  return urls;
}

app.get('/healthz', (_req, res) => res.json({ ok: true, players: plaza.onlineCount, up: Math.round((Date.now() - startedAt) / 1000), saving: !store.saving.error, disk: onDisk }));
app.get('/api/info', (_req, res) => res.json({ publicUrl: PUBLIC_URL || null, lanUrls: lanUrls(IS_PROD ? PORT : 5173), players: plaza.onlineCount, issued: store.d.issued }));
// 행사 뒤에도 롤링페이퍼·방명록을 볼 수 있는 공개 데이터 (숨긴 글·실명 제외)
app.get('/api/memory', (_req, res) => {
  res.json({ wishes: store.wishes(), works: store.works().map((w) => ({ id: w.id, title: w.title, designers: w.designers, image: w.images[0], notes: store.notesOf(w.id, null).notes })) });
});

// 로그인 시도 제한: 같은 IP 1분 10번 · 서버 전체 실패 1분 60번 (행사장은 모두 같은 IP 일 수 있음)
const loginTries = new Map<string, number[]>();
let globalFails: number[] = [];
app.post('/api/admin/login', express.json({ limit: '4kb' }), (req, res) => {
  const ip = req.ip ?? 'x';
  const now = Date.now();
  const tries = (loginTries.get(ip) ?? []).filter((t) => now - t < 60_000);
  globalFails = globalFails.filter((t) => now - t < 60_000);
  if (tries.length >= 10 || globalFails.length >= 60) return res.status(429).json({ ok: false, reason: '로그인 시도가 너무 많아요. 1분 뒤에 다시 시도해주세요.' });
  const pw = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!passwordOk(pw)) {
    tries.push(now);
    loginTries.set(ip, tries);
    globalFails.push(now);
    return res.status(401).json({ ok: false, reason: '비밀번호가 맞지 않아요.' });
  }
  loginTries.delete(ip);
  const token = randomBytes(24).toString('hex');
  adminTokens.set(token, now + ADMIN_TTL_MS);
  log('운영자 로그인');
  res.json({ ok: true, token, expiresAt: now + ADMIN_TTL_MS });
});

const bearer = (req: express.Request) => String(req.get('authorization') ?? '').replace(/^Bearer /, '');
const needAdmin: express.RequestHandler = (req, res, next) => {
  if (!adminTokenValid(bearer(req))) return void res.status(401).json({ ok: false, reason: '운영자 로그인이 필요해요.' });
  next();
};
app.post('/api/admin/logout', needAdmin, (req, res) => {
  const t = bearer(req);
  adminTokens.delete(t);
  for (const s of io.sockets.sockets.values()) if ((s.data as SocketData).adminToken === t) s.disconnect(true);
  res.json({ ok: true });
});
const stamp = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 16).replace(/[-:T]/g, '');
app.get('/api/admin/csv/:kind', needAdmin, (req, res) => {
  const body = store.csv(String(req.params.kind));
  if (body === null) return void res.status(404).json({ ok: false });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="levelclear-${String(req.params.kind)}-${stamp()}.csv"`);
  res.send(body);
});
app.get('/api/admin/backup.json', needAdmin, (_req, res) => {
  res.setHeader('Content-Disposition', `attachment; filename="levelclear-backup-${stamp()}.json"`);
  res.json(store.backup());
});
app.post('/api/admin/restore', needAdmin, express.json({ limit: '8mb' }), (req, res) => {
  const why = LevelStore.check(req.body);
  if (why) return void res.status(400).json({ ok: false, reason: `복원하지 않았어요. ${why}` });
  if (show.draw.phase === 'rolling') return void res.status(409).json({ ok: false, reason: '추첨이 진행 중이에요. 끝난 뒤 복원해주세요.' });
  // 지금 있는 당첨 기록이 사라지면 같은 사람이 또 뽑힐 수 있으므로 한 번 더 확인
  const incoming = req.body as { winners: { id: number; no: number }[]; passes: object };
  const lostWin = store.d.winners.filter((w) => !incoming.winners.some((x) => x.id === w.id && x.no === w.no));
  if (lostWin.length && req.query.force !== '1')
    return void res.status(409).json({ ok: false, code: 'winners', reason: `지금 서버의 당첨 기록 ${lostWin.length}건(${lostWin.map((w) => `No.${w.no}`).join(', ')})이 이 파일에는 없어요.` });
  if (!store.snapshot('before-restore')) return void res.status(500).json({ ok: false, reason: '지금 기록의 사본을 남기지 못해 복원하지 않았어요.' });
  rooms.closeAll('운영진이 기록을 복원하고 있어요. 게임은 다시 시작해주세요.');
  store.load(req.body);
  if (!store.flush()) return void res.status(500).json({ ok: false, reason: '복원한 기록을 저장하지 못했어요. 저장 상태를 확인해주세요.' });
  show.syncDraw();
  for (const s of sessions.all()) {
    if (store.pass(s.no)) {
      hooksTo(s.playerId, 'me', store.my(s.no));
      continue;
    }
    // 복원한 기록에 없는 사람은 다시 등록하도록 내보냄
    const sock = sockOf(s.playerId);
    removeSession(s, 'left');
    sock?.disconnect(true);
  }
  io.to(ALL).emit('works', store.works());
  sendEvent();
  log('백업을 복원했어요');
  res.json({ ok: true });
});
app.post('/api/admin/work-image/:id', needAdmin, express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '6mb' }), (req, res) => {
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[String(req.get('content-type'))];
  const id = Number(req.params.id);
  if (!ext || !Buffer.isBuffer(req.body) || !Number.isInteger(id)) return void res.status(400).json({ ok: false, reason: 'PNG·JPG·WebP 이미지만 올릴 수 있어요.' });
  const name = `u${id}-${Date.now().toString(36)}.${ext}`;
  mkdirSync(UPLOAD_DIR, { recursive: true });
  writeFileSync(path.join(UPLOAD_DIR, name), req.body);
  const r = store.setWork(id, { image: `/expo-up/${name}` });
  if (!r.ok) return void res.status(404).json(r);
  io.to(ALL).emit('works', store.works());
  res.json({ ok: true });
});
app.use('/expo-up', express.static(UPLOAD_DIR, { maxAge: '1d' }));

if (existsSync(CLIENT_DIR)) {
  app.use('/assets', express.static(path.join(CLIENT_DIR, 'assets'), { immutable: true, maxAge: '30d', fallthrough: false }));
  app.use('/expo', express.static(path.join(CLIENT_DIR, 'expo'), { maxAge: '1d', fallthrough: false }));
  app.use(express.static(CLIENT_DIR, { index: false, maxAge: 0 }));
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(CLIENT_DIR, 'index.html'));
  });
} else app.get('/', (_req, res) => res.type('html').send('<meta charset="utf-8"><p>클라이언트가 아직 빌드되지 않았어요. <code>npm run build</code> 후 다시 실행하세요.</p>'));

const httpServer = createServer(app);

// ------------------------------------------------------------------ Socket.IO

interface SocketData {
  token?: string;
  spectator?: boolean;
  adminToken?: string;
  replaced?: boolean;
  /** 초당 요청 제한 */
  win?: number;
  cnt?: number;
}
type IOSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(httpServer, {
  pingInterval: 10_000,
  pingTimeout: 12_000,
  maxHttpBufferSize: 16_000,
  perMessageDeflate: { threshold: 2048 },
  cors: IS_PROD ? undefined : { origin: true },
});

const plaza = new PlazaRoom(io);
const sessions = new SessionStore();
let nextPlayerId = 1;

type Args<E extends keyof ServerToClientEvents> = Parameters<ServerToClientEvents[E]>;
function sockOf(playerId: number) {
  const s = sessions.byPlayer(playerId);
  return s?.socketId ? io.sockets.sockets.get(s.socketId) : undefined;
}
function hooksTo<E extends keyof ServerToClientEvents>(playerId: number, ev: E, ...args: Args<E>) {
  (sockOf(playerId) as unknown as { emit(e: string, ...a: unknown[]): void } | undefined)?.emit(ev, ...args);
}
const noOf = (playerId: number) => sessions.byPlayer(playerId)?.no ?? 0;
const playerOf = (passNo: number) => sessions.all().find((s) => s.no === passNo)?.playerId ?? null;

store.onGrant = (n, g) => {
  const id = playerOf(n);
  if (id !== null) hooksTo(id, 'got', g);
};
store.onPass = (n) => {
  const id = playerOf(n);
  if (id !== null) hooksTo(id, 'me', store.my(n));
  if (show.draw.phase !== 'rolling') show.syncDraw();
};

const ENDING_FREEZE = new Set<EndingPhase>(ENDING_ORDER.filter((p) => p !== 'soon' && p !== 'title'));
plaza.hooks = {
  emitTo: hooksTo,
  isMuted: (id) => !!store.pass(noOf(id))?.muted,
  frozen: () => !show.ending.preview && ENDING_FREEZE.has(show.ending.phase),
  gift: (from, to, food) => {
    const a = noOf(from);
    const b = noOf(to);
    const name = foodDef(food)?.name ?? '';
    if (!a || !b || !store.takeFood(a, food)) {
      hooksTo(to, 'info', '선물이 사라졌어요. 다시 부탁해보세요.');
      return false;
    }
    store.putFood(b, food);
    hooksTo(from, 'info', `${plaza.get(to)?.nickname} 님에게 ${name} 선물 완료!`);
    hooksTo(to, 'info', `${plaza.get(from)?.nickname} 님이 준 ${name}, 가방에 넣었어요.`);
    return true;
  },
  stow: (id, food) => store.putFood(noOf(id), food),
};
setInterval(() => plaza.cleanTable(), 60_000).unref();

// ------------------------------------------------------------------ 게임 방

const coinAt = new Map<string, number>();
const rooms = new RoomManager({
  emitTo: hooksTo,
  // socket.io 의 volatile 은 같은 순간에 다른 메시지가 먼저 나가기만 해도 버려짐 → 정말 밀렸을 때만 건너뜀
  volatileTo: (id, ev, ...args) => {
    const s = sockOf(id);
    if (s && !backedUp(s)) (s.compress(false) as unknown as { emit(e: string, ...a: unknown[]): void }).emit(ev, ...args);
  },
  profile: (id) => {
    const p = plaza.get(id);
    return p ? { nickname: p.nickname, look: p.look, grade: p.grade, gradeText: p.gradeText } : null;
  },
  enterGame: (id, game) => {
    const p = plaza.get(id);
    if (p?.food && !p.eating) {
      store.putFood(noOf(id), p.food);
      plaza.patch(id, { food: null });
    }
    plaza.setGame(id, game);
    sockOf(id)?.leave(plaza.channel);
  },
  exitGame: (id) => {
    plaza.setGame(id, null);
    const s = sockOf(id);
    if (!s) return;
    s.join(plaza.channel);
    s.emit('world', plaza.snapshot());
  },
  startBlock: (game) =>
    game && store.d.closedGames.includes(game) ? `${GAME_BY_ID[game].name}은(는) 오늘 새로 시작하지 않아요. 다른 게임을 골라주세요.` :
    !PLAY_MODES.includes(store.d.mode) ? `지금은 ${MODE_NAME[store.d.mode]} 시간이에요. 자유 활동 시간에 다시 시작할 수 있어요.` : store.d.roomsLocked ? '새 게임 시작이 잠시 닫혀 있어요.' : null,
  botsOn: () => store.d.bots !== false,
  finished: (game, o) => {
    for (const id of o.done) {
      const n = noOf(id);
      if (!n) continue;
      store.grant(n, `g:${game}`);
      // 같은 게임을 아주 빠르게 반복해 코인을 모으는 것을 막음
      const key = `${n}:${game}`;
      if (Date.now() - (coinAt.get(key) ?? 0) > 40_000) {
        coinAt.set(key, Date.now());
        const win = o.winners.includes(id);
        store.coins(n, COIN.game + (win ? COIN.win : 0), `${GAME_BY_ID[game].name} ${win ? '승리' : '참여 완료'}`);
      }
      const h = o.hands?.[id];
      if (h !== undefined) store.giveItem(n, `pin${h}` as ItemId, ITEM_INFO[`pin${h}`].name);
    }
  },
  healed: (game, id) => {
    const n = noOf(id);
    if (!n) return;
    store.grant(n, `g:${game}`);
    store.coins(n, COIN.heal, `${GAME_BY_ID[game].name} 작업량 달성`);
  },
  listChanged: () => sendRooms(),
  log: (m) => log(m),
});

let roomsTimer: NodeJS.Timeout | null = null;
function sendRooms() {
  roomsTimer ??= setTimeout(() => {
    roomsTimer = null;
    io.to(ALL).emit('rooms', rooms.list());
  }, 250);
}

// ------------------------------------------------------------------ 추첨 · 엔딩

const show: Show = new Show(store, {
  changed: () => sendEvent(true),
  lists: (w, works) => {
    if (show.ending.preview) for (const s of admins()) s.emit('elist', w, works);
    else io.to(ALL).emit('elist', w, works);
  },
  began: () => {
    store.d.mode = 'ending';
    store.d.screen = 'ending';
    store.save();
    notice('곧 마지막 프로그램이 시작돼요. 진행 중인 게임을 마무리해주세요!');
  },
  gather: () => {
    rooms.closeAll('마지막 프로그램을 위해 중앙 광장으로 모였어요.');
    plaza.list().forEach((p, i) => plaza.moveTo(p.id, gatherSpot(i)));
  },
  ended: () => {
    store.d.mode = 'closed';
    store.save();
  },
  won: (n) => {
    const id = playerOf(n);
    if (id !== null) hooksTo(id, 'me', store.my(n));
  },
});

function admins(): IOSocket[] {
  return [...io.sockets.sockets.values()].filter((s) => adminTokenValid((s as IOSocket).data.adminToken)) as IOSocket[];
}

function eventState(forAdmin: boolean): EventState {
  return {
    mode: store.d.mode, screen: store.d.screen, roomsLocked: store.d.roomsLocked, closedGames: store.d.closedGames, bots: store.d.bots !== false, online: plaza.onlineCount, wishes: store.wishes().length, schedule: store.d.schedule, qaLive: store.liveAsk(),
    vr: store.vrState(), draw: show.draw, ending: show.ending.preview && !forAdmin ? { ...ENDING_OFF, ...store.d.ending } : show.ending, workNotes: store.noteCount,
  };
}
let evTimer: NodeJS.Timeout | null = null;
function sendEvent(now = false) {
  const go = () => {
    if (evTimer) clearTimeout(evTimer);
    evTimer = null;
    io.to(ALL).emit('ev', eventState(false));
    if (show.ending.preview) for (const s of admins()) s.emit('ev', eventState(true));
  };
  if (now) go();
  else evTimer ??= setTimeout(go, 400);
}
function notice(text: string) {
  io.to(ALL).emit('notice', text);
}

plaza.start();

// ------------------------------------------------------------------ 세션

function ownerKeyFrom(uid: unknown): string {
  const u = typeof uid === 'string' && /^[a-zA-Z0-9-]{16,64}$/.test(uid) ? uid : randomUUID();
  return sha(`level:${u}`).slice(0, 32);
}

function attach(socket: IOSocket, session: Session) {
  if (session.socketId && session.socketId !== socket.id) {
    const old = io.sockets.sockets.get(session.socketId) as IOSocket | undefined;
    if (old) {
      old.data.replaced = true;
      old.emit('replaced');
      old.disconnect(true);
    }
  }
  sessions.cancelGrace(session);
  session.socketId = socket.id;
  socket.data.token = session.token;
  socket.join(ALL);
  if (!rooms.isPlaying(session.playerId)) socket.join(plaza.channel);
  plaza.setStatus(session.playerId, 'online');
  rooms.setAway(session.playerId, false);
  sendEvent();
}
function removeSession(session: Session, reason: 'left' | 'timeout') {
  sessions.delete(session.token);
  rooms.leave(session.playerId);
  // 손에 든 음식은 store 로 돌아가야 하므로 세션 삭제 뒤에도 번호를 넘겨줌
  const p = plaza.get(session.playerId);
  if (p?.food && !p.eating) {
    store.putFood(session.no, p.food);
    p.food = null;
  }
  plaza.removePlayer(session.playerId, reason);
  sendEvent();
}
function leave(socket: IOSocket) {
  const session = sessions.get(socket.data.token);
  socket.data.token = undefined;
  socket.leave(plaza.channel);
  socket.leave(ALL);
  if (session) removeSession(session, 'left');
}
function me(socket: IOSocket): { session: Session; info: PlayerInfo; no: number } | null {
  const session = sessions.get(socket.data.token);
  const info = session && plaza.get(session.playerId);
  return session && info ? { session, info, no: session.no } : null;
}
function joinOk(session: Session): JoinOk {
  const s = rooms.snapshotFor(session.playerId);
  return {
    ok: true, selfId: session.playerId, token: session.token, world: plaza.snapshot(), pass: store.my(session.no), event: eventState(false), room: s.room, view: s.view, rooms: rooms.list(),
    muted: !!store.pass(session.no)?.muted,
  };
}
function sendEndingLists(socket: IOSocket) {
  if (show.ending.phase !== 'off' && !show.ending.preview) socket.emit('elist', show.wishes, show.works);
}

const NOT_IN = { ok: false as const, reason: '마을에 입장한 뒤 이용할 수 있어요.' };
const cools = new Map<string, number>();
function cool(key: string, ms: number): number {
  const left = (cools.get(key) ?? 0) - Date.now();
  if (left > 0) return Math.ceil(left / 1000);
  cools.set(key, Date.now() + ms);
  if (cools.size > 5000) for (const [k, t] of cools) if (t < Date.now()) cools.delete(k);
  return 0;
}

io.on('connection', (rawSocket) => {
  const socket = rawSocket as IOSocket;
  const isAdmin = () => adminTokenValid(socket.data.adminToken);
  /** 소켓당 초당 요청 수 제한 */
  const flood = (max = 25) => {
    const now = Date.now();
    if (now - (socket.data.win ?? 0) > 1000) {
      socket.data.win = now;
      socket.data.cnt = 0;
    }
    return (socket.data.cnt = (socket.data.cnt ?? 0) + 1) > max;
  };

  socket.on('join', (payload, ack) => {
    if (typeof ack !== 'function') return;
    if (closing) return ack({ ok: false, reason: '서버를 다시 켜는 중이에요. 잠시 뒤 다시 눌러주세요.' });
    if (cool(`join:${socket.id}`, 500)) return ack({ ok: false, reason: '잠시 뒤에 다시 시도해주세요.' });
    const profile = sanitizeProfile(payload?.profile);
    if ('error' in profile) return ack({ ok: false, reason: profile.error });
    if (socket.data.token) leave(socket);
    const owner = ownerKeyFrom(payload?.uid);
    const recover = typeof payload?.recover === 'string' ? payload.recover.slice(0, 8) : undefined;
    // 복구 코드 마구잡이 대입 방지
    if (recover && cool(`rec:${profile.pass}`, 3000)) return ack({ ok: false, code: 'bound', reason: '3초 뒤에 다시 시도해주세요.' });
    const prev = sessions.all().find((s) => s.no === profile.pass);
    const r = store.enter({ no: profile.pass, owner, nickname: profile.nickname, grade: profile.grade, gradeText: profile.gradeText ?? '', look: profile.look, recover });
    if (!r.ok) return ack(r);
    // 같은 패스의 이전 접속은 정리 (한 번호 = 한 캐릭터)
    if (prev) {
      const old = prev.socketId ? (io.sockets.sockets.get(prev.socketId) as IOSocket | undefined) : undefined;
      removeSession(prev, 'left');
      if (old) {
        old.data.token = undefined;
        old.data.replaced = true;
        old.emit('replaced');
        old.disconnect(true);
      }
    }
    if (plaza.size >= MAX_PLAYERS) return ack({ ok: false, reason: '마을이 가득 찼어요. 잠시 후 다시 시도해주세요.' });
    const hint = payload?.pos;
    const spawn = hint && Number.isFinite(hint.x) && Number.isFinite(hint.y) && plaza.isWalkable(hint.x, hint.y) ? { x: Math.round(hint.x), y: Math.round(hint.y) } : plaza.spawnPoint();
    const info: PlayerInfo = {
      id: nextPlayerId++, nickname: profile.nickname, role: profile.grade === 4 ? 'senior' : 'junior', grade: profile.grade, gradeText: profile.gradeText ?? '', look: profile.look,
      x: spawn.x, y: spawn.y, dir: 0, moving: false, status: 'online', joinedAt: Date.now(), food: null, eating: false, seat: null, followId: null, noPrank: false, game: null,
      vr: !!r.pass.acts.vr,
    };
    const session = sessions.create(randomUUID(), info.id, profile.nickname, owner, profile.pass);
    plaza.addPlayer(info);
    attach(socket, session);
    log(`입장: No.${profile.pass} ${info.nickname} · 접속 ${plaza.onlineCount}명`);
    ack(joinOk(session));
    sendEndingLists(socket);
    if (r.first) socket.emit('got', { text: '첫 입장 선물', coins: COIN.entry });
  });

  socket.on('resume', (payload, ack) => {
    if (typeof ack !== 'function') return;
    const session = sessions.get(typeof payload?.token === 'string' ? payload.token : '');
    if (!session || !plaza.has(session.playerId) || store.pass(session.no)?.blocked) return ack({ ok: false, reason: 'expired', code: 'expired' });
    attach(socket, session);
    ack(joinOk(session));
    sendEndingLists(socket);
  });

  socket.on('spectate', (ack) => {
    if (typeof ack !== 'function') return;
    socket.data.spectator = true;
    socket.join(plaza.channel);
    socket.join(ALL);
    ack({ ok: true, world: plaza.snapshot(), event: eventState(isAdmin()), rooms: rooms.list(), wishes: store.wishes(), asks: store.asks() });
    sendEndingLists(socket);
  });

  socket.on('m', (raw) => {
    const m = me(socket);
    const input = parseMove(raw);
    if (!m || !input || m.info.game) return;
    const fix = plaza.handleMove(m.session.playerId, input);
    if (fix) socket.emit('cx', fix.x, fix.y);
  });
  socket.on('gi', (raw) => {
    const m = me(socket);
    const input = parseMove(raw);
    if (m && input) rooms.move(m.session.playerId, input);
  });
  socket.on('ga', (raw, ack) => {
    if (typeof ack !== 'function') return;
    const m = me(socket);
    if (!m || !raw || typeof raw !== 'object' || flood()) return ack(NOT_IN);
    ack(rooms.act(m.session.playerId, raw));
  });
  socket.on('act', (raw, ack) => {
    if (typeof ack !== 'function') return;
    const m = me(socket);
    const req = parseAct(raw);
    if (!m || !req) return ack({ ok: false, reason: '요청을 처리할 수 없어요.' });
    ack(plaza.act(m.session.playerId, req));
  });

  // ---------------------------------------------------------------- 소셜

  socket.on('chat', (payload, ack) => {
    if (typeof ack !== 'function') return;
    const m = me(socket);
    const ch = payload?.ch as ChatChannel;
    const text = sanitizeText(payload?.text, CHAT_MAX);
    if (!m) return ack(NOT_IN);
    if (!text) return ack({ ok: false, reason: '메시지를 입력해주세요.' });
    if (ch !== 'all' && ch !== 'fire' && ch !== 'bench' && ch !== 'table') return ack({ ok: false, reason: '알 수 없는 채팅방이에요.' });
    ack(plaza.chat(m.session.playerId, ch, text));
  });
  socket.on('emote', (kind) => {
    const m = me(socket);
    if (m) plaza.emote(m.session.playerId, kind);
  });
  socket.on('pose', (kind) => {
    const m = me(socket);
    if (m) plaza.pose(m.session.playerId, kind);
  });
  socket.on('interact', (payload, ack) => {
    if (typeof ack !== 'function') return;
    const m = me(socket);
    ack(m ? plaza.interact(m.session.playerId, payload?.kind, Number(payload?.target)) : NOT_IN);
  });
  socket.on('respond', (payload) => {
    const m = me(socket);
    if (m) plaza.respond(m.session.playerId, Number(payload?.reqId), !!payload?.accept);
  });
  socket.on('unfollow', () => {
    const m = me(socket);
    if (m) plaza.unfollow(m.session.playerId);
  });
  socket.on('setPref', (payload) => {
    const m = me(socket);
    if (m && typeof payload?.noPrank === 'boolean') plaza.setPref(m.session.playerId, payload.noPrank);
  });
  socket.on('fireQuestion', (payload, ack) => {
    if (typeof ack !== 'function') return;
    const m = me(socket);
    ack({ question: m ? plaza.fireQuestion(m.session.playerId, !!payload?.next) : '' });
  });

  // ---------------------------------------------------------------- 코인·방·메시지·Q&A·VR·갤러리

  socket.on('lv', (req, ack) => {
    if (typeof ack !== 'function') return;
    const m = me(socket);
    if (!m) return ack(NOT_IN);
    if (!req || typeof req !== 'object' || flood()) return ack({ ok: false, reason: '조금 천천히 해주세요.' });
    if (closing) return ack({ ok: false, reason: '서버를 다시 켜는 중이에요. 잠시 뒤 다시 해주세요.' });
    ack(handleLv(socket, m, req));
  });

  // ---------------------------------------------------------------- 운영자

  socket.on('adminAuth', (payload, ack) => {
    if (typeof ack !== 'function') return;
    if (!adminTokenValid(payload?.token)) return ack({ ok: false, reason: '운영자 로그인이 만료됐어요. 다시 로그인해주세요.' });
    socket.data.adminToken = payload.token;
    socket.join(ALL);
    ack({ ok: true });
  });
  socket.on('adm', (req, ack) => {
    if (typeof ack !== 'function') return;
    if (!isAdmin()) return ack({ ok: false, reason: '운영자 로그인이 필요해요.' });
    if (!req || typeof req !== 'object') return ack({ ok: false, reason: '알 수 없는 요청이에요.' });
    if (closing) return ack({ ok: false, reason: '서버를 다시 켜는 중이에요.' });
    ack(handleAdm(req));
  });

  socket.on('leave', () => leave(socket));
  socket.on('disconnect', () => {
    const token = socket.data.token;
    if (!token || socket.data.replaced) return;
    const session = sessions.get(token);
    if (!session || session.socketId !== socket.id) return;
    session.socketId = null;
    plaza.releaseAll(session.playerId);
    plaza.setStatus(session.playerId, 'away');
    rooms.setAway(session.playerId, true);
    sendEvent();
    sessions.startGrace(session, GRACE_MS, () => {
      removeSession(session, 'timeout');
      log(`연결 종료: No.${session.no} ${session.nickname}`);
    });
  });
});

function handleLv(socket: IOSocket, m: { session: Session; info: PlayerInfo; no: number }, req: LvReq): LvRes {
  const pid = m.session.playerId;
  const n = m.no;
  const bad = (reason: string): LvRes => ({ ok: false, reason });
  const muted = () => !!store.pass(n)?.muted;
  switch (req.op) {
    case 'buy':
      return FOOD_IDS.includes(req.food) ? store.buy(n, req.food) : bad('메뉴를 찾을 수 없어요.');
    case 'hold': {
      if (m.info.game) return bad('지금은 들 수 없어요.');
      if (m.info.eating) return bad('지금 먹는 중이에요.');
      if (!FOOD_IDS.includes(req.food) || !store.takeFood(n, req.food)) return bad('가방에 없는 음식이에요.');
      if (m.info.food) store.putFood(n, m.info.food);
      plaza.patch(pid, { food: req.food });
      return { ok: true };
    }
    case 'stow':
      if (!m.info.food || m.info.eating) return bad('손에 든 음식이 없어요.');
      store.putFood(n, m.info.food);
      plaza.patch(pid, { food: null });
      return { ok: true };
    case 'gift':
      if (!(store.pass(n)!.inv[req.food as FoodId]! > 0)) return bad('가방에 없는 음식이에요.');
      return plaza.offerGift(pid, Number(req.to), req.food);
    case 'place':
      return plaza.placeFood(pid);
    case 'take':
      return plaza.takeFood(pid, String(req.seat));
    case 'rooms':
      return { ok: true, rooms: rooms.list() };
    case 'create': {
      if (!GAME_IDS.includes(req.game as GameId)) return bad('알 수 없는 게임이에요.');
      const title = sanitizeText(req.title, 20) ?? `${m.info.nickname}의 방`;
      return rooms.create(pid, req.game, title, Number(req.max), !!req.priv, req.opts ?? {});
    }
    case 'join':
      if (req.code && cool(`code:${pid}`, 1500)) return bad('잠시 뒤에 다시 시도해주세요.');
      return rooms.join(pid, Number(req.room), req.code ? String(req.code) : undefined, !!req.spectate);
    case 'leave':
      rooms.leave(pid);
      return { ok: true };
    case 'ready':
      return rooms.ready(pid, !!req.v);
    case 'start':
      return rooms.start(pid);
    case 'host':
      return rooms.give(pid, Number(req.to));
    case 'kick':
      return rooms.kick(pid, Number(req.id));
    case 'opts':
      return rooms.setOpts(pid, req.opts ?? {});
    case 'again':
      return rooms.again(pid);
    case 'bots':
      return rooms.bots(pid, Number(req.n));
    case 'quick':
      return rooms.quick(pid);
    case 'practice':
      if (!GAME_IDS.includes(req.game as GameId)) return bad('알 수 없는 게임이에요.');
      return rooms.practice(pid, req.game, req.opts ?? {});
    case 'gchat': {
      const text = sanitizeText(req.text, CHAT_MAX);
      if (!text) return bad('메시지를 입력해주세요.');
      if (muted()) return bad('운영자가 채팅을 잠시 제한했어요.');
      if (cool(`gc:${pid}`, 500)) return bad('조금 천천히 보내주세요.');
      return rooms.chat(pid, text);
    }
    case 'wishes':
      return { ok: true, list: store.wishes(), ...store.wishesOf(n) };
    case 'wish':
    case 'wishEdit': {
      if (muted()) return bad('운영자가 글쓰기를 잠시 제한했어요.');
      const text = sanitizeNote(req.text, WISH_MAX);
      if (!text || Array.from(text.replace(/\s/g, '')).length < WISH_MIN) return bad(`${WISH_MIN}자 이상 적어주세요.`);
      const w = cool(`wish:${n}`, 3000);
      if (w) return bad(`${w}초 뒤에 다시 남길 수 있어요.`);
      const r = req.op === 'wish' ? store.addWish(n, text, !!req.anon) : store.editWish(n, Number(req.id), text, !!req.anon);
      if (!r.ok) return r;
      if (r.visible) io.to(ALL).emit('wish', req.op === 'wish' ? 'add' : 'upd', r.wish);
      else if (req.op === 'wishEdit') io.to(ALL).emit('wish', 'del', r.wish);
      if (store.grant(n, 'msg')) store.coins(n, COIN.social, '소원 트리');
      sendEvent();
      return { ok: true, pending: !r.visible };
    }
    case 'heart': {
      const r = store.heartWish(n, Number(req.id));
      if (!r.ok) return r;
      io.to(ALL).emit('wish', 'upd', r.wish);
      return { ok: true, on: r.on };
    }
    case 'asks':
      return { ok: true, list: store.asks(), liked: store.likedAsks(n) };
    case 'ask': {
      if (muted()) return bad('운영자가 글쓰기를 잠시 제한했어요.');
      const text = sanitizeText(req.text, ASK_MAX);
      if (!text || Array.from(text).length < 4) return bad('질문을 조금 더 자세히 적어주세요.');
      const w = cool(`ask:${n}`, 5000);
      if (w) return bad(`${w}초 뒤에 다시 질문할 수 있어요.`);
      const r = store.addAsk(n, text, !!req.anon);
      if (!r.ok) return r;
      io.to(ALL).emit('ask', 'add', r.q);
      if (store.grant(n, 'qa')) store.coins(n, COIN.social, '선배님 Q&A');
      return { ok: true };
    }
    case 'askLike': {
      const r = store.likeAsk(n, Number(req.id));
      if (!r.ok) return r;
      io.to(ALL).emit('ask', 'upd', r.q);
      // 운영진이 준비한 예비 질문이 아니라 참가자의 실제 질문에 공감했을 때 인증
      if (r.on && !r.q.preset && store.grant(n, 'qa')) store.coins(n, COIN.social, '선배님 Q&A');
      return { ok: true, on: r.on };
    }
    case 'askReply': {
      if (muted()) return bad('운영자가 글쓰기를 잠시 제한했어요.');
      const text = sanitizeNote(req.text, REPLY_MAX);
      if (!text || Array.from(text.replace(/\s/g, '')).length < 2) return bad('답글을 적어주세요.');
      const w = cool(`reply:${n}`, 3000);
      if (w) return bad(`${w}초 뒤에 다시 남길 수 있어요.`);
      const r = store.replyAsk(n, Number(req.id), text);
      if (!r.ok) return r;
      io.to(ALL).emit('ask', 'upd', r.q);
      if (store.grant(n, 'qa')) store.coins(n, COIN.social, '선배님 Q&A');
      sendEvent();
      return { ok: true };
    }
    case 'endingList':
      return { ok: true, wishes: show.wishes, works: show.works };
    // -------------------------------------------------------------- 졸업전시
    case 'expoEnter': {
      if (!show.ending.preview && show.ending.phase !== 'off') return bad('지금은 마지막 프로그램 시간이에요.');
      const r = rooms.enterExpo(pid);
      if (r.ok) store.giveItem(n, 'ticket', ITEM_INFO.ticket.name);
      return r;
    }
    case 'works':
      return { ok: true, works: store.works() };
    case 'workSeen':
      if (cool(`seen:${n}`, 700)) return { ok: true, seen: store.pass(n)!.seen.length };
      return { ok: true, seen: store.seeWork(n, Number(req.id)) };
    case 'workNotes':
      return { ok: true, ...store.notesOf(Number(req.id), n) };
    case 'workNote': {
      if (muted()) return bad('운영자가 글쓰기를 잠시 제한했어요.');
      if (!(req.kind in NOTE_KIND)) return bad('종류를 골라주세요.');
      const text = sanitizeNote(req.text, WORK_NOTE_MAX);
      if (!text || Array.from(text.replace(/\s/g, '')).length < 2) return bad('내용을 적어주세요.');
      const w = cool(`note:${n}`, 3000);
      if (w) return bad(`${w}초 뒤에 다시 남길 수 있어요.`);
      const r = store.addNote(n, Number(req.id), req.kind, text, !!req.anon);
      if (!r.ok) return r;
      io.to(ALL).emit('wnote', 'add', r.note);
      // 선배님 작품에 남긴 감상·축하도 선후배 교류(축하 메시지) 활동으로 인정. 질문은 Q&A 로 인정
      const enough = Array.from(text.replace(/\s/g, '')).length >= WISH_MIN;
      const a = req.kind === 'ask' ? 'qa' : 'msg';
      if (enough && store.grant(n, a)) store.coins(n, COIN.social, '작품 방명록');
      sendEvent();
      return { ok: true };
    }
    case 'workNoteDelete': {
      const note = store.deleteNote(Number(req.id), n);
      if (!note) return bad('내가 쓴 글만 지울 수 있어요.');
      io.to(ALL).emit('wnote', 'del', note);
      return { ok: true };
    }
    case 'workHeart': {
      const r = store.heartNote(n, Number(req.id));
      if (!r.ok) return r;
      io.to(ALL).emit('wnote', 'upd', r.note);
      return { ok: true, on: r.on };
    }
  }
  void socket;
  return bad('알 수 없는 요청이에요.');
}

function handleAdm(req: AdmReq): AdmRes {
  const bad = (reason: string): AdmRes => ({ ok: false, reason });
  const ok: AdmRes = { ok: true };
  const strRes = (r: string | null): AdmRes => (r ? bad(r) : ok);
  switch (req.op) {
    case 'info':
      return {
        ok: true,
        info: {
          issued: store.d.issued,
          passes: store.adminPasses((n) => {
            const id = playerOf(n);
            return { online: id !== null && plaza.get(id)?.status === 'online', room: id !== null ? rooms.nameOf(id) : null };
          }),
          rooms: rooms.list(), wishes: store.adminWishes(), questions: store.adminAsks(), winners: show.draw.phase === 'rolling' ? store.d.winners.slice(0, -1) : store.d.winners,
          drawPool: store.d.drawPool, vrRecords: store.d.vrRecords, works: store.works(true), workNotes: store.adminNotes(), preReview: store.d.preReview,
          saving: { ...store.saving, disk: onDisk }, closedGames: store.d.closedGames,
          uptime: Date.now() - startedAt, spectators: [...io.sockets.sockets.values()].filter((s) => (s as IOSocket).data.spectator).length,
        },
      };
    case 'mode': {
      if (!MODES.includes(req.mode)) return bad('알 수 없는 모드예요.');
      const was = store.d.mode;
      store.d.mode = req.mode;
      store.save();
      if (was !== req.mode) {
        const text: Partial<Record<Mode, string>> = {
          free: '자유 활동 시간이에요! 게임 방을 열고, 전시도 천천히 둘러보세요.',
          official: '곧 공식 프로그램이 시작돼요. 진행 중인 게임은 마저 끝내도 괜찮아요.',
          qa: '선후배 Q&A 시간이에요. 강의실 앞 화면을 봐주세요!',
          lucky: '곧 럭키 드로우가 시작돼요. 진행 중인 게임은 마저 끝내고 앞 화면을 봐주세요!',
        };
        if (text[req.mode]) notice(text[req.mode]!);
        log(`모드 변경: ${MODE_NAME[req.mode]}`);
      }
      sendEvent(true);
      return ok;
    }
    case 'screen':
      if (!SCREEN_VIEWS.includes(req.view)) return bad('알 수 없는 화면이에요.');
      store.d.screen = req.view;
      store.save();
      sendEvent(true);
      return ok;
    case 'botsOn':
      store.d.bots = !!req.v;
      store.save();
      sendEvent(true);
      return ok;
    case 'closeGames': {
      const l = Array.isArray(req.games) ? GAME_IDS.filter((g) => req.games.includes(g)) : [];
      store.d.closedGames = l;
      store.save();
      sendEvent(true);
      return ok;
    }
    case 'snapshot':
      return store.flush() && store.snapshot('manual') ? ok : bad('사본을 남기지 못했어요. 저장 상태를 확인해주세요.');
    case 'lockRooms':
      store.d.roomsLocked = !!req.v;
      store.save();
      sendEvent(true);
      return ok;
    case 'notice': {
      const text = sanitizeText(req.text, 80);
      if (!text) return bad('공지 내용을 입력해주세요.');
      notice(text);
      return ok;
    }
    case 'issued': {
      const a = Math.round(Number(req.from));
      const b = Math.round(Number(req.to));
      if (!(a >= 1 && b >= a && b <= 9999)) return bad('번호 범위를 확인해주세요.');
      store.d.issued = [a, b];
      store.save();
      return ok;
    }
    case 'act':
      if (!ACTIVITY_IDS.includes(req.act) || !store.pass(req.no)) return bad('등록되지 않은 패스예요.');
      if (req.on) store.grant(req.no, req.act, 'admin');
      else store.revokeAct(req.no, req.act);
      return ok;
    case 'coins':
      if (!store.pass(req.no)) return bad('등록되지 않은 패스예요.');
      store.coins(req.no, Math.max(-999, Math.min(999, Number(req.n) || 0)), '운영진 선물');
      return ok;
    case 'item':
      return store.setItem(req.no, req.item, !!req.on);
    case 'unbind': {
      const r = store.unbind(req.no);
      const s = sessions.all().find((x) => x.no === req.no);
      if (s) {
        const sock = s.socketId ? (io.sockets.sockets.get(s.socketId) as IOSocket | undefined) : undefined;
        removeSession(s, 'left');
        if (sock) {
          sock.data.token = undefined;
          sock.disconnect(true);
        }
      }
      return r;
    }
    case 'exclude':
    case 'block':
    case 'mute': {
      const p = store.pass(req.no);
      if (!p) return bad('등록되지 않은 패스예요.');
      if (req.op === 'exclude') p.excluded = !!req.v;
      if (req.op === 'mute') {
        p.muted = !!req.v;
        const id = playerOf(req.no);
        if (id !== null) hooksTo(id, 'muted', p.muted);
      }
      if (req.op === 'block') {
        p.blocked = !!req.v;
        const s = sessions.all().find((x) => x.no === req.no);
        if (p.blocked && s) {
          const sock = s.socketId ? io.sockets.sockets.get(s.socketId) : undefined;
          removeSession(s, 'left');
          sock?.disconnect(true);
        }
      }
      store.save();
      show.syncDraw();
      return ok;
    }
    case 'register': {
      const nick = sanitizeNickname(req.nickname);
      const g = Number(req.grade);
      if (!nick || !(g >= 0 && g <= 4)) return bad(`닉네임(${NICK_MAX}자 이내)과 학년을 확인해주세요.`);
      return store.register(Number(req.no), nick, g as 0 | 1 | 2 | 3 | 4);
    }
    case 'closeRoom':
      return rooms.close(Number(req.id)) ? ok : bad('이미 닫힌 방이에요.');
    case 'closeAll':
      rooms.closeAll('운영진이 모든 방을 정리했어요.');
      return ok;
    case 'preReview':
      store.d.preReview = !!req.v;
      store.save();
      return ok;
    case 'wish': {
      const r = store.setWish(req.id, req.set ?? {});
      if (!r) return bad('메시지를 찾을 수 없어요.');
      if (r.before !== r.after) io.to(ALL).emit('wish', r.after ? 'add' : 'del', r.wish);
      sendEvent();
      return ok;
    }
    case 'wishMove':
      store.moveWish(req.id, req.dir);
      return ok;
    case 'askReplyHide': {
      const q = store.hideReply(Number(req.id), Number(req.reply), !!req.hidden);
      if (!q) return bad('답글을 찾을 수 없어요.');
      io.to(ALL).emit('ask', 'upd', q);
      sendEvent(true);
      return ok;
    }
    case 'wishDelete': {
      const w = store.deleteWish(req.id);
      if (w) io.to(ALL).emit('wish', 'del', w);
      sendEvent();
      return ok;
    }
    case 'ask': {
      const list = store.setAsk(req.id, req.set ?? {});
      if (!list.length) return bad('질문을 찾을 수 없어요.');
      for (const { q, hidden } of list) io.to(ALL).emit('ask', hidden ? 'del' : 'upd', q);
      if (req.set?.status === 'live') store.d.screen = 'qa';
      sendEvent(true);
      return ok;
    }
    case 'work': {
      const set = req.set ?? {};
      const r = store.setWork(req.id, {
        title: set.title === undefined ? undefined : sanitizeText(set.title, 60) ?? undefined,
        designers: Array.isArray(set.designers) ? set.designers.map((d) => sanitizeText(d, 20)).filter((d): d is string => !!d).slice(0, 8) : undefined,
        desc: set.desc === undefined ? undefined : sanitizeNote(set.desc, 800) ?? undefined,
        hidden: set.hidden, inEnding: set.inEnding,
      });
      io.to(ALL).emit('works', store.works());
      return r;
    }
    case 'workNote': {
      const set = req.set ?? {};
      const r = store.setNote(req.id, { hidden: set.hidden, inEnding: set.inEnding, answer: set.answer === undefined ? undefined : sanitizeNote(set.answer, 200) ?? '' });
      if (!r) return bad('글을 찾을 수 없어요.');
      io.to(ALL).emit('wnote', r.hidden ? 'del' : 'upd', r.note);
      return ok;
    }
    case 'workNoteDelete': {
      const note = store.deleteNote(req.id, null);
      if (note) io.to(ALL).emit('wnote', 'del', note);
      return ok;
    }
    // ---------------------------------------------------------------- VR
    case 'vrGame': {
      const g = store.d.vrGames.find((x) => x.id === req.id);
      if (!g) return bad('VR 게임을 찾을 수 없어요.');
      if (req.name !== undefined) g.name = sanitizeText(req.name, 24) ?? g.name;
      if (req.desc !== undefined) g.desc = sanitizeText(req.desc, 60) ?? g.desc;
      if (typeof req.open === 'boolean') g.open = req.open;
      store.save();
      sendEvent();
      return ok;
    }
    case 'vrPlay': {
      const q = store.vrPlay(req.id);
      if (!q) return bad('대기열에서 찾을 수 없어요.');
      const id = playerOf(q.no);
      if (id !== null) hooksTo(id, 'notice', `No.${q.no} ${q.nickname} 님, VR 차례예요! VR 존으로 와주세요.`);
      sendEvent();
      return ok;
    }
    case 'vrDone': {
      const q = store.d.vrQueue.find((x) => x.id === req.id);
      if (!q) return bad('대기열에서 찾을 수 없어요.');
      store.vrRemove(req.id);
      const r = store.vrCert(q.no, q.game, score(req.score));
      vrBadge(q.no);
      sendEvent();
      return r;
    }
    case 'vrRemove':
      store.vrRemove(req.id);
      sendEvent();
      return ok;
    case 'vrCert': {
      const r = store.vrCert(Number(req.no), req.game, score(req.score));
      vrBadge(Number(req.no));
      sendEvent();
      return r;
    }
    case 'vrRecordDelete':
      store.d.vrRecords = store.d.vrRecords.filter((r) => r.id !== req.id);
      store.save();
      sendEvent();
      return ok;
    // ---------------------------------------------------------------- 럭키 드로우
    case 'drawLock': {
      if (show.draw.phase === 'rolling') return bad('추첨이 진행 중이에요.');
      const r = store.lockPool(!!req.v);
      show.syncDraw();
      sendEvent(true);
      return r;
    }
    case 'drawReady':
      if (![1, 2, 3].includes(req.rank)) return bad('등수를 골라주세요.');
      store.d.screen = 'draw';
      return strRes(show.ready(req.rank));
    case 'drawGo':
      store.d.screen = 'draw';
      return strRes(show.go());
    case 'drawList':
      store.d.screen = 'draw';
      show.list();
      return ok;
    case 'drawVoid': {
      const w = store.d.winners.find((x) => x.id === req.id && !x.voided);
      if (!w) return bad('당첨 기록을 찾을 수 없어요.');
      w.voided = sanitizeText(req.reason, 60) ?? '부재';
      if (!store.flush()) {
        w.voided = null;
        return bad('취소를 저장하지 못했어요. 다시 눌러주세요.');
      }
      show.voided(w.id);
      const id = playerOf(w.no);
      if (id !== null) hooksTo(id, 'me', store.my(w.no));
      log(`당첨 취소: ${w.rank}등 No.${w.no} (${w.voided})`);
      return ok;
    }
    case 'drawClaim': {
      const w = store.d.winners.find((x) => x.id === req.id);
      if (!w) return bad('당첨 기록을 찾을 수 없어요.');
      const was = w.claimed;
      w.claimed = !!req.v;
      if (!store.flush()) {
        w.claimed = was;
        return bad('수령 여부를 저장하지 못했어요. 다시 눌러주세요.');
      }
      return ok;
    }
    // ---------------------------------------------------------------- 엔딩
    case 'ending':
      switch (req.cmd) {
        case 'start': show.start(); break;
        case 'next': show.next(); break;
        case 'prev': show.prev(); break;
        case 'pause': show.pause(true); break;
        case 'resume': show.pause(false); break;
        case 'replay': show.replay(); break;
        case 'skip': show.skip(); break;
        case 'end': show.end(); break;
        default: return bad('알 수 없는 명령이에요.');
      }
      return ok;
    case 'endingGo':
      if (!ENDING_ORDER.includes(req.phase)) return bad('알 수 없는 장면이에요.');
      if (show.ending.preview) show.end();
      show.jump(req.phase);
      return ok;
    case 'endingPreview':
      if (!ENDING_ORDER.includes(req.phase)) return bad('알 수 없는 장면이에요.');
      if (show.ending.phase !== 'off' && !show.ending.preview) return bad('엔딩이 진행 중이에요.');
      show.start(true, req.phase === 'soon' ? 'expo' : req.phase);
      return ok;
    case 'endingSet':
      show.set(req);
      return ok;
    case 'schedule':
      if (!Array.isArray(req.rows)) return bad('시간표를 확인해주세요.');
      store.d.schedule = req.rows.slice(0, 20).map((r) => ({ time: sanitizeText(r?.time, 8) ?? '', title: sanitizeText(r?.title, 50) ?? '' })).filter((r) => r.title);
      store.save();
      sendEvent(true);
      return ok;
  }
  return bad('알 수 없는 요청이에요.');
}
const score = (v: unknown): number | null => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Math.round(Number(v)));
function vrBadge(n: number) {
  const id = playerOf(n);
  if (id !== null && store.pass(n)?.acts.vr) plaza.patch(id, { vr: true });
}

function log(msg: string) {
  console.log(`[${new Date().toLocaleTimeString('ko-KR', { hour12: false, timeZone: 'Asia/Seoul' })}] ${msg}`);
}

void PRIZE_BY_RANK;
httpServer.listen(PORT, () => {
  console.log('\n  LEVEL CLEAR! 서버가 시작됐어요');
  console.log(`  - 이 컴퓨터: http://localhost:${PORT}${IS_PROD ? '' : '  (개발 화면은 http://localhost:5173)'}`);
  if (IS_PROD) for (const u of lanUrls(PORT)) console.log(`  - 같은 Wi-Fi: ${u}`);
  if (PUBLIC_URL) console.log(`  - 공개 주소: ${PUBLIC_URL}`);
  console.log(TEMP_PW ? `  - 관리자: /admin  임시 비밀번호: ${TEMP_PW}  (재시작하면 바뀜 — ADMIN_PASSWORD 를 설정하세요)\n` : '  - 관리자: /admin (환경변수의 비밀번호)\n');
});

// 한 요청의 예외로 서버 전체가 내려가지 않게
process.on('uncaughtException', (e) => console.error('[예외]', e));
process.on('unhandledRejection', (e) => console.error('[예외]', e));

function shutdown() {
  if (closing) return;
  closing = true; // 새 요청은 받지 않고
  plaza.stop();
  rooms.stop();
  show.stop();
  // 손에 들고 있던 음식은 가방으로 되돌려 저장
  for (const s of sessions.all()) {
    const p = plaza.get(s.playerId);
    if (p?.food && !p.eating) {
      store.putFood(s.no, p.food);
      p.food = null;
    }
  }
  const saved = store.flush();
  store.snapshot('stop');
  log(saved ? '기록을 저장하고 서버를 끕니다' : '저장하지 못한 채 꺼집니다! 저장 오류를 확인하세요');
  io.close();
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
// 윈도우에는 SIGTERM 이 없어 자동 시험에서는 메시지로 정상 종료를 확인
process.on('message', (m) => m === 'shutdown' && shutdown());
