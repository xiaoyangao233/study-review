// ---------------------------------------------------------------------------
// 判题引擎（本项目的核心）
//
// 思路：不比对写法，而是判断两个表达式是不是同一个函数。
//
//   第 1 步  两边都能解析成 AST 吗？不能 → 说清楚错在哪
//   第 2 步  符号集合一样吗？   不一样 → 直接判错并指出差哪个符号
//   第 3 步  化简后字符串一样吗？ 一样 → 结构等价，判对（最快的路径）
//   第 4 步  没有符号（纯数值）→ 直接算出来比数值
//   第 5 步  代入 24 组随机构造的数，每组都相等 → 判对
//            任何一组明显不等 → 判错，并把这一组当反例给学生看
//            能比较的组数太少（总踩定义域）→ 说“没法自动判断”，不硬判
//
// 为什么敢用“代数值”而不是全部做符号推导？因为教材公式里真正需要
// 符号恒等式（如 sin²+cos²=1）才能判等的情况极少，而代入法的实现
// 不到 100 行、几乎不会误判（随机点几乎不可能恰好让错误公式相等）。
// 反过来，符号化简要处理分数、根式、三角函数，工程量是数量级差距。
//
// 随机数固定种子：同一道题每次判题的结果稳定，便于复现和测试。
// ---------------------------------------------------------------------------
import { parse } from './parser.js';
import { simplify } from './simplify.js';
import { format, symbolsOf } from './ast.js';
import { evaluate } from './evaluate.js';
import { tex } from './latex.js';
import { stripEquation } from './text.js';
import { DIM_NAMES, parseQuantity, unitInfo } from './units.js';

const REL_TOL = 1e-9; // 判“相等”的相对误差
const NUMERIC_TOL = 1e-6; // 数值题的相对误差（留一点四舍五入余地）
const WANTED_SAMPLES = 24; // 想比多少组
const MIN_SAMPLES = 6; // 少于这个组数就承认“判不了”

// 结果对象的统一形状：
//   verdict: 'correct' | 'wrong' | 'unknown'
//   kind:    'structure' | 'numeric' | 'sample' | 'syntax' | 'symbols' | 'empty' | 'data-error' ...
function baseResult(type) {
  return {
    type,
    verdict: 'unknown',
    kind: 'unknown',
    reason: '',
    answerText: '',
    userText: '',
    answerLatex: null,
    userLatex: null,
    simplifiedLatex: null,
    samples: [],
    symbolCheck: { missing: [], extra: [] },
    choice: null,
  };
}

function safeEval(ast, env) {
  try {
    return evaluate(ast, env);
  } catch {
    return Number.NaN;
  }
}

function closeTo(a, b, tolerance = REL_TOL) {
  // 注意：不能用 max(1, ...) 兜底。SI 单位下的面积是 1e-3 量级，
  // 绝对容差 0.005 会把「1765 mm^2」和「1471 mm^2」判成相等。
  const scale = Math.max(Math.abs(a), Math.abs(b));
  return Math.abs(a - b) <= tolerance * scale + 1e-12;
}

