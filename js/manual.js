// マニュアルのページの起点．data-example を持つ要素へ，図と途中式の例を描く．
import { renderManualExample } from './manual/examples.js';
import { setHtml } from './ui/html.js';

for (const holder of document.querySelectorAll('[data-example]')) {
  // 例の HTML は既定の問題だけから作る．利用者の入力は含まない．
  const html = renderManualExample(holder.dataset.example, holder.id);
  if (html !== null) {
    setHtml(holder, html);
  }
}
