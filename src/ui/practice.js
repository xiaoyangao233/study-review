// ---------------------------------------------------------------------------
// 练习页：出题 → 输入答案 → 判题 → 看结果 → 下一题。
//
// 状态都放在模块级的 session 对象里，所以切到题库页再切回来，
// 当前做到第几题、输入了什么，都还在。
// ---------------------------------------------------------------------------
import { h, mathNode, badge, parseSymbols, renderMath, toast } from './dom.js';
import { judgeQuestion } from '../core/judge.js';
import {
  judgeTargetStep,
  judgeSystem,
  givenEnv,
  studentValueSI,
  splitEquation,
  equationToExpression,
  DIAGNOSIS_TEXT,
} from '../core/target.js';
import { TOOL_GROUPS, TOOLS, deriveSymbol } from '../core/tools.js';
import { parse } from '../core/parser.js';
import { symbolsOf } from '../core/ast.js';
import { tex } from '../core/latex.js';
import { stripEquation } from '../core/text.js';
import { addQuestion, addRecord } from '../store.js';
import { SAMPLE_QUESTIONS } from '../sample.js';

const session = {
  subject: '',
  chapter: '',
  wrongOnly: false,
  signature: '',
  queue: [],
  index: 0,
  input: '',
  picked: -1,
  multiAnswers: [],
  targetTool: '',
  targetLocation: '',
  targetFormula: '',
  targetValue: '',
  targetAttempts: [],
  targetPending: [],
  targetGraded: false,
  targetShowDiagnosis: false,
  targetRecorded: false,
  questionMode: '',
  systemRows: [],
  systemDraftType: '',
  systemDraftLocation: '',
  systemDraftFormula: '',
  systemDeclared: [],
  systemDeclaredInit: false,
  systemValues: {},
  systemGraded: false,
  systemResult: null,
  systemRecorded: false,
  result: null,
  revealed: false,
  answered: 0,
  correct: 0,
  finished: false,
};

// ---- 队列维护 --------------------------------------------------------------

function wrongIdSet(state) {
  return new Set(
    state.records.filter((record) => record.verdict === 'wrong').map((record) => record.questionId),
  );
}

function basePool(state) {
  return state.questions.filter(
    (question) =>
      (!session.subject || question.subject === session.subject) &&
      (!session.chapter || question.chapter === session.chapter),
  );
}

function resetQuestionState() {
  session.input = '';
  session.picked = -1;
  session.multiAnswers = [];
  session.targetFormula = '';
  session.targetValue = '';
  session.targetAttempts = [];
  session.targetPending = [];
  session.targetGraded = false;
  session.targetLocation = '';
  session.targetRecorded = false;
  session.questionMode = '';
  session.systemRows = [];
  session.systemDraftFormula = '';
  session.systemDeclared = [];
  session.systemDeclaredInit = false;
  session.systemValues = {};
  session.systemGraded = false;
  session.systemResult = null;
  session.systemRecorded = false;
  session.result = null;
  session.revealed = false;
}

function rebuildQueue(state) {
  let pool = basePool(state);
  if (session.wrongOnly) {
    const wrongIds = wrongIdSet(state);
    pool = pool.filter((question) => wrongIds.has(question.id));
  }
  session.queue = pool.map((question) => question.id);
  session.index = 0;
  session.finished = false;
  session.answered = 0;
  session.correct = 0;
  resetQuestionState();
}

// 科目/章节变了、题库变了，就重建队列；只是答了一题，不能重建。
function ensureSession(state) {
  const signature = [
    session.subject,
    session.chapter,
    state.questions.length,
    basePool(state)
      .map((question) => question.id)
      .join(','),
  ].join('|');

  if (signature !== session.signature) {
    session.signature = signature;
    rebuildQueue(state);
  }
}

function currentQuestion(state) {
  const id = session.queue[session.index];
  const question = state.questions.find((item) => item.id === id);
  if (!question) {
    rebuildQueue(state);
    return currentQuestion(state);
  }
  return question;
}

// ---- 动作 -----------------------------------------------------------------

function submit(ctx) {
  if (session.revealed) return;
  const question = currentQuestion(ctx.state);
  const userValue =
    question.type === 'choice'
      ? session.picked
      : question.type === 'multi'
        ? session.multiAnswers
        : session.input;

  const result = judgeQuestion(question, userValue);
  const nothingFilled =
    result.kind === 'empty' || (question.type === 'multi' && result.verdict === 'unknown');
  if (nothingFilled) {
    toast(question.type === 'choice' ? '先选一个选项吧' : '先填几个得分点吧', 'warn');
    return;
  }

  session.result = result;
  session.revealed = true;
  session.answered += 1;
  if (result.verdict === 'correct') session.correct += 1;

  addRecord(ctx.state, {
    questionId: question.id,
    verdict: result.verdict,
    userText: question.type === 'multi' ? session.multiAnswers.join(' | ') : result.userText,
    at: Date.now(),
  });
  ctx.save();
  ctx.render();
}

function next(ctx) {
  const question = currentQuestion(ctx.state);
  const { stepMode, systemMode } = availableModes(question);
  if (!stepMode && !systemMode && !session.revealed) return;
  session.index += 1;
  resetQuestionState();
  if (session.index >= session.queue.length) session.finished = true;
  ctx.render();
}

function reveal(ctx) {
  session.revealed = true;
  session.result = null;
  ctx.render();
}

function retryCurrent(ctx) {
  resetQuestionState();
  ctx.render();
}

function shuffle(ctx) {
  for (let i = session.queue.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [session.queue[i], session.queue[j]] = [session.queue[j], session.queue[i]];
  }
  session.index = 0;
  session.finished = false;
  session.answered = 0;
  session.correct = 0;
  resetQuestionState();
  ctx.render();
}

function insertSymbol(name) {
  // querySelector 的返回类型是 Element，这里用 JSDoc 断言成 input，
  // 这样 jsconfig 里的 checkJs 就不会报 “selectionStart 不存在”。
  const input = /** @type {HTMLInputElement | null} */ (document.querySelector('.answer-input'));
  if (!input) return;
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? start;
  const nextValue = input.value.slice(0, start) + name + input.value.slice(end);
  input.value = nextValue;
  session.input = nextValue;
  input.focus();
  input.setSelectionRange(start + name.length, start + name.length);
  input.dispatchEvent(new Event('input'));
}

export function startWrongOnly(ctx) {
  session.subject = '';
  session.chapter = '';
  session.wrongOnly = true;
  session.signature = '';
  ctx.go('practice');
}

// ---- 渲染 -----------------------------------------------------------------

