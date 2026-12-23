<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { getConnection } from './core/api';
import { back, go, route } from './core/router';
import { load, rows, store } from './core/store';
import Settings from './core/views/Settings.vue';
import Setup from './core/views/Setup.vue';
import InputBar from './modules/money/components/InputBar.vue';
import PixelIcon from './core/pixel/PixelIcon.vue';
import TxEditor from './modules/money/components/TxEditor.vue';
import Assets from './modules/money/views/Assets.vue';
import History from './modules/money/views/History.vue';
import Import from './modules/money/views/Import.vue';
import Opening from './modules/money/views/Opening.vue';
import Welcome from './modules/money/views/Welcome.vue';
import Home from './Home.vue';
import Summary from './modules/money/views/Home.vue';
import Stats from './modules/money/views/Stats.vue';
import BookDetail from './modules/books/views/BookDetail.vue';
import BookForm from './modules/books/views/BookForm.vue';
import Shelf from './modules/books/views/Shelf.vue';
import { searching } from './modules/money/useMoney';

/** 가계부 탭 */
const TABS = [
  { name: 'money', icon: 'planet', label: '요약', view: Summary },
  { name: 'history', icon: 'history', label: '내역', view: History },
  { name: 'stats', icon: 'stats', label: '통계', view: Stats },
  { name: 'assets', icon: 'assets', label: '자산', view: Assets },
];

const TITLES: Record<string, string> = { settings: '설정', import: '내역 가져오기', opening: '개시 잔액', welcome: '시작하기', books: '책장' };

/** #/books, #/books/new, #/books/<id>, #/books/<id>/edit */
const bookView = computed(() => (!route.value[1] ? Shelf : route.value[1] === 'new' || route.value[2] === 'edit' ? BookForm : BookDetail));

/** 서버를 읽었는데 계좌가 하나도 없으면(보관한 것 포함) 첫 실행 안내. 연결 화면은 그대로 둔다 */
const firstRun = computed(() => store.loaded && rows('accounts').length === 0 && route.value[0] !== 'setup');
const page = computed(() => (!getConnection() ? 'setup' : firstRun.value ? 'welcome' : route.value[0]));
const tab = computed(() => TABS.find((t) => t.name === page.value));
/** 기능의 첫 화면(가계부 탭, 책장): 왼쪽 위가 뒤로 가기 대신 홈 버튼 */
const isTop = computed(() => !!tab.value || (page.value === 'books' && !route.value[1]));
const hasBack = computed(() => !isTop.value && !['home', 'setup', 'welcome'].includes(page.value ?? ''));
const onLeft = () => (isTop.value ? go('home') : hasBack.value && back());
const showInput = computed(() => page.value === 'home' || page.value === 'money' || (page.value === 'history' && !searching.value));

onMounted(() => {
  if (getConnection()) load();
});
</script>

<template>
  <!-- 홈은 빈 띠(창이 곧 제목), 가계부 탭은 아래 탭바가 어디인지 보여 주므로 행성 표시만. 나머지는 글 제목 -->
  <van-nav-bar
    :title="tab || page === 'home' ? '' : (TITLES[page ?? ''] ?? 'yark')"
    :left-arrow="hasBack"
    fixed
    placeholder
    :z-index="20"
    @click-left="onLeft"
  >
    <template v-if="isTop" #left><button class="icon-btn left" type="button" aria-label="홈"><PixelIcon name="home" :size="20" /></button></template>
    <template v-if="tab && tab.name !== 'money'" #title><PixelIcon name="planet" :size="32" class="brand" /></template>
    <template #right>
      <span v-if="store.loading" class="loading-bar" role="status" aria-label="불러오는 중" />
      <button v-else-if="isTop || page === 'home'" class="icon-btn" type="button" aria-label="설정" @click="go('settings')"><PixelIcon name="settings" :size="24" /></button>
    </template>
  </van-nav-bar>

  <main :class="{ 'with-input': showInput }">
    <div v-if="store.loading && !Object.keys(store.tables).length" class="loading win">
      <div class="win__bar">loading.exe</div>
      <div class="loading__body">불러오는 중…<span class="loading-bar" /></div>
    </div>
    <Home v-else-if="page === 'home'" />
    <component :is="tab.view" v-else-if="tab" />
    <Settings v-else-if="page === 'settings'" />
    <Import v-else-if="page === 'import'" />
    <Welcome v-else-if="page === 'welcome'" />
    <Opening v-else-if="page === 'opening'" />
    <component :is="bookView" v-else-if="page === 'books'" :key="route.join('/')" />
    <Setup v-else />
  </main>

  <InputBar v-if="showInput" :low="!tab" />
  <TxEditor />

  <van-tabbar v-if="tab" :model-value="tab.name" fixed placeholder :z-index="20" safe-area-inset-bottom @change="(name: string | number) => go(String(name))">
    <van-tabbar-item v-for="t in TABS" :key="t.name" :name="t.name">
      {{ t.label }}
      <template #icon><PixelIcon :name="t.icon" /></template>
    </van-tabbar-item>
  </van-tabbar>
</template>

<style>
.brand { display: inline-block; vertical-align: middle; }
.icon-btn { display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin-right: -12px; padding: 0; border: 0; background: none; color: var(--ink); }
/* 왼쪽은 바 안쪽 여백만큼만 당긴다 */
.icon-btn.left { margin: 0 0 0 -12px; }
.loading { margin: 24px 16px; }
.loading__body { padding: 18px 14px; display: flex; flex-direction: column; gap: 8px; font-size: 13px; }
/* ▓▓▓░░ 진행 막대: 칸이 하나씩 차오른다 */
.loading-bar::after { content: '▓░░░░'; color: #8a5cf6; letter-spacing: 2px; animation: fill 1.5s steps(1) infinite; }
@keyframes fill {
  0% { content: '▓░░░░'; } 20% { content: '▓▓░░░'; } 40% { content: '▓▓▓░░'; } 60% { content: '▓▓▓▓░'; } 80% { content: '▓▓▓▓▓'; }
}
@media (prefers-reduced-motion: reduce) { .loading-bar::after { animation: none; content: '▓▓▓░░'; } }
main { padding-bottom: 16px; }
main.with-input { padding-bottom: 72px; }
</style>
