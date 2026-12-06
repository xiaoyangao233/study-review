// ---------------------------------------------------------------------------
// 数值求值：给 AST 和一组变量的值，算出结果。
// 判题时“代几组数进去比一比”就靠它。
//
// 约定：
//   pi 是常数 3.14159…
//   ln 是自然对数，log / lg 是以 10 为底（国内教材习惯），exp 是 e 的幂
//   定义域不对时（sqrt(-1)、ln(-2)、除以 0）返回 NaN / Infinity，由调用方决定怎么办
// ---------------------------------------------------------------------------

const FUNCS = {
  sqrt: { arity: 1, fn: Math.sqrt },
  sin: { arity: 1, fn: Math.sin },
  cos: { arity: 1, fn: Math.cos },
  tan: { arity: 1, fn: Math.tan },
  ln: { arity: 1, fn: Math.log },
  log: { arity: 1, fn: Math.log10 },
  lg: { arity: 1, fn: Math.log10 },
  exp: { arity: 1, fn: Math.exp },
  abs: { arity: 1, fn: Math.abs },
};

export function evaluate(node, env = {}) {
  switch (node.type) {
    case 'num':
      return node.value;
    case 'const':
      if (node.name === 'pi') return Math.PI;
      throw new Error(`不认识的常数：${node.name}`);
    case 'sym': {
      if (!(node.name in env)) throw new Error(`没有给符号 ${node.name} 赋值`);
      return env[node.name];
    }
    case 'unary':
      return -evaluate(node.operand, env);
    case 'binary': {
      const left = evaluate(node.left, env);
      const right = evaluate(node.right, env);
      switch (node.op) {
        case '+':
          return left + right;
        case '-':
          return left - right;
        case '*':
          return left * right;
        case '/':
          return left / right;
        case '^':
          return Math.pow(left, right);
        default:
          throw new Error(`不认识的运算符：${node.op}`);
      }
    }
    case 'call': {
      const func = FUNCS[node.name];
      if (!func) throw new Error(`不认识的函数：${node.name}`);
      if (node.args.length !== func.arity) {
        throw new Error(`${node.name} 需要 ${func.arity} 个参数，现在给了 ${node.args.length} 个`);
      }
      return func.fn(...node.args.map((arg) => evaluate(arg, env)));
    }
    default:
      throw new Error(`未知的节点类型：${node.type}`);
  }
}

export const FUNCTION_NAMES = Object.keys(FUNCS);
