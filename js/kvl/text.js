// 第 2 法則の問題文・解答・途中式（連立方程式と行列）を作る．
import { Rational } from '../core/rational.js';
import { MINUS, formatNumber, quantityText, symbolText } from '../core/format.js';
import { frac, matrix, num, op, paren, quantityTokens, sym, unit, valueTokens } from '../core/expr.js';
import { determinant } from '../core/linsolve.js';
import { eq, para } from '../core/steps.js';
import { baseUnitOf, isBaseUnit, unitLabel } from '../core/units.js';
import { DEFAULT_TEXT_OPTIONS, applyPunctuation, askVerb } from '../core/problem.js';
import { toLinear } from './model.js';
import { deriveKvl } from './derive.js';

const { ZERO } = Rational;

// 問題文で量を並べる順と，求める量の呼び名．
const KINDS = [
  { base: 'E', label: '起電力' },
  { base: 'R', label: '抵抗' },
  { base: 'I', label: '電流' },
];

function symbolToken(quantity) {
  return sym(quantity.symbol.base, quantity.symbol.sub);
}

function ofKind(quantities, base) {
  return quantities.filter((quantity) => quantity.symbol.base === base);
}

export function kvlProblemText(model, options = {}) {
  const settings = { ...DEFAULT_TEXT_OPTIONS, ...options };
  const knowns = inProblemOrder(model).filter((quantity) => !quantity.unknown);
  const given = knowns.map((quantity) => quantityText(quantity.symbol, quantity.value, quantity.unit, settings)).join('，');
  const groups = KINDS.map(({ base, label }) => {
    const unknowns = ofKind(model.quantities, base).filter((quantity) => quantity.unknown);
    if (unknowns.length === 0) {
      return null;
    }
    const sameUnit = unknowns.every((quantity) => quantity.unit === unknowns[0].unit);
    const names = sameUnit
      ? `${unknowns.map((quantity) => symbolText(quantity.symbol)).join('，')} [${unitLabel(unknowns[0].unit)}]`
      : unknowns.map((quantity) => `${symbolText(quantity.symbol)} [${unitLabel(quantity.unit)}]`).join('，');
    return `${label} ${names}`;
  }).filter(Boolean);

  const premise = given === '' ? '図の回路において，' : `図の回路において，${given} である．`;
  if (groups.length === 0) {
    return applyPunctuation(premise, settings.punctuation);
  }
  const asked = groups.length === 1 ? groups[0] : `${groups.slice(0, -1).join('，')} と${groups.at(-1)}`;
  const text =
    `${premise}キルヒホッフの法則を用いて，${asked} を${askVerb(settings.ending)}．` +
    'ただし，電流は図の矢印の向きを正とする．';
  return applyPunctuation(text, settings.punctuation);
}

// 「= 0.001 A = 1 mA」のように，基本単位の値から表示単位の値までを並べる．
function valueChain(quantity) {
  const base = baseUnitOf(quantity.unit);
  const tokens = [...valueTokens(quantity.base), unit(base)];
  if (quantity.unit !== base) {
    tokens.push(op('='), ...valueTokens(quantity.value), unit(quantity.unit));
  }
  const formatted = formatNumber(quantity.value);
  if (formatted.approx) {
    tokens.push(op('≈'), num(formatted.text), unit(quantity.unit));
  }
  return tokens;
}

function reversedNote(quantity) {
  return para([symbolToken(quantity)], 'は負の値なので，実際の電流は図の矢印と逆向きに流れる．');
}

function answerLines(quantities) {
  return quantities.flatMap((quantity) => {
    const formatted = formatNumber(quantity.value);
    const tokens = formatted.approx
      ? [symbolToken(quantity), op('='), ...valueTokens(quantity.value), unit(quantity.unit), op('≈'), num(formatted.text), unit(quantity.unit)]
      : quantityTokens(quantity.symbol, quantity.value, quantity.unit);
    const isReversed = quantity.symbol.base === 'I' && quantity.value.sign() < 0;
    return isReversed ? [eq(tokens), reversedNote(quantity)] : [eq(tokens)];
  });
}

// 問題文と同じ順（起電力・抵抗・電流）に並べた量の一覧．
function inProblemOrder(model) {
  return KINDS.flatMap(({ base }) => ofKind(model.quantities, base));
}

// 求める量の答えだけを示す．
export function kvlAnswerSteps(model) {
  return answerLines(inProblemOrder(model).filter((quantity) => quantity.unknown));
}

// 9 つの量すべての値．数値を調整するときの確認に使う．
export function kvlAllValueSteps(model) {
  return answerLines(inProblemOrder(model));
}

