/** 졸업전시 《가위, 바위, 보》 애프터 갤러리: 걸어 다니는 전시장 + 작품 보기 + 방명록 */
import { EXPO, frameAt, FRAME_H, FRAME_W } from '../../../shared/arena';
import { NOTE_KIND, WORK_NOTE_MAX, workImg, type ExpoView, type GameView, type NoteKind, type Work, type WorkNote } from '../../../shared/level';
import { drawChar, make } from '../games/arenaArt';
import { ArenaView, type G, type Item } from '../games/ArenaView';
import { buildProp } from '../game/art/props';
import { openPhotoResult } from '../photo';
import type { App } from '../ui/App';
import { whileOpen } from '../ui/App';
import { btn, fill, h, icon } from '../ui/dom';
import { openRooms } from '../ui/rooms';
import { openSettings } from '../ui/menus';
import { sfx } from '../audio/Sound';

const CYAN = '#00b0ec';
const imgs = new Map<string, HTMLImageElement>();
/** 불러온 그림 (아직이면 null) */
export function expoImg(src: string): HTMLImageElement | null {
  let i = imgs.get(src);
  if (!i) {
    i = new Image();
    i.src = src;
    imgs.set(src, i);
  }
  return i.complete && i.naturalWidth ? i : null;
}
const png = (n: string) => `/expo/${n}.png`;

function bakeHall() {
  return make(EXPO.w, EXPO.h, (_g, R) => {
    // 밝은 회색 에폭시 바닥
    R(0, 0, EXPO.w, EXPO.h, '#dfe2e5');
    for (let y = 72; y < EXPO.h; y += 40)
      for (let x = 0; x < EXPO.w; x += 40) {
        R(x, y + 39, 40, 1, '#d1d5d9');
        R(x + 39, y, 1, 40, '#d1d5d9');
      }
    // 관람 동선: 전시의 순환을 따르는 점선
    for (let x = 60; x < 820; x += 14) R(x, 246, 7, 2, '#9fdcf5');
    for (let y = 100; y < 520; y += 14) R(439, y, 2, 7, '#9fdcf5');
    for (const w of EXPO.walls) {
      R(w.x, w.y, w.w, w.h, '#ffffff');
      R(w.x, w.y, w.w, 5, '#c9ced3');
      R(w.x, w.y + w.h - 3, w.w, 3, '#e3e6e9');
      R(w.x, w.y + w.h, w.w, 5, 'rgba(40,52,66,0.16)');
      if (w.y > 0) {
        R(w.x, w.y, 1, w.h, '#d6dade');
        R(w.x + w.w - 1, w.y, 1, w.h, '#d6dade');
      }
    }
    R(0, 0, 12, EXPO.h, '#eef0f2');
    R(12, 72, 2, EXPO.h, '#cfd4d9');
    R(EXPO.w - 12, 0, 12, EXPO.h, '#eef0f2');
    R(EXPO.w - 14, 72, 2, EXPO.h, '#cfd4d9');
    R(0, EXPO.h - 10, EXPO.w, 10, '#c9ced3');
    // 출입구
    R(404, EXPO.h - 10, 72, 10, '#2e2826');
    R(408, EXPO.h - 34, 64, 24, '#b9c0c7');
    R(410, EXPO.h - 32, 60, 20, '#a9b1b9');
    // 포토존 바닥 원
    for (let a = 0; a < 80; a++) R(210 + Math.cos((a / 80) * 6.28) * 92 - 1, 462 + Math.sin((a / 80) * 6.28) * 40 - 1, 3, 2, CYAN);
  });
}

export class GalleryArena extends ArenaView {
  private v!: ExpoView;
  private img = bakeHall();
  private bench = make(40, 16, (_g, R) => {
    R(0, 2, 40, 7, '#2e2826');
    R(1, 3, 38, 4, '#ffffff');
    R(1, 7, 38, 1, '#c9ced3');
    R(3, 9, 3, 7, '#2e2826');
    R(34, 9, 3, 7, '#2e2826');
  });
  private table = buildProp('rpsTable').canvas;
  private works: Work[] = [];
  private photoMode = false;

