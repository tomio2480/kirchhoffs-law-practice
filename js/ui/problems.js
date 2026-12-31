// 入力の誤りを画面へ出す時機を決める．
// 入力の途中（欄を消した直後や，数を打ち終える前）では出さない．
// 欄を離れたとき，または入力が止まってしばらくしたときに出す．誤りが消えたときは，すぐに消す．

const TYPING_PAUSE_MS = 800;

// すでに出している誤りのうち，いまも残っているものを返す．誤りは文で見分ける．
export function remainingProblems(problems, shown) {
  const shownMessages = new Set(shown.map((item) => item.message));
  return problems.filter((item) => shownMessages.has(item.message));
}

// show(problems) は，誤りの並びを画面へ反映する関数．空の並びは「誤りなし」を表す．
export function createProblemReporter(form, show) {
  let timer = 0;
  let pending = null;
  let shown = [];
  let pointerDown = false;
  let blocked = false;

  function display(problems) {
    shown = problems;
    show(problems);
  }

  // 保留している誤りを出す．ただし，押している間は出さない．
  // 誤りの文を足すと下の内容が動く．押した対象が指の下から外れ，その操作が失われる．
  function flush() {
    clearTimeout(timer);
    if (pending === null) {
      return;
    }
    if (pointerDown) {
      blocked = true;
      return;
    }
    const problems = pending;
    pending = null;
    display(problems);
  }

  function release() {
    pointerDown = false;
    if (blocked) {
      blocked = false;
      // 離した直後にクリックが処理される．その処理を待ってから出す．
      setTimeout(flush, 0);
    }
  }

  form.addEventListener('focusout', flush);
  document.addEventListener(
    'pointerdown',
    () => {
      pointerDown = true;
    },
    true,
  );
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);

  return {
    report(problems) {
      clearTimeout(timer);
      pending = null;
      blocked = false;
      const active = document.activeElement;
      const typing = problems.length > 0 && form.contains(active) && active.matches('input[type="text"]');
      if (!typing) {
        display(problems);
        return;
      }
      // 入力の途中では，新しい誤りを足さない．出している誤りのうち，直ったものだけを消す．
      const kept = remainingProblems(problems, shown);
      if (kept.length !== shown.length) {
        display(kept);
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
