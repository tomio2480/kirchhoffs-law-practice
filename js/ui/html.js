// 画面の HTML を組み立てる小さな部品．
import { escapeXml } from '../core/expr.js';
import { UNITS } from '../core/units.js';

export function symbolHtml(symbol) {
  return `<span class="quantity-symbol"><i>${escapeXml(symbol.base)}</i><sub>${escapeXml(symbol.sub)}</sub></span>`;
}

export function optionsHtml(options, selected) {
  return options
    .map(
      ({ value, label }) =>
        `<option value="${escapeXml(value)}"${value === selected ? ' selected' : ''}>${escapeXml(label)}</option>`,
    )
    .join('');
}

export function unitOptionsHtml(kind, selected) {
  return optionsHtml(
    UNITS[kind].map((unit) => ({ value: unit.id, label: unit.label })),
    selected,
  );
}

// 設定の無いセルで，読み上げにだけ伝える語．抵抗の向きや，電流の「置く」の欄が当たる．
// セルを空のままにすると，スクリーンリーダー（NVDA）は列の見出しだけを読んで次へ進む．
// 欄が無いのか，読み上げが途切れたのかを聞き分けられないため，画面に出さない文字で伝える．
export const EMPTY_CELL_TEXT = '設定なし';

// 設定の表のセル．label は，狭い画面で見出しの語（.cell-label）を出して入力欄と結び付ける．
// 広い画面では列の見出しがあるため，語を隠す．読み上げる名前は，入力欄の aria-label が決める．
// 語は aria-hidden で読み上げから外す．狭い画面でも列の見出しは読まれるため，残すと同じ語が 2 回になる．
// このため，content に置く入力欄には aria-label が要る．
// check は，選択ボタンやチェックボックスの右へ語を置くセル．control は，入力欄を置くセル．
export function cellHtml(area, label, content, { check = false, control = true } = {}) {
  if (content === '') {
    return `<td role="cell" class="cell-${area}"><span class="visually-hidden">${EMPTY_CELL_TEXT}</span></td>`;
  }
  const caption = `<span class="cell-label" aria-hidden="true">${escapeXml(label)}</span>`;
  if (check) {
    return `<td role="cell" class="cell-${area}"><label class="cell-check">${content}${caption}</label></td>`;
  }
  const tag = control ? 'label' : 'span';
  return `<td role="cell" class="cell-${area}"><${tag} class="cell-field">${caption}${content}</${tag}></td>`;
}

// 自動で決まる値のセル．入力できる欄と見分けられるよう，入力欄の形にせず文字で示す．
// name を渡すと，あとから値を書き込む要素として data-auto-value で引ける．
export const AUTO_TEXT = '自動';

export function autoValueCellHtml(name = '') {
  const mark = name === '' ? '' : ` data-auto-value="${escapeXml(name)}"`;
  return cellHtml('value', '値', `<span class="auto-value"${mark}>${AUTO_TEXT}</span>`, { control: false });
}

// errors と warnings を通知の並びにする．色だけに頼らないよう，先頭に種別の語を置く．
export function noticesHtml({ errors = [], warnings = [] }) {
  const items = [
    ...errors.map((text) => ({ kind: 'error', text: `誤り：${text}` })),
    ...warnings.map((text) => ({ kind: 'warning', text: `注意：${text}` })),
  ];
  return items.map(({ kind, text }) => `<p class="notice notice-${kind}">${escapeXml(text)}</p>`).join('');
}

// 入力に誤りがある間，出力の欄へ出す文．図・問題文・解答が古い内容であることを知らせる．
export const STALE_TEXT = '設定に誤りがあるため，直前の図・問題文・解答を表示しています．';

// 誤りの文を，設定の表の下へ反映する．problems が空のときは，出ていた誤りの文だけを消す．
// 誤りが出ていなければ何もしない．注意の文を書き直して，読み上げを繰り返させないためである．
export function showErrorNotices(messages, problems) {
  if (problems.length > 0 || messages.querySelector('.notice-error')) {
    setHtml(messages, noticesHtml({ errors: problems.map((item) => item.message) }));
  }
}

// 誤りのある欄と理由の文を結び付けるまでに待つ時間．
// 欄を離れた瞬間に結び付けると，NVDA は移った先を読む前に，誤りの文を読み直した．
// フォーカスの移動が読み上げへ伝わったあとに結び付けるため，間を置く．
export const DESCRIBE_DELAY_MS = 500;

// 理由の文との結び付けを待っている入力欄．
const waitingToDescribe = new WeakSet();

function isFocused(input) {
  return input.ownerDocument.activeElement === input;
}

// 欄にフォーカスが無くなってから間を置いて，理由の文と結び付ける．
// 待つ間に誤りが直ったときは，結び付けない．欄へ戻ったときは，次に離れるまで待ち直す．
function describeLater(input, messagesId) {
  if (waitingToDescribe.has(input)) {
    return;
  }
  waitingToDescribe.add(input);
  const retry = () => {
    waitingToDescribe.delete(input);
    if (input.getAttribute('aria-invalid') === 'true') {
      describeLater(input, messagesId);
    }
  };
  if (isFocused(input)) {
    input.addEventListener('blur', retry, { once: true });
    return;
  }
  setTimeout(() => {
    if (isFocused(input)) {
      retry();
      return;
    }
    waitingToDescribe.delete(input);
    if (input.getAttribute('aria-invalid') === 'true') {
      input.setAttribute('aria-describedby', messagesId);
    }
  }, DESCRIBE_DELAY_MS);
}

// 入力欄へ誤りの有無を付ける．誤りがあるときは，理由の文を出す要素と結び付ける．
// フォーカスのある欄は結び付けを外す．結び付けは，欄を離れて間を置いてから行う．
// スクリーンリーダー（NVDA）は，フォーカスのある欄の説明が変わると，その説明を読む．
// 通知の欄（role="status"）の読み上げと重なり，同じ文が 2 回読まれる．
// 呼ぶ側は，誤りの文を書き換える前にこの関数を呼ぶ．
export function markInvalid(input, invalid, messagesId) {
  input.setAttribute('aria-invalid', String(invalid));
  if (!invalid || isFocused(input)) {
    input.removeAttribute('aria-describedby');
  }
  if (invalid && !input.hasAttribute('aria-describedby')) {
    describeLater(input, messagesId);
  }
}

// クリックの処理を，root の中で selector に合う要素のそれぞれへ結び付ける．
// handler には，押された要素とイベントを渡す．呼ぶ時点で画面にある要素だけが対象になる．
// 入れ物で受けて押された要素を探す書き方は採らない．Chromium は，クリックの処理を持つ要素を
// 「クリックできる」と支援技術へ伝える．NVDA は，表や欄の入れ物を「clickable」と読み上げる．
export function bindClicks(root, selector, handler) {
  for (const target of root.querySelectorAll(selector)) {
    target.addEventListener('click', (event) => handler(target, event));
  }
}

// 内容が変わったときだけ書き換える．読み上げの繰り返しを避けるためである．
// 渡す html は，利用者の入力を escapeXml に通してから組み立てたものに限る．
const lastHtml = new WeakMap();

export function setHtml(element, html) {
  if (lastHtml.get(element) !== html) {
    lastHtml.set(element, html);
    element.innerHTML = html;
  }
}

// 表記の設定（単位の書き方など）をフォームから読む．
export function readNotation(form) {
  return Object.fromEntries(new FormData(form));
}
