import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rational } from '../js/core/rational.js';

const r = (text) => Rational.parse(text);

test('小数の文字列を誤差なく読み取る', () => {
  assert.equal(r('2.5').toFractionString(), '5/2');
  assert.equal(r('0.1').add(r('0.2')).eq(r('0.3')), true);
  assert.equal(r('-3').toFractionString(), '-3');
  assert.equal(r('.5').toFractionString(), '1/2');
  assert.equal(r('１２').toFractionString(), '12');
});

test('数として読めない文字列は null を返す', () => {
  for (const text of ['', ' ', 'abc', '1.2.3', '1e3', '--1', '1/2']) {
    assert.equal(r(text), null, `入力: "${text}"`);
  }
});

test('四則演算の結果を約分して保つ', () => {
  const a = new Rational(6n, 4n);
  assert.equal(a.toFractionString(), '3/2');
  assert.equal(a.mul(r('4')).toFractionString(), '6');
  assert.equal(r('1').div(r('3')).add(r('1').div(r('6'))).toFractionString(), '1/2');
  assert.equal(r('1').sub(r('3')).sign(), -1);
  assert.equal(new Rational(1n, -2n).toFractionString(), '-1/2');
});

test('0 で割ると例外を投げる', () => {
  assert.throws(() => r('1').div(r('0')), /0 で割る/);
});

test('有限小数になる値だけを小数表記にする', () => {
  assert.equal(new Rational(3n, 8n).toExactDecimal(), '0.375');
  assert.equal(new Rational(-5n, 2n).toExactDecimal(), '-2.5');
  assert.equal(r('12').toExactDecimal(), '12');
  assert.equal(new Rational(1n, 3n).toExactDecimal(), null);
  assert.equal(new Rational(1n, 1024n).toExactDecimal(6), null);
});

test('有効数字で四捨五入する', () => {
  assert.equal(new Rational(15n, 13n).toSigFigs(3), '1.15');
  assert.equal(new Rational(2n, 3n).toSigFigs(3), '0.667');
  assert.equal(new Rational(1n, 300n).toSigFigs(3), '0.00333');
  assert.equal(new Rational(123456n, 1n).toSigFigs(3), '123000');
  assert.equal(new Rational(-25n, 13n).toSigFigs(3), '-1.92');
  assert.equal(new Rational(9995n, 1000n).toSigFigs(3), '10.0');
  assert.equal(r('0').toSigFigs(3), '0');
});

test('整数かどうかを返す', () => {
  assert.equal(r('4').isInteger(), true);
  assert.equal(r('4.5').isInteger(), false);
});
