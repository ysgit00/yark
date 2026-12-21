<script setup lang="ts">
import { closeOnBack } from '../../../core/backLayer';
import { editing, submitEditing } from '../editor';
import TxForm from './TxForm.vue';

// 모바일 뒤로 가기 = 입력 창 닫기
closeOnBack(() => editing.value !== null, () => (editing.value = null));
</script>

<template>
  <van-popup :show="editing !== null" position="bottom" round @click-overlay="editing = null">
    <TxForm
      v-if="editing"
      :key="JSON.stringify(editing.draft) + (editing.id ?? '')"
      :draft="editing.draft"
      :title="editing.title"
      :tx-id="editing.id"
      :focus-split="editing.focusSplit"
      @save="submitEditing"
      @cancel="editing = null"
    />
  </van-popup>
</template>
