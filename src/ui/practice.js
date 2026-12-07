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
import { calculationQuantities, summarizeCalculation } from '../core/calculation.js';
import { questionCategory, questionTypeLabel } from '../core/question.js';
import { parse } from '../core/parser.js';
import { symbolsOf } from '../core/ast.js';
import { tex } from '../core/latex.js';
import { stripEquation } from '../core/text.js';
import { addQuestion, addRecord } from '../store.js';
import { SAMPLE_QUESTIONS } from '../sample.js';

const session = {
  subject: '',
  chapter: '',
  typeFilter: '',
  wrongOnly: false,
  signature: '',
  queue: [],
  index: 0,
  // 每道题的作答草稿，按题目 id 存；跳题/回来不会丢
  answers: {},
  loadedQuestionId: '',
  input: '',
  picked: -1,
  multiAnswers: [],
  // 计算题：已提交的步骤 + 当前这一步的方式（'' / formula / system）
  calcSteps: [],
  stepMode: '',
  calcFinished: false,
  calcRecorded: false,
  // 公式步草稿
  targetTool: '',
  targetLocation: '',
  targetFormula: '',
  targetValue: '',
  // 方程组步草稿
  systemRows: [],
  systemDraftType: '',
  systemDraftLocation: '',
  systemDraftFormula: '',
  systemUnknownRows: [],
  systemUnknownDraft: { tool: '', location: '' },
  systemValues: {},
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
      (!session.chapter || question.chapter === session.chapter) &&
      (!session.typeFilter || questionCategory(question) === session.typeFilter),
  );
}

function blankAnswerState() {
  return {
    input: '',
    picked: -1,
    multiAnswers: [],
    calcSteps: [],
    stepMode: '',
    calcFinished: false,
    calcRecorded: false,
    targetTool: '',
    targetLocation: '',
    targetFormula: '',
    targetValue: '',
    systemRows: [],
    systemDraftType: '',
    systemDraftLocation: '',
    systemDraftFormula: '',
    systemUnknownRows: [],
    systemUnknownDraft: { tool: '', location: '' },
    systemValues: {},
    result: null,
    revealed: false,
  };
}

function captureAnswerState() {
  return {
    input: session.input,
    picked: session.picked,
    multiAnswers: session.multiAnswers,
    calcSteps: session.calcSteps,
    stepMode: session.stepMode,
    calcFinished: session.calcFinished,
    calcRecorded: session.calcRecorded,
    targetTool: session.targetTool,
    targetLocation: session.targetLocation,
    targetFormula: session.targetFormula,
    targetValue: session.targetValue,
    systemRows: session.systemRows,
    systemDraftType: session.systemDraftType,
    systemDraftLocation: session.systemDraftLocation,
    systemDraftFormula: session.systemDraftFormula,
    systemUnknownRows: session.systemUnknownRows,
    systemUnknownDraft: session.systemUnknownDraft,
    systemValues: session.systemValues,
    result: session.result,
    revealed: session.revealed,
  };
}

function applyAnswerState(answer) {
  const state = answer ?? blankAnswerState();
  session.input = state.input ?? '';
  session.picked = state.picked ?? -1;
  session.multiAnswers = state.multiAnswers ?? [];
  session.calcSteps = state.calcSteps ?? [];
  session.stepMode = state.stepMode ?? '';
  session.calcFinished = Boolean(state.calcFinished);
  session.calcRecorded = Boolean(state.calcRecorded);
  session.targetTool = state.targetTool ?? '';
  session.targetLocation = state.targetLocation ?? '';
  session.targetFormula = state.targetFormula ?? '';
  session.targetValue = state.targetValue ?? '';
  session.systemRows = state.systemRows ?? [];
  session.systemDraftType = state.systemDraftType ?? '';
  session.systemDraftLocation = state.systemDraftLocation ?? '';
  session.systemDraftFormula = state.systemDraftFormula ?? '';
  session.systemUnknownRows = state.systemUnknownRows ?? [];
  session.systemUnknownDraft = state.systemUnknownDraft ?? { tool: '', location: '' };
  session.systemValues = state.systemValues ?? {};
  session.result = state.result ?? null;
  session.revealed = Boolean(state.revealed);
}

