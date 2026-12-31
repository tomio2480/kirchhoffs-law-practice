// 入力の誤りを画面へ出す時機を確かめる．
// ブラウザの document とフォームは，必要な部分だけを持つ代役に置き換える．
import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { createProblemReporter, createUndo, remainingProblems } from '../js/ui/problems.js';

const VALUE_1 = { message: 'I₁ の値を数値で入力してください．' };
const VALUE_2 = { message: 'I₂ の値を数値で入力してください．' };
const ANGLE_3 = { message: 'I₃ の角度は，整数で入力してください．' };
const TYPING_PAUSE_MS = 800;

function eventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, listener) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    dispatch(type) {
      for (const listener of listeners.get(type) ?? []) {
        listener({ type });
      }
    },
  };
}

// 文字の入力欄と，それ以外の欄（選択ボタンなど）の代役．
const TEXT_INPUT = { inForm: true, matches: (selector) => selector === 'input[type="text"]' };
const RADIO = { inForm: true, matches: () => false };

let page;
let form;
let shown;

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout'] });
  page = { ...eventTarget(), activeElement: RADIO };
  form = { ...eventTarget(), contains: (element) => element?.inForm === true };
  globalThis.document = page;
  shown = [];
});

afterEach(() => {
  mock.timers.reset();
  delete globalThis.document;
});

function reporter() {
  return createProblemReporter(form, (problems) => shown.push(problems));
}

test('文字の入力欄の外を操作したときは，誤りをすぐに出す', () => {
  reporter().report([VALUE_1]);
  assert.deepEqual(shown, [[VALUE_1]]);
});

test('入力の途中では誤りを出さず，入力が止まってから出す', () => {
  page.activeElement = TEXT_INPUT;
  reporter().report([VALUE_1]);
  mock.timers.tick(TYPING_PAUSE_MS - 1);
  assert.deepEqual(shown, []);
  mock.timers.tick(1);
  assert.deepEqual(shown, [[VALUE_1]]);
});

test('入力が止まる前に直したときは，誤りを出さない', () => {
  page.activeElement = TEXT_INPUT;
  const problems = reporter();
  problems.report([VALUE_1]);
  problems.report([]);
  mock.timers.tick(TYPING_PAUSE_MS);
  assert.deepEqual(shown, [[]]);
});

test('欄を離れたときは，待たずに誤りを出す', () => {
  page.activeElement = TEXT_INPUT;
  reporter().report([VALUE_1]);
  form.dispatch('focusout');
  assert.deepEqual(shown, [[VALUE_1]]);
});

test('押している間は誤りを出さず，離したあとに出す', () => {
  page.activeElement = TEXT_INPUT;
  reporter().report([VALUE_1]);
  // 押すと，離す前に欄からフォーカスが外れる．ここで文を足すと，押した対象が動いて操作が失われる．
  page.dispatch('pointerdown');
  form.dispatch('focusout');
  mock.timers.tick(TYPING_PAUSE_MS);
  assert.deepEqual(shown, []);
  page.dispatch('pointerup');
  assert.deepEqual(shown, [], '離した時点では，まだクリックが処理されていない');
  mock.timers.tick(1);
  assert.deepEqual(shown, [[VALUE_1]]);
});

test('押して離した操作が設定を変えたときは，その結果だけを出す', () => {
  page.activeElement = TEXT_INPUT;
  const problems = reporter();
  problems.report([VALUE_1]);
  page.dispatch('pointerdown');
  form.dispatch('focusout');
  page.dispatch('pointerup');
  // クリックの処理が設定を読み直し，誤りを報告し直す．
  page.activeElement = RADIO;
  problems.report([VALUE_1, VALUE_2]);
  mock.timers.tick(1);
  assert.deepEqual(shown, [[VALUE_1, VALUE_2]]);
});

test('入力の途中でも，直った誤りはすぐに消し，新しい誤りは足さない', () => {
  const problems = reporter();
  problems.report([VALUE_1, VALUE_2]);
  page.activeElement = TEXT_INPUT;
  problems.report([VALUE_2]);
  assert.deepEqual(shown, [[VALUE_1, VALUE_2], [VALUE_2]]);
  problems.report([VALUE_2, ANGLE_3]);
  assert.deepEqual(shown, [[VALUE_1, VALUE_2], [VALUE_2]]);
  mock.timers.tick(TYPING_PAUSE_MS);
  assert.deepEqual(shown, [[VALUE_1, VALUE_2], [VALUE_2], [VALUE_2, ANGLE_3]]);
});

// 「元に戻す」のボタンと，隣のボタンの代役．
function undoButtons() {
  const button = { hidden: true };
  const fallback = {
    focus() {
      page.activeElement = fallback;
    },
  };
  return { button, fallback, undo: createUndo(button, fallback) };
}

test('戻せる設定を覚えたときだけ，「元に戻す」を出す', () => {
  const { button, undo } = undoButtons();
  assert.equal(button.hidden, true);
  undo.offer({ id: 'before' });
  assert.equal(button.hidden, false);
  assert.deepEqual(undo.take(), { id: 'before' });
  assert.equal(button.hidden, true);
  assert.equal(undo.take(), null, '戻せるのは 1 回だけ');
});

test('設定を書き換えたときは，覚えた設定を捨てて「元に戻す」を隠す', () => {
  const { button, undo } = undoButtons();
  undo.offer({ id: 'before' });
  undo.clear();
  assert.equal(button.hidden, true);
  assert.equal(undo.take(), null);
});

test('「元に戻す」を隠すときは，フォーカスを隣のボタンへ移す', () => {
  const { button, fallback, undo } = undoButtons();
  undo.offer({ id: 'before' });
  page.activeElement = button;
  undo.take();
  assert.equal(page.activeElement, fallback);
  // ほかの欄にフォーカスがあるときは，動かさない．
  undo.offer({ id: 'again' });
  page.activeElement = TEXT_INPUT;
  undo.clear();
  assert.equal(page.activeElement, TEXT_INPUT);
});

test('出している誤りのうち，いまも残っているものだけを選ぶ', () => {
  const still = { message: VALUE_2.message };
  assert.deepEqual(remainingProblems([still, ANGLE_3], [VALUE_1, VALUE_2]), [still]);
  assert.equal(remainingProblems([still, ANGLE_3], [VALUE_1, VALUE_2])[0], still);
  assert.deepEqual(remainingProblems([ANGLE_3], [VALUE_1, VALUE_2]), []);
  assert.deepEqual(remainingProblems([VALUE_1], []), []);
});