export function renderPractice(root, ctx) {
  const { state } = ctx;
  root.textContent = '';

  if (state.questions.length === 0) {
    root.append(emptyBankPanel(ctx));
    return;
  }

  ensureSession(state);
  root.append(filterBar(ctx));

  if (session.queue.length === 0) {
    root.append(noMatchPanel(ctx));
    return;
  }
  if (session.finished) {
    root.append(finishPanel(ctx));
    return;
  }

  root.append(progressBar());
  root.append(questionCard(ctx));
  if (session.revealed) root.append(resultCard(ctx));
}

function filterBar(ctx) {
  const { state } = ctx;
  const subjects = [...new Set(state.questions.map((question) => question.subject))];
  const chapters = [
    ...new Set(
      state.questions
        .filter((question) => !session.subject || question.subject === session.subject)
        .map((question) => question.chapter)
        .filter(Boolean),
    ),
  ];
  const wrongCount = wrongIdSet(state).size;

  const subjectSelect = h(
    'select',
    {
      class: 'select',
      onChange: (event) => {
        session.subject = event.target.value;
        session.chapter = '';
        ctx.render();
      },
    },
    h('option', { value: '' }, '全部科目'),
    ...subjects.map((subject) =>
      h('option', { value: subject, selected: subject === session.subject }, subject),
    ),
  );

  const chapterSelect = h(
    'select',
    {
      class: 'select',
      onChange: (event) => {
        session.chapter = event.target.value;
        ctx.render();
      },
    },
    h('option', { value: '' }, '全部章节'),
    ...chapters.map((chapter) =>
      h('option', { value: chapter, selected: chapter === session.chapter }, chapter),
    ),
  );

  const wrongOnly = h(
    'label',
    { class: 'check' },
    h('input', {
      type: 'checkbox',
      checked: session.wrongOnly,
      onChange: (event) => {
        session.wrongOnly = event.target.checked;
        ctx.render();
      },
    }),
    `只练错题（${wrongCount}）`,
  );

  return h(
    'section',
    { class: 'panel toolbar' },
    h('div', { class: 'toolbar-group' }, subjectSelect, chapterSelect, wrongOnly),
    h(
      'div',
      { class: 'toolbar-group' },
      h('button', { class: 'btn btn-ghost', onClick: () => shuffle(ctx) }, '打乱顺序'),
      h(
        'button',
        {
          class: 'btn btn-ghost',
          onClick: () => {
            rebuildQueue(state);
            ctx.render();
          },
        },
        '重新开始',
      ),
    ),
  );
}

function progressBar() {
  return h(
    'div',
    { class: 'progress-line' },
    h('span', {}, `第 ${session.index + 1} / ${session.queue.length} 题`),
    h('span', { class: 'progress-stats' }, `本轮：${session.correct} 对 / ${session.answered} 答`),
  );
}

function questionCard(ctx) {
  const question = currentQuestion(ctx.state);
  const card = h('section', { class: 'card question' });

  const chips = h('div', { class: 'chips' }, h('span', { class: 'chip' }, question.subject));
  if (question.chapter) chips.append(h('span', { class: 'chip' }, question.chapter));
  if (question.kp) chips.append(h('span', { class: 'chip chip-accent' }, question.kp));
  card.append(chips);

  card.append(h('h2', { class: 'question-title' }, question.prompt));

  if (question.image) {
    card.append(
      h('img', {
        class: 'question-image',
        src: question.image,
        alt: '题目配图',
        // 截图没提交到仓库时，图片会 404；静默隐藏，不显示破图
        onError: (event) => {
          event.target.style.display = 'none';
        },
      }),
    );
  }

  const { stepMode, systemMode } = availableModes(question);
  const mode = currentMode(question);
  if (stepMode && systemMode) card.append(modeSwitch(ctx, question, mode));

  if (question.type !== 'choice' && question.type !== 'multi' && question.lhs) {
    card.append(
      h(
        'div',
        { class: 'formula-banner' },
        mathNode(question.lhs),
        h('span', { class: 'formula-eq' }, '='),
        h('span', { class: 'formula-blank' }, '?'),
      ),
    );
  }

  if (question.type === 'choice')
    card.append(choiceList(question, { disabled: session.revealed, review: null }));
  else if (question.type === 'multi') card.append(multiStepList(ctx, question));
  else if (mode === 'system' && systemMode) card.append(systemArea(ctx, question));
  else if (mode === 'step' && stepMode) card.append(targetArea(ctx, question));
  else card.append(answerArea(ctx, question));

  card.append(actionBar(ctx));
  return card;
}

function availableModes(question) {
  return {
    stepMode: (question.targets?.length ?? 0) > 0,
    systemMode: (question.equations?.length ?? 0) > 0,
  };
}

function currentMode(question) {
  const { stepMode, systemMode } = availableModes(question);
  if (!stepMode) return 'system';
  if (!systemMode) return 'step';
  return session.questionMode === 'system' ? 'system' : 'step';
}

function modeSwitch(ctx, question, mode) {
  const { stepMode, systemMode } = availableModes(question);
  const wrap = h('div', { class: 'mode-switch' });
  if (stepMode) {
    wrap.append(
      h(
        'button',
        {
          class: `mode-btn${mode === 'step' ? ' active' : ''}`,
          onClick: () => {
            session.questionMode = 'step';
            ctx.render();
          },
        },
        '单步',
      ),
    );
  }
  if (systemMode) {
    wrap.append(
      h(
        'button',
        {
          class: `mode-btn${mode === 'system' ? ' active' : ''}`,
          onClick: () => {
            session.questionMode = 'system';
            ctx.render();
          },
        },
        '方程组',
      ),
    );
  }
  return wrap;
}

function answerArea(ctx, question) {
  const wrap = h('div', { class: 'answer-area' });
  const symbols = parseSymbols(question.symbols);

  if (symbols.length) {
    const help = h('div', { class: 'symbol-help' }, h('span', { class: 'symbol-help-label' }, '符号'));
    for (const symbol of symbols) {
      help.append(
        h(
          'button',
          {
            class: 'symbol-chip',
            type: 'button',
            title: symbol.desc ? `${symbol.name}：${symbol.desc}` : symbol.name,
            onClick: () => insertSymbol(symbol.name),
          },
          mathNode(symbol.name),
          symbol.desc ? h('em', {}, symbol.desc) : null,
        ),
      );
    }
    wrap.append(help);
  }

  const preview = h('div', { class: 'preview' });

  const updatePreview = () => {
    preview.textContent = '';
    const value = stripEquation(session.input);
    if (!value) {
      preview.append(h('span', { class: 'muted' }, '输入时这里会同步显示排版效果'));
      return;
    }
    try {
      renderMath(preview, tex(parse(value)), true);
    } catch (error) {
      preview.append(h('span', { class: 'preview-error' }, error.message));
    }
  };

  const input = h('input', {
    class: 'answer-input',
    type: 'text',
    value: session.input,
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: question.type === 'numeric' ? '填一个数，比如 18' : '比如 N/A、M*y/I_z、2*pi*r',
    disabled: session.revealed,
    onInput: (event) => {
      session.input = event.target.value;
      updatePreview();
    },
    onKeydown: (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        submit(ctx);
      }
    },
  });

  wrap.append(input, preview);
  updatePreview();

  wrap.append(
    h(
      'p',
      { class: 'answer-tip' },
      question.type === 'numeric'
        ? '直接填数字；* 是乘号，^ 是乘方，sqrt(2) 是根号 2。'
        : '乘号写 * 或直接连写（My），除号 /，乘方 ^，根号 sqrt(...)；σ、ε 这些希腊字母直接写也行。',
    ),
  );

  return wrap;
}

