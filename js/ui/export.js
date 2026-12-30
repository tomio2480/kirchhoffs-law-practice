// 図の保存とコピー．SVG はそのまま，PNG は canvas へ描いてから書き出す．
import { report } from './feedback.js';

// PNG は印刷で粗く見えないよう，図の 3 倍の画素数で書き出す．
const PNG_SCALE = 3;
// 保存を始めてから，一時的な URL を解放するまでの待ち時間（ミリ秒）．
const REVOKE_DELAY_MS = 1000;

function svgSize(svgText) {
  const match = /<svg[^>]*\swidth="(\d+)"[^>]*\sheight="(\d+)"/.exec(svgText);
  if (!match) {
    throw new Error('SVG の大きさを読み取れない');
  }
  return { width: Number(match[1]), height: Number(match[2]) };
}

export function svgFileBlob(svgText) {
  return new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${svgText}`], { type: 'image/svg+xml;charset=utf-8' });
}

export async function svgToPngBlob(svgText) {
  const { width, height } = svgSize(svgText);
  const url = URL.createObjectURL(svgFileBlob(svgText));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width * PNG_SCALE;
    canvas.height = height * PNG_SCALE;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => {
      canvas.toBlob(resolve, 'image/png');
    });
    if (!blob) {
      throw new Error('PNG へ変換できない');
    }
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}

async function copyPng(svgText) {
  const pending = svgToPngBlob(svgText);
  try {
    // Safari は，クリックの処理の中で ClipboardItem を作ることを求める．変換の完了は Promise で渡す．
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pending })]);
  } catch {
    // Promise を受け付けないブラウザでは，変換を待ってから渡し直す．ここでの失敗は呼び出し元へ伝える．
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': await pending })]);
  }
}

// data-export の値ごとの処理と，結果を知らせる文．
const FIGURE_ACTIONS = {
  'copy-png': {
    run: (svgText) => copyPng(svgText),
    done: '図をコピーしました',
    failed: '図をコピーできませんでした',
  },
  'save-png': {
    run: async (svgText, baseName) => downloadBlob(await svgToPngBlob(svgText), `${baseName}.png`),
    done: 'PNG を保存しました',
    failed: 'PNG を保存できませんでした',
  },
  'save-svg': {
    run: (svgText, baseName) => downloadBlob(svgFileBlob(svgText), `${baseName}.svg`),
    done: 'SVG を保存しました',
    failed: 'SVG を保存できませんでした',
  },
};

// data-export 属性を持つボタンへ，図の保存とコピーを結び付ける．
export function bindFigureActions(card, getSvg, baseName) {
  card.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-export]');
    const action = button && FIGURE_ACTIONS[button.dataset.export];
    if (!action) {
      return;
    }
    const svgText = getSvg();
    if (!svgText) {
      report(button, false, '図がまだありません');
      return;
    }
    try {
      await action.run(svgText, baseName);
      report(button, true, action.done);
    } catch (error) {
      // 原因は権限の拒否と変換の失敗のどちらもありうる．画面には結果だけを示し，
      // 詳細は開発者ツールで確かめられるように残す．
      console.error(error);
      report(button, false, action.failed);
    }
  });
}
