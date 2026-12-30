import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rational } from '../js/core/rational.js';
import { stepsToHtml, stepsToText } from '../js/core/steps.js';
import {
  defaultKclState,
  computeKcl,
  kclNotices,
  randomKclValues,
  randomKclAngles,
  resizeKclBranches,
} from '../js/kcl/model.js';
import { kclProblemText, kclAnswerSteps, kclSolutionSteps } from '../js/kcl/text.js';
import { renderKclSvg } from '../js/kcl/diagram.js';
import { count, seededRandom, xmlProblem } from './helpers.js';

function stateWith(overrides = {}, branches = null) {
  const state = defaultKclState();
  return { ...state, ...overrides, branches: branches ?? state.branches };
}

const branch = (direction, value, unit = 'A', angle = 0) => ({ direction, value, unit, angle });

// 図の値が第 1 法則を満たすこと（流入の和 = 流出の和）を確かめる．
function assertBalanced(model) {
  const total = (direction) =>
    model.branches
      .filter((item) => item.direction === direction)
      .reduce((sum, item) => sum.add(item.base), Rational.ZERO);
  assert.equal(total('in').eq(total('out')), true, '流入の和と流出の和が一致しない');
}

test('既定の設定は未知の電流を残りの値から求める', () => {
  const model = computeKcl(defaultKclState());
  assert.equal(model.ok, true);
  assert.equal(model.unknown.symbol.sub, '4');
  assert.equal(model.unknown.value.toFractionString(), '1');
  assertBalanced(model);
});

test('単位が混ざっていても基本単位で釣り合う', () => {
  const model = computeKcl(
    stateWith({ unknownIndex: 2 }, [branch('in', '1.2', 'A'), branch('out', '500', 'mA'), branch('out', '', 'mA')]),
  );
  assert.equal(model.unknown.value.toFractionString(), '700');
  assertBalanced(model);
});

test('未知の電流が負になる設定を警告つきで受け入れる', () => {
  const model = computeKcl(
    stateWith({ unknownIndex: 2 }, [branch('in', '1'), branch('out', '3'), branch('out', '')]),
  );
  assert.equal(model.ok, true);
  assert.equal(model.unknown.value.toFractionString(), '-2');
  assert.equal(model.unknownSign, -1);
  assertBalanced(model);
});

test('数値でない入力や 0 以下の値は誤りとして返す', () => {
  const model = computeKcl(
    stateWith({ unknownIndex: 2 }, [branch('in', 'abc'), branch('out', '-1'), branch('out', '')]),
  );
  assert.equal(model.ok, false);
  assert.equal(model.errors.length, 2);
  assert.match(model.errors[0].message, /I₁/);
});

test('小数点以下が 6 桁を超える入力は誤りとして返す', () => {
  const model = computeKcl(
    stateWith({ unknownIndex: 2 }, [branch('in', '0.1234567'), branch('out', '1'), branch('out', '')]),
  );
  assert.equal(model.ok, false);
  assert.match(model.errors[0].message, /I₁ の値は，小数点以下 6 桁まで/);
});

test('導線の本数を変えても未知の電流の位置を保つ', () => {
  const grown = resizeKclBranches(defaultKclState(), 6, seededRandom(3));
  assert.equal(grown.branches.length, 6);
  assert.equal(grown.unknownIndex, 3);
  const shrunk = resizeKclBranches(defaultKclState(), 3, seededRandom(3));
  assert.equal(shrunk.branches.length, 3);
  assert.equal(shrunk.unknownIndex, 2);
  assert.equal(computeKcl(shrunk).ok, true);
});

test('問題文は既知の値と求める量を並べる', () => {
  const model = computeKcl(defaultKclState());
  assert.equal(
    kclProblemText(model),
    '図の接続点 P において，電流 I₁ = 3 A，I₂ = 2 A，I₃ = 4 A が図の矢印の向きに流れている．電流 I₄ [A] を求めなさい．',
  );
  assert.equal(
    kclProblemText(model, { unitNotation: 'bracket', ending: 'yo', punctuation: 'ten-maru' }),
    '図の接続点 P において、電流 I₁ = 3 [A]、I₂ = 2 [A]、I₃ = 4 [A] が図の矢印の向きに流れている。電流 I₄ [A] を求めよ。',
  );
});

test('矢印を描かない出題では大きさと向きを問う', () => {
  const model = computeKcl(stateWith({ showUnknownArrow: false }));
  assert.match(kclProblemText(model), /電流 I₄ の大きさ \[A\] と向きを求めなさい．$/);
  const solution = stepsToText(kclSolutionSteps(model));
  assert.match(solution, /I₄ を接続点から流出する向きと仮定する．/);
  assert.match(solution, /仮定のとおり/);
});

