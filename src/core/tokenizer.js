// ---------------------------------------------------------------------------
// 词法分析（tokenizer）：把一串字符切成一个个有意义的“词”。
//
//   "N*l/(E*A)"  →  [ident N] [op *] [ident l] [op /] [lparen] [ident E] [op *] [ident A] [rparen]
//
// 规则（也就是这个项目支持的书写风格）：
//   数字      3  3.14  .5  1e-3
//   常数      pi  π
//   符号      单个字母 + 可选下标：N  l  I_z  sigma_1  epsilon_t  W_p
//   希腊字母  sigma  epsilon  tau … 或者直接写 σ ε τ
//   函数      sqrt sin cos tan ln log lg exp abs，调用时必须带括号
//   运算符    + - * / ^  ( ) ,
//   连写      2x 和 2*x 一样，My 就是 M*y（隐式乘法在语法分析阶段处理）
//
// 注意 "bh" 会被切成 b 和 h 两个符号，而不是一个叫 bh 的符号——这是故意的，
// 因为工科公式里 bh、Nl、EA 这种连写几乎都是相乘。
// ---------------------------------------------------------------------------
import { GREEK_UNICODE, normalizeText } from './text.js';
import { ParseError } from './errors.js';

export const FUNCTIONS = new Set(['sqrt', 'sin', 'cos', 'tan', 'ln', 'log', 'lg', 'exp', 'abs']);

// 能当“单词”读的希腊字母名（长的排前面，保证 epsilon 不会被读成 e + psi…）
const GREEK_WORDS = [
  'epsilon',
  'omicron',
  'upsilon',
  'lambda',
  'theta',
  'alpha',
  'gamma',
  'delta',
  'sigma',
  'kappa',
  'omega',
  'rho',
  'tau',
  'phi',
  'chi',
  'psi',
  'eta',
  'nu',
  'mu',
  'pi',
  'xi',
  'zeta',
  'iota',
  'beta',
];

const KNOWN_WORDS = [...GREEK_WORDS, ...FUNCTIONS].sort((a, b) => b.length - a.length);

const isLetter = (ch) => /^[A-Za-z]$/.test(ch);
const isDigit = (ch) => /^[0-9]$/.test(ch);
const isSubChar = (ch) => /^[A-Za-z0-9]$/.test(ch) || GREEK_UNICODE.has(ch);

function matchKnownWord(text, index) {
  for (const word of KNOWN_WORDS) {
    if (!text.startsWith(word, index)) continue;
    const next = text[index + word.length];
    // 后面紧跟字母/数字就不算这个词：sinx 不能读成 sin × x，否则报错更迷惑
    if (next !== undefined && (isLetter(next) || isDigit(next))) continue;
    return word;
  }
  return null;
}

// 读取 “_下标”。I_z → I_z；sigma_1 → sigma_1；epsilon_θ → epsilon_theta
function readSubscript(text, index, name) {
  if (text[index] !== '_') return [name, index];
  let cursor = index + 1;
  let sub = '';
  while (cursor < text.length && isSubChar(text[cursor])) {
    sub += GREEK_UNICODE.get(text[cursor]) ?? text[cursor];
    cursor += 1;
  }
  if (!sub) throw new ParseError('下划线 “_” 后面要写下标，比如 I_z', index);
  return [`${name}_${sub}`, cursor];
}

function readNumber(text, index) {
  const start = index;
  let cursor = index;
  while (cursor < text.length && (isDigit(text[cursor]) || text[cursor] === '.')) cursor += 1;

  // 科学计数法：1e-3、2.5E6（只有在 e 后面确实跟数字时才当指数）
  if (cursor < text.length && /[eE]/.test(text[cursor])) {
    let probe = cursor + 1;
    if (text[probe] === '+' || text[probe] === '-') probe += 1;
    if (isDigit(text[probe])) {
      cursor = probe;
      while (cursor < text.length && isDigit(text[cursor])) cursor += 1;
    }
  }

  const raw = text.slice(start, cursor);
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new ParseError(`这个数字看不懂：“${raw}”`, start);
  return [{ type: 'num', value, raw, pos: start }, cursor];
}

export function tokenize(source) {
  const text = normalizeText(source);
  if (!text) throw new ParseError('还没有输入内容', 0);

  const tokens = [];
  let i = 0;

  while (i < text.length) {
    const ch = text[i];

    if (ch === ' ') {
      i += 1;
      continue;
    }

    if (isDigit(ch) || (ch === '.' && isDigit(text[i + 1]))) {
      const [token, next] = readNumber(text, i);
      tokens.push(token);
      i = next;
      continue;
    }

    if (GREEK_UNICODE.has(ch)) {
      let name = GREEK_UNICODE.get(ch);
      let next = i + 1;
      [name, next] = readSubscript(text, next, name);
      tokens.push(name === 'pi' ? { type: 'const', name, pos: i } : { type: 'ident', name, pos: i });
      i = next;
      continue;
    }

    if (isLetter(ch)) {
      const word = matchKnownWord(text, i);
      if (word) {
        let next = i + word.length;
        if (FUNCTIONS.has(word)) {
          tokens.push({ type: 'func', name: word, pos: i });
          i = next;
          continue;
        }
        let name = word;
        [name, next] = readSubscript(text, next, name);
        tokens.push(name === 'pi' ? { type: 'const', name, pos: i } : { type: 'ident', name, pos: i });
        i = next;
        continue;
      }

      // 单个字母（含下标）
      let name = ch;
      let next = i + 1;
      [name, next] = readSubscript(text, next, name);
      tokens.push({ type: 'ident', name, pos: i });
      i = next;
      continue;
    }

    if ('+-*/^'.includes(ch)) {
      tokens.push({ type: 'op', op: ch, pos: i });
      i += 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen', pos: i });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', pos: i });
      i += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma', pos: i });
      i += 1;
      continue;
    }
    if (ch === '=') {
      throw new ParseError('等号不用写，直接写等号右边的内容', i);
    }

    throw new ParseError(`看不懂这个字符：“${ch}”`, i);
  }

  tokens.push({ type: 'eof', pos: text.length });
  return tokens;
}
