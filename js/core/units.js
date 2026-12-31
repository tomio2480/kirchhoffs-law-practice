// 表示単位の一覧と，基本単位（A・V・Ω）との換算．
import { Rational } from './rational.js';

// μ は U+03BC（ギリシャ文字）を使う．U+00B5 は互換文字のため使わない．
export const UNITS = Object.freeze({
  current: [
    { id: 'A', label: 'A', exponent: 0 },
    { id: 'mA', label: 'mA', exponent: -3 },
    { id: 'uA', label: 'μA', exponent: -6 },
  ],
  voltage: [
    { id: 'V', label: 'V', exponent: 0 },
    { id: 'mV', label: 'mV', exponent: -3 },
    { id: 'kV', label: 'kV', exponent: 3 },
  ],
  resistance: [
    { id: 'ohm', label: 'Ω', exponent: 0 },
    { id: 'kohm', label: 'kΩ', exponent: 3 },
    { id: 'Mohm', label: 'MΩ', exponent: 6 },
  ],
});

const UNIT_INDEX = new Map(
  Object.entries(UNITS).flatMap(([kind, units]) => units.map((unit) => [unit.id, { ...unit, kind }])),
);

function lookup(unitId) {
  const unit = UNIT_INDEX.get(unitId);
  if (!unit) {
    throw new RangeError(`未知の単位: ${unitId}`);
  }
  return unit;
}

function factor(unitId) {
  const { exponent } = lookup(unitId);
  const power = new Rational(10n ** BigInt(Math.abs(exponent)));
  return exponent >= 0 ? power : Rational.ONE.div(power);
}

export function unitLabel(unitId) {
  return lookup(unitId).label;
}

// 基本単位（A・V・Ω）かどうか．
export function isBaseUnit(unitId) {
  return lookup(unitId).exponent === 0;
}

export function baseUnitOf(unitId) {
  return UNITS[lookup(unitId).kind][0].id;
}

export function toBase(value, unitId) {
  return value.mul(factor(unitId));
}

export function fromBase(value, unitId) {
  return value.div(factor(unitId));
}
