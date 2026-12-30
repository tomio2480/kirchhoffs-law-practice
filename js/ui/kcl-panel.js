// 第 1 法則のタブ．フォームの設定を読み，図・問題文・解答を作り直す．
import { escapeXml } from '../core/expr.js';
import { stepsToHtml, stepsToText } from '../core/steps.js';
import { MAX_EXACT_DECIMALS, quantityText, symbolText } from '../core/format.js';
import { computeKcl, defaultKclState, kclSymbol, randomKclAngles, randomKclValues, resizeKclBranches } from '../kcl/model.js';
import { kclAnswerSteps, kclProblemText, kclSolutionSteps } from '../kcl/text.js';
import { renderKclSvg } from '../kcl/diagram.js';
import { bindFigureActions } from './export.js';
import { bindCopyButtons } from './feedback.js';
import { noticesHtml, optionsHtml, setHtml, symbolHtml, unitOptionsHtml } from './html.js';

const DIRECTIONS = [
  { value: 'in', label: '流入' },
  { value: 'out', label: '流出' },
];

function rowHtml(branch, index, unknownIndex) {
  const symbol = kclSymbol(index);
  const name = symbolText(symbol);
  const isUnknown = index === unknownIndex;
  return `<tr>
    <th scope="row">${symbolHtml(symbol)}</th>
    <td><input type="radio" name="unknown" value="${index}" aria-label="${name} を求める"${isUnknown ? ' checked' : ''}></td>
    <td><select name="direction-${index}" class="field-direction" aria-label="${name} の向き">${optionsHtml(DIRECTIONS, branch.direction)}</select></td>
    <td><input type="text" inputmode="decimal" autocomplete="off" size="6" name="value-${index}"
      aria-label="${name} の値${isUnknown ? '（自動で決まる）' : ''}"
      ${isUnknown ? 'value="" placeholder="自動" disabled' : `value="${escapeXml(branch.value)}"`}></td>
    <td><select name="unit-${index}" aria-label="${name} の単位">${unitOptionsHtml('current', branch.unit)}</select></td>
    <td><input type="number" name="angle-${index}" min="0" max="359" step="5" value="${branch.angle}" aria-label="${name} の角度（度）"></td>
  </tr>`;
}

function normalizeAngle(text) {
  const angle = Number(text);
  return Number.isFinite(angle) ? ((Math.round(angle) % 360) + 360) % 360 : 0;
}

export function initKclPanel({ getNotation }) {
  const form = document.getElementById('kcl-form');
  const rows = document.getElementById('kcl-branches');
  const messages = document.getElementById('kcl-messages');
  const outputs = form.closest('.panel-body').querySelector('.outputs');
  const figure = document.getElementById('kcl-figure');
  const problem = document.getElementById('kcl-problem');
  const answer = document.getElementById('kcl-answer');
  const steps = document.getElementById('kcl-steps');
  const showAnswer = document.getElementById('kcl-show-answer');

  let state = defaultKclState();
  let model = computeKcl(state);
  const current = { svg: '', problem: '', steps: '' };

  function writeForm() {
    form.elements.count.value = String(state.branches.length);
    form.elements.nodeName.value = state.nodeName;
    form.elements.showUnknownArrow.checked = state.showUnknownArrow;
    rows.innerHTML = state.branches.map((branch, index) => rowHtml(branch, index, state.unknownIndex)).join('');
  }

  function readForm() {
    state = {
      nodeName: form.elements.nodeName.value,
      showUnknownArrow: form.elements.showUnknownArrow.checked,
      unknownIndex: state.unknownIndex,
      branches: state.branches.map((branch, index) => ({
        direction: form.elements[`direction-${index}`].value,
        // 求める電流の欄は無効にしてあるため，直前の値を保つ．
        value: index === state.unknownIndex ? branch.value : form.elements[`value-${index}`].value,
        unit: form.elements[`unit-${index}`].value,
        angle: normalizeAngle(form.elements[`angle-${index}`].value),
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
        direction: reversed ? (branch.direction === 'in' ? 'out' : 'in') : branch.direction,
        // 丸めた値を入れると回路の値が変わるため，計算した値をそのまま入れる．
        // 桁が入力の上限を超えるときは，次の計算で誤りとして知らせる．
        value: magnitude.toExactDecimal(MAX_EXACT_DECIMALS) ?? '',
      };
    });
    state = { ...state, branches, unknownIndex: nextIndex };
  }

  function update() {
    model = computeKcl(state);
    for (const [index] of state.branches.entries()) {
      const invalid = model.errors.some((error) => error.index === index);
      form.elements[`value-${index}`].setAttribute('aria-invalid', String(invalid));
    }
    if (!model.ok) {
      outputs.dataset.stale = 'true';
      setHtml(messages, noticesHtml({ errors: model.errors.map((error) => error.message), stale: current.svg !== '' }));
      return;
    }
    outputs.dataset.stale = 'false';

    const notation = getNotation();
    const warnings = [];
    if (model.unknownSign < 0) {
      const text = quantityText(model.unknown.symbol, model.unknown.value, model.unknown.unit, notation);
      warnings.push(`${text} と負の値になります．「向き」を切り替えると，矢印どおりの正の値になります．`);
    } else if (model.unknownSign === 0) {
      warnings.push(`${symbolText(model.unknown.symbol)} は 0 になります．この導線に電流は流れません．`);
    }
    setHtml(messages, noticesHtml({ warnings }));

    current.svg = renderKclSvg(model, { ...notation, showAnswer: showAnswer.checked, idPrefix: 'kcl-figure' });
    setHtml(figure, current.svg);
    current.problem = kclProblemText(model, notation);
    problem.textContent = current.problem;
    setHtml(answer, stepsToHtml(kclAnswerSteps(model, notation), notation));
    const solution = kclSolutionSteps(model, notation);
    current.steps = stepsToText(solution, notation);
    setHtml(steps, stepsToHtml(solution, notation));
  }

  function onChange(event) {
    const { name } = event.target;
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
    const action = event.target.closest('button[data-action]')?.dataset.action;
    if (!action) {
      return;
    }
    readForm();
    if (action === 'random-values') {
      state = randomKclValues(state);
    } else if (action === 'random-angles') {
      const angles = randomKclAngles(state.branches.length);
      state = { ...state, branches: state.branches.map((branch, index) => ({ ...branch, angle: angles[index] })) };
    }
    writeForm();
    update();
  });
  showAnswer.addEventListener('change', update);

  bindFigureActions(outputs, () => current.svg, 'kirchhoff-law1');
  bindCopyButtons(outputs, { problem: () => current.problem, steps: () => current.steps });

  writeForm();
  update();
  return { update };
}
