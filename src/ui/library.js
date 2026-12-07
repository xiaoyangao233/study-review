// ---------------------------------------------------------------------------
// 题库页：录题、删题、导入导出。
// 表单内容存在 draft 里，所以切换标签页不会把没保存的输入弄丢。
// ---------------------------------------------------------------------------
import { h, mathNode, renderMath, toast } from './dom.js';
import { parse } from '../core/parser.js';
import { tex } from '../core/latex.js';
import { questionTypeLabel } from '../core/question.js';
import { addQuestion, removeQuestion, importJson, exportJson } from '../store.js';
import { SAMPLE_QUESTIONS } from '../sample.js';

const LETTERS = 'ABCDEFGH';

const draft = {
  type: 'formula',
  subject: '',
  chapter: '',
  kp: '',
  prompt: '',
  lhs: '',
  answer: '',
  symbols: '',
  choices: '',
  answerIndex: 0,
};

function resetDraft(keepContext = true) {
  draft.prompt = '';
  draft.lhs = '';
  draft.answer = '';
  draft.symbols = '';
  draft.choices = '';
  draft.answerIndex = 0;
  if (!keepContext) {
    draft.subject = '';
    draft.chapter = '';
    draft.kp = '';
  }
}

function splitChoices(text) {
  return String(text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function validateDraft() {
  if (!draft.prompt.trim()) return { ok: false, message: '题干不能为空。' };

  if (draft.type === 'choice') {
    const choices = splitChoices(draft.choices);
    if (choices.length < 2) return { ok: false, message: '选择题至少要写 2 个选项（一行一个）。' };
    if (draft.answerIndex < 0 || draft.answerIndex >= choices.length) {
      return { ok: false, message: '正确答案的序号超出了选项范围。' };
    }
    return { ok: true, question: { ...draft, choices, answerIndex: draft.answerIndex, answer: '' } };
  }

  const answer = draft.answer.trim();
  if (!answer) return { ok: false, message: '标准答案不能为空。' };
  try {
    parse(answer);
  } catch (error) {
    return { ok: false, message: `标准答案解析不了：${error.message}` };
  }
  if (draft.lhs.trim()) {
    try {
      parse(draft.lhs);
    } catch (error) {
      return { ok: false, message: `等号左边解析不了：${error.message}` };
    }
  }
  return { ok: true, question: { ...draft, answer } };
}

export function renderLibrary(root, ctx) {
  root.textContent = '';
  root.append(toolbar(ctx));
  root.append(formCard(ctx));
  root.append(listCard(ctx));
}

// ---- 工具栏 ---------------------------------------------------------------

function toolbar(ctx) {
  const fileInput = h('input', {
    type: 'file',
    accept: '.json,application/json',
    style: { display: 'none' },
    onChange: async (event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        const { added, updated, skipped } = importJson(ctx.state, text);
        ctx.save();
        const parts = [`新增 ${added} 题`];
        if (updated) parts.push(`更新 ${updated} 题`);
        if (skipped) parts.push(`跳过 ${skipped} 条不合格的`);
        toast(`导入完成：${parts.join('，')}`, added || updated ? 'ok' : 'warn');
        ctx.render();
      } catch (error) {
        toast(`导入失败：${error.message}`, 'warn');
      }
    },
  });

  return h(
    'section',
    { class: 'panel toolbar' },
    h(
      'div',
      { class: 'toolbar-group' },
      h('span', { class: 'toolbar-title' }, `题库（${ctx.state.questions.length} 题）`),
    ),
    h(
      'div',
      { class: 'toolbar-group' },
      fileInput,
      h('button', { class: 'btn btn-ghost', onClick: () => fileInput.click() }, '导入 JSON'),
      h(
        'button',
        {
          class: 'btn btn-ghost',
          onClick: () => {
            const blob = new Blob([exportJson(ctx.state)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const link = h('a', { href: url, download: 'study-review-题库.json' });
            document.body.append(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(url);
          },
        },
        '导出 JSON',
      ),
      h(
        'button',
        {
          class: 'btn btn-ghost',
          onClick: () => {
            SAMPLE_QUESTIONS.forEach((question) => addQuestion(ctx.state, question));
            ctx.save();
            toast(`已载入 ${SAMPLE_QUESTIONS.length} 道示例题`, 'ok');
            ctx.render();
          },
        },
        '载入示例题',
      ),
      h(
        'button',
        {
          class: 'btn btn-ghost btn-danger',
          onClick: () => {
            if (!ctx.state.questions.length) return toast('题库已经是空的', 'warn');
            if (!confirm(`确定清空全部 ${ctx.state.questions.length} 道题和作答记录？这个操作没法撤销。`))
              return;
            ctx.state.questions = [];
            ctx.state.records = [];
            ctx.save();
            toast('已清空题库', 'ok');
            ctx.render();
          },
        },
        '清空题库',
      ),
    ),
  );
}

// ---- 表单 -----------------------------------------------------------------

function field(label, control, hint) {
  return h(
    'label',
    { class: 'field' },
    h('span', { class: 'field-label' }, label),
    control,
    hint ? h('span', { class: 'field-hint' }, hint) : null,
  );
}

function formCard(ctx) {
  const isChoice = draft.type === 'choice';

  const typeSelect = h(
    'select',
    {
      class: 'select',
      onChange: (event) => {
        draft.type = event.target.value;
        ctx.render();
      },
    },
    h('option', { value: 'formula', selected: draft.type === 'formula' }, '公式填空（判等价）'),
    h('option', { value: 'numeric', selected: draft.type === 'numeric' }, '数值题（比数值）'),
    h('option', { value: 'choice', selected: draft.type === 'choice' }, '选择题'),
  );

  const subjectInput = h('input', {
    class: 'input',
    type: 'text',
    value: draft.subject,
    placeholder: '材料力学 / 大学物理 / 高等数学',
    list: 'subject-options',
    onInput: (event) => {
      draft.subject = event.target.value;
    },
  });

  const subjects = [...new Set(ctx.state.questions.map((question) => question.subject))];
  const datalist = h(
    'datalist',
    { id: 'subject-options' },
    ...subjects.map((subject) => h('option', { value: subject })),
  );

  const chapterInput = h('input', {
    class: 'input',
    type: 'text',
    value: draft.chapter,
    placeholder: '例如 扭转',
    onInput: (event) => {
      draft.chapter = event.target.value;
    },
  });

  const kpInput = h('input', {
    class: 'input',
    type: 'text',
    value: draft.kp,
    placeholder: '例如 最大切应力',
    onInput: (event) => {
      draft.kp = event.target.value;
    },
  });

  const promptInput = h('textarea', {
    class: 'textarea',
    rows: 2,
    placeholder: '题目原文，例如：写出圆轴扭转时横截面上的最大切应力公式。',
    onInput: (event) => {
      draft.prompt = event.target.value;
    },
  });
  promptInput.value = draft.prompt;

  const lhsInput = h('input', {
    class: 'input',
    type: 'text',
    value: draft.lhs,
    placeholder: '等号左边，例如 σ、τ_max、I_z（可留空）',
    onInput: (event) => {
      draft.lhs = event.target.value;
    },
  });

  const preview = h('div', { class: 'preview preview-small' });
  const updatePreview = () => {
    preview.textContent = '';
    if (!draft.answer.trim()) {
      preview.append(h('span', { class: 'muted' }, '标准答案会在这里预览'));
      return;
    }
    try {
      renderMath(preview, tex(parse(draft.answer)), true);
    } catch (error) {
      preview.append(h('span', { class: 'preview-error' }, error.message));
    }
  };

  const answerInput = h('input', {
    class: 'input input-mono',
    type: 'text',
    value: draft.answer,
    placeholder: '例如 N/A、M*y/I_z、pi^2*E*I/(mu*l)^2',
    onInput: (event) => {
      draft.answer = event.target.value;
      updatePreview();
    },
  });

  const symbolsInput = h('input', {
    class: 'input',
    type: 'text',
    value: draft.symbols,
    placeholder: 'N=轴力; A=横截面积（用分号隔开）',
    onInput: (event) => {
      draft.symbols = event.target.value;
    },
  });

  const choicesInput = h('textarea', {
    class: 'textarea textarea-mono',
    rows: 4,
    placeholder: '一行一个选项，例如：\nsigma_1\nsigma_1 - mu*(sigma_2 + sigma_3)\nsigma_1 - sigma_3',
    onInput: (event) => {
      draft.choices = event.target.value;
    },
  });
  choicesInput.value = draft.choices;

  const answerIndexSelect = h(
    'select',
    {
      class: 'select',
      onChange: (event) => {
        draft.answerIndex = Number(event.target.value);
      },
    },
    ...[...LETTERS].map((letter, index) =>
      h('option', { value: String(index), selected: draft.answerIndex === index }, `第 ${letter} 个选项`),
    ),
  );

  const message = h('p', { class: 'form-message' });

  const save = () => {
    const checked = validateDraft();
    if (!checked.ok) {
      message.textContent = checked.message;
      message.className = 'form-message form-message-error';
      return;
    }
    const added = addQuestion(ctx.state, checked.question);
    if (!added) {
      message.textContent = '保存失败：题目信息不完整。';
      message.className = 'form-message form-message-error';
      return;
    }
    ctx.save();
    resetDraft(true);
    toast('已保存，去练习页就能看到这道题', 'ok');
    ctx.render();
  };

  const form = h(
    'form',
    {
      class: 'card form',
      onSubmit: (event) => {
        event.preventDefault();
        save();
      },
    },
    h('h2', { class: 'panel-title' }, '新增题目'),
    h(
      'div',
      { class: 'form-grid' },
      field('题型', typeSelect),
      field('科目', subjectInput),
      datalist,
      field('章节', chapterInput, '同一科目的章节名要写一致，才会归到一起'),
      field('知识点', kpInput),
    ),
    field('题干', promptInput),
    isChoice
      ? h(
          'div',
          { class: 'form-grid' },
          field('选项（一行一个）', choicesInput, '可以用 sigma_1、sqrt(...) 这种写法，练习时会排版显示'),
          field('正确答案', answerIndexSelect),
        )
      : h(
          'div',
          { class: 'form-grid form-grid-2' },
          field('等号左边', lhsInput, '只做显示用，可以留空'),
          field('标准答案', answerInput, '符号名要和你写的符号提示一致'),
        ),
    !isChoice ? preview : null,
    field('符号提示', symbolsInput, '练习时显示成可点击的小按钮，点一下就把符号写进输入框'),
    message,
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'btn btn-primary', type: 'submit' }, '保存题目'),
      h(
        'button',
        {
          class: 'btn btn-ghost',
          type: 'button',
          onClick: () => {
            resetDraft(false);
            ctx.render();
          },
        },
        '清空表单',
      ),
    ),
  );

  updatePreview();
  return form;
}

// ---- 题目列表 -------------------------------------------------------------

function listCard(ctx) {
  const card = h('section', { class: 'card' });
  const questions = ctx.state.questions;

  card.append(h('h2', { class: 'panel-title' }, '已有题目'));

  if (!questions.length) {
    card.append(h('p', { class: 'muted' }, '还没有题目。上面填一条，或者点「载入示例题」看看效果。'));
    return card;
  }

  const subjects = [...new Set(questions.map((question) => question.subject))];
  for (const subject of subjects) {
    const items = questions.filter((question) => question.subject === subject);
    card.append(h('h3', { class: 'list-heading' }, `${subject} · ${items.length} 题`));

    const chapters = [...new Set(items.map((question) => question.chapter || '未分章'))];
    for (const chapter of chapters) {
      const chapterItems = items.filter((question) => (question.chapter || '未分章') === chapter);
      card.append(h('h4', { class: 'list-subheading' }, `${chapter} · ${chapterItems.length} 题`));

      for (const question of chapterItems) {
        const row = h('div', { class: 'question-row' });
        const main = h('div', { class: 'row-main' });
        const chips = h(
          'div',
          { class: 'chips' },
          h('span', { class: 'chip chip-type' }, questionTypeLabel(question)),
        );
        if (question.kp) chips.append(h('span', { class: 'chip chip-accent' }, question.kp));

        main.append(chips, h('p', { class: 'row-prompt' }, question.prompt));

        if (question.type === 'choice') {
          main.append(
            h(
              'div',
              { class: 'row-answer' },
              h('span', { class: 'muted' }, '正确答案：'),
              h('strong', {}, `${LETTERS[question.answerIndex]} `),
              mathNode(question.choices[question.answerIndex] ?? ''),
            ),
          );
        } else if (question.type === 'multi') {
          const totalPoints = question.steps.reduce((sum, step) => sum + (Number(step.points) || 0), 0);
          main.append(
            h(
              'div',
              { class: 'row-answer' },
              h('span', { class: 'muted' }, '分步：'),
              `${question.steps.length} 个得分点 · 满分 ${totalPoints}`,
            ),
          );
        } else if (question.type === 'target') {
          main.append(
            h(
              'div',
              { class: 'row-answer' },
              h('span', { class: 'muted' }, '计算题：'),
              `${question.targets.length} 个可求量 · 公式 / 方程组分步`,
            ),
          );
        } else if (question.type === 'system') {
          main.append(
            h(
              'div',
              { class: 'row-answer' },
              h('span', { class: 'muted' }, '方程组：'),
              `${question.equations.length} 个方程 · ${question.unknowns.length} 个未知量`,
            ),
          );
        } else {
          const answerLine = h('div', { class: 'row-answer' }, h('span', { class: 'muted' }, '答案：'));
          if (question.lhs) answerLine.append(mathNode(question.lhs), h('span', { class: 'muted' }, ' = '));
          answerLine.append(mathNode(question.answer));
          main.append(answerLine);
        }

        row.append(
          main,
          h(
            'button',
            {
              class: 'btn btn-ghost btn-danger',
              onClick: () => {
                if (!confirm('删除这道题？相关的作答记录也会一起删掉。')) return;
                removeQuestion(ctx.state, question.id);
                ctx.save();
                toast('已删除', 'ok');
                ctx.render();
              },
            },
            '删除',
          ),
        );
        card.append(row);
      }
    }
  }

  return card;
}
