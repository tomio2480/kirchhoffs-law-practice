import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rational } from '../js/core/rational.js';
import { UNITS, toBase, fromBase, unitLabel, baseUnitOf } from '../js/core/units.js';
import { formatNumber, quantityText, circled } from '../js/core/format.js';
import { parsePositiveInput } from '../js/core/input.js';

const r = (text) => Rational.parse(text);

test('量の種類ごとに選べる単位を持つ', () => {
  assert.deepEqual(UNITS.current.map((u) => u.label), ['A', 'mA', 'μA']);
  assert.deepEqual(UNITS.voltage.map((u) => u.label), ['V', 'mV', 'kV']);
  assert.deepEqual(UNITS.resistance.map((u) => u.label), ['Ω', 'kΩ', 'MΩ']);
  assert.equal(baseUnitOf('kohm'), 'ohm');
  assert.equal(unitLabel('uA'), 'μA');
});

test('入力欄の値は，正の数で小数点以下 6 桁までを受け付ける', () => {
  assert.equal(parsePositiveInput('2.5').value.toFractionString(), '5/2');
  assert.equal(parsePositiveInput('0.123456').problem, null);
  assert.equal(parsePositiveInput('1.5000000').problem, null);
  assert.match(parsePositiveInput('abc').problem, /数値/);
  assert.match(parsePositiveInput('0').problem, /0 より大きい/);
  assert.match(parsePositiveInput('0.1234567').problem, /小数点以下 6 桁/);
  assert.equal(parsePositiveInput('0.1234567').value, null);
});

test('有限小数は小数点以下 12 桁まで丸めずに示す', () => {
  assert.deepEqual(formatNumber(r('0.0000015')), { text: '0.0000015', approx: false });
  assert.deepEqual(formatNumber(r('0.000000000001')), { text: '0.000000000001', approx: false });
  assert.equal(formatNumber(r('0.0000000000001')).approx, true);
});

test('接頭語つきの値を基本単位へ換算し，元へ戻せる', () => {
  assert.equal(toBase(r('2'), 'kohm').toFractionString(), '2000');
  assert.equal(toBase(r('500'), 'mA').toFractionString(), '1/2');
  assert.equal(fromBase(new Rational(3n, 2000n), 'mA').toFractionString(), '3/2');
  assert.equal(fromBase(toBase(r('4.7'), 'Mohm'), 'Mohm').eq(r('4.7')), true);
});

test('未知の単位は例外を投げる', () => {
  assert.throws(() => toBase(r('1'), 'furlong'), /単位/);
});

test('数値は有限小数ならそのまま，そうでなければ近似として返す', () => {
  assert.deepEqual(formatNumber(r('3')), { text: '3', approx: false });
  assert.deepEqual(formatNumber(r('-0.25')), { text: '−0.25', approx: false });
  assert.deepEqual(formatNumber(new Rational(15n, 13n)), { text: '1.15', approx: true });
  assert.deepEqual(formatNumber(new Rational(-2n, 3n)), { text: '−0.667', approx: true });
});

test('量記号・値・単位を 1 行の文字列にする', () => {
  const symbol = { base: 'I', sub: '1' };
  assert.equal(quantityText(symbol, r('3'), 'A'), 'I₁ = 3 A');
  assert.equal(quantityText(symbol, r('3'), 'A', { unitNotation: 'bracket' }), 'I₁ = 3 [A]');
  assert.equal(quantityText({ base: 'R', sub: '12' }, r('1.5'), 'kohm'), 'R₁₂ = 1.5 kΩ');
  assert.equal(quantityText(symbol, new Rational(15n, 13n), 'A'), 'I₁ ≈ 1.15 A');
});

test('式番号を丸数字にする', () => {
  assert.equal(circled(1), '①');
  assert.equal(circled(9), '⑨');
  assert.equal(circled(21), '(21)');
});
