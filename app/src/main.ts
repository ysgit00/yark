import { createApp } from 'vue';
import Vant from 'vant';
import 'vant/lib/index.css';
import App from './App.vue';

createApp(App).use(Vant).mount('#app');

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('sw.js'); // 페이지 기준 상대 경로
