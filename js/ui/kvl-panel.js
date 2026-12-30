// 第 2 法則のタブ．フォームの設定を読み，図・問題文・解答を作り直す．
import { escapeXml } from '../core/expr.js';
import { formatNumber, symbolText } from '../core/format.js';
import { stepsToHtml, stepsToText } from '../core/steps.js';
import { POSITION_NAMES, computeKvl, defaultKvlState, randomKvlValues } from '../kvl/model.js';
import { deriveKvl } from '../kvl/derive.js';
import { kvlAllValueSteps, kvlAnswerSteps, kvlMatrixSteps, kvlProblemText, kvlSolutionSteps } from '../kvl/text.js';
import { renderKvlSvg } from '../kvl/diagram.js';
import { bindFigureActions } from './export.js';
import { bindCopyButtons, report } from './feedback.js';
import { noticesHtml, optionsHtml, setHtml, symbolHtml, unitOptionsHtml } from './html.js';

const SUB_OPTIONS = ['1', '2', '3'].map((sub) => ({ value: sub, label: sub }));
const POLARITIES = [
  { value: 'up', label: '上が ＋' },
  { value: 'down', label: '下が ＋' },
];
const DIRECTIONS = [
  { value: 'up', label: '上向き' },
  { value: 'down', label: '下向き' },
];
// 電源と抵抗のうち，その部品が無いときに操作できなくする入力欄．
const DEPENDENT_FIELDS = { source: ['polarity', 'value', 'unit', 'unknown'], resistor: ['value', 'unit', 'unknown'] };
const VALUE_KEYS = { source: 'E', resistor: 'R' };

const NO_STEPS_HTML = '<p>求める量が選ばれていません．</p>';
const NO_MATRIX_HTML = '<p>行列による解法は，求める量が 3 つの電流（起電力と抵抗がすべて既知）のときに表示します．</p>';

function checkHtml(name, checked, label) {
  return `<input type="checkbox" name="${name}" aria-label="${escapeXml(label)}"${checked ? ' checked' : ''}>`;
}