test('途中式は流入の和 = 流出の和から始める', () => {
  const text = stepsToText(kclSolutionSteps(computeKcl(defaultKclState())));
  for (const line of ['I₁ + I₂ = I₃ + I₄  …①', 'I₄ = I₁ + I₂ − I₃', 'I₄ = 3 + 2 − 4 = 1 A', 'I₁ + I₂ − I₃ − I₄ = 0']) {
    assert.ok(text.includes(line), `途中式に「${line}」が無い:\n${text}`);
  }
});

test('単位が混ざるときは途中式で単位をそろえる', () => {
  const model = computeKcl(
    stateWith({ unknownIndex: 2 }, [branch('in', '1.2', 'A'), branch('out', '500', 'mA'), branch('out', '', 'mA')]),
  );
  const text = stepsToText(kclSolutionSteps(model));
  assert.ok(text.includes('I₁ = 1.2 A = 1200 mA'), text);
  assert.ok(text.includes('I₃ = 1200 − 500 = 700 mA'), text);
});

test('単位をそろえた値は，桁が多くても丸めずに等号で結ぶ', () => {
  const model = computeKcl(
    stateWith({ unknownIndex: 2 }, [branch('in', '1.2345', 'uA'), branch('in', '2', 'A'), branch('out', '', 'A')]),
  );
  const text = stepsToText(kclSolutionSteps(model));
  assert.ok(text.includes('I₁ = 1.2345 μA = 0.0000012345 A'), text);
  assert.ok(text.includes('I₃ = 0.0000012345 + 2 = 2.0000012345 A'), text);
  assert.doesNotMatch(text, /≈/);
});

test('負の答えは矢印と逆向きであることを解答に示す', () => {
  const model = computeKcl(
    stateWith({ unknownIndex: 2 }, [branch('in', '1'), branch('out', '3'), branch('out', '')]),
  );
  const answer = stepsToText(kclAnswerSteps(model));
  assert.ok(answer.includes('I₃ = −2 A'), answer);
  assert.match(answer, /図の矢印と逆向きに 2 A/);
});

test('設定の欄へ出す注意は，求める電流の値にも符号にも触れない', () => {
  const negative = computeKcl(stateWith({ unknownIndex: 2 }, [branch('in', '1'), branch('out', '3'), branch('out', '')]));
  const zero = computeKcl(stateWith({ unknownIndex: 2 }, [branch('in', '3'), branch('out', '3'), branch('out', '')]));
  assert.equal(negative.unknownSign, -1);
  assert.equal(zero.unknownSign, 0);
  for (const model of [negative, zero, computeKcl(defaultKclState())]) {
    assert.deepEqual(kclNotices(model).settings, []);
  }
});

test('負の答えを避ける方法は，解答の欄へ出す注意として返す', () => {
  const branches = [branch('in', '1'), branch('out', '3'), branch('out', '')];
  const notices = kclNotices(computeKcl(stateWith({ unknownIndex: 2 }, branches)));
  assert.equal(notices.answer.length, 1);
  assert.match(notices.answer[0], /「向き」を切り替えると/);
  // 矢印を描かない出題では，向きも答えに含まれる．切り替える矢印が無いため，注意を出さない．
  assert.deepEqual(kclNotices(computeKcl(stateWith({ unknownIndex: 2, showUnknownArrow: false }, branches))).answer, []);
  assert.deepEqual(kclNotices(computeKcl(defaultKclState())).answer, []);
});

test('矢印を描かない出題の解答用の図は，実際の向きの矢印と大きさを示す', () => {
  // 流入 1 A と流出 3 A．残りの導線を流出と仮定すると −2 A，すなわち 2 A の流入になる．
  const assumedOut = [branch('in', '1', 'A', 180), branch('out', '3', 'A', 0), branch('out', '', 'A', 270)];
  const model = computeKcl(stateWith({ unknownIndex: 2, showUnknownArrow: false }, assumedOut));
  assert.equal(model.unknown.value.toFractionString(), '-2');
  assert.equal(count(renderKclSvg(model), /class="arrow"/g), 2);

  const answered = renderKclSvg(model, { showAnswer: true });
  assert.equal(xmlProblem(answered), null);
  assert.equal(count(answered, /class="arrow"/g), 3);
  assert.match(answered, /=\u00a02\u00a0A/);
  assert.doesNotMatch(answered, /−/);
  assert.match(answered, /I₃ = 2 A が流入/);

  // 流入の矢印を描いて出題したときの解答用の図と，同じ図になる．
  const drawnIn = [branch('in', '1', 'A', 180), branch('out', '3', 'A', 0), branch('in', '', 'A', 270)];
  const reference = computeKcl(stateWith({ unknownIndex: 2 }, drawnIn));
  assert.equal(reference.unknown.value.toFractionString(), '2');
  assert.equal(answered, renderKclSvg(reference, { showAnswer: true }));
});

