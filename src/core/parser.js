// ---------------------------------------------------------------------------
// 语法分析（parser）：递归下降。把 token 序列变成一个 AST（语法树）。
//
// 表达式文法（优先级从低到高）：
//
//   expression := term (('+' | '-') term)*
//   term       := unary (('*' | '/') unary | <隐式乘法>) *
//   unary      := ('+' | '-') unary | power
//   power      := primary ('^' unary)?          ← 右结合：2^3^2 = 2^(3^2)
//   primary    := 数字 | 常数 | 符号 | 函数 '(' 参数列表 ')' | '(' expression ')'
//
// 递归下降的诀窍：每一层函数只负责自己那一档优先级，遇到更高优先级的
// 东西就调用下一层。这样写出来和文法几乎一一对应，好读也好改。
// ---------------------------------------------------------------------------
import { tokenize } from './tokenizer.js';
import { ParseError } from './errors.js';

// 判断这个 token 能不能开始一个“乘数”，用来识别隐式乘法（2x、2(x+1)、bh）
function startsPrimary(token) {
  return (
    token.type === 'num' ||
    token.type === 'const' ||
    token.type === 'ident' ||
    token.type === 'func' ||
    token.type === 'lparen'
  );
}

export function parse(source) {
  const tokens = tokenize(source);
  let cursor = 0;

  const peek = () => tokens[cursor];
  const advance = () => tokens[cursor++];

  function expect(type, message) {
    if (peek().type !== type) throw new ParseError(message, peek().pos);
    return advance();
  }

  function parseExpression() {
    let node = parseTerm();
    while (peek().type === 'op' && (peek().op === '+' || peek().op === '-')) {
      const op = advance().op;
      node = { type: 'binary', op, left: node, right: parseTerm() };
    }
    return node;
  }

  function parseTerm() {
    let node = parseUnary();
    for (;;) {
      const token = peek();
      if (token.type === 'op' && (token.op === '*' || token.op === '/')) {
        const op = advance().op;
        node = { type: 'binary', op, left: node, right: parseUnary() };
        continue;
      }
      if (startsPrimary(token)) {
        // 隐式乘法：2x → 2*x    (a+b)(a-b) → (a+b)*(a-b)
        node = { type: 'binary', op: '*', left: node, right: parseUnary(), implicit: true };
        continue;
      }
      return node;
    }
  }

  function parseUnary() {
    const token = peek();
    if (token.type === 'op' && (token.op === '-' || token.op === '+')) {
      advance();
      const operand = parseUnary();
      return token.op === '-' ? { type: 'unary', op: '-', operand } : operand;
    }
    return parsePower();
  }

  function parsePower() {
    const base = parsePrimary();
    if (peek().type === 'op' && peek().op === '^') {
      advance();
      // 指数这一侧再走 unary，于是 x^-1、x^(a+b)、2^3^2 都对
      const exponent = parseUnary();
      return { type: 'binary', op: '^', left: base, right: exponent };
    }
    return base;
  }

  function parsePrimary() {
    const token = advance();
    switch (token.type) {
      case 'num':
        return { type: 'num', value: token.value };
      case 'const':
        return { type: 'const', name: token.name };
      case 'ident':
        return { type: 'sym', name: token.name };
      case 'func': {
        expect('lparen', `${token.name} 后面要用括号，比如 ${token.name}(x)`);
        const args = [];
        if (peek().type !== 'rparen') {
          args.push(parseExpression());
          while (peek().type === 'comma') {
            advance();
            args.push(parseExpression());
          }
        }
        expect('rparen', '少了一个右括号 “)”');
        return { type: 'call', name: token.name, args };
      }
      case 'lparen': {
        const inner = parseExpression();
        expect('rparen', '少了一个右括号 “)”');
        return inner;
      }
      case 'eof':
        throw new ParseError('表达式不完整，后面还缺东西', token.pos);
      default:
        throw new ParseError('这里不应该出现这个符号', token.pos);
    }
  }

  const ast = parseExpression();
  if (peek().type !== 'eof') {
    throw new ParseError('这里多了一个符号，检查一下括号是不是配对', peek().pos);
  }
  return ast;
}
