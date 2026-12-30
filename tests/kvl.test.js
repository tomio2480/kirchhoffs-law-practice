import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rational } from '../js/core/rational.js';
import { stepsToText } from '../js/core/steps.js';
import { symbolText } from '../js/core/format.js';
import { defaultKvlState, computeKvl, evaluateSide, kvlNotices, randomKvlValues } from '../js/kvl/model.js';
import { deriveKvl } from '../js/kvl/derive.js';
import { kvlProblemText, kvlAnswerSteps, kvlSolutionSteps, kvlMatrixSteps } from '../js/kvl/text.js';
import { renderKvlSvg } from '../js/kvl/diagram.js';
import { partsWidth } from '../js/core/svg.js';
import { count, seededRandom, xmlProblem } from './helpers.js';

const LEFT = 0;
const MIDDLE = 1;
const RIGHT = 2;

// 既定の状態を複製し，edit で書き換えて返す．
function stateWith(edit = () => {}) {
  const state = structuredClone(defaultKvlState());
  edit(state);
  return state;
}

function setUnknowns(state, keys) {
  state.branches.forEach((branch, position) => {
    branch.source.unknown = keys.includes(`E${position}`);
    branch.resistor.unknown = keys.includes(`R${position}`);
    branch.current.unknown = keys.includes(`I${position}`);
  });
}

function currents(model) {
  return model.branches.map((branch) => branch.current.value.toFractionString());
}

// モデルの値が，第 1 法則の式と 3 つの閉回路の式をすべて満たすことを確かめる．
function assertKirchhoff(model) {
  const { kcl, loops, outer } = model.equations;
  for (const equation of [kcl, ...loops, outer]) {
    const left = evaluateSide(equation.lhs, model.values);
    const right = evaluateSide(equation.rhs, model.values);
    assert.equal(left.eq(right), true, `${equation.name} の式が成り立たない`);
  }
}

// モデルが立てた式を使わずに，別の解き方で電流を確かめる．
// 接続点 b を基準にした接続点 a の電位を求め，各枝路を上向きに流れる電流を出す．
// 抵抗の無い枝路があるときは，その枝路の起電力が電位を決める．
function upwardCurrentsByNodePotential(model) {
  const { ZERO, ONE } = Rational;
  const sum = (items, term) => items.reduce((total, item) => total.add(term(item)), ZERO);
  const emf = ({ source }) => {
    if (!source.present) {
      return ZERO;
    }
    return source.polarity === 'up' ? source.base : source.base.neg();
  };
  const resistive = model.branches.filter((branch) => branch.resistor.present);
  const direct = model.branches.filter((branch) => !branch.resistor.present);
  assert.ok(direct.length <= 1, '抵抗の無い枝路が 2 本以上あるのに解けている');
  const potential =
    direct.length === 1
      ? emf(direct[0])
      : sum(resistive, (branch) => emf(branch).div(branch.resistor.base)).div(
          sum(resistive, (branch) => ONE.div(branch.resistor.base)),
        );
  const upward = new Map(
    resistive.map((branch) => [branch.position, emf(branch).sub(potential).div(branch.resistor.base)]),
  );
  for (const branch of direct) {
    upward.set(branch.position, sum([...upward.values()], (value) => value).neg());
  }
  return upward;
}

function assertMatchesNodePotential(model) {
  const expected = upwardCurrentsByNodePotential(model);
  for (const { position, current } of model.branches) {
    const upward = current.direction === 'up' ? current.base : current.base.neg();
    assert.equal(
      upward.eq(expected.get(position)),
      true,
      `枝路 ${position} の電流が，電位から求めた値と一致しない: ${upward.toFractionString()} と ${expected.get(position).toFractionString()}`,
    );
  }
}

test('既定の回路は電流が 1 A，3 A，2 A（左・中央・右）になる', () => {
  const model = computeKvl(defaultKvlState());
  assert.equal(model.ok, true);
  assert.deepEqual(currents(model), ['1', '3', '2']);
  assert.deepEqual(model.branches.map((branch) => symbolText(branch.current.symbol)), ['I₁', 'I₃', 'I₂']);
  assertKirchhoff(model);
});

