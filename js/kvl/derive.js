// 未知量を既知量から導く途中式を作る．
// 第 1 法則の式と閉回路の式を候補とし，未知数が 1 つの式 → 2 元 → 3 元の順に使う．
// この手順で導けない組は，答えが 1 つに定まらない出題として扱う．
import { Rational } from '../core/rational.js';
import { op, paren, sumTokens, toText, valueTokens } from '../core/expr.js';
import { linEq, linEqTokens, makeTagger, solveNumeric, solveWithSteps } from '../core/linsolve.js';
import { eq, para } from '../core/steps.js';
import { toLinear } from './model.js';

const { ONE } = Rational;

const NOT_UNIQUE =
  '選んだ未知量は，与えた値から 1 つに定まりません．未知量を減らすか，別の量を未知にしてください．';
const NO_UNKNOWN = '求める量を 1 つ以上選んでください．';

const LOOP_BRANCHES = { loop0: '左と中央の枝路', loop1: '中央と右の枝路', outer: '左と右の枝路' };

function signOf(sign) {
  return sign > 0 ? ONE : ONE.neg();
}

export function symbolicTokens(equation, model) {
  const side = (terms) =>
    sumTokens(terms.map((term) => ({ coef: signOf(term.sign), body: term.factors.map((key) => model.symbols.get(key)) })));
  return [...side(equation.lhs), op('='), ...side(equation.rhs)];
}

function wrap(value) {
  const tokens = valueTokens(value);
  return value.sign() < 0 ? [paren(tokens)] : tokens;
}

// 既知量へ数値を代入した式．tidy は，そのまま連立方程式の 1 本として読める形かどうか．
function numericForm(equation, remaining, known, model) {
  const itemsOf = (terms) =>
    terms.map((term) => {
      const unknownFactors = term.factors.filter((key) => remaining.has(key));
      const knownValues = term.factors.filter((key) => !remaining.has(key)).map((key) => known.get(key));
      if (unknownFactors.length > 0) {
        const coef = knownValues.reduce((result, value) => result.mul(value), signOf(term.sign));
        return { coef, body: unknownFactors.map((key) => model.symbols.get(key)), constant: false, product: false };
      }
      if (knownValues.length === 1) {
        return { coef: signOf(term.sign).mul(knownValues[0]), body: [], constant: true, product: false };
      }
      const body = knownValues.flatMap((value, index) => [...(index > 0 ? [op('×')] : []), ...wrap(value)]);
      return { coef: signOf(term.sign), body, constant: true, product: true };
    });
  const lhs = itemsOf(equation.lhs);
  const rhs = itemsOf(equation.rhs);
  const constants = [...lhs, ...rhs].filter((item) => item.constant);
  const tidy =
    constants.length === 0 ||
    (lhs.every((item) => !item.constant) &&
      rhs.every((item) => item.constant && !item.product) &&
      rhs.length <= 1);
  return { tokens: [...sumTokens(lhs), op('='), ...sumTokens(rhs)], tidy };
}

function introText(equation, state) {
  if (equation.kind === 'kcl') {
    return `${equation.name} に第 1 法則を適用する．流入する電流の和は，流出する電流の和に等しい．`;
  }
  const principle = state.loopExplained ? '' : '電圧降下の和は，起電力の和に等しい．';
  state.loopExplained = true;
  return `${equation.name}（${LOOP_BRANCHES[equation.id]}）を${equation.turn}にたどり，第 2 法則を適用する．${principle}`;
}

function combinations(items, size) {
  if (size === 0) {
    return [[]];
  }
  return items.flatMap((item, index) => combinations(items.slice(index + 1), size - 1).map((rest) => [item, ...rest]));
}

function tagList(items) {
  return items.map((item) => `式${item.tag}`).join('，');
}

