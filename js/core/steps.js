// 途中式の 1 行ずつを表すデータと，文字列・HTML への出力．
import { escapeXml, tag, toMathML, toText } from './expr.js';

// parts は文字列か，文中に置く式（トークンの配列）．
export const para = (...parts) => ({ type: 'text', parts });
export const eq = (tokens, tagLabel = null) => ({
  type: 'eq',
  tokens: tagLabel ? [...tokens, tag(tagLabel)] : tokens,
});

// 文と式の境目に空白を入れるかを決める．句読点や括弧の隣には入れない．
const NO_SPACE_BEFORE = /^[\s，．、。）」:：]/;
const NO_SPACE_AFTER = /[\s（「，、]$/;

function textLine(parts, options) {
  let line = '';
  parts.forEach((part, index) => {
    if (typeof part === 'string') {
      const afterMath = index > 0 && typeof parts[index - 1] !== 'string';
      line += afterMath && part !== '' && !NO_SPACE_BEFORE.test(part) ? ` ${part}` : part;
    } else {
      line += line !== '' && !NO_SPACE_AFTER.test(line) ? ` ${toText(part, options)}` : toText(part, options);
    }
  });
  return line;
}

export function stepsToText(steps, options = {}) {
  return steps
    .map((step) => {
      switch (step.type) {
        case 'text':
          return textLine(step.parts, options);
        case 'eq':
          return `  ${toText(step.tokens, options)}`;
        default:
          throw new TypeError(`未知の行: ${step.type}`);
      }
    })
    .join('\n');
}

export function stepsToHtml(steps, options = {}) {
  return steps
    .map((step) => {
      switch (step.type) {
        case 'text': {
          const body = step.parts
            .map((part) =>
              typeof part === 'string' ? escapeXml(part) : toMathML(part, { ...options, display: 'inline' }),
            )
            .join('');
          return `<p>${body}</p>`;
        }
        case 'eq':
          return `<div class="eq">${toMathML(step.tokens, options)}</div>`;
        default:
          throw new TypeError(`未知の行: ${step.type}`);
      }
    })
    .join('\n');
}
