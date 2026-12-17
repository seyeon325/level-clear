import './styles/fonts.css';
import './styles/ui.css';
import './styles/games.css';
import './styles/show.css';
import { loadExpoImages } from './game/art/props';
import { h, logo } from './ui/dom';

const root = document.getElementById('app')!;
const path = location.pathname.replace(/\/+$/, '');

/** 글꼴·전시 로고는 도트 그림을 구울 때 필요해서 먼저 불러옴 */
async function preload() {
  const wait = <T>(p: Promise<T>, ms: number) => Promise.race([p.catch(() => undefined), new Promise((r) => setTimeout(r, ms))]);
  await Promise.all([
    wait(Promise.all([document.fonts.load('12px Galmuri11', '가A'), document.fonts.load('12px "Galmuri11 Bold"', '가A'), document.fonts.load('600 14px "Pretendard Variable"', '가')]), 3500),
    wait(loadExpoImages(), 3500),
  ]);
}

async function main() {
  const splash = h('div', { class: 'splash' }, logo(2), h('p', { class: 'px' }, '불러오는 중…'));
  root.append(splash);
  await preload();
  if (path === '/admin') return (await import('./admin')).runAdmin(root, splash);
  if (path === '/screen') return (await import('./screen')).runScreen(root, splash);
  return (await import('./player')).runPlayer(root, splash, path === '/lite');
}

main().catch((e) => {
  console.error(e);
  root.append(h('div', { class: 'splash', style: 'z-index:99' }, h('strong', { class: 'sheet-title' }, '문제가 생겼어요'), h('p', { class: 'dim' }, '새로고침하면 대부분 해결돼요.'), h('button', { type: 'button', class: 'btn main', onclick: () => location.reload() }, '새로고침'), h('a', { class: 'btn ghost', href: '/lite' }, '간편 모드로 들어가기')));
});