// 未知量 unknownKeys を，モデルの既知量から導く．
// 戻り値の values は導いた値，steps は途中式．導けないときは ok が false になり，reason に理由が入る．
export function deriveKvl(model, unknownKeys = model.unknownKeys) {
  if (unknownKeys.length === 0) {
    return { ok: false, reason: NO_UNKNOWN, steps: [], values: new Map() };
  }
  const remaining = new Set(unknownKeys);
  const known = new Map([...model.values].filter(([key]) => !remaining.has(key)));
  const derived = new Map();
  const steps = [];
  const state = { loopExplained: false };
  const context = { symbols: model.symbols, nextTag: makeTagger() };
  const { kcl, loops, outer } = model.equations;
  const pool = [kcl, ...loops, outer].map((equation) => ({ equation, used: false }));
  const order = [...model.symbols.keys()];

  // 式を途中式へ書き出し，連立方程式の 1 本として返す．
  // 式番号は，以後の式変形がそのまま続けられる形の行へ付ける．
  const introduce = (entry) => {
    entry.used = true;
    const tagLabel = context.nextTag();
    const symbolic = symbolicTokens(entry.equation, model);
    const numeric = numericForm(entry.equation, remaining, known, model);
    const raw = toLinear(entry.equation, remaining, known).eq;
    // 係数がすべて負のときは両辺の符号を反転し，「−I₂ = −2」のような形を避ける．
    const flipped = [...raw.coefs.values()].every((value) => value.sign() < 0);
    const linear = flipped ? linEq(new Map([...raw.coefs].map(([key, value]) => [key, value.neg()])), raw.rhs.neg()) : raw;
    const linearTokens = linEqTokens(linear, context);
    const numericIsLinear = toText(numeric.tokens) === toText(linearTokens);
    const numericIsSymbolic = toText(numeric.tokens) === toText(symbolic);
    steps.push(para(introText(entry.equation, state)));
    if (numericIsLinear || (numeric.tidy && !flipped)) {
      steps.push(...(numericIsSymbolic ? [] : [eq(symbolic)]), eq(numeric.tokens, tagLabel));
    } else {
      steps.push(eq(symbolic), ...(numericIsSymbolic ? [] : [eq(numeric.tokens)]), eq(linearTokens, tagLabel));
    }
    return { eq: linear, tag: tagLabel, shown: toText(linearTokens) };
  };

  while (remaining.size > 0) {
    const candidates = pool
      .filter((entry) => !entry.used)
      .map((entry) => ({ entry, linear: toLinear(entry.equation, remaining, known) }))
      .filter(({ linear }) => !linear.bilinear && linear.eq.coefs.size > 0);

    let chosen = null;
    for (const size of [1, 2, 3]) {
      chosen = combinations(candidates, size).find((group) => {
        const keys = new Set(group.flatMap(({ linear }) => [...linear.eq.coefs.keys()]));
        return keys.size === size && solveNumeric(group.map(({ linear }) => linear.eq), [...keys]) !== null;
      });
      if (chosen) {
        break;
      }
    }
    if (!chosen) {
      return { ok: false, reason: NOT_UNIQUE, steps, values: derived };
    }

    const keys = order.filter((key) => chosen.some(({ linear }) => linear.eq.coefs.has(key)));
    const items = chosen.map(({ entry }) => introduce(entry));
    if (items.length > 1) {
      steps.push(para(`${tagList(items)}を連立して解く．`));
    }
    const solved = solveWithSteps(items, keys, context);
    // 式番号を付けた行がすでに「I₂ = 2」の形なら，同じ行を繰り返さない．
    const repeated = items.length === 1 && solved.steps.length === 1 && toText(solved.steps[0].tokens) === items[0].shown;
    if (!repeated) {
      steps.push(...solved.steps);
    }
    for (const [key, value] of solved.values) {
      remaining.delete(key);
      known.set(key, value);
      derived.set(key, value);
    }
  }

  const consistent = [...derived].every(([key, value]) => value.eq(model.values.get(key)));
  return consistent
    ? { ok: true, reason: null, steps, values: derived }
    : { ok: false, reason: NOT_UNIQUE, steps, values: derived };
}
