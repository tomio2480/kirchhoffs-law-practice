// 入力の誤りを画面へ出す時機を決める．
// 入力の途中（欄を消した直後や，数を打ち終える前）では出さない．
// 欄を離れたとき，または入力が止まってしばらくしたときに出す．誤りが消えたときは，すぐに消す．

const TYPING_PAUSE_MS = 800;

// show(problems) は，誤りの並びを画面へ反映する関数．空の並びは「誤りなし」を表す．
export function createProblemReporter(form, show) {
  let timer = 0;
  let pending = null;

  function flush() {
    clearTimeout(timer);
    if (pending !== null) {
      const problems = pending;
      pending = null;
      show(problems);
    }
  }

  form.addEventListener('focusout', flush);

  return {
    report(problems) {
      clearTimeout(timer);
      pending = null;
      const active = document.activeElement;
      const typing = problems.length > 0 && form.contains(active) && active.matches('input[type="text"]');
      if (!typing) {
        show(problems);
        return;
      }
      pending = problems;
      timer = setTimeout(flush, TYPING_PAUSE_MS);
    },
  };
}

// おまかせで入れ替える前の設定を 1 つだけ覚え，「元に戻す」のボタンで戻せるようにする．
// ボタンは戻せる設定があるときだけ出す．
export function createUndo(button, fallbackFocus) {
  let saved = null;

  function hide() {
    // 隠すボタンにフォーカスがあると行き場を失うため，先に隣のボタンへ移す．
    if (document.activeElement === button) {
      fallbackFocus.focus();
    }
    button.hidden = true;
  }

  return {
    offer(state) {
      saved = state;
      button.hidden = false;
    },
    clear() {
      saved = null;
      hide();
    },
    take() {
      const state = saved;
      saved = null;
      hide();
      return state;
    },
  };
}
