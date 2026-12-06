// 光有字符串还不够：我们生成的 LaTeX 得真的能被 KaTeX 渲染出来。
// 这里用 node:vm 把浏览器版 katex.min.js 放进沙箱跑一遍，
// 任何 `\pir` 这类拼错的命令都会在这里被抓住。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

import { parse } from '../src/core/parser.js';
import { tex } from '../src/core/latex.js';

function loadKatex() {
  try {
    const code = readFileSync(new URL('../vendor/katex/katex.min.js', import.meta.url), 'utf8');
    const sandbox = { console, self: {} };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(code, sandbox);
    return sandbox.katex ?? sandbox.self.katex ?? null;
  } catch {
    return null;
  }
}

const katex = loadKatex();

test(
  'latex: 生成的 LaTeX 能被 KaTeX 渲染',
  { skip: katex ? false : '没找到 vendor/katex/katex.min.js' },
  () => {
    const expressions = [
      'N/A',
      'T/W_p',
      'b*h^3/12',
      'pi^2*E*I/(mu*l)^2',
      'k*q/r',
      'q*v*B',
      'M*y/I_z',
      'N*l/(E*A)',
      'sigma_1 - mu*(sigma_2 + sigma_3)',
      'sqrt(sigma_1^2 + sigma_2^2 + sigma_3^2)',
      '2*sqrt(2)+1',
      '(a+b)^2/2',
      'x^-1',
      '-3/4',
      '18',
      'epsilon_t',
      'tau_max',
    ];

    for (const text of expressions) {
      const latex = tex(parse(text));
      assert.doesNotThrow(
        () => katex.renderToString(latex, { throwOnError: true, strict: false }),
        `${text} 生成的 LaTeX 渲染失败：${latex}`,
      );
    }
  },
);
