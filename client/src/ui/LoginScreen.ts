/** 접속 화면: 패스 번호 → 닉네임·학년·캐릭터 → 입장 */
import { GRADE_TEXT_MAX, NICK_MAX, WORLD_W } from '../../../shared/constants';
import { TREE } from '../../../shared/map';
import type { Grade, JoinOk, Profile } from '../../../shared/protocol';
import { BIG_TREE, buildProp } from '../game/art/props';
import { bakeGround, bakeLight, LIGHT_SCALE, worldLights } from '../game/art/ground';
import { buildTreeStar, paintOrnament, paintTreeLights } from '../game/textures';
import { WORLD } from '../../../shared/map';
import { LOOK_GROUPS, LOOKS, passLook } from '../game/art/characters';
import { Network, Storage } from '../net/Network';
import { CharacterPreview } from './CharacterPreview';
import { btn, fill, h, logo } from './dom';

/** 뒤에 깔리는 밤의 중앙 광장 (실제 마을 그림을 그대로 사용) */
export class VillageBackdrop {
  readonly canvas = h('canvas', { class: 'login-scene', 'aria-hidden': 'true' });
  private base: HTMLCanvasElement;
  private raf = 0;
  private flakes = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), v: 0.02 + Math.random() * 0.04, s: Math.random() > 0.75 ? 2 : 1, p: Math.random() * 6 }));
  private last = 0;

  constructor(wishes = 24, private focusY = TREE.y - 30) {
    this.base = villageStill(wishes);
    this.raf = requestAnimationFrame(this.draw);
  }
  private draw = (t: number) => {
    this.raf = requestAnimationFrame(this.draw);
    if (t - this.last < 40) return;
    const dt = Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    const c = this.canvas;
    const W = c.clientWidth;
    const H = c.clientHeight;
    if (!W) return;
    const z = Math.max(1.6, Math.min(W / 250, H / 300));
    const w = Math.ceil(W / z);
    const hh = Math.ceil(H / z);
    if (c.width !== w || c.height !== hh) {
      c.width = w;
      c.height = hh;
    }
    const g = c.getContext('2d')!;
    const sx = Math.round(Math.min(WORLD_W - w, Math.max(0, TREE.x - w / 2)));
    const sy = Math.round(Math.max(0, this.focusY - hh * 0.36));
    g.fillStyle = '#141a26';
    g.fillRect(0, 0, w, hh);
    g.drawImage(this.base, -sx, -sy);
    const grd = g.createLinearGradient(0, 0, 0, hh);
    grd.addColorStop(0, 'rgba(20,26,38,0.78)');
    grd.addColorStop(0.4, 'rgba(20,26,38,0.3)');
    grd.addColorStop(1, 'rgba(20,26,38,0.8)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, hh);
    g.fillStyle = '#fff';
    for (const f of this.flakes) {
      f.y += f.v * dt * 1.6;
      if (f.y > 1) f.y = -0.02;
      g.globalAlpha = 0.85;
      g.fillRect(Math.round(((f.x + Math.sin(t / 1600 + f.p) * 0.012 + 1) % 1) * w), Math.round(f.y * hh), f.s, f.s);
    }
    g.globalAlpha = 1;
  };
  destroy() {
    cancelAnimationFrame(this.raf);
    this.canvas.remove();
  }
}

