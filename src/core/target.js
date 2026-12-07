// ---------------------------------------------------------------------------
// 「目标驱动」判分：学生选工具 + 位置，自己写公式，再填数值。
//
// 判分分三层：
//   1. 公式对不对 —— 和这个目标的标答公式做等价判断（判公式那套）
//   2. 数值对不对 —— 用学生自己的前序结果代入公式，再和他填的数比
//        · 和自己公式算出来的一致，但和标准值不一致 → 错在更早的步骤
//        · 和自己公式都算不一致               → 错在这一步的算术
//   3. 得分 —— 公式分 + 数值分（公式不对，数值分不给）
//
// 单位：所有数值统一换成 SI 再比（q=300 kN/m → 300000 N/m）。
// ---------------------------------------------------------------------------
import { parse } from './parser.js';
import { evaluate } from './evaluate.js';
import { judgeFormula } from './judge.js';
import { symbolsOf } from './ast.js';
import { normalizeText } from './text.js';
import { parseQuantity, unitInfo } from './units.js';

const REL_TOL = 0.005; // 工程计算默认 0.5%

// 题目给的已知量 → SI 数值表
export function givenEnv(question) {
  const env = {};
  for (const item of question.given ?? []) {
    const value = Number(item.value);
    const info = item.unit ? unitInfo(item.unit) : null;
    if (Number.isFinite(value)) env[item.symbol] = info ? value * info.factor : value;
  }
  return env;
}

// 标准答案的数值：按 targets 的顺序求值（所以录入时依赖要排在前面）
export function standardValues(question) {
  const env = givenEnv(question);
  const values = {};
  for (const target of question.targets ?? []) {
    try {
      const value = evaluate(parse(target.formula), env);
      if (Number.isFinite(value)) {
        env[target.symbol] = value;
        values[target.symbol] = value;
      }
    } catch {
      // 依赖还没算出来就跳过，后面能算的继续算
    }
  }
  return { env, values };
}

function close(a, b) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) <= REL_TOL * Math.max(Math.abs(a), Math.abs(b)) + 1e-12;
}

// 目标题的「数值兜底」：符号集和标答不同时，用标答环境把右边算一遍，
// 和这一步的标准值比。只接受含符号的式子（纯数字不算），容差 1e-9。
//
// 注意：它在给定数据下判等，所以「只在这组数据下碰巧相等」的写法也会过；
// 这是为了不误伤用已知量写的正确解而接受的代价。
function numericEquivalent(rhs, env, expected) {
  if (!Number.isFinite(expected)) return { ok: false };
  let ast;
  try {
    ast = parse(rhs);
  } catch {
    return { ok: false };
  }
  const symbols = [...symbolsOf(ast)];
  if (!symbols.length) return { ok: false, reason: '右边只有数字' };
  if (symbols.some((name) => !(name in env))) return { ok: false };
  let value;
  try {
    value = evaluate(ast, env);
  } catch {
    return { ok: false };
  }
  if (!Number.isFinite(value)) return { ok: false };
  const scale = Math.max(1, Math.abs(value), Math.abs(expected));
  if (Math.abs(value - expected) > 1e-9 * scale) return { ok: false };
  return { ok: true, value, symbols };
}

// 学生填的数值 → SI
export function studentValueSI(text, targetUnit) {
  const parsed = parseQuantity(text);
  if (!parsed || parsed.error) return { ok: false, reason: parsed?.error ?? '数值看不懂' };

  const target = targetUnit ? unitInfo(targetUnit) : null;
  if (parsed.unit) {
    if (target && parsed.dim !== target.dim) {
      return { ok: false, reason: `单位类型不对（${parsed.unit} 不是${target.name}）` };
    }
    return { ok: true, si: parsed.si, parsed };
  }
  return { ok: true, si: parsed.value * (target ? target.factor : 1), parsed };
}

// 把 "F_A = q*l/2" 拆成左右两边；没有等号时左边为空（判错，要求写完整公式）
// 先做字符归一化：中文输入法的全角 ＝、× 和全角数字都要认，和公式题保持一致。
export function splitEquation(text) {
  const raw = normalizeText(String(text ?? ''));
  const index = raw.indexOf('=');
  if (index === -1) return { lhs: '', rhs: raw };
  return { lhs: raw.slice(0, index).trim(), rhs: raw.slice(index + 1).trim() };
}