// ---- 多步题 ---------------------------------------------------------------

function stepPlaceholder(step) {
  if (step.kind === 'accept') return '例如 80×6';
  if (step.kind === 'formula') return '填表达式，例如 N/A';
  if (step.unit) return `填数值，例如 300 ${step.unit}`;
  return '填一个数';
}

function stepExpectedText(step) {
  if (step.kind === 'accept') return step.accept.join(' / ');
  if (step.kind === 'choice') return step.choices?.[step.answerIndex] ?? '';
  return `${step.answer}${step.unit ? ` ${step.unit}` : ''}`;
}

function multiStepList(ctx, question) {
  const wrap = h('div', { class: 'steps' });

  question.steps.forEach((step, index) => {
    const input = h('input', {
      class: 'answer-input step-input',
      type: 'text',
      value: session.multiAnswers[index] ?? '',
      autocomplete: 'off',
      spellcheck: 'false',
      disabled: session.revealed,
      placeholder: stepPlaceholder(step),
      onInput: (event) => {
        session.multiAnswers[index] = event.target.value;
      },
      onKeydown: (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          submit(ctx);
        }
      },
    });

    wrap.append(
      h(
        'div',
        { class: 'step-row' },
        h('span', { class: 'step-no' }, String(index + 1)),
        h(
          'div',
          { class: 'step-body' },
          h('div', { class: 'step-ask' }, step.ask, h('span', { class: 'step-points' }, `${step.points} 分`)),
          input,
          step.unit ? h('div', { class: 'step-hint' }, `只填数字就行，默认单位 ${step.unit}`) : null,
        ),
      ),
    );
  });

  return wrap;
}

function multiTable(question, result) {
  const table = h(
    'table',
    { class: 'steps-table' },
    h(
      'thead',
      {},
      h(
        'tr',
        {},
        h('th', {}, '#'),
        h('th', {}, '得分点'),
        h('th', {}, '你的答案'),
        h('th', {}, '参考答案'),
        h('th', {}, '结果'),
      ),
    ),
  );

  const body = h('tbody');
  question.steps.forEach((step, index) => {
    const item = result?.steps?.[index];
    const verdict = item?.result?.verdict;
    const mark =
      verdict === 'correct'
        ? h('span', { class: 'ok' }, '✓')
        : verdict === 'wrong'
          ? h('span', { class: 'bad' }, '✗')
          : h('span', { class: 'muted' }, '—');

    body.append(
      h(
        'tr',
        {},
        h('td', {}, String(index + 1)),
        h('td', {}, step.ask, h('span', { class: 'step-points' }, `${step.points} 分`)),
        h('td', { class: 'mono' }, item?.userText || '（空）'),
        h('td', { class: 'mono' }, stepExpectedText(step)),
        h(
          'td',
          {},
          mark,
          item?.result?.reason ? h('div', { class: 'step-reason' }, item.result.reason) : null,
        ),
      ),
    );
  });

  table.append(body);
  return table;
}

function solutionBlock(question) {
  if (!question.solution?.length) return null;
  return h(
    'details',
    { class: 'solution' },
    h('summary', {}, '展开标准解法'),
    ...question.solution.map((line) => h('p', {}, line)),
  );
}

function multiResultCard(question, result) {
  const card = h('section', {
    class: `card result ${result ? `result-${result.verdict}` : 'result-revealed'}`,
  });

  if (!result) {
    card.append(h('div', { class: 'result-head' }, h('span', { class: 'badge badge-unknown' }, '已看答案')));
    card.append(multiTable(question, null));
    card.append(solutionBlock(question));
    return card;
  }

  card.append(
    h(
      'div',
      { class: 'result-head' },
      badge(result.verdict),
      h('p', { class: 'result-reason' }, result.reason),
    ),
  );
  card.append(multiTable(question, result));
  if (result.verdict !== 'correct') card.append(solutionBlock(question));
  return card;
}

function choiceList(question, { disabled, review }) {
  const list = h('div', { class: 'choices' });
  const letters = 'ABCDEFGHIJ';

  question.choices.forEach((choice, index) => {
    const classes = ['choice'];
    if (!disabled && session.picked === index) classes.push('checked');

    let mark = null;
    if (review) {
      if (index === review.answerIndex) {
        classes.push('is-answer');
        mark = h('span', { class: 'choice-mark' }, '正确答案');
      } else if (index === review.pickedIndex) {
        classes.push('is-picked');
        mark = h('span', { class: 'choice-mark' }, '你的选择');
      }
    }

    list.append(
      h(
        'label',
        { class: classes.join(' ') },
        h('input', {
          type: 'radio',
          name: 'choice',
          value: String(index),
          checked: session.picked === index,
          disabled,
          onChange: () => {
            session.picked = index;
            const target = document.querySelector('.card.question');
            if (target) {
              // 只重画选项的高亮，不整页重绘，光标不会跳
              target.querySelectorAll('.choice').forEach((node) => node.classList.remove('checked'));
            }
            const label = list.children[index];
            if (label) label.classList.add('checked');
          },
        }),
        h('span', { class: 'choice-letter' }, letters[index]),
        h('span', { class: 'choice-text' }, mathNode(choice)),
        mark,
      ),
    );
  });

  return list;
}

function actionBar(ctx) {
  const bar = h('div', { class: 'actions' });
  const question = currentQuestion(ctx.state);
  const { stepMode, systemMode } = availableModes(question);
  const mode = currentMode(question);

  if (mode === 'step' && stepMode) {
    bar.append(
      h('button', { class: 'btn btn-primary', onClick: () => finishTarget(ctx, question) }, '下一题'),
    );
    return bar;
  }
  if (mode === 'system' && systemMode) {
    if (session.systemGraded) {
      bar.append(
        h('button', { class: 'btn btn-primary', onClick: () => finishSystem(ctx, question) }, '下一题'),
      );
    }
    return bar;
  }

  if (!session.revealed) {
    bar.append(h('button', { class: 'btn btn-primary', onClick: () => submit(ctx) }, '提交（Enter）'));
    bar.append(h('button', { class: 'btn btn-ghost', onClick: () => reveal(ctx) }, '看答案'));
    return bar;
  }

  bar.append(h('button', { class: 'btn btn-primary', onClick: () => next(ctx) }, '下一题'));
  bar.append(h('button', { class: 'btn btn-ghost', onClick: () => retryCurrent(ctx) }, '重做本题'));
  return bar;
}

