// 오늘 날짜(Asia/Seoul, 'YYYY-MM-DD'). 모든 화면이 같은 값을 쓰도록 core에 둔다.
import { ref } from 'vue';

export function todayKST(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(now);
}

/** 날짜가 바뀌어도 화면이 따라가도록 1분마다 갱신 */
export const today = ref(todayKST());
setInterval(() => (today.value = todayKST()), 60_000);