// 判一个得分点。studentEnv：已知量 + 学生已经提交过的量（都是 SI）
export function judgeTargetStep({ question, target, studentFormula, studentValue, studentEnv }) {
  const { lhs, rhs } = splitEquation(studentFormula);

  // 标准环境：已知量 + 排在前面的目标（题目按依赖顺序录）。
  // 后面的目标、以及这一步自己，不能出现在兜底环境里，否则 A_1 = A_1 这种写法会白拿分。
  const { env: standardEnv, values } = standardValues(question);
  const targets = question.targets ?? [];
  const targetIndex = targets.indexOf(target);
  for (let index = Math.max(0, targetIndex); index < targets.length; index += 1) {
    delete standardEnv[targets[index].symbol];
  }
  const expectedStandard = values[target.symbol] ?? Number.NaN;

  let formulaOk = false;
  let formulaResult = null;
  let formulaReason = '';
  let numericEquivalentUsed = false;

  if (!lhs) {
    formulaReason = `要写成 ${target.symbol} = …… 的完整形式`;
  } else if (lhs !== target.symbol) {
    formulaReason = `等号左边应该是 ${target.symbol}`;
  } else if (!rhs) {
    formulaReason = '等号右边还没写';
  } else {
    formulaResult = judgeFormula(target.formula, rhs);
    formulaOk = formulaResult.verdict === 'correct';
    formulaReason = formulaResult.reason;

    if (!formulaOk) {
      const fallback = numericEquivalent(rhs, standardEnv, expectedStandard);
      if (fallback.ok) {
        numericEquivalentUsed = true;
        formulaOk = true;
        formulaResult = {
          ...formulaResult,
          verdict: 'correct',
          kind: 'numeric-equivalent',
          reason: `数值上和标准答案一致（你用了 ${fallback.symbols.join('、')}），公式分照给。`,
        };
        formulaReason = formulaResult.reason;
      }
    }
  }

  let expectedStudent = Number.NaN;
  if (formulaOk) {
    try {
      expectedStudent = evaluate(parse(rhs), studentEnv);
    } catch {
      expectedStudent = Number.NaN;
    }
  }

  const value = studentValueSI(studentValue, target.unit);
  const actualSI = value.ok ? value.si : Number.NaN;
  const valueReason = value.ok ? '' : (value.reason ?? '数值看不懂');

  const selfConsistent = formulaOk && close(actualSI, expectedStudent);
  const valueOk = formulaOk && close(actualSI, expectedStandard);

  // 数值和标准答案一致就是对的。此时如果和学生自己的前序结果对不上，
  // 记一个 priorMismatch 给界面提示「前面某步可能算错了」，但不扣分、也不说这步错。
  const priorMismatch = Boolean(formulaOk && value.ok && valueOk && !selfConsistent);

  let diagnosis = 'correct';
  if (!formulaOk) diagnosis = 'formula';
  else if (!value.ok) diagnosis = 'value-format';
  else if (!valueOk) diagnosis = selfConsistent ? 'chain' : 'arithmetic';

  const points =
    (formulaOk ? Number(target.points?.formula) || 0 : 0) + (valueOk ? Number(target.points?.value) || 0 : 0);

  return {
    formulaOk,
    valueOk,
    selfConsistent,
    priorMismatch,
    numericEquivalent: numericEquivalentUsed,
    diagnosis,
    points,
    formulaResult,
    formulaReason,
    valueReason,
    expectedStudent,
    expectedStandard,
    actualSI,
    studentValueText: studentValue,
  };
}

// 给界面看的文案（“考试模式”下不给这些，只给分数）
export const DIAGNOSIS_TEXT = {
  correct: '公式和数值都对。',
  formula: '公式没写对，这一步没有得分。',
  'value-format': '公式对了，但数值的写法有问题。',
  arithmetic: '公式对了，但这个数和你的公式算出来的对不上——错在这一步。',
  chain: '公式和你自己的代入都对，但和标准答案不一致——问题出在前面的步骤。',
};

// ---- 方程组 ---------------------------------------------------------------
//
// 一条方程等价于「整式 = 0」。判等时不能直接比字符串，因为：
//   · F_B*l = F*a        移项后差个符号
//   · F_B = F*a/l        两边同除以 l
// 所以判的是「同一个解集」：固定已知量，取很多组未知量，看两边比值是不是常数。
// 比值可以随已知量变（除以 l 就是这种情况），所以每个已知量样本单独判。

