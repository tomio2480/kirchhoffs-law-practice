// 連立一次方程式を有理数で解く．数値だけを求める関数と，途中式を残す関数を持つ．
// 途中式は「1 つの式を代入して消去 → 加減法 → 代入して戻す」の順で組み立てる．
import { Rational } from './rational.js';
import { MINUS, circled, formatNumber } from './format.js';
import { frac, magnitudeTokens, neg, num, op, paren, sumTokens, txt, valueTokens } from './expr.js';
import { eq as eqStep, para } from './steps.js';

const { ZERO, ONE } = Rational;

// 一次方程式 Σ coefs[key]·key = rhs．係数 0 の項は持たない．
export function linEq(coefs, rhs) {
  const entries = coefs instanceof Map ? [...coefs] : Object.entries(coefs);
  return { coefs: new Map(entries.filter(([, value]) => !value.isZero())), rhs };
}

function coefOf(equation, key) {
  return equation.coefs.get(key) ?? ZERO;
}

// 式番号（①，②，…）を順に返す関数を作る．
export function makeTagger(start = 1) {
  let count = start - 1;
  return () => {
    count += 1;
    return circled(count);
  };
}

// ガウスの消去法．解が 1 つに定まらないときは null を返す．
export function solveNumeric(equations, keys) {
  const size = keys.length;
  if (equations.length !== size) {
    return null;
  }
  const rows = equations.map((equation) => [...keys.map((key) => coefOf(equation, key)), equation.rhs]);
  for (let column = 0; column < size; column += 1) {
    const pivotRow = rows.findIndex((row, index) => index >= column && !row[column].isZero());
    if (pivotRow === -1) {
      return null;
    }
    [rows[column], rows[pivotRow]] = [rows[pivotRow], rows[column]];
    const pivot = rows[column][column];
    rows[column] = rows[column].map((value) => value.div(pivot));
    rows.forEach((row, index) => {
      if (index !== column && !row[column].isZero()) {
        const factor = row[column];
        rows[index] = row.map((value, position) => value.sub(factor.mul(rows[column][position])));
      }
    });
  }
  return new Map(keys.map((key, index) => [key, rows[index][size]]));
}

// 余因子展開による行列式．3 次までの小さな行列を想定する．
export function determinant(rows) {
  if (rows.length === 1) {
    return rows[0][0];
  }
  return rows[0].reduce((total, value, column) => {
    const minor = rows.slice(1).map((row) => row.filter((_, index) => index !== column));
    const term = value.mul(determinant(minor));
    return column % 2 === 0 ? total.add(term) : total.sub(term);
  }, ZERO);
}

function scale(equation, factor) {
  return linEq(new Map([...equation.coefs].map(([key, value]) => [key, value.mul(factor)])), equation.rhs.mul(factor));
}

function combine(first, firstFactor, second, secondFactor) {
  const coefs = new Map();
  for (const key of new Set([...first.coefs.keys(), ...second.coefs.keys()])) {
    coefs.set(key, coefOf(first, key).mul(firstFactor).add(coefOf(second, key).mul(secondFactor)));
  }
  return linEq(coefs, first.rhs.mul(firstFactor).add(second.rhs.mul(secondFactor)));
}

// 値の分かった未知数を右辺へ移す．
function reduce(equation, known) {
  const coefs = new Map();
  let { rhs } = equation;
  for (const [key, value] of equation.coefs) {
    if (known.has(key)) {
      rhs = rhs.sub(value.mul(known.get(key)));
    } else {
      coefs.set(key, value);
    }
  }
  return linEq(coefs, rhs);
}

export function linEqTokens(equation, context) {
  const items = [...context.symbols]
    .filter(([key]) => equation.coefs.has(key))
    .map(([key, symbol]) => ({ coef: equation.coefs.get(key), body: [symbol] }));
  return [...sumTokens(items), op('='), ...valueTokens(equation.rhs)];
}

// 負の値は括弧で囲み，演算子と符号が並ばないようにする．
function wrapValue(value) {
  const tokens = valueTokens(value);
  return value.sign() < 0 ? [paren(tokens)] : tokens;
}

// 係数 × 値 の形の項．係数の絶対値が 1 のときは値だけを書く．
function productItem(coef, value) {
  const sign = coef.sign() < 0 ? ONE.neg() : ONE;
  const body = coef.abs().eq(ONE) ? wrapValue(value) : [...magnitudeTokens(coef), op('×'), ...wrapValue(value)];
  return { coef: sign, body };
}