// ---- 目标驱动（工具 + 位置）-------------------------------------------------

function toolName(id) {
  return TOOLS.find((tool) => tool.id === id)?.name ?? id;
}

function locationName(question, id) {
  return question.locations.find((loc) => loc.id === id)?.name ?? id;
}

function targetTotalPoints(question) {
  return question.targets.reduce(
    (sum, target) => sum + (Number(target.points?.formula) || 0) + (Number(target.points?.value) || 0),
    0,
  );
}

function targetScore() {
  // 同一个得分点重复提交，只取最高分，避免刷分
  const best = new Map();
  for (const attempt of session.targetAttempts) {
    if (!attempt.target) continue;
    const points = attempt.result?.points ?? 0;
    const key = attempt.target.symbol;
    best.set(key, Math.max(best.get(key) ?? 0, points));
  }
  return [...best.values()].reduce((sum, value) => sum + value, 0);
}

function availableSymbols(question) {
  const map = new Map();
  for (const item of question.given) {
    map.set(item.symbol, { symbol: item.symbol, label: item.label, kind: 'given' });
  }
  const entries = session.targetGraded ? session.targetAttempts : session.targetPending;
  for (const entry of entries) {
    if (!entry.target) continue;
    map.set(entry.target.symbol, {
      symbol: entry.target.symbol,
      label: `${toolName(entry.target.tool)} · ${locationName(question, entry.target.location)}`,
      kind: 'derived',
    });
  }
  return [...map.values()];
}

// 统一交卷：按提交顺序判，后面的步骤用前面学生自己填的值
function gradeTargetAll(ctx, question) {
  if (!session.targetPending.length) {
    toast('还没有填任何步骤', 'warn');
    return;
  }

  const env = givenEnv(question);
  const attempts = [];

  for (const pending of session.targetPending) {
    if (!pending.target) {
      attempts.push({ ...pending, unknown: true });
      continue;
    }
    const result = judgeTargetStep({
      question,
      target: pending.target,
      studentFormula: pending.formula,
      studentValue: pending.value,
      studentEnv: env,
    });
    attempts.push({ ...pending, result });
    if (Number.isFinite(result.actualSI)) env[pending.target.symbol] = result.actualSI;
  }

  session.targetAttempts = attempts;
  session.targetPending = [];
  session.targetGraded = true;
  ctx.render();
}

function insertIntoFormula(input, symbol) {
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? start;
  const next = input.value.slice(0, start) + symbol + input.value.slice(end);
  input.value = next;
  session.targetFormula = next;
  input.focus();
  input.setSelectionRange(start + symbol.length, start + symbol.length);
}

// 把 "F_A = q*l/2" 排版成公式；解析不了就原样显示
function mathEquationNode(text) {
  const raw = String(text ?? '').trim();
  const wrap = h('span', { class: 'math-equation' });
  if (!raw) {
    wrap.textContent = '（空）';
    return wrap;
  }
  // 用 splitEquation 而不是 indexOf('=')：全角 ＝ 也要能拆开排版
  const { lhs, rhs } = splitEquation(raw);
  if (!lhs) {
    wrap.append(mathNode(rhs));
    return wrap;
  }
  wrap.append(
    mathNode(lhs),
    h('span', { class: 'eq-sign' }, '='),
    mathNode(rhs),
  );
  return wrap;
}

function submitTargetStep(ctx, question) {
  const tool = session.targetTool;
  const location = session.targetLocation || question.locations[0]?.id || '';
  const formula = session.targetFormula.trim();
  const value = session.targetValue.trim();

  if (!formula && !value) {
    toast('先写公式、再填数值', 'warn');
    return;
  }

  const target = question.targets.find((item) => item.id === `${tool}:${location}`);
  const parsed = target ? studentValueSI(value, target.unit) : null;

  // 只入队，不判分；等交卷时统一判
  session.targetPending.push({
    tool,
    location,
    formula,
    value,
    target,
    symbol: target?.symbol ?? deriveSymbol(tool, location),
    si: parsed?.ok ? parsed.si : Number.NaN,
  });

  session.targetFormula = '';
  session.targetValue = '';
  ctx.render();
}

function finishTarget(ctx, question) {
  if (session.targetGraded && !session.targetRecorded && session.targetAttempts.length) {
    const score = targetScore();
    const total = targetTotalPoints(question);
    const verdict = total > 0 && score >= total ? 'correct' : score > 0 ? 'partial' : 'wrong';
    addRecord(ctx.state, {
      questionId: question.id,
      verdict,
      userText: `${session.targetAttempts.length} 步 / ${score} 分`,
      at: Date.now(),
    });
    session.targetRecorded = true;
    ctx.save();
  }
  next(ctx);
}

