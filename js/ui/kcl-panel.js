// 第 1 法則のタブ．フォームの設定を読み，図・問題文・解答を作り直す．
import { escapeXml } from '../core/expr.js';
import { MAX_EXACT_DECIMALS, symbolText } from '../core/format.js';
import {
  computeKcl,
  defaultKclState,
  kclSymbol,
  oppositeFlow,
  randomKclAngles,
  randomKclValues,
  resizeKclBranches,
} from '../kcl/model.js';
import { bindFigureActions } from './export.js';
import { bindCopyButtons, report } from './feedback.js';
import { STALE_TEXT, cellHtml, markInvalid, noticesHtml, optionsHtml, setHtml, symbolHtml, unitOptionsHtml } from './html.js';
import { createProblemReporter, createUndo } from './problems.js';
import { kclView } from './views.js';

const DIRECTIONS = [
  { value: 'in', label: '流入' },
  { value: 'out', label: '流出' },
];
// 誤りを示す入力欄．求める電流は値の欄を持たない．
const CHECKED_FIELDS = ['value', 'angle'];
const RANDOM_DONE = { 'random-values': '数値を入れ替えました', 'random-angles': '角度を入れ替えました' };

// 1 本の導線の行．セルは「向き・値・単位・求める・角度」の順に並べる．
function rowHtml(branch, index, unknownIndex) {
  const symbol = kclSymbol(index);
  const name = symbolText(symbol);
  const isUnknown = index === unknownIndex;
  const value = isUnknown
    ? cellHtml('value', '値', '<span class="auto-value">自動</span>', { control: false })
    : cellHtml(
        'value',
        '値',
        `<input type="text" inputmode="decimal" autocomplete="off" size="6" name="value-${index}" ` +
          `aria-label="${name} の値" value="${escapeXml(branch.value)}">`,
      );
  return `<tr role="row">
    <th scope="row" role="rowheader" class="cell-symbol">${symbolHtml(symbol)}</th>
    ${cellHtml('direction', '向き', `<select name="direction-${index}" class="field-direction" aria-label="${name} の向き">${optionsHtml(DIRECTIONS, branch.direction)}</select>`)}
    ${value}
    ${cellHtml('unit', '単位', `<select name="unit-${index}" aria-label="${name} の単位">${unitOptionsHtml('current', branch.unit)}</select>`)}
    ${cellHtml('unknown', '求める', `<input type="radio" name="unknown" value="${index}" aria-label="${name} を求める"${isUnknown ? ' checked' : ''}>`, { check: true })}
    ${cellHtml('angle', '角度', `<input type="text" inputmode="numeric" autocomplete="off" size="4" name="angle-${index}" aria-label="${name} の角度（度）" value="${escapeXml(String(branch.angle))}">`)}
  </tr>`;
}

