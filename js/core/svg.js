// 回路図の SVG を文字列で組み立てるための部品．
// 図は Word などへ貼られるため，色やフォントは CSS でなく属性で指定する．
// 透明度（opacity）は使わない．印刷用の PDF から取り除く必要が生じるためである．
import { escapeXml } from './expr.js';
import { NBSP, formatNumber } from './format.js';
import { unitLabel } from './units.js';

export const FONT_SANS = "'Noto Sans CJK JP', 'Noto Sans JP', 'Hiragino Kaku Gothic ProN', 'Yu Gothic', sans-serif";
// 量記号・数値・単位は，数式に使う欧文書体で組む．
export const FONT_MATH = "'Times New Roman', Times, 'Liberation Serif', serif";
export const INK = '#000000';
// 補助記載（電流の矢印，閉回路の向き）の色．白黒で刷っても中間の濃さで判別できる．
export const ACCENT = '#5588bb';
export const FONT_SIZE = 18;
export const STROKE = 2;

export const DEFAULT_DIAGRAM_OPTIONS = Object.freeze({
  labelMode: 'full',
  unitNotation: 'plain',
  unknownStyle: 'symbol',
  arrowColor: 'accent',
  showAnswer: false,
  idPrefix: 'figure',
});

export function fmt(value) {
  return String(Math.round(value * 10) / 10);
}

export function arrowColorOf(options) {
  return options.arrowColor === 'black' ? INK : ACCENT;
}

const textPart = (text) => ({ kind: 'text', text });

// 図に添えるラベルの中身を決める．known が false の量は値を伏せる．
// options.showAnswer が真のときは，伏せた量へ答えを書き込む．
export function labelParts({ symbol, value, unitId, known }, options) {
  const symbolPart = { kind: 'sym', base: symbol.base, sub: symbol.sub };
  const label = unitLabel(unitId);
  const unitText = options.unitNotation === 'bracket' ? `[${label}]` : label;
  const isAnswer = !known && options.showAnswer;
  if ((known || isAnswer) && value) {
    const formatted = formatNumber(value);
    const valueText = `${formatted.text}${NBSP}${unitText}`;
    const symbolAndValue = [symbolPart, textPart(`${NBSP}${formatted.approx ? '≈' : '='}${NBSP}${valueText}`)];
    if (isAnswer) {
      // 答えは，ラベルの設定によらず「量記号 = 値」で示す．どの量の答えかを図だけで読み取れるようにする．
      return symbolAndValue;
    }
    if (options.labelMode === 'symbol') {
      return [symbolPart];
    }
    if (options.labelMode === 'value') {
      return [textPart(formatted.approx ? `≈${NBSP}${valueText}` : valueText)];
    }
    return symbolAndValue;
  }
  switch (options.unknownStyle) {
    case 'symbolUnit':
      return [symbolPart, textPart(`${NBSP}[${label}]`)];
    case 'question':
      return [symbolPart, textPart(`${NBSP}=${NBSP}?`)];
    case 'blank':
      return [symbolPart, textPart(`${NBSP}=${NBSP}(${NBSP.repeat(8)})${NBSP}${unitText}`)];
    default:
      return [symbolPart];
  }
}

const SUBSCRIPT_SCALE = 0.7;

function charWidth(char) {
  if (/[\u3000-\u9fff\uff00-\uffef]/.test(char)) {
    return 1;
  }
  if (char === NBSP || char === ' ') {
    return 0.25;
  }
  // 接頭語の m と M，単位の Ω は，ほかの英字より幅が広い．
  if (char === 'm' || char === 'M') {
    return 0.9;
  }
  if (char === 'Ω') {
    return 0.8;
  }
  return /[A-Zμ=≈?]/.test(char) ? 0.72 : 0.5;
}

function textWidth(text) {
  return [...text].reduce((total, char) => total + charWidth(char), 0);
}

// ラベルの幅を見積もる．図の余白と枝路の間隔を決めるために使うので，やや広めに見積もる．
// 実際の幅を下回らないことは，ブラウザで測った値を控えた tests/svg.test.js で確かめる．
export function partsWidth(parts, fontSize = FONT_SIZE) {
  return parts.reduce((total, part) => {
    if (part.kind === 'sym') {
      return total + (textWidth(part.base) + textWidth(part.sub) * SUBSCRIPT_SCALE) * fontSize;
    }
    return total + textWidth(part.text) * fontSize;
  }, 0);
}

// 量記号を斜体，添字を下付きにした <text> 要素を返す．
// 下付きは baseline-shift でなく dy で下げる．baseline-shift は Firefox が対応しないためである．
export function textElement({ x, y, anchor = 'start', parts, fontSize = FONT_SIZE, family = FONT_MATH }) {
  const shift = Math.round(fontSize * 0.22);
  let lowered = false;
  const spans = parts
    .map((part) => {
      const restore = lowered ? ` dy="${-shift}"` : '';
      if (part.kind === 'sym') {
        lowered = true;
        return (
          `<tspan font-style="italic"${restore}>${escapeXml(part.base)}</tspan>` +
          `<tspan font-size="${Math.round(fontSize * SUBSCRIPT_SCALE)}" dy="${shift}">${escapeXml(part.sub)}</tspan>`
        );
      }
      lowered = false;
      return `<tspan${restore}>${escapeXml(part.text)}</tspan>`;
    })
    .join('');
  return (
    `<text x="${fmt(x)}" y="${fmt(y)}" text-anchor="${anchor}" font-family="${family}" ` +
    `font-size="${fontSize}" fill="${INK}">${spans}</text>`
  );
}

// (x, y) を中心に，(dx, dy) の向きを指す矢じり．(dx, dy) は単位ベクトルで渡す．
export function arrowHead({ x, y, dx, dy, color, length = 14, half = 6, className = 'arrow' }) {
  const tip = [x + (dx * length) / 2, y + (dy * length) / 2];
  const back = [x - (dx * length) / 2, y - (dy * length) / 2];
  const points = [
    tip,
    [back[0] - dy * half, back[1] + dx * half],
    [back[0] + dy * half, back[1] - dx * half],
  ];
  return `<polygon class="${className}" points="${points.map(([px, py]) => `${fmt(px)},${fmt(py)}`).join(' ')}" fill="${color}"/>`;
}

export function wire(x1, y1, x2, y2) {
  return (
    `<line class="wire" x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" ` +
    `stroke="${INK}" stroke-width="${STROKE}" stroke-linecap="round"/>`
  );
}

export function dot(x, y, radius = 4.5) {
  return `<circle class="node" cx="${fmt(x)}" cy="${fmt(y)}" r="${radius}" fill="${INK}"/>`;
}

// SVG 全体を組み立てる．title と desc は読み上げ用の代替テキストになる．
export function svgDocument({ idPrefix, minX, minY, width, height, title, desc, body }) {
  const box = [minX, minY, width, height].map((value) => Math.round(value));
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" class="circuit" role="img" ` +
    `aria-labelledby="${idPrefix}-title ${idPrefix}-desc" viewBox="${box.join(' ')}" ` +
    `width="${box[2]}" height="${box[3]}" font-family="${FONT_SANS}">` +
    `<title id="${idPrefix}-title">${escapeXml(title)}</title>` +
    `<desc id="${idPrefix}-desc">${escapeXml(desc)}</desc>` +
    `<rect class="background" x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}" fill="#ffffff"/>` +
    `${body}</svg>`
  );
}
