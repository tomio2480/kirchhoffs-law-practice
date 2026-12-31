// 第 1 法則の出題モデル．1 つの接続点に集まる導線の電流を扱う．
// 未知の電流は 1 つだけで，その値は残りの電流から必ず 1 つに決まる．
import { Rational } from '../core/rational.js';
import { MAX_EXACT_DECIMALS, symbolText } from '../core/format.js';
import { parsePositiveInput } from '../core/input.js';
import { fromBase, toBase } from '../core/units.js';

export const KCL_MIN_BRANCHES = 3;
export const KCL_MAX_BRANCHES = 6;

const ANGLE_STEP = 5;
const FULL_TURN = 360;
// 導線どうしの角度がこの値より近いと，図で導線の先のラベルが重なる．
// 短いラベル（I₁ = 3 A）を 15 度の間隔で並べると重なり，20 度では重ならない．
export const KCL_MIN_ANGLE_GAP = 20;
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

// 角度の入力を 0〜359 の整数へ直す．整数として読めないときは null を返す．
// 400 度や −90 度は，同じ向きを表す角度として受け取る．
function parseAngle(input) {
  const value = Rational.parse(String(input));
  if (value === null || !value.isInteger()) {
    return null;
  }
  const turn = BigInt(FULL_TURN);
  return Number(((BigInt(value.toFractionString()) % turn) + turn) % turn);
}

// 角度が近すぎる導線の組を，注意の文にして返す．0 度をまたぐ組も数える．
function closeAngleWarnings(branches) {
  const warnings = [];
  branches.forEach((first, index) => {
    for (const second of branches.slice(index + 1)) {
      const difference = Math.abs(first.angle - second.angle);
      if (Math.min(difference, FULL_TURN - difference) < KCL_MIN_ANGLE_GAP) {
        warnings.push(
          `${symbolText(first.symbol)} と ${symbolText(second.symbol)} の角度が近く，図で導線やラベルが重なります．` +
            `${KCL_MIN_ANGLE_GAP} 度以上離してください．`,
        );
      }
    }
  });
  return warnings;
}

// 設定から，すべての電流の値が定まったモデルを作る．
// 入力に誤りがあるときは ok が false になり，errors に理由が入る．
// errors の field は，誤りのある欄（value または angle）を表す．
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
        errors.push({ index, field: 'value', message: `${symbolText(symbol)} ${parsed.problem}` });
      }
    }
    const angle = parseAngle(item.angle);
    if (angle === null) {
      errors.push({ index, field: 'angle', message: `${symbolText(symbol)} の角度は，整数で入力してください．` });
    }
    return {
      index,
      symbol,
      known,
      direction: item.direction,
      unit: item.unit,
      angle,
      value,
      base: value === null ? null : toBase(value, item.unit),
    };
  });

  const unknown = branches[state.unknownIndex];
  const model = {
    ok: errors.length === 0,
    errors,
    warnings: errors.length === 0 ? closeAngleWarnings(branches) : [],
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

// 流入と流出を入れ替えた向き．
export function oppositeFlow(direction) {
  return direction === 'in' ? 'out' : 'in';
}

// 未知の電流が実際に流れる向きと大きさ．答えが負のときは，仮定と逆の向きで正の値になる．
export function actualUnknownFlow(model) {
  const { unknown, unknownSign } = model;
  return {
    direction: unknownSign < 0 ? oppositeFlow(unknown.direction) : unknown.direction,
    magnitude: unknown.value.abs(),
  };
}

// 求める電流を切り替えた設定を返す．model は，切り替える前の設定から作ったモデル．
// それまでの未知の電流は値の分かっている電流になるため，計算した値を入力値として入れる．
export function switchKclUnknown(state, model, nextIndex) {
  const previousIndex = state.unknownIndex;
  const branches = state.branches.map((branch, index) => {
    if (index !== previousIndex) {
      return branch;
    }
    if (!model.ok) {
      // 誤りがあって計算できないときは，空欄にして入力を求める．
      // 以前に入力した値を戻すと，利用者の知らない値で問題が変わるためである．
      return { ...branch, value: '' };
    }
    // 負の値は向きを反転して正の値に直す．入力欄は正の値だけを受け付けるためである．
    const flow = actualUnknownFlow(model);
    return {
      ...branch,
      direction: flow.direction,
      // 丸めた値を入れると回路の値が変わるため，計算した値をそのまま入れる．
      // 桁が入力の上限を超えるときは，次の計算で誤りとして知らせる．
      value: flow.magnitude.toExactDecimal(MAX_EXACT_DECIMALS) ?? '',
    };
  });
  return { ...state, branches, unknownIndex: nextIndex };
}

// 画面に出す注意を，出す場所ごとに分けて返す．
// 求める電流の値と符号は答えにあたるため，設定の欄（settings）には出さない．
// 負の答えを避ける方法は，解答の欄（answer）の中で伝える．
export function kclNotices(model) {
  const notices = { settings: [...model.warnings], answer: [] };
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
  const sector = FULL_TURN / size;
  const jitterMax = Math.floor((sector * 0.3) / ANGLE_STEP) * ANGLE_STEP;
  const offset = randomInt(random, 0, FULL_TURN / ANGLE_STEP - 1) * ANGLE_STEP;
  return Array.from({ length: size }, (_, index) => {
    const jitter = randomInt(random, -jitterMax / ANGLE_STEP, jitterMax / ANGLE_STEP) * ANGLE_STEP;
    return (((offset + Math.round(index * sector) + jitter) % FULL_TURN) + FULL_TURN) % FULL_TURN;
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
