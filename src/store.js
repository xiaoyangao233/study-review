// ---------------------------------------------------------------------------
// 数据怎么存：全部放在浏览器的 localStorage 里（一个固定 key 的字符串）。
// 结构：
//   state = {
//     version: 1,
//     questions: [ {id, type, subject, chapter, kp, prompt, lhs, answer, symbols, choices, answerIndex} ],
//     records:   [ {questionId, at, verdict, userText} ]
//   }
// 题库存题目，records 存每次作答。统计页就是拿这两个数组算出来的。
// ---------------------------------------------------------------------------
import { parse } from './core/parser.js';
import { deriveSymbol } from './core/tools.js';

const STORAGE_KEY = 'study-review:v1';
const MAX_RECORDS = 1000;

export const QUESTION_TYPES = ['formula', 'numeric', 'choice', 'multi', 'target', 'system'];

export function makeId() {
  return `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function emptyState() {
  return { version: 1, questions: [], records: [], bankIds: [] };
}

// 把读进来的数据补齐成合法结构。宁可丢一条坏数据，也不要整页崩掉。
export function sanitizeQuestion(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const type = QUESTION_TYPES.includes(raw.type) ? raw.type : 'formula';
  const prompt = String(raw.prompt ?? '').trim();
  if (!prompt) return null;

  const question = {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId(),
    type,
    subject: String(raw.subject ?? '').trim() || '未分类',
    chapter: String(raw.chapter ?? '').trim(),
    kp: String(raw.kp ?? '').trim(),
    prompt,
    lhs: String(raw.lhs ?? '').trim(),
    answer: String(raw.answer ?? '').trim(),
    symbols: String(raw.symbols ?? '').trim(),
    image: String(raw.image ?? '').trim(),
    solution: (Array.isArray(raw.solution) ? raw.solution : [])
      .map((line) => String(line ?? '').trim())
      .filter(Boolean),
    choices: [],
    answerIndex: -1,
    steps: [],
    given: [],
    locations: [],
    targets: [],
    equationTypes: [],
    points: [],
    unknowns: [],
    equations: [],
    unknownSymbols: [],
    createdAt: Number(raw.createdAt) || Date.now(),
  };

  // 任何题目都可以同时带「单步目标」和「方程组」，界面上再决定用哪个模式
  question.given = sanitizeGiven(raw.given);
  question.locations = sanitizeLocations(raw.locations);
  question.targets = sanitizeTargets(raw.targets);
  question.equationTypes = sanitizeEquationTypes(raw.equationTypes);
  question.points = sanitizeLocations(raw.points);
  question.unknowns = sanitizeUnknowns(raw.unknowns);
  question.equations = sanitizeEquations(raw.equations, question.unknowns);
  question.unknownSymbols = question.unknowns.map((item) => item.symbol);

  // 老题目可能丢了 locations（尤其从旧版导出的 system 题）。
  // 能从 targets / points / equations 里补回来就补，至少让「位置」有 A、B 可选。
  if (!question.locations.length) {
    const seen = new Set();
    const pointNames = new Map(question.points.map((point) => [point.id, point.name]));
    const addLocation = (id) => {
      const key = String(id ?? '').trim();
      if (!key || key === 'none' || seen.has(key)) return;
      seen.add(key);
      question.locations.push({ id: key, name: pointNames.get(key) || key });
    };
    for (const target of question.targets) addLocation(target.location);
    for (const point of question.points) addLocation(point.id);
    for (const equation of question.equations) addLocation(equation.location);
  }

  if (type === 'choice') {
    question.choices = (Array.isArray(raw.choices) ? raw.choices : [])
      .map((choice) => String(choice ?? '').trim())
      .filter(Boolean);
    const index = Number(raw.answerIndex);
    question.answerIndex =
      Number.isInteger(index) && index >= 0 && index < question.choices.length ? index : -1;
    if (question.choices.length < 2 || question.answerIndex < 0) return null;
  } else if (type === 'multi') {
    question.steps = (Array.isArray(raw.steps) ? raw.steps : []).map(sanitizeStep).filter(Boolean);
    if (question.steps.length < 2) return null;
  } else if (type === 'target') {
    if (!question.targets.length) return null;
  } else if (type === 'system') {
    if (!question.unknowns.length || !question.equations.length) return null;
  } else if (!question.answer) {
    return null;
  }

  return question;
}

// 多步题里的一个得分点
function sanitizeStep(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const ask = String(raw.ask ?? '').trim();
  if (!ask) return null;

  const kind = ['numeric', 'formula', 'accept', 'choice'].includes(raw.kind) ? raw.kind : 'numeric';
  const step = { ask, kind, points: Math.max(0, Number(raw.points) || 0) };
  if (Number(raw.tolerance) > 0) step.tolerance = Number(raw.tolerance);

  if (kind === 'accept') {
    step.accept = (Array.isArray(raw.accept) ? raw.accept : [])
      .map((item) => String(item ?? '').trim())
      .filter(Boolean);
    if (!step.accept.length) return null;
  } else if (kind === 'choice') {
    step.choices = (Array.isArray(raw.choices) ? raw.choices : [])
      .map((item) => String(item ?? '').trim())
      .filter(Boolean);
    const index = Number(raw.answerIndex);
    step.answerIndex = Number.isInteger(index) && index >= 0 && index < step.choices.length ? index : -1;
    if (step.choices.length < 2 || step.answerIndex < 0) return null;
  } else {
    step.answer = String(raw.answer ?? '').trim();
    if (!step.answer) return null;
    step.unit = String(raw.unit ?? '').trim();
  }

  return step;
}

// ---- 目标驱动题的字段 ------------------------------------------------------

const SYMBOL_RE = /^[A-Za-z][A-Za-z0-9_]*$/;

function sanitizeGiven(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const out = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const symbol = String(item.symbol ?? '').trim();
    if (!SYMBOL_RE.test(symbol) || seen.has(symbol)) continue;
    const value = Number(item.value);
    if (!Number.isFinite(value)) continue;
    seen.add(symbol);
    out.push({
      symbol,
      label: String(item.label ?? '').trim(),
      value: String(value),
      unit: String(item.unit ?? '').trim(),
    });
  }

  return out;
}

function sanitizeLocations(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const out = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id ?? '').trim();
    const name = String(item.name ?? '').trim();
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name });
  }

  return out;
}

function sanitizeTargets(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const out = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const tool = String(item.tool ?? '').trim();
    const location = String(item.location ?? '').trim();
    // 符号可以不写：系统按「工具 + 构件」自动生成（轴力 + 1 → F_N1）
    const symbol = String(item.symbol ?? '').trim() || deriveSymbol(tool, location);
    const formula = String(item.formula ?? '').trim();
    const unit = String(item.unit ?? '').trim();
    if (!tool || !location || !SYMBOL_RE.test(symbol) || !formula || seen.has(symbol)) continue;
    try {
      parse(formula);
    } catch {
      continue;
    }

    seen.add(symbol);
    out.push({
      id: `${tool}:${location}`,
      tool,
      location,
      symbol,
      formula,
      unit,
      points: {
        formula: Math.max(0, Number(item.points?.formula) || 0),
        value: Math.max(0, Number(item.points?.value) || 0),
      },
    });
  }

  return out;
}

function sanitizeEquationTypes(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id ?? '').trim();
    const name = String(item.name ?? '').trim();
    if (!id || !name) continue;
    out.push({ id, name, location: item.location === 'point' ? 'point' : 'none' });
  }
  return out;
}

function sanitizeUnknowns(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const symbol = String(item.symbol ?? '').trim();
    const value = Number(item.value);
    if (!SYMBOL_RE.test(symbol) || !Number.isFinite(value) || seen.has(symbol)) continue;
    seen.add(symbol);
    out.push({
      symbol,
      label: String(item.label ?? '').trim(),
      value: String(value),
      unit: String(item.unit ?? '').trim(),
      points: Math.max(0, Number(item.points) || 0),
    });
  }
  return out;
}

function sanitizeEquations(raw, unknowns) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const type = String(item.type ?? '').trim();
    const location = String(item.location ?? 'none').trim() || 'none';
    const formula = String(item.formula ?? '').trim();
    if (!type || !formula) continue;
    try {
      parse(formula);
    } catch {
      continue;
    }
    out.push({
      type,
      location,
      label: String(item.label ?? '').trim() || type,
      formula,
      points: Math.max(0, Number(item.points) || 0),
    });
  }
  // 至少得和某个未知量有关，否则这条方程没意义
  return out.filter((equation) => {
    const text = equation.formula;
    return unknowns.some((unknown) => text.includes(unknown.symbol));
  });
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw);
    const questions = (Array.isArray(parsed?.questions) ? parsed.questions : [])
      .map(sanitizeQuestion)
      .filter(Boolean);
    const records = (Array.isArray(parsed?.records) ? parsed.records : [])
      .filter((record) => record && typeof record.questionId === 'string')
      .slice(-MAX_RECORDS);
    const bankIds = (Array.isArray(parsed?.bankIds) ? parsed.bankIds : []).filter(
      (id) => typeof id === 'string',
    );
    return { version: 1, questions, records, bankIds };
  } catch (error) {
    console.warn('读取本地题库失败，先给你一个空题库：', error);
    return emptyState();
  }
}

export function saveState(state) {
  try {
    if (state.records.length > MAX_RECORDS) state.records = state.records.slice(-MAX_RECORDS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (error) {
    console.warn('保存失败（可能是浏览器隐私模式或空间满了）：', error);
    return false;
  }
}

// 题库文件（data/questions.json + data/local/questions.json）和本地新增合并。
// 规则：
//   · 文件里的题按 id 覆盖同 id 的本地副本（题库文件是唯一来源）；
//   · 上次在 bankIds 里、这次文件里没有的题，视为已从文件删除，丢掉本地副本；
//   · 本地新增（不在 bankIds 里）保留。
export function mergeBank(local, fileQuestions) {
  const bank = new Map();
  for (const question of fileQuestions ?? []) bank.set(question.id, question);
  const bankIds = [...bank.keys()];
  const previousBankIds = new Set(Array.isArray(local?.bankIds) ? local.bankIds : []);
  const questions = [...bank.values()];

  for (const question of local?.questions ?? []) {
    if (bank.has(question.id)) continue;
    if (previousBankIds.has(question.id)) continue;
    questions.push(question);
  }

  return { ...local, version: 1, questions, bankIds };
}

// 启动时加载题库文件。文件不存在 / 离线 / GitHub Pages 上没有 data/local 都正常，
// 失败就退回 localStorage。
export async function loadBank() {
  const local = loadState();
  const fileQuestions = [];
  let loadedFile = false;

  for (const url of ['data/questions.json', 'data/local/questions.json']) {
    try {
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) continue;
      const data = await response.json();
      const list = Array.isArray(data) ? data : data?.questions;
      if (!Array.isArray(list)) continue;
      loadedFile = true;
      for (const item of list) {
        const clean = sanitizeQuestion(item);
        if (clean) fileQuestions.push(clean);
      }
    } catch {
      // 文件不存在（比如公开仓库没有 data/local）或离线：忽略
    }
  }

  if (!loadedFile) return local;

  const merged = mergeBank(local, fileQuestions);
  saveState(merged);
  return merged;
}

export function addQuestion(state, question) {
  const clean = sanitizeQuestion(question);
  if (!clean) return null;
  state.questions.push(clean);
  return clean;
}

export function removeQuestion(state, id) {
  const before = state.questions.length;
  state.questions = state.questions.filter((question) => question.id !== id);
  state.records = state.records.filter((record) => record.questionId !== id);
  return state.questions.length !== before;
}

export function addRecord(state, record) {
  state.records.push({
    questionId: record.questionId,
    at: record.at ?? Date.now(),
    verdict: record.verdict ?? 'unknown',
    userText: String(record.userText ?? '').slice(0, 300),
  });
  if (state.records.length > MAX_RECORDS) state.records = state.records.slice(-MAX_RECORDS);
}

export function exportJson(state) {
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      questions: state.questions.map(({ createdAt, ...rest }) => rest),
    },
    null,
    2,
  );
}

// 导入支持稳定 id：带 id 且本地已有 → 覆盖；没有 id → 生成新 id。
// 这样从题库文件导出的 JSON 再导入不会产生重复题，记录也能继续对上。
export function importJson(state, text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`不是合法的 JSON：${error.message}`);
  }
  const list = Array.isArray(parsed) ? parsed : parsed?.questions;
  if (!Array.isArray(list)) throw new Error('文件里找不到 questions 数组');

  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const item of list) {
    const rawId = typeof item?.id === 'string' ? item.id.trim() : '';
    const clean = sanitizeQuestion({ ...item, id: rawId || undefined });
    if (!clean) {
      skipped += 1;
      continue;
    }

    if (rawId) {
      const index = state.questions.findIndex((question) => question.id === rawId);
      if (index >= 0) {
        state.questions[index] = clean;
        updated += 1;
        continue;
      }
    } else {
      clean.id = makeId();
    }

    state.questions.push(clean);
    added += 1;
  }

  return { added, updated, skipped };
}

export function statsFor(state) {
  const byId = new Map(state.questions.map((question) => [question.id, question]));
  const records = state.records.filter((record) => byId.has(record.questionId));

  const subjects = new Map();
  for (const question of state.questions) {
    const entry = subjects.get(question.subject) ?? {
      subject: question.subject,
      questions: 0,
      answered: 0,
      correct: 0,
    };
    entry.questions += 1;
    subjects.set(question.subject, entry);
  }
  for (const record of records) {
    const question = byId.get(record.questionId);
    const entry = subjects.get(question.subject);
    entry.answered += 1;
    if (record.verdict === 'correct') entry.correct += 1;
  }

  const answered = records.length;
  const correct = records.filter((record) => record.verdict === 'correct').length;
  const wrongIds = new Set(
    records.filter((record) => record.verdict === 'wrong').map((record) => record.questionId),
  );

  return {
    questions: state.questions.length,
    answered,
    correct,
    accuracy: answered ? correct / answered : 0,
    wrongQuestions: [...wrongIds].map((id) => byId.get(id)).filter(Boolean),
    subjects: [...subjects.values()].sort((a, b) => b.questions - a.questions),
    recent: records
      .slice(-12)
      .reverse()
      .map((record) => ({ ...record, question: byId.get(record.questionId) })),
  };
}