test('どの設定でも解はキルヒホッフの法則の式をすべて満たす', () => {
  const random = seededRandom(42);
  const pick = (items) => items[Math.floor(random() * items.length)];
  let solved = 0;
  for (let round = 0; round < 300; round += 1) {
    const state = stateWith((draft) => {
      draft.loops.forEach((loop) => {
        loop.direction = pick(['cw', 'ccw']);
      });
      draft.branches.forEach((branch) => {
        branch.source.present = random() < 0.7;
        branch.source.polarity = pick(['up', 'down']);
        branch.source.value = String(1 + Math.floor(random() * 30));
        branch.source.unit = pick(['V', 'mV', 'kV']);
        branch.resistor.present = random() < 0.8;
        branch.resistor.value = pick(['1', '2.5', '3', '4.7', '10']);
        branch.resistor.unit = pick(['ohm', 'kohm', 'Mohm']);
        branch.current.direction = pick(['up', 'down']);
        branch.current.unit = pick(['A', 'mA', 'uA']);
      });
    });
    const model = computeKvl(state);
    if (!model.ok) {
      continue;
    }
    solved += 1;
    assertKirchhoff(model);
    assertMatchesNodePotential(model);
    const derived = deriveKvl(model);
    assert.equal(derived.ok, true, '電流を未知とする途中式が作れない');
    for (const [key, value] of derived.values) {
      assert.equal(value.eq(model.values.get(key)), true, `途中式の ${key} が解と一致しない`);
    }
  }
  assert.ok(solved > 150, `解けた回路が少ない: ${solved}`);
});

test('下向きに置いた電源は，起電力が逆の符号で効く', () => {
  // 左は 14 V（上が正極）と 2 Ω，中央は 3 Ω，右は 6 V（下が正極）と 6 Ω．
  // 接続点 b を基準にした a の電位は (14/2 − 6/6) ÷ (1/2 + 1/3 + 1/6) = 6 V．
  // 上向きの電流は，左 (14 − 6)/2 = 4 A，中央 (0 − 6)/3 = −2 A，右 (−6 − 6)/6 = −2 A．
  const state = stateWith((draft) => {
    draft.branches[LEFT].source.value = '14';
    draft.branches[LEFT].resistor.value = '2';
    draft.branches[MIDDLE].resistor.value = '3';
    draft.branches[RIGHT].source.value = '6';
    draft.branches[RIGHT].source.polarity = 'down';
    draft.branches[RIGHT].resistor.value = '6';
  });
  // 既定の矢印は，左が上向き，中央が下向き，右が上向き．
  assert.deepEqual(currents(computeKvl(state)), ['4', '2', '-2']);
  state.branches[RIGHT].current.direction = 'down';
  assert.deepEqual(currents(computeKvl(state)), ['4', '2', '2']);
});

test('図の電源は，正極の側に長い線を描く', () => {
  const sources = (svg) =>
    [...svg.matchAll(/<g class="source">(.*?)<\/g>/g)].map(([, group]) =>
      [...group.matchAll(/<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)"/g)].map(([, x1, y, x2]) => ({
        y: Number(y),
        length: Number(x2) - Number(x1),
      })),
    );
  const longIsUpper = ([first, second]) => (first.y < second.y ? first.length > second.length : second.length > first.length);

  // 既定の回路は，左と右の枝路に上が正極の電源を持つ．
  const upward = sources(renderKvlSvg(computeKvl(defaultKvlState())));
  assert.deepEqual(upward.map(longIsUpper), [true, true]);
  const flipped = stateWith((draft) => {
    draft.branches[RIGHT].source.polarity = 'down';
  });
  assert.deepEqual(sources(renderKvlSvg(computeKvl(flipped))).map(longIsUpper), [true, false]);
});

test('求める電流が負になる注意は，解答の欄へ出す分に入れる', () => {
  // 既定の回路で中央の矢印を上向きにすると，I₃ = −3 A になる．
  const state = stateWith((draft) => {
    draft.branches[MIDDLE].current.direction = 'up';
  });
  const asked = kvlNotices(computeKvl(state));
  assert.deepEqual(asked.settings, []);
  assert.equal(asked.answer.length, 1);
  assert.match(asked.answer[0], /^I₃ は負の値です．/);

  // 電流を既知として図に示す出題では，値を伏せる必要が無い．
  setUnknowns(state, ['E0']);
  const shown = kvlNotices(computeKvl(state));
  assert.equal(shown.settings.filter((text) => text.startsWith('I₃ は負の値です．')).length, 1);
  assert.deepEqual(shown.answer, []);
});

