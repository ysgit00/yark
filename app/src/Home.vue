<script setup lang="ts">
// 홈(#/home): 기능마다 창 하나. 두 모듈을 함께 쓰므로 modules 밖에 둔다
import { go } from './core/router';
import VoyageWindow from './modules/books/components/VoyageWindow.vue';
import HomeHero from './modules/money/components/HomeHero.vue';
import PendingNotice from './core/views/PendingNotice.vue';
</script>

<template>
  <PendingNotice />
  <HomeHero link @open="go('money')" />
  <VoyageWindow link @open="go('books')" />
</template>