function targetArea(ctx, question) {
  if (!session.targetLocation) session.targetLocation = question.locations[0]?.id ?? '';
  if (!session.targetTool) session.targetTool = TOOL_GROUPS[0]?.tools?.[0]?.id ?? 'axialForce';

  // 符号以题目为准：同一个「工具 + 位置」可能对应 A_1，也可能是 A_11。
  // deriveSymbol 只在题目没列这个工具时兜底。
  const activeTarget = question.targets.find(
    (item) => item.id === `${session.targetTool}:${session.targetLocation}`,
  );
  const activeSymbol = activeTarget?.symbol ?? deriveSymbol(session.targetTool, session.targetLocation);

  const wrap = h('div', { class: 'target-area' });

  const toolSelect = h(
    'select',
    {
      class: 'select',
      disabled: session.targetGraded,
      onChange: (event) => {
        session.targetTool = event.target.value;
        ctx.render();
      },
    },
    ...TOOL_GROUPS.map((group) =>
      h(
        'optgroup',
        { label: group.name },
        ...group.tools.map((tool) =>
          h('option', { value: tool.id, selected: tool.id === session.targetTool }, tool.name),
        ),
      ),
    ),
  );

  const locationSelect = h(
    'select',
    {
      class: 'select',
      disabled: session.targetGraded,
      onChange: (event) => {
        session.targetLocation = event.target.value;
        ctx.render();
      },
    },
    ...question.locations.map((loc) =>
      h('option', { value: loc.id, selected: loc.id === session.targetLocation }, loc.name),
    ),
  );

  wrap.append(
    h(
      'div',
      { class: 'target-palette' },
      h('span', { class: 'target-palette-label' }, '这一步求'),
      toolSelect,
      h('span', { class: 'target-palette-label' }, '在'),
      locationSelect,
      h(
        'span',
        { class: 'target-symbol-note' },
        `符号 ${activeSymbol}`,
      ),
    ),
  );

  const preview = h('div', { class: 'preview preview-small target-preview' });
  const updatePreview = () => {
    preview.textContent = '';
    const raw = session.targetFormula.trim();
    if (!raw) {
      preview.append(h('span', { class: 'muted' }, '提交前这里会显示排版效果'));
      return;
    }
    try {
      const { lhs, rhs } = splitEquation(raw);
      if (!lhs) {
        renderMath(preview, tex(parse(rhs)), false);
      } else {
        renderMath(preview, `${tex(parse(lhs))} = ${tex(parse(rhs))}`, false);
      }
    } catch (error) {
      preview.append(h('span', { class: 'preview-error' }, error.message));
    }
  };

  const formulaInput = h('input', {
    class: 'answer-input target-formula',
    type: 'text',
    value: session.targetFormula,
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: `完整等式，例如 ${activeSymbol} = q*l/2`,
    disabled: session.targetGraded,
    onInput: (event) => {
      session.targetFormula = event.target.value;
      updatePreview();
    },
    onKeydown: (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        submitTargetStep(ctx, question);
      }
    },
  });

  const valueInput = h('input', {
    class: 'answer-input target-value',
    type: 'text',
    value: session.targetValue,
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: '数值 + 单位，例如 300 kN',
    disabled: session.targetGraded,
    onInput: (event) => {
      session.targetValue = event.target.value;
    },
    onKeydown: (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        submitTargetStep(ctx, question);
      }
    },
  });

  const symbolRow = h('div', { class: 'symbol-help' }, h('span', { class: 'symbol-help-label' }, '可用符号'));
  for (const item of availableSymbols(question)) {
    symbolRow.append(
      h(
        'button',
        {
          class: 'symbol-chip',
          type: 'button',
          title: item.label || item.symbol,
          onClick: () => insertIntoFormula(formulaInput, item.symbol),
        },
        mathNode(item.symbol),
        item.label ? h('em', {}, item.label) : null,
      ),
    );
  }

  wrap.append(
    symbolRow,
    h(
      'div',
      { class: 'target-inputs' },
      h('label', { class: 'target-field' }, h('span', { class: 'field-label' }, '公式'), formulaInput),
      h('label', { class: 'target-field' }, h('span', { class: 'field-label' }, '数值'), valueInput),
    ),
    preview,
    h(
      'p',
      { class: 'answer-tip' },
      `公式要写成 ${activeSymbol} = …… 的完整形式（等号左边是你求的量）。`,
    ),
    h(
      'div',
      { class: 'actions' },
      h(
        'button',
        {
          class: 'btn btn-primary',
          disabled: session.targetGraded,
          onClick: () => submitTargetStep(ctx, question),
        },
        '提交这一步',
      ),
      h(
        'button',
        {
          class: 'btn btn-ghost',
          disabled: session.targetGraded || !session.targetPending.length,
          onClick: () => gradeTargetAll(ctx, question),
        },
        '交卷判分',
      ),
      session.targetGraded
        ? h(
            'button',
            {
              class: 'btn btn-ghost',
              onClick: () => {
                session.targetAttempts = [];
                session.targetPending = [];
                session.targetGraded = false;
                session.targetRecorded = false;
                ctx.render();
              },
            },
            '重做本题',
          )
        : null,
      session.targetGraded
        ? h(
            'label',
            { class: 'check' },
            h('input', {
              type: 'checkbox',
              checked: session.targetShowDiagnosis,
              onChange: (event) => {
                session.targetShowDiagnosis = event.target.checked;
                ctx.render();
              },
            }),
            '显示诊断（练习模式）',
          )
        : null,
    ),
  );

  updatePreview();

  if (session.targetGraded && session.targetAttempts.length) {
    const list = h('div', { class: 'attempts' });
    session.targetAttempts.forEach((attempt, index) => {
      const earned = attempt.result?.points ?? 0;
      const max = attempt.target
        ? (Number(attempt.target.points?.formula) || 0) + (Number(attempt.target.points?.value) || 0)
        : 0;
      const tier = attempt.unknown
        ? 'unknown'
        : earned >= max && max > 0
          ? 'ok'
          : earned > 0
            ? 'partial'
            : 'bad';
      const title = `${toolName(attempt.tool)} · ${locationName(question, attempt.location)}`;
      let detail;
      if (attempt.unknown) detail = '这一步没有得分';
      else if (session.targetShowDiagnosis) {
        const { diagnosis, formulaReason, valueReason, priorMismatch } = attempt.result;
        if (diagnosis === 'formula' && formulaReason) detail = formulaReason;
        else if (diagnosis === 'value-format' && valueReason) detail = valueReason;
        else detail = DIAGNOSIS_TEXT[diagnosis] ?? '';
        if (attempt.result.numericEquivalent) detail += '公式用了等价写法，按数值判对。';
        if (priorMismatch) detail += '注意：这个数和你前面填的值对不上，前面某步可能算错了。';
      } else detail = `+${earned} 分`;

      list.append(
        h(
          'div',
          {
            class: `attempt-row attempt-${tier}`,
          },
          h('span', { class: 'attempt-no' }, String(index + 1)),
          h(
            'div',
            { class: 'attempt-body' },
            h('div', { class: 'attempt-title' }, title, attempt.target ? `（${attempt.target.symbol}）` : ''),
            h(
              'div',
              { class: 'attempt-input' },
              '公式：',
              mathEquationNode(attempt.formula),
              '　数值：',
              attempt.value || '（空）',
            ),
            h('div', { class: 'attempt-detail' }, detail),
          ),
          h('span', { class: 'attempt-score' }, String(earned)),
        ),
      );
    });
    wrap.append(list);
  } else if (session.targetPending.length) {
    const list = h('div', { class: 'attempts' });
    session.targetPending.forEach((pending, index) => {
      list.append(
        h(
          'div',
          { class: 'attempt-row attempt-pending' },
          h('span', { class: 'attempt-no' }, String(index + 1)),
          h(
            'div',
            { class: 'attempt-body' },
            h(
              'div',
              { class: 'attempt-title' },
              `${toolName(pending.tool)} · ${locationName(question, pending.location)}`,
              `（${pending.symbol}）`,
            ),
            h(
              'div',
              { class: 'attempt-input' },
              '公式：',
              mathEquationNode(pending.formula),
              '　数值：',
              pending.value || '（空）',
            ),
            h('div', { class: 'attempt-detail' }, '待判分（交卷后统一评）'),
          ),
          h(
            'button',
            {
              class: 'btn btn-ghost btn-danger',
              onClick: () => {
                session.targetPending.splice(index, 1);
                ctx.render();
              },
            },
            '删除',
          ),
        ),
      );
    });
    wrap.append(list);
  }

  wrap.append(
    h(
      'div',
      { class: 'target-footer' },
      session.targetGraded
        ? h('span', { class: 'target-score' }, `已得 ${targetScore()} 分`)
        : h('span', { class: 'target-score' }, `已填 ${session.targetPending.length} 步，交卷后一起判`),
      session.targetShowDiagnosis ? h('span', { class: 'muted' }, '诊断已开启') : null,
    ),
  );

  return wrap;
}