function hashString(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// mulberry32：一个 32 位、短小、够用的伪随机数发生器（同种子 → 同序列）
function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomValue(rng, positiveOnly) {
  const sign = positiveOnly ? 1 : rng() < 0.5 ? -1 : 1;
  const magnitude = 10 ** (Math.floor(rng() * 5) - 2); // 0.01 ~ 100
  return sign * (0.2 + rng() * 3.8) * magnitude;
}

// 把小数压成好看的样子，用于提示文案
function prettyNumber(value) {
  if (!Number.isFinite(value)) return String(value);
  const rounded = Number(value.toPrecision(5));
  return String(rounded);
}

function describeEnv(env) {
  return Object.entries(env)
    .map(([name, value]) => `${name} = ${prettyNumber(value)}`)
    .join('，');
}

// ---- 公式题 / 填空题 -------------------------------------------------------

export function judgeFormula(answerText, userText) {
  const result = baseResult('formula');
  result.answerText = String(answerText ?? '');
  result.userText = String(userText ?? '');

  let answerAst;
  try {
    answerAst = parse(answerText);
  } catch (error) {
    return {
      ...result,
      kind: 'data-error',
      reason: `标准答案解析失败（题库里的这条要改）：${error.message}`,
    };
  }
  result.answerLatex = tex(answerAst);

  const cleaned = stripEquation(userText);
  result.userText = cleaned;
  if (!cleaned) return { ...result, kind: 'empty', reason: '还没有输入答案' };

  let userAst;
  try {
    userAst = parse(cleaned);
  } catch (error) {
    return {
      ...result,
      verdict: 'wrong',
      kind: 'syntax',
      reason: `看不懂你的答案：${error.message}`,
    };
  }
  result.userLatex = tex(userAst);

  const answerSymbols = symbolsOf(answerAst);
  const userSymbols = symbolsOf(userAst);
  const missing = [...answerSymbols].filter((name) => !userSymbols.has(name));
  const extra = [...userSymbols].filter((name) => !answerSymbols.has(name));
  result.symbolCheck = { missing, extra };

  if (missing.length || extra.length) {
    const parts = [];
    if (missing.length) parts.push(`标准答案里还有 ${missing.join('、')}`);
    if (extra.length) parts.push(`你不该出现 ${extra.join('、')}`);
    return {
      ...result,
      verdict: 'wrong',
      kind: 'symbols',
      reason: `符号对不上：${parts.join('；')}。符号名要写成一样的（区分大小写，下标用 _，比如 I_z）。`,
    };
  }

  // 第 3 步：化简后结构相同
  const simplifiedUser = simplify(userAst);
  const simplifiedAnswer = simplify(answerAst);
  result.simplifiedLatex = tex(simplifiedUser);
  result.simplifiedUserText = format(simplifiedUser);

  if (format(simplifiedUser) === format(simplifiedAnswer)) {
    return { ...result, verdict: 'correct', kind: 'structure', reason: '化简后和标准答案完全一致。' };
  }

  // 第 4 步：没有符号 → 纯数值比较
  if (answerSymbols.size === 0) {
    const expected = safeEval(answerAst, {});
    const actual = safeEval(userAst, {});
    if (!Number.isFinite(expected) || !Number.isFinite(actual)) {
      return { ...result, kind: 'unknown', reason: '两边都算不出实数结果，没法比较。' };
    }
    if (closeTo(actual, expected)) {
      return {
        ...result,
        verdict: 'correct',
        kind: 'numeric',
        reason: `数值一致：都等于 ${prettyNumber(expected)}。`,
      };
    }
    return {
      ...result,
      verdict: 'wrong',
      kind: 'numeric',
      reason: `你的答案算出来是 ${prettyNumber(actual)}，标准答案是 ${prettyNumber(expected)}。`,
    };
  }

  // 第 5 步：抽样比较
  const symbols = [...answerSymbols];
  const rng = makeRng(hashString(result.answerText) ^ 0x9e3779b9);
  const checked = [];
  let valid = 0;
  let mismatch = null;

  for (let attempt = 0; attempt < 400 && valid < WANTED_SAMPLES; attempt += 1) {
    const env = {};
    const positiveOnly = attempt >= 200; // 前一半允许负数，后一半只用正数，好让 sqrt/ln 有活路
    for (const name of symbols) env[name] = randomValue(rng, positiveOnly);

    const expected = safeEval(answerAst, env);
    const actual = safeEval(userAst, env);
    if (!Number.isFinite(expected) || !Number.isFinite(actual)) continue;

    valid += 1;
    const sample = { env, expected, actual };
    if (checked.length < 8) checked.push(sample);

    if (!closeTo(actual, expected)) {
      mismatch = sample;
      // 先别急着下结论：多比几组，才能看出是不是“整体差一个常数因子”
      if (valid >= 5) break;
    }
  }

  if (mismatch) {
    return {
      ...result,
      verdict: 'wrong',
      kind: 'sample',
      reason: explainMismatch(checked, mismatch),
      samples: checked.slice(0, 5),
    };
  }

  if (valid < MIN_SAMPLES) {
    return {
      ...result,
      kind: 'unknown',
      reason: `只找到 ${valid} 组能算的取值（大多超出定义域），没法自动判断，请自己对照标准答案。`,
    };
  }

  return {
    ...result,
    verdict: 'correct',
    kind: 'sample',
    reason: `随机取了 ${valid} 组数代入，两边结果都相等（例如 ${describeEnv(checked[0]?.env ?? {})}）。`,
    samples: checked.slice(0, 3),
  };
}

function explainMismatch(checked, mismatch) {
  const head = `代入 ${describeEnv(mismatch.env)} 时，你的结果 ${prettyNumber(mismatch.actual)}，标准答案 ${prettyNumber(mismatch.expected)}。`;

  // 常见错误：整体差一个常数因子（公式背串了系数）
  const ratios = checked
    .filter((sample) => sample.expected !== 0)
    .map((sample) => sample.actual / sample.expected)
    .filter((ratio) => Number.isFinite(ratio));

  if (ratios.length >= 3) {
    const first = ratios[0];
    const stable = ratios.every((ratio) => Math.abs(ratio - first) <= 1e-6 * Math.max(1, Math.abs(first)));
    if (stable && Math.abs(first) > 1e-9 && Math.abs(first - 1) > 1e-6) {
      const factor = Number(first.toPrecision(4));
      if (Math.abs(factor + 1) < 1e-9) return `${head}注意：符号反了（差一个 -1）。`;
      return `${head}注意：你的结果始终是标准答案的 ${factor} 倍，大概某个系数记错了。`;
    }
  }

  return head;
}

// ---- 数值题 ---------------------------------------------------------------

export function judgeNumeric(answerText, userText, tolerance = NUMERIC_TOL) {
  const result = baseResult('numeric');
  result.answerText = String(answerText ?? '');
  result.userText = String(userText ?? '');

  let answerAst;
  try {
    answerAst = parse(answerText);
  } catch (error) {
    return { ...result, kind: 'data-error', reason: `标准答案解析失败：${error.message}` };
  }

  if (symbolsOf(answerAst).size > 0) {
    // 标准答案本身带符号，那就当公式题处理
    return judgeFormula(answerText, userText);
  }

  const cleaned = stripEquation(userText);
  result.userText = cleaned;
  if (!cleaned) return { ...result, kind: 'empty', reason: '还没有输入答案' };

  let userAst;
  try {
    userAst = parse(cleaned);
  } catch (error) {
    return { ...result, verdict: 'wrong', kind: 'syntax', reason: `看不懂你的答案：${error.message}` };
  }
  const userSymbols = symbolsOf(userAst);
  if (userSymbols.size > 0) {
    return {
      ...result,
      verdict: 'wrong',
      kind: 'symbols',
      reason: `这题要算出一个具体的数，你的答案里还有字母 ${[...userSymbols].join('、')}。`,
    };
  }

  const expected = safeEval(answerAst, {});
  const actual = safeEval(userAst, {});
  result.answerLatex = tex(answerAst);
  result.userLatex = tex(userAst);

  if (!Number.isFinite(expected) || !Number.isFinite(actual)) {
    return { ...result, kind: 'unknown', reason: '算不出实数结果（可能除零或超出定义域），没法比较。' };
  }

  const ok =
    Math.abs(actual - expected) <= tolerance * Math.max(Math.abs(actual), Math.abs(expected)) + 1e-12;
  result.expected = expected;
  result.actual = actual;

  if (ok) {
    return { ...result, verdict: 'correct', kind: 'numeric', reason: `算对了：${prettyNumber(expected)}。` };
  }
  return {
    ...result,
    verdict: 'wrong',
    kind: 'numeric',
    reason: `你的结果是 ${prettyNumber(actual)}，标准答案是 ${prettyNumber(expected)}。`,
  };
}

// ---- 选择题 ---------------------------------------------------------------

export function judgeChoice(question, pickedIndex) {
  const result = baseResult('choice');
  const choices = Array.isArray(question.choices) ? question.choices : [];
  const answerIndex = Number(question.answerIndex);
  const picked = Number(pickedIndex);
  const letters = 'ABCDEFGHIJ';

  result.answerText = choices[answerIndex] ?? '';
  result.userText = choices[picked] ?? '';
  result.choice = {
    choices,
    answerIndex,
    pickedIndex: Number.isInteger(picked) ? picked : -1,
    answerLetter: letters[answerIndex] ?? '?',
    pickedLetter: Number.isInteger(picked) ? (letters[picked] ?? '?') : '未选',
  };

  if (!Number.isInteger(picked) || picked < 0 || picked >= choices.length) {
    return { ...result, kind: 'empty', reason: '还没有选择答案' };
  }
  if (picked === answerIndex) {
    return {
      ...result,
      verdict: 'correct',
      kind: 'choice',
      reason: `选对了，答案是 ${letters[answerIndex]}。`,
    };
  }
  return {
    ...result,
    verdict: 'wrong',
    kind: 'choice',
    reason: `你选了 ${letters[picked]}，正确答案是 ${letters[answerIndex]}。`,
  };
}

// ---- 多步题（大题）--------------------------------------------------------
//
// 大题不判「自由解答」，而是拆成一个个得分点：每一步是一个数、一个公式或一个选项。
// 每步独立判，按分值累加。好处是判得准、也能告诉学生「第 3 步算错了」。
//
// 步骤的 kind：
//   numeric —— 数值，可带单位（unit），按容差比较
//   formula —— 表达式等价（判公式，比如 N/A）
//   accept  —— 文本题，接受多个写法（比如选角钢型号「80×6」或「70×7」）
//   choice  —— 选择题

const STEP_TOLERANCE = 0.005; // 工程计算默认允许 0.5% 的舍入差

function stepVerdict(verdict, kind, reason, extra = {}) {
  return { verdict, kind, reason, ...extra };
}

function normalizeAcceptText(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[×xX*]/g, 'x')
    .replace(/[（）()]/g, '')
    .replace(/号|等边角钢|角钢|∠/g, '');
}

