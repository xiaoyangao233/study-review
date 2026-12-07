#!/usr/bin/env node
// ---------------------------------------------------------------------------
// 题库判分体检（命令行）
//
// 目的：用真实题库 + 真实判题内核，把「学生会怎么写」的一批输入跑一遍，
// 找出「合法写法被判错」「提示文案看不懂」「题目练不到真实考点」这三类问题。
//
// 和 test/ 的区别：
//   test/  是给引擎写的回归测试（断言固定，改代码必须过）
//   audit  是给人看的体检报告（未知结果也会打印，用来发现新问题）
//
// 用法：
//   npm run audit
//   node tools/judge-audit.mjs
//
// 退出码：有 FAIL（期望和实际不一致）时为 1，方便以后接进 CI。
// ---------------------------------------------------------------------------
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { sanitizeQuestion } from '../src/store.js';
import { judgeQuestion } from '../src/core/judge.js';
import { judgeTargetStep, givenEnv, judgeSystem } from '../src/core/target.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMPORT = path.join(ROOT, 'import');

function loadQuestion(file, index = 0) {
  const data = JSON.parse(readFileSync(path.join(IMPORT, file), 'utf8'));
  const question = sanitizeQuestion(data.questions[index]);
  if (!question) throw new Error(`体检失败：${file} 第 ${index + 1} 题没通过 sanitizeQuestion`);
  return { question, raw: data.questions[index] };
}

// ---- 三种题型的「模拟交卷」--------------------------------------------------

function runMulti(question, answers) {
  const result = judgeQuestion(question, answers);
  return {
    verdict: result.verdict,
    score: result.score,
    total: result.total,
    steps: result.steps.map((step) => ({
      ask: step.ask,
      verdict: step.result.verdict,
      reason: step.result.reason,
      earned: step.earned,
      points: step.points,
    })),
  };
}

// 和 practice.js 的 gradeTargetAll 一样：按提交顺序判，用学生自己的值喂后面的步骤
function runTarget(question, steps) {
  const env = givenEnv(question);
  const attempts = steps.map((step) => {
    const target = question.targets.find((item) => item.symbol === step.symbol);
    if (!target) return { symbol: step.symbol, unknownTarget: true, points: 0 };
    const result = judgeTargetStep({
      question,
      target,
      studentFormula: step.formula,
      studentValue: step.value,
      studentEnv: env,
    });
    if (Number.isFinite(result.actualSI)) env[target.symbol] = result.actualSI;
    return { symbol: step.symbol, ...result };
  });

  const total = question.targets.reduce(
    (sum, item) => sum + (Number(item.points?.formula) || 0) + (Number(item.points?.value) || 0),
    0,
  );
  const score = attempts.reduce((sum, item) => sum + (item.points ?? 0), 0);
  const verdict = score >= total ? 'correct' : score > 0 ? 'partial' : 'wrong';
  return { verdict, score, total, steps: attempts };
}

function runSystem(question, rows, values, declared = null) {
  const result = judgeSystem(
    question,
    rows.map(([type, location, formula]) => ({ type, location, id: `${type}:${location}`, formula })),
    values,
    declared,
  );
  return result;
}

// ---- 结果打印 ---------------------------------------------------------------

function detail(run) {
  const lines = [];
  if (run.steps && run.steps[0]?.ask !== undefined) {
    for (const step of run.steps) {
      lines.push(
        `      · ${step.ask} → ${step.verdict}（${step.earned}/${step.points}）${
          step.reason ? `：${step.reason}` : ''
        }`,
      );
    }
  } else if (run.equations) {
    for (const eq of run.equations) {
      lines.push(`      · ${eq.label} → ${eq.ok ? 'ok' : eq.status}：${eq.reason}`);
    }
    for (const value of run.values) {
      const state = value.ok ? 'ok' : 'no';
      lines.push(
        `      · 未知量 ${value.symbol} = ${value.value || '（空）'} → ${state}（${value.points} 分）`,
      );
    }
  } else if (run.steps) {
    for (const step of run.steps) {
      if (step.unknownTarget) {
        lines.push(`      · ${step.symbol}：题库里没有这个目标`);
        continue;
      }
      const marks = `公式 ${step.formulaOk ? 'ok' : 'no'} / 数值 ${step.valueOk ? 'ok' : 'no'}`;
      lines.push(
        `      · ${step.symbol} → ${marks} / ${step.diagnosis}（${step.points} 分）${
          step.formulaOk ? '' : `：${step.formulaReason}`
        }`,
      );
    }
  }
  return lines;
}