export function initKclPanel({ getNotation }) {
  const form = document.getElementById('kcl-form');
  const rows = document.getElementById('kcl-branches');
  const messages = document.getElementById('kcl-messages');
  const outputs = form.closest('.panel-body').querySelector('.outputs');
  const staleNote = outputs.querySelector('.stale-note');
  const figure = document.getElementById('kcl-figure');
  const problem = document.getElementById('kcl-problem');
  const answer = document.getElementById('kcl-answer');
  const steps = document.getElementById('kcl-steps');
  const showAnswer = document.getElementById('kcl-show-answer');
  const undo = createUndo(
    form.querySelector('button[data-action="undo"]'),
    form.querySelector('button[data-action="random-values"]'),
  );

  let state = defaultKclState();
  let model = computeKcl(state);
  const current = { svg: '', problem: '', steps: '' };

  function writeForm() {
    form.elements.count.value = String(state.branches.length);
    form.elements.nodeName.value = state.nodeName;
    form.elements.unknownArrow.value = state.showUnknownArrow ? 'shown' : 'hidden';
    rows.innerHTML = state.branches.map((branch, index) => rowHtml(branch, index, state.unknownIndex)).join('');
  }

  function readForm() {
    state = {
      nodeName: form.elements.nodeName.value,
      showUnknownArrow: form.elements.unknownArrow.value === 'shown',
      unknownIndex: state.unknownIndex,
      branches: state.branches.map((branch, index) => ({
        direction: form.elements[`direction-${index}`].value,
        // 求める電流は値の欄を持たないため，直前の値を保つ．
        value: index === state.unknownIndex ? branch.value : form.elements[`value-${index}`].value,
        unit: form.elements[`unit-${index}`].value,
        // 角度は入力した文字のまま渡す．整数として読めるかは，モデルが確かめる．
        angle: form.elements[`angle-${index}`].value,
      })),
    };
  }

  // 求める電流を切り替える．それまでの未知の電流には，計算済みの値を入力値として残す．
  function switchUnknown(nextIndex) {
    const previous = model.ok ? model.unknown : null;
    const branches = state.branches.map((branch, index) => {
      if (!previous || index !== previous.index) {
        return branch;
      }
      // 負の値は向きを反転して正の値に直す．入力欄は正の値だけを受け付けるためである．
      const reversed = previous.value.sign() < 0;
      const magnitude = previous.value.abs();
      return {
        ...branch,
        direction: reversed ? oppositeFlow(branch.direction) : branch.direction,
        // 丸めた値を入れると回路の値が変わるため，計算した値をそのまま入れる．
        // 桁が入力の上限を超えるときは，次の計算で誤りとして知らせる．
        value: magnitude.toExactDecimal(MAX_EXACT_DECIMALS) ?? '',
      };
    });
    state = { ...state, branches, unknownIndex: nextIndex };
  }

  // 誤りを画面へ反映する．誤りのある欄に印を付け，理由を表の下へ出す．
  // 図・問題文・解答は最後に計算できた内容のまま残し，古い内容であることを示す．
  function showProblems(problems) {
    const hasProblem = problems.length > 0;
    state.branches.forEach((_, index) => {
      for (const name of CHECKED_FIELDS) {
        const input = form.elements[`${name}-${index}`];
        if (input) {
          markInvalid(input, problems.some((item) => item.index === index && item.field === name), messages.id);
        }
      }
    });
    outputs.dataset.stale = String(hasProblem);
    staleNote.textContent = hasProblem && current.svg !== '' ? STALE_TEXT : '';
    if (hasProblem) {
      setHtml(messages, noticesHtml({ errors: problems.map((item) => item.message) }));
    }
  }

  const reporter = createProblemReporter(form, showProblems);

  function update() {
    model = computeKcl(state);
    const view = kclView(model, getNotation(), { showAnswer: showAnswer.checked, idPrefix: 'kcl-figure' });
    if (!view.ok) {
      reporter.report(view.errors);
      return;
    }
    reporter.report([]);

    setHtml(messages, view.messagesHtml);
    current.svg = view.svg;
    setHtml(figure, view.svg);
    current.problem = view.problem;
    problem.textContent = view.problem;
    setHtml(answer, view.answerHtml);
    current.steps = view.stepsText;
    setHtml(steps, view.stepsHtml);
  }

  function onChange(event) {
    const { name } = event.target;
    // 手で設定を変えたあとは，おまかせの前へ戻す操作を出さない．戻すと，その変更も失われるためである．
    undo.clear();
    if (name === 'count') {
      readForm();
      state = resizeKclBranches(state, Number(event.target.value));
      writeForm();
    } else if (name === 'unknown') {
      readForm();
      const nextIndex = Number(event.target.value);
      switchUnknown(nextIndex);
      writeForm();
      form.querySelector(`input[name="unknown"][value="${nextIndex}"]`).focus();
    } else {
      readForm();
    }
    update();
  }

  form.addEventListener('input', onChange);
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) {
      return;
    }
    const { action } = button.dataset;
    if (action === 'undo') {
      state = undo.take();
      writeForm();
      update();
      report(button, true, '元に戻しました');
      return;
    }
    readForm();
    const previous = state;
    if (action === 'random-values') {
      state = randomKclValues(state);
    } else if (action === 'random-angles') {
      const angles = randomKclAngles(state.branches.length);
      state = { ...state, branches: state.branches.map((branch, index) => ({ ...branch, angle: angles[index] })) };
    }
    undo.offer(previous);
    writeForm();
    update();
    report(button, true, RANDOM_DONE[action]);
  });
  showAnswer.addEventListener('change', update);

  bindFigureActions(outputs, () => current.svg, 'kirchhoff-law1');
  bindCopyButtons(outputs, { problem: () => current.problem, steps: () => current.steps });

  writeForm();
  update();
  return { update };
}