export function judgeAccept(step, text) {
  const accepted = (step.accept ?? []).map(normalizeAcceptText).filter(Boolean);
  if (!accepted.length) return stepVerdict('unknown', 'data-error', '这个得分点没有配置可接受的答案。');
  const value = normalizeAcceptText(text);
  if (accepted.includes(value)) return stepVerdict('correct', 'accept', '和参考答案一致。');
  return stepVerdict('wrong', 'accept', `参考答案是：${(step.accept ?? []).join(' 或 ')}。`);
}

export function judgeQuantity(step, text) {
  const parsed = parseQuantity(text);
  if (!parsed) return stepVerdict('wrong', 'syntax', '先写数值再写单位，比如 300 kN。');
  if (parsed.error) return stepVerdict('wrong', 'syntax', parsed.error);

  const target = unitInfo(step.unit);
  if (!target) return stepVerdict('unknown', 'data-error', `题目单位 ${step.unit} 不在单位表里。`);

  const expected = Number(step.answer);
  if (!Number.isFinite(expected)) return stepVerdict('unknown', 'data-error', '标准答案不是数字。');

  if (parsed.unit && parsed.dim !== target.dim) {
    return stepVerdict(
      'wrong',
      'unit',
      `单位类型不对：你写的是 ${parsed.unit}（${DIM_NAMES[parsed.dim] ?? '未知量纲'}），这题要${DIM_NAMES[target.dim]}。`,
    );
  }

  const expectedSi = expected * target.factor;
  const actualSi = parsed.unit ? parsed.si : parsed.value * target.factor;
  const tolerance = Number(step.tolerance) > 0 ? Number(step.tolerance) : STEP_TOLERANCE;

  if (
    Math.abs(actualSi - expectedSi) <=
    tolerance * Math.max(Math.abs(actualSi), Math.abs(expectedSi)) + 1e-12
  ) {
    return stepVerdict('correct', 'numeric', `对了（${expected} ${target.name}）。`);
  }

  const actualInTarget = (parsed.unit ? parsed.si : parsed.value * target.factor) / target.factor;
  const actualText = `${Number(actualInTarget.toPrecision(4))} ${target.name}`;
  return stepVerdict('wrong', 'numeric', `你的结果是 ${actualText}，参考答案是 ${expected} ${target.name}。`);
}

