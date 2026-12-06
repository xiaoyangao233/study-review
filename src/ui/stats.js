// ---------------------------------------------------------------------------
// 统计页：正确率、分科目表现、最近作答、错题本。
// 数据全部来自 store.statsFor()，这里只负责画。
// ---------------------------------------------------------------------------
import { h, mathNode } from './dom.js';
import { statsFor } from '../store.js';
import { startWrongOnly } from './practice.js';

export function renderStats(root, ctx) {
  root.textContent = '';

  if (!ctx.state.questions.length) {
    root.append(
      h(
        'section',
        { class: 'card empty' },
        h('h2', {}, '还没有可以统计的东西'),
        h('p', {}, '先去题库录题，再到练习页做几道。'),
        h(
          'div',
          { class: 'actions' },
          h('button', { class: 'btn btn-primary', onClick: () => ctx.go('library') }, '去题库'),
        ),
      ),
    );
    return;
  }

  const stats = statsFor(ctx.state);
  root.append(overview(stats), subjectsTable(stats), recentList(stats), wrongList(stats, ctx));
}

function metric(label, value, sub) {
  return h(
    'div',
    { class: 'metric' },
    h('span', { class: 'metric-label' }, label),
    h('strong', { class: 'metric-value' }, value),
    sub ? h('span', { class: 'metric-sub' }, sub) : null,
  );
}

function overview(stats) {
  return h(
    'section',
    { class: 'panel metrics' },
    metric('题目', String(stats.questions), '道'),
    metric('作答', String(stats.answered), '次'),
    metric('正确率', `${Math.round(stats.accuracy * 100)}%`, `${stats.correct} 次正确`),
    metric('错题', String(stats.wrongQuestions.length), '道待复习'),
  );
}

function subjectsTable(stats) {
  const table = h(
    'table',
    { class: 'table' },
    h(
      'thead',
      {},
      h('tr', {}, h('th', {}, '科目'), h('th', {}, '题数'), h('th', {}, '作答'), h('th', {}, '正确率')),
    ),
  );
  const body = h('tbody');
  for (const subject of stats.subjects) {
    const rate = subject.answered ? `${Math.round((subject.correct / subject.answered) * 100)}%` : '—';
    body.append(
      h(
        'tr',
        {},
        h('td', {}, subject.subject),
        h('td', {}, String(subject.questions)),
        h('td', {}, String(subject.answered)),
        h('td', {}, rate),
      ),
    );
  }
  table.append(body);

  return h('section', { class: 'card' }, h('h2', { class: 'panel-title' }, '分科目表现'), table);
}

function formatTime(timestamp) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function recentList(stats) {
  const card = h('section', { class: 'card' }, h('h2', { class: 'panel-title' }, '最近作答'));
  if (!stats.recent.length) {
    card.append(h('p', { class: 'muted' }, '还没有作答记录，去练习页做一道试试。'));
    return card;
  }

  const list = h('div', { class: 'recent-list' });
  for (const record of stats.recent) {
    const mark = record.verdict === 'correct' ? '✓' : record.verdict === 'wrong' ? '✗' : '？';
    list.append(
      h(
        'div',
        { class: `recent-item recent-${record.verdict}` },
        h('span', { class: 'recent-mark' }, mark),
        h('span', { class: 'recent-prompt' }, record.question.prompt),
        h('span', { class: 'recent-time' }, formatTime(record.at)),
      ),
    );
  }
  card.append(list);
  return card;
}

function wrongList(stats, ctx) {
  const card = h(
    'section',
    { class: 'card' },
    h('h2', { class: 'panel-title' }, `错题本（${stats.wrongQuestions.length}）`),
  );

  if (!stats.wrongQuestions.length) {
    card.append(h('p', { class: 'muted' }, '还没有错题。'));
    return card;
  }

  const list = h('div', { class: 'wrong-list' });
  for (const question of stats.wrongQuestions.slice(0, 20)) {
    const row = h('div', { class: 'question-row' });
    const main = h('div', { class: 'row-main' });
    main.append(
      h(
        'div',
        { class: 'chips' },
        h('span', { class: 'chip' }, question.subject),
        question.chapter ? h('span', { class: 'chip' }, question.chapter) : null,
      ),
      h('p', { class: 'row-prompt' }, question.prompt),
    );
    main.append(
      h(
        'div',
        { class: 'row-answer' },
        h('span', { class: 'muted' }, '答案：'),
        question.type === 'choice'
          ? (question.choices[question.answerIndex] ?? '')
          : question.type === 'multi'
            ? `${question.steps.length} 个得分点`
            : mathNode(question.answer),
      ),
    );
    row.append(main);
    list.append(row);
  }
  card.append(list);

  const actions = h(
    'div',
    { class: 'actions' },
    h('button', { class: 'btn btn-primary', onClick: () => startWrongOnly(ctx) }, '开始练错题'),
    h(
      'button',
      {
        class: 'btn btn-ghost',
        onClick: () => {
          if (!confirm('清空全部作答记录？题目会保留。')) return;
          ctx.state.records = [];
          ctx.save();
          ctx.render();
        },
      },
      '清空作答记录',
    ),
  );
  card.append(actions);
  return card;
}