test('抵抗だけの枝路 3 本では電流が流れない', () => {
  const model = computeKvl(
    stateWith((draft) => {
      draft.branches.forEach((branch) => {
        branch.source.present = false;
      });
    }),
  );
  assert.equal(model.ok, true);
  assert.deepEqual(currents(model), ['0', '0', '0']);
});

test('抵抗の無い電源が並ぶ回路は，電流が定まらないと知らせる', () => {
  const model = computeKvl(
    stateWith((draft) => {
      draft.branches[LEFT].resistor.present = false;
      draft.branches[RIGHT].resistor.present = false;
    }),
  );
  assert.equal(model.ok, false);
  assert.match(model.errors[0].message, /1 つに定まりません/);
});

test('不正な値と重複した添字を誤りとして返す', () => {
  const model = computeKvl(
    stateWith((draft) => {
      draft.branches[LEFT].source.value = '0';
      draft.branches[MIDDLE].resistor.value = 'x';
      draft.branches[RIGHT].sub = '1';
    }),
  );
  assert.equal(model.ok, false);
  assert.equal(model.errors.length, 3);
});

test('途中式は第 1 法則の式 1 本と第 2 法則の式 2 本を立てる', () => {
  const model = computeKvl(defaultKvlState());
  const text = stepsToText(kvlSolutionSteps(model));
  for (const line of [
    'I₁ + I₂ = I₃  …①',
    'R₁I₁ + R₃I₃ = E₁',
    '4I₁ + 2I₃ = 10  …②',
    'R₂I₂ + R₃I₃ = E₂',
    'I₂ + 2I₃ = 8  …③',
    'I₃ = I₁ + I₂  …④',
    'I₁ = 1 A',
    'I₂ = 2 A',
    'I₃ = 3 A',
  ]) {
    assert.ok(text.includes(line), `途中式に「${line}」が無い:\n${text}`);
  }
});

test('閉回路をたどる向きを変えると式の符号が変わる', () => {
  const model = computeKvl(
    stateWith((draft) => {
      draft.loops[0].direction = 'ccw';
    }),
  );
  const text = stepsToText(kvlSolutionSteps(model));
  assert.ok(text.includes('−R₃I₃ − R₁I₁ = −E₁'), text);
  assert.deepEqual(currents(model), ['1', '3', '2']);
});

test('添字の割り当てを変えると量記号が入れ替わる', () => {
  const model = computeKvl(
    stateWith((draft) => {
      draft.branches[MIDDLE].sub = '2';
      draft.branches[RIGHT].sub = '3';
    }),
  );
  const text = stepsToText(kvlSolutionSteps(model));
  assert.ok(text.includes('I₁ + I₃ = I₂  …①'), text);
});

test('接頭語つきの単位は基本単位へそろえてから解く', () => {
  const model = computeKvl(
    stateWith((draft) => {
      draft.branches.forEach((branch) => {
        branch.resistor.unit = 'kohm';
        branch.current.unit = 'mA';
      });
    }),
  );
  assert.deepEqual(currents(model), ['1', '3', '2']);
  const text = stepsToText(kvlSolutionSteps(model));
  assert.ok(text.includes('R₁ = 4 kΩ = 4000 Ω'), text);
  assert.ok(text.includes('I₁ = 0.001 A = 1 mA'), text);
});

test('負の電流は矢印と逆向きであることを解答に示す', () => {
  const model = computeKvl(
    stateWith((draft) => {
      draft.branches[RIGHT].source.value = '2';
    }),
  );
  assert.equal(model.branches[RIGHT].current.value.sign(), -1);
  const answer = stepsToText(kvlAnswerSteps(model));
  assert.match(answer, /I₂ は負の値なので，実際の電流は図の矢印と逆向きに流れる．/);
  assertKirchhoff(model);
});

test('抵抗と電流を未知にした出題でも途中式から値が定まる', () => {
  const model = computeKvl(stateWith((draft) => setUnknowns(draft, ['R1', 'I1', 'I2'])));
  const derived = deriveKvl(model);
  assert.equal(derived.ok, true);
  assert.equal(derived.values.get('R1').toFractionString(), '2');
  assert.equal(derived.values.get('I1').toFractionString(), '3');
  assert.equal(derived.values.get('I2').toFractionString(), '2');
  const text = stepsToText(derived.steps);
  assert.ok(text.includes('外側の閉回路'), text);
});

