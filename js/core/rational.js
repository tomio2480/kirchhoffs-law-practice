// 有理数．分子と分母を BigInt で持ち，四則演算で誤差を出さない．
// 浮動小数点数を使わない理由: 0.1 + 0.2 のような誤差が，図・問題文・解答の食い違いになるため．

function gcd(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    [x, y] = [y, x % y];
  }
  return x;
}

function pow10(exponent) {
  return 10n ** BigInt(exponent);
}

// value × 10^decimals を四捨五入した整数を返す．decimals は負でもよい．
function roundScaled(numerator, denominator, decimals) {
  const num = decimals >= 0 ? numerator * pow10(decimals) : numerator;
  const den = decimals >= 0 ? denominator : denominator * pow10(-decimals);
  return (2n * num + den) / (2n * den);
}

const DECIMAL_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

export class Rational {
  constructor(numerator, denominator = 1n) {
    if (denominator === 0n) {
      throw new RangeError('0 で割ることはできない');
    }
    const sign = denominator < 0n ? -1n : 1n;
    const divisor = gcd(numerator, denominator) || 1n;
    this.n = (sign * numerator) / divisor;
    this.d = (sign * denominator) / divisor;
    Object.freeze(this);
  }

  static ZERO = new Rational(0n);

  static ONE = new Rational(1n);

  static fromInt(value) {
    return new Rational(BigInt(value));
  }

  // 小数の文字列を読み取る．数として読めなければ null を返す．
  // 指数表記と分数表記は受け付けない．入力欄の値をそのまま渡す想定である．
  static parse(text) {
    if (typeof text !== 'string') {
      return null;
    }
    const normalized = text.normalize('NFKC').replace(/\u2212/g, '-').trim();
    if (!DECIMAL_PATTERN.test(normalized)) {
      return null;
    }
    const negative = normalized.startsWith('-');
    const unsigned = normalized.replace(/^[+-]/, '');
    const [integerPart = '', fractionPart = ''] = unsigned.split('.');
    const digits = BigInt(`${integerPart}${fractionPart}` || '0');
    const value = new Rational(digits, pow10(fractionPart.length));
    return negative ? value.neg() : value;
  }

  add(other) {
    return new Rational(this.n * other.d + other.n * this.d, this.d * other.d);
  }

  sub(other) {
    return new Rational(this.n * other.d - other.n * this.d, this.d * other.d);
  }

  mul(other) {
    return new Rational(this.n * other.n, this.d * other.d);
  }

  div(other) {
    if (other.n === 0n) {
      throw new RangeError('0 で割ることはできない');
    }
    return new Rational(this.n * other.d, this.d * other.n);
  }

  neg() {
    return new Rational(-this.n, this.d);
  }

  abs() {
    return this.n < 0n ? this.neg() : this;
  }

  sign() {
    if (this.n === 0n) {
      return 0;
    }
    return this.n < 0n ? -1 : 1;
  }

  isZero() {
    return this.n === 0n;
  }

  isInteger() {
    return this.d === 1n;
  }

  eq(other) {
    return this.n === other.n && this.d === other.d;
  }

  cmp(other) {
    const diff = this.n * other.d - other.n * this.d;
    if (diff === 0n) {
      return 0;
    }
    return diff < 0n ? -1 : 1;
  }

  toFractionString() {
    return this.d === 1n ? `${this.n}` : `${this.n}/${this.d}`;
  }

  // 有限小数で表せるときだけ小数表記を返す．桁数が maxDigits を超えるときも null を返す．
  toExactDecimal(maxDigits = 9) {
    let rest = this.d;
    let twos = 0;
    let fives = 0;
    while (rest % 2n === 0n) {
      rest /= 2n;
      twos += 1;
    }
    while (rest % 5n === 0n) {
      rest /= 5n;
      fives += 1;
    }
    const digits = Math.max(twos, fives);
    if (rest !== 1n || digits > maxDigits) {
      return null;
    }
    const magnitude = this.n < 0n ? -this.n : this.n;
    const scaled = ((magnitude * pow10(digits)) / this.d).toString().padStart(digits + 1, '0');
    const body = digits === 0 ? scaled : `${scaled.slice(0, -digits)}.${scaled.slice(-digits)}`;
    return this.n < 0n ? `-${body}` : body;
  }

  // 有効数字 figures 桁へ四捨五入した小数表記を返す．指数表記は使わない．
  toSigFigs(figures) {
    if (this.n === 0n) {
      return '0';
    }
    const magnitude = this.n < 0n ? -this.n : this.n;
    const atLeast = (exponent) =>
      exponent >= 0
        ? magnitude >= this.d * pow10(exponent)
        : magnitude * pow10(-exponent) >= this.d;

    // 10^exponent <= |値| < 10^(exponent + 1) となる exponent を探す．
    let exponent = magnitude.toString().length - this.d.toString().length;
    while (!atLeast(exponent)) {
      exponent -= 1;
    }
    while (atLeast(exponent + 1)) {
      exponent += 1;
    }

    let decimals = figures - 1 - exponent;
    let rounded = roundScaled(magnitude, this.d, decimals);
    if (rounded >= pow10(figures)) {
      // 9.995 → 10.0 のように，四捨五入で桁が上がった場合．
      decimals -= 1;
      rounded = roundScaled(magnitude, this.d, decimals);
    }

    let body;
    if (decimals <= 0) {
      body = (rounded * pow10(-decimals)).toString();
    } else {
      const padded = rounded.toString().padStart(decimals + 1, '0');
      body = `${padded.slice(0, -decimals)}.${padded.slice(-decimals)}`;
    }
    return this.n < 0n ? `-${body}` : body;
  }
}