/** 마을 전체를 밤 조명까지 얹어 한 장으로 (Phaser 없이) */
export function villageStill(wishes: number, deco = true): HTMLCanvasElement {
  const ground = bakeGround();
  const c = document.createElement('canvas');
  c.width = ground.width;
  c.height = ground.height;
  const g = c.getContext('2d')!;
  g.drawImage(ground, 0, 0);
  const props = [...WORLD.props].sort((a, b) => (a.flat ? -1e4 : 0) + a.y - ((b.flat ? -1e4 : 0) + b.y));
  for (const p of props) {
    const art = buildProp(p.kind, p.label);
    const w = art.frames?.w ?? art.canvas.width;
    const hh = art.canvas.height;
    const x = Math.round(p.x - w / 2);
    const y = Math.round(p.y - hh);
    g.save();
    if (p.flip) {
      g.translate(x * 2 + w, 0);
      g.scale(-1, 1);
    }
    g.drawImage(art.canvas, 0, 0, w, hh, x, y, w, hh);
    g.restore();
  }
  g.globalCompositeOperation = 'multiply';
  g.imageSmoothingEnabled = true;
  const l = bakeLight(c.width, c.height, worldLights());
  g.drawImage(l, 0, 0, l.width * LIGHT_SCALE, l.height * LIGHT_SCALE);
  g.globalCompositeOperation = 'source-over';
  g.imageSmoothingEnabled = false;
  if (!deco) return c;
  const ox = TREE.x - BIG_TREE.w / 2;
  const oy = TREE.y - BIG_TREE.h;
  paintTreeLights(g, ox, oy);
  for (let i = 0; i < wishes; i++) paintOrnament(g, i, ox, oy);
  g.drawImage(buildTreeStar(), TREE.x - 8, oy + 2);
  return c;
}

