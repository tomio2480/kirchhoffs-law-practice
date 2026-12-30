// 画面へ出す内容の振り分けを確かめる．求める量の値と符号は，解答の欄の外へ出さない．
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeKcl, defaultKclState } from '../js/kcl/model.js';
import { computeKvl, defaultKvlState } from '../js/kvl/model.js';
import { kclView, kvlView } from '../js/ui/views.js';
import { AUTO_TEXT, autoValueCellHtml, cellHtml, markInvalid, noticesHtml } from '../js/ui/html.js';

const FIGURE = { showAnswer: false, idPrefix: 'figure' };
const MIDDLE = 1;

const wire = (direction, value, angle) => ({ direction, value, unit: 'A', angle });

function kclState(branches, overrides = {}) {
  return { ...defaultKclState(), unknownIndex: branches.length - 1, ...overrides, branches };
}

// 解答の欄を開く前に見える内容．設定の下の注意，図，問題文が当たる．
function beforeAnswer(view) {
  return `${view.messagesHtml}${view.svg}${view.problem}`;
}

test('第 1 法則の画面は，求める電流が負でも解答の欄の外に符号を出さない', () => {
  const model = computeKcl(kclState([wire('in', '1', 180), wire('out', '3', 0), wire('out', '', 270)]));
  assert.equal(model.unknown.value.toFractionString(), '-2');
  const view = kclView(model, {}, FIGURE);
  assert.equal(view.ok, true);
  assert.equal(view.messagesHtml, '');
  assert.doesNotMatch(beforeAnswer(view), /−|負|逆向き/);
  assert.match(view.answerHtml, /図の矢印と逆向き/);
  assert.match(view.answerHtml, /注意：「向き」を切り替えると，I₃ は矢印どおりの正の値になります．/);
});

test('第 1 法則の画面は，角度の近い導線の注意を設定の欄に出す', () => {
  const model = computeKcl(kclState([wire('in', '3', 180), wire('out', '1', 0), wire('out', '', 10)]));
  const view = kclView(model, {}, FIGURE);
  assert.match(view.messagesHtml, /注意：I₂ と I₃ の角度が近く/);
  assert.doesNotMatch(view.answerHtml, /角度が近く/);
});

test('第 1 法則の画面は，入力に誤りがあるとき出力を作らず，誤りを欄とともに返す', () => {
  const model = computeKcl(kclState([wire('in', 'abc', 180), wire('out', '1', 0), wire('out', '', 270)]));
  const view = kclView(model, {}, FIGURE);
  assert.equal(view.ok, false);
  assert.deepEqual(view.errors, [{ index: 0, field: 'value', message: 'I₁ の値を数値で入力してください．' }]);
  assert.equal(view.svg, undefined);
});

test('第 2 法則の画面は，求める電流が負のとき注意を解答の欄にだけ出す', () => {
  // 既定の回路で中央の矢印を上向きにすると，I₃ = −3 A になる．
  const state = structuredClone(defaultKvlState());
  state.branches[MIDDLE].current.direction = 'up';
  const view = kvlView(computeKvl(state), {}, FIGURE);
  assert.equal(view.ok, true);
  assert.equal(view.messagesHtml, '');
  assert.doesNotMatch(beforeAnswer(view), /−|負|逆向き/);
  assert.match(view.answerHtml, /注意：I₃ は負の値です．/);
});

test('第 2 法則の画面は，図に値を示す電流が負のとき注意を設定の欄に出す', () => {
  const state = structuredClone(defaultKvlState());
  state.branches[MIDDLE].current.direction = 'up';
  state.branches.forEach((branch, position) => {
    branch.current.unknown = false;
    branch.source.unknown = position === 0;
  });
  const view = kvlView(computeKvl(state), {}, FIGURE);
  assert.equal(view.ok, true);
  assert.match(view.messagesHtml, /注意：I₃ は負の値です．/);
  assert.doesNotMatch(view.answerHtml, /I₃ は負の値です/);
});

test('第 2 法則の画面は，答えが定まらない出題を誤りとして返す', () => {
  const state = structuredClone(defaultKvlState());
  state.branches[0].resistor.present = false;
  state.branches[1].resistor.present = false;
  const view = kvlView(computeKvl(state), {}, FIGURE);
  assert.equal(view.ok, false);
  assert.equal(view.errors.length > 0, true);
  assert.equal(view.errors.every((error) => typeof error.message === 'string' && error.message !== ''), true);
});

test('第 2 法則の画面は，求める量が無いとき注意を出し，図と問題文は作る', () => {
  const state = structuredClone(defaultKvlState());
  state.branches.forEach((branch) => {
    branch.current.unknown = false;
  });
  const view = kvlView(computeKvl(state), {}, FIGURE);
  assert.equal(view.ok, true);
  assert.match(view.messagesHtml, /^<p class="notice notice-warning">注意：/);
  assert.match(view.svg, /^<svg/);
  assert.equal(view.stepsText, '');
});

