// 모바일 뒤로 가기로 창 닫기.
// 창이 열리면 같은 주소로 기록을 하나 쌓고(깊이 yarkDepth), 뒤로 가기로 그 깊이보다 아래로 내려가면 그 창만 닫는다.
// 저장·취소처럼 다른 방법으로 닫히면 쌓았던 기록을 되돌려서 뒤로 가기가 한 번 헛돌지 않게 한다.
// 기록 조작(push·back)은 차례대로 한다: 창을 닫자마자 다른 창(확인 창 등)이 열려도 엉키지 않게.
import { closeDialog, showConfirmDialog, type DialogOptions } from 'vant';
import { onScopeDispose, watch } from 'vue';

let queue: Promise<void> = Promise.resolve();
const depthNow = () => Number((history.state as { yarkDepth?: number } | null)?.yarkDepth ?? 0);

function waitPop() {
  return new Promise<void>((resolve) => {
    const done = () => {
      window.removeEventListener('popstate', done);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, 800);
    window.addEventListener('popstate', done);
  });
}

/** 창 하나를 기록에 올린다. close: 뒤로 가기로 닫힐 때. 반환: 다른 방법으로 닫혔을 때 부를 함수 */
export function openLayer(close: () => void) {
  let depth = 0;
  let state: 'opening' | 'open' | 'closed' = 'opening';
  const onPop = () => {
    if (state !== 'open' || depthNow() >= depth) return;
    state = 'closed';
    window.removeEventListener('popstate', onPop);
    close();
  };
  queue = queue.then(() => {
    if (state === 'closed') return;
    depth = depthNow() + 1;
    history.pushState({ ...(history.state ?? {}), yarkDepth: depth }, '');
    state = 'open';
    window.addEventListener('popstate', onPop);
  });
  return {
    /** 저장·취소로 닫힘: 쌓은 기록을 되돌린다 */
    release() {
      const was = state;
      state = 'closed';
      if (was !== 'open') return;
      window.removeEventListener('popstate', onPop);
      queue = queue.then(() => {
        const popped = waitPop();
        history.back();
        return popped;
      });
    },
    /** 화면이 바뀌어 사라짐: 기록은 두고 듣기만 멈춘다 */
    drop() {
      state = 'closed';
      window.removeEventListener('popstate', onPop);
    },
  };
}

/** isOpen이 참인 동안 뒤로 가기 = close */
export function closeOnBack(isOpen: () => boolean, close: () => void) {
  let layer: ReturnType<typeof openLayer> | null = null;
  watch(
    isOpen,
    (open) => {
      if (open && !layer) {
        layer = openLayer(() => {
          layer = null;
          close();
        });
      } else if (!open && layer) {
        layer.release();
        layer = null;
      }
    },
    { flush: 'sync' },
  );
  onScopeDispose(() => layer?.drop());
}

/** 확인 창 (뒤로 가기 = 취소). 확인이면 true */
export async function confirmDialog(options: DialogOptions): Promise<boolean> {
  let byBack = false;
  const layer = openLayer(() => {
    byBack = true;
    // 취소 버튼을 누른 것처럼 닫아야 기다리던 결과가 '취소'로 끝난다
    const cancel = document.querySelector<HTMLElement>('.van-dialog__cancel');
    if (cancel) cancel.click();
    else closeDialog();
  });
  const ok = await showConfirmDialog({ closeOnPopstate: false, ...options }).then(() => true, () => false);
  if (!byBack) layer.release();
  return ok;
}