  constructor(
    app: App,
    private hooks: { work: (i: number) => void; intro: () => void; photo: () => void; list: () => void },
    watch = false,
  ) {
    super(app, EXPO.w, EXPO.h, watch);
    this.works = app.store.works.filter((w) => !w.hidden);
    this.unsubs.push(app.store.on('works', (l) => (this.works = l.filter((w) => !w.hidden))));
    this.canvas.addEventListener('click', (e) => {
      const p = this.toWorld(e as PointerEvent);
      for (const f of EXPO.frames) if (Math.abs(p.x - f.x) < FRAME_W / 2 + 4 && p.y > f.y - FRAME_H - 8 && p.y < f.y + 14 && Math.hypot(f.x - this.me.x, f.y - this.me.y) < 130 && this.works[f.i]) return this.hooks.work(f.i);
    });
  }
  setPhoto(on: boolean) {
    this.photoMode = on;
    this.setActs([]);
  }
  protected canStand(x: number, y: number) {
    return EXPO.grid.canStand(x, y);
  }
  protected info(v: GameView) {
    return (v as ExpoView).me;
  }
  protected override onView(v: GameView) {
    this.v = v as ExpoView;
  }
  protected override tick() {
    if (this.watch || this.photoMode) return this.setActs([]);
    const { x, y } = this.me;
    const near = (p: { x: number; y: number }, r: number) => Math.hypot(p.x - x, p.y - y) < r;
    const f = frameAt(x, y);
    if (f !== null && this.works[f]) this.setActs([{ key: `w${f}`, label: '작품 보기', fn: () => this.hooks.work(f), cls: 'main' }]);
    else if (near(EXPO.title, 60) || near(EXPO.intro, 50)) this.setActs([{ key: 'in', label: '전시 소개', fn: this.hooks.intro, cls: 'main' }]);
    else if (near(EXPO.photo, 60)) this.setActs([{ key: 'ph', label: '사진 찍기', fn: this.hooks.photo, cls: 'main' }]);
    else if (near(EXPO.table, 60)) this.setActs([{ key: 'rp', label: '가위바위보 하기', fn: () => void this.rps(), cls: 'main' }]);
    else if (near(EXPO.exit, 40)) this.setActs([{ key: 'ex', label: '마을로 나가기', fn: () => void this.app.lv({ op: 'leave' }), cls: 'main' }]);
    else this.setActs([]);
  }
  private async rps() {
    // 방은 마을에서 만들므로 갤러리를 먼저 나감
    if (await this.app.lv({ op: 'leave' })) setTimeout(() => openRooms(this.app, 'rps'), 250);
  }
  protected who(id: number) {
    const n = this.v.players[id];
    return n ? { name: n[0], look: n[1] } : null;
  }
  private pic(g: G, name: string, x: number, y: number, w: number, hh: number) {
    const i = expoImg(name);
    if (!i) return false;
    g.imageSmoothingEnabled = true;
    g.drawImage(i, x, y, w, hh);
    g.imageSmoothingEnabled = false;
    return true;
  }
  protected ground(g: G, t: number) {
    this.base(g, this.img);
    // 타이틀 월: 공식 로고 글자
    ['w-gawi', 'w-bawi', 'w-bo'].forEach((n, k) => {
      const i = expoImg(png(n));
      if (!i) return;
      const hh = 26;
      const w = (i.naturalWidth / i.naturalHeight) * hh;
      this.pic(g, png(n), 440 + (k - 1) * 66 - w / 2, 12, w, hh);
    });
    // 수수께끼 문장 띠
    const ln = expoImg(workImg('line0'));
    if (ln) {
      g.save();
      g.beginPath();
      g.rect(310, 44, 260, 18);
      g.clip();
      const w = (ln.naturalWidth / ln.naturalHeight) * 18;
      const off = (t * 0.012) % w;
      for (let x = 310 - off; x < 570; x += w) this.pic(g, workImg('line0'), x, 44, w, 18);
      g.restore();
    }
    // 바닥 그래픽: 전시 소개 자리
    ['w-gawi', 'w-bawi', 'w-bo'].forEach((n, k) => {
      const i = expoImg(png(n));
      if (!i) return;
      const w = (i.naturalWidth / i.naturalHeight) * 17;
      g.globalAlpha = 0.85;
      this.pic(g, png(n), EXPO.intro.x + (k - 1) * 46 - w / 2, EXPO.intro.y - 22, w, 17);
      g.globalAlpha = 1;
    });
    for (const f of EXPO.frames) {
      const w = this.works[f.i];
      const x = f.x - FRAME_W / 2;
      const y = f.y - FRAME_H;
      g.fillStyle = 'rgba(40,52,66,0.18)';
      g.fillRect(x + 1, y + 2, FRAME_W, FRAME_H);
      g.fillStyle = '#1b1b1b';
      g.fillRect(x - 1, y - 1, FRAME_W + 2, FRAME_H + 2);
      if (!w) continue;
      const src = workImg(w.images[0], true);
      const i = expoImg(src);
      if (i) {
        // 가운데를 맞춰 잘라 넣기
        const s = Math.max(FRAME_W / i.naturalWidth, FRAME_H / i.naturalHeight);
        const sw = FRAME_W / s;
        const sh = FRAME_H / s;
        g.imageSmoothingEnabled = true;
        g.drawImage(i, (i.naturalWidth - sw) / 2, (i.naturalHeight - sh) / 2, sw, sh, x, y, FRAME_W, FRAME_H);
        g.imageSmoothingEnabled = false;
      } else {
        g.fillStyle = '#dcdcdc';
        g.fillRect(x, y, FRAME_W, FRAME_H);
      }
      const seen = this.app.store.pass?.seen.includes(w.id);
      g.fillStyle = seen ? CYAN : '#b9c0c7';
      g.fillRect(f.x - 9, f.y + 3, 18, 5);
    }
  }
  protected items(): Item[] {
    return EXPO.props.map((p) => ({
      y: p.y,
      draw: (g) => {
        if (p.k === 'bench') g.drawImage(this.bench, Math.round(p.x - this.bench.width / 2), p.y - this.bench.height);
        else if (p.k === 'table') g.drawImage(this.table, Math.round(p.x - this.table.width / 2), p.y - this.table.height);
        else if (p.k === 'plant') {
          g.fillStyle = '#ffffff';
          g.fillRect(p.x - 6, p.y - 9, 12, 9);
          g.fillStyle = '#c9ced3';
          g.fillRect(p.x - 6, p.y - 2, 12, 2);
          for (const [dx, dy, c] of [[-7, -20, '#3d5a4c'], [-2, -25, '#557560'], [3, -19, '#3d5a4c'], [-4, -15, '#5d8064']] as const) {
            g.fillStyle = c;
            g.fillRect(p.x + dx, p.y + dy, 5, 12);
          }
        } else {
          // 공식 픽토그램 조형물
          g.fillStyle = 'rgba(40,52,66,0.2)';
          g.fillRect(p.x - 15, p.y - 3, 30, 5);
          g.fillStyle = '#ffffff';
          g.fillRect(p.x - 13, p.y - 9, 26, 9);
          g.fillStyle = '#c9ced3';
          g.fillRect(p.x - 13, p.y - 2, 26, 2);
          this.pic(g, png(`i-${p.k}`), p.x - 16, p.y - 40, 32, 32);
        }
      },
    }));
  }
  protected override actor(g: G, id: number, _f: number, look: number, x: number, y: number, dir: number, moving: boolean, t: number) {
    if (this.photoMode && id === this.app.store.selfId) dir = 0;
    drawChar(g, look, x, y, dir, moving, t);
  }
  protected override top(g: G, sx: (x: number) => number, sy: (y: number) => number, k: number) {
    g.font = `700 ${12 * k}px "Pretendard Variable", Pretendard, sans-serif`;
    g.fillStyle = '#0078a3';
    g.fillText('전시 소개', sx(EXPO.intro.x), sy(EXPO.intro.y + 6));
    g.fillText('포토존', sx(EXPO.photo.x), sy(EXPO.photo.y + 36));
    g.fillText('가위바위보 테이블', sx(EXPO.table.x), sy(EXPO.table.y + 22));
    g.font = `600 ${11 * k}px "Pretendard Variable", Pretendard, sans-serif`;
    g.fillStyle = '#2e2826';
    for (const f of EXPO.frames) {
      const w = this.works[f.i];
      if (!w) continue;
      const max = 13;
      const t = Array.from(w.title).length > max ? Array.from(w.title).slice(0, max).join('') + '…' : w.title;
      g.fillText(t, sx(f.x), sy(f.y + 14));
    }
  }
}

