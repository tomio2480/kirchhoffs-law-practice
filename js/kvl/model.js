// 第 2 法則の出題モデル．起電力と抵抗の直列枝路を 3 本並列に接続した回路を扱う．
// 起電力と抵抗の値から 3 つの電流を求め，9 つの量すべてが定まった状態を作る．
// どの量を未知として伏せるかは，この状態に対する見せ方として別に持つ．
import { Rational } from '../core/rational.js';
import { formatFraction, formatNumber, symbolText } from '../core/format.js';
import { parsePositiveInput } from '../core/input.js';
import { sym } from '../core/expr.js';
import { linEq, solveNumeric } from '../core/linsolve.js';
import { fromBase, toBase, unitLabel } from '../core/units.js';

const { ZERO, ONE } = Rational;

export const POSITION_NAMES = ['左', '中央', '右'];
export const LOOP_NAMES = ['Ⅰ', 'Ⅱ'];
const SUBS = ['1', '2', '3'];

export function defaultKvlState() {
  const branch = (sub, source, resistor, direction) => ({
    sub,
    source: { present: source !== null, polarity: 'up', value: source ?? '6', unit: 'V', unknown: false },
    resistor: { present: true, value: resistor, unit: 'ohm', unknown: false },
    current: { direction, unit: 'A', unknown: true },
  });
  return {
    showLoops: false,
    showNodes: true,
    loops: [{ direction: 'cw' }, { direction: 'ccw' }],
    // 左・中央・右の順．添字は左が 1，右が 2，中央が 3．
    branches: [branch('1', '10', '4', 'up'), branch('3', null, '2', 'down'), branch('2', '8', '1', 'up')],
  };
}

// 閉回路がたどる枝路と向き．up は下から上へたどることを表す．
// 上向きにたどる枝路を先に書き，式の項もこの順に並べる．
const LOOP_PATHS = {
  0: {
    cw: [{ position: 0, up: true }, { position: 1, up: false }],
    ccw: [{ position: 1, up: true }, { position: 0, up: false }],
  },
  1: {
    cw: [{ position: 1, up: true }, { position: 2, up: false }],
    ccw: [{ position: 2, up: true }, { position: 1, up: false }],
  },
  outer: {
    cw: [{ position: 0, up: true }, { position: 2, up: false }],
  },
};

const TURN_NAMES = { cw: '時計回り', ccw: '反時計回り' };

// 閉回路の式を作る．左辺は電圧降下の和，右辺は起電力の和．
function loopEquation(branches, path, id, name) {
  const lhs = [];
  const rhs = [];
  for (const { position, up } of path) {
    const branch = branches[position];
    const travel = up ? 1 : -1;
    if (branch.resistor.present) {
      const along = branch.current.direction === 'up' ? 1 : -1;
      lhs.push({ sign: along * travel, factors: [branch.resistor.key, branch.current.key] });
    }
    if (branch.source.present) {
      const rise = branch.source.polarity === 'up' ? 1 : -1;
      rhs.push({ sign: rise * travel, factors: [branch.source.key] });
    }
  }
  return { id, kind: 'kvl', name, lhs, rhs };
}

// 式の片側（項の並び）へ値を代入した結果を返す．
export function evaluateSide(terms, values) {
  return terms.reduce((total, term) => {
    const product = term.factors.reduce((result, key) => result.mul(values.get(key)), ONE);
    return term.sign > 0 ? total.add(product) : total.sub(product);
  }, ZERO);
}

// 式を，unknownKeys を未知数とする一次方程式へ直す．
// 未知数どうしの積（抵抗と電流がともに未知）を含むときは bilinear が true になる．
export function toLinear(equation, unknownKeys, values) {
  const coefs = new Map();
  let constant = ZERO;
  let bilinear = false;
  const collect = (terms, side) => {
    for (const term of terms) {
      const unknownFactors = term.factors.filter((key) => unknownKeys.has(key));
      const knownProduct = term.factors
        .filter((key) => !unknownKeys.has(key))
        .reduce((result, key) => result.mul(values.get(key)), ONE);
      const signed = term.sign * side > 0 ? knownProduct : knownProduct.neg();
      if (unknownFactors.length === 0) {
        constant = constant.sub(signed);
      } else if (unknownFactors.length === 1) {
        coefs.set(unknownFactors[0], (coefs.get(unknownFactors[0]) ?? ZERO).add(signed));
      } else {
        bilinear = true;
      }
    }
  };
  collect(equation.lhs, 1);
  collect(equation.rhs, -1);
  return { eq: linEq(coefs, constant), bilinear };
}

// key は誤りのあった量を指す．画面で該当する入力欄を示すために使う．
function parsePositive(text, { key, symbol }, errors) {
  const { value, problem } = parsePositiveInput(text);
  if (problem) {
    errors.push({ key, message: `${symbolText(symbol)} ${problem}` });
  }
  return value;
}

