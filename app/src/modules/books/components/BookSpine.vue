<script setup lang="ts">
// 책등. 예스24 책등이 있으면 도트로 줄여 쓰고, 없으면 그린다(쪽수만큼 두껍고 제목은 세로로)
import { computed, ref, watch } from 'vue';
import { spineOf, spineWidth } from '../domain/shelf';
import type { Book } from '../domain/types';
import { spineImage, type SpineImage } from '../yes24';

/** original: 도트로 바꾸지 않은 이미지 */
const props = defineProps<{ book: Book; original?: boolean }>();
const color = computed(() => spineOf(props.book));
const image = ref<SpineImage | null>(null);
watch(
  () => [props.book.itemId, props.book.pages] as const,
  async ([id, pages], _old, onCleanup) => {
    let stale = false;
    onCleanup(() => (stale = true));
    image.value = null;
    const found = id ? await spineImage(id, pages) : null;
    if (!stale) image.value = found;
  },
  { immediate: true },
);
const width = computed(() => (image.value ? Math.round(image.value.ratio * 120) * 1.5 : spineWidth(props.book.pages)) + 3);
/** 세로쓰기에서 영문·숫자는 눕는다. 'Y의 비극'처럼 한 글자만 있으면 세운다 (홀수 번째 조각). '13.67'처럼 이어지면 눕힌다 */
const titleParts = computed(() => props.book.title.split(/(?<![A-Za-z0-9.])([A-Za-z0-9])(?![A-Za-z0-9.])/));
</script>

<template>
  <button
    type="button" class="spine" :class="{ drawn: !image }" :aria-label="book.title"
    :style="{ width: `${width}px`, '--body': color.body, '--band': color.band, color: color.ink }"
  >
    <img v-if="image" :src="original ? image.original : image.pixel" :class="{ pixel: !original }" alt="" />
    <span v-else class="spine__title"><template v-for="(part, i) in titleParts" :key="i"><span v-if="i % 2" class="upright">{{ part }}</span><template v-else>{{ part }}</template></template></span>
  </button>
</template>

<style scoped>
/* 외곽선은 책등 바깥 1도트(1.5px). 옆 책과는 선을 겹치고, 위쪽 모서리를 한 도트 깎는다 */
.spine {
  flex: none; height: 183px; margin: 0 0 0 -1.5px; padding: 0; border: 1.5px solid var(--ink); box-sizing: border-box;
  display: flex; justify-content: center; font: inherit; font-size: 11px; line-height: 1.1; overflow: hidden; cursor: pointer; background: #fff;
  clip-path: polygon(1.5px 0, calc(100% - 1.5px) 0, calc(100% - 1.5px) 1.5px, 100% 1.5px, 100% 100%, 0 100%, 0 1.5px, 1.5px 1.5px);
}
.spine.drawn {
  padding: 20px 0;
  background: linear-gradient(var(--band), var(--band)) 0 9px / 100% 4.5px no-repeat, linear-gradient(var(--band), var(--band)) 0 calc(100% - 9px) / 100% 4.5px no-repeat, var(--body);
}
.spine img { display: block; width: 100%; height: 100%; }
.pixel { image-rendering: pixelated; }
.spine__title { writing-mode: vertical-rl; max-height: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; letter-spacing: 1px; }
.upright { text-orientation: upright; }
.spine:active { filter: brightness(1.08); }
</style>