// ---- 方程组 ---------------------------------------------------------------

function equationTypeName(question, type) {
  return question.equationTypes.find((item) => item.id === type)?.name ?? type;
}

function pointName(question, id) {
  return question.points.find((item) => item.id === id)?.name ?? id;
}

function systemRowLabel(question, type, location) {
  const typeName = equationTypeName(question, type);
  if (!location || location === 'none') return typeName;
  return `${typeName}（对 ${pointName(question, location)}）`;
}

function addSystemEquation(ctx, question) {
  const type = session.systemDraftType || question.equationTypes[0]?.id || 'vertical';
  const typeDef = question.equationTypes.find((item) => item.id === type);
  const location = typeDef?.location === 'point' ? session.systemDraftLocation || 'none' : 'none';
  const formula = session.systemDraftFormula.trim();
  if (!formula) {
    toast('先把方程写出来', 'warn');
    return;
  }

  let symbols;
  try {
    symbols = [...symbolsOf(parse(equationToExpression(formula)))];
  } catch (error) {
    toast(`方程还看不懂：${error.message}`, 'warn');
    return;
  }

  const givenSymbols = new Set(question.given.map((item) => item.symbol));
  const foreign = symbols.filter(
    (symbol) => !givenSymbols.has(symbol) && !session.systemDeclared.includes(symbol),
  );
  if (foreign.length) {
    toast(`${foreign.join('、')} 没有声明为未知量，先去上面勾选`, 'warn');
    return;
  }
  if (!symbols.some((symbol) => session.systemDeclared.includes(symbol))) {
    toast('方程里没有你声明的未知量', 'warn');
    return;
  }

  session.systemRows.push({
    type,
    location,
    id: `${type}:${location}`,
    formula,
    label: systemRowLabel(question, type, location),
  });
  session.systemDraftFormula = '';
  ctx.render();
}

function submitSystem(ctx, question) {
  if (!session.systemDeclared.length) {
    toast('先在「先声明」里勾选要求哪些未知量', 'warn');
    return;
  }
  session.systemResult = judgeSystem(
    question,
    session.systemRows,
    session.systemValues,
    session.systemDeclared,
  );
  session.systemGraded = true;
  ctx.render();
}

function finishSystem(ctx, question) {
  if (!session.systemRecorded && session.systemResult) {
    addRecord(ctx.state, {
      questionId: question.id,
      verdict: session.systemResult.verdict,
      userText: `${session.systemRows.length} 个方程 / ${session.systemDeclared.length} 个未知量 / ${session.systemResult.score} 分`,
      at: Date.now(),
    });
    session.systemRecorded = true;
    ctx.save();
  }
  next(ctx);
}

