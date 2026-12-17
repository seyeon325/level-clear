/** 사진: 현재 화면 → 프레임을 씌워 PNG 저장 */
import { drawLogo, btn, fill, h } from './ui/dom';
import type { App } from './ui/App';

export type FrameKind = 'level' | 'expo';

async function load(src: string) {
  const i = new Image();
  i.src = src;
  try {
    await i.decode();
    return i;
  } catch {
    return null;
  }
}

/** 4:5 사진 카드 (1080×1350) */
export async function composePhoto(src: HTMLCanvasElement, frame: FrameKind, names: string, at = { x: 0.5, y: 0.5 }): Promise<HTMLCanvasElement> {
  const W = 1080;
  const H = 1350;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const expo = frame === 'expo';
  g.fillStyle = expo ? '#ffffff' : '#222b39';
  g.fillRect(0, 0, W, H);
  const box = { x: 48, y: expo ? 150 : 48, w: W - 96, h: expo ? 980 : 1070 };
  // 내 캐릭터가 가운데 오도록 자르기
  const s = Math.max(box.w / src.width, box.h / src.height);
  const sw = box.w / s;
  const sh = box.h / s;
  const cut = (p: number, v: number, full: number) => Math.round(Math.max(0, Math.min(full - v, p * full - v / 2)));
  g.imageSmoothingEnabled = s < 1;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, cut(at.x, sw, src.width), cut(at.y, sh, src.height), sw, sh, box.x, box.y, box.w, box.h);
  if (expo) {
    let x = 48;
    for (const n of ['w-gawi', 'w-bawi', 'w-bo']) {
      const i = await load(`/expo/${n}.png`);
      if (!i) continue;
      const w = (i.naturalWidth / i.naturalHeight) * 70;
      g.imageSmoothingEnabled = true;
      g.drawImage(i, x, 44, w, 70);
      x += w + 26;
    }
    g.fillStyle = '#1b1b1b';
    g.font = '700 34px "Pretendard Variable", Pretendard, sans-serif';
    g.fillText('2026 GRADUATION EXHIBITION', 48, 1200);
    g.fillStyle = '#00b0ec';
    g.fillRect(48, 1226, 64, 8);
    g.fillStyle = '#555';
    g.font = '500 28px "Pretendard Variable", Pretendard, sans-serif';
    g.fillText(`${names}   2026. 12. 17`, 48, 1286);
  } else {
    g.strokeStyle = '#78634e';
    g.lineWidth = 8;
    g.strokeRect(box.x - 4, box.y - 4, box.w + 8, box.h + 8);
    const l = drawLogo();
    const k = 2;
    g.drawImage(l, 48, 1156, l.width * k, l.height * k);
    g.fillStyle = '#e8dfcf';
    g.textAlign = 'right';
    g.font = '36px Galmuri11, sans-serif';
    g.fillText(names, W - 48, 1210);
    g.fillStyle = '#bbcbd5';
    g.font = '24px Galmuri11, sans-serif';
    g.fillText('2026. 12. 17', W - 48, 1256);
    g.fillText('AR·VR MEDIA DESIGN', W - 48, 1294);
  }
  return c;
}

export function openPhotoResult(app: App, src: HTMLCanvasElement, frame: FrameKind, at?: { x: number; y: number }) {
  // 지금 화면을 복사해 둠 (원본 캔버스는 계속 움직임)
  const still = document.createElement('canvas');
  still.width = src.width;
  still.height = src.height;
  still.getContext('2d')!.drawImage(src, 0, 0);
  const s = app.sheet('사진');
  const out = h('img', { class: 'photo-out', alt: '찍은 사진' });
  const tabs = h('div', { class: 'tabs' });
  let url = '';
  let cur: FrameKind = frame;
  let blob: Blob | null = null;
  const draw = async () => {
    fill(tabs, ...(['level', 'expo'] as const).map((k) => h('button', { type: 'button', class: cur === k ? 'on' : '', onclick: () => ((cur = k), void draw()) }, k === 'level' ? 'LEVEL CLEAR!' : '가위, 바위, 보')));
    const c = await composePhoto(still, cur, app.store.pass?.nickname ?? '', at);
    blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
    if (!blob) return;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(blob);
    out.src = url;
  };
  const save = async () => {
    if (!blob) return;
    const name = `level-clear-${Date.now()}.png`;
    const file = new File([blob], name, { type: 'image/png' });
    // 휴대폰은 공유 창에서 사진첩에 바로 저장
    if (navigator.maxTouchPoints && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    const a = h('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    app.toast('사진을 저장했어요.');
  };
  const wait = h('p', { class: 'photo-wait' }, '사진을 만들고 있어요…');
  out.addEventListener('load', () => wait.remove());
  s.body.append(tabs, wait, out, btn('저장하기', () => void save(), 'main wide'), h('p', { class: 'dim' }, '저장이 안 되면 사진을 길게 눌러 저장하세요.'));
  void draw();
}
