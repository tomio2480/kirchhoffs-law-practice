// 式をトークンの並びで表し，文字列と MathML の 2 通りへ出力する．
// 同じトークン列から両方を作ることで，画面の式とコピーする文字列の食い違いを防ぐ．
import { MINUS, formatNumber, subscriptText } from './format.js';
import { Rational } from './rational.js';
import { unitLabel } from './units.js';

// 量記号．添字が空なら添字なしで出す．upright は Δ のように立体で組む記号に使う．
export const sym = (base, sub = '', { upright = false } = {}) => ({ t: 'sym', base, sub: String(sub), upright });
export const num = (text) => ({ t: 'num', v: String(text) });
export const op = (value) => ({ t: 'op', v: value });
export const neg = () => ({ t: 'neg' });
export const txt = (value) => ({ t: 'txt', v: value });
export const unit = (unitId) => ({ t: 'unit', id: unitId });
export const frac = (numerator, denominator) => ({ t: 'frac', n: numerator, d: denominator });
export const paren = (body) => ({ t: 'paren', body });
// rows は「行の配列」，各行は「セルの配列」，各セルはトークンの配列．
export const matrix = (rows, fence = 'paren') => ({ t: 'matrix', rows, fence });
export const tag = (label) => ({ t: 'tag', v: label });

// 有理数の絶対値をトークンにする．有限小数は小数，それ以外は分数で表す．
export function magnitudeTokens(value) {
  const magnitude = value.abs();
  const formatted = formatNumber(magnitude);
  if (!formatted.approx) {
    return [num(formatted.text)];
  }
  return [frac([num(`${magnitude.n}`)], [num(`${magnitude.d}`)])];
}

// 符号つきの有理数をトークンにする．
export function valueTokens(value) {
  return value.sign() < 0 ? [neg(), ...magnitudeTokens(value)] : magnitudeTokens(value);
}

// 「I₁ = 3 A」の形のトークン列．近似値のときは等号を ≈ に替える．
export function quantityTokens(symbol, value, unitId) {
  const formatted = formatNumber(value);
  return [sym(symbol.base, symbol.sub), op(formatted.approx ? '≈' : '='), num(formatted.text), unit(unitId)];
}

// 係数つきの項の和をトークンにする．items は { coef, body } の配列で，body が空なら定数項．
// 係数の絶対値が 1 の項は，係数を書かない．
export function sumTokens(items) {
  const terms = items.filter((item) => !item.coef.isZero());
  if (terms.length === 0) {
    return [num('0')];
  }
  const tokens = [];
  terms.forEach((item, index) => {
    const negative = item.coef.sign() < 0;
    if (index === 0) {
      if (negative) {
        tokens.push(neg());
      }
    } else {
      tokens.push(op(negative ? MINUS : '+'));
    }
    if (!item.coef.abs().eq(Rational.ONE) || item.body.length === 0) {
      tokens.push(...magnitudeTokens(item.coef));
    }
    tokens.push(...item.body);
  });
  return tokens;
}

const FENCES = { paren: ['(', ')'], det: ['|', '|'] };

// 文字列の分数「a/b」で，分子や分母を括弧で囲む必要があるか．
function needsGrouping(tokens) {
  return tokens.length > 1 || tokens[0]?.t === 'frac';
}

function textOf(token, options) {
  switch (token.t) {
    case 'sym':
      return `${token.base}${subscriptText(token.sub)}`;
    case 'num':
    case 'txt':
      return token.v;
    case 'op':
      return ` ${token.v} `;
    case 'neg':
      return MINUS;
    case 'unit': {
      const label = unitLabel(token.id);
      return options.unitNotation === 'bracket' ? ` [${label}]` : ` ${label}`;
    }
    case 'frac': {
      const part = (tokens) => (needsGrouping(tokens) ? `(${toText(tokens, options)})` : toText(tokens, options));
      return `${part(token.n)}/${part(token.d)}`;
    }
    case 'paren':
      return `(${toText(token.body, options)})`;
    case 'matrix': {
      const [open, close] = FENCES[token.fence];
      const rows = token.rows.map((row) => row.map((cell) => toText(cell, options)).join(' '));
      return `${open}${rows.join('; ')}${close}`;
    }
    case 'tag':
      return `  …${token.v}`;
    default:
      throw new TypeError(`未知のトークン: ${token.t}`);
  }
}

