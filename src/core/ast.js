// ---------------------------------------------------------------------------
// AST（抽象语法树）的小工具：遍历、取符号、格式化成字符串、数节点。
// 这里的 format() 输出的是一段“标准写法”的文本，主要用途是当比较用的 key。
// （真正的可视化交给 latex.js + KaTeX）
// ---------------------------------------------------------------------------

export function formatNumber(value) {
  if (!Number.isFinite(value)) return String(value);
  if (Number.isInteger(value)) return String(value);
  // 保留 12 位有效数字，避免 0.30000000000000004 这种浮点尾巴
  return String(Number(value.toPrecision(12)));
}

export function walk(node, visit) {
  visit(node);
  switch (node.type) {
    case 'unary':
      walk(node.operand, visit);
      break;
    case 'call':
      node.args.forEach((arg) => walk(arg, visit));
      break;
    case 'binary':
      walk(node.left, visit);
      walk(node.right, visit);
      break;
    default:
      break;
  }
}

export function symbolsOf(node) {
  const names = new Set();
  walk(node, (n) => {
    if (n.type === 'sym') names.add(n.name);
  });
  return names;
}

export function size(node) {
  let count = 0;
  walk(node, () => {
    count += 1;
  });
  return count;
}

const isSum = (node) => node.type === 'binary' && (node.op === '+' || node.op === '-');
const isProduct = (node) => node.type === 'binary' && node.op === '*';

// 带最少括号的文本化
export function format(node) {
  switch (node.type) {
    case 'num':
      return formatNumber(node.value);
    case 'const':
    case 'sym':
      return node.name;
    case 'unary': {
      const inner = format(node.operand);
      return `-${isSum(node.operand) || node.operand.type === 'unary' ? `(${inner})` : inner}`;
    }
    case 'call':
      return `${node.name}(${node.args.map(format).join(', ')})`;
    case 'binary': {
      const left = format(node.left);
      const right = format(node.right);
      switch (node.op) {
        case '+':
          return `${left} + ${right}`;
        case '-':
          return `${left} - ${isSum(node.right) ? `(${right})` : right}`;
        case '*':
          return `${isSum(node.left) ? `(${left})` : left}*${isSum(node.right) || (node.right.type === 'binary' && node.right.op === '/') ? `(${right})` : right}`;
        case '/':
          return `${isSum(node.left) ? `(${left})` : left}/${isProduct(node.right) || isSum(node.right) || (node.right.type === 'binary' && node.right.op === '/') ? `(${right})` : right}`;
        case '^':
          return `${isSum(node.left) || node.left.type === 'binary' || node.left.type === 'unary' ? `(${left})` : left}^${isSum(node.right) || node.right.type === 'binary' || node.right.type === 'unary' ? `(${right})` : right}`;
        default:
          return `${left}${node.op}${right}`;
      }
    }
    default:
      return String(node);
  }
}