function systemArea(ctx, question) {
  if (session.systemGraded) return systemResultBlock(ctx, question);

  if (!session.systemDeclaredInit) {
    session.systemDeclared = question.unknowns.map((item) => item.symbol);
    session.systemDeclaredInit = true;
  }

  const types = question.equationTypes.length
    ? question.equationTypes
    : [{ id: 'vertical', name: '竖向合力为零', location: 'none' }];

  if (!session.systemDraftType) session.systemDraftType = types[0].id;
  const currentType = types.find((item) => item.id === session.systemDraftType) ?? types[0];
  const showPoint = currentType.location === 'point';
  if (showPoint && !question.points.some((item) => item.id === session.systemDraftLocation)) {
    session.systemDraftLocation = question.points[0]?.id ?? 'none';
  }

  const wrap = h('div', { class: 'system-area' });
  wrap.append(h('div', { class: 'mode-note' }, '方程组：先声明要求哪些量，再列方程、填数值，最后交卷。'));

  const declareRow = h(
    'div',
    { class: 'symbol-help system-declare' },
    h('span', { class: 'symbol-help-label' }, '先声明：要求出'),
    ...question.unknowns.map((unknown) => {
      const on = session.systemDeclared.includes(unknown.symbol);
      return h(
        'button',
        {
          class: `symbol-chip${on ? ' on' : ''}`,
          type: 'button',
          title: on ? '点击取消声明' : '点击声明',
          onClick: () => {
            session.systemDeclared = on
              ? session.systemDeclared.filter((symbol) => symbol !== unknown.symbol)
              : [...session.systemDeclared, unknown.symbol];
            ctx.render();
          },
        },
        mathNode(unknown.symbol),
        h('em', {}, unknown.label),
      );
    }),
  );
  wrap.append(
    declareRow,
    h(
      'p',
      { class: 'answer-tip' },
      '取消勾选表示这步不解它（会少拿分）；方程里出现的量必须在这份声明或已知量里。',
    ),
  );

  const typeSelect = h(
    'select',
    {
      class: 'select',
      onChange: (event) => {
        session.systemDraftType = event.target.value;
        ctx.render();
      },
    },
    ...types.map((item) => h('option', { value: item.id, selected: item.id === currentType.id }, item.name)),
  );

  const pointSelect = showPoint
    ? h(
        'select',
        {
          class: 'select',
          onChange: (event) => {
            session.systemDraftLocation = event.target.value;
            ctx.render();
          },
        },
        ...question.points.map((item) =>
          h('option', { value: item.id, selected: item.id === session.systemDraftLocation }, item.name),
        ),
      )
    : null;

  const symbolHint = h('p', { class: 'answer-tip system-symbols' }, '写方程时会在这里显示识别到的量');
  const updateSymbolHint = () => {
    const text = session.systemDraftFormula.trim();
    symbolHint.textContent = '';
    symbolHint.classList.remove('is-bad');
    if (!text) {
      symbolHint.append('写方程时会在这里显示识别到的量');
      return;
    }
    let symbols;
    try {
      symbols = [...symbolsOf(parse(equationToExpression(text)))];
    } catch {
      symbolHint.append('这个写法还看不懂（继续写）');
      return;
    }
    if (!symbols.length) {
      symbolHint.append('还没识别到量');
      return;
    }
    const givenSet = new Set(question.given.map((item) => item.symbol));
    const parts = symbols.map((symbol) => {
      if (givenSet.has(symbol)) return `${symbol}（已知）`;
      if (session.systemDeclared.includes(symbol)) return `${symbol}（未知）`;
      return `${symbol}（没声明）`;
    });
    symbolHint.append(`识别到：${parts.join('、')}`);
    if (symbols.some((symbol) => !givenSet.has(symbol) && !session.systemDeclared.includes(symbol))) {
      symbolHint.classList.add('is-bad');
    }
  };

  const formulaInput = h('input', {
    class: 'answer-input system-formula',
    type: 'text',
    value: session.systemDraftFormula,
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: '写方程，例如 F_B*l - F*a = 0（不要代数字）',
    onInput: (event) => {
      session.systemDraftFormula = event.target.value;
      updateSymbolHint();
    },
    onKeydown: (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        addSystemEquation(ctx, question);
      }
    },
  });
  updateSymbolHint();

  wrap.append(
    h(
      'div',
      { class: 'target-palette' },
      h('span', { class: 'target-palette-label' }, '方程'),
      typeSelect,
      showPoint ? h('span', { class: 'target-palette-label' }, '对') : null,
      pointSelect,
    ),
    formulaInput,
    symbolHint,
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'btn btn-primary', onClick: () => addSystemEquation(ctx, question) }, '添加方程'),
    ),
  );

  if (session.systemRows.length) {
    const list = h('div', { class: 'system-rows' });
    session.systemRows.forEach((row, index) => {
      list.append(
        h(
          'div',
          { class: 'system-row' },
          h('span', { class: 'attempt-no' }, String(index + 1)),
          h(
            'div',
            { class: 'attempt-body' },
            h('div', { class: 'attempt-title' }, row.label),
            h('div', { class: 'attempt-input' }, row.formula),
          ),
          h(
            'button',
            {
              class: 'btn btn-ghost btn-danger',
              onClick: () => {
                session.systemRows.splice(index, 1);
                ctx.render();
              },
            },
            '删除',
          ),
        ),
      );
    });
    wrap.append(list);
  }

  const declaredSet = new Set(session.systemDeclared);
  const values = h('div', { class: 'system-values' }, h('div', { class: 'field-label' }, '解出未知量'));
  const shownUnknowns = question.unknowns.filter((unknown) => declaredSet.has(unknown.symbol));
  for (const unknown of shownUnknowns) {
    values.append(
      h(
        'label',
        { class: 'system-value-row' },
        h('span', { class: 'system-symbol' }, mathNode(unknown.symbol)),
        h('span', { class: 'muted' }, unknown.label),
        h('input', {
          class: 'answer-input',
          type: 'text',
          value: session.systemValues[unknown.symbol] ?? '',
          placeholder: `数值 + 单位，如 2.5 ${unknown.unit}`,
          onInput: (event) => {
            session.systemValues[unknown.symbol] = event.target.value;
          },
        }),
      ),
    );
  }
  if (!shownUnknowns.length) {
    values.append(h('p', { class: 'answer-tip' }, '还没有声明未知量——先在上面勾选要求哪些量。'));
  }
  const hiddenUnknowns = question.unknowns.filter((unknown) => !declaredSet.has(unknown.symbol));
  if (hiddenUnknowns.length) {
    values.append(
      h(
        'p',
        { class: 'answer-tip' },
        `未声明（不计分）：${hiddenUnknowns.map((unknown) => unknown.symbol).join('、')}`,
      ),
    );
  }
  wrap.append(values);

  wrap.append(
    h(
      'div',
      { class: 'actions' },
      h(
        'button',
        {
          class: 'btn btn-primary',
          disabled: !session.systemRows.length || !session.systemDeclared.length,
          onClick: () => submitSystem(ctx, question),
        },
        '交卷',
      ),
      h(
        'button',
        {
          class: 'btn btn-ghost',
          onClick: () => {
            session.systemRows = [];
            session.systemValues = {};
            session.systemDraftFormula = '';
            ctx.render();
          },
        },
        '清空',
      ),
    ),
  );

  return wrap;
}

function systemResultBlock(ctx, question) {
  const result = session.systemResult;
  const wrap = h('div', { class: `system-result result-${result.verdict}` });

  wrap.append(
    h(
      'div',
      { class: 'result-head' },
      badge(result.verdict),
      h('p', { class: 'result-reason' }, `得 ${result.score} / ${result.total} 分。${result.reason}`),
    ),
  );

  const equations = h(
    'table',
    { class: 'steps-table' },
    h('thead', {}, h('tr', {}, h('th', {}, '方程'), h('th', {}, '结果'), h('th', {}, '说明'))),
  );
  const equationBody = h('tbody');
  for (const item of result.equations) {
    const statusText = item.ok
      ? '✓'
      : item.status === 'redundant'
        ? '多余'
        : item.status === 'inconsistent'
          ? '代入不成立'
          : item.status === 'empty'
            ? '空'
            : '✗';
    equationBody.append(
      h(
        'tr',
        {},
        h('td', {}, item.label, h('div', { class: 'mono muted' }, item.formula)),
        h('td', {}, h('span', { class: item.ok ? 'ok' : 'bad' }, statusText)),
        h('td', { class: 'muted' }, item.reason),
      ),
    );
  }
  equations.append(equationBody);
  wrap.append(h('h3', { class: 'panel-title' }, '方程'), equations);

  const values = h(
    'table',
    { class: 'steps-table' },
    h(
      'thead',
      {},
      h('tr', {}, h('th', {}, '未知量'), h('th', {}, '你的值'), h('th', {}, '参考答案'), h('th', {}, '结果')),
    ),
  );
  const valueBody = h('tbody');
  for (const item of result.values) {
    const unknown = question.unknowns.find((entry) => entry.symbol === item.symbol);
    const status = !item.declared ? '未声明' : item.ok ? '✓' : '✗';
    valueBody.append(
      h(
        'tr',
        {},
        h('td', {}, item.label || item.symbol),
        h('td', { class: 'mono' }, item.value || '（空）'),
        h('td', { class: 'mono' }, `${unknown?.value ?? ''} ${unknown?.unit ?? ''}`.trim()),
        h(
          'td',
          {},
          h(
            'span',
            { class: !item.declared ? 'muted' : item.ok ? 'ok' : 'bad' },
            status,
          ),
        ),
      ),
    );
  }
  values.append(valueBody);
  wrap.append(h('h3', { class: 'panel-title' }, '未知量'), values);

  if (question.solution?.length) {
    wrap.append(
      h(
        'details',
        { class: 'solution' },
        h('summary', {}, '展开标准解法'),
        ...question.solution.map((line) => h('p', {}, line)),
      ),
    );
  }

  wrap.append(
    h(
      'div',
      { class: 'actions' },
      h(
        'button',
        {
          class: 'btn btn-ghost',
          onClick: () => {
            session.systemGraded = false;
            session.systemResult = null;
            session.systemRecorded = false;
            ctx.render();
          },
        },
        '重做本题',
      ),
    ),
  );

  return wrap;
}

