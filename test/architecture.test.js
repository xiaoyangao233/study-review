// ---------------------------------------------------------------------------
// 架构约束测试：每个模块只能做自己的事。
//
// 规则（改了代码就会在这里报错）：
//   1. core/ 只能 import core/，不能碰 DOM / localStorage
//   2. store.js 只能 import core/，不碰 DOM
//   3. ui/ 只能 import core/、store.js、sample.js、./dom.js；ui 之间不互相 import
//   4. main.js 负责组装：可以 import store 和所有 ui
//   5. server.js 只碰 node: 内置模块
//   6. ui 不直接读写 localStorage（必须走 store）
//   7. src/ 内部没有循环依赖
// ---------------------------------------------------------------------------
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const ROOT = resolve(SRC, '..');

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.name.endsWith('.js') || entry.name.endsWith('.mjs') ? [full] : [];
  });
}

const FILES = walk(SRC);
const rel = (file) => relative(ROOT, file).split(sep).join('/');

function importsOf(code) {
  const specs = new Set();
  const patterns = [/\bfrom\s+['"]([^'"]+)['"]/g, /\bimport\s+['"]([^'"]+)['"]/g];
  for (const pattern of patterns) {
    for (const match of code.matchAll(pattern)) specs.add(match[1]);
  }
  return [...specs];
}

function stripComments(code) {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:)])\/\/.*$/gm, '$1');
}

function resolveSpec(file, spec) {
  if (!spec.startsWith('.')) return null;
  return resolve(dirname(file), spec);
}

function inside(file, dir) {
  const target = relative(dir, file);
  return target && !target.startsWith('..') && !target.startsWith(sep);
}

const source = new Map(FILES.map((file) => [rel(file), readFileSync(file, 'utf8')]));

test('core/ 只依赖 core/，不碰浏览器', () => {
  const offenders = [];
  for (const file of FILES) {
    if (!inside(file, join(SRC, 'core'))) continue;

    const code = stripComments(source.get(rel(file)));
    if (/\b(document|window|localStorage|sessionStorage)\b/.test(code)) {
      offenders.push(`${rel(file)}：core 里出现了浏览器全局对象`);
    }
    for (const spec of importsOf(source.get(rel(file)))) {
      const target = resolveSpec(file, spec);
      if (!target || !inside(target, join(SRC, 'core'))) {
        offenders.push(`${rel(file)}：import '${spec}' 越出了 core/`);
      }
    }
  }
  assert.deepEqual(offenders, [], offenders.join('\n'));
});

test('store.js 只依赖 core/，不碰 DOM', () => {
  const file = join(SRC, 'store.js');
  const code = stripComments(source.get(rel(file)));
  assert.ok(!/\b(document|window)\b/.test(code), 'store.js 里出现了 DOM 引用');

  for (const spec of importsOf(source.get(rel(file)))) {
    const target = resolveSpec(file, spec);
    assert.ok(target && inside(target, join(SRC, 'core')), `store.js：import '${spec}' 应该指向 core/`);
  }
});

test('ui/ 只依赖 core/store/sample/dom，ui 之间不互相 import', () => {
  const offenders = [];
  const uiDir = join(SRC, 'ui');

  for (const file of FILES) {
    if (!inside(file, uiDir)) continue;

    for (const spec of importsOf(source.get(rel(file)))) {
      const target = resolveSpec(file, spec);
      const allowed =
        spec === './dom.js' ||
        (target && inside(target, join(SRC, 'core'))) ||
        (target && target === join(SRC, 'store.js')) ||
        (target && target === join(SRC, 'sample.js'));

      if (!allowed) offenders.push(`${rel(file)}：不允许的 import '${spec}'`);
    }

    const code = stripComments(source.get(rel(file)));
    if (/\b(localStorage|sessionStorage)\b/.test(code)) {
      offenders.push(`${rel(file)}：ui 不能直接读写 localStorage，请走 store.js`);
    }
  }

  assert.deepEqual(offenders, [], offenders.join('\n'));
});

test('main.js 负责组装，server.js 只碰 node 内置模块', () => {
  const offenders = [];

  for (const spec of importsOf(source.get('src/main.js'))) {
    const target = resolveSpec(join(SRC, 'main.js'), spec);
    const allowed =
      (target && target === join(SRC, 'store.js')) ||
      (target && target === join(SRC, 'sample.js')) ||
      (target && inside(target, join(SRC, 'ui')));
    if (!allowed) offenders.push(`src/main.js：不允许的 import '${spec}'`);
  }

  for (const spec of importsOf(readFileSync(join(ROOT, 'server.js'), 'utf8'))) {
    if (!spec.startsWith('node:')) offenders.push(`server.js：只能 import node: 模块，出现了 '${spec}'`);
  }

  assert.deepEqual(offenders, [], offenders.join('\n'));
});

test('src/ 内部没有循环依赖', () => {
  const graph = new Map();

  for (const file of FILES) {
    const key = rel(file);
    const deps = importsOf(source.get(key))
      .map((spec) => resolveSpec(file, spec))
      .filter((target) => target && inside(target, SRC))
      .map((target) => rel(target));
    graph.set(key, deps);
  }

  const cycles = [];
  const visiting = new Set();
  const done = new Set();

  function visit(node, stack) {
    if (done.has(node)) return;
    if (visiting.has(node)) {
      cycles.push([...stack, node].join(' -> '));
      return;
    }
    visiting.add(node);
    for (const dep of graph.get(node) ?? []) visit(dep, [...stack, node]);
    visiting.delete(node);
    done.add(node);
  }

  for (const node of graph.keys()) visit(node, []);
  assert.deepEqual(cycles, [], `发现循环依赖：\n${cycles.join('\n')}`);
});