// ------------------------------------------------------------------ 작품 · 방명록 · 소개 창

export async function openWork(app: App, work: Work, list: Work[]) {
  const s = app.sheet(work.title, work.designers.join(', '), 'expo');
  const main = h('img', { class: 'wk-img', src: workImg(work.images[0]), alt: work.title });
  const thumbs = h('div', { class: 'wk-thumbs' });
  const drawThumbs = (sel: number) =>
    fill(thumbs, ...work.images.map((n, i) => h('button', { type: 'button', class: i === sel ? 'on' : '', 'aria-label': `이미지 ${i + 1}`, onclick: () => ((main.src = workImg(n)), drawThumbs(i)) }, h('img', { src: workImg(n, i === 0 && !n.startsWith('/')), alt: '', loading: 'lazy' }))));
  if (work.images.length > 1) drawThumbs(0);
  const i = list.indexOf(work);
  const nav = (d: number) => void openWork(app, list[(i + d + list.length) % list.length], list);

  let kind: NoteKind = 'talk';
  const PH: Record<NoteKind, string> = { talk: '작품을 보고 느낀 점', cheer: '작가에게 전하는 축하', ask: '만드는 과정에서 궁금한 점' };
  const tabs = h('div', { class: 'tabs' });
  const text = h('textarea', { class: 'field', maxlength: WORK_NOTE_MAX * 2, 'aria-label': '방명록' });
  const anon = h('input', { type: 'checkbox' });
  const msg = h('p', { class: 'err', role: 'status' });
  const ul = h('ul', { class: 'notes' });
  let notes: WorkNote[] = [];
  let mine = new Set<number>();
  let hearted = new Set<number>();
  const dt = () => {
    text.placeholder = PH[kind];
    fill(tabs, ...(Object.keys(NOTE_KIND) as NoteKind[]).map((k) => h('button', { type: 'button', class: k === kind ? 'on' : '', onclick: () => ((kind = k), dt()) }, NOTE_KIND[k])));
  };
  dt();
  const draw = () =>
    fill(
      ul,
      ...notes.map((n) =>
        h(
          'li',
          {},
          h('p', {}, n.text),
          n.answer ? h('p', { class: 'answer' }, h('b', {}, '작가의 답변'), n.answer) : null,
          h(
            'footer',
            {},
            h('span', { class: 'tag' }, NOTE_KIND[n.kind]),
            h('span', { class: 'grow' }, n.nickname),
            mine.has(n.id) ? btn('지우기', async () => (await app.lv({ op: 'workNoteDelete', id: n.id })) && void load(), 'sm ghost') : null,
            h('button', { type: 'button', class: `like ${hearted.has(n.id) ? 'on' : ''}`, 'aria-label': `공감 ${n.hearts}`, onclick: async () => {
              const r = await app.lv<{ on: boolean }>({ op: 'workHeart', id: n.id });
              if (!r) return;
              r.on ? hearted.add(n.id) : hearted.delete(n.id);
              draw();
            } }, icon('heart'), String(n.hearts)),
          ),
        ),
      ),
      notes.length ? null : h('li', { class: 'empty' }, '첫 방명록을 남겨주세요.'),
    );
  const load = async () => {
    const r = await app.lv<{ notes: WorkNote[]; mine: number[]; hearted: number[] }>({ op: 'workNotes', id: work.id }, true);
    if (!r) return;
    notes = [...r.notes].sort((a, b) => b.at - a.at);
    mine = new Set(r.mine);
    hearted = new Set(r.hearted);
    draw();
  };
  const send = btn('남기기', async () => {
    send.disabled = true;
    const r = await app.net.lv({ op: 'workNote', id: work.id, kind, text: text.value, anon: anon.checked });
    send.disabled = false;
    msg.className = `err ${r.ok ? 'ok' : ''}`;
    msg.textContent = r.ok ? '방명록에 남겼어요.' : r.reason;
    if (r.ok) {
      text.value = '';
      void load();
    }
  }, 'main');
  s.body.append(
    main,
    thumbs,
    h('div', { class: 'row between' }, btn('이전 작품', () => nav(-1), 'sm'), h('span', { class: 'dim' }, `${i + 1} / ${list.length}`), btn('다음 작품', () => nav(1), 'sm')),
    work.category.length ? h('p', { class: 'wk-cat' }, work.category.join(' · ')) : h('span'),
    h('p', { class: 'wk-desc' }, work.desc),
    h('h3', { class: 'sub' }, '방명록'),
    tabs,
    text,
    h('div', { class: 'row between' }, h('label', { class: 'check' }, anon, '익명으로'), send),
    msg,
    ul,
  );
  whileOpen(s, [
    app.store.on('wnote', (op, n) => {
      if (n.work !== work.id) return;
      const k = notes.findIndex((x) => x.id === n.id);
      if (op === 'del') {
        if (k >= 0) notes.splice(k, 1);
      } else if (k >= 0) notes[k] = n;
      else notes.unshift(n);
      draw();
    }),
  ]);
  void app.lv({ op: 'workSeen', id: work.id }, true);
  await load();
}

