<script setup lang="ts">
import { showToast } from 'vant';
import { ref } from 'vue';
import { getConnection, setConnection } from '../api';
import { go } from '../router';
import { load, store } from '../store';

const saved = getConnection();
const url = ref(saved?.url ?? '');
const token = ref(saved?.token ?? '');

async function submit() {
  if (!url.value.startsWith('https://') || !token.value) return showToast('주소와 토큰을 확인해 주세요');
  setConnection({ url: url.value.trim(), token: token.value.trim() });
  await load();
  if (store.error) return showToast(`연결 실패: ${store.error}`);
  showToast('연결했어요');
  go('home');
}
</script>

<template>
  <div class="setup">
    <h2>yark 연결</h2>
    <p>Apps Script 웹앱 주소와 API 토큰을 입력하세요. 이 기기에만 저장됩니다.</p>
    <van-cell-group inset>
      <van-field v-model="url" label="웹앱 주소" placeholder="https://script.google.com/macros/s/…/exec" />
      <van-field v-model="token" label="토큰" type="password" />
    </van-cell-group>
    <div class="actions"><van-button block type="primary" :loading="store.loading" @click="submit">연결</van-button></div>
  </div>
</template>

<style scoped>
.setup { padding: 24px 0; }
h2, p { padding: 0 16px; }
p { color: var(--van-text-color-2); font-size: 14px; }
.actions { padding: 16px; }
</style>