// 1 つの量（起電力・抵抗・電流）の行．cells は「置く・向き・値・単位・求める」の順に並べる．
function rowHtml(symbol, cells) {
  return `<tr><th scope="row">${symbolHtml(symbol)}</th>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
}

function valueHtml(part, position, settings, name) {
  return (
    `<input type="text" inputmode="decimal" autocomplete="off" name="${part}-value-${position}" ` +
    `aria-label="${escapeXml(name)} の値" value="${escapeXml(settings.value)}">`
  );
}

function selectHtml(name, label, options, className = '') {
  return `<select name="${name}" aria-label="${escapeXml(label)}"${className ? ` class="${className}"` : ''}>${options}</select>`;
}

// 1 本の枝路の行のまとまり．見出しの行で添字を選び，続く 3 行で起電力・抵抗・電流を設定する．
function groupHtml(branch, position) {
  const place = POSITION_NAMES[position];
  const symbols = Object.fromEntries(['E', 'R', 'I'].map((base) => [base, { base, sub: branch.sub }]));
  const names = Object.fromEntries(Object.entries(symbols).map(([base, symbol]) => [base, symbolText(symbol)]));
  const { source, resistor, current } = branch;
  return `<tbody>
    <tr class="group-row">
      <th colspan="6" scope="rowgroup">
        <span class="group-name">${place}の枝路</span>
        <label class="inline-field">添字
          <select name="sub-${position}" aria-label="${place}の枝路の添字">${optionsHtml(SUB_OPTIONS, branch.sub)}</select>
        </label>
      </th>
    </tr>
    ${rowHtml(symbols.E, [
      checkHtml(`source-present-${position}`, source.present, `電源 ${names.E} を置く`),
      selectHtml(`source-polarity-${position}`, `${names.E} の極性`, optionsHtml(POLARITIES, source.polarity), 'field-polarity'),
      valueHtml('source', position, source, names.E),
      selectHtml(`source-unit-${position}`, `${names.E} の単位`, unitOptionsHtml('voltage', source.unit)),
      checkHtml(`source-unknown-${position}`, source.unknown, `${names.E} を求める`),
    ])}
    ${rowHtml(symbols.R, [
      checkHtml(`resistor-present-${position}`, resistor.present, `抵抗 ${names.R} を置く`),
      '',
      valueHtml('resistor', position, resistor, names.R),
      selectHtml(`resistor-unit-${position}`, `${names.R} の単位`, unitOptionsHtml('resistance', resistor.unit)),
      checkHtml(`resistor-unknown-${position}`, resistor.unknown, `${names.R} を求める`),
    ])}
    ${rowHtml(symbols.I, [
      '',
      selectHtml(`current-direction-${position}`, `${names.I} の矢印の向き`, optionsHtml(DIRECTIONS, current.direction), 'field-polarity'),
      `<input type="text" name="current-value-${position}" aria-label="${escapeXml(names.I)} の値（自動で決まる）" placeholder="自動" readonly>`,
      selectHtml(`current-unit-${position}`, `${names.I} の単位`, unitOptionsHtml('current', current.unit)),
      checkHtml(`current-unknown-${position}`, current.unknown, `${names.I} を求める`),
    ])}
  </tbody>`;
}

function currentValueText(current) {
  const formatted = formatNumber(current.value);
  return formatted.approx ? `≈ ${formatted.text}` : formatted.text;
}

export function initKvlPanel({ getNotation }) {
  const form = document.getElementById('kvl-form');
  const table = document.getElementById('kvl-branches');
  const messages = document.getElementById('kvl-messages');
  const outputs = form.closest('.panel-body').querySelector('.outputs');
  const figure = document.getElementById('kvl-figure');
  const problem = document.getElementById('kvl-problem');
  const answer = document.getElementById('kvl-answer');
  const values = document.getElementById('kvl-values');
  const steps = document.getElementById('kvl-steps');
  const matrix = document.getElementById('kvl-matrix');
  const showAnswer = document.getElementById('kvl-show-answer');
  const field = (name) => form.elements[name];

  let state = defaultKvlState();
  const current = { svg: '', problem: '', steps: '', matrix: '' };

  function writeForm() {
    // 見出し（caption と thead）は残し，枝路の行だけを作り直す．
    for (const group of table.querySelectorAll('tbody')) {
      group.remove();
    }
    table.insertAdjacentHTML('beforeend', state.branches.map(groupHtml).join(''));
    field('showLoops').checked = state.showLoops;
    field('showNodes').checked = state.showNodes;
    state.loops.forEach((loop, index) => {
      field(`loop${index}`).value = loop.direction;
    });
  }

  function readForm() {
    state = {
      showLoops: field('showLoops').checked,
      showNodes: field('showNodes').checked,
      loops: state.loops.map((_, index) => ({ direction: field(`loop${index}`).value })),
      branches: state.branches.map((_, position) => ({
        sub: field(`sub-${position}`).value,
        source: {
          present: field(`source-present-${position}`).checked,
          polarity: field(`source-polarity-${position}`).value,
          value: field(`source-value-${position}`).value,
          unit: field(`source-unit-${position}`).value,
          unknown: field(`source-unknown-${position}`).checked,
        },
        resistor: {
          present: field(`resistor-present-${position}`).checked,
          value: field(`resistor-value-${position}`).value,
          unit: field(`resistor-unit-${position}`).value,
          unknown: field(`resistor-unknown-${position}`).checked,
        },
        current: {
          direction: field(`current-direction-${position}`).value,
          unit: field(`current-unit-${position}`).value,
          unknown: field(`current-unknown-${position}`).checked,
        },
      })),
    };
  }

  // 添字を選び直したとき，同じ添字を持っていた枝路へ元の添字を渡して入れ替える．
  function swapSub(position, previousSub) {
    const nextSub = state.branches[position].sub;
    state = {
      ...state,
      branches: state.branches.map((branch, index) =>
        index !== position && branch.sub === nextSub ? { ...branch, sub: previousSub } : branch,
      ),
    };
  }

  function syncFields(model) {
    state.branches.forEach((branch, position) => {
      for (const [part, names] of Object.entries(DEPENDENT_FIELDS)) {
        for (const name of names) {
          field(`${part}-${name}-${position}`).disabled = !branch[part].present;
        }
        const invalid = model.errors.some((error) => error.key === `${VALUE_KEYS[part]}${position}`);
        field(`${part}-value-${position}`).setAttribute('aria-invalid', String(invalid));
      }
      // 求める電流の値は答えにあたるため，設定の欄には出さない．解答の欄を開くと確かめられる．
      const current = model.branches[position].current;
      field(`current-value-${position}`).value = model.ok && !current.unknown ? currentValueText(current) : '';
    });
  }

  function update() {
    const model = computeKvl(state);
    syncFields(model);
    const derived = model.ok ? deriveKvl(model) : null;
    const hasUnknown = model.unknownKeys.length > 0;
    if (!model.ok || (hasUnknown && !derived.ok)) {
      const errors = model.ok ? [derived.reason] : model.errors.map((error) => error.message);
      outputs.dataset.stale = 'true';
      setHtml(messages, noticesHtml({ errors, stale: current.svg !== '' }));
      return;
    }
    outputs.dataset.stale = 'false';

    const warnings = [...model.warnings];
    if (!hasUnknown) {
      warnings.push(derived.reason);
    }
    for (const branch of model.branches) {
      if (branch.current.value.sign() < 0) {
        warnings.push(`${symbolText(branch.current.symbol)} は負の値です．矢印の向きを切り替えると，正の値になります．`);
      }
    }
    setHtml(messages, noticesHtml({ warnings }));

    const notation = getNotation();
    current.svg = renderKvlSvg(model, { ...notation, showAnswer: showAnswer.checked, idPrefix: 'kvl-figure' });
    setHtml(figure, current.svg);
    current.problem = kvlProblemText(model, notation);
    problem.textContent = current.problem;
    setHtml(answer, hasUnknown ? stepsToHtml(kvlAnswerSteps(model), notation) : NO_STEPS_HTML);
    setHtml(values, stepsToHtml(kvlAllValueSteps(model), notation));

    const solution = hasUnknown ? kvlSolutionSteps(model) : null;
    current.steps = solution ? stepsToText(solution, notation) : '';
    setHtml(steps, solution ? stepsToHtml(solution, notation) : NO_STEPS_HTML);

    const byMatrix = kvlMatrixSteps(model);
    current.matrix = byMatrix ? stepsToText(byMatrix, notation) : '';
    setHtml(matrix, byMatrix ? stepsToHtml(byMatrix, notation) : NO_MATRIX_HTML);
  }

  form.addEventListener('input', (event) => {
    const { name } = event.target;
    if (name.startsWith('sub-')) {
      const position = Number(name.slice('sub-'.length));
      const previousSub = state.branches[position].sub;
      readForm();
      swapSub(position, previousSub);
      writeForm();
      field(name).focus();
    } else {
      readForm();
    }
    update();
  });
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action="random-values"]');
    if (!button) {
      return;
    }
    readForm();
    const next = randomKvlValues(state);
    if (next === null) {
      report(button, false, '条件に合う数値が見つかりませんでした');
      return;
    }
    state = next;
    writeForm();
    update();
    report(button, true, '数値を入れ替えました');
  });
  showAnswer.addEventListener('change', update);

  bindFigureActions(outputs, () => current.svg, 'kirchhoff-law2');
  bindCopyButtons(outputs, {
    problem: () => current.problem,
    steps: () => current.steps,
    matrix: () => current.matrix,
  });

  writeForm();
  update();
  return { update };
}