// 値の分かった未知数だけを数値に置き換えた式．
function substitutedTokens(equation, known, context) {
  const items = [...context.symbols]
    .filter(([key]) => equation.coefs.has(key))
    .map(([key, symbol]) =>
      known.has(key)
        ? productItem(equation.coefs.get(key), known.get(key))
        : { coef: equation.coefs.get(key), body: [symbol] },
    );
  return [...sumTokens(items), op('='), ...valueTokens(equation.rhs)];
}

// 値を「分数 ≈ 近似値」または「小数」で表す．
export function resultTokens(value) {
  const formatted = formatNumber(value);
  return formatted.approx ? [...valueTokens(value), op('≈'), num(formatted.text)] : valueTokens(value);
}

// 割り算 numerator ÷ denominator を「14/7 = 2」の形で表す．
function quotientTokens(numerator, denominator) {
  const flip = denominator.sign() < 0;
  const top = flip ? numerator.neg() : numerator;
  const bottom = flip ? denominator.neg() : denominator;
  const value = top.div(bottom);
  if (bottom.eq(ONE)) {
    return resultTokens(value);
  }
  const raw = [...(top.sign() < 0 ? [neg()] : []), frac(magnitudeTokens(top), magnitudeTokens(bottom))];
  const alreadyReduced =
    top.isInteger() && bottom.isInteger() && value.abs().n === top.abs().n && value.d === bottom.n;
  if (alreadyReduced) {
    // 約分できない分数は，同じ分数を繰り返さず小数だけを続ける．割り切れるなら等号で結ぶ．
    const formatted = formatNumber(value);
    return [...raw, op(formatted.approx ? '≈' : '='), num(formatted.text)];
  }
  return [...raw, op('='), ...resultTokens(value)];
}

function assignmentTokens(key, value, context) {
  return [context.symbols.get(key), op('='), ...valueTokens(value)];
}

// 未知数が 1 つだけ残った式を解く．
function solveSingle(equation, key, context) {
  const coef = coefOf(equation, key);
  if (coef.isZero() || equation.coefs.size !== 1) {
    return null;
  }
  const value = equation.rhs.div(coef);
  return { value, step: eqStep([context.symbols.get(key), op('='), ...quotientTokens(equation.rhs, coef)]) };
}

// 既知の値を item の式へ代入し，残った 1 つの未知数 target を求める．
function backSubstitute(item, known, target, context) {
  const reduced = reduce(item.eq, known);
  const solved = solveSingle(reduced, target, context);
  if (!solved) {
    return null;
  }
  const knownEntries = [...known].filter(([key]) => item.eq.coefs.has(key));
  if (knownEntries.length === 0) {
    // 代入する値を含まない式は，その式だけで target が求まる．
    return { value: solved.value, steps: [para(`式${item.tag}から`, [context.symbols.get(target)], 'を求める．'), solved.step] };
  }
  const knownParts = knownEntries.flatMap(([key, value], index) => [
    ...(index > 0 ? ['，'] : []),
    assignmentTokens(key, value, context),
  ]);
  const steps = [para(`式${item.tag}に`, ...knownParts, 'を代入する．'), eqStep(substitutedTokens(item.eq, known, context))];
  if (!coefOf(reduced, target).eq(ONE)) {
    steps.push(eqStep(linEqTokens(reduced, context)));
  }
  steps.push(solved.step);
  return { value: solved.value, steps };
}

// 正の整数どうしの最大公約数．
function gcd(a, b) {
  let x = a;
  let y = b;
  while (y !== 0n) {
    [x, y] = [y, x % y];
  }
  return x;
}

// 加減法で key を消去するときに，2 つの式へ掛ける数を決める．
function eliminationPlan(first, second, key) {
  let firstFactor = coefOf(second.eq, key).abs();
  let secondFactor = coefOf(first.eq, key).abs();
  const bothInteger = firstFactor.isInteger() && secondFactor.isInteger();
  const bothDecimal = !formatNumber(firstFactor).approx && !formatNumber(secondFactor).approx;
  if (bothInteger || !bothDecimal) {
    // 互いに素な整数の組へ直す．小数で書けない分数を掛ける数にすると，途中式に丸めた値が出てしまう．
    // 2.5 のように小数で書ける数は，そのまま掛ける数に使う．
    const scale = (firstFactor.d * secondFactor.d) / gcd(firstFactor.d, secondFactor.d);
    const firstInteger = (firstFactor.n * scale) / firstFactor.d;
    const secondInteger = (secondFactor.n * scale) / secondFactor.d;
    const divisor = gcd(firstInteger, secondInteger);
    firstFactor = new Rational(firstInteger / divisor);
    secondFactor = new Rational(secondInteger / divisor);
  }
  return { key, firstFactor, secondFactor, cost: firstFactor.mul(secondFactor) };
}

