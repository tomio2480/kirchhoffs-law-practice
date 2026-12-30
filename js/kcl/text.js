// 第 1 法則の問題文・解答・途中式を作る．
import { Rational } from '../core/rational.js';
import { formatNumber, quantityText, symbolText, valueText } from '../core/format.js';
import { num, op, quantityTokens, sumTokens, sym, unit } from '../core/expr.js';
import { eq, para } from '../core/steps.js';
import { fromBase, unitLabel } from '../core/units.js';
import { DEFAULT_TEXT_OPTIONS, applyPunctuation, askVerb } from '../core/problem.js';
import { actualUnknownFlow } from './model.js';

const { ONE } = Rational;

const DIRECTION_PHRASE = { in: '接続点へ流入する向き', out: '接続点から流出する向き' };

function nodeLabel(model) {
  return model.nodeName ? `接続点 ${model.nodeName} ` : '接続点';
}

function symbolToken(branch) {
  return sym(branch.symbol.base, branch.symbol.sub);
}

function opposite(direction) {
  return direction === 'in' ? 'out' : 'in';
}

export function kclProblemText(model, options = {}) {
  const settings = { ...DEFAULT_TEXT_OPTIONS, ...options };
  const knowns = model.branches
    .filter((branch) => branch.known)
    .map((branch) => quantityText(branch.symbol, branch.value, branch.unit, settings))
    .join('，');
  const target = symbolText(model.unknown.symbol);
  const targetUnit = `[${unitLabel(model.unknown.unit)}]`;
  const verb = askVerb(settings.ending);
  const text = model.showUnknownArrow
    ? `図の${nodeLabel(model)}において，電流 ${knowns} が図の矢印の向きに流れている．電流 ${target} ${targetUnit} を${verb}．`
    : `図の${nodeLabel(model)}には ${model.branches.length} 本の導線が接続されている．` +
      `電流 ${knowns} が図の矢印の向きに流れているとき，残りの導線を流れる電流 ${target} の大きさ ${targetUnit} と向きを${verb}．`;
  return applyPunctuation(text, settings.punctuation);
}

// 答えだけを短く示す．
export function kclAnswerSteps(model, options = {}) {
  const { unknown } = model;
  const magnitude = valueText(unknown.value.abs(), unknown.unit, options);
  if (!model.showUnknownArrow) {
    const actual = actualUnknownFlow(model);
    return [
      eq(quantityTokens(unknown.symbol, actual.magnitude, unknown.unit)),
      para(model.unknownSign === 0 ? 'この導線に電流は流れない．' : `向きは，${DIRECTION_PHRASE[actual.direction]}である．`),
    ];
  }
  const steps = [eq(quantityTokens(unknown.symbol, unknown.value, unknown.unit))];
  if (model.unknownSign < 0) {
    steps.push(para(`負の値なので，実際の電流は図の矢印と逆向きに ${magnitude} 流れる．`));
  } else if (model.unknownSign === 0) {
    steps.push(para('この導線に電流は流れない．'));
  }
  return steps;
}

export function kclSolutionSteps(model, options = {}) {
  const { unknown } = model;
  const unknownToken = symbolToken(unknown);
  const targetUnit = unknown.unit;
  const knowns = model.branches.filter((branch) => branch.known);
  const inTarget = (branch) => formatNumber(fromBase(branch.base, targetUnit)).text;
  const steps = [];

  if (!model.showUnknownArrow) {
    steps.push(para([unknownToken], `を${DIRECTION_PHRASE[unknown.direction]}と仮定する．`));
  }

  const converted = knowns.filter((branch) => branch.unit !== targetUnit);
  if (converted.length > 0) {
    steps.push(para(`単位を ${unitLabel(targetUnit)} にそろえる．`));
    for (const branch of converted) {
      steps.push(
        eq([...quantityTokens(branch.symbol, branch.value, branch.unit), op('='), num(inTarget(branch)), unit(targetUnit)]),
      );
    }
  }

  const sideTokens = (direction) =>
    sumTokens(
      model.branches
        .filter((branch) => branch.direction === direction)
        .map((branch) => ({ coef: ONE, body: [symbolToken(branch)] })),
    );
  steps.push(
    para(`${nodeLabel(model)}に流入する電流の和は，流出する電流の和に等しい．`),
    eq([...sideTokens('in'), op('='), ...sideTokens('out')], '①'),
    para('式①を', [unknownToken], 'について解く．'),
  );

  // 未知の電流と反対側の電流は足し，同じ側の電流は引く．
  const terms = [
    ...knowns.filter((branch) => branch.direction !== unknown.direction).map((branch) => ({ branch, coef: ONE })),
    ...knowns.filter((branch) => branch.direction === unknown.direction).map((branch) => ({ branch, coef: ONE.neg() })),
  ];
  const symbolic = sumTokens(terms.map(({ branch, coef }) => ({ coef, body: [symbolToken(branch)] })));
  const numeric = sumTokens(terms.map(({ branch, coef }) => ({ coef, body: [num(inTarget(branch))] })));
  const result = [num(formatNumber(unknown.value).text), unit(targetUnit)];
  const needsSum = terms.length > 1 || terms[0].coef.sign() < 0;
  steps.push(
    eq([unknownToken, op('='), ...symbolic]),
    eq([unknownToken, op('='), ...(needsSum ? [...numeric, op('=')] : []), ...result]),
  );

  const magnitude = valueText(unknown.value.abs(), unknown.unit, options);
  if (model.showUnknownArrow) {
    if (model.unknownSign < 0) {
      steps.push(para(`負の値なので，実際の電流は図の矢印と逆向きに ${magnitude} 流れる．`));
    }
  } else if (model.unknownSign > 0) {
    steps.push(para('正の値なので，', [unknownToken], `は仮定のとおり${DIRECTION_PHRASE[unknown.direction]}に ${magnitude} 流れる．`));
  } else if (model.unknownSign < 0) {
    steps.push(
      para('負の値なので，', [unknownToken], `は仮定と逆に，${DIRECTION_PHRASE[opposite(unknown.direction)]}に ${magnitude} 流れる．`),
    );
  }
  if (model.unknownSign === 0) {
    steps.push(para('この導線に電流は流れない．'));
  }

  const signed = sumTokens(
    model.branches.map((branch) => ({
      coef: branch.direction === 'in' ? ONE : ONE.neg(),
      body: [symbolToken(branch)],
    })),
  );
  steps.push(
    para('流入する電流を正，流出する電流を負とすると，同じ関係を次の式でも表せる．'),
    eq([...signed, op('='), num('0')]),
  );
  return steps;
}
