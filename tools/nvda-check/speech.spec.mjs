// NVDA が話した語句を，操作ごとに記録する．
// 読み上げが適切かどうかは，記録を人が読んで判断する．ここでは記録が取れたことだけを確かめる．
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { nvdaTest as test } from '@guidepup/playwright';
import { expect } from '@playwright/test';

const OUT_DIR = fileURLToPath(new URL('./out/', import.meta.url));
// 通知は操作より遅れて出る．誤りの文は，入力が止まってから 0.8 秒後に出る場合がある．
const NOTICE_WAIT_MS = 1500;
const HEADING_LIMIT = 12;
const READ_LIMIT = 40;
const STEPS_READ_LIMIT = 25;
const NARROW_VIEWPORT = { width: 375, height: 800 };

// 記録を 1 行に収める．改行は読み上げの区切りではないため，空白に置き換える．
function oneLine(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

// ログの文字コードが崩れたときに復元できるよう，ASCII だけの JSON でも出す．
function asciiJson(value) {
  return JSON.stringify(value).replace(
    /[\u0080-\uffff]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

// 筋書きを 1 つ実行し，操作と読み上げの対をファイルへ書き出す．
// 途中で失敗しても，そこまでの記録を残す．
async function recordScenario({ nvda, page }, { file, title }, run) {
  const steps = [];
  const notes = [];
  const say = async (action, operate) => {
    await operate();
    steps.push({ action, spoken: oneLine(await nvda.lastSpokenPhrase()) });
  };
  let failure = null;
  try {
    await run({ say, note: (text) => notes.push(oneLine(text)) });
  } catch (error) {
    failure = error;
    notes.push(`途中で失敗した: ${oneLine(error?.message)}`);
  }
  const fullLog = (await nvda.spokenPhraseLog().catch(() => [])).map(oneLine);
  const viewport = page.viewportSize();
  const lines = [
    `### ${title}`,
    '',
    `- 画面の幅: ${viewport ? viewport.width : '不明'} px`,
    ...notes.map((text) => `- ${text}`),
    '',
    '操作と，その直後の読み上げ:',
    '',
    ...steps.map((step, index) => `${index + 1}. ${step.action} → 「${step.spoken}」`),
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

// 画面を開き，NVDA の読み上げ位置をページの先頭へ置く．
async function openTool({ nvda, page }) {
  await page.goto('/', { waitUntil: 'load' });
  await expect(page.locator('#kcl-branches tr').first()).toBeVisible();
  await nvda.navigateToWebContent();
}

// いまフォーカスのある部品を NVDA に読ませる．
function reportFocus(nvda) {
  return nvda.perform(nvda.keyboardCommands.reportCurrentFocus);
}

async function readTable({ nvda }, { say }) {
  const commands = nvda.keyboardCommands;
  await say('次の表へ（T）', () => nvda.perform(commands.moveToNextTable));
  await say('次の行へ', () => nvda.perform(commands.moveToNextRow));
  for (let column = 0; column < 5; column += 1) {
    await say('次の列へ', () => nvda.perform(commands.moveToNextColumn));
  }
  await say('次の行へ', () => nvda.perform(commands.moveToNextRow));
  await say('前の列へ', () => nvda.perform(commands.moveToPreviousColumn));
}

test('見出しを順にたどる', async ({ nvda, page }) => {
  await openTool({ nvda, page });
  await recordScenario({ nvda, page }, { file: '01-headings', title: '見出しを順にたどる' }, async ({ say }) => {
    for (let count = 0; count < HEADING_LIMIT; count += 1) {
      await say('次の見出しへ（H）', () => nvda.perform(nvda.keyboardCommands.moveToNextHeading));
      if (/no next heading/i.test(await nvda.lastSpokenPhrase())) {
        break;
      }
    }
  });
});

test('先頭から順に読み進める', async ({ nvda, page }) => {
  await openTool({ nvda, page });
  await recordScenario({ nvda, page }, { file: '02-reading-order', title: '先頭から順に読み進める' }, async ({ say }) => {
    for (let count = 0; count < READ_LIMIT; count += 1) {
      await say('次の項目へ（↓）', () => nvda.next());
    }
  });
});

test('タブで法則を切り替える', async ({ nvda, page }) => {
  await openTool({ nvda, page });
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
  await openTool({ nvda, page });
  await recordScenario({ nvda, page }, { file: '04-table-wide', title: '設定の表をセルごとにたどる（広い画面）' }, (tools) =>
    readTable({ nvda }, tools),
  );
});

test.describe('幅の狭い画面', () => {
  test.use({ viewport: NARROW_VIEWPORT });

  test('組み直した設定の表をセルごとにたどる', async ({ nvda, page }) => {
    await openTool({ nvda, page });
    await recordScenario({ nvda, page }, { file: '05-table-narrow', title: '設定の表をセルごとにたどる（狭い画面）' }, (tools) =>
      readTable({ nvda }, tools),
    );
  });
});

test('入力の誤りを知らせる', async ({ nvda, page }) => {
  await openTool({ nvda, page });
  await recordScenario({ nvda, page }, { file: '06-input-error', title: '入力の誤りを知らせる' }, async ({ say, note }) => {
    const messages = page.locator('#kcl-messages');
    const field = page.locator('#kcl-branches input[name^="value-"]').first();
    await field.focus();
    await say('値の欄へフォーカス', () => reportFocus(nvda));
    await say('値をすべて選ぶ（Ctrl+A）', () => nvda.press('Control+a'));
    await say('0 と入力', () => nvda.type('0'));
    // キー操作が欄へ届いたかを，読み上げとは別に確かめられるようにする．
    note(`入力後の欄の値: 「${await field.inputValue()}」`);
    await say('Tab キーで欄を離れる', () => nvda.press('Tab'));
    await page.waitForTimeout(NOTICE_WAIT_MS);
    await say('待ってから，いまのフォーカスを読ませる', () => reportFocus(nvda));
    const shown = oneLine(await messages.innerText());
    note(`画面に出た誤りの文: 「${shown}」`);
    await say('Shift+Tab キーで誤りのある欄へ戻る', () => nvda.press('Shift+Tab'));
    const log = (await nvda.spokenPhraseLog()).map(oneLine).join(' ');
    note(`誤りの文が読み上げに含まれたか: ${shown !== '' && log.includes(shown) ? '含まれた' : '含まれなかった'}`);
  });
});

test('途中式を読む', async ({ nvda, page }) => {
  await openTool({ nvda, page });
  await recordScenario({ nvda, page }, { file: '07-steps', title: '途中式を読む' }, async ({ say }) => {
    await page.locator('#panel-kcl details > summary', { hasText: '途中式' }).focus();
    await say('「途中式」の見出しへフォーカス', () => reportFocus(nvda));
    await say('Enter キーで開く', () => nvda.press('Enter'));
    for (let count = 0; count < STEPS_READ_LIMIT; count += 1) {
      await say('次の項目へ（↓）', () => nvda.next());
    }
  });
});

test('コピーの結果を知らせる', async ({ context, nvda, page }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openTool({ nvda, page });
  await recordScenario({ nvda, page }, { file: '08-copy-notice', title: 'コピーの結果を知らせる' }, async ({ say, note }) => {
    const card = page.locator('#panel-kcl article[aria-labelledby="kcl-problem-heading"]');
    await card.locator('[data-copy="problem"]').focus();
    await say('「問題文をコピー」へフォーカス', () => reportFocus(nvda));
    await say('Enter キーで押す', () => nvda.press('Enter'));
    await page.waitForTimeout(NOTICE_WAIT_MS);
    await say('待ってから，いまのフォーカスを読ませる', () => reportFocus(nvda));
    const shown = oneLine(await card.locator('.tip').innerText());
    note(`画面に出た通知: 「${shown}」`);
    const log = (await nvda.spokenPhraseLog()).map(oneLine).join(' ');
    note(`通知が読み上げに含まれたか: ${shown !== '' && log.includes(shown) ? '含まれた' : '含まれなかった'}`);
  });
});
