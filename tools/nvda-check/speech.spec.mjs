// NVDA が話した語句を，操作ごとに記録する．
// 読み上げが適切かどうかは，記録を人が読んで判断する．ここでは記録が取れたことだけを確かめる．
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WindowsKeyCodes, WindowsModifiers } from '@guidepup/guidepup';
import { nvdaTest as test } from '@guidepup/playwright';
import { expect } from '@playwright/test';

const OUT_DIR = fileURLToPath(new URL('./out/', import.meta.url));
const TOOL = { path: '/', ready: '#kcl-branches tr' };
// 読点と句点に使う字で，読み上げがどう変わるかを比べるページ．
const PUNCTUATION = { path: '/tools/nvda-check/fixtures/punctuation.html', ready: '#ideographic' };
const MOVE_TO_TOP = { keyCode: [WindowsKeyCodes.Home], modifiers: [WindowsModifiers.Control] };
// 設定の表の列数．行の見出しの列を含む．
const TABLE_COLUMNS = 6;
// 「図」の見出しは，ページの題を除いて 3 つ目にある．
const HEADINGS_BEFORE_FIGURE = 3;
const HEADING_LIMIT = 12;
const READ_LIMIT = 40;
const STEPS_READ_LIMIT = 25;
const FIGURE_READ_LIMIT = 14;
const KVL_TABLE_READ_LIMIT = 30;
const PUNCTUATION_READ_LIMIT = 4;
const NARROW_VIEWPORT = { width: 375, height: 800 };
// 画面の変化のあと，それによる読み上げが出そろうまで待つ時間．
const SPEECH_SETTLE_MS = 1500;
const NO_SPEECH = '（読み上げなし）';
const PHRASE_SEPARATOR = ' ／ ';
// 記号を含まない字の並び．NVDA は記号を別の語に読み替えるため，比べる対象から外す．
const PLAIN_RUN = /[\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Han}A-Za-z0-9ー ]+/gu;

// 既定では，操作ごとに最初の 1 句だけが記録に残る．続きの句も残すため，すべてを取り込む．
test.use({ nvdaStartOptions: { capture: true } });