export function showLogin(parent: HTMLElement, net: Network, reason = ''): Promise<{ res: JoinOk; lite: boolean }> {
  return new Promise((resolve) => {
    const saved = Storage.profile;
    let grade: Grade | null = saved?.grade ?? null;
    let look = saved?.look ?? 0;
    /** 직접 고르기 전에는 패스 카드에 그려진 캐릭터를 따라감 */
    let picked = !!saved;
    const bg = new VillageBackdrop();

    const no = h('input', { class: 'field', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 3, placeholder: '예) 12', autocomplete: 'off', 'aria-label': '플레이어 패스 번호' });
    const nick = h('input', { class: 'field', maxlength: NICK_MAX * 2, placeholder: '비우면 플레이어+번호', autocomplete: 'off', 'aria-label': '닉네임' });
    if (saved) {
      no.value = saved.pass ? String(saved.pass) : '';
      nick.value = saved.nickname;
    }
    const etc = h('input', { class: 'field', maxlength: GRADE_TEXT_MAX, placeholder: '소속 (예: 교수, 졸업생)', 'aria-label': '소속' });
    etc.value = saved?.gradeText ?? '';
    const gradeRow = h('div', { class: 'grade-row', role: 'group', 'aria-label': '학년' });
    const drawGrade = () => {
      fill(
        gradeRow,
        ...([1, 2, 3, 4, 0] as Grade[]).map((g) =>
          h('button', { type: 'button', class: g === grade ? 'on' : '', 'aria-pressed': String(g === grade), onclick: () => ((grade = g), drawGrade()) }, g ? `${g}학년` : '기타'),
        ),
      );
      etc.classList.toggle('hidden', grade !== 0);
    };
    drawGrade();

    const big = new CharacterPreview(look, 3, 'tour');
    const bigName = h('span', { class: 'look-name' });
    const minis: CharacterPreview[] = [];
    const cells: HTMLElement[] = [];
    const pick = (i: number) => {
      look = i;
      big.set(i);
      bigName.textContent = LOOKS[i].name;
      cells.forEach((c, k) => (c.classList.toggle('on', k === i), c.setAttribute('aria-pressed', String(k === i))));
    };
    const grid = h(
      'div',
      { class: 'look-list', role: 'group', 'aria-label': '캐릭터' },
      ...LOOK_GROUPS.map((g) =>
        h(
          'div',
          {},
          h('span', { class: 'look-group' }, g.name),
          h(
            'div',
            { class: 'look-grid' },
            ...Array.from({ length: g.to - g.from }, (_, k) => {
              const i = g.from + k;
              const m = new CharacterPreview(i, 2, 'idle');
              minis.push(m);
              return (cells[i] = h('button', { type: 'button', 'aria-label': LOOKS[i].name, onclick: () => ((picked = true), pick(i)) }, m.canvas));
            }),
          ),
        ),
      ),
    );
    pick(look);
    no.addEventListener('input', () => {
      const n = Number(no.value.replace(/\D/g, ''));
      if (!picked && n) pick(passLook(n));
    });

    const err = h('p', { class: 'err', role: 'alert' }, reason);
    const recover = h('input', { class: 'field', maxlength: 8, placeholder: '복구 코드', autocomplete: 'off', 'aria-label': '복구 코드' });
    const recoverBox = h('div', { class: 'hidden' }, h('span', { class: 'lbl' }, '복구 코드 (처음 쓴 기기의 패스 화면에 있어요)'), recover);
    const go = h('button', { type: 'submit', class: 'btn main wide' }, '마을로 들어가기');
    let busy = false;

    const submit = async (e: Event) => {
      e.preventDefault();
      if (busy) return;
      const pass = Number(no.value.replace(/\D/g, ''));
      const name = nick.value.trim() || (pass ? `플레이어${pass}` : '');
      if (!pass) return void ((err.textContent = '플레이어 패스에 적힌 번호를 입력해주세요.'), no.focus());
      if (grade === null) return void (err.textContent = '학년을 골라주세요.');
      const profile: Profile = { nickname: name, grade, gradeText: grade === 0 ? etc.value.trim() : '', look, pass };
      busy = true;
      go.disabled = true;
      go.textContent = '들어가는 중…';
      err.textContent = '';
      const ok = await net.waitConnected(8000);
      const res = ok ? await net.join(profile, { recover: recover.value.trim() || undefined }) : { ok: false as const, reason: '서버에 연결하지 못했어요. 잠시 뒤 다시 눌러주세요.' };
      busy = false;
      go.disabled = false;
      go.textContent = '마을로 들어가기';
      if (!res.ok) {
        err.textContent = res.reason;
        if ('code' in res && res.code === 'bound') {
          recoverBox.classList.remove('hidden');
          recover.focus();
        }
        return;
      }
      Storage.profile = profile;
      Storage.token = res.token;
      finish(res);
    };
    const el = h(
      'div',
      { class: 'login' },
      bg.canvas,
      h(
        'div',
        { class: 'login-in' },
        h('div', { class: 'login-hero' }, logo(window.innerHeight < 860 ? 2 : 3), h('p', {}, '한 학기의 끝, 새로운 스테이지의 시작.'), h('p', { class: 'px' }, 'THANK YOU, PLAYERS.')),
        h(
          'form',
          { class: 'login-box', onsubmit: submit, novalidate: true },
          h('div', { class: 'login-two' }, h('label', {}, h('span', {}, '패스 번호'), no), h('label', {}, h('span', {}, '닉네임'), nick)),
          h('p', { class: 'login-note' }, '입장할 때 받은 실물 패스의 번호만 적어주세요. 닉네임과 캐릭터는 그대로 두고 시작해도 돼요.'),
          h('div', {}, h('span', { class: 'lbl' }, '학년'), gradeRow),
          etc,
          h('div', {}, h('span', { class: 'lbl' }, '캐릭터'), h('div', { class: 'look-pick' }, h('div', { class: 'look-big' }, big.canvas, bigName), grid)),
          recoverBox,
          err,
          go,
        ),
        h('p', { class: 'login-foot' }, '2026-2 상명대학교 AR·VR미디어디자인전공 종강총회', h('br'), '닉네임·학년·글은 행사 운영에만 쓰고, 행사 뒤 정리해요.'),
      ),
    );
    parent.append(el);

    const finish = (res: JoinOk) => {
      big.destroy();
      minis.forEach((m) => m.destroy());
      bg.destroy();
      el.remove();
      resolve({ res, lite: false });
    };
  });
}

/** 입장 불가·오류 안내 화면 */
export function showMessage(parent: HTMLElement, title: string, text: string, label?: string, onclick?: () => void) {
  const el = h('div', { class: 'splash' }, h('strong', { class: 'sheet-title' }, title), h('p', { class: 'dim' }, text), label ? btn(label, () => onclick?.(), 'main') : null);
  parent.append(el);
  return el;
}
