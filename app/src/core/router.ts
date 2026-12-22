// 해시 라우터: #/home, #/settings/accounts/<id> — Android 뒤로 가기가 그대로 동작한다

import { ref } from 'vue';

// '?' 뒤(연결 링크의 c= 등)는 경로가 아니라 hashParams()로 읽는다
const parse = () => (location.hash.replace(/^#\/?/, '').split('?')[0] || 'home').split('/');

export const route = ref<string[]>(parse());
window.addEventListener('hashchange', () => (route.value = parse()));

export const go = (path: string) => (location.hash = '#/' + path);
export const back = () => history.back();
export const hashParams = () => new URLSearchParams(location.hash.split('?')[1] ?? '');
/** 기록에 남기지 않고 이동 (토큰이 든 연결 링크 주소를 뒤로 가기 기록에서 지운다) */
export const replace = (path: string) => location.replace('#/' + path);
