// 目标驱动题（工具 + 位置 + 公式 + 数值）的判分测试。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { judgeTargetStep, givenEnv, standardValues } from '../src/core/target.js';
import { sanitizeQuestion } from '../src/store.js';

const question = JSON.parse(
  readFileSync(new URL('../import/轴向拉伸与压缩-目标版.json', import.meta.url), 'utf8'),
).questions[0];

const bySymbol = (symbol) => question.targets.find((target) => target.symbol === symbol);

test('target: 已知量换算成 SI', () => {
  const env = givenEnv(question);
  assert.equal(env.q, 300e3);
  assert.equal(env.sigma_allow, 170e6);
  assert.ok(Math.abs(env.alpha - Math.PI / 6) < 1e-12);
});

test('target: 标准值按依赖顺序算出来', () => {
  const { values } = standardValues(question);
  assert.ok(Math.abs(values.F_N1 - 300e3) < 1e-6);
  assert.ok(Math.abs(values.F_N2 - 600e3) < 1e-6);
  assert.ok(Math.abs(values.A_1 - 300e3 / 170e6) < 1e-12);
});

test('target: 公式和数值都对，拿满分', () => {
  const result = judgeTargetStep({
    question,
    target: bySymbol('F_N1'),
    studentFormula: 'F_N1 = q*l/2',
    studentValue: '300 kN',
    studentEnv: givenEnv(question),
  });
  assert.equal(result.diagnosis, 'correct');
  assert.equal(result.points, 10);
});

test('target: 公式错，0 分', () => {
  const result = judgeTargetStep({
    question,
    target: bySymbol('F_N1'),
    studentFormula: 'F_N1 = q*l',
    studentValue: '600 kN',
    studentEnv: givenEnv(question),
  });
  assert.equal(result.formulaOk, false);
  assert.equal(result.diagnosis, 'formula');
  assert.equal(result.points, 0);
});

test('target: 公式对但算术错，只拿公式分', () => {
  const result = judgeTargetStep({
    question,
    target: bySymbol('F_N1'),
    studentFormula: 'F_N1 = q*l/2',
    studentValue: '250 kN',
    studentEnv: givenEnv(question),
  });
  assert.equal(result.formulaOk, true);
  assert.equal(result.selfConsistent, false);
  assert.equal(result.diagnosis, 'arithmetic');
  assert.equal(result.points, 5);
});

test('target: 前面算错导致这步错，诊断为 chain', () => {
  const env = { ...givenEnv(question), F_N1: 250e3 };
  const result = judgeTargetStep({
    question,
    target: bySymbol('A_1'),
    studentFormula: 'A_1 = F_N1/sigma_allow',
    studentValue: '1471 mm^2',
    studentEnv: env,
  });
  assert.equal(result.formulaOk, true);
  assert.equal(result.selfConsistent, true);
  assert.equal(result.diagnosis, 'chain');
  assert.equal(result.points, 5);
});

test('target: 公式里用了没定义的量，判错', () => {
  const result = judgeTargetStep({
    question,
    target: bySymbol('A_1'),
    studentFormula: 'A_1 = A_1/sigma_allow',
    studentValue: '1 mm^2',
    studentEnv: givenEnv(question),
  });
  assert.equal(result.formulaOk, false);
  assert.equal(result.points, 0);
});

test('target: 不写等号左边不算对', () => {
  const result = judgeTargetStep({
    question,
    target: bySymbol('F_N1'),
    studentFormula: 'q*l/2',
    studentValue: '300 kN',
    studentEnv: givenEnv(question),
  });
  assert.equal(result.formulaOk, false);
  assert.match(result.formulaReason, /完整形式/);
});

test('target: 等号左边写错不算对', () => {
  const result = judgeTargetStep({
    question,
    target: bySymbol('F_N1'),
    studentFormula: 'F_N2 = q*l/2',
    studentValue: '300 kN',
    studentEnv: givenEnv(question),
  });
  assert.equal(result.formulaOk, false);
  assert.match(result.formulaReason, /左边应该是 F_N1/);
});

test('target: 全角等号也能拆成左右两边', () => {
  const result = judgeTargetStep({
    question,
    target: bySymbol('F_N1'),
    studentFormula: 'F_N1 ＝ q*l/2',
    studentValue: '300 kN',
    studentEnv: givenEnv(question),
  });
  assert.equal(result.formulaOk, true);
  assert.equal(result.diagnosis, 'correct');
  assert.equal(result.points, 10);
});