test('誤りと注意は，色に頼らず先頭の語で区別する', () => {
  const html = noticesHtml({ errors: ['<a>'], warnings: ['b'] });
  assert.equal(html, '<p class="notice notice-error">誤り：&lt;a&gt;</p><p class="notice notice-warning">注意：b</p>');
});

test('設定の表のセルは，狭い画面で出す見出しの語を入力欄と結び付ける', () => {
  // 見出しの語は，読み上げから外す．列の見出しが別に読まれるため，残すと同じ語が 2 回になる．
  const caption = (label) => `<span class="cell-label" aria-hidden="true">${label}</span>`;
  const field = cellHtml('value', '値', '<input name="x">');
  assert.equal(field, `<td role="cell" class="cell-value"><label class="cell-field">${caption('値')}<input name="x"></label></td>`);
  const check = cellHtml('unknown', '求める', '<input type="radio" name="y">', { check: true });
  assert.equal(check, `<td role="cell" class="cell-unknown"><label class="cell-check"><input type="radio" name="y">${caption('求める')}</label></td>`);
  // 入力欄を置かないセルは，文字だけを出す．label は入力欄と結び付ける要素のため使わない．
  const text = cellHtml('value', '値', '<span class="auto-value">自動</span>', { control: false });
  assert.equal(text, `<td role="cell" class="cell-value"><span class="cell-field">${caption('値')}<span class="auto-value">自動</span></span></td>`);
  assert.equal(cellHtml('present', '置く', ''), '<td role="cell" class="cell-present"></td>');
});

test('自動で決まる値のセルは，入力欄の形にせず文字で示す', () => {
  const caption = '<span class="cell-label" aria-hidden="true">値</span>';
  assert.equal(
    autoValueCellHtml(),
    `<td role="cell" class="cell-value"><span class="cell-field">${caption}<span class="auto-value">自動</span></span></td>`,
  );
  // 名前を渡すと，あとから値を書き込む要素として引ける．
  assert.equal(
    autoValueCellHtml('2'),
    `<td role="cell" class="cell-value"><span class="cell-field">${caption}<span class="auto-value" data-auto-value="2">自動</span></span></td>`,
  );
  assert.equal(AUTO_TEXT, '自動');
});

// 入力欄の代役．属性と，フォーカスが外れたときに呼ぶ処理だけを持つ．
function fakeInput() {
  const page = { activeElement: null };
  const attributes = new Map();
  let onBlur = [];
  const input = {
    ownerDocument: page,
    setAttribute: (name, value) => attributes.set(name, String(value)),
    getAttribute: (name) => attributes.get(name) ?? null,
    removeAttribute: (name) => attributes.delete(name),
    addEventListener(type, listener) {
      if (type === 'blur') {
        onBlur.push(listener);
      }
    },
    focus() {
      page.activeElement = input;
    },
    // フォーカスを外す．登録された処理は，1 回だけ呼ぶ．
    blur() {
      page.activeElement = null;
      const listeners = onBlur;
      onBlur = [];
      listeners.forEach((listener) => listener());
    },
    waiting: () => onBlur.length,
  };
  return input;
}

test('誤りのある欄は，理由の文を出す要素と結び付ける', () => {
  const input = fakeInput();
  markInvalid(input, true, 'kcl-messages');
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.equal(input.getAttribute('aria-describedby'), 'kcl-messages');
  markInvalid(input, false, 'kcl-messages');
  assert.equal(input.getAttribute('aria-invalid'), 'false');
  assert.equal(input.getAttribute('aria-describedby'), null);
});

test('フォーカスのある欄は，欄を離れてから理由の文と結び付ける', () => {
  // 結び付けたまま文が変わると，読み上げは通知と欄の説明の両方を読み，同じ文が 2 回になる．
  const input = fakeInput();
  input.focus();
  markInvalid(input, true, 'kcl-messages');
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.equal(input.getAttribute('aria-describedby'), null);
  input.blur();
  assert.equal(input.getAttribute('aria-describedby'), 'kcl-messages');
});

test('誤りのある欄へ戻って入力を続ける間は，結び付けを外す', () => {
  const input = fakeInput();
  markInvalid(input, true, 'kcl-messages');
  input.focus();
  markInvalid(input, true, 'kcl-messages');
  assert.equal(input.getAttribute('aria-describedby'), null);
  // 何度反映しても，欄を離れたときの処理は 1 つだけ待つ．
  markInvalid(input, true, 'kcl-messages');
  assert.equal(input.waiting(), 1);
  input.blur();
  assert.equal(input.getAttribute('aria-describedby'), 'kcl-messages');
  assert.equal(input.waiting(), 0);
});

test('欄を離れる前に誤りが直ったときは，理由の文と結び付けない', () => {
  const input = fakeInput();
  input.focus();
  markInvalid(input, true, 'kcl-messages');
  markInvalid(input, false, 'kcl-messages');
  input.blur();
  assert.equal(input.getAttribute('aria-invalid'), 'false');
  assert.equal(input.getAttribute('aria-describedby'), null);
});
