// 第 2 法則のタブ．フォームの設定を読み，図・問題文・解答を作り直す．
import { escapeXml } from '../core/expr.js';
import { formatNumber, symbolText } from '../core/format.js';
import { POSITION_NAMES, computeKvl, defaultKvlState, randomKvlValues } from '../kvl/model.js';
import { bindFigureActions } from './export.js';
import { bindCopyButtons, report } from './feedback.js';
import { STALE_TEXT, cellHtml, markInvalid, noticesHtml, optionsHtml, setHtml, symbolHtml, unitOptionsHtml } from './html.js';
import { createProblemReporter, createUndo } from './problems.js';
import { kvlView } from './views.js';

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
const AUTO_TEXT = '自動';

function checkHtml(name, checked, label) {
  return `<input type="checkbox" name="${name}" aria-label="${escapeXml(label)}"${checked ? ' checked' : ''}>`;
}

// 1 つの量（起電力・抵抗・電流）の行．cells は「置く・向き・値・単位・求める」の順に並べる．
function rowHtml(symbol, { present, direction, value, unit, unknown }) {
  const cells = [
    cellHtml('present', '置く', present, { check: true }),
    cellHtml('direction', '向き', direction),
    value,
    cellHtml('unit', '単位', unit),
    cellHtml('unknown', '求める', unknown, { check: true }),
  ];
  return `<tr role="row"><th scope="row" role="rowheader" class="cell-symbol">${symbolHtml(symbol)}</th>${cells.join('')}</tr>`;
}

function valueHtml(part, position, settings, name) {
  return cellHtml(
    'value',
    '値',
    `<input type="text" inputmode="decimal" autocomplete="off" name="${part}-value-${position}" ` +
      `aria-label="${escapeXml(name)} の値" value="${escapeXml(settings.value)}">`,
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
  return `<tbody role="rowgroup">
    <tr class="group-row" role="row">
      <th colspan="6" scope="rowgroup" role="rowheader">
        <span class="group-name">${place}の枝路</span>
        <label class="inline-field">添字
          <select name="sub-${position}" aria-label="${place}の枝路の添字">${optionsHtml(SUB_OPTIONS, branch.sub)}</select>
        </label>
      </th>
    </tr>
    ${rowHtml(symbols.E, {
      present: checkHtml(`source-present-${position}`, source.present, `電源 ${names.E} を置く`),
      direction: selectHtml(`source-polarity-${position}`, `${names.E} の向き（極性）`, optionsHtml(POLARITIES, source.polarity), 'field-polarity'),
      value: valueHtml('source', position, source, names.E),
      unit: selectHtml(`source-unit-${position}`, `${names.E} の単位`, unitOptionsHtml('voltage', source.unit)),
      unknown: checkHtml(`source-unknown-${position}`, source.unknown, `${names.E} を求める`),
    })}
    ${rowHtml(symbols.R, {
      present: checkHtml(`resistor-present-${position}`, resistor.present, `抵抗 ${names.R} を置く`),
      direction: '',
      value: valueHtml('resistor', position, resistor, names.R),
      unit: selectHtml(`resistor-unit-${position}`, `${names.R} の単位`, unitOptionsHtml('resistance', resistor.unit)),
      unknown: checkHtml(`resistor-unknown-${position}`, resistor.unknown, `${names.R} を求める`),
    })}
    ${rowHtml(symbols.I, {
      present: '',
      direction: selectHtml(`current-direction-${position}`, `${names.I} の矢印の向き`, optionsHtml(DIRECTIONS, current.direction), 'field-polarity'),
      // 電流の値は起電力と抵抗から決まるため，入力欄を置かない．
      value: cellHtml('value', '値', `<span class="auto-value" data-current-value="${position}">${AUTO_TEXT}</span>`, { control: false }),
      unit: selectHtml(`current-unit-${position}`, `${names.I} の単位`, unitOptionsHtml('current', current.unit)),
      unknown: checkHtml(`current-unknown-${position}`, current.unknown, `${names.I} を求める`),
    })}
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
  const staleNote = outputs.querySelector('.stale-note');
  const figure = document.getElementById('kvl-figure');
  const problem = document.getElementById('kvl-problem');
  const answer = document.getElementById('kvl-answer');
  const values = document.getElementById('kvl-values');
  const steps = document.getElementById('kvl-steps');
  const matrix = document.getElementById('kvl-matrix');
  const showAnswer = document.getElementById('kvl-show-answer');
  const field = (name) => form.elements[name];
  const randomButton = form.querySelector('button[data-action="random-values"]');
  const undo = createUndo(form.querySelector('button[data-action="undo"]'), randomButton);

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
      }
      // 求める電流の値は答えにあたるため，設定の欄には出さない．解答の欄を開くと確かめられる．
      const branchCurrent = model.branches[position].current;
      const shown = model.ok && !branchCurrent.unknown;
      table.querySelector(`[data-current-value="${position}"]`).textContent = shown ? currentValueText(branchCurrent) : AUTO_TEXT;
    });
  }

  // 誤りを画面へ反映する．誤りのある欄に印を付け，理由を表の下へ出す．
  // 図・問題文・解答は最後に計算できた内容のまま残し，古い内容であることを示す．
  function showProblems(problems) {
    const hasProblem = problems.length > 0;
    state.branches.forEach((_, position) => {
      for (const [part, key] of Object.entries(VALUE_KEYS)) {
        const invalid = problems.some((item) => item.key === `${key}${position}`);
        markInvalid(field(`${part}-value-${position}`), invalid, messages.id);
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
    const model = computeKvl(state);
    syncFields(model);
    const view = kvlView(model, getNotation(), { showAnswer: showAnswer.checked, idPrefix: 'kvl-figure' });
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
    setHtml(values, view.valuesHtml);
    current.steps = view.stepsText;
    setHtml(steps, view.stepsHtml);
    current.matrix = view.matrixText;
    setHtml(matrix, view.matrixHtml);
  }

  form.addEventListener('input', (event) => {
    const { name } = event.target;
    // 手で設定を変えたあとは，おまかせの前へ戻す操作を出さない．戻すと，その変更も失われるためである．
    undo.clear();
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
    const button = event.target.closest('button[data-action]');
    if (!button) {
      return;
    }
    if (button.dataset.action === 'undo') {
      state = undo.take();
      writeForm();
      update();
      report(button, true, '元に戻しました');
      return;
    }
    readForm();
    const next = randomKvlValues(state);
    if (next === null) {
      report(button, false, '条件に合う数値が見つかりませんでした');
      return;
    }
    undo.offer(state);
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
