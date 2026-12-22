<script setup lang="ts">
// 연결: 웹앱 주소만 넣으면 서버를 설치하고 토큰을 받는다(init). 연결 링크(#/setup?c=…)로 열면 바로 연결.
// 이미 설치된 서버면 토큰을 직접 넣는다 (다른 기기의 연결 링크를 쓰는 편이 쉽다)
import { showToast } from 'vant';
import { onMounted, ref } from 'vue';
import { getConnection, initServer, NOT_AUTHORIZED, setConnection, type Connection } from '../api';
import { decodeConnection } from '../connectionCode';
import { hashParams, replace } from '../router';
import { load, store } from '../store';

const saved = getConnection();
const url = ref(saved?.url ?? '');
const token = ref('');
const needToken = ref(false);
const notAuthorized = ref(false);
const busy = ref(false);

async function connect(c: Connection) {
  setConnection(c);
  await load();
  if (store.error) return showToast(`연결 실패: ${store.error}`);
  showToast('연결했어요');
  replace('home'); // 첫 연결이면 홈 대신 첫 실행 안내가 뜬다
}

async function submit() {
  const u = url.value.trim();
  if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(u)) return showToast('…/exec로 끝나는 웹앱 주소를 넣어 주세요');
  if (needToken.value) {
    if (!token.value.trim()) return showToast('토큰을 넣어 주세요');
    return connect({ url: u, token: token.value.trim() });
  }
  // 이 기기에 같은 서버의 토큰이 이미 있으면 그대로 다시 연결
  if (saved?.url === u) return connect(saved);
  busy.value = true;
  notAuthorized.value = false;
  try {
    await connect({ url: u, token: await initServer(u) });
  } catch (e) {
    const msg = (e as Error).message;
    if (msg === 'already initialized') needToken.value = true;
    else if (msg === NOT_AUTHORIZED) notAuthorized.value = true;
    else showToast(`연결 실패: ${msg}`);
  } finally {
    busy.value = false;
  }
}

onMounted(() => {
  const code = hashParams().get('c');
  if (!code) return;
  const c = decodeConnection(code);
  if (!c) {
    replace('setup');
    return showToast('연결 링크가 올바르지 않아요');
  }
  url.value = c.url;
  connect(c);
});
</script>

<template>
  <div class="setup">
    <h2>yark 연결</h2>
    <p>Apps Script 웹앱 주소를 붙여넣으세요. 처음이면 서버가 자동으로 준비되고, 연결 정보는 이 기기에만 저장됩니다.</p>
    <van-cell-group inset>
      <van-field v-model="url" label="웹앱 주소" placeholder="https://script.google.com/macros/s/…/exec" type="url" />
      <van-field v-if="needToken" v-model="token" label="토큰" type="password" />
    </van-cell-group>

    <p v-if="needToken" class="note">
      이미 다른 기기에서 연결한 서버예요. 그 기기의 <b>설정 → 다른 기기 연결</b>로 링크를 보내 여는 게 가장 쉬워요.
      토큰을 잃어버렸다면 Apps Script 편집기에서 <code>setup</code>을 실행해 로그에서 확인하세요.
    </p>
    <p v-if="notAuthorized" class="note">
      서버가 아직 권한 승인 전이에요. 구글 계정으로 로그인한 브라우저에서
      <a :href="url.trim()" target="_blank" rel="noopener">웹앱 주소</a>를 열어 승인한 뒤 다시 연결하세요.
    </p>

    <div class="actions">
      <van-button block type="primary" :loading="busy || store.loading" @click="submit">연결</van-button>
      <van-button v-if="!needToken" block plain size="small" @click="needToken = true">토큰 직접 입력</van-button>
    </div>
  </div>
</template>

<style scoped>
.setup { padding: 24px 0; }
h2, p { padding: 0 16px; }
p { color: var(--van-text-color-2); font-size: 14px; }
.note { margin-top: 12px; line-height: 1.5; }
.actions { display: flex; flex-direction: column; gap: 8px; padding: 16px; }
</style>
