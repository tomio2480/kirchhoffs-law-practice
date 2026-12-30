import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rational } from '../js/core/rational.js';
import { sym, num, op, neg, unit, frac, paren, matrix, tag, sumTokens, toText, toMathML } from '../js/core/expr.js';
import { stepsToText, stepsToHtml, para, eq } from '../js/core/steps.js';
import { linEq, solveNumeric, determinant, solveWithSteps, makeTagger } from '../js/core/linsolve.js';

const r = (text) => Rational.parse(text);
const I = (sub) => sym('I', sub);

test('式を 1 行の文字列にする', () => {
  const tokens = [num('4'), I(1), op('+'), num('2'), paren([I(1), op('+'), I(2)]), op('='), num('10'), tag('②')];
  assert.equal(toText(tokens), '4I₁ + 2(I₁ + I₂) = 10  …②');
  assert.equal(toText([I(1), op('='), frac([num('5')], [num('13')]), op('≈'), num('0.385'), unit('A')]), 'I₁ = 5/13 ≈ 0.385 A');
  assert.equal(toText([num('3'), unit('kohm')], { unitNotation: 'bracket' }), '3 [kΩ]');
  assert.equal(toText([frac([num('1'), op('+'), num('2')], [num('3')])]), '(1 + 2)/3');
  assert.equal(toText([matrix([[[num('1')], [num('2')]], [[num('3')], [num('4')]]], 'det')]), '|1 2; 3 4|');
});