// 連立方程式による途中式．答えが 1 つに定まらない出題では null を返す．
export function kvlSolutionSteps(model) {
  const derived = deriveKvl(model);
  if (!derived.ok) {
    return null;
  }
  const steps = [];
  const converted = model.quantities.filter((quantity) => !quantity.unknown && !isBaseUnit(quantity.unit));
  if (converted.length > 0) {
    steps.push(para('単位を基本単位（V，Ω，A）にそろえる．'));
    for (const quantity of converted) {
      steps.push(
        eq([
          ...quantityTokens(quantity.symbol, quantity.value, quantity.unit),
          op('='),
          ...valueTokens(quantity.base),
          unit(baseUnitOf(quantity.unit)),
        ]),
      );
    }
  }
  steps.push(...derived.steps, para('したがって，求める値は次のとおりである．'));
  for (const quantity of inProblemOrder(model).filter((item) => item.unknown)) {
    steps.push(eq([symbolToken(quantity), op('='), ...valueChain(quantity)]));
    if (quantity.symbol.base === 'I' && quantity.value.sign() < 0) {
      steps.push(reversedNote(quantity));
    }
  }
  return steps;
}

function wrap(value) {
  const tokens = valueTokens(value);
  return value.sign() < 0 ? [paren(tokens)] : tokens;
}

// 余因子展開で各項の前に置く記号．第 1 項は等号，以降は符号が交互に入れ替わる．
const EXPANSION_LEADS = ['=', MINUS, '+'];

// 3 次の行列式を第 1 行で展開した式．1 項を 1 行とし，長い式が横へはみ出さないようにする．
function expansionLines(rows) {
  return rows[0].map((value, column) => {
    const [[p, q], [r, s]] = rows.slice(1).map((row) => row.filter((_, index) => index !== column));
    const minor = paren([...wrap(p), op('×'), ...wrap(s), op(MINUS), ...wrap(q), op('×'), ...wrap(r)]);
    return [op(EXPANSION_LEADS[column]), ...wrap(value), op('×'), minor];
  });
}

// 行列とクラメルの公式による途中式．未知量が 3 つの電流のときだけ作る．
export function kvlMatrixSteps(model) {
  const currents = model.quantities.filter((quantity) => quantity.symbol.base === 'I');
  const keys = currents.map((quantity) => quantity.key);
  const onlyCurrents = model.unknownKeys.length === keys.length && keys.every((key) => model.unknownKeys.includes(key));
  if (!onlyCurrents) {
    return null;
  }
  const { kcl, loops } = model.equations;
  const equations = [kcl, ...loops].map((equation) => toLinear(equation, new Set(keys), model.values).eq);
  const rows = equations.map((equation) => keys.map((key) => equation.coefs.get(key) ?? ZERO));
  const constants = equations.map((equation) => equation.rhs);
  const delta = determinant(rows);
  if (delta.isZero()) {
    return null;
  }

  const cells = (matrixRows) => matrixRows.map((row) => row.map((value) => valueTokens(value)));
  const deltaToken = (sub = '') => sym('Δ', sub, { upright: true });
  const steps = [
    para('接続点 a の式（第 1 法則）と，閉回路 Ⅰ，Ⅱ の式（第 2 法則）を，行列でまとめる．単位は基本単位にそろえる．'),
    eq([
      matrix(cells(rows)),
      matrix(currents.map((quantity) => [[symbolToken(quantity)]])),
      op('='),
      matrix(constants.map((value) => [valueTokens(value)])),
    ]),
    para('係数行列の行列式を', [deltaToken()], 'とする．第 1 行で展開して値を求める．'),
    eq([deltaToken(), op('='), matrix(cells(rows), 'det')]),
    ...expansionLines(rows).map((tokens) => eq(tokens)),
    eq([op('='), ...valueTokens(delta)]),
    para([deltaToken()], 'の第 k 列を右辺の列で置き換えた行列式を', [deltaToken('k')], 'とする．'),
  ];

  const replaced = currents.map((quantity, column) => {
    const matrixRows = rows.map((row, index) => row.map((value, position) => (position === column ? constants[index] : value)));
    const value = determinant(matrixRows);
    steps.push(eq([deltaToken(quantity.symbol.sub), op('='), matrix(cells(matrixRows), 'det'), op('='), ...valueTokens(value)]));
    return value;
  });

  steps.push(para('クラメルの公式より，各電流は次のとおりになる．'));
  currents.forEach((quantity, column) => {
    steps.push(
      eq([
        symbolToken(quantity),
        op('='),
        frac([deltaToken(quantity.symbol.sub)], [deltaToken()]),
        op('='),
        frac(valueTokens(replaced[column]), valueTokens(delta)),
        op('='),
        ...valueChain(quantity),
      ]),
    );
    if (quantity.value.sign() < 0) {
      steps.push(reversedNote(quantity));
    }
  });
  return steps;
}