// 記録を 1 行に収める．改行は読み上げの区切りではないため，空白に置き換える．
function oneLine(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

function withoutSpaces(text) {
  return String(text ?? '').replace(/\s+/g, '');
}

// ログの文字コードが崩れたときに復元できるよう，ASCII だけの JSON でも出す．
function asciiJson(value) {
  return JSON.stringify(value).replace(
    /[\u0080-\uffff]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

// 画面の文のうち，記号を含まない最も長い部分が，読み上げに含まれるかを調べる．
function findInSpeech(log, shown) {
  const runs = (shown.match(PLAIN_RUN) ?? []).map((run) => run.trim());
  const fragment = runs.reduce((best, run) => (run.length > best.length ? run : best), '');
  const included = fragment !== '' && withoutSpaces(log.join(' ')).includes(withoutSpaces(fragment));
  return { fragment, included };
}

// ツールの画面を開き，NVDA の読み上げ位置をページの先頭へ置く．
async function openTool({ nvda, page }) {
  await page.goto(TOOL.path, { waitUntil: 'load' });
  await expect(page.locator(TOOL.ready).first()).toBeVisible();
  await nvda.navigateToWebContent();
}

// 失敗の原因を調べる手がかりとして，ページが前面にあったかを読む．
async function describePage(page) {
  try {
    return await page.evaluate(() => `表示は ${document.visibilityState}，フォーカスは ${document.hasFocus()}`);
  } catch (error) {
    return `読み取れなかった（${error?.message}）`;
  }
}

// 筋書きを 1 つ実行し，操作と読み上げの対をファイルへ書き出す．
// 例外で失敗しても，そこまでの記録を残す．
async function recordScenario({ nvda, page }, { file, title }, run) {
  const steps = [];
  const notes = [];
  const note = (text) => notes.push(oneLine(text));
  // 操作の前後で記録の長さを比べ，その操作で増えた句だけを取り出す．
  const say = async (action, operate) => {
    const before = (await nvda.spokenPhraseLog()).length;
    await operate();
    const added = (await nvda.spokenPhraseLog()).slice(before).map(oneLine);
    const spoken = added.filter((phrase) => phrase !== '').join(PHRASE_SEPARATOR);
    steps.push({ action, spoken });
    return spoken;
  };
  // 画面に出た文が読み上げに含まれたかを，覚え書きに残す．
  const noteSpeechOf = async (label, shown) => {
    note(`画面に出た${label}: 「${shown}」`);
    const { fragment, included } = findInSpeech(await nvda.spokenPhraseLog(), shown);
    note(`${label}のうち「${fragment}」が読み上げに${included ? '含まれた' : '含まれなかった'}`);
  };
  let failure = null;
  try {
    await openTool({ nvda, page });
    await run({ say, note, noteSpeechOf });
  } catch (error) {
    failure = error;
    note(`途中で失敗した: ${error?.message}`);
    note(`失敗した時点のページ: ${await describePage(page)}`);
  }
  const fullLog = (await nvda.spokenPhraseLog().catch(() => [])).map(oneLine);
  const viewport = page.viewportSize();
  const lines = [
    `### ${title}`,
    '',
    `- 画面の幅: ${viewport ? viewport.width : '不明'} px`,
    ...notes.map((text) => `- ${text}`),
    '',
    '操作と，その操作で増えた読み上げ:',
    '',
    ...steps.map((step, index) => `${index + 1}. ${step.action} → 「${step.spoken || NO_SPEECH}」`),
    '',
    '話した語句のすべて:',
    '',
    ...fullLog.map((phrase) => `- ${phrase}`),
    '',
  ];
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(`${OUT_DIR}${file}.md`, `${lines.join('\n')}\n`, 'utf8');
  console.log(`SPEECH_JSON ${asciiJson({ file, title, notes, steps, fullLog })}`);
  if (failure) {
    throw failure;
  }
  expect(steps.some((step) => step.spoken !== ''), '読み上げを 1 つも記録できなかった').toBe(true);
}

// いまフォーカスのある部品を NVDA に読ませる．
function reportFocus(nvda) {
  return nvda.perform(nvda.keyboardCommands.reportCurrentFocus);
}

// 次の項目へ進みながら読む．同じ読み上げが続いたら，文書の終わりとみなして止める．
async function readForward(nvda, say, limit) {
  let previous = null;
  for (let count = 0; count < limit; count += 1) {
    const spoken = await say('次の項目へ（↓）', () => nvda.next());
    if (spoken !== '' && spoken === previous) {
      break;
    }
    previous = spoken;
  }
}

async function walkTable(nvda, say) {
  const commands = nvda.keyboardCommands;
  await say('次の表へ（T）', () => nvda.perform(commands.moveToNextTable));
  // 表へ移った直後は題の上にいる．セルごとの移動は，セルの中からしか働かない．
  await say('表の中へ（↓）', () => nvda.next());
  await say('次の行へ', () => nvda.perform(commands.moveToNextRow));
  for (let column = 1; column < TABLE_COLUMNS; column += 1) {
    await say('次の列へ', () => nvda.perform(commands.moveToNextColumn));
  }
  await say('次の行へ', () => nvda.perform(commands.moveToNextRow));
  await say('前の列へ', () => nvda.perform(commands.moveToPreviousColumn));
}

// 第 2 法則のタブを開く．
// タブへフォーカスが移ると，NVDA はキーを画面へ渡す状態になる．一文字の移動キーを使うため，元へ戻す．
async function openKvl({ nvda, page }, say) {
  await page.locator('#tab-kvl').click();
  await expect(page.locator('#kvl-branches')).toBeVisible();
  await say('第 2 法則のタブを押してから Esc キー', () => nvda.perform(nvda.keyboardCommands.exitFocusMode));
}

test('見出しを順にたどる', async ({ nvda, page }) => {
  await recordScenario({ nvda, page }, { file: '01-headings', title: '見出しを順にたどる' }, async ({ say }) => {
    for (let count = 0; count < HEADING_LIMIT; count += 1) {
      const spoken = await say('次の見出しへ（H）', () => nvda.perform(nvda.keyboardCommands.moveToNextHeading));
      if (/no next heading/i.test(spoken)) {
        break;
      }
    }
  });
});

test('先頭から順に読み進める', async ({ nvda, page }) => {
  await recordScenario({ nvda, page }, { file: '02-reading-order', title: '先頭から順に読み進める' }, ({ say }) =>
    readForward(nvda, say, READ_LIMIT),
  );
});

test('タブで法則を切り替える', async ({ nvda, page }) => {
  await recordScenario({ nvda, page }, { file: '03-tabs', title: 'タブで法則を切り替える' }, async ({ say }) => {
    await page.locator('#tab-kcl').focus();
    await say('第 1 法則のタブへフォーカス', () => reportFocus(nvda));
    await say('→ キー', () => nvda.press('ArrowRight'));
    await say('Tab キー', () => nvda.press('Tab'));
    await say('Shift+Tab キー', () => nvda.press('Shift+Tab'));
    await say('← キー', () => nvda.press('ArrowLeft'));
  });
});

test('設定の表をセルごとにたどる', async ({ nvda, page }) => {
  await recordScenario({ nvda, page }, { file: '04-table-wide', title: '設定の表をセルごとにたどる（広い画面）' }, ({ say }) =>
    walkTable(nvda, say),
  );
});

test.describe('幅の狭い画面', () => {
  test.use({ viewport: NARROW_VIEWPORT });

  test('組み直した設定の表をセルごとにたどる', async ({ nvda, page }) => {
    await recordScenario({ nvda, page }, { file: '05-table-narrow', title: '設定の表をセルごとにたどる（狭い画面）' }, ({ say }) =>
      walkTable(nvda, say),
    );
  });
});

test('入力の誤りを知らせる', async ({ nvda, page }) => {
  await recordScenario({ nvda, page }, { file: '06-input-error', title: '入力の誤りを知らせる' }, async ({ say, note, noteSpeechOf }) => {
    const field = page.locator('#kcl-branches input[name^="value-"]').first();
    await field.focus();
    await say('値の欄へフォーカス', () => reportFocus(nvda));
    await say('値をすべて選ぶ（Ctrl+A）', () => nvda.press('Control+a'));
    await say('0 と入力', () => nvda.type('0'));
    // キー操作が欄へ届いたかを，読み上げとは別に確かめられるようにする．
    note(`入力後の欄の値: 「${await field.inputValue()}」`);
    await say('Tab キーで欄を離れる', () => nvda.press('Tab'));
    await noteSpeechOf('誤りの文', oneLine(await page.locator('#kcl-messages').innerText()));
    // 理由の文との結び付けは，欄を離れて少しあとに付く．そのときに読み直されないかを確かめる．
    await say('理由の文が欄へ結び付くのを待つ', async () => {
      await expect(field).toHaveAttribute('aria-describedby', 'kcl-messages');
      await page.waitForTimeout(SPEECH_SETTLE_MS);
    });
    await say('Shift+Tab キーで誤りのある欄へ戻る', () => nvda.press('Shift+Tab'));
    // 誤りのある欄で入力を続けたときに，書き換わった誤りの文を何回読むかを確かめる．
    await say('誤りのある欄で x と入力', () => nvda.type('x'));
    note(`続けて入力したあとの欄の値: 「${await field.inputValue()}」`);
    note(`書き換わった誤りの文: 「${oneLine(await page.locator('#kcl-messages').innerText())}」`);
  });
});

test('途中式を読む', async ({ nvda, page }) => {
  await recordScenario({ nvda, page }, { file: '07-steps', title: '途中式を読む' }, async ({ say }) => {
    await page.locator('#panel-kcl details > summary', { hasText: '途中式' }).focus();
    await say('「途中式」の見出しへフォーカス', () => reportFocus(nvda));
    await say('Enter キーで開く', () => nvda.press('Enter'));
    await readForward(nvda, say, STEPS_READ_LIMIT);
  });
});

test('コピーの結果を知らせる', async ({ context, nvda, page }) => {
  await context.grantPermissions(['clipboard-write']);
  await recordScenario({ nvda, page }, { file: '08-copy-notice', title: 'コピーの結果を知らせる' }, async ({ say, noteSpeechOf }) => {
    const card = page.locator('#panel-kcl article[aria-labelledby="kcl-problem-heading"]');
    await card.locator('[data-copy="problem"]').focus();
    await say('「問題文をコピー」へフォーカス', () => reportFocus(nvda));
    await say('Enter キーで押す', () => nvda.press('Enter'));
    // できた旨の通知は 5 秒で消えるため，押した直後に読む．
    await noteSpeechOf('通知', oneLine(await card.locator('.tip').innerText()));
  });
});

test('図と問題文を読み進める', async ({ nvda, page }) => {
  await recordScenario({ nvda, page }, { file: '09-figure-problem', title: '図と問題文を読み進める' }, async ({ say }) => {
    for (let count = 0; count < HEADINGS_BEFORE_FIGURE; count += 1) {
      await say('次の見出しへ（H）', () => nvda.perform(nvda.keyboardCommands.moveToNextHeading));
    }
    await readForward(nvda, say, FIGURE_READ_LIMIT);
  });
});

test.describe('第 2 法則', () => {
  test('設定の表を読み進める', async ({ nvda, page }) => {
    await recordScenario({ nvda, page }, { file: '10-kvl-table', title: '第 2 法則の設定の表を読み進める' }, async ({ say }) => {
      await openKvl({ nvda, page }, say);
      await say('次の表へ（T）', () => nvda.perform(nvda.keyboardCommands.moveToNextTable));
      await readForward(nvda, say, KVL_TABLE_READ_LIMIT);
    });
  });

  test('行列による解法を読む', async ({ nvda, page }) => {
    await recordScenario({ nvda, page }, { file: '11-kvl-matrix', title: '第 2 法則の行列による解法を読む' }, async ({ say }) => {
      await openKvl({ nvda, page }, say);
      await page.locator('#panel-kvl details > summary', { hasText: '行列による解法' }).focus();
      await say('「行列による解法」の見出しへフォーカス', () => reportFocus(nvda));
      await say('Enter キーで開く', () => nvda.press('Enter'));
      await readForward(nvda, say, STEPS_READ_LIMIT);
    });
  });
});

test('句読点の読み上げを比べる', async ({ nvda, page }) => {
  await recordScenario({ nvda, page }, { file: '12-punctuation', title: '句読点の読み上げを比べる' }, async ({ say }) => {
    // ブラウザを前面にする処理は，ほかの筋書きと同じくツールの画面で済ませてある．
    // 比較用のページは，同じタブで開く．
    await page.goto(PUNCTUATION.path, { waitUntil: 'load' });
    await expect(page.locator(PUNCTUATION.ready)).toBeVisible();
    await say('ウィンドウの題を読む（NVDA+T）', () => nvda.perform(nvda.keyboardCommands.reportTitle));
    await say('ページの先頭へ（Ctrl+Home）', () => nvda.perform(MOVE_TO_TOP));
    await readForward(nvda, say, PUNCTUATION_READ_LIMIT);
  });
});
