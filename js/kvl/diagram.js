// 第 2 法則の回路図．3 本の縦の枝路を上下の導線で結び，各枝路へ抵抗と電源を直列に置く．
// 図記号は JIS C 0617 に合わせる．抵抗は長方形，電源は長短 2 本の線で，長い線が正極．
import { quantityText, symbolText } from '../core/format.js';
import {
  DEFAULT_DIAGRAM_OPTIONS,
  FONT_SANS,
  FONT_SIZE,
  INK,
  STROKE,
  arrowColorOf,
  arrowHead,
  dot,
  fmt,
  labelParts,
  partsWidth,
  svgDocument,
  textElement,
  wire,
} from '../core/svg.js';
import { LOOP_NAMES, POSITION_NAMES } from './model.js';

const BRANCH_SPACING = 200;
const Y_TOP = 0;
const Y_BOTTOM = 270;
const Y_ARROW = 38;
const RESISTOR_TOP = 74;
const RESISTOR_BOTTOM = 138;
const RESISTOR_HALF_WIDTH = 11;
const Y_SOURCE = 204;
const PLATE_GAP = 8;
const LONG_PLATE_HALF = 18;
const SHORT_PLATE_HALF = 9;
const LABEL_GAP = 10;
// ラベルは部品の右へ置き，左端を 1 本の縦の線にそろえる．同じ枝路の量記号を縦に並べるためである．
// 部品のうち最も幅の広い，電源の長い線を基準にする．
const LABEL_OFFSET = LONG_PLATE_HALF + LABEL_GAP;
const LABEL_BASELINE = FONT_SIZE * 0.35;
const LOOP_CENTER_Y = 166;
const LOOP_RADIUS = 22;
const PADDING = 16;

function plate(x, y, half) {
  return `<line x1="${fmt(x - half)}" y1="${fmt(y)}" x2="${fmt(x + half)}" y2="${fmt(y)}" stroke="${INK}" stroke-width="${STROKE}"/>`;
}

function drawBranch(branch, x) {
  const parts = [];
  let from = Y_TOP;
  if (branch.resistor.present) {
    parts.push(
      wire(x, from, x, RESISTOR_TOP),
      `<rect class="resistor" x="${fmt(x - RESISTOR_HALF_WIDTH)}" y="${RESISTOR_TOP}" width="${RESISTOR_HALF_WIDTH * 2}" ` +
        `height="${RESISTOR_BOTTOM - RESISTOR_TOP}" fill="#ffffff" stroke="${INK}" stroke-width="${STROKE}"/>`,
    );
    from = RESISTOR_BOTTOM;
  }
  if (branch.source.present) {
    const upper = Y_SOURCE - PLATE_GAP / 2;
    const lower = Y_SOURCE + PLATE_GAP / 2;
    const positiveOnTop = branch.source.polarity === 'up';
    parts.push(
      wire(x, from, x, upper),
      `<g class="source">${plate(x, upper, positiveOnTop ? LONG_PLATE_HALF : SHORT_PLATE_HALF)}` +
        `${plate(x, lower, positiveOnTop ? SHORT_PLATE_HALF : LONG_PLATE_HALF)}</g>`,
    );
    from = lower;
  }
  parts.push(wire(x, from, x, Y_BOTTOM));
  return parts.join('');
}

// 枝路に添えるラベルを，上から電流・抵抗・起電力の順に返す．
function branchLabels(branch, settings) {
  const items = [{ quantity: branch.current, y: Y_ARROW }];
  if (branch.resistor.present) {
    items.push({ quantity: branch.resistor, y: (RESISTOR_TOP + RESISTOR_BOTTOM) / 2 });
  }
  if (branch.source.present) {
    items.push({ quantity: branch.source, y: Y_SOURCE });
  }
  return items.map(({ quantity, y }) => {
    const parts = labelParts(
      { symbol: quantity.symbol, value: quantity.value, unitId: quantity.unit, known: !quantity.unknown },
      settings,
    );
    return { y, parts, width: partsWidth(parts) };
  });
}

// 枝路の中心線の x 座標を，左・中央・右の順に返す．
// ラベルが長いときは，右隣の枝路に重ならないところまで間隔を広げる．
// 片側だけを広げると回路の形が偏るため，2 つの間隔は同じ値にする．
function branchPositions(labelSets) {
  // 右の枝路のラベルは回路の外へ出るため，間隔には影響しない．
  const widest = Math.max(...labelSets.slice(0, -1).flatMap((labels) => labels.map((label) => label.width)));
  const needed = Math.ceil(LABEL_OFFSET + widest + LABEL_GAP + LONG_PLATE_HALF);
  const spacing = Math.max(BRANCH_SPACING, needed);
  return labelSets.map((_, position) => position * spacing);
}