function summary(run) {
  return `${run.verdict} ${run.score}/${run.total}`;
}

// ---- 用例 -------------------------------------------------------------------

const sections = [];
function section(title, subtitle) {
  sections.push({ title, subtitle, cases: [] });
}
function test(name, expect, run) {
  sections.at(-1).cases.push({ name, expect, run, probe: false });
}
function probe(name, run, note = '') {
  sections.at(-1).cases.push({ name, expect: null, run, probe: true, note });
}

// ==== A. 多步题：轴向拉伸与压缩（真题，8 个得分点）============================
const { question: multi } = loadQuestion('轴向拉伸与压缩-1.json');
const MULTI_BASE = [
  '300 kN', '600 kN', '1765 mm^2', '3529 mm^2', '883 mm^2', '1765 mm^2', '80×6', '100×10',
];
const withSel = (a, b) => [...MULTI_BASE.slice(0, 6), a, b];

section('A. 多步题：轴向拉伸与压缩-1（真题，8 个得分点 / 100 分）', '真实考点：轴力 → 总面积 → 单根面积 → 选型');

test('基线：全部按标答写', { verdict: 'correct', score: 100 }, () => runMulti(multi, MULTI_BASE));

test('全部换成 SI 单位', { verdict: 'correct', score: 100 }, () =>
  runMulti(multi, [
    '300000 N', '600000 N', '1.765e-3 m^2', '3.529e-3 m^2',
    '8.83e-4 m^2', '1.765e-3 m^2', '80×6', '100×10',
  ]),
);

test('不写单位（按题目单位理解）', { verdict: 'correct', score: 100 }, () =>
  runMulti(multi, ['300', '600', '1765', '3529', '883', '1765', '80×6', '100×10']),
);

test('面积四舍五入到一位小数', { verdict: 'correct', score: 100 }, () =>
  runMulti(multi, ['300', '600', '1764.7', '3529.4', '882.4', '1764.7', '80×6', '100×10']),
);

test('选型带 ∠ 前缀', { verdict: 'correct', score: 100 }, () => runMulti(multi, withSel('∠80×6', '∠100×10')));
test('选型用小写 x', { verdict: 'correct', score: 100 }, () => runMulti(multi, withSel('80x6', '100x10')));
test('选型用 *', { verdict: 'correct', score: 100 }, () => runMulti(multi, withSel('80*6', '100*10')));
test('选型带空格', { verdict: 'correct', score: 100 }, () => runMulti(multi, withSel('80 × 6', '100 × 10')));
test('选型带“号”字', { verdict: 'correct', score: 100 }, () => runMulti(multi, withSel('80×6号', '100×10号')));
test('选型带括号注释', { verdict: 'correct', score: 100 }, () =>
  runMulti(multi, withSel('∠80×6（等边角钢）', '∠100×10（等边角钢）')),
);
test('选型写另一个正确答案', { verdict: 'correct', score: 100 }, () => runMulti(multi, withSel('70×7', '125×8')));

probe('选型用全角数字（中文输入法常见）', () => runMulti(multi, withSel('８０×６', '１００×１０')));
probe('选型后面带单位', () => runMulti(multi, withSel('80×6mm', '100×10mm')));
probe('选型把两个都写上', () => runMulti(multi, withSel('80×6 或 70×7', '100×10 或 125×8')));

test('面积单位量纲错（mm^3）', { verdict: 'partial', score: 90 }, () =>
  runMulti(multi, ['300 kN', '600 kN', '1765 mm^3', '3529 mm^2', '883 mm^2', '1765 mm^2', '80×6', '100×10']),
);
test('面积差 1000 倍', { verdict: 'partial', score: 90 }, () =>
  runMulti(multi, ['300 kN', '600 kN', '1.765 mm^2', '3529 mm^2', '883 mm^2', '1765 mm^2', '80×6', '100×10']),
);
test('两根杆轴力填反', { verdict: 'partial', score: 80 }, () =>
  runMulti(multi, ['600 kN', '300 kN', '1765 mm^2', '3529 mm^2', '883 mm^2', '1765 mm^2', '80×6', '100×10']),
);
test('最后一步漏填', { verdict: 'partial', score: 80 }, () => runMulti(multi, withSel('80×6', '')));
test('全空', { verdict: 'unknown', score: 0 }, () => runMulti(multi, []));

