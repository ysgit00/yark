import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  // 상대 경로: GitHub Pages 하위 경로(/yark/)든 루트 도메인이든 그대로 동작 (라우팅은 해시라 문제없음)
  base: './',
  server: { host: true },
});
