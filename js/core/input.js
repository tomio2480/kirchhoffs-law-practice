// 入力欄の値を読み取る．図と問題文へそのまま出す値のため，受け付ける範囲を絞る．
import { Rational } from './rational.js';
import { MAX_INPUT_DECIMALS } from './format.js';

// 正の数として読めたときは { value, problem: null } を返す．
// 読めないときは value が null になり，problem に「量記号」へ続ける文が入る．
// 桁数は入力の字面でなく値で数える．「1.5000000」は 1.5 として受け付ける．
export function parsePositiveInput(text) {
  const value = Rational.parse(text);
  if (value === null) {
    return { value: null, problem: 'の値を数値で入力してください．' };
  }
  if (value.sign() <= 0) {
    return { value: null, problem: 'の値は 0 より大きい数にしてください．' };
  }
  if (value.toExactDecimal(MAX_INPUT_DECIMALS) === null) {
    return { value: null, problem: `の値は，小数点以下 ${MAX_INPUT_DECIMALS} 桁までで入力してください．` };
  }
  return { value, problem: null };
}
