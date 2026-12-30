// コピーや保存の結果を，ボタンの隣の文で知らせる．
// 文を出す要素は role="status" を持ち，画面の表示と読み上げを兼ねる．

// できたことを知らせる文は，この時間のあとに消す．できなかったことを知らせる文は，
// 見逃すと原因に気づけないため，次の操作まで残す．
const DONE_MS = 5000;
const NBSP = '\u00a0';
const timers = new WeakMap();
let lastMessage = '';

export function report(button, ok, message) {
  const tip = button.closest('.actions')?.querySelector('.tip');
  if (!tip) {
    return;
  }
  clearTimeout(timers.get(tip));
  // VoiceOver は直前と同じ文を読み上げないため，繰り返すときは見えない空白を足して別の文にする．
  const text = message === lastMessage ? `${message}${NBSP}` : message;
  lastMessage = text;
  tip.textContent = '';
  tip.dataset.state = ok ? 'done' : 'failed';
  requestAnimationFrame(() => {
    tip.textContent = text;
  });
  if (!ok) {
    return;
  }
  timers.set(
    tip,
    setTimeout(() => {
      tip.textContent = '';
      delete tip.dataset.state;
    }, DONE_MS),
  );
}

// data-copy 属性を持つボタンへ，文字列のコピーを結び付ける．
// sources は「data-copy の値 → コピーする文字列を返す関数」の対応．
export function bindCopyButtons(root, sources) {
  root.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-copy]');
    if (!button || !root.contains(button)) {
      return;
    }
    const text = sources[button.dataset.copy]?.() ?? '';
    if (text === '') {
      report(button, false, 'コピーできる内容がありません');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      report(button, true, 'コピーしました');
    } catch {
      report(button, false, 'コピーできませんでした');
    }
  });
}