test('途中式の文と式は読みやすい形に整える', () => {
  const standard = stepsToText(kvlSolutionSteps(computeKvl(defaultKvlState())));
  assert.ok(standard.includes('接続点 a に第 1 法則を適用する．'), standard);
  assert.doesNotMatch(standard, /， /);

  const fractional = computeKvl(
    stateWith((draft) => {
      draft.branches[LEFT].source.value = '7';
    }),
  );
  assert.ok(stepsToText(kvlSolutionSteps(fractional)).includes('I₁ = (15/7)/6 = 5/14 ≈ 0.357'));

  const resistorUnknown = computeKvl(stateWith((draft) => setUnknowns(draft, ['R1', 'I1', 'I2'])));
  const text = stepsToText(kvlSolutionSteps(resistorUnknown));
  assert.ok(text.includes('I₂ = 2  …①'), text);
  assert.doesNotMatch(text, /−I₂ = −2/);
  assert.equal(count(text, /I₂ = 2\n/g), 0, '同じ式を 2 回書いている');
  assert.ok(text.indexOf('R₃ = 2 Ω') < text.lastIndexOf('I₃ = 3 A'), '答えを問題文と同じ順に並べる');
});

test('起電力を未知にした出題でも途中式から値が定まる', () => {
  const model = computeKvl(stateWith((draft) => setUnknowns(draft, ['E2', 'I0', 'I2'])));
  const derived = deriveKvl(model);
  assert.equal(derived.ok, true);
  assert.equal(derived.values.get('E2').toFractionString(), '8');
  const problem = kvlProblemText(model);
  assert.match(problem, /I₃ = 3 A である．/);
  assert.match(problem, /起電力 E₂ \[V\] と電流 I₁，I₂ \[A\] を求めなさい．/);
});

test('答えが 1 つに定まらない未知量の組は出題できないと知らせる', () => {
  for (const keys of [['R0', 'R1', 'R2'], ['E0', 'R0', 'I0'], ['I0', 'I1', 'I2', 'R1']]) {
    const model = computeKvl(stateWith((draft) => setUnknowns(draft, keys)));
    const derived = deriveKvl(model);
    assert.equal(derived.ok, false, `未知量 ${keys} が解けてしまう`);
    assert.match(derived.reason, /1 つに定まりません/);
  }
});

test('未知量を選ばないときは求める量が無いと知らせる', () => {
  const model = computeKvl(stateWith((draft) => setUnknowns(draft, [])));
  const derived = deriveKvl(model);
  assert.equal(derived.ok, false);
  assert.match(derived.reason, /1 つ以上/);
});

test('問題文は既知の値を並べ，求める量を種類ごとにまとめる', () => {
  const model = computeKvl(defaultKvlState());
  assert.equal(
    kvlProblemText(model),
    '図の回路において，E₁ = 10 V，E₂ = 8 V，R₁ = 4 Ω，R₂ = 1 Ω，R₃ = 2 Ω である．' +
      'キルヒホッフの法則を用いて，電流 I₁，I₂，I₃ [A] を求めなさい．ただし，電流は図の矢印の向きを正とする．',
  );
  const mixed = computeKvl(
    stateWith((draft) => {
      draft.branches[LEFT].current.unit = 'mA';
    }),
  );
  assert.match(kvlProblemText(mixed, { ending: 'yo' }), /電流 I₁ \[mA\]，I₂ \[A\]，I₃ \[A\] を求めよ．/);
});

test('行列による解法はクラメルの公式で同じ答えを出す', () => {
  const model = computeKvl(defaultKvlState());
  const text = stepsToText(kvlMatrixSteps(model));
  for (const line of [
    '(1 1 −1; 4 0 2; 0 1 2)(I₁; I₂; I₃) = (0; 10; 8)',
    'Δ = |1 1 −1; 4 0 2; 0 1 2|',
    '= −14',
    'Δ₁ = |0 1 −1; 10 0 2; 8 1 2| = −14',
    'I₁ = Δ₁/Δ = (−14)/(−14) = 1 A',
    'I₂ = Δ₂/Δ = (−28)/(−14) = 2 A',
    'I₃ = Δ₃/Δ = (−42)/(−14) = 3 A',
  ]) {
    assert.ok(text.includes(line), `行列の解法に「${line}」が無い:\n${text}`);
  }
});

