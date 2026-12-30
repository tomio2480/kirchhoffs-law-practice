// 第 1 法則の出題モデル．1 つの接続点に集まる導線の電流を扱う．
// 未知の電流は 1 つだけで，その値は残りの電流から必ず 1 つに決まる．
import { Rational } from '../core/rational.js';
import { symbolText } from '../core/format.js';
import { parsePositiveInput } from '../core/input.js';
import { fromBase, toBase } from '../core/units.js';

export const KCL_MIN_BRANCHES = 3;
export const KCL_MAX_BRANCHES = 6;

const ANGLE_STEP = 5;
const RANDOM_VALUE_MAX = 9;
const RANDOM_RETRY_LIMIT = 200;

export function defaultKclState() {
  return {
    nodeName: 'P',
    unknownIndex: 3,
    showUnknownArrow: true,
    branches: [
      { direction: 'in', value: '3', unit: 'A', angle: 160 },
      { direction: 'in', value: '2', unit: 'A', angle: 245 },
      { direction: 'out', value: '4', unit: 'A', angle: 20 },
      { direction: 'out', value: '', unit: 'A', angle: 300 },
    ],
  };
}

export function kclSymbol(index) {
  return { base: 'I', sub: String(index + 1) };
}

// 設定から，すべての電流の値が定まったモデルを作る．
// 入力に誤りがあるときは ok が false になり，errors に理由が入る．
export function computeKcl(state) {
  const errors = [];
  const branches = state.branches.map((item, index) => {
    const symbol = kclSymbol(index);
    const known = index !== state.unknownIndex;
    let value = null;
    if (known) {
      const parsed = parsePositiveInput(item.value);
      value = parsed.value;
      if (parsed.problem) {
        errors.push({ index, message: `${symbolText(symbol)} ${parsed.problem}` });
      }
    }
    return {
      index,
      symbol,
      known,
      direction: item.direction,
      unit: item.unit,
      angle: item.angle,
      value,
      base: value === null ? null : toBase(value, item.unit),
    };
  });

  const unknown = branches[state.unknownIndex];
  const model = {
    ok: errors.length === 0,
    errors,
    nodeName: state.nodeName.trim(),
    showUnknownArrow: state.showUnknownArrow,
    branches,
    unknown,
    unknownSign: 0,
  };
  if (!model.ok) {
    return model;
  }

  // 流入の和 = 流出の和 から，未知の電流を求める．
  const sumOf = (direction) =>
    branches
      .filter((item) => item.known && item.direction === direction)
      .reduce((total, item) => total.add(item.base), Rational.ZERO);
  const balance = sumOf('in').sub(sumOf('out'));
  unknown.base = unknown.direction === 'out' ? balance : balance.neg();
  unknown.value = fromBase(unknown.base, unknown.unit);
  model.unknownSign = unknown.value.sign();
  return model;
}

// 未知の電流が実際に流れる向きと大きさ．答えが負のときは，仮定と逆の向きで正の値になる．
export function actualUnknownFlow(model) {
  const { unknown, unknownSign } = model;
  const reversed = unknown.direction === 'in' ? 'out' : 'in';
  return {
    direction: unknownSign < 0 ? reversed : unknown.direction,
    magnitude: unknown.value.abs(),
  };
}

// 画面に出す注意を，出す場所ごとに分けて返す．
// 求める電流の値と符号は答えにあたるため，設定の欄（settings）には出さない．
// 負の答えを避ける方法は，解答の欄（answer）の中で伝える．
export function kclNotices(model) {
  const notices = { settings: [], answer: [] };
  if (model.ok && model.showUnknownArrow && model.unknownSign < 0) {
    notices.answer.push(`「向き」を切り替えると，${symbolText(model.unknown.symbol)} は矢印どおりの正の値になります．`);
  }
  return notices;
}

function randomInt(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

// 導線どうしが重ならない角度の組を返す．円周を等分し，各区画の中でずらす．
export function randomKclAngles(size, random = Math.random) {
  const sector = 360 / size;
  const jitterMax = Math.floor((sector * 0.3) / ANGLE_STEP) * ANGLE_STEP;
  const offset = randomInt(random, 0, 360 / ANGLE_STEP - 1) * ANGLE_STEP;
  return Array.from({ length: size }, (_, index) => {
    const jitter = randomInt(random, -jitterMax / ANGLE_STEP, jitterMax / ANGLE_STEP) * ANGLE_STEP;
    return (((offset + Math.round(index * sector) + jitter) % 360) + 360) % 360;
  });
}

// 既知の電流へ 1〜9 の整数を入れる．未知の電流が正になる組を探す．
export function randomKclValues(state, random = Math.random) {
  let candidate = state;
  for (let attempt = 0; attempt < RANDOM_RETRY_LIMIT; attempt += 1) {
    candidate = {
      ...state,
      branches: state.branches.map((item, index) =>
        index === state.unknownIndex ? item : { ...item, value: String(randomInt(random, 1, RANDOM_VALUE_MAX)) },
      ),
    };
    const model = computeKcl(candidate);
    if (model.ok && model.unknownSign > 0 && model.unknown.value.isInteger()) {
      return candidate;
    }
  }
  return candidate;
}

// 導線の本数を変える．角度は全体を引き直し，未知の電流の位置はできるだけ保つ．
export function resizeKclBranches(state, size, random = Math.random) {
  const count = Math.min(KCL_MAX_BRANCHES, Math.max(KCL_MIN_BRANCHES, size));
  const angles = randomKclAngles(count, random);
  const branches = Array.from({ length: count }, (_, index) => {
    const existing = state.branches[index];
    return {
      direction: existing?.direction ?? (index % 2 === 0 ? 'in' : 'out'),
      value: existing?.value || String(randomInt(random, 1, RANDOM_VALUE_MAX)),
      unit: existing?.unit ?? 'A',
      angle: angles[index],
    };
  });
  return { ...state, branches, unknownIndex: Math.min(state.unknownIndex, count - 1) };
}