function hashString(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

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

// 方程 → 表达式（等号右边移到左边）
export function equationToExpression(text) {
  const raw = normalizeText(String(text ?? ''));
  const index = raw.indexOf('=');
  if (index === -1) return raw;
  return `(${raw.slice(0, index)}) - (${raw.slice(index + 1)})`;
}

// 判一条方程和标准方程是否等价。
// unknowns：本题要求解的未知量符号；其余符号按已知量处理。
export function judgeEquation(studentText, standardFormula, unknowns = []) {
  let student;
  let standard;
  try {
    student = parse(equationToExpression(studentText));
  } catch (error) {
    return { ok: false, reason: `方程解析不了：${error.message}` };
  }
  try {
    standard = parse(standardFormula);
  } catch {
    return { ok: false, reason: '标准方程有误' };
  }

  const unknownSet = new Set(unknowns);
  const symbols = [...new Set([...symbolsOf(student), ...symbolsOf(standard)])];
  if (!symbols.some((symbol) => unknownSet.has(symbol))) {
    return { ok: false, reason: '方程里没有出现未知量' };
  }

  const knowns = symbols.filter((symbol) => !unknownSet.has(symbol));
  const unknownList = symbols.filter((symbol) => unknownSet.has(symbol));
  const rng = makeRng(hashString(standardFormula) ^ 0x9e3779b9);

  let ratio = null;

  for (let round = 0; round < 3; round += 1) {
    const baseEnv = {};
    for (const symbol of knowns) baseEnv[symbol] = 0.3 + rng() * 4;

    let checked = 0;
    let localRatio = null;

    for (let attempt = 0; attempt < 40 && checked < 6; attempt += 1) {
      const env = { ...baseEnv };
      for (const symbol of unknownList) env[symbol] = 0.3 + rng() * 4;

      let a;
      let b;
      try {
        a = evaluate(student, env);
        b = evaluate(standard, env);
      } catch {
        continue;
      }
      if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(b) < 1e-9) continue;

      checked += 1;
      const r = a / b;
      if (!Number.isFinite(r) || Math.abs(r) < 1e-9) {
        return { ok: false, reason: '方程退化（整式恒为 0）' };
      }
      if (localRatio === null) localRatio = r;
      else if (Math.abs(r - localRatio) > 1e-6 * Math.max(1, Math.abs(localRatio))) {
        return { ok: false, reason: '和标准方程不等价' };
      }
    }

    if (checked < 2) continue;
    ratio = localRatio;
  }

  if (ratio === null) return { ok: false, reason: '没法判断（代入的取值都无效）' };
  return { ok: true, ratio };
}

// 判一整道方程组题：方程 + 未知量数值
export function judgeSystem(question, studentEquations = [], studentValues = {}) {
  const unknownSymbols = question.unknownSymbols ?? (question.unknowns ?? []).map((item) => item.symbol);
  const used = new Set();
  const equations = (question.equations ?? []).map((standard) => {
    const id = `${standard.type}:${standard.location ?? 'none'}`;
    const index = studentEquations.findIndex((item, i) => !used.has(i) && item.id === id);
    if (index === -1) {
      return { id, label: standard.label, ok: false, points: 0, reason: '没有写这个方程' };
    }
    used.add(index);
    const judged = judgeEquation(studentEquations[index].formula, standard.formula, unknownSymbols);
    return {
      id,
      label: standard.label,
      ok: judged.ok,
      points: judged.ok ? Number(standard.points) || 0 : 0,
      reason: judged.ok ? '和标准方程等价' : judged.reason,
    };
  });

  const values = (question.unknowns ?? []).map((unknown) => {
    const text = String(studentValues[unknown.symbol] ?? '').trim();
    const target = unitInfo(unknown.unit);
    const expected = Number(unknown.value) * (target ? target.factor : 1);
    const parsed = studentValueSI(text, unknown.unit);
    const ok = parsed.ok && close(parsed.si, expected);
    return {
      symbol: unknown.symbol,
      label: unknown.label,
      ok,
      points: ok ? Number(unknown.points) || 0 : 0,
      value: text,
    };
  });

  const score = [...equations, ...values].reduce((sum, item) => sum + item.points, 0);
  const total =
    (question.equations ?? []).reduce((sum, item) => sum + (Number(item.points) || 0), 0) +
    (question.unknowns ?? []).reduce((sum, item) => sum + (Number(item.points) || 0), 0);

  const allOk = [...equations, ...values].every((item) => item.ok);
  const verdict = allOk ? 'correct' : score > 0 ? 'partial' : 'wrong';

  return { verdict, score, total, equations, values };
}