export function judgeStep(step, text) {
  const value = String(text ?? '').trim();
  if (!value) return stepVerdict('unknown', 'empty', '这一空还没填。');

  switch (step.kind) {
    case 'accept':
      return judgeAccept(step, value);
    case 'choice':
      return judgeChoice(step, Number(value));
    case 'formula':
      return judgeFormula(step.answer, value);
    default:
      if (step.unit) return judgeQuantity(step, value);
      return judgeNumeric(step.answer, value, Number(step.tolerance) || STEP_TOLERANCE);
  }
}

export function judgeMulti(question, answers = []) {
  const steps = (question.steps ?? []).map((step, index) => {
    const userText = String(answers?.[index] ?? '').trim();
    const result = judgeStep(step, userText);
    const points = Number(step.points) || 0;
    return {
      ask: step.ask,
      points,
      step,
      userText,
      result,
      earned: result.verdict === 'correct' ? points : 0,
    };
  });

  const total = steps.reduce((sum, item) => sum + item.points, 0);
  const score = steps.reduce((sum, item) => sum + item.earned, 0);
  const missing = steps.filter((item) => item.result.verdict === 'unknown').length;
  const wrong = steps.filter((item) => item.result.verdict === 'wrong').length;

  let verdict = 'wrong';
  let reason = `得 ${score} / ${total} 分。`;

  if (steps.length && steps.every((item) => item.result.verdict === 'correct')) {
    verdict = 'correct';
    reason = `全部 ${steps.length} 个得分点都对了，满分 ${total}。`;
  } else if (steps.length && missing === steps.length) {
    verdict = 'unknown';
    reason = '还没有填写得分点。';
  } else if (score > 0) {
    verdict = 'partial';
    reason = `得 ${score} / ${total} 分：${wrong} 个得分点算错，${missing} 个没填。`;
  }

  return {
    ...baseResult('multi'),
    verdict,
    kind: 'multi',
    reason,
    score,
    total,
    steps,
  };
}

// ---- 统一入口 -------------------------------------------------------------

export function judgeQuestion(question, userValue) {
  const type = question?.type ?? 'formula';
  if (type === 'choice') return judgeChoice(question, userValue);
  if (type === 'multi') return judgeMulti(question, userValue);
  if (type === 'numeric') return judgeNumeric(question.answer, userValue);
  return judgeFormula(question.answer, userValue);
}