// 閉回路をたどる向きを示す円弧．下側を開けた 270 度の弧の先に矢じりを付ける．
function drawLoop(centerX, name, direction, color) {
  const point = (degrees) => {
    const radians = (degrees * Math.PI) / 180;
    return [centerX + LOOP_RADIUS * Math.cos(radians), LOOP_CENTER_Y + LOOP_RADIUS * Math.sin(radians)];
  };
  // 角度は画面上で時計回りに増える．時計回りの弧は左下（135 度）から右下（45 度）へ進む．
  const clockwise = direction === 'cw';
  const [startX, startY] = point(clockwise ? 135 : 45);
  const [endX, endY] = point(clockwise ? 45 : 135);
  const slant = Math.SQRT1_2;
  return (
    `<path class="loop" d="M ${fmt(startX)} ${fmt(startY)} A ${LOOP_RADIUS} ${LOOP_RADIUS} 0 1 ${clockwise ? 1 : 0} ${fmt(endX)} ${fmt(endY)}" ` +
    `fill="none" stroke="${color}" stroke-width="1.5"/>` +
    arrowHead({ x: endX, y: endY, dx: clockwise ? -slant : slant, dy: slant, color, length: 11, half: 5, className: 'loop-arrow' }) +
    textElement({
      x: centerX,
      y: LOOP_CENTER_Y + 6,
      anchor: 'middle',
      parts: [{ kind: 'text', text: name }],
      fontSize: 16,
      family: FONT_SANS,
    })
  );
}

export function kvlAltText(model, options = {}) {
  const describe = (quantity) =>
    !quantity.unknown || options.showAnswer
      ? quantityText(quantity.symbol, quantity.value, quantity.unit, options)
      : `${symbolText(quantity.symbol)}（未知）`;
  const branches = model.branches.map((branch) => {
    const items = [];
    if (branch.source.present) {
      items.push(`${describe(branch.source)}（${branch.source.polarity === 'up' ? '上' : '下'}が正極）`);
    }
    if (branch.resistor.present) {
      items.push(describe(branch.resistor));
    }
    items.push(`電流 ${describe(branch.current)} は${branch.current.direction === 'up' ? '上' : '下'}向き`);
    return `${POSITION_NAMES[branch.position]}の枝路は ${items.join('，')}`;
  });
  return `電源と抵抗を直列にした枝路 3 本を，並列に接続した回路図．${branches.join('．')}．`;
}

export function renderKvlSvg(model, options = {}) {
  const settings = { ...DEFAULT_DIAGRAM_OPTIONS, ...options };
  const color = arrowColorOf(settings);
  const labelSets = model.branches.map((branch) => branchLabels(branch, settings));
  const positions = branchPositions(labelSets);
  const [first, middle, last] = positions;
  const left = first - LONG_PLATE_HALF;
  let right = last + LONG_PLATE_HALF;

  const body = [wire(first, Y_TOP, last, Y_TOP), wire(first, Y_BOTTOM, last, Y_BOTTOM)];
  const labels = [];
  const arrows = [];
  for (const branch of model.branches) {
    const x = positions[branch.position];
    body.push(drawBranch(branch, x));
    arrows.push(arrowHead({ x, y: Y_ARROW, dx: 0, dy: branch.current.direction === 'up' ? -1 : 1, color }));
    const labelX = x + LABEL_OFFSET;
    for (const label of labelSets[branch.position]) {
      labels.push(textElement({ x: labelX, y: label.y + LABEL_BASELINE, parts: label.parts }));
      right = Math.max(right, labelX + label.width);
    }
  }

  const loops = model.showLoops
    ? model.equations.loops
        .map((loop, index) =>
          drawLoop((positions[index] + positions[index + 1]) / 2, LOOP_NAMES[index], loop.direction, color),
        )
        .join('')
    : '';
  const nodes = dot(middle, Y_TOP) + dot(middle, Y_BOTTOM);
  const nodeLabels = model.showNodes
    ? textElement({ x: middle, y: Y_TOP - 12, anchor: 'middle', parts: [{ kind: 'text', text: 'a' }] }) +
      textElement({ x: middle, y: Y_BOTTOM + 26, anchor: 'middle', parts: [{ kind: 'text', text: 'b' }] })
    : '';

  const minY = Y_TOP - 36;
  return svgDocument({
    idPrefix: settings.idPrefix,
    minX: left - PADDING,
    minY,
    width: right - left + PADDING * 2,
    height: Y_BOTTOM + 40 - minY,
    title: 'キルヒホッフの第 2 法則の回路図',
    desc: kvlAltText(model, settings),
    body: `${body.join('')}${loops}${arrows.join('')}${nodes}${labels.join('')}${nodeLabels}`,
  });
}
