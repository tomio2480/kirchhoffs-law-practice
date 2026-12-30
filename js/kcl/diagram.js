// 第 1 法則の図．接続点から任意の角度へ導線を伸ばし，線の上に電流の矢印を置く．
import { quantityText, symbolText } from '../core/format.js';
import { actualUnknownFlow } from './model.js';
import {
  DEFAULT_DIAGRAM_OPTIONS,
  FONT_SIZE,
  arrowColorOf,
  arrowHead,
  dot,
  labelParts,
  partsWidth,
  svgDocument,
  textElement,
  wire,
} from '../core/svg.js';

const WIRE_LENGTH = 130;
const ARROW_POSITION = 0.55;
const LABEL_GAP = 12;
const NODE_LABEL_RADIUS = 22;
const PADDING = 14;
// 導線がこの値より横向きなら，ラベルを線の先の左右へ置く．縦向きに近ければ上下へ置く．
const SIDE_THRESHOLD = 0.3;

function unitVector(angle) {
  const radians = (angle * Math.PI) / 180;
  // SVG の y 軸は下向きのため，符号を反転する．
  return [Math.cos(radians), -Math.sin(radians)];
}

// 導線の先に置くラベルの位置と，その占める範囲を求める．
function placeLabel(parts, ux, uy) {
  const x = (WIRE_LENGTH + LABEL_GAP) * ux;
  const y = (WIRE_LENGTH + LABEL_GAP) * uy;
  const width = partsWidth(parts);
  if (ux > SIDE_THRESHOLD) {
    return { x, y: y + FONT_SIZE * 0.35, anchor: 'start', left: x, right: x + width };
  }
  if (ux < -SIDE_THRESHOLD) {
    return { x, y: y + FONT_SIZE * 0.35, anchor: 'end', left: x - width, right: x };
  }
  const baseline = uy < 0 ? y - 2 : y + FONT_SIZE * 0.85;
  return { x, y: baseline, anchor: 'middle', left: x - width / 2, right: x + width / 2 };
}

// 導線どうしの間が最も広い向きを返す．接続点の名前をそこへ置く．
function widestGapAngle(angles) {
  const sorted = [...angles].sort((a, b) => a - b);
  let best = { gap: -1, middle: 90 };
  sorted.forEach((angle, index) => {
    const next = index === sorted.length - 1 ? sorted[0] + 360 : sorted[index + 1];
    if (next - angle > best.gap) {
      best = { gap: next - angle, middle: angle + (next - angle) / 2 };
    }
  });
  return best.middle;
}

const FLOW_NAMES = { in: '流入', out: '流出' };

// 導線に描く矢印の向きと，ラベルに書く値を決める．
// 矢印を描かない出題では，向きも答えに含まれる．解答用の図には，仮定した向きでなく，
// 実際に流れる向きの矢印と正の値を描く．電流が 0 のときは矢印を描かない．
function drawnFlow(model, branch, showAnswer) {
  if (branch.known || model.showUnknownArrow) {
    return { arrow: true, direction: branch.direction, value: branch.value };
  }
  if (!showAnswer) {
    return { arrow: false, direction: branch.direction, value: branch.value };
  }
  const actual = actualUnknownFlow(model);
  return { arrow: model.unknownSign !== 0, direction: actual.direction, value: actual.magnitude };
}

export function kclAltText(model, options = {}) {
  const node = model.nodeName ? `接続点 ${model.nodeName} ` : '接続点';
  const items = model.branches.map((branch) => {
    const flow = drawnFlow(model, branch, options.showAnswer);
    if (branch.known || options.showAnswer) {
      const text = quantityText(branch.symbol, flow.value, branch.unit, options);
      return flow.arrow ? `${text} が${FLOW_NAMES[flow.direction]}` : `${text} で電流は流れない`;
    }
    return model.showUnknownArrow
      ? `${symbolText(branch.symbol)} は値が未知で${FLOW_NAMES[flow.direction]}の向き`
      : `${symbolText(branch.symbol)} は値も向きも未知`;
  });
  return `${node}に ${model.branches.length} 本の導線が集まる図．${items.join('，')}．`;
}

export function renderKclSvg(model, options = {}) {
  const settings = { ...DEFAULT_DIAGRAM_OPTIONS, ...options };
  const color = arrowColorOf(settings);
  const bounds = { left: -PADDING, right: PADDING, top: -PADDING, bottom: PADDING };
  const grow = (left, right, top, bottom) => {
    bounds.left = Math.min(bounds.left, left);
    bounds.right = Math.max(bounds.right, right);
    bounds.top = Math.min(bounds.top, top);
    bounds.bottom = Math.max(bounds.bottom, bottom);
  };

  const wires = [];
  const arrows = [];
  const labels = [];
  for (const branch of model.branches) {
    const [ux, uy] = unitVector(branch.angle);
    const endX = WIRE_LENGTH * ux;
    const endY = WIRE_LENGTH * uy;
    wires.push(wire(0, 0, endX, endY));
    grow(endX, endX, endY, endY);

    const flow = drawnFlow(model, branch, settings.showAnswer);
    if (flow.arrow) {
      const inward = flow.direction === 'in' ? -1 : 1;
      arrows.push(
        arrowHead({
          x: WIRE_LENGTH * ARROW_POSITION * ux,
          y: WIRE_LENGTH * ARROW_POSITION * uy,
          dx: inward * ux,
          dy: inward * uy,
          color,
        }),
      );
    }

    const parts = labelParts({ symbol: branch.symbol, value: flow.value, unitId: branch.unit, known: branch.known }, settings);
    const place = placeLabel(parts, ux, uy);
    labels.push(textElement({ x: place.x, y: place.y, anchor: place.anchor, parts }));
    grow(place.left, place.right, place.y - FONT_SIZE, place.y + FONT_SIZE * 0.4);
  }

  let nodeLabel = '';
  if (model.nodeName) {
    const [ux, uy] = unitVector(widestGapAngle(model.branches.map((branch) => branch.angle)));
    nodeLabel = textElement({
      x: NODE_LABEL_RADIUS * ux,
      y: NODE_LABEL_RADIUS * uy + FONT_SIZE * 0.35,
      anchor: 'middle',
      parts: [{ kind: 'text', text: model.nodeName }],
    });
  }

  return svgDocument({
    idPrefix: settings.idPrefix,
    minX: bounds.left - PADDING,
    minY: bounds.top - PADDING,
    width: bounds.right - bounds.left + PADDING * 2,
    height: bounds.bottom - bounds.top + PADDING * 2,
    title: 'キルヒホッフの第 1 法則の図',
    desc: kclAltText(model, settings),
    body: `${wires.join('')}${arrows.join('')}${dot(0, 0)}${labels.join('')}${nodeLabel}`,
  });
}