test('式を MathML にする', () => {
  const markup = toMathML([num('−2'), I(1), op('='), frac([num('1')], [num('3')]), unit('A')]);
  assert.match(markup, /^<math display="block">/);
  assert.match(markup, /<mo[^>]*>−<\/mo><mn>2<\/mn>/);
  assert.match(markup, /<msub><mi>I<\/mi><mn>1<\/mn><\/msub>/);
  assert.match(markup, /<mfrac><mrow><mn>1<\/mn><\/mrow><mrow><mn>3<\/mn><\/mrow><\/mfrac>/);
  assert.match(markup, /<mi mathvariant="normal">A<\/mi>/);
  assert.match(toMathML([matrix([[[num('1')]], [[num('2')]]])], { display: 'inline' }), /^<math><mrow><mo>\(<\/mo><mtable>/);
});

test('引き算の「−」には，減算であることを intent で示す', () => {
  // 読み上げは，元素記号と同じ字の量記号（I など）に挟まれた「−」を，化学式の単結合として読む．
  const minus = /<mo intent="minus">−<\/mo>/g;
  const kcl = toMathML([I(4), op('='), I(1), op('+'), I(2), op('−'), I(3)]);
  assert.equal(kcl.match(minus)?.length, 1);
  assert.match(kcl, /<mo>=<\/mo>/);
  assert.match(kcl, /<mo>\+<\/mo>/);
  // 項の和から作った式でも，同じ印が付く．
  const sum = toMathML(sumTokens([
    { coef: r('1'), body: [I(1)] },
    { coef: r('-1'), body: [I(2)] },
    { coef: r('-2'), body: [I(3)] },
  ]));
  assert.equal(sum.match(minus)?.length, 2);
  // 符号の「−」は引き算ではないため，印を付けない．
  assert.equal(toMathML([neg(), I(1)], { display: 'inline' }), '<math><mo form="prefix">−</mo><msub><mi>I</mi><mn>1</mn></msub></math>');
  assert.doesNotMatch(toMathML([num('−2')]), /intent/);
});

test('文字列に含まれる記号を MathML と HTML でエスケープする', () => {
  assert.match(toMathML([sym('I', '<1>')]), /&lt;1&gt;/);
  assert.match(stepsToHtml([para('a < b & c')]), /a &lt; b &amp; c/);
});

test('途中式を文字列と HTML の両方へ出力する', () => {
  const steps = [para('式', [I(3)], 'を求める．'), eq([I(3), op('='), num('3')], '①')];
  assert.equal(stepsToText(steps), '式 I₃ を求める．\n  I₃ = 3  …①');
  const html = stepsToHtml(steps);
  assert.match(html, /<p>式<math>.*<\/math>を求める．<\/p>/);
  assert.match(html, /<div class="eq"><math display="block">/);
});

test('連立一次方程式を誤差なく解く', () => {
  const keys = ['x', 'y'];
  const eqs = [linEq({ x: r('2'), y: r('3') }, r('8')), linEq({ x: r('1'), y: r('-1') }, r('-1'))];
  const solution = solveNumeric(eqs, keys);
  assert.equal(solution.get('x').toFractionString(), '1');
  assert.equal(solution.get('y').toFractionString(), '2');
  const singular = [linEq({ x: r('1'), y: r('1') }, r('2')), linEq({ x: r('2'), y: r('2') }, r('4'))];
  assert.equal(solveNumeric(singular, keys), null);
});

test('3 次までの行列式を求める', () => {
  const rows = [['1', '1', '-1'], ['4', '0', '2'], ['0', '1', '2']].map((row) => row.map(r));
  assert.equal(determinant(rows).toFractionString(), '-14');
  assert.equal(determinant([[r('2'), r('3')], [r('1'), r('-1')]]).toFractionString(), '-5');
});

function standardSystem() {
  const symbols = new Map([['I1', I(1)], ['I2', I(2)], ['I3', I(3)]]);
  const tagger = makeTagger();
  const items = [
    { eq: linEq({ I1: r('1'), I2: r('1'), I3: r('-1') }, r('0')), tag: tagger() },
    { eq: linEq({ I1: r('4'), I3: r('2') }, r('10')), tag: tagger() },
    { eq: linEq({ I2: r('1'), I3: r('2') }, r('8')), tag: tagger() },
  ];
  return { items, keys: ['I1', 'I2', 'I3'], context: { symbols, nextTag: tagger } };
}

test('3 元連立方程式を代入と加減法で解き，途中式を残す', () => {
  const { items, keys, context } = standardSystem();
  const result = solveWithSteps(items, keys, context);
  assert.deepEqual(keys.map((key) => result.values.get(key).toFractionString()), ['1', '2', '3']);
  const text = stepsToText(result.steps);
  for (const line of [
    'I₃ = I₁ + I₂  …④',
    '4I₁ + 2(I₁ + I₂) = 10',
    '6I₁ + 2I₂ = 10  …⑤',
    '2I₁ + 3I₂ = 8  …⑥',
    '7I₂ = 14',
    'I₂ = 14/7 = 2',
    '6I₁ + 2 × 2 = 10',
    'I₃ = 1 + 2 = 3',
  ]) {
    assert.ok(text.includes(line), `途中式に「${line}」が無い:\n${text}`);
  }
});

test('割り切れない解は分数と近似値を並べる', () => {
  const symbols = new Map([['x', sym('I', 1)], ['y', sym('I', 2)]]);
  const tagger = makeTagger();
  const items = [
    { eq: linEq({ x: r('3'), y: r('2') }, r('1')), tag: tagger() },
    { eq: linEq({ x: r('1'), y: r('5') }, r('2')), tag: tagger() },
  ];
  const result = solveWithSteps(items, ['x', 'y'], { symbols, nextTag: tagger });
  assert.equal(result.values.get('x').toFractionString(), '1/13');
  assert.equal(result.values.get('y').toFractionString(), '5/13');
  const text = stepsToText(result.steps);
  assert.ok(text.includes('5/13 ≈ 0.385'), text);
});

// 係数の表から連立方程式を作り，途中式つきで解く．未知数は順に I₁，I₂，… と名付ける．
function solveAndDescribe(rows, keys) {
  const symbols = new Map(keys.map((key, index) => [key, I(index + 1)]));
  const tagger = makeTagger();
  const items = rows.map(([coefs, rhs]) => ({ eq: linEq(coefs, rhs), tag: tagger() }));
  const result = solveWithSteps(items, keys, { symbols, nextTag: tagger });
  return { result, text: stepsToText(result.steps) };
}

test('割り切れる分数の答えは等号で，割り切れない答えは ≈ で結ぶ', () => {
  const exact = solveAndDescribe([[{ x: r('2') }, r('5')]], ['x']);
  assert.ok(exact.text.includes('I₁ = 5/2 = 2.5'), exact.text);
  const repeating = solveAndDescribe([[{ x: r('14') }, r('5')]], ['x']);
  assert.ok(repeating.text.includes('I₁ = 5/14 ≈ 0.357'), repeating.text);
});

test('分数の係数の直後に量記号が続くときは，分数を括弧で囲む', () => {
  const coefficient = frac([num('5')], [num('14')]);
  assert.equal(toText([coefficient, sym('R', 1), op('='), num('2')]), '(5/14)R₁ = 2');
  assert.equal(toText([I(1), op('='), coefficient, op('≈'), num('0.357')]), 'I₁ = 5/14 ≈ 0.357');
});

test('加減法で式へ掛ける数は，分数を避けて整数にそろえる', () => {
  const q = (numerator, denominator) => new Rational(numerator, denominator);
  const { result, text } = solveAndDescribe(
    [
      [{ x: q(1n, 3n), y: q(2n, 3n) }, r('1')],
      [{ x: q(1n, 7n), y: q(3n, 7n) }, r('1')],
    ],
    ['x', 'y'],
  );
  assert.equal(result.values.get('x').toFractionString(), '-5');
  assert.equal(result.values.get('y').toFractionString(), '4');
  assert.ok(text.includes('式② × 7 − 式① × 3'), text);
  assert.doesNotMatch(text, /× 0\.\d/);
});

test('未知数を 1 つずつ含む 2 つの式は，それぞれの式から解く', () => {
  const { result, text } = solveAndDescribe([[{ x: r('2') }, r('4')], [{ y: r('3') }, r('9')]], ['x', 'y']);
  assert.equal(result.values.get('x').toFractionString(), '2');
  assert.equal(result.values.get('y').toFractionString(), '3');
  assert.ok(text.includes('式②から I₂ を求める．'), text);
  assert.doesNotMatch(text, /に\s*を代入/);
});

test('解が 1 つに定まらない連立方程式は null を返す', () => {
  const symbols = new Map([['x', sym('I', 1)], ['y', sym('I', 2)]]);
  const tagger = makeTagger();
  const items = [
    { eq: linEq({ x: r('1'), y: r('1') }, r('2')), tag: tagger() },
    { eq: linEq({ x: r('2'), y: r('2') }, r('4')), tag: tagger() },
  ];
  assert.equal(solveWithSteps(items, ['x', 'y'], { symbols, nextTag: tagger }), null);
});

test('途中式の解は数値解と一致する', () => {
  const { items, keys, context } = standardSystem();
  const numeric = solveNumeric(items.map((item) => item.eq), keys);
  const stepped = solveWithSteps(items, keys, context);
  for (const key of keys) {
    assert.equal(stepped.values.get(key).eq(numeric.get(key)), true);
  }
});
