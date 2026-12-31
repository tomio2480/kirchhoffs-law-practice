// 誤りのある欄と，理由の文を出す要素を結び付ける時機を確かめる．
// 入力欄は，必要な部分だけを持つ代役に置き換える．
import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { DESCRIBE_DELAY_MS, markInvalid } from '../js/ui/html.js';

const MESSAGES_ID = 'kcl-messages';

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout'] });
});

afterEach(() => {
  mock.timers.reset();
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
    hasAttribute: (name) => attributes.has(name),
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
    waitingForBlur: () => onBlur.length,
  };
  return input;
}

const describedBy = (input) => input.getAttribute('aria-describedby');

test('誤りのある欄は，少し待ってから理由の文と結び付ける', () => {
  const input = fakeInput();
  markInvalid(input, true, MESSAGES_ID);
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  // 欄を離れた瞬間に結び付けると，移った先の読み上げの前に，誤りの文が読み直される．
  assert.equal(describedBy(input), null);
  mock.timers.tick(DESCRIBE_DELAY_MS - 1);
  assert.equal(describedBy(input), null);
  mock.timers.tick(1);
  assert.equal(describedBy(input), MESSAGES_ID);
});

test('誤りが直ったときは，結び付けをすぐに外す', () => {
  const input = fakeInput();
  markInvalid(input, true, MESSAGES_ID);
  mock.timers.tick(DESCRIBE_DELAY_MS);
  markInvalid(input, false, MESSAGES_ID);
  assert.equal(input.getAttribute('aria-invalid'), 'false');
  assert.equal(describedBy(input), null);
});

test('フォーカスのある欄は，欄を離れてしばらくしてから結び付ける', () => {
  // 結び付けたまま文が変わると，読み上げは通知と欄の説明の両方を読み，同じ文が 2 回になる．
  const input = fakeInput();
  input.focus();
  markInvalid(input, true, MESSAGES_ID);
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  mock.timers.tick(DESCRIBE_DELAY_MS);
  assert.equal(describedBy(input), null, '欄にいる間は，待っても結び付けない');
  input.blur();
  assert.equal(describedBy(input), null, '離れた瞬間には結び付けない');
  mock.timers.tick(DESCRIBE_DELAY_MS);
  assert.equal(describedBy(input), MESSAGES_ID);
});

test('誤りのある欄へ戻って入力を続ける間は，結び付けを外す', () => {
  const input = fakeInput();
  markInvalid(input, true, MESSAGES_ID);
  mock.timers.tick(DESCRIBE_DELAY_MS);
  input.focus();
  markInvalid(input, true, MESSAGES_ID);
  assert.equal(describedBy(input), null);
  // 何度反映しても，欄を離れたときの処理は 1 つだけ待つ．
  markInvalid(input, true, MESSAGES_ID);
  assert.equal(input.waitingForBlur(), 1);
  input.blur();
  mock.timers.tick(DESCRIBE_DELAY_MS);
  assert.equal(describedBy(input), MESSAGES_ID);
  assert.equal(input.waitingForBlur(), 0);
});

test('待つ間に欄へ戻ったときは，次に離れるまで結び付けない', () => {
  const input = fakeInput();
  markInvalid(input, true, MESSAGES_ID);
  input.focus();
  mock.timers.tick(DESCRIBE_DELAY_MS);
  assert.equal(describedBy(input), null);
  input.blur();
  mock.timers.tick(DESCRIBE_DELAY_MS);
  assert.equal(describedBy(input), MESSAGES_ID);
});

test('欄を離れる前に誤りが直ったときは，理由の文と結び付けない', () => {
  const input = fakeInput();
  input.focus();
  markInvalid(input, true, MESSAGES_ID);
  markInvalid(input, false, MESSAGES_ID);
  input.blur();
  mock.timers.tick(DESCRIBE_DELAY_MS);
  assert.equal(input.getAttribute('aria-invalid'), 'false');
  assert.equal(describedBy(input), null);
});

test('待つ間に誤りが直ったときは，理由の文と結び付けない', () => {
  const input = fakeInput();
  markInvalid(input, true, MESSAGES_ID);
  markInvalid(input, false, MESSAGES_ID);
  mock.timers.tick(DESCRIBE_DELAY_MS);
  assert.equal(describedBy(input), null);
  // 直ったあとで再び誤りになったときは，改めて待ってから結び付ける．
  markInvalid(input, true, MESSAGES_ID);
  mock.timers.tick(DESCRIBE_DELAY_MS);
  assert.equal(describedBy(input), MESSAGES_ID);
});
