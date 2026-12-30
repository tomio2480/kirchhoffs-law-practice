// マニュアルに載せる図と途中式の例．
// ツールと同じ部品で既定の問題から作るため，マニュアルの例は画面の表示と必ず一致する．
import { stepsToHtml } from '../core/steps.js';
import { computeKcl, defaultKclState } from '../kcl/model.js';
import { kclSolutionSteps } from '../kcl/text.js';
import { renderKclSvg } from '../kcl/diagram.js';
import { computeKvl, defaultKvlState } from '../kvl/model.js';
import { kvlSolutionSteps } from '../kvl/text.js';
import { renderKvlSvg } from '../kvl/diagram.js';

const kcl = () => computeKcl(defaultKclState());
const kvl = (changes = {}) => computeKvl({ ...defaultKvlState(), ...changes });

// 例の名前と，その HTML を返す関数の対応．idPrefix は，図の title と desc に付ける id の接頭辞．
const EXAMPLES = {
  'kcl-figure': (idPrefix) => renderKclSvg(kcl(), { idPrefix }),
  'kcl-steps': () => stepsToHtml(kclSolutionSteps(kcl())),
  'kvl-figure': (idPrefix) => renderKvlSvg(kvl(), { idPrefix }),
  'kvl-loops-figure': (idPrefix) => renderKvlSvg(kvl({ showLoops: true }), { idPrefix }),
  'kvl-answer-figure': (idPrefix) => renderKvlSvg(kvl(), { idPrefix, showAnswer: true }),
  'kvl-steps': () => stepsToHtml(kvlSolutionSteps(kvl())),
};

export const MANUAL_EXAMPLE_NAMES = Object.freeze(Object.keys(EXAMPLES));

// 名前に対応する例の HTML を返す．名前が登録されていないときは null を返す．
export function renderManualExample(name, idPrefix) {
  return Object.hasOwn(EXAMPLES, name) ? EXAMPLES[name](idPrefix) : null;
}
