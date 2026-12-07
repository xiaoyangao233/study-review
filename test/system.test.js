// 方程组模式的测试。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { judgeEquation, judgeSystem } from '../src/core/target.js';
import { sanitizeQuestion } from '../src/store.js';

const question = JSON.parse(readFileSync(new URL('../import/简支梁-方程组.json', import.meta.url), 'utf8'))
  .questions[0];

const unknowns = ['F_A', 'F_B'];

test('equation: 移项等价', () => {
  assert.equal(judgeEquation('F_B*l = F*a', 'F_B*l - F*a', unknowns).ok, true);
});

test('equation: 两边同除以 l 也等价', () => {
  assert.equal(judgeEquation('F_B = F*a/l', 'F_B*l - F*a', unknowns).ok, true);
});

test('equation: 乘 -1 等价', () => {
  assert.equal(judgeEquation('F*a - F_B*l = 0', 'F_B*l - F*a', unknowns).ok, true);
});

test('equation: 写错的方程不等价', () => {
  assert.equal(judgeEquation('F_B*l - F = 0', 'F_B*l - F*a', unknowns).ok, false);
  assert.equal(judgeEquation('F_A + F_B - F = 0', 'F_B*l - F*a', unknowns).ok, false);
});

test('equation: 全角等号也能判等价', () => {
  assert.equal(judgeEquation('F_B*l ＝ F*a', 'F_B*l - F*a', unknowns).ok, true);
  const rows = [
    { id: 'moment:A', formula: 'F_B*l ＝ F*a' },
    { id: 'vertical:none', formula: 'F_A ＋ F_B ＝ F' },
  ];
  const result = judgeSystem(question, rows, { F_A: '7.5 kN', F_B: '2.5 kN' });
  assert.equal(result.verdict, 'correct');
  assert.equal(result.score, 40);
});

test('system: 方程和未知量都对，满分', () => {
  const rows = [
    { id: 'moment:A', formula: 'F_B*l = F*a' },
    { id: 'vertical:none', formula: 'F_A + F_B = F' },
  ];
  const result = judgeSystem(question, rows, { F_A: '7.5 kN', F_B: '2.5 kN' });
  assert.equal(result.verdict, 'correct');
  assert.equal(result.score, 40);
  assert.equal(result.total, 40);
});

test('system: 少写一个方程，只拿部分分', () => {
  const rows = [{ id: 'moment:A', formula: 'F_B*l = F*a' }];
  const result = judgeSystem(question, rows, { F_A: '7.5 kN', F_B: '2.5 kN' });
  assert.equal(result.verdict, 'partial');
  assert.equal(result.score, 30);
});

test('system: 方程对但数值错，只拿方程分', () => {
  const rows = [
    { id: 'moment:A', formula: 'F_B*l = F*a' },
    { id: 'vertical:none', formula: 'F_A + F_B = F' },
  ];
  const result = judgeSystem(question, rows, { F_A: '8 kN', F_B: '2 kN' });
  assert.equal(result.verdict, 'partial');
  assert.equal(result.score, 20);
});

test('store: 方程组题能通过 sanitize', () => {
  const cleaned = sanitizeQuestion({ ...question, prompt: '测试', subject: '理论力学' });
  assert.ok(cleaned);
  assert.equal(cleaned.type, 'system');
  assert.equal(cleaned.unknowns.length, 2);
  assert.equal(cleaned.equations.length, 2);
  assert.deepEqual(cleaned.unknownSymbols, ['F_A', 'F_B']);
});

test('store: 方程组题也能同时带单步目标（模式切换）', () => {
  const cleaned = sanitizeQuestion({ ...question, prompt: '测试', subject: '理论力学' });
  assert.equal(cleaned.targets.length, 2);
  assert.equal(cleaned.locations.length, 2);
});
