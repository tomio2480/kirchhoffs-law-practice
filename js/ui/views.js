// 画面へ出す内容を，モデルから文字列として組み立てる．画面の要素には触れない．
// どの欄へ何を出すかを，ブラウザ無しのテストで確かめられるようにするためである．
import { stepsToHtml, stepsToText } from '../core/steps.js';
import { kclNotices } from '../kcl/model.js';
import { kclAnswerSteps, kclProblemText, kclSolutionSteps } from '../kcl/text.js';
import { renderKclSvg } from '../kcl/diagram.js';
import { kvlNotices } from '../kvl/model.js';
import { deriveKvl } from '../kvl/derive.js';
import { kvlAllValueSteps, kvlAnswerSteps, kvlMatrixSteps, kvlProblemText, kvlSolutionSteps } from '../kvl/text.js';
import { renderKvlSvg } from '../kvl/diagram.js';
import { noticesHtml } from './html.js';

const NO_STEPS_HTML = '<p>求める量が選ばれていません．</p>';
const NO_MATRIX_HTML = '<p>行列による解法は，求める量が 3 つの電流（起電力と抵抗がすべて既知）のときに表示します．</p>';

// 入力に誤りがあるときは { ok: false, errors } を返し，出力は作らない．
// errors の各要素は message を持つ．誤りのある欄が分かるときは，その手がかりも持つ．
// messagesHtml は設定の欄に出す．求める量の値と符号に触れる注意は answerHtml にだけ入れる．
export function kclView(model, notation, figure) {
  if (!model.ok) {
    return { ok: false, errors: model.errors };
  }
  const notices = kclNotices(model);
  const solution = kclSolutionSteps(model, notation);
  return {
    ok: true,
    messagesHtml: noticesHtml({ warnings: notices.settings }),
    svg: renderKclSvg(model, { ...notation, ...figure }),
    problem: kclProblemText(model, notation),
    answerHtml: stepsToHtml(kclAnswerSteps(model, notation), notation) + noticesHtml({ warnings: notices.answer }),
    stepsHtml: stepsToHtml(solution, notation),
    stepsText: stepsToText(solution, notation),
  };
}

export function kvlView(model, notation, figure) {
  if (!model.ok) {
    return { ok: false, errors: model.errors };
  }
  const derived = deriveKvl(model);
  const hasUnknown = model.unknownKeys.length > 0;
  if (hasUnknown && !derived.ok) {
    return { ok: false, errors: [{ message: derived.reason }] };
  }
  const notices = kvlNotices(model);
  // 求める量が無いときも，図と問題文は作る．その旨は注意として伝える．
  const warnings = hasUnknown ? notices.settings : [...notices.settings, derived.reason];
  const solution = hasUnknown ? kvlSolutionSteps(model) : null;
  const byMatrix = kvlMatrixSteps(model);
  return {
    ok: true,
    messagesHtml: noticesHtml({ warnings }),
    svg: renderKvlSvg(model, { ...notation, ...figure }),
    problem: kvlProblemText(model, notation),
    answerHtml: hasUnknown
      ? stepsToHtml(kvlAnswerSteps(model), notation) + noticesHtml({ warnings: notices.answer })
      : NO_STEPS_HTML,
    valuesHtml: stepsToHtml(kvlAllValueSteps(model), notation),
    stepsHtml: solution ? stepsToHtml(solution, notation) : NO_STEPS_HTML,
    stepsText: solution ? stepsToText(solution, notation) : '',
    matrixHtml: byMatrix ? stepsToHtml(byMatrix, notation) : NO_MATRIX_HTML,
    matrixText: byMatrix ? stepsToText(byMatrix, notation) : '',
  };
}