test('矢印を描かない出題で答えが 0 のとき，解答用の図に矢印を足さない', () => {
  const model = computeKcl(
    stateWith({ unknownIndex: 2, showUnknownArrow: false }, [branch('in', '3', 'A', 180), branch('out', '3', 'A', 0), branch('out', '', 'A', 270)]),
  );
  const answered = renderKclSvg(model, { showAnswer: true });
  assert.equal(count(answered, /class="arrow"/g), 2);
  assert.match(answered, /=\u00a00\u00a0A/);
  assert.match(answered, /I₃ = 0 A で電流は流れない/);
});

test('図は導線の本数だけ線を描き，未知の値を伏せる', () => {
  const model = computeKcl(defaultKclState());
  const svg = renderKclSvg(model);
  assert.equal(xmlProblem(svg), null);
  assert.equal(count(svg, /class="wire"/g), 4);
  assert.equal(count(svg, /class="arrow"/g), 4);
  assert.match(svg, /<svg[^>]*role="img"/);
  assert.match(svg, /=\u00a03\u00a0A/);
  assert.doesNotMatch(svg, /=\u00a01\u00a0A/);
  assert.doesNotMatch(svg, /opacity/);
  const answered = renderKclSvg(model, { showAnswer: true });
  assert.match(answered, /=\u00a01\u00a0A/);
});

test('図の表記の設定を反映する', () => {
  const model = computeKcl(stateWith({ showUnknownArrow: false }));
  const svg = renderKclSvg(model, { unitNotation: 'bracket', unknownStyle: 'question', arrowColor: 'black' });
  assert.equal(count(svg, /class="arrow"/g), 3);
  assert.match(svg, /3\u00a0\[A\]/);
  assert.match(svg, /=\u00a0\?/);
  assert.doesNotMatch(svg, /#5588bb/);
  const symbolOnly = renderKclSvg(model, { labelMode: 'symbol' });
  assert.doesNotMatch(symbolOnly, /\u00a0A</);
});

test('量記号のみの図でも，答えを書き込むと未知量の値を示す', () => {
  const svg = renderKclSvg(computeKcl(defaultKclState()), { labelMode: 'symbol', showAnswer: true });
  assert.match(svg, /=\u00a01\u00a0A/);
  assert.doesNotMatch(svg, /=\u00a03\u00a0A/);
});

test('空欄で示す未知量の単位は，単位の書き方に従う', () => {
  const model = computeKcl(stateWith());
  const plain = renderKclSvg(model, { unknownStyle: 'blank' });
  const bracket = renderKclSvg(model, { unknownStyle: 'blank', unitNotation: 'bracket' });
  assert.match(plain, /\)\u00a0A</);
  assert.match(bracket, /\)\u00a0\[A\]</);
});

test('接続点の名前に含まれる記号は，図と途中式でエスケープする', () => {
  const model = computeKcl(stateWith({ nodeName: '<b>&"' }));
  const svg = renderKclSvg(model);
  assert.equal(xmlProblem(svg), null);
  assert.doesNotMatch(svg, /<b>/);
  assert.match(svg, /&lt;b&gt;&amp;&quot;/);
  assert.doesNotMatch(stepsToHtml(kclSolutionSteps(model)), /<b>/);
});

test('おまかせの数値は正の整数で，未知の電流も正になる', () => {
  const random = seededRandom(7);
  for (let round = 0; round < 20; round += 1) {
    const model = computeKcl(randomKclValues(defaultKclState(), random));
    assert.equal(model.ok, true);
    assert.equal(model.unknown.value.sign(), 1);
    assert.equal(model.branches.every((item) => item.value.isInteger()), true);
    assertBalanced(model);
  }
});

test('おまかせの角度は導線どうしが重ならない', () => {
  const random = seededRandom(11);
  for (const size of [3, 4, 5, 6]) {
    const angles = randomKclAngles(size, random).sort((a, b) => a - b);
    assert.equal(angles.length, size);
    angles.forEach((angle, index) => {
      const next = angles[(index + 1) % size] + (index === size - 1 ? 360 : 0);
      assert.ok(next - angle >= 20, `角度の間隔が狭い: ${angles}`);
      assert.ok(angle >= 0 && angle < 360);
    });
  }
});
