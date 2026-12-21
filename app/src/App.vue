<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { getConnection } from './core/api';
import { back, go, route } from './core/router';
import { load, store } from './core/store';
import Settings from './core/views/Settings.vue';
import Setup from './core/views/Setup.vue';
import InputBar from './modules/money/components/InputBar.vue';
import TxEditor from './modules/money/components/TxEditor.vue';
import Assets from './modules/money/views/Assets.vue';
import History from './modules/money/views/History.vue';
import Import from './modules/money/views/Import.vue';
import Home from './modules/money/views/Home.vue';
import Stats from './modules/money/views/Stats.vue';

const TABS = [
  { name: 'home', label: '홈', icon: 'home-o', view: Home },
  { name: 'history', label: '내역', icon: 'orders-o', view: History },
  { name: 'stats', label: '통계', icon: 'chart-trending-o', view: Stats },
  { name: 'assets', label: '자산', icon: 'balance-o', view: Assets },
];

const TITLES: Record<string, string> = { settings: '설정', import: '내역 가져오기' };

const page = computed(() => (getConnection() ? route.value[0] : 'setup'));
const tab = computed(() => TABS.find((t) => t.name === page.value));
const showInput = computed(() => page.value === 'home' || page.value === 'history');

onMounted(() => {
  if (getConnection()) load();
});
</script>

<template>
  <van-nav-bar
    :title="tab?.label ?? TITLES[page ?? ''] ?? 'yark'"
    :left-arrow="!tab && page !== 'setup'"
    fixed
    placeholder
    @click-left="back"
  >
    <template #right>
      <van-loading v-if="store.loading" size="16" />
      <van-icon v-else-if="tab" name="setting-o" size="20" @click="go('settings')" />
    </template>
  </van-nav-bar>

  <main :class="{ 'with-input': showInput }">
    <component :is="tab.view" v-if="tab" />
    <Settings v-else-if="page === 'settings'" />
    <Import v-else-if="page === 'import'" />
    <Setup v-else />
  </main>

  <InputBar v-if="showInput" />
  <TxEditor />

  <van-tabbar v-if="tab" :model-value="tab.name" fixed placeholder safe-area-inset-bottom @change="(name: string | number) => go(String(name))">
    <van-tabbar-item v-for="t in TABS" :key="t.name" :name="t.name" :icon="t.icon">{{ t.label }}</van-tabbar-item>
  </van-tabbar>
</template>

<style>
body { margin: 0; background: #f7f8fa; font-family: system-ui, -apple-system, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif; }
main { padding-bottom: 16px; }
main.with-input { padding-bottom: 72px; }
</style>
