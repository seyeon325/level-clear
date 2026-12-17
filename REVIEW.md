# 외부 점검 요청서

ChatGPT 같은 다른 AI나 개발자에게 이 저장소 점검을 맡길 때 쓰는 문서입니다.

## 붙여넣을 글

> 아래 공개 저장소를 읽고 점검해줘. 오늘 17:00 행사에서 50~60명이 각자 휴대폰으로 동시에 접속하는 실시간 멀티플레이 웹 게임이야.
>
> https://github.com/seyeon325/level-clear
>
> 먼저 README.md와 REVIEW.md를 읽고, 이어서 server/index.ts, server/Rooms.ts, server/LevelStore.ts, shared/level.ts, client/src/state/WorldStore.ts, client/src/games/ArenaView.ts를 봐줘.
>
> 1. 행사가 멈출 수 있는 문제 (서버 종료, 기록 유실, 다시 접속 실패)
> 2. 추첨 자격·코인·당첨을 참가자가 조작할 수 있는지
> 3. 숨은 사람 위치, 마피아 역할, 라이어 제시어가 다른 사람에게 새는지
> 4. 휴대폰에서 움직임이 끊길 만한 부분
> 5. 처음 온 사람이 3분 안에 게임을 시작할 수 있는지
>
> 파일과 줄 번호, 다시 만드는 방법, 심각도(행사 전 필수 / 있으면 좋음)를 표로 적어줘. 실제로 읽은 코드만 근거로 쓰고, 못 연 파일은 못 열었다고 말해줘. 행사 당일이라 큰 구조 변경은 제안하지 마.

저장소 링크를 못 여는 경우에는 코드 ZIP을 첨부하고 첫 줄을 ‘첨부한 ZIP을 읽고 점검해줘’로 바꾸면 됩니다.

## 점검자가 알아둘 것

| 항목 | 위치 |
|---|---|
| 판정·점수·추첨은 모두 서버 | `server/` |
| 게임별 규칙 | `server/games/` |
| 추첨·엔딩 | `server/Show.ts` |
| 움직임 보간 | `client/src/state/WorldStore.ts` |
| 자동 시험 | `npm run selftest` |
| 부하 시험 | `npm run bots -- --n 60 --url http://localhost:3000 --sec 60` |

- `package.json`의 `level-dev`는 개발용 비밀번호입니다. 행사 서버는 환경변수로 따로 정합니다.
- 일부러 정한 규칙: 봇이 낀 판은 포인트 없음, 작품 방명록도 교류 활동으로 인정, 가위바위보는 5번 연속 비기면 손 하나를 뺌.

## 아직 확인하지 못한 것

- 실제 아이폰·안드로이드 기기
- 행사장 Wi-Fi와 Render 서버에서의 동시 접속
- 실제 사람 여러 명이 함께 한 게임의 재미와 난이도
