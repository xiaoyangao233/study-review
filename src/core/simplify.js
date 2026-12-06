// ---------------------------------------------------------------------------
// 化简（simplify）：把 AST 整理成一种“更规范”的形状。
//
// 它只做绝对安全、不改变数值的变换：
//   1. 常数折叠         2*3+1        → 7
//   2. 展平加法          a+(b+c)      → a+b+c
//   3. 合并同类项        2*x+3*x      → 5*x
//   4. 去掉多余的东西    x*1, x^1, 1*x → x；x^0 → 1
//   5. 负号下放          -(a+b)       → -a-b
//   6. 单向展开          2*(x+y)      → 2*x+2*y（只展开一层，防止爆炸）
//
// 它**故意不做**的事：给乘法因子排序、合并 a*a 成 a^2、三角恒等式化简。
// 这些留给判题时的“代入数值比较”去兜底——这也是本项目的核心思路：
// 结构上化简不动的东西，只要数值处处相等，就算等价。
//
// 注意：化简结果只用于显示和“快速判等”，判题正确性最终靠 judge.js 的抽样。
// ---------------------------------------------------------------------------
import { format, size } from './ast.js';
import { evaluate } from './evaluate.js';

const MAX_NODES = 160;

const num = (value) => ({ type: 'num', value });
const isSum = (node) => node.type === 'binary' && (node.op === '+' || node.op === '-');
const isProduct = (node) => node.type === 'binary' && node.op === '*';

export function simplify(node) {
  const expanded = simp(node, 0, true);
  if (size(expanded) <= MAX_NODES) return expanded;
  // 展开后太长了就退回不展开的版本
  return simp(node, 0, false);
}

function simp(node, depth, expand) {
  if (depth > 16) return node;

  switch (node.type) {
    case 'num':
    case 'const':
    case 'sym':
      return node;

    case 'unary': {
      const operand = simp(node.operand, depth + 1, expand);
      if (operand.type === 'num') return num(-operand.value);
      if (operand.type === 'unary') return operand.operand; // --x → x
      if (isSum(operand)) return rebuildSum(flipTerms(collectTerms(operand)));
      return { type: 'unary', op: '-', operand };
    }

    case 'call': {
      const args = node.args.map((arg) => simp(arg, depth + 1, expand));
      if (args.length === 1 && args[0].type === 'num') {
        if (node.name === 'sqrt') {
          const value = Math.sqrt(args[0].value);
          if (Number.isInteger(value)) return num(value);
        }
        if (node.name === 'abs') return num(Math.abs(args[0].value));
      }
      return { ...node, args };
    }

    case 'binary': {
      switch (node.op) {
        case '+':
        case '-':
          return rebuildSum(
            collectTerms(node).map((term) => ({
              node: simp(term.node, depth + 1, expand),
              neg: term.neg,
            })),
          );
        case '*': {
          const factors = collectFactors(node).map((factor) => simp(factor, depth + 1, expand));
          return rebuildProduct(factors, expand, depth);
        }
        case '/': {
          const left = simp(node.left, depth + 1, expand);
          const right = simp(node.right, depth + 1, expand);
          if (right.type === 'num') {
            if (right.value === 1) return left;
            if (right.value === 0) return num(Number.NaN);
            if (left.type === 'num') return num(left.value / right.value);
          }
          if (left.type === 'num' && left.value === 0) return num(0);
          return { type: 'binary', op: '/', left, right };
        }
        case '^': {
          const base = simp(node.left, depth + 1, expand);
          const exponent = simp(node.right, depth + 1, expand);
          if (exponent.type === 'num') {
            if (exponent.value === 1) return base;
            if (exponent.value === 0) return num(1);
            if (base.type === 'num' && Number.isInteger(exponent.value) && Math.abs(exponent.value) <= 8) {
              return num(Math.pow(base.value, exponent.value));
            }
          }
          if (base.type === 'num' && base.value === 1) return num(1);
          return { type: 'binary', op: '^', left: base, right: exponent };
        }
        default:
          return node;
      }
    }

    default:
      return node;
  }
}

// ---- 加法 -----------------------------------------------------------------

// a + (b - c)  →  [{a, neg:false}, {b, neg:false}, {c, neg:true}]
function collectTerms(node, neg = false) {
  if (node.type === 'binary' && node.op === '+') {
    return [...collectTerms(node.left, neg), ...collectTerms(node.right, neg)];
  }
  if (node.type === 'binary' && node.op === '-') {
    return [...collectTerms(node.left, neg), ...collectTerms(node.right, !neg)];
  }
  return [{ node, neg }];
}

function flipTerms(terms) {
  return terms.map((term) => ({ node: term.node, neg: !term.neg }));
}