test('行列式の展開は 1 項を 1 行に分け，長い式が 1 行に並ばないようにする', () => {
  const model = computeKvl(defaultKvlState());
  const lines = stepsToText(kvlMatrixSteps(model))
    .split('\n')
    .map((line) => line.trim());
  for (const line of ['= 1 × (0 × 2 − 2 × 1)', '− 1 × (4 × 2 − 2 × 0)', '+ (−1) × (4 × 1 − 0 × 0)', '= −14']) {
    assert.ok(lines.includes(line), `展開の行「${line}」が無い:\n${lines.join('\n')}`);
  }
});

test('未知量が 3 つの電流でないときは，行列による解法を出さない', () => {
  const model = computeKvl(stateWith((draft) => setUnknowns(draft, ['R1', 'I1', 'I2'])));
  assert.equal(kvlMatrixSteps(model), null);
});

test('図は電源・抵抗・電流の矢印を描き，未知の値を伏せる', () => {
  const model = computeKvl(defaultKvlState());
  const svg = renderKvlSvg(model);
  assert.equal(xmlProblem(svg), null);
  assert.equal(count(svg, /class="resistor"/g), 3);
  assert.equal(count(svg, /class="source"/g), 2);
  assert.equal(count(svg, /class="arrow"/g), 3);
  assert.equal(count(svg, /class="node"/g), 2);
  assert.match(svg, /=\u00a010\u00a0V/);
  assert.match(svg, /=\u00a04\u00a0Ω/);
  assert.doesNotMatch(svg, /\u00a0A</);
  assert.doesNotMatch(svg, /opacity/);
  assert.doesNotMatch(svg, /class="loop"/);
  assert.match(renderKvlSvg(model, { showAnswer: true }), /=\u00a03\u00a0A/);
});

test('量記号のみの図でも，答えを書き込むと未知量の値を示す', () => {
  const svg = renderKvlSvg(computeKvl(defaultKvlState()), { labelMode: 'symbol', showAnswer: true });
  assert.match(svg, /=\u00a03\u00a0A/);
  assert.doesNotMatch(svg, /=\u00a010\u00a0V/);
});

// 図から，量記号ごとのラベルの位置と中身を取り出す．接続点や閉回路の名前は量記号でないため除く．
function figureLabels(svg) {
  const labels = new Map();
  for (const [, x, anchor, inner] of svg.matchAll(/<text x="([-\d.]+)" y="[-\d.]+" text-anchor="(\w+)"[^>]*>(.*?)<\/text>/g)) {
    const symbol = inner.match(
      /^<tspan font-style="italic"[^>]*>([^<]+)<\/tspan><tspan [^>]*>([^<]+)<\/tspan>(?:<tspan[^>]*>([^<]*)<\/tspan>)?$/,
    );
    if (symbol) {
      const [, base, sub, rest = ''] = symbol;
      labels.set(`${base}${sub}`, {
        x: Number(x),
        anchor,
        parts: [
          { kind: 'sym', base, sub },
          { kind: 'text', text: rest },
        ],
      });
    }
  }
  return labels;
}

// 枝路の中心線の x 座標を，抵抗の長方形から左・中央・右の順に求める．
function branchCenters(svg) {
  return [...svg.matchAll(/class="resistor" x="([-\d.]+)" y="[-\d.]+" width="([\d.]+)"/g)].map(
    ([, x, width]) => Number(x) + Number(width) / 2,
  );
}

// 既定の回路で，枝路ごとに図へ出る量記号．左・中央・右の順．中央の枝路には電源が無い．
const DEFAULT_LABEL_GROUPS = [
  ['I1', 'R1', 'E1'],
  ['I3', 'R3'],
  ['I2', 'R2', 'E2'],
];
// 部品のうち最も幅の広い，電源の長い線の半分の長さ．
const WIDEST_PART_HALF = 18;

