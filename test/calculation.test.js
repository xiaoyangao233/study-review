// 计算题（公式步 + 方程组步）的「量的池子」和计分测试。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  calculationQuantities,
  calculationEquationTotal,
  summarizeCalculation,
} from '../src/core/calculation.js';
import { judgeSystem } from '../src/core/target.js';
import { sanitizeQuestion } from '../src/store.js';

const load = (file) =>
  sanitizeQuestion(JSON.parse(readFileSync(new URL(`../import/${file}`, import.meta.url), 'utf8')).questions[0]);

const system = load('简支梁-方程组.json');
const target = load('轴向拉伸与压缩-目标版.json');

const formulaAward = (symbol, points) => ({ quantities: { [symbol]: points }, equations: 0 });

test('calculation: 量池合并 target 和 unknown', () => {
  const items = calculationQuantities(system);
  assert.equal(items.length, 2);
  const fa = items.find((item) => item.symbol === 'F_A');
  assert.equal(fa.total, 10);
  assert.equal(fa.formulaPoints, 5);
  assert.equal(fa.valuePoints, 5);
  assert.equal(fa.systemPoints, 10);
  assert.equal(fa.standardValue, 7500);
  assert.equal(fa.hasTarget, true);
  assert.equal(fa.hasUnknown, true);
  assert.equal(calculationEquationTotal(system), 20);
});

test('calculation: 两个公式步满分', () => {
  const summary = summarizeCalculation(system, [
    { mode: 'formula', awards: formulaAward('F_A', 10) },
    { mode: 'formula', awards: formulaAward('F_B', 10) },
  ]);
  assert.equal(summary.earned, 20);
  assert.equal(summary.total, 20);
  assert.equal(summary.verdict, 'correct');
  assert.equal(summary.systemUsed, false);
});

test('calculation: 一个方程组步满分（量分 + 方程分）', () => {
  const summary = summarizeCalculation(system, [
    { mode: 'system', awards: { quantities: { F_A: 10, F_B: 10 }, equations: 20 } },
  ]);
  assert.equal(summary.earned, 40);
  assert.equal(summary.total, 40);
  assert.equal(summary.verdict, 'correct');
  assert.equal(summary.systemUsed, true);
});

test('calculation: 先公式再方程组也能满分', () => {
  const summary = summarizeCalculation(system, [
    { mode: 'formula', awards: formulaAward('F_A', 10) },
    { mode: 'system', awards: { quantities: { F_B: 10 }, equations: 20 } },
  ]);
  assert.equal(summary.earned, 40);
  assert.equal(summary.total, 40);
});

test('calculation: 同一个量重复算只取最高，不叠加', () => {
  const summary = summarizeCalculation(system, [
    { mode: 'formula', awards: formulaAward('F_A', 6) },
    { mode: 'formula', awards: formulaAward('F_A', 10) },
  ]);
  assert.equal(summary.earned, 10);
  assert.equal(summary.total, 20);
  assert.equal(summary.verdict, 'partial');
});

test('calculation: 方程组步用过一次，方程分只算一次', () => {
  const summary = summarizeCalculation(system, [
    { mode: 'system', awards: { quantities: { F_A: 10 }, equations: 10 } },
    { mode: 'system', awards: { quantities: { F_B: 10 }, equations: 20 } },
  ]);
  assert.equal(summary.equationEarned, 20);
  assert.equal(summary.earned, 40);
});

test('calculation: 只有 targets 的题也能走方程组步（只判量，没有方程分）', () => {
  const items = calculationQuantities(target);
  const pool = items.map((item) => ({
    symbol: item.symbol,
    label: item.label,
    unit: item.systemUnit || item.formulaUnit,
    points: item.systemPoints || item.total,
    valueSI: item.standardValue,
  }));
  const result = judgeSystem(target, [{ formula: 'F_N1 = q*l/2' }], { F_N1: '300 kN' }, ['F_N1'], pool);
  assert.equal(result.score, 10);
  assert.equal(result.equationScore, 0);
  assert.equal(result.values.find((item) => item.symbol === 'F_N1').ok, true);
});

test('calculation: 只有 targets 的题满分是量分总和', () => {
  const items = calculationQuantities(target);
  assert.equal(items.length, 4);
  assert.equal(items.reduce((sum, item) => sum + item.total, 0), 40);
  assert.equal(calculationEquationTotal(target), 0);
  const summary = summarizeCalculation(
    target,
    items.map((item) => ({ mode: 'formula', awards: formulaAward(item.symbol, 10) })),
  );
  assert.equal(summary.earned, 40);
  assert.equal(summary.total, 40);
  assert.equal(summary.verdict, 'correct');
});