// ==== B. 目标驱动题：轴向拉伸与压缩-目标版 ==================================
const { question: target, raw: targetRaw } = loadQuestion('轴向拉伸与压缩-目标版.json');
const TARGET_BASE = [
  { symbol: 'F_N1', formula: 'F_N1 = q*l/2', value: '300 kN' },
  { symbol: 'F_N2', formula: 'F_N2 = F_N1/sin(alpha)', value: '600 kN' },
  { symbol: 'A_1', formula: 'A_1 = F_N1/sigma_allow', value: '1765 mm^2' },
  { symbol: 'A_2', formula: 'A_2 = F_N2/sigma_allow', value: '3529 mm^2' },
];
const withStep = (symbol, patch) =>
  TARGET_BASE.map((step) => (step.symbol === symbol ? { ...step, ...patch } : step));

section('B. 目标驱动题：轴向拉伸与压缩-目标版（4 个目标 / 40 分）', '题目只问到“所需面积”，没问单根面积和选型');

test('基线：每个目标都写完整等式', { verdict: 'correct', score: 40 }, () => runTarget(target, TARGET_BASE));

test('等价写法：l*q/2', { verdict: 'correct', score: 40 }, () =>
  runTarget(target, withStep('F_N1', { formula: 'F_N1 = l*q/2' })),
);

test('数值兜底：把 sin30° 代成 2，写 2*F_N1', { verdict: 'correct', score: 40 }, () =>
  runTarget(target, withStep('F_N2', { formula: 'F_N2 = 2*F_N1' })),
);

test('数值换 SI 单位', { verdict: 'correct', score: 40 }, () =>
  runTarget(target, [
    { symbol: 'F_N1', formula: 'F_N1 = q*l/2', value: '300000 N' },
    { symbol: 'F_N2', formula: 'F_N2 = F_N1/sin(alpha)', value: '600000 N' },
    { symbol: 'A_1', formula: 'A_1 = F_N1/sigma_allow', value: '1.765e-3 m^2' },
    { symbol: 'A_2', formula: 'A_2 = F_N2/sigma_allow', value: '3.529e-3 m^2' },
  ]),
);

test('数值不写单位', { verdict: 'correct', score: 40 }, () =>
  runTarget(target, [
    { symbol: 'F_N1', formula: 'F_N1 = q*l/2', value: '300' },
    { symbol: 'F_N2', formula: 'F_N2 = F_N1/sin(alpha)', value: '600' },
    { symbol: 'A_1', formula: 'A_1 = F_N1/sigma_allow', value: '1765' },
    { symbol: 'A_2', formula: 'A_2 = F_N2/sigma_allow', value: '3529' },
  ]),
);

test('数值兜底：A_1 直接用已知量写', { verdict: 'correct', score: 40 }, () =>
  runTarget(target, withStep('A_1', { formula: 'A_1 = q*l/(2*sigma_allow)' })),
);
test('全角等号（目标题）', { verdict: 'correct', score: 40 }, () =>
  runTarget(target, withStep('F_N1', { formula: 'F_N1 ＝ q*l/2' })),
);
test('数值兜底：用 30° 写角度', { verdict: 'correct', score: 40 }, () =>
  runTarget(target, withStep('F_N2', { formula: 'F_N2 = F_N1/sin(30°)' })),
);
test('数值兜底：用 pi/6 写角度', { verdict: 'correct', score: 40 }, () =>
  runTarget(target, withStep('F_N2', { formula: 'F_N2 = F_N1/sin(pi/6)' })),
);
probe('漏写下标的 FN1', () => runTarget(target, withStep('F_N1', { formula: 'FN1 = q*l/2' })));
probe('纯数字不算公式（A_1 = 1765）', () => runTarget(target, withStep('A_1', { formula: 'A_1 = 1765' })));
probe(
  '只在本题数据下相等的写法（F_N2 = F_N1 + 300000）',
  () => runTarget(target, withStep('F_N2', { formula: 'F_N2 = F_N1 + 300000' })),
  '数值兜底会判对；这是 B 方案接受的代价（真实考试数据变了就露馅）',
);
probe('自引用（A_1 = A_1）', () => runTarget(target, withStep('A_1', { formula: 'A_1 = A_1' })));