test('図では，同じ枝路の量記号が縦にそろう', () => {
  const model = computeKvl(defaultKvlState());
  for (const options of [{}, { showAnswer: true }, { labelMode: 'symbol' }, { unknownStyle: 'blank' }]) {
    const svg = renderKvlSvg(model, options);
    const labels = figureLabels(svg);
    const centers = branchCenters(svg);
    const offsets = DEFAULT_LABEL_GROUPS.map((names, position) => {
      const starts = names.map((name) => {
        const label = labels.get(name);
        assert.equal(label.anchor, 'start', `${name} が左端でそろえられていない`);
        return label.x;
      });
      assert.equal(new Set(starts).size, 1, `${names.join('・')} の左端がそろっていない: ${starts.join(', ')}`);
      return starts[0] - centers[position];
    });
    assert.equal(offsets[0] > WIDEST_PART_HALF, true, `ラベルが部品に重なる: ${offsets[0]}`);
    assert.equal(new Set(offsets).size, 1, `枝路によって部品とラベルの間隔が違う: ${offsets.join(', ')}`);
  }
});

test('図の枝路は，ラベルが短ければ等間隔に並ぶ', () => {
  const centers = branchCenters(renderKvlSvg(computeKvl(defaultKvlState())));
  assert.equal(centers[1] - centers[0], centers[2] - centers[1]);
});

test('図の長いラベルは，右隣の枝路に重ならない．枝路は等間隔のまま広がる', () => {
  const regular = branchCenters(renderKvlSvg(computeKvl(defaultKvlState())));
  const longLabels = {
    左の枝路: (draft) => {
      draft.branches[LEFT].source.value = '123456.123456';
      draft.branches[LEFT].source.unit = 'mV';
    },
    中央の枝路: (draft) => {
      draft.branches[MIDDLE].resistor.value = '123456.123456';
      draft.branches[MIDDLE].resistor.unit = 'kohm';
    },
  };
  for (const [place, edit] of Object.entries(longLabels)) {
    const model = computeKvl(stateWith(edit));
    assert.equal(model.ok, true);
    const svg = renderKvlSvg(model, { showAnswer: true });
    assert.equal(xmlProblem(svg), null);
    const labels = figureLabels(svg);
    const centers = branchCenters(svg);
    DEFAULT_LABEL_GROUPS.slice(0, 2).forEach((names, position) => {
      const limit = centers[position + 1] - WIDEST_PART_HALF;
      for (const name of names) {
        const label = labels.get(name);
        const end = label.x + partsWidth(label.parts);
        assert.equal(end < limit, true, `${place}が長いとき，${name} のラベルが右隣の枝路に重なる: ${end} >= ${limit}`);
      }
    });
    assert.equal(centers[1] - centers[0] > regular[1] - regular[0], true, `${place}が長いのに，枝路の間隔が広がっていない`);
    assert.equal(centers[1] - centers[0], centers[2] - centers[1], `${place}が長いとき，枝路が等間隔でない`);
  }
});

test('小数点以下が 6 桁を超える入力は，量を示して誤りとして返す', () => {
  const model = computeKvl(
    stateWith((draft) => {
      draft.branches[LEFT].resistor.value = '4.0000001';
    }),
  );
  assert.equal(model.ok, false);
  assert.deepEqual(model.errors.map((error) => error.key), ['R0']);
  assert.match(model.errors[0].message, /R₁ の値は，小数点以下 6 桁まで/);
});

test('図に閉回路の向きを描ける', () => {
  const model = computeKvl(
    stateWith((draft) => {
      draft.showLoops = true;
    }),
  );
  const svg = renderKvlSvg(model);
  assert.equal(xmlProblem(svg), null);
  assert.equal(count(svg, /class="loop"/g), 2);
  assert.match(svg, />Ⅰ</);
  assert.match(svg, />Ⅱ</);
});

test('おまかせの数値は電流が整数になる組を選ぶ', () => {
  const random = seededRandom(5);
  for (let round = 0; round < 5; round += 1) {
    const model = computeKvl(randomKvlValues(defaultKvlState(), random));
    assert.equal(model.ok, true);
    for (const branch of model.branches) {
      assert.equal(branch.current.value.isInteger(), true, `電流が整数でない: ${currents(model)}`);
      assert.equal(branch.current.value.sign(), 1);
    }
    assertKirchhoff(model);
  }
});

test('既知として示す電流が割り切れないときは注意を返す', () => {
  const model = computeKvl(
    stateWith((draft) => {
      draft.branches[LEFT].source.value = '7';
      setUnknowns(draft, ['I1', 'I2']);
    }),
  );
  assert.equal(model.ok, true);
  assert.equal(model.branches[LEFT].current.value.isInteger(), false);
  assert.match(model.warnings.join(''), /I₁ は割り切れない値/);
});