export const INTRO_HEAD = '가위 바위 보 : 순환하며 성장하는 우리들';
export const INTRO = [
  '가위바위보는 전세계 누구든지 알고 있으며 장소와 조건에 구애받지 않고 즐기는 게임입니다. 단순한 규칙 속에서 가위, 바위, 보는 서로 일방적인 지배보다 이기고 지는 상성을 이루며 순환합니다.',
  '전시는 이 구조를 상명대학교 AR·VR미디어디자인전공에서 성장해온 개인에 비유합니다. 저마다 가진 능력과 재능은 패가 되었으며, 이를 가지고 여러 프로젝트를 통해 4년간 많은 경험을 해왔습니다.',
  '좌절(패배)하거나, 성취(승리)하거나, 협력(비김)하거나. 따라서 이러한 상호작용의 구조를 통한 경험들과 경험 속에서 성장하는 우리의 모습을 이번 전시에서 시각적으로 탐구합니다.',
];
export function openIntro(app: App) {
  const s = app.sheet('《가위, 바위, 보》', '2026 GRADUATION EXHIBITION', 'expo');
  s.body.append(
    h('div', { class: 'ex-title' }, ...['w-gawi', 'w-bawi', 'w-bo'].map((w) => h('img', { src: png(w), alt: '' }))),
    h('h3', { class: 'sub' }, INTRO_HEAD),
    ...INTRO.map((t) => h('p', { class: 'wk-desc' }, t)),
    h('p', { class: 'dim' }, '서울 루미나리에 갤러리 · 2026. 12. 11 – 12. 15'),
    h('a', { class: 'btn wide', href: 'https://2026arvrmd.com/', target: '_blank', rel: 'noopener' }, '공식 전시 사이트'),
  );
}