test('target: 数值单位不认识时，把具体原因带出来', () => {
  const result = judgeTargetStep({
    question,
    target: bySymbol('F_N1'),
    studentFormula: 'F_N1 = q*l/2',
    studentValue: '300 kNN',
    studentEnv: givenEnv(question),
  });
  assert.equal(result.diagnosis, 'value-format');
  assert.match(result.valueReason, /不认识单位/);
  assert.equal(result.points, 5);
});

test('target: 前面填错但这步和标准答案一致，判对而不是“错在这一步”', () => {
  const env = { ...givenEnv(question), F_N1: 100e3 };
  const result = judgeTargetStep({
    question,
    target: bySymbol('A_1'),
    studentFormula: 'A_1 = F_N1/sigma_allow',
    studentValue: '1765 mm^2',
    studentEnv: env,
  });
  assert.equal(result.valueOk, true);
  assert.equal(result.selfConsistent, false);
  assert.equal(result.priorMismatch, true);
  assert.equal(result.diagnosis, 'correct');
  assert.equal(result.points, 10);
});

test('store: 同一位置的「总面积」和「单根面积」可以并存', () => {
  const cleaned = sanitizeQuestion({
    ...question,
    targets: [
      ...question.targets,
      {
        tool: 'singleAngleArea',
        location: '1',
        symbol: 'A_11',
        formula: 'A_1/2',
        unit: 'mm^2',
        points: { formula: 5, value: 5 },
      },
    ],
  });
  assert.equal(cleaned.targets.length, 5);
  const total = cleaned.targets.find((target) => target.symbol === 'A_1');
  const single = cleaned.targets.find((target) => target.symbol === 'A_11');
  assert.equal(total.id, 'requiredArea:1');
  assert.equal(single.id, 'singleAngleArea:1');
  assert.notEqual(total.id, single.id);
});

test('target: 用已知量写 A_1，按数值等价判对', () => {
  const result = judgeTargetStep({
    question,
    target: bySymbol('A_1'),
    studentFormula: 'A_1 = q*l/(2*sigma_allow)',
    studentValue: '1765 mm^2',
    studentEnv: givenEnv(question),
  });
  assert.equal(result.formulaOk, true);
  assert.equal(result.numericEquivalent, true);
  assert.equal(result.points, 10);
});

test('target: 把 sin30° 代成 2，按数值等价判对', () => {
  const result = judgeTargetStep({
    question,
    target: bySymbol('F_N2'),
    studentFormula: 'F_N2 = 2*F_N1',
    studentValue: '600 kN',
    studentEnv: givenEnv(question),
  });
  assert.equal(result.formulaOk, true);
  assert.equal(result.numericEquivalent, true);
  assert.equal(result.points, 10);
});

test('target: sin(30°) 能解析并判对', () => {
  const result = judgeTargetStep({
    question,
    target: bySymbol('F_N2'),
    studentFormula: 'F_N2 = F_N1/sin(30°)',
    studentValue: '600 kN',
    studentEnv: givenEnv(question),
  });
  assert.equal(result.formulaOk, true);
  assert.equal(result.points, 10);
});

test('target: 纯数字不算公式', () => {
  const result = judgeTargetStep({
    question,
    target: bySymbol('A_1'),
    studentFormula: 'A_1 = 1765',
    studentValue: '1765 mm^2',
    studentEnv: givenEnv(question),
  });
  assert.equal(result.formulaOk, false);
  assert.equal(result.points, 0);
});

test('target: 数值兜底不认「自己等于自己」', () => {
  const result = judgeTargetStep({
    question,
    target: bySymbol('A_1'),
    studentFormula: 'A_1 = A_1',
    studentValue: '1765 mm^2',
    studentEnv: givenEnv(question),
  });
  assert.equal(result.formulaOk, false);
  assert.equal(result.points, 0);
});

test('store: 目标题能通过 sanitize', () => {
  const cleaned = sanitizeQuestion({ ...question, prompt: '测试题', subject: '理论力学' });
  assert.ok(cleaned);
  assert.equal(cleaned.type, 'target');
  assert.equal(cleaned.targets.length, 4);
  assert.equal(cleaned.given.length, 4);
  assert.equal(cleaned.targets[0].id, 'axialForce:1');
});
