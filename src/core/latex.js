// ---------------------------------------------------------------------------
// 把 AST 变成 LaTeX 字符串，交给 KaTeX 渲染。
//
// 这里有个取舍：不能直接拿用户输入的原文去渲染，因为 "N*l/(E*A)" 不是 LaTeX。
// 先解析成 AST，再按数学排版习惯重新生成 LaTeX，才能得到漂亮的分数和上下标。
//
//   N*l/(E*A)   →   \frac{N \cdot l}{E \cdot A}
//   b*h^3/12    →   \frac{b \cdot h^{3}}{12}
//   sigma_1     →   \sigma_{1}
// ---------------------------------------------------------------------------
import { formatNumber } from './ast.js';

export const GREEK_TEX = {
  alpha: '\\alpha',
  beta: '\\beta',
  gamma: '\\gamma',
  delta: '\\delta',
  epsilon: '\\epsilon',
  varepsilon: '\\varepsilon',
  zeta: '\\zeta',
  eta: '\\eta',
  theta: '\\theta',
  iota: '\\iota',
  kappa: '\\kappa',
  lambda: '\\lambda',
  mu: '\\mu',
  nu: '\\nu',
  xi: '\\xi',
  pi: '\\pi',
  rho: '\\rho',
  sigma: '\\sigma',
  tau: '\\tau',
  upsilon: '\\upsilon',
  phi: '\\phi',
  varphi: '\\varphi',
  chi: '\\chi',
  psi: '\\psi',
  omega: '\\omega',
  Gamma: '\\Gamma',
  Delta: '\\Delta',
  Theta: '\\Theta',
  Lambda: '\\Lambda',
  Xi: '\\Xi',
  Pi: '\\Pi',
  Sigma: '\\Sigma',
  Upsilon: '\\Upsilon',
  Phi: '\\Phi',
  Psi: '\\Psi',
  Omega: '\\Omega',
};

const FUNC_TEX = {
  sqrt: null, // 单独处理
  sin: '\\sin',
  cos: '\\cos',
  tan: '\\tan',
  ln: '\\ln',
  log: '\\log',
  lg: '\\lg',
  exp: '\\exp',
  abs: null,
};

const PREC = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 3 };

function precedenceOf(node) {
  if (node.type === 'binary') return PREC[node.op] ?? 4;
  if (node.type === 'unary') return 3;
  return 5;
}

const isNumber = (node) => node.type === 'num';
const isAtom = (node) => node.type === 'num' || node.type === 'const' || node.type === 'sym';

function symbolTex(name) {
  const underscore = name.indexOf('_');
  const base = underscore === -1 ? name : name.slice(0, underscore);
  const sub = underscore === -1 ? '' : name.slice(underscore + 1);

  let baseTex;
  if (GREEK_TEX[base]) baseTex = GREEK_TEX[base];
  else if (base.length > 1) baseTex = `\\mathrm{${base}}`;
  else baseTex = base;

  if (!sub) return baseTex;
  return `${baseTex}_{${subTex(sub)}}`;
}

function subTex(sub) {
  if (GREEK_TEX[sub]) return GREEK_TEX[sub];
  if (/^[0-9]+$/.test(sub)) return sub;
  // 单个字母按数学习惯用斜体：W_p → W_{p}
  if (/^[A-Za-z]$/.test(sub)) return sub;
  // 多个字母（max、cr、eff 这种词）用正体，不然会看成几个变量相乘
  if (/^[A-Za-z0-9]+$/.test(sub)) return `\\mathrm{${sub}}`;
  return `\\text{${sub}}`;
}

// 能不能和旁边的东西“贴着写”（不加 \cdot）：原子、函数调用、乘方，以及它们组成的乘积
function isSimpleFactor(node) {
  if (isAtom(node) || node.type === 'call') return true;
  if (node.type === 'binary') {
    if (node.op === '^') return true;
    if (node.op === '*') return isSimpleFactor(node.left) && isSimpleFactor(node.right);
  }
  return false;
}

// 拼接两段 LaTeX。左边的命令（\pi、\sigma）不能直接贴字母，
// 否则 \pi+r 会拼成 "\pir"，KaTeX 会当成一个不存在的命令而报错。
function joinTex(left, right) {
  if (/\\[A-Za-z]+$/.test(left) && /^[A-Za-z]/.test(right)) return `${left} ${right}`;
  return `${left}${right}`;
}

function multiplyTex(node) {
  const left = tex(node.left, 2);
  const right = tex(node.right, 2);
  const l = node.left;
  const r = node.right;

  // 2x、2\pi、2\sqrt{2}：数字后面直接跟，读起来最自然
  if (isNumber(l) && !isNumber(r)) return joinTex(left, right);
  if (isNumber(l) && isNumber(r)) return `${left} \\cdot ${right}`;
  // Nl、Iy、qvB：能贴着写的就贴着写
  if (isSimpleFactor(l) && isSimpleFactor(r)) return joinTex(left, right);
  return `${left} \\cdot ${right}`;
}

export function tex(node, parentPrec = 0) {
  let out;

  switch (node.type) {
    case 'num':
      out = formatNumber(node.value);
      break;

    case 'const':
      out = node.name === 'pi' ? '\\pi' : node.name;
      break;

    case 'sym':
      out = symbolTex(node.name);
      break;

    case 'unary':
      out = `-${tex(node.operand, 2)}`;
      break;

    case 'call': {
      const name = node.name;
      if (name === 'sqrt' && node.args.length === 1) {
        out = `\\sqrt{${tex(node.args[0], 0)}}`;
        break;
      }
      if (name === 'abs' && node.args.length === 1) {
        out = `\\left|${tex(node.args[0], 0)}\\right|`;
        break;
      }
      const command = FUNC_TEX[name] ?? `\\operatorname{${name}}`;
      out = `${command}\\left(${node.args.map((arg) => tex(arg, 0)).join(', ')}\\right)`;
      break;
    }

    case 'binary': {
      switch (node.op) {
        case '+':
          out = `${tex(node.left, 1)} + ${tex(node.right, 1)}`;
          break;
        case '-':
          out = `${tex(node.left, 1)} - ${tex(node.right, 2)}`;
          break;
        case '*':
          out = multiplyTex(node);
          break;
        case '/':
          out = `\\frac{${tex(node.left, 0)}}{${tex(node.right, 0)}}`;
          break;
        case '^': {
          const base =
            node.left.type === 'binary' || node.left.type === 'unary'
              ? `\\left(${tex(node.left, 0)}\\right)`
              : tex(node.left, 5);
          out = `${base}^{${tex(node.right, 0)}}`;
          break;
        }
        default:
          out = `${tex(node.left, 0)}${node.op}${tex(node.right, 0)}`;
      }
      break;
    }

    default:
      out = '';
  }

  if (precedenceOf(node) < parentPrec) return `\\left(${out}\\right)`;
  return out;
}
