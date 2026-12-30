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

// errors と warnings を通知の並びにする．色だけに頼らないよう，先頭に種別の語を置く．
export function noticesHtml({ errors = [], warnings = [], stale = false }) {
  const items = [
    ...errors.map((text) => ({ kind: 'error', text: `誤り：${text}` })),
    ...(stale ? [{ kind: 'error', text: '図・問題文・解答は，最後に計算できた設定のままです．' }] : []),
    ...warnings.map((text) => ({ kind: 'warning', text: `注意：${text}` })),
  ];
  return items.map(({ kind, text }) => `<p class="notice notice-${kind}">${escapeXml(text)}</p>`).join('');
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