test('公式写错（q*l/3）', { verdict: 'partial', score: 30 }, () =>
  runTarget(target, withStep('F_N1', { formula: 'F_N1 = q*l/3' })),
);
test('公式对、数算错（250 kN）', { verdict: 'partial', score: 35 }, () =>
  runTarget(target, withStep('F_N1', { value: '250 kN' })),
);
probe('第一步数填错 100、第二步跟着错（链条）', () =>
  runTarget(target, [
    { symbol: 'F_N1', formula: 'F_N1 = q*l/2', value: '100 kN' },
    { symbol: 'F_N2', formula: 'F_N2 = F_N1/sin(alpha)', value: '200 kN' },
    { symbol: 'A_1', formula: 'A_1 = F_N1/sigma_allow', value: '588 mm^2' },
    { symbol: 'A_2', formula: 'A_2 = F_N2/sigma_allow', value: '1176 mm^2' },
  ]));
probe(
  '第一步数填错 100、第二步却填对的 600（和前面不一致）',
  () => runTarget(target, withStep('F_N1', { value: '100 kN' })),
  '这一步判对（10 分），只额外提示“和你前面填的值对不上”；不再说“错在这一步”',
);
test('只填第一步', { verdict: 'partial', score: 10 }, () => runTarget(target, TARGET_BASE.slice(0, 1)));
test('符号写错（beta）', { verdict: 'partial', score: 30 }, () =>
  runTarget(target, withStep('F_N2', { formula: 'F_N2 = F_N1/sin(beta)' })),
);

test('同一位置：总面积 A_1 和单根面积 A_11 并存', { verdict: 'correct', score: 10 }, () => {
  const raw = {
    ...targetRaw,
    targets: [
      ...targetRaw.targets,
      {
        tool: 'singleAngleArea',
        location: '1',
        symbol: 'A_11',
        formula: 'A_1/2',
        unit: 'mm^2',
        points: { formula: 5, value: 5 },
      },
    ],
  };
  const q = sanitizeQuestion(raw);
  const picked = q.targets.find((item) => item.id === 'singleAngleArea:1');
  const result = judgeTargetStep({
    question: q,
    target: picked,
    studentFormula: 'A_11 = A_1/2',
    studentValue: '883 mm^2',
    studentEnv: givenEnv(q),
  });
  return {
    verdict: result.formulaOk && result.valueOk ? 'correct' : 'wrong',
    score: result.points,
    total: 10,
    steps: [{ symbol: 'A_11', ...result }],
  };
});

// ==== C. 方程组题：简支梁-方程组 =============================================
const { question: system } = loadQuestion('简支梁-方程组.json');
const SYS_ROWS = [
  ['moment', 'A', 'F_B*l - F*a = 0'],
  ['vertical', 'none', 'F_A + F_B - F = 0'],
];
const SYS_VALUES = { F_A: '7.5 kN', F_B: '2.5 kN' };

section('C. 方程组题：简支梁-方程组（2 方程 + 2 未知量 / 40 分）', '题目只列了「对 A 点取矩」和「竖向合力」两种');

test('基线：两条方程 + 两个未知量', { verdict: 'correct', score: 40 }, () => runSystem(system, SYS_ROWS, SYS_VALUES));

test('移项：F_B*l = F*a', { verdict: 'correct', score: 40 }, () =>
  runSystem(system, [['moment', 'A', 'F_B*l = F*a'], SYS_ROWS[1]], SYS_VALUES),
);

test('两边同除以 l：F_B = F*a/l', { verdict: 'correct', score: 40 }, () =>
  runSystem(system, [['moment', 'A', 'F_B = F*a/l'], SYS_ROWS[1]], SYS_VALUES),
);

