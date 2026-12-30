// NVDA の読み上げを記録する検査の設定．GitHub Actions の Windows ランナーで動かす．
import { defineConfig, devices } from '@playwright/test';
import { screenReaderConfig } from '@guidepup/playwright';

const PORT = 5173;
const BASE_URL = `http://127.0.0.1:${PORT}`;
// 筋書き 1 つの上限．全件が上限まで掛かっても，workflow の制限時間に収まる長さにする．
const TEST_TIMEOUT_MS = 2 * 60 * 1000;
const SERVER_TIMEOUT_MS = 30 * 1000;

export default defineConfig({
  // NVDA は同時に 1 つしか動かせない．並列にせず，画面を表示したブラウザで動かす．
  ...screenReaderConfig,
  testDir: '.',
  testMatch: '*.spec.mjs',
  timeout: TEST_TIMEOUT_MS,
  // 読み上げの違いを見落とさないよう，失敗しても自動ではやり直さない．
  retries: 0,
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