export async function openWorks(app: App) {
  const s = app.sheet('졸업전시 《가위, 바위, 보》', 'AFTER GALLERY', 'expo');
  const grid = h('div', { class: 'wk-grid' });
  const draw = () => {
    const list = app.store.works.filter((w) => !w.hidden);
    const seen = new Set(app.store.pass?.seen ?? []);
    fill(grid, ...list.map((w) => h('button', { type: 'button', onclick: () => void openWork(app, w, list) }, h('img', { src: workImg(w.images[0], true), alt: '', loading: 'lazy' }), h('strong', {}, w.title), h('span', {}, w.designers.join(', ')), seen.has(w.id) ? h('em', {}, '관람') : null)));
  };
  s.body.append(h('div', { class: 'row' }, btn('전시 소개', () => openIntro(app), 'sm'), app.store.view || app.lite ? null : btn('갤러리 걸어서 구경하기', () => (s.close(), void app.lv({ op: 'expoEnter' })), 'sm main')), grid);
  draw();
  whileOpen(s, [app.store.on('works', draw)]);
  const r = await app.lv<{ works: Work[] }>({ op: 'works' }, true);
  if (r) app.store.setWorks(r.works);
}

// ------------------------------------------------------------------ 갤러리 화면 틀

export class Gallery {
  readonly el: HTMLElement;
  private arena: GalleryArena;
  private unsubs: (() => void)[] = [];
  private log = h('ul', { class: 'g-log' });