// eliminationPlan が返す数は，整数か小数で書ける数のため，丸めずに示せる．
function timesText(factor) {
  return factor.eq(ONE) ? '' : ` × ${formatNumber(factor).text}`;
}

function solveTwo(first, second, keys, context) {
  const [x, y] = keys;
  const det = coefOf(first.eq, x).mul(coefOf(second.eq, y)).sub(coefOf(second.eq, x).mul(coefOf(first.eq, y)));
  if (det.isZero()) {
    return null;
  }

  // 未知数を 1 つしか含まない式があれば，その式から先に解く．
  for (const [item, other] of [[first, second], [second, first]]) {
    const present = keys.filter((key) => item.eq.coefs.has(key));
    if (present.length === 1) {
      const [solvedKey] = present;
      const otherKey = solvedKey === x ? y : x;
      const single = solveSingle(item.eq, solvedKey, context);
      const steps = [para(`式${item.tag}から`, [context.symbols.get(solvedKey)], 'を求める．'), single.step];
      const back = backSubstitute(other, new Map([[solvedKey, single.value]]), otherKey, context);
      return { values: new Map([[solvedKey, single.value], [otherKey, back.value]]), steps: [...steps, ...back.steps] };
    }
  }

  // 掛ける数が小さく済むほうの未知数を消去する．
  const planX = eliminationPlan(first, second, x);
  const planY = eliminationPlan(first, second, y);
  const plan = planX.cost.cmp(planY.cost) < 0 ? planX : planY;
  const kept = plan.key === x ? y : x;
  const subtract = coefOf(first.eq, plan.key).sign() === coefOf(second.eq, plan.key).sign();

  let lead = { item: first, factor: plan.firstFactor };
  let trail = { item: second, factor: plan.secondFactor };
  const combineInOrder = () =>
    combine(lead.item.eq, lead.factor, trail.item.eq, subtract ? trail.factor.neg() : trail.factor);
  let result = combineInOrder();
  if (subtract && coefOf(result, kept).sign() < 0) {
    // 残る未知数の係数が正になる向きで引く．
    [lead, trail] = [trail, lead];
    result = combineInOrder();
  }

  const steps = [
    para(
      `式${lead.item.tag}${timesText(lead.factor)} ${subtract ? MINUS : '+'} 式${trail.item.tag}${timesText(trail.factor)} により，`,
      [context.symbols.get(plan.key)],
      'を消去する．',
    ),
  ];
  for (const { item, factor } of [lead, trail]) {
    if (!factor.eq(ONE)) {
      steps.push(eqStep([txt(`式${item.tag}${timesText(factor)}：`), ...linEqTokens(scale(item.eq, factor), context)]));
    }
  }
  steps.push(eqStep(linEqTokens(result, context)));
  const single = solveSingle(result, kept, context);
  steps.push(single.step);

  const back = backSubstitute(first, new Map([[kept, single.value]]), plan.key, context);
  return {
    values: new Map([[kept, single.value], [plan.key, back.value]]),
    steps: [...steps, ...back.steps],
  };
}

// 代入に使う式と未知数を選ぶ．係数が ±1 で，他の式に多く現れる未知数を優先する．
function choosePivot(items, keys) {
  const candidates = [];
  items.forEach((item) => {
    keys.forEach((key, order) => {
      if (!item.eq.coefs.has(key)) {
        return;
      }
      const others = items.filter((other) => other !== item);
      candidates.push({
        item,
        key,
        unitCoef: coefOf(item.eq, key).abs().eq(ONE) ? 1 : 0,
        allUnit: [...item.eq.coefs.values()].every((value) => value.abs().eq(ONE)) ? 1 : 0,
        spread: others.filter((other) => other.eq.coefs.has(key)).length,
        order,
      });
    });
  });
  candidates.sort(
    (a, b) => b.unitCoef - a.unitCoef || b.allUnit - a.allUnit || b.spread - a.spread || b.order - a.order,
  );
  return candidates[0] ?? null;
}

