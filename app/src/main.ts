import { createApp } from 'vue';
import Vant, { Locale } from 'vant';
import koKR from 'vant/es/locale/lang/ko-KR';
import 'vant/lib/index.css';
import './core/theme.css';
import App from './App.vue';

Locale.use('ko-KR', koKR); // 기본값은 중국어 (확인/취소 버튼 등)

createApp(App).use(Vant).mount('#app');

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('sw.js'); // 페이지 기준 상대 경로