  constructor(private app: App) {
    const list = () => app.store.works.filter((w) => !w.hidden);
    this.arena = new GalleryArena(app, {
      work: (i) => void openWork(app, list()[i], list()),
      intro: () => openIntro(app),
      photo: () => this.photo(),
      list: () => void openWorks(app),
    });
    const input = h('input', { class: 'field', maxlength: 120, placeholder: '갤러리에 있는 사람들과 대화', autocomplete: 'off', 'aria-label': '갤러리 채팅' });
    const form = h('form', { class: 'g-chat-form hidden', onsubmit: (e) => {
      e.preventDefault();
      const t = input.value.trim();
      input.value = '';
      form.classList.add('hidden');
      input.blur();
      if (t) void app.lv({ op: 'gchat', text: t });
    } }, input, h('button', { type: 'submit', class: 'btn main sm' }, '보내기'));
    this.el = h(
      'section',
      { class: 'game g-expo' },
      h(
        'header',
        { class: 'g-head' },
        h('button', { type: 'button', class: 'icon-btn small', 'aria-label': '마을로 나가기', onclick: () => void app.lv({ op: 'leave' }) }, icon('close')),
        h('div', { class: 'g-name' }, h('strong', {}, '《가위, 바위, 보》'), h('small', {}, 'AFTER GALLERY')),
        btn('작품 목록', () => void openWorks(app), 'sm'),
        h('button', { type: 'button', class: 'icon-btn small', 'aria-label': '채팅', onclick: () => form.classList.toggle('hidden') === false && input.focus() }, icon('chat')),
        h('button', { type: 'button', class: 'icon-btn small', 'aria-label': '설정', onclick: () => openSettings(app, () => {}) }, icon('menu')),
      ),
      h('div', { class: 'g-body' }, this.arena.el),
      h('div', { class: 'g-chat' }, this.log, form),
    );
    app.root.append(this.el);
    this.arena.view(app.store.view!);
    this.unsubs.push(
      app.store.on('view', (v) => v?.g === 'expo' && this.arena.view(v)),
      app.store.on('gchat', (c) => {
        const li = h('li', {}, h('b', {}, c.nickname), c.text);
        this.log.append(li);
        setTimeout(() => li.remove(), 7000);
      }),
    );
    if (!app.store.works.length) void app.lv<{ works: Work[] }>({ op: 'works' }, true).then((r) => r && app.store.setWorks(r.works));
  }

  photo() {
    this.arena.setPhoto(true);
    this.el.classList.add('photo-on');
    const done = () => {
      ui.remove();
      this.el.classList.remove('photo-on');
      this.arena.setPhoto(false);
    };
    const ui = h(
      'div',
      { class: 'photo-ui' },
      btn('닫기', done, ''),
      btn('찰칵', () => {
        sfx('shutter');
        const src = this.arena.snapshot();
        done();
        openPhotoResult(this.app, src, 'expo');
      }, 'main big'),
    );
    this.el.append(ui);
  }

  destroy() {
    this.unsubs.forEach((u) => u());
    this.arena.destroy();
    this.el.remove();
  }
}
