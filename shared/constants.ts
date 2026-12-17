/** 클라이언트·서버 공용 상수. 값을 바꾸면 양쪽에 동시에 반영됩니다. */
export const TILE = 16;
export const MAP_COLS = 72;
export const MAP_ROWS = 46;
export const WORLD_W = MAP_COLS * TILE; // 1152px
export const WORLD_H = MAP_ROWS * TILE; // 736px

/** 서버가 위치를 브로드캐스트하는 주기 */
export const TICK_HZ = 20;
/** 클라이언트가 자기 위치를 보내는 주기 */
export const SEND_HZ = 20;
/** 원격 캐릭터 보간 지연의 최소·최대. 네트워크가 흔들리는 만큼만 늘어남 */
export const INTERP_MIN_MS = 100;
export const INTERP_MAX_MS = 320;

/** 캐릭터 이동 속도 (px/s) */
export const MOVE_SPEED = 92;
/** 발 충돌 박스 (캐릭터 좌표 = 발 중앙 아래) */
export const FOOT_W = 10;
export const FOOT_H = 6;
/** 충돌 격자 해상도 */
export const COLLISION_CELL = 8;

export const NICK_MIN = 1;
export const NICK_MAX = 10;

/** 캐릭터 종류 수 */
export const LOOK_COUNT = 24;

/** 얼음 위 최고 속도 배율 (서버 허용치 1.6배 안쪽) */
export const ICE_SPEED = 1.4;
/** 음식을 먹는 데 걸리는 시간 */
export const EAT_MS = 2200;
/** 상호작용 버튼이 나타나는 거리 (px) */
export const INTERACT_RANGE = 40;
/** 게시판 쪽지 최대 글자 수 */
export const NOTE_MAX = 100;
/** 댓글 최대 글자 수 */
export const COMMENT_MAX = 60;
/** 채팅 최대 글자 수 */
export const CHAT_MAX = 80;
/** 학년 '기타' 직접 입력 최대 글자 수 */
export const GRADE_TEXT_MAX = 6;
/** 모닥불 대화 반경 (px) */
export const CAMPFIRE_R = 72;
/** 좌석에 앉을 수 있는 거리 (px) */
export const SEAT_RANGE = 30;