function solveThree(items, keys, context) {
  const pivot = choosePivot(items, keys);
  if (!pivot) {
    return null;
  }
  const pivotCoef = coefOf(pivot.item.eq, pivot.key);
  const pivotSymbol = context.symbols.get(pivot.key);

  // pivot.key = Σ expression.coefs[key]·key + expression.constant
  const expression = { coefs: new Map(), constant: pivot.item.eq.rhs.div(pivotCoef) };
  for (const [key, value] of pivot.item.eq.coefs) {
    if (key !== pivot.key) {
      expression.coefs.set(key, value.neg().div(pivotCoef));
    }
  }
  const expressionItems = [...context.symbols]
    .filter(([key]) => expression.coefs.has(key))
    .map(([key, symbol]) => ({ coef: expression.coefs.get(key), body: [symbol] }));
  const expressionTokens = sumTokens([...expressionItems, { coef: expression.constant, body: [] }]);
  const isBareSymbol =
    expression.constant.isZero() && expressionItems.length === 1 && expressionItems[0].coef.eq(ONE);

  const pivotTag = context.nextTag();
  const steps = [
    para(`式${pivot.item.tag}を`, [pivotSymbol], 'について解く．'),
    eqStep([pivotSymbol, op('='), ...expressionTokens], pivotTag),
  ];

  const reducedItems = [];
  for (const item of items.filter((other) => other !== pivot.item)) {
    const coef = coefOf(item.eq, pivot.key);
    if (coef.isZero()) {
      reducedItems.push(item);
      continue;
    }
    const shownItems = [...context.symbols]
      .filter(([key]) => item.eq.coefs.has(key))
      .map(([key, symbol]) =>
        key === pivot.key
          ? { coef, body: isBareSymbol ? expressionTokens : [paren(expressionTokens)] }
          : { coef: item.eq.coefs.get(key), body: [symbol] },
      );
    const coefs = new Map([...item.eq.coefs].filter(([key]) => key !== pivot.key));
    for (const [key, value] of expression.coefs) {
      coefs.set(key, (coefs.get(key) ?? ZERO).add(coef.mul(value)));
    }
    const reduced = linEq(coefs, item.eq.rhs.sub(coef.mul(expression.constant)));
    const reducedTag = context.nextTag();
    steps.push(
      para(`式${pivotTag}を式${item.tag}に代入する．`),
      eqStep([...sumTokens(shownItems), op('='), ...valueTokens(item.eq.rhs)]),
      eqStep(linEqTokens(reduced, context), reducedTag),
    );
    reducedItems.push({ eq: reduced, tag: reducedTag });
  }

  const restKeys = keys.filter((key) => key !== pivot.key);
  const rest = solveTwo(reducedItems[0], reducedItems[1], restKeys, context);
  if (!rest) {
    return null;
  }

  let value = expression.constant;
  const valueItems = [];
  for (const [key, coef] of expression.coefs) {
    value = value.add(coef.mul(rest.values.get(key)));
    valueItems.push(productItem(coef, rest.values.get(key)));
  }
  const substituted = sumTokens([...valueItems, { coef: expression.constant, body: [] }]);
  const showSubstituted = valueItems.length + (expression.constant.isZero() ? 0 : 1) > 1;
  steps.push(
    ...rest.steps,
    para(`式${pivotTag}に代入する．`),
    eqStep([pivotSymbol, op('='), ...(showSubstituted ? [...substituted, op('=')] : []), ...resultTokens(value)]),
  );

  return { values: new Map([...rest.values, [pivot.key, value]]), steps };
}

// items は { eq, tag } の配列．未知数 keys の数と式の数が等しいことを前提とする．
// context は { symbols: Map(key → 量記号のトークン), nextTag: 式番号を返す関数 }．
// 解が 1 つに定まらないときは null を返す．
export function solveWithSteps(items, keys, context) {
  if (items.length !== keys.length || solveNumeric(items.map((item) => item.eq), keys) === null) {
    return null;
  }
  if (keys.length === 1) {
    const single = solveSingle(items[0].eq, keys[0], context);
    return single ? { values: new Map([[keys[0], single.value]]), steps: [single.step] } : null;
  }
  if (keys.length === 2) {
    return solveTwo(items[0], items[1], keys, context);
  }
  if (keys.length === 3) {
    return solveThree(items, keys, context);
  }
  throw new RangeError('未知数は 3 つまでに対応する');
}