function resetQuestionState() {
  applyAnswerState(blankAnswerState());
}

function saveAnswerState(questionId) {
  if (questionId) session.answers[questionId] = captureAnswerState();
}

function loadAnswerState(questionId) {
  applyAnswerState(session.answers[questionId] ?? blankAnswerState());
  session.loadedQuestionId = questionId;
}

function rebuildQueue(state) {
  const currentId = session.loadedQuestionId || session.queue[session.index];
  if (currentId) saveAnswerState(currentId);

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
  session.loadedQuestionId = '';
  resetQuestionState();
}

// 科目/章节变了、题库变了，就重建队列；只是答了一题，不能重建。
function ensureSession(state) {
  const signature = [
    session.subject,
    session.chapter,
    session.typeFilter,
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
  if (session.finished) return;
  const question = currentQuestion(ctx.state);
  if (question) saveAnswerState(question.id);

  if (session.index >= session.queue.length - 1) {
    session.finished = true;
    ctx.render();
    return;
  }
  session.index += 1;
  ctx.render();
}

function previous(ctx) {
  if (session.finished) {
    session.finished = false;
    session.index = Math.max(0, session.queue.length - 1);
    ctx.render();
    return;
  }
  if (session.index <= 0) return;

  const question = currentQuestion(ctx.state);
  if (question) saveAnswerState(question.id);
  session.index -= 1;
  ctx.render();
}

function reveal(ctx) {
  session.revealed = true;
  session.result = null;
  ctx.render();
}

function retryCurrent(ctx) {
  const question = currentQuestion(ctx.state);
  if (question) delete session.answers[question.id];
  resetQuestionState();
  session.loadedQuestionId = '';
  ctx.render();
}

function shuffle(ctx) {
  const question = currentQuestion(ctx.state);
  if (question) saveAnswerState(question.id);

  for (let i = session.queue.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [session.queue[i], session.queue[j]] = [session.queue[j], session.queue[i]];
  }
  session.index = 0;
  session.finished = false;
  session.answered = 0;
  session.correct = 0;
  session.loadedQuestionId = '';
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

  const question = currentQuestion(state);
  if (question && session.loadedQuestionId !== question.id) loadAnswerState(question.id);

  root.append(progressBar());
  root.append(questionNav(ctx));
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

  const typeOptions = [
    ['', '全部题型'],
    ['calc', '计算题'],
    ['formula', '公式题'],
    ['numeric', '数值题'],
    ['choice', '选择题'],
    ['multi', '分步题'],
  ];
  const typeSelect = h(
    'select',
    {
      class: 'select',
      onChange: (event) => {
        session.typeFilter = event.target.value;
        ctx.render();
      },
    },
    ...typeOptions.map(([value, label]) =>
      h('option', { value, selected: value === session.typeFilter }, label),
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
    h('div', { class: 'toolbar-group' }, subjectSelect, chapterSelect, typeSelect, wrongOnly),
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

// 不交卷也能翻题：切走前把当前作答存进 session.answers，回来再恢复。
function questionNav(ctx) {
  const atStart = session.index <= 0;
  const atEnd = session.index >= session.queue.length - 1;
  return h(
    'div',
    { class: 'question-nav' },
    h(
      'button',
      {
        class: 'btn btn-ghost',
        disabled: atStart,
        title: '不交卷也可以回上一题，作答会保留',
        onClick: () => previous(ctx),
      },
      '← 上一题',
    ),
    h(
      'button',
      {
        class: 'btn btn-ghost',
        title: '不交卷也可以跳题，作答会保留',
        onClick: () => next(ctx),
      },
      atEnd ? '完成本轮' : '下一题 →',
    ),
  );
}

function questionCard(ctx) {
  const question = currentQuestion(ctx.state);
  const card = h('section', { class: 'card question' });

  const chips = h(
    'div',
    { class: 'chips' },
    h('span', { class: 'chip' }, question.subject),
    h('span', { class: 'chip chip-type' }, questionTypeLabel(question)),
  );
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

  if (question.type === 'choice') {
    card.append(choiceList(question, { disabled: session.revealed, review: null }));
  } else if (question.type === 'multi') {
    card.append(multiStepList(ctx, question));
  } else if (isCalculation(question)) {
    card.append(calculationArea(ctx, question));
    return card;
  } else {
    card.append(answerArea(ctx, question));
  }

  card.append(actionBar(ctx));
  return card;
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

  if (!session.revealed) {
    bar.append(h('button', { class: 'btn btn-primary', onClick: () => submit(ctx) }, '提交（Enter）'));
    bar.append(h('button', { class: 'btn btn-ghost', onClick: () => reveal(ctx) }, '看答案'));
    return bar;
  }

  bar.append(h('button', { class: 'btn btn-ghost', onClick: () => retryCurrent(ctx) }, '重做本题'));
  return bar;
}


// ---- 计算题：每一步自由选择「公式」或「方程组」---------------------------

function isCalculation(question) {
  return (
    (question.targets?.length ?? 0) > 0 ||
    ((question.equations?.length ?? 0) > 0 && (question.unknowns?.length ?? 0) > 0)
  );
}

// 前面步骤里学生填过的值（含错的），喂给后面的公式步做链式诊断
function calcEnv(question) {
  const env = givenEnv(question);
  for (const step of session.calcSteps) {
    for (const [symbol, value] of Object.entries(step.values ?? {})) {
      if (Number.isFinite(value)) env[symbol] = value;
    }
  }
  return env;
}

function toolName(id) {
  return TOOLS.find((tool) => tool.id === id)?.name ?? id;
}

function locationName(question, id) {
  return question.locations.find((loc) => loc.id === id)?.name ?? id;
}

function quantityLabel(question, item) {
  const where = [
    item.tool ? toolName(item.tool) : '',
    item.location ? locationName(question, item.location) : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return where ? `${where}（${item.symbol}）` : `${item.label || item.symbol}（${item.symbol}）`;
}

// 可用符号：已知量 + 前面步骤已经算出来的量
function calcSymbols(question) {
  const map = new Map();
  for (const item of question.given) {
    map.set(item.symbol, { symbol: item.symbol, label: item.label, kind: 'given' });
  }
  const quantities = new Map(calculationQuantities(question).map((item) => [item.symbol, item]));
  const solved = new Set();
  for (const step of session.calcSteps) {
    if (step.mode === 'formula' && step.symbol) solved.add(step.symbol);
    for (const symbol of step.declared ?? []) solved.add(symbol);
  }
  for (const symbol of solved) {
    const item = quantities.get(symbol);
    map.set(symbol, {
      symbol,
      label: item ? quantityLabel(question, item) : symbol,
      kind: 'derived',
    });
  }
  return [...map.values()];
}

function stepDetail(step) {
  if (step.mode === 'system') return step.result?.reason ?? '';
  if (!step.result) return '本题没有这个「工具 + 位置」的答案。';
  const { diagnosis, formulaReason, valueReason, numericEquivalent } = step.result;
  if (diagnosis === 'formula') return formulaReason || DIAGNOSIS_TEXT.formula;
  if (diagnosis === 'value-format') return valueReason || DIAGNOSIS_TEXT['value-format'];
  if (diagnosis === 'arithmetic') return DIAGNOSIS_TEXT.arithmetic;
  if (diagnosis === 'chain') return DIAGNOSIS_TEXT.chain;
  return numericEquivalent ? '公式用了等价写法，按数值判对。' : DIAGNOSIS_TEXT.correct;
}

function calculationStepCard(question, step, index, { revealed = false, onDelete = null } = {}) {
  const card = h('div', { class: 'calc-step' });
  card.append(
    h(
      'div',
      { class: 'calc-step-head' },
      h('span', { class: 'calc-step-no' }, `第 ${index + 1} 步`),
      h('span', { class: 'chip' }, step.mode === 'formula' ? '公式' : '方程组'),
      revealed
        ? h('span', { class: 'calc-step-points' }, `+${step.points} 分`)
        : onDelete
          ? h(
              'button',
              { class: 'btn btn-ghost btn-danger calc-step-delete', onClick: onDelete },
              '删除',
            )
          : null,
    ),
  );

  if (step.mode === 'formula') {
    card.append(
      h('div', { class: 'calc-step-title' }, `${step.label}（${step.symbol}）`),
      h('div', { class: 'calc-step-formula' }, mathEquationNode(step.formula)),
      h('div', { class: 'calc-step-value' }, `数值：${step.value || '（空）'}`),
    );
  } else {
    card.append(
      h('div', { class: 'calc-step-title' }, `未知量：${step.declared.join('、') || '（无）'}`),
      h('div', { class: 'calc-step-value' }, `方程 ${step.rows.length} 条`),
    );
  }

  card.append(
    h(
      'div',
      { class: 'calc-step-detail' },
      revealed ? stepDetail(step) : '已提交，结束后统一判分。',
    ),
  );
  return card;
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
  const { lhs, rhs } = splitEquation(raw);
  if (!lhs) {
    wrap.append(mathNode(rhs));
    return wrap;
  }
  wrap.append(mathNode(lhs), h('span', { class: 'eq-sign' }, '='), mathNode(rhs));
  return wrap;
}

// ---- 公式步 ---------------------------------------------------------------

function toolSelectNode(current, onChange, placeholder = '') {
  const options = [];
  if (placeholder) options.push(h('option', { value: '', selected: !current }, placeholder));
  for (const group of TOOL_GROUPS) {
    options.push(
      h(
        'optgroup',
        { label: group.name },
        ...group.tools.map((tool) =>
          h('option', { value: tool.id, selected: tool.id === current }, tool.name),
        ),
      ),
    );
  }
  return h('select', { class: 'select', onChange: (event) => onChange(event.target.value) }, ...options);
}

function locationSelectNode(question, current, onChange, placeholder = '') {
  const options = [];
  if (placeholder) options.push(h('option', { value: '', selected: !current }, placeholder));
  for (const loc of question.locations) {
    options.push(h('option', { value: loc.id, selected: loc.id === current }, loc.name));
  }
  return h('select', { class: 'select', onChange: (event) => onChange(event.target.value) }, ...options);
}

function formulaComposer(ctx, question) {
  if (!session.targetLocation) session.targetLocation = question.locations[0]?.id ?? '';
  if (!session.targetTool) session.targetTool = TOOL_GROUPS[0]?.tools?.[0]?.id ?? 'axialForce';

  const activeTarget = question.targets.find(
    (item) => item.id === `${session.targetTool}:${session.targetLocation}`,
  );
  const activeSymbol = activeTarget?.symbol ?? deriveSymbol(session.targetTool, session.targetLocation);
  const wrap = h('div', { class: 'target-area' });

  const toolSelect = toolSelectNode(session.targetTool, (value) => {
    session.targetTool = value;
    ctx.render();
  });
  const locationSelect = locationSelectNode(question, session.targetLocation, (value) => {
    session.targetLocation = value;
    ctx.render();
  });

  wrap.append(
    h(
      'div',
      { class: 'target-palette' },
      h('span', { class: 'target-palette-label' }, '这一步求'),
      toolSelect,
      h('span', { class: 'target-palette-label' }, '在'),
      locationSelect,
      h('span', { class: 'target-symbol-note' }, `符号 ${activeSymbol}`),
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
    onInput: (event) => {
      session.targetFormula = event.target.value;
      updatePreview();
    },
    onKeydown: (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        submitFormulaStep(ctx, question);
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
    onInput: (event) => {
      session.targetValue = event.target.value;
    },
    onKeydown: (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        submitFormulaStep(ctx, question);
      }
    },
  });

  const symbolRow = h('div', { class: 'symbol-help' }, h('span', { class: 'symbol-help-label' }, '可用符号'));
  for (const item of calcSymbols(question)) {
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
      `公式要写成 ${activeSymbol} = …… 的完整形式。提交后这一步会留在上面，再选下一步的方式。`,
    ),
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'btn btn-primary', onClick: () => submitFormulaStep(ctx, question) }, '提交这一步'),
      h(
        'button',
        {
          class: 'btn btn-ghost',
          onClick: () => {
            session.stepMode = '';
            ctx.render();
          },
        },
        '换方式',
      ),
    ),
  );

  updatePreview();
  return wrap;
}

function submitFormulaStep(ctx, question) {
  const tool = session.targetTool;
  const location = session.targetLocation || question.locations[0]?.id || '';
  const formula = session.targetFormula.trim();
  const value = session.targetValue.trim();
  if (!formula && !value) {
    toast('先写公式、再填数值', 'warn');
    return;
  }
  const target = question.targets.find((item) => item.id === `${tool}:${location}`);
  if (!target) {
    toast('本题没有这个「工具 + 位置」的答案，换一个工具吧', 'warn');
    return;
  }

  const result = judgeTargetStep({
    question,
    target,
    studentFormula: formula,
    studentValue: value,
    studentEnv: calcEnv(question),
  });

  session.calcSteps.push({
    mode: 'formula',
    tool,
    location,
    symbol: target.symbol,
    label: `${toolName(tool)} · ${locationName(question, location)}`,
    formula,
    value,
    result,
    points: result.points,
    awards: { quantities: { [target.symbol]: result.points }, equations: 0 },
    values: Number.isFinite(result.actualSI) ? { [target.symbol]: result.actualSI } : {},
  });

  session.targetFormula = '';
  session.targetValue = '';
  session.stepMode = '';
  ctx.render();
}

// ---- 方程组步 -------------------------------------------------------------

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
  const types = question.equationTypes.length
    ? question.equationTypes
    : [{ id: 'vertical', name: '竖向合力为零', location: 'none' }];
  const type = session.systemDraftType || types[0].id;
  const typeDef = types.find((item) => item.id === type);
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
  const declaredSymbols = session.systemUnknownRows.map((row) => row.symbol);
  const foreign = symbols.filter(
    (symbol) => !givenSymbols.has(symbol) && !declaredSymbols.includes(symbol),
  );
  if (foreign.length) {
    toast(`${foreign.join('、')} 没有声明为未知量，先去上面选上`, 'warn');
    return;
  }
  if (!symbols.some((symbol) => declaredSymbols.includes(symbol))) {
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

function systemComposer(ctx, question) {
  const types = question.equationTypes.length
    ? question.equationTypes
    : [{ id: 'vertical', name: '竖向合力为零', location: 'none' }];

  if (!session.systemDraftType) session.systemDraftType = types[0].id;
  const currentType = types.find((item) => item.id === session.systemDraftType) ?? types[0];
  const showPoint = currentType.location === 'point';
  if (showPoint && !question.points.some((item) => item.id === session.systemDraftLocation)) {
    session.systemDraftLocation = question.points[0]?.id ?? 'none';
  }

  const candidates = calculationQuantities(question).filter((item) => Number.isFinite(item.standardValue));
  const selected = session.systemUnknownRows;
  const selectedSymbols = selected.map((row) => row.symbol);
  const draft = session.systemUnknownDraft;
  const wrap = h('div', { class: 'system-area' });

  wrap.append(
    h('div', { class: 'mode-note' }, '方程组：选未知量 → 写方程 → 填值 → 提交这一步。'),
  );

  const resolveDraft = () => {
    if (!draft.tool || !draft.location) {
      ctx.render();
      return;
    }
    const target = question.targets.find((item) => item.id === `${draft.tool}:${draft.location}`);
    const symbol = target?.symbol ?? deriveSymbol(draft.tool, draft.location);
    const item = candidates.find((entry) => entry.symbol === symbol);
    if (!item) {
      toast('本题没有这个「工具 + 位置」对应的量', 'warn');
      ctx.render();
      return;
    }
    if (selected.some((entry) => entry.symbol === symbol)) {
      toast('这个量已经选过了', 'warn');
      ctx.render();
      return;
    }
    session.systemUnknownRows.push({ tool: draft.tool, location: draft.location, symbol });
    session.systemUnknownDraft = { tool: '', location: '' };
    ctx.render();
  };

  const unknownBox = h(
    'div',
    { class: 'system-unknowns' },
    h('div', { class: 'field-label' }, '要求出哪些量'),
  );
  selected.forEach((row, index) => {
    const item = candidates.find((entry) => entry.symbol === row.symbol);
    unknownBox.append(
      h(
        'div',
        { class: 'system-unknown-row' },
        h('span', { class: 'system-symbol' }, mathNode(row.symbol)),
        h('span', { class: 'muted' }, item ? quantityLabel(question, item) : row.symbol),
        h(
          'button',
          {
            class: 'btn btn-ghost btn-danger',
            onClick: () => {
              session.systemUnknownRows.splice(index, 1);
              ctx.render();
            },
          },
          '删除',
        ),
      ),
    );
  });
  unknownBox.append(
    h(
      'div',
      { class: 'system-unknown-row system-unknown-draft' },
      toolSelectNode(
        draft.tool,
        (value) => {
          session.systemUnknownDraft.tool = value;
          resolveDraft();
        },
        '工具',
      ),
      locationSelectNode(
        question,
        draft.location,
        (value) => {
          session.systemUnknownDraft.location = value;
          resolveDraft();
        },
        '位置',
      ),
      h('span', { class: 'muted' }, selected.length ? '再选一个（留空结束）' : '选工具 + 位置来声明未知量'),
    ),
  );
  wrap.append(unknownBox);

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
      if (selectedSymbols.includes(symbol)) return `${symbol}（未知）`;
      return `${symbol}（没声明）`;
    });
    symbolHint.append(`识别到：${parts.join('、')}`);
    if (symbols.some((symbol) => !givenSet.has(symbol) && !selectedSymbols.includes(symbol))) {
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

  const values = h('div', { class: 'system-values' }, h('div', { class: 'field-label' }, '解出未知量'));
  for (const row of selected) {
    const symbol = row.symbol;
    const item = candidates.find((entry) => entry.symbol === symbol);
    values.append(
      h(
        'label',
        { class: 'system-value-row' },
        h('span', { class: 'system-symbol' }, mathNode(symbol)),
        h('span', { class: 'muted' }, item?.label || ''),
        h('input', {
          class: 'answer-input',
          type: 'text',
          value: session.systemValues[symbol] ?? '',
          placeholder: `数值 + 单位，如 2.5 ${item?.systemUnit || ''}`,
          onInput: (event) => {
            session.systemValues[symbol] = event.target.value;
          },
        }),
      ),
    );
  }
  if (!selected.length) values.append(h('p', { class: 'answer-tip' }, '先在上面选未知量。'));
  wrap.append(values);

  wrap.append(
    h(
      'div',
      { class: 'actions' },
      h(
        'button',
        {
          class: 'btn btn-primary',
          disabled: !selected.length || !session.systemRows.length,
          onClick: () => submitSystemStep(ctx, question),
        },
        '提交这一步',
      ),
      h(
        'button',
        {
          class: 'btn btn-ghost',
          onClick: () => {
            session.stepMode = '';
            ctx.render();
          },
        },
        '换方式',
      ),
    ),
  );

  return wrap;
}

function submitSystemStep(ctx, question) {
  const declared = session.systemUnknownRows.map((row) => row.symbol);
  if (!declared.length) {
    toast('先选要求哪些未知量', 'warn');
    return;
  }
  if (!session.systemRows.length) {
    toast('至少写一条方程', 'warn');
    return;
  }

  const quantities = calculationQuantities(question);
  const pool = quantities.map((item) => ({
    symbol: item.symbol,
    label: item.label,
    unit: item.systemUnit || item.formulaUnit,
    points: item.systemPoints || item.total,
    valueSI: item.standardValue,
  }));

  const result = judgeSystem(question, session.systemRows, session.systemValues, declared, pool);
  const awards = {};
  for (const value of result.values) {
    if (value.declared && value.ok) awards[value.symbol] = value.points;
  }
  const values = {};
  for (const symbol of declared) {
    const item = quantities.find((entry) => entry.symbol === symbol);
    const parsed = studentValueSI(session.systemValues[symbol] ?? '', item?.systemUnit || item?.formulaUnit);
    if (parsed.ok) values[symbol] = parsed.si;
  }

  session.calcSteps.push({
    mode: 'system',
    declared,
    rows: session.systemRows.slice(),
    result,
    points: result.score,
    awards: { quantities: awards, equations: result.equationScore },
    values,
  });

  session.systemRows = [];
  session.systemValues = {};
  session.systemUnknownRows = [];
  session.systemUnknownDraft = { tool: '', location: '' };
  session.systemDraftFormula = '';
  session.stepMode = '';
  ctx.render();
}

// ---- 计算题页 -------------------------------------------------------------

function calculationArea(ctx, question) {
  const wrap = h('div', { class: 'calculation-area' });

  if (session.calcFinished) {
    const summary = summarizeCalculation(question, session.calcSteps);
    wrap.append(
      h(
        'div',
        { class: 'calc-result-head' },
        badge(summary.verdict),
        h('p', { class: 'result-reason' }, `得 ${summary.earned} / ${summary.total} 分。`),
      ),
      h('p', { class: 'answer-tip' }, '同一个量只计一次分；方程分只算一次。'),
    );
    if (session.calcSteps.length) {
      const list = h('div', { class: 'calc-steps' });
      session.calcSteps.forEach((step, index) => {
        list.append(calculationStepCard(question, step, index, { revealed: true }));
      });
      wrap.append(list);
    }
    wrap.append(
      h(
        'div',
        { class: 'calc-footer' },
        h('button', { class: 'btn btn-ghost', onClick: () => retryCurrent(ctx) }, '重做本题'),
      ),
    );
    return wrap;
  }

  if (session.calcSteps.length) {
    wrap.append(h('h3', { class: 'panel-title' }, '已提交的步骤'));
    const list = h('div', { class: 'calc-steps' });
    session.calcSteps.forEach((step, index) => {
      list.append(
        calculationStepCard(question, step, index, {
          onDelete: () => {
            session.calcSteps.splice(index, 1);
            ctx.render();
          },
        }),
      );
    });
    wrap.append(list);
  }

  const formulaAvailable = (question.targets?.length ?? 0) > 0;
  const systemReady = calculationQuantities(question).length > 0;
  if (!session.stepMode) {
    wrap.append(
      h(
        'div',
        { class: 'step-mode-choice' },
        h('span', { class: 'field-label' }, '这一步用：'),
        formulaAvailable
          ? h(
              'button',
              {
                class: 'mode-btn',
                onClick: () => {
                  session.stepMode = 'formula';
                  ctx.render();
                },
              },
              '公式',
            )
          : h('span', { class: 'muted' }, '缺少公式数据（targets）'),
        systemReady
          ? h(
              'button',
              {
                class: 'mode-btn',
                onClick: () => {
                  session.stepMode = 'system';
                  ctx.render();
                },
              },
              '方程组',
            )
          : h('span', { class: 'muted' }, '本题没有方程组数据'),
      ),
    );
    if (!formulaAvailable) {
      wrap.append(
        h(
          'p',
          { class: 'answer-tip is-bad' },
          '这道题没有 targets（公式数据），可能是旧版导入的题；重新导入原 JSON 就能恢复公式步。',
        ),
      );
    }
  } else if (session.stepMode === 'formula') {
    wrap.append(formulaComposer(ctx, question));
  } else {
    wrap.append(systemComposer(ctx, question));
  }

  wrap.append(
    h(
      'div',
      { class: 'calc-footer' },
      h('span', { class: 'calc-score' }, `已提交 ${session.calcSteps.length} 步`),
      h(
        'button',
        { class: 'btn btn-primary', onClick: () => finishCalculation(ctx, question) },
        '完成本题',
      ),
      h('button', { class: 'btn btn-ghost', onClick: () => retryCurrent(ctx) }, '重做本题'),
    ),
  );

  return wrap;
}

function finishCalculation(ctx, question) {
  if (!session.calcSteps.length) {
    toast('还没有提交任何步骤', 'warn');
    return;
  }
  if (!session.calcFinished) {
    const summary = summarizeCalculation(question, session.calcSteps);
    addRecord(ctx.state, {
      questionId: question.id,
      verdict: summary.verdict,
      userText: `${session.calcSteps.length} 步 / ${summary.earned}/${summary.total} 分`,
      at: Date.now(),
    });
    session.calcRecorded = true;
    session.calcFinished = true;
    ctx.save();
  }
  ctx.render();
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
        { class: 'btn btn-ghost', onClick: () => previous(ctx) },
        '回到上一题',
      ),
      h(
        'button',
        {
          class: 'btn btn-primary',
          onClick: () => {
            rebuildQueue(ctx.state);
            session.answers = {};
            session.loadedQuestionId = '';
            resetQuestionState();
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