// ---- 结果面板 -------------------------------------------------------------

function formatEnv(env) {
  return Object.entries(env)
    .map(([name, value]) => `${name} = ${Number(Number(value).toPrecision(3))}`)
    .join('，');
}

function resultCard(ctx) {
  const question = currentQuestion(ctx.state);
  const result = session.result;

  if (question.type === 'multi') return multiResultCard(question, result);

  const card = h('section', {
    class: `card result ${result ? `result-${result.verdict}` : 'result-revealed'}`,
  });

  if (!result) {
    card.append(h('div', { class: 'result-head' }, h('span', { class: 'badge badge-unknown' }, '已看答案')));
    // 选择题没提交时也要能把正确答案标出来
    const review =
      question.type === 'choice' ? { answerIndex: question.answerIndex, pickedIndex: session.picked } : null;
    card.append(compareBlock(question, review ? { choice: review } : null));
    return card;
  }

  card.append(
    h(
      'div',
      { class: 'result-head' },
      badge(result.verdict),
      h('p', { class: 'result-reason' }, result.reason),
    ),
  );
  card.append(compareBlock(question, result));

  if (result.kind === 'sample' && result.verdict === 'wrong' && result.samples?.length) {
    card.append(samplesTable(result.samples));
  }

  if (result.kind === 'symbols' && result.symbolCheck) {
    const expected = parseSymbols(question.symbols);
    if (expected.length) {
      const help = h(
        'div',
        { class: 'symbol-help result-symbols' },
        h('span', { class: 'symbol-help-label' }, '正确符号'),
      );
      for (const symbol of expected) {
        help.append(
          h(
            'span',
            { class: 'symbol-chip static' },
            mathNode(symbol.name),
            symbol.desc ? h('em', {}, symbol.desc) : null,
          ),
        );
      }
      card.append(help);
    }
  }

  return card;
}

function compareBlock(question, result) {
  const wrap = h('div', { class: 'compare' });

  if (question.type === 'choice') {
    wrap.append(choiceList(question, { disabled: true, review: result?.choice ?? null }));
    return wrap;
  }

  const answerItem = h('div', { class: 'compare-item' }, h('span', { class: 'compare-label' }, '标准答案'));
  const answerBody = h('div', { class: 'math-block' }, mathNode(question.answer, { display: true }));
  answerItem.append(answerBody);

  const userItem = h('div', { class: 'compare-item' }, h('span', { class: 'compare-label' }, '你的答案'));
  const userBody = h('div', { class: 'math-block' });
  if (result?.userLatex) userBody.append(mathNode(result.userText, { display: true }));
  else userBody.append(h('span', { class: 'muted' }, session.input || '（空）'));
  userItem.append(userBody);

  if (result?.simplifiedLatex && result.simplifiedLatex !== result.userLatex) {
    const simplified = h('div', { class: 'simplified' }, h('span', { class: 'muted' }, '化简后：'));
    simplified.append(mathNode(result.simplifiedUserText, { display: false }));
    userItem.append(simplified);
  }

  wrap.append(answerItem, userItem);
  return wrap;
}

function samplesTable(samples) {
  const table = h(
    'table',
    { class: 'samples' },
    h('thead', {}, h('tr', {}, h('th', {}, '代入'), h('th', {}, '你的结果'), h('th', {}, '标准答案'))),
  );
  const body = h('tbody');
  for (const sample of samples.slice(0, 4)) {
    body.append(
      h(
        'tr',
        {},
        h('td', {}, formatEnv(sample.env)),
        h('td', {}, String(Number(sample.actual.toPrecision(4)))),
        h('td', {}, String(Number(sample.expected.toPrecision(4)))),
      ),
    );
  }
  table.append(body);
  return h(
    'div',
    { class: 'samples-wrap' },
    h('p', { class: 'samples-title' }, '反例（同一组取值，两边结果不同）'),
    table,
  );
}

// ---- 各种空状态 -----------------------------------------------------------

function emptyBankPanel(ctx) {
  return h(
    'section',
    { class: 'card empty' },
    h('h2', {}, '题库还是空的'),
    h('p', {}, '先去「题库」页录一道题，或者载入几道示例题感受一下判题效果。'),
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'btn btn-primary', onClick: () => ctx.go('library') }, '去录题'),
      h(
        'button',
        {
          class: 'btn btn-ghost',
          onClick: () => {
            SAMPLE_QUESTIONS.forEach((question) => addQuestion(ctx.state, question));
            ctx.save();
            session.signature = '';
            toast(`已载入 ${SAMPLE_QUESTIONS.length} 道示例题`, 'ok');
            ctx.render();
          },
        },
        '载入示例题',
      ),
    ),
  );
}

function noMatchPanel(ctx) {
  return h(
    'section',
    { class: 'card empty' },
    h('h2', {}, '这个筛选下没有题目'),
    h('p', {}, session.wrongOnly ? '还没有错题，或者当前科目/章节下没有错题。' : '换个科目或章节试试。'),
    h(
      'div',
      { class: 'actions' },
      h(
        'button',
        {
          class: 'btn btn-primary',
          onClick: () => {
            session.subject = '';
            session.chapter = '';
            session.wrongOnly = false;
            session.signature = '';
            ctx.render();
          },
        },
        '清除筛选',
      ),
      h('button', { class: 'btn btn-ghost', onClick: () => ctx.go('library') }, '去题库'),
    ),
  );
}

function finishPanel(ctx) {
  return h(
    'section',
    { class: 'card empty' },
    h('h2', {}, '这一轮做完了'),
    h(
      'p',
      {},
      `答了 ${session.answered} 题，对了 ${session.correct} 题，正确率 ${session.answered ? Math.round((session.correct / session.answered) * 100) : 0}%。`,
    ),
    h(
      'div',
      { class: 'actions' },
      h(
        'button',
        {
          class: 'btn btn-primary',
          onClick: () => {
            rebuildQueue(ctx.state);
            ctx.render();
          },
        },
        '再来一轮',
      ),
      h(
        'button',
        {
          class: 'btn btn-ghost',
          onClick: () => {
            session.wrongOnly = true;
            session.signature = '';
            ctx.render();
          },
        },
        '只练错题',
      ),
      h('button', { class: 'btn btn-ghost', onClick: () => ctx.go('stats') }, '看统计'),
    ),
  );
}
