/** 로컬 점검용: 실제 참가자처럼 접속해 메시지·질문·방명록을 남깁니다. 행사 서버에서는 실행하지 마세요. */
import { Bot, sleep } from './lib';
const URL = process.env.URL ?? 'http://localhost:3000';
if (!/localhost|127\.0\.0\.1/.test(URL)) throw new Error('로컬 서버에서만 실행할 수 있어요.');
const W = ['선배님 졸업 축하드려요! 늘 응원할게요.', '과제 같이 밤새던 날들 잊지 못할 거예요. 어디서든 빛나실 거라 믿어요!', '덕분에 전공이 좋아졌어요. 감사합니다.', '졸업전시 정말 멋있었어요. 작품 하나하나에서 얼마나 고민하셨는지 느껴졌고, 저도 내년에 그런 작업을 하고 싶다고 생각했습니다. 앞으로의 길도 늘 응원하겠습니다!', '밥 사주셔서 감사했습니다ㅎㅎ', '새로운 스테이지에서도 클리어하세요!', '선배님들과 함께한 한 학기가 정말 즐거웠어요.', '졸업해도 자주 놀러 와주세요!'];
const bots: Bot[] = [];
for (let i = 0; i < 16; i++) {
  const b = new Bot(40 + i, ['하늘', '도윤', '서아', '지호', '유나', '민재', '소율', '이안'][i % 8] + (i > 7 ? '2' : ''), ((i % 4) + 1) as 1, `demo-uid-${i}-0000-0000`, URL);
  const r = await b.join();
  if (!r.ok) console.log(r.reason);
  bots.push(b);
}
for (const [i, b] of bots.entries()) {
  console.log(i, JSON.stringify(await b.lv({ op: 'wish', text: W[i % 8], anon: i % 5 === 0 })));
  if (i < 5) await b.lv({ op: 'ask', text: ['졸업작품 주제는 어떻게 정하셨어요?', '포트폴리오는 언제부터 준비하셨나요?', '가장 좋았던 수업이 궁금해요', '휴학 추천하시나요?', '팀플 잘하는 법 알려주세요!'][i], anon: i % 2 === 0 });
  await b.lv({ op: 'workNote', id: [1, 2, 3, 4, 5, 6, 7][i % 7], kind: i % 2 ? 'talk' : 'cheer', text: ['색감이 너무 예뻐요!', '직접 체험해보고 싶어요', '아이디어가 정말 좋아요'][i % 3], anon: false });
  if (i < 4) await b.lv({ op: 'vrJoin', game: 'beat' });
  await sleep(60);
}
console.log('완료');
setInterval(() => {}, 1000);
