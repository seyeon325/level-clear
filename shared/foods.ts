/** 겨울 푸드코트 메뉴 (클라이언트·서버 공용) */
import type { FoodId, Grade } from './protocol';
import { gradeText } from './social';

export type FoodReaction = 'happy' | 'hot' | 'heart' | 'star' | 'yum';

export interface FoodDef {
  id: FoodId;
  name: string;
  price: number;
  desc: string;
  reaction: FoodReaction;
  /** 김이 모락모락 */
  warm: boolean;
  /** 먹은 뒤 말풍선 */
  line: string;
}

export const FOODS: FoodDef[] = [
  { id: 'cocoa', name: '따뜻한 코코아', price: 2, desc: '마시멜로 두 개 동동', reaction: 'happy', warm: true, line: '몸이 녹는다~' },
  { id: 'sumung', name: '수뭉이빵', price: 3, desc: '마을 명물! 한 입에 마음이 몽글몽글', reaction: 'heart', warm: true, line: '수뭉이 최고♥' },
  { id: 'bungeo', name: '붕어빵', price: 2, desc: '팥이 꼬리까지 가득', reaction: 'yum', warm: true, line: '따끈따끈~' },
  { id: 'sweetpotato', name: '군고구마', price: 2, desc: '반으로 가르면 노란 속살', reaction: 'hot', warm: true, line: '앗 뜨거!' },
  { id: 'eomuk', name: '어묵', price: 2, desc: '국물까지 한 컵', reaction: 'hot', warm: true, line: '국물이 끝내줘요' },
  { id: 'cookie', name: '크리스마스 쿠키', price: 3, desc: '아이싱 올린 진저브레드', reaction: 'star', warm: false, line: '바삭!' },
  { id: 'cake', name: '딸기 케이크', price: 4, desc: '종강 기념 한 조각', reaction: 'star', warm: false, line: '종강 축하해!' },
  { id: 'tangerine', name: '귤', price: 1, desc: '까먹다 보면 손이 노래져요', reaction: 'happy', warm: false, line: '새콤달콤' },
  { id: 'ramen', name: '라면', price: 3, desc: '밤샘 작업의 친구', reaction: 'yum', warm: true, line: '후루룩!' },
];

export function foodDef(id: FoodId | null | undefined): FoodDef | null {
  return FOODS.find((f) => f.id === id) ?? null;
}

/** 학년 표시 ('기타' 는 직접 입력한 소속이 있으면 그 글자) */
export function gradeLabel(g: Grade | number | undefined, text?: string | null): string {
  return gradeText(g, text);
}
