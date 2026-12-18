// 해시 라우터: #/home, #/settings/accounts/<id> — Android 뒤로 가기가 그대로 동작한다

import { ref } from 'vue';

const parse = () => (location.hash.replace(/^#\/?/, '') || 'home').split('/');

export const route = ref<string[]>(parse());
window.addEventListener('hashchange', () => (route.value = parse()));

export const go = (path: string) => (location.hash = '#/' + path);
export const back = () => history.back();
