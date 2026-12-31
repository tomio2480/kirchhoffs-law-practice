// NVDA の読み上げを記録する検査の設定．GitHub Actions の Windows ランナーで動かす．
import { defineConfig, devices } from '@playwright/test';
import { screenReaderConfig } from '@guidepup/playwright';

const PORT = 5173;
const BASE_URL = `http://127.0.0.1:${PORT}`;
// 筋書き 1 つの上限．最も長い筋書きは 1 分ほど掛かる．
const TEST_TIMEOUT_MS = 2 * 60 * 1000;
// 検査全体の上限．workflow の制限時間（30 分）より短くし，打ち切っても記録を表示する手順を動かす．
const GLOBAL_TIMEOUT_MS = 24 * 60 * 1000;
const SERVER_TIMEOUT_MS = 30 * 1000;

export default defineConfig({
  // NVDA は同時に 1 つしか動かせない．並列にせず，画面を表示したブラウザで動かす．
  ...screenReaderConfig,
  testDir: '.',
  testMatch: '*.spec.mjs',
  timeout: TEST_TIMEOUT_MS,
  globalTimeout: GLOBAL_TIMEOUT_MS,
  // ブラウザを前面にできず，失敗することがある．画面の不具合ではないため，1 回だけやり直す．
  // 検査は読み上げの内容を合否にしない．やり直す前の記録も，ログの SPEECH_JSON の行に残る．
  retries: 1,
  reporter: [['list']],
  use: {
    ...screenReaderConfig.use,
    baseURL: BASE_URL,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  // 画面は，手元の確認と同じ静的ファイルサーバーで配信する．
  webServer: {
    command: 'node ../dev-server.mjs',
    url: BASE_URL,
    env: { PORT: String(PORT) },
    reuseExistingServer: false,
    timeout: SERVER_TIMEOUT_MS,
  },
});