test('乘 -1：-F_B*l + F*a = 0', { verdict: 'correct', score: 40 }, () =>
  runSystem(system, [['moment', 'A', '-F_B*l + F*a = 0'], SYS_ROWS[1]], SYS_VALUES),
);

test('竖向写成 F_A + F_B = F', { verdict: 'correct', score: 40 }, () =>
  runSystem(system, [SYS_ROWS[0], ['vertical', 'none', 'F_A + F_B = F']], SYS_VALUES),
);

test('未知量写 SI 单位', { verdict: 'correct', score: 40 }, () =>
  runSystem(system, SYS_ROWS, { F_A: '7500 N', F_B: '2500 N' }),
);

test('对 B 点取矩也认（不再要求题目列出 B）', { verdict: 'correct', score: 40 }, () =>
  runSystem(system, [['moment', 'B', 'F_A*l - F*(l-a) = 0'], SYS_ROWS[1]], SYS_VALUES),
);
test('多写一条正确但相关的方程要扣分', { verdict: 'partial', score: 30 }, () =>
  runSystem(system, [...SYS_ROWS, ['vertical', 'none', 'F_A = F*(l-a)/l']], SYS_VALUES),
);
probe('方程顺序颠倒（先写竖向、后写取矩）', () => runSystem(system, [SYS_ROWS[1], SYS_ROWS[0]], SYS_VALUES));
test('方程用全角等号', { verdict: 'correct', score: 40 }, () =>
  runSystem(system, [['moment', 'A', 'F_B*l ＝ F*a'], SYS_ROWS[1]], SYS_VALUES),
);

test('方程写错（F_A - F_B - F = 0）', { verdict: 'partial', score: 20 }, () =>
  runSystem(system, [SYS_ROWS[0], ['vertical', 'none', 'F_A - F_B - F = 0']], SYS_VALUES),
);

test('未知量单位错（7.5 mm）', { verdict: 'partial', score: 30 }, () =>
  runSystem(system, SYS_ROWS, { F_A: '7.5 mm', F_B: '2.5 kN' }),
);

test('只声明 F_A，用对 B 点取矩也能拿 F_A 的分', { verdict: 'correct', score: 30 }, () =>
  runSystem(system, [['moment', 'B', 'F_A*l - F*(l-a) = 0']], { F_A: '7.5 kN' }, ['F_A']),
);
probe('方程用了没声明的 F_B', () =>
  runSystem(system, [['vertical', 'none', 'F_A + F_B = F']], { F_A: '7.5 kN' }, ['F_A']));
probe('方程里没有未知量（l = 4）', () => runSystem(system, [['moment', 'A', 'l = 4'], SYS_ROWS[1]], SYS_VALUES));

// ---- 跑 ---------------------------------------------------------------------

let pass = 0;
let fail = 0;
let probes = 0;
const failures = [];

for (const block of sections) {
  console.log(`\n=== ${block.title} ===`);
  console.log(`    ${block.subtitle}\n`);
  for (const item of block.cases) {
    let run;
    try {
      run = item.run();
    } catch (error) {
      run = { verdict: 'error', score: 0, total: 0, error: error.message };
    }

    const ok =
      !item.probe &&
      run.verdict === item.expect.verdict &&
      (item.expect.score === undefined || run.score === item.expect.score);

    if (item.probe) {
      probes += 1;
      console.log(`[PROBE] ${item.name} → ${summary(run)}`);
      if (item.note) console.log(`        ${item.note}`);
      for (const line of detail(run)) console.log(line);
      continue;
    }

    if (ok) {
      pass += 1;
      console.log(`[PASS]  ${item.name} → ${summary(run)}`);
      continue;
    }

    fail += 1;
    failures.push(item.name);
    console.log(`[FAIL]  ${item.name} → ${summary(run)}，期望 ${item.expect.verdict} ${item.expect.score ?? ''}`);
    for (const line of detail(run)) console.log(line);
  }
}

console.log(`\n—— 体检结果：${pass} 通过 / ${fail} 不通过 / ${probes} 条待人工判断 ——`);
if (failures.length) {
  console.log('不通过的用例：');
  for (const name of failures) console.log(`  · ${name}`);
}
process.exitCode = fail ? 1 : 0;
