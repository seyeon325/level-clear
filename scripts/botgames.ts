/** 사람 1명 + 연습 봇으로 모든 게임이 끝까지 도는지 (서버를 따로 켠 뒤: URL=... npx tsx scripts/botgames.ts) */
import { GAMES } from '../shared/level';
import { Bot, sleep } from './lib';

let bad = 0;
await Promise.all(
  GAMES.map(async (g, i) => {
    const b = new Bot(60 + i, `연습${i}`, 1, `uid-botgame-${i}-0000`);
    const j = await b.join();
    if (!j.ok) throw new Error(j.reason);
    const p0 = b.pass.points;
    const r = await b.lv({ op: 'practice', game: g.id });
    if (!r.ok) {
      bad++;
      return console.log(`X ${g.name}: ${r.reason}`);
    }
    const t0 = Date.now();
    const lim = g.healing ? 20_000 : 330_000;
    while (Date.now() - t0 < lim && b.room?.phase !== 'result') await sleep(200);
    const v = b.view as Record<string, unknown> | null;
    if (g.healing) {
      const w = Object.entries((v?.work ?? {}) as Record<string, number>);
      const live = b.deltas.filter((d) => 'by' in d && (d as { by: number }).by < 0).length;
      const ok = live > 5;
      if (!ok) bad++;
      console.log(`${ok ? 'O' : 'X'} ${g.name}: 봇 작업 ${live}회 (${w.length}명)`);
    } else {
      const ok = b.room?.phase === 'result' && b.pass.points === p0;
      if (!ok) bad++;
      console.log(`${ok ? 'O' : 'X'} ${g.name}: ${Math.round((Date.now() - t0) / 1000)}초 · ${b.room?.result?.title} · ${b.room?.result?.sub}`);
    }
    await b.lv({ op: 'leave' });
    b.close();
  }),
);
console.log(bad ? `실패 ${bad}` : '모두 정상');
process.exit(bad ? 1 : 0);
