// クリックの処理を，押す対象そのものへ結び付けることを確かめる．
// 入れ物でまとめて受けると，スクリーンリーダー（NVDA）が入れ物を「clickable」と読み上げる．
// 要素は，必要な部分だけを持つ代役に置き換える．
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bindClicks } from '../js/ui/html.js';

// 要素の代役．結び付けられた処理を覚え，click で呼び出す．
function fakeElement() {
  const listeners = [];
  return {
    listeners,
    addEventListener: (type, listener) => listeners.push({ type, listener }),
    click(event = {}) {
      listeners.filter((item) => item.type === 'click').forEach((item) => item.listener(event));
    },
  };
}

// 入れ物の代役．どの条件で探されても，targets を返す．
function fakeRoot(targets) {
  const root = fakeElement();
  root.selectors = [];
  root.querySelectorAll = (selector) => {
    root.selectors.push(selector);
    return targets;
  };
  return root;
}

test('クリックの処理は，押す対象のそれぞれへ結び付ける', () => {
  const buttons = [fakeElement(), fakeElement()];
  const root = fakeRoot(buttons);
  bindClicks(root, 'button[data-copy]', () => {});

  assert.deepEqual(root.selectors, ['button[data-copy]']);
  for (const button of buttons) {
    assert.deepEqual(
      button.listeners.map((item) => item.type),
      ['click'],
    );
  }
  // 入れ物には結び付けない．
  assert.deepEqual(root.listeners, []);
});

test('クリックの処理へ，押された対象とイベントを渡す', () => {
  const buttons = [fakeElement(), fakeElement()];
  const calls = [];
  bindClicks(fakeRoot(buttons), 'button', (button, event) => calls.push({ button, event }));

  const event = { type: 'click' };
  buttons[1].click(event);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].button, buttons[1]);
  assert.equal(calls[0].event, event);
});

test('画面の部品は，マウスのボタンの処理を bindClicks だけで結び付ける', () => {
  // 入れ物へ直接結び付ける書き方が戻らないよう，ソースを調べる．
  // Chromium は，click・mousedown・mouseup・DOMActivate の処理を持つ要素を「クリックできる」と伝える．
  const root = fileURLToPath(new URL('../js/', import.meta.url));
  const pattern = /addEventListener\(\s*['"](?:click|mousedown|mouseup|DOMActivate)['"]/g;
  const found = readdirSync(root, { recursive: true })
    .filter((name) => name.endsWith('.js'))
    .flatMap((name) => {
      const count = (readFileSync(join(root, name), 'utf8').match(pattern) ?? []).length;
      return count > 0 ? [`${name.replaceAll('\\', '/')}: ${count}`] : [];
    });
  assert.deepEqual(found, ['ui/html.js: 1']);
});
