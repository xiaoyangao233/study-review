// ---------------------------------------------------------------------------
// 一些 DOM 小工具。手写 createElement 太啰嗦，所以写了 h()：
//
//   h('div', { class: 'card' }, h('h2', {}, '标题'), '正文')
//
// 只支持我们真用得上的几种 props：class、style（对象）、data-*、onClick 这类事件、
// 其余当普通 attribute。够用就行，不用像 React 那样完整。
// ---------------------------------------------------------------------------
import { parse } from '../core/parser.js';
import { tex } from '../core/latex.js';

export function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);

  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') element.className = value;
    else if (key === 'style' && typeof value === 'object') Object.assign(element.style, value);
    else if (key === 'dataset') Object.assign(element.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') {
      element.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value === true) element.setAttribute(key, '');
    else element.setAttribute(key, value);
  }

  append(element, children);
  return element;
}

export function append(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return parent;
}

export function clear(node) {
  node.textContent = '';
  return node;
}

let katexWarned = false;

// 把一段 LaTeX 渲染进 target。KaTeX 没加载成功时降级显示源码，不抛错。
export function renderMath(target, latex, displayMode = false) {
  target.textContent = '';
  target.classList.remove('math-raw');

  const katex = globalThis.katex;
  if (katex?.render) {
    try {
      katex.render(latex, target, { displayMode, throwOnError: false, strict: false, trust: false });
      return true;
    } catch (error) {
      console.warn('KaTeX 渲染失败：', error);
    }
  } else if (!katexWarned) {
    katexWarned = true;
    console.warn('KaTeX 没有加载成功，公式会显示成源码。检查 vendor/katex/ 是否完整。');
  }

  target.textContent = latex;
  target.classList.add('math-raw');
  return false;
}

// 把用户写的表达式文本变成排版好的公式节点；解析不了就原样显示。
export function mathNode(text, { display = false, className = '' } = {}) {
  const span = h('span', { class: `math ${className}`.trim() });
  const source = String(text ?? '').trim();
  if (!source) {
    span.textContent = '—';
    return span;
  }
  try {
    renderMath(span, tex(parse(source)), display);
  } catch {
    span.textContent = source;
    span.classList.add('math-raw');
  }
  return span;
}

export function badge(verdict) {
  const map = {
    correct: { text: '✓ 正确', className: 'badge-correct' },
    wrong: { text: '✗ 错误', className: 'badge-wrong' },
    unknown: { text: '？ 没法自动判断', className: 'badge-unknown' },
    partial: { text: '◐ 部分正确', className: 'badge-partial' },
  };
  const info = map[verdict] ?? map.unknown;
  return h('span', { class: `badge ${info.className}` }, info.text);
}

// 解析 “N=轴力; A=横截面积” 这种符号说明
export function parseSymbols(text) {
  return String(text ?? '')
    .split(/[;；,，]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const index = part.indexOf('=');
      if (index === -1) return { name: part, desc: '' };
      return { name: part.slice(0, index).trim(), desc: part.slice(index + 1).trim() };
    })
    .filter((item) => item.name);
}

let toastTimer = null;

export function toast(message, kind = 'info') {
  let box = document.querySelector('.toast');
  if (!box) {
    box = h('div', { class: 'toast' });
    document.body.append(box);
  }
  box.textContent = message;
  box.className = `toast toast-${kind} toast-show`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    box.classList.remove('toast-show');
  }, 2400);
}