// 設定から，すべての量が定まったモデルを作る．
// 入力に誤りがあるとき，または電流が 1 つに定まらないときは ok が false になる．
export function computeKvl(state) {
  const errors = [];
  const subs = state.branches.map((branch) => branch.sub);
  if (new Set(subs).size !== subs.length || subs.some((sub) => !SUBS.includes(sub))) {
    errors.push({ message: '添字は 1，2，3 を 1 つずつ割り当ててください．' });
  }

  const branches = state.branches.map((item, position) => {
    const quantity = (base, key, settings, extra) => ({
      key,
      symbol: { base, sub: item.sub },
      unit: settings.unit,
      unknown: settings.unknown,
      value: null,
      base: null,
      ...extra,
    });
    const source = quantity('E', `E${position}`, item.source, {
      present: item.source.present,
      polarity: item.source.polarity,
    });
    const resistor = quantity('R', `R${position}`, item.resistor, { present: item.resistor.present });
    const current = quantity('I', `I${position}`, item.current, { present: true, direction: item.current.direction });
    for (const [part, settings] of [[source, item.source], [resistor, item.resistor]]) {
      if (part.present) {
        part.value = parsePositive(settings.value, part, errors);
        part.base = part.value === null ? null : toBase(part.value, part.unit);
      } else {
        part.unknown = false;
      }
    }
    return { position, sub: item.sub, source, resistor, current };
  });

  const kcl = {
    id: 'kcl',
    kind: 'kcl',
    name: '接続点 a',
    lhs: branches.filter((b) => b.current.direction === 'up').map((b) => ({ sign: 1, factors: [b.current.key] })),
    rhs: branches.filter((b) => b.current.direction === 'down').map((b) => ({ sign: 1, factors: [b.current.key] })),
  };
  const loops = state.loops.map((loop, index) => ({
    ...loopEquation(branches, LOOP_PATHS[index][loop.direction], `loop${index}`, `閉回路 ${LOOP_NAMES[index]}`),
    direction: loop.direction,
    turn: TURN_NAMES[loop.direction],
  }));
  const outer = { ...loopEquation(branches, LOOP_PATHS.outer.cw, 'outer', '外側の閉回路'), direction: 'cw', turn: TURN_NAMES.cw };

  // 量記号を並べる順．電流・抵抗・起電力の順で，それぞれ添字の小さいものから．
  const bySub = [...branches].sort((a, b) => a.sub.localeCompare(b.sub));
  const quantities = [
    ...bySub.map((branch) => branch.current),
    ...bySub.filter((branch) => branch.resistor.present).map((branch) => branch.resistor),
    ...bySub.filter((branch) => branch.source.present).map((branch) => branch.source),
  ];
  const model = {
    ok: false,
    errors,
    warnings: [],
    branches,
    quantities,
    symbols: new Map(quantities.map((item) => [item.key, sym(item.symbol.base, item.symbol.sub)])),
    values: new Map(),
    unknownKeys: quantities.filter((item) => item.unknown).map((item) => item.key),
    equations: { kcl, loops, outer },
    showLoops: state.showLoops,
    showNodes: state.showNodes,
  };
  if (errors.length > 0) {
    return model;
  }

  for (const item of quantities) {
    if (item.base !== null) {
      model.values.set(item.key, item.base);
    }
  }
  const currentKeys = branches.map((branch) => branch.current.key);
  const unknownCurrents = new Set(currentKeys);
  const solution = solveNumeric(
    [kcl, loops[0], loops[1]].map((equation) => toLinear(equation, unknownCurrents, model.values).eq),
    currentKeys,
  );
  if (solution === null) {
    errors.push({
      message: 'この回路では電流が 1 つに定まりません．抵抗の無い枝路を 1 本以下にしてください．',
    });
    return model;
  }
  for (const branch of branches) {
    branch.current.base = solution.get(branch.current.key);
    branch.current.value = fromBase(branch.current.base, branch.current.unit);
    model.values.set(branch.current.key, branch.current.base);
    if (!branch.current.unknown && formatNumber(branch.current.value).approx) {
      model.warnings.push(
        `${symbolText(branch.current.symbol)} は割り切れない値（${formatFraction(branch.current.value)} ${unitLabel(branch.current.unit)}）` +
          'のため，図と問題文には近似値を示します．',
      );
    }
  }
  model.ok = true;
  return model;
}

// 画面に出す注意を，出す場所ごとに分けて返す．
// 求める電流の符号は答えにあたるため，設定の欄（settings）でなく解答の欄（answer）へ出す．
// 既知として図に示す電流は値が見えているので，設定の欄へ出す．
export function kvlNotices(model) {
  const notices = { settings: [...model.warnings], answer: [] };
  if (!model.ok) {
    return notices;
  }
  for (const { current } of model.branches) {
    if (current.value.sign() < 0) {
      const place = current.unknown ? notices.answer : notices.settings;
      place.push(`${symbolText(current.symbol)} は負の値です．矢印の向きを切り替えると，正の値になります．`);
    }
  }
  return notices;
}

function randomInt(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

const RANDOM_RESISTANCES = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20];
const RANDOM_EMF_MAX = 30;
const RANDOM_ATTEMPTS = 4000;

// 電流が扱いやすい値になる起電力と抵抗の組を探す．回路の形と単位は変えない．
// 条件は段階的にゆるめる．正の整数 → 0 でない整数 → 0.5 刻み．
export function randomKvlValues(state, random = Math.random) {
  const draw = () => ({
    ...state,
    branches: state.branches.map((branch) => ({
      ...branch,
      source: { ...branch.source, value: String(randomInt(random, 2, RANDOM_EMF_MAX)) },
      resistor: {
        ...branch.resistor,
        value: String(RANDOM_RESISTANCES[randomInt(random, 0, RANDOM_RESISTANCES.length - 1)]),
      },
    })),
  });
  const two = Rational.fromInt(2);
  const tests = [
    (value) => value.isInteger() && value.sign() > 0,
    (value) => value.isInteger() && value.sign() !== 0,
    (value) => value.mul(two).isInteger() && value.sign() !== 0,
  ];
  for (const accept of tests) {
    for (let attempt = 0; attempt < RANDOM_ATTEMPTS; attempt += 1) {
      const candidate = draw();
      const model = computeKvl(candidate);
      if (model.ok && model.branches.every((branch) => accept(branch.current.value))) {
        return candidate;
      }
    }
  }
  return null;
}
