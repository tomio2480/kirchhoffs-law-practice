// 画面の起点．表記の設定と 2 つのタブを結び付ける．
import { readNotation } from './ui/html.js';
import { initKclPanel } from './ui/kcl-panel.js';
import { initKvlPanel } from './ui/kvl-panel.js';
import { initTabs } from './ui/tabs.js';

const notationForm = document.getElementById('notation-form');
const getNotation = () => readNotation(notationForm);

const panels = [initKclPanel({ getNotation }), initKvlPanel({ getNotation })];

// 表記の設定は両方のタブに効くため，変わるたびに両方を作り直す．
notationForm.addEventListener('input', () => {
  for (const panel of panels) {
    panel.update();
  }
});
notationForm.addEventListener('submit', (event) => event.preventDefault());

initTabs(document.querySelector('.tabs'));
