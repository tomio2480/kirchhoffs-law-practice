// 数値・量記号・単位を，画面と問題文に出す文字列へ整える．
import { unitLabel } from './units.js';

export const MINUS = '\u2212';
export const NBSP = '\u00a0';

const SUBSCRIPT_DIGITS = '₀₁₂₃₄₅₆₇₈₉';
const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';

// 近似値で示すときの有効数字の桁数．
export const SIGNIFICANT_FIGURES = 3;

// 入力欄で受け付ける小数点以下の桁数．
export const MAX_INPUT_DECIMALS = 6;
// 接頭語の換算で増える小数点以下の桁数の上限．μ（10⁻⁶）を基本単位へ直すときが最大になる．
const MAX_PREFIX_SHIFT = 6;
// 丸めずに小数で示す桁数の上限．入力した値を換算・加減した結果は，必ずこの桁数に収まる．
// このため，単位をそろえる式や第 1 法則の答えを「=」で結んでも，等式が偽にならない．
export const MAX_EXACT_DECIMALS = MAX_INPUT_DECIMALS + MAX_PREFIX_SHIFT;

function withMinusSign(text) {
  return text.replace(/^-/, MINUS);
}

// 有限小数で表せる値はそのまま，表せない値は有効数字 3 桁の近似値を返す．
export function formatNumber(value) {
  const exact = value.toExactDecimal(MAX_EXACT_DECIMALS);
  if (exact !== null) {
    return { text: withMinusSign(exact), approx: false };
  }
  return { text: withMinusSign(value.toSigFigs(SIGNIFICANT_FIGURES)), approx: true };
}

export function formatFraction(value) {
  return withMinusSign(value.toFractionString());
}

export function subscriptText(sub) {
  return [...String(sub)].map((char) => SUBSCRIPT_DIGITS[Number(char)] ?? char).join('');
}

export function symbolText(symbol) {
  return `${symbol.base}${subscriptText(symbol.sub)}`;
}

// 単位の書き方．plain は「3 A」，bracket は「3 [A]」．
export function unitText(unitId, unitNotation = 'plain') {
  const label = unitLabel(unitId);
  return unitNotation === 'bracket' ? `[${label}]` : label;
}

export function valueText(value, unitId, { unitNotation = 'plain' } = {}) {
  return `${formatNumber(value).text} ${unitText(unitId, unitNotation)}`;
}

// 「I₁ = 3 A」の形の 1 行．近似値のときは等号を ≈ に替える．
export function quantityText(symbol, value, unitId, options = {}) {
  const relation = formatNumber(value).approx ? '≈' : '=';
  return `${symbolText(symbol)} ${relation} ${valueText(value, unitId, options)}`;
}

export function circled(number) {
  return CIRCLED[number - 1] ?? `(${number})`;
}
