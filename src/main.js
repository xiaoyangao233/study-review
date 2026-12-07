// ---------------------------------------------------------------------------
// 入口：决定显示哪个标签页，并把 state / 保存 / 跳转 三样东西交给各个视图。
//
// 页面切换用 URL 的 hash（#practice、#library、#stats），
// 好处是刷新后还停在原来的页面，也方便直接分享某个页面。
// ---------------------------------------------------------------------------
import { loadBank, saveState } from './store.js';
import { h } from './ui/dom.js';
import { renderPractice, startWrongOnly } from './ui/practice.js';
import { renderLibrary } from './ui/library.js';
import { renderStats } from './ui/stats.js';

// 先读题库文件（data/questions.json + data/local/questions.json），再和 localStorage 合并。
// 文件不存在 / 离线 / 没有 data/local 都会自动退回本地题库。
const state = await loadBank();

const TABS = [
  ['practice', '练习'],
  ['library', '题库'],
  ['stats', '统计'],
];

const view = document.getElementById('view');
const nav = document.getElementById('tabs');

const ctx = {
  state,
  root: view,
  startWrongOnly,
  save() {
    saveState(state);
  },
  go(tab) {
    if (location.hash === `#${tab}`) render();
    else location.hash = `#${tab}`;
  },
  render() {
    render();
  },
};

function currentTab() {
  const name = location.hash.replace(/^#/, '');
  return TABS.some(([key]) => key === name) ? name : 'practice';
}

function renderNav(active) {
  nav.textContent = '';
  for (const [key, label] of TABS) {
    nav.append(
      h(
        'button',
        {
          class: `tab${key === active ? ' active' : ''}`,
          type: 'button',
          onClick: () => {
            location.hash = `#${key}`;
          },
        },
        label,
      ),
    );
  }
}

function render() {
  const tab = currentTab();
  renderNav(tab);
  view.textContent = '';
  ctx.root = view;

  if (tab === 'library') renderLibrary(view, ctx);
  else if (tab === 'stats') renderStats(view, ctx);
  else renderPractice(view, ctx);
}

window.addEventListener('hashchange', render);
render();
