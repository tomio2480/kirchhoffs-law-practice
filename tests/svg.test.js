import test from 'node:test';
import assert from 'node:assert/strict';

import { Rational } from '../js/core/rational.js';
import { DEFAULT_DIAGRAM_OPTIONS, labelParts, partsWidth } from '../js/core/svg.js';

// ブラウザで測ったラベルの幅．Chromium 系，Times New Roman，18 px，2026-12-30 に測った．
// Node.js には文字の幅を測る手段が無いため，測った値を控えて見積もりと比べる．
const MEASURED_WIDTHS = [
  { symbol: ['E', '1'], value: '10', unitId: 'V', options: {}, text: 'E1 = 10 V', width: 71.83 },
  { symbol: ['E', '1'], value: '5', unitId: 'mV', options: {}, text: 'E1 = 5 mV', width: 77.16 },
  { symbol: ['E', '1'], value: '123456.123456', unitId: 'mV', options: {}, text: 'E1 = 123456.123456 mV', width: 180.66 },
  { symbol: ['R', '2'], value: '999999.999999', unitId: 'Mohm', options: { unitNotation: 'bracket' }, text: 'R2 = 999999.999999 [MΩ]', width: 195.03 },
  { symbol: ['E', '1'], value: '5', unitId: 'mV', options: { labelMode: 'value' }, text: '5 mV', width: 40.5 },
  { symbol: ['I', '1'], value: '5', unitId: 'mA', options: { labelMode: 'value' }, text: '5 mA', width: 40.5 },
  { symbol: ['I', '1'], value: '5', unitId: 'uA', options: { labelMode: 'value' }, text: '5 μA', width: 36.16 },
  { symbol: ['R', '1'], value: '5', unitId: 'Mohm', options: { labelMode: 'value' }, text: '5 MΩ', width: 42.89 },
  { symbol: ['R', '3'], value: '2', unitId: 'ohm', options: { labelMode: 'value' }, text: '2 Ω', width: 26.89 },
];

test('ラベルの幅の見積もりは，ブラウザで測った幅を下回らない', () => {
  for (const sample of MEASURED_WIDTHS) {
    const [base, sub] = sample.symbol;
    const parts = labelParts(
      { symbol: { base, sub }, value: Rational.parse(sample.value), unitId: sample.unitId, known: true },
      { ...DEFAULT_DIAGRAM_OPTIONS, ...sample.options },
    );
    const estimate = partsWidth(parts);
    assert.ok(estimate >= sample.width, `${sample.text}: 見積もり ${estimate} が，測った幅 ${sample.width} より狭い`);
    // 広すぎる見積もりは，枝路の間隔を必要以上に広げる．
    assert.ok(estimate <= sample.width * 1.25, `${sample.text}: 見積もり ${estimate} が，測った幅 ${sample.width} より広すぎる`);
  }
});