// 从一项里拆出数字系数：2*x → {coef:2, base:x}；x → {coef:1, base:x}；5 → {coef:5, base:null}
function coefficientOf(node) {
  if (node.type === 'num') return { coef: node.value, base: null };
  if (node.type === 'unary') {
    const inner = coefficientOf(node.operand);
    return { coef: -inner.coef, base: inner.base };
  }
  if (node.type === 'binary' && node.op === '*') {
    const left = coefficientOf(node.left);
    if (left.base === null) {
      const right = coefficientOf(node.right);
      return { coef: left.coef * right.coef, base: right.base };
    }
  }
  return { coef: 1, base: node };
}

const mulNum = (coef, base) =>
  coef === 1 ? base : { type: 'binary', op: '*', left: num(coef), right: base };

function rebuildSum(terms) {
  // 先把里面的加法再展平一次（子项化简后可能又变成加法）
  const flat = [];
  for (const term of terms) {
    for (const inner of collectTerms(term.node, term.neg)) flat.push(inner);
  }

  const parts = [];
  const groups = new Map();
  let constant = 0;

  for (const term of flat) {
    const { coef, base } = coefficientOf(term.node);
    const signed = (term.neg ? -1 : 1) * coef;
    if (!base) {
      constant += signed;
      continue;
    }
    const key = format(base);
    const group = groups.get(key);
    if (group) group.coef += signed;
    else groups.set(key, { base, coef: signed });
  }

  if (constant !== 0 || groups.size === 0) parts.push({ node: num(constant), sign: 1 });

  for (const group of groups.values()) {
    if (group.coef === 0) continue;
    const sign = group.coef < 0 ? -1 : 1;
    parts.push({ node: mulNum(Math.abs(group.coef), group.base), sign });
  }

  if (parts.length === 0) return num(0);
  if (parts.length === 1)
    return parts[0].sign < 0 ? { type: 'unary', op: '-', operand: parts[0].node } : parts[0].node;

  // 首项是负的会很难看（-a+b），把第一个正项提到前面
  const positiveIndex = parts.findIndex((part) => part.sign > 0);
  if (parts[0].sign < 0 && positiveIndex > 0) {
    const [first] = parts.splice(positiveIndex, 1);
    parts.unshift(first);
  }

  if (parts.every((part) => part.sign < 0)) {
    let sum = parts[0].node;
    for (let i = 1; i < parts.length; i += 1) {
      sum = { type: 'binary', op: '+', left: sum, right: parts[i].node };
    }
    return { type: 'unary', op: '-', operand: sum };
  }

  let out = parts[0].node;
  for (let i = 1; i < parts.length; i += 1) {
    out = { type: 'binary', op: parts[i].sign < 0 ? '-' : '+', left: out, right: parts[i].node };
  }
  return out;
}

// ---- 乘法 -----------------------------------------------------------------

function collectFactors(node) {
  if (node.type === 'binary' && node.op === '*') {
    return [...collectFactors(node.left), ...collectFactors(node.right)];
  }
  return [node];
}

function rebuildProduct(factors, expand, depth) {
  let coef = 1;
  const others = [];

  for (const factor of factors) {
    if (factor.type === 'num') {
      coef *= factor.value;
      continue;
    }
    if (factor.type === 'unary' && factor.op === '-') {
      coef *= -1;
      others.push(factor.operand);
      continue;
    }
    others.push(factor);
  }

  if (coef === 0) return num(0);

  // 单向展开：(x+y)*2 → x*2 + y*2
  if (expand && others.length <= 4) {
    const sumIndex = others.findIndex(isSum);
    if (sumIndex !== -1) {
      const rest = others.filter((_, index) => index !== sumIndex);
      // 注意：数字系数在收集阶段已经被提出来了，展开时要把 coef 发回每一项，
      // 否则 2*(x+3) 会变成 x+3（少乘了 2）——这是最容易写错的地方。
      const factorList = coef === 1 ? rest : [num(coef), ...rest];
      const terms = collectTerms(others[sumIndex]);
      const expandedTerms = terms.map((term) => ({
        node: rebuildProduct([...factorList, term.node], false, depth + 1),
        neg: term.neg,
      }));
      return rebuildSum(expandedTerms);
    }
  }

  const negative = coef < 0;
  const magnitude = Math.abs(coef);

  const parts = [];
  if (magnitude !== 1) parts.push(num(magnitude));
  parts.push(...others);
  if (parts.length === 0) return num(negative ? -1 : 1);

  let out = parts[0];
  for (let i = 1; i < parts.length; i += 1) {
    out = { type: 'binary', op: '*', left: out, right: parts[i] };
  }
  if (!negative) return out;

  // 负号尽量塞进数字里：-1*x → -x
  return out.type === 'num' ? num(-out.value) : { type: 'unary', op: '-', operand: out };
}

// 便于调试/测试
export function simplifyValue(node) {
  return evaluate(simplify(node), {});
}
