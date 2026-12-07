// 多步题（大题）+ 单位判分的测试。
import test from 'node:test';
import assert from 'node:assert/strict';

import { judgeMulti, judgeQuantity } from '../src/core/judge.js';
import { parseQuantity, unitInfo } from '../src/core/units.js';
import { sanitizeQuestion } from '../src/store.js';

const question = {
  type: 'multi',
  steps: [
    { ask: 'F_N1', kind: 'numeric', answer: '300', unit: 'kN', points: 10 },
    { ask: 'F_N2', kind: 'numeric', answer: '600', unit: 'kN', points: 10 },
    { ask: 'A1', kind: 'numeric', answer: '1765', unit: 'mm^2', points: 10 },
    { ask: 'A2', kind: 'numeric', answer: '3529', unit: 'mm^2', points: 10 },
    { ask: 'A11', kind: 'numeric', answer: '883', unit: 'mm^2', points: 10 },
    { ask: 'A21', kind: 'numeric', answer: '1765', unit: 'mm^2', points: 10 },
    { ask: 'AD 型号', kind: 'accept', accept: ['80×6', '70×7'], points: 20 },
    { ask: 'AB 型号', kind: 'accept', accept: ['100×10', '125×8'], points: 20 },
  ],
};

const full = ['300 kN', '600 kN', '1765 mm^2', '3529 mm^2', '883 mm^2', '1765 mm^2', '80×6', '100×10'];

test('units: 解析带单位/不带单位/科学计数法', () => {
  assert.deepEqual(parseQuantity('300 kN'), {
    value: 300,
    unit: 'kN',
    dim: 'force',
    factor: 1000,
    si: 300000,
  });
  assert.ok(Math.abs(parseQuantity('1765 mm2').si - 1765e-6) < 1e-12); // mm2 也认成 mm^2
  assert.ok(Math.abs(parseQuantity('1.765e-3 m^2').si - 1.765e-3) < 1e-12);
  assert.equal(parseQuantity('300').unit, '');
  assert.equal(unitInfo('kN/m').dim, 'lineLoad');
  assert.match(parseQuantity('300 千牛').error, /不认识单位/);
});

test('judge: 多步题满分（带单位）', () => {
  const result = judgeMulti(question, full);
  assert.equal(result.verdict, 'correct');
  assert.equal(result.score, 100);
  assert.equal(result.total, 100);
});

test('judge: 换成 SI 单位也判对', () => {
  const si = [
    '300e3 N',
    '600e3 N',
    '1.765e-3 m^2',
    '3.529e-3 m^2',
    '8.83e-4 m^2',
    '1.765e-3 m^2',
    '80x6',
    '125×8',
  ];
  const result = judgeMulti(question, si);
  assert.equal(result.verdict, 'correct', result.reason);
  assert.equal(result.score, 100);
});

test('judge: 省掉单位时按题目声明的单位算', () => {
  const bare = ['300', '600', '1765', '3529', '883', '1765', '70×7', '100×10'];
  assert.equal(judgeMulti(question, bare).score, 100);
});

test('judge: 单位类型不对要说清楚', () => {
  const result = judgeMulti(question, ['300 MPa', ...full.slice(1)]);
  assert.equal(result.steps[0].result.verdict, 'wrong');
  assert.match(result.steps[0].result.reason, /单位类型不对/);
  assert.equal(result.score, 90);
});

test('judge: 工程舍入差在容差内', () => {
  assert.equal(judgeQuantity(question.steps[2], '1764.7 mm^2').verdict, 'correct');
});

test('judge: 错一个得分点判部分正确', () => {
  const result = judgeMulti(question, ['250 kN', ...full.slice(1)]);
  assert.equal(result.verdict, 'partial');
  assert.equal(result.score, 90);
  assert.match(result.reason, /90 \/ 100/);
});

test('judge: 全空判不了，而不是判错', () => {
  const result = judgeMulti(question, []);
  assert.equal(result.verdict, 'unknown');
  assert.equal(result.score, 0);
});

test('units: 单位长度扭转角 rad/m、°/m', () => {
  assert.equal(unitInfo('rad/m').dim, 'anglePerLength');
  assert.equal(judgeQuantity({ answer: '0.01', unit: 'rad/m' }, '0.01 rad/m').verdict, 'correct');
  assert.equal(judgeQuantity({ answer: '1', unit: '°/m' }, '0.01745 rad/m').verdict, 'correct');
  assert.match(judgeQuantity({ answer: '0.01', unit: 'rad/m' }, '0.01 rad').reason, /单位类型不对/);
});

test('store: 多步题能通过 sanitize（导入 JSON 用）', () => {
  const cleaned = sanitizeQuestion({ ...question, prompt: '测试题', subject: '理论力学' });
  assert.ok(cleaned);
  assert.equal(cleaned.type, 'multi');
  assert.equal(cleaned.steps.length, 8);
  assert.equal(cleaned.steps[6].accept[0], '80×6');

  assert.equal(sanitizeQuestion({ type: 'multi', prompt: '只有一步', steps: [question.steps[0]] }), null);
});
