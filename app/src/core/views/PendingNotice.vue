<script setup lang="ts">
// 서버에 못 보낸 저장이 있으면 알리고, 누르면 다시 보낸다
import { retryPending, store } from '../store';
</script>

<template>
  <van-notice-bar v-if="store.pending.length" mode="link" color="#d93026" background="#fdecea" @click="retryPending">
    저장 실패 {{ store.pending.length }}건 · 눌러서 재시도
  </van-notice-bar>
</template>