// 掛け算の記号を省いて並べる要素．
const FACTOR_TYPES = new Set(['sym', 'num', 'frac', 'paren']);

export function toText(tokens, options = {}) {
  return tokens
    .map((token, index) => {
      const text = textOf(token, options);
      // 分数の直後に量記号などが続くときは，分数を括弧で囲む．「5/14R₁」は 5/(14R₁) とも読めるためである．
      return token.t === 'frac' && FACTOR_TYPES.has(tokens[index + 1]?.t) ? `(${text})` : text;
    })
    .join('')
    .trimStart();
}

export function escapeXml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function mathOf(token, options) {
  switch (token.t) {
    case 'sym': {
      const base = `<mi${token.upright ? ' mathvariant="normal"' : ''}>${escapeXml(token.base)}</mi>`;
      if (token.sub === '') {
        return base;
      }
      const sub = /^\d+$/.test(token.sub)
        ? `<mn>${token.sub}</mn>`
        : `<mtext>${escapeXml(token.sub)}</mtext>`;
      return `<msub>${base}${sub}</msub>`;
    }
    case 'num':
      return token.v.startsWith(MINUS)
        ? `<mo form="prefix">${MINUS}</mo><mn>${escapeXml(token.v.slice(1))}</mn>`
        : `<mn>${escapeXml(token.v)}</mn>`;
    case 'op':
      // 引き算の「−」には，減算であることを intent で示す．
      // 示さないと，読み上げ（MathCAT）は I₂ − I₃ をヨウ素の化学式とみなし，「−」を単結合と読む．
      // intent は MathML 4 の草案の属性で，知らない実装は無視する．
      return token.v === MINUS ? `<mo intent="minus">${MINUS}</mo>` : `<mo>${escapeXml(token.v)}</mo>`;
    case 'neg':
      return `<mo form="prefix">${MINUS}</mo>`;
    case 'txt':
      return `<mtext>${escapeXml(token.v)}</mtext>`;
    case 'unit': {
      const label = `<mi mathvariant="normal">${escapeXml(unitLabel(token.id))}</mi>`;
      const body = options.unitNotation === 'bracket' ? `<mo>[</mo>${label}<mo>]</mo>` : label;
      return `<mspace width="0.25em"></mspace>${body}`;
    }
    case 'frac':
      return `<mfrac><mrow>${innerMathML(token.n, options)}</mrow><mrow>${innerMathML(token.d, options)}</mrow></mfrac>`;
    case 'paren':
      return `<mrow><mo>(</mo>${innerMathML(token.body, options)}<mo>)</mo></mrow>`;
    case 'matrix': {
      const [open, close] = FENCES[token.fence];
      const rows = token.rows
        .map((row) => `<mtr>${row.map((cell) => `<mtd>${innerMathML(cell, options)}</mtd>`).join('')}</mtr>`)
        .join('');
      return `<mrow><mo>${open}</mo><mtable>${rows}</mtable><mo>${close}</mo></mrow>`;
    }
    case 'tag':
      return `<mspace width="1.5em"></mspace><mtext>…${escapeXml(token.v)}</mtext>`;
    default:
      throw new TypeError(`未知のトークン: ${token.t}`);
  }
}

// 並べた要素の間には不可視の乗算記号を置き，読み上げで積と伝わるようにする．
function innerMathML(tokens, options) {
  return tokens
    .map((token, index) => {
      const previous = tokens[index - 1];
      const juxtaposed = previous && FACTOR_TYPES.has(previous.t) && FACTOR_TYPES.has(token.t);
      return `${juxtaposed ? '<mo>&#x2062;</mo>' : ''}${mathOf(token, options)}`;
    })
    .join('');
}

// display が 'inline' のときは文中用，それ以外は別行立ての式として出力する．
export function toMathML(tokens, options = {}) {
  const open = options.display === 'inline' ? '<math>' : '<math display="block">';
  return `${open}${innerMathML(tokens, options)}</math>`;
}
