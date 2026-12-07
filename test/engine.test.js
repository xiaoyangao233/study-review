// 引擎的单元测试。运行：npm test
// 这些测试只依赖 src/core/**，不碰浏览器，所以 node 能直接跑。
import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeText, stripEquation } from '../src/core/text.js';
import { tokenize } from '../src/core/tokenizer.js';
import { parse } from '../src/core/parser.js';
import { evaluate } from '../src/core/evaluate.js';
import { simplify } from '../src/core/simplify.js';
import { format } from '../src/core/ast.js';
import { tex } from '../src/core/latex.js';
import { judgeFormula, judgeNumeric, judgeChoice, judgeQuestion } from '../src/core/judge.js';
import { SAMPLE_QUESTIONS } from '../src/sample.js';

const value = (text, env = {}) => evaluate(parse(text), env);
const simple = (text) => format(simplify(parse(text)));

test('text: 全角/乘号/上标会被归一化', () => {
  assert.equal(normalizeText('（N／A）'), '(N/A)');
  assert.equal(normalizeText('M × y ÷ I'), 'M * y / I');
  assert.equal(normalizeText('x² + y²'), 'x^2 + y^2');
  assert.equal(normalizeText('  N  *   A  '), 'N * A');
  assert.equal(stripEquation('σ = N/A'), 'N/A');
  assert.equal(stripEquation('N/A'), 'N/A');
});

test('text: 角度符号 ° 转成弧度', () => {
  assert.equal(normalizeText('30°'), '30*pi/180');
  assert.ok(Math.abs(value('sin(30°)') - 0.5) < 1e-12);
  assert.ok(Math.abs(value('sin(30*pi/180)') - 0.5) < 1e-12);
});

test('tokenizer: 数字、符号、下标、希腊字母', () => {
  const types = tokenize('N*l/(E*A)').map((token) => token.type);
  assert.deepEqual(types, ['ident', 'op', 'ident', 'op', 'lparen', 'ident', 'op', 'ident', 'rparen', 'eof']);
  assert.equal(tokenize('I_z')[0].name, 'I_z');
  assert.equal(tokenize('sigma_1')[0].name, 'sigma_1');
  assert.equal(tokenize('ε_t')[0].name, 'epsilon_t');
  assert.equal(tokenize('π*r^2')[0].type, 'const');
  assert.equal(tokenize('2x')[0].value, 2);
  assert.equal(tokenize('1e-3')[0].value, 0.001);
  assert.throws(() => tokenize('N/A?'), /看不懂这个字符/);
});

test('parser: 优先级、右结合、隐式乘法', () => {
  assert.equal(value('1+2*3'), 7);
  assert.equal(value('(1+2)*3'), 9);
  assert.equal(value('2^3^2'), 512); // 右结合：2^(3^2)
  assert.equal(value('-x^2', { x: 3 }), -9); // 负号作用在幂外面
  assert.equal(value('2x', { x: 5 }), 10);
  assert.equal(value('2(x+1)', { x: 1 }), 4);
  assert.equal(value('bh^3/12', { b: 2, h: 3 }), 4.5);
  assert.equal(value('M*y/I_z', { M: 2, y: 3, I_z: 4 }), 1.5);
  assert.equal(value('(a+b)(a-b)', { a: 3, b: 2 }), 5);
  assert.equal(value('x^-1', { x: 2 }), 0.5);
  assert.equal(value('sin(pi/2)'), 1);
  assert.ok(Math.abs(value('sqrt(2)*sqrt(2)') - 2) < 1e-12); // 浮点数，别用 ===
});

test('parser: 报错要说人话', () => {
  assert.throws(() => parse('2+'), /表达式不完整/);
  assert.throws(() => parse('(a+b'), /右括号/);
  assert.throws(() => parse(''), /还没有输入内容/);
  assert.throws(() => parse('sin x'), /要用括号/);
  assert.throws(() => parse('a)'), /多了一个符号/);
});

test('simplify: 合并、去冗余、展开', () => {
  assert.equal(simple('2*x+3*x'), '5*x');
  assert.equal(simple('x*1+0'), 'x');
  assert.equal(simple('2*(x+3)'), '6 + 2*x');
  assert.equal(simple('N/A*1'), 'N/A');
  assert.equal(simple('x^1'), 'x');
  assert.equal(simple('x^0'), '1');
  assert.equal(simple('2+3'), '5');
  assert.equal(simple('2*3+1'), '7');
});

test('simplify: 化简不改变数值（属性测试）', () => {
  const expressions = ['N*l/(E*A)', 'b*h^3/12', 'pi^2*E*I/(mu*l)^2', '2*x+3*x-1', 'sqrt(a^2+b^2)'];
  const env = { N: 3, l: 2.5, E: 210, A: 0.02, b: 0.1, h: 0.3, I: 1e-5, mu: 0.7, x: 4, a: 3, b: 4 };
  for (const text of expressions) {
    const before = evaluate(parse(text), env);
    const after = evaluate(simplify(parse(text)), env);
    assert.ok(Math.abs(before - after) <= 1e-12 * Math.max(1, Math.abs(before)), `${text} 化简前后不等`);
  }
});

test('latex: 生成能交给 KaTeX 的字符串', () => {
  assert.equal(tex(parse('N/A')), '\\frac{N}{A}');
  assert.equal(tex(parse('b*h^3/12')), '\\frac{bh^{3}}{12}');
  assert.equal(tex(parse('sigma_1')), '\\sigma_{1}');
  assert.equal(tex(parse('W_p')), 'W_{p}');
  assert.equal(tex(parse('tau_max')), '\\tau_{\\mathrm{max}}');
  assert.equal(tex(parse('sqrt(2)')), '\\sqrt{2}');
  assert.equal(tex(parse('pi*r^2')), '\\pi r^{2}');
  assert.equal(tex(parse('2*x+1')), '2x + 1');
  assert.equal(tex(parse('q*v*B')), 'qvB');
  assert.equal(tex(parse('(a+b)^2')), '\\left(a + b\\right)^{2}');
});

test('judge: 写法不同但等价的公式判对', () => {
  const cases = [
    ['N/A', 'N/A'],
    ['N/A', 'N/A*1'],
    ['M*y/I_z', 'y*M/I_z'],
    ['M*y/I_z', 'M*y/Iz'.replace('Iz', 'I_z')],
    ['2*pi*r', 'pi*2*r'],
    ['b*h^3/12', 'h^3*b/12'],
    ['N*l/(E*A)', 'N*l/E/A'],
    ['sqrt(2)', '2^0.5'],
  ];
  for (const [answer, user] of cases) {
    const result = judgeFormula(answer, user);
    assert.equal(result.verdict, 'correct', `${answer} vs ${user} 应判对，实际：${result.reason}`);
  }
});

test('judge: 错答案判错并给出理由', () => {
  const wrong = judgeFormula('M*y/I_z', 'M*y/I_p');
  assert.equal(wrong.verdict, 'wrong');
  assert.equal(wrong.kind, 'symbols');

  const reversed = judgeFormula('N/A', 'A/N');
  assert.equal(reversed.verdict, 'wrong');
  assert.match(reversed.reason, /N = /); // 反例里带代入的数值

  const numeric = judgeFormula('2+3', '6');
  assert.equal(numeric.verdict, 'wrong');
});

test('judge: 差常数因子会点在理由里', () => {
  const result = judgeFormula('2*N/A', '4*N/A');
  assert.equal(result.verdict, 'wrong');
  assert.match(result.reason, /倍/);
});

test('judge: 语法错误、空答案单独归类', () => {
  assert.equal(judgeFormula('N/A', '').kind, 'empty');
  assert.equal(judgeFormula('N/A', 'N/A+').kind, 'syntax');
  assert.equal(judgeFormula('N/A', 'N/A+').verdict, 'wrong');
  assert.equal(judgeFormula('N/A+', 'N/A').kind, 'data-error');
});

test('judge: 纯数值题', () => {
  assert.equal(judgeNumeric('18', '18').verdict, 'correct');
  assert.equal(judgeNumeric('18', '18.0').verdict, 'correct');
  assert.equal(judgeNumeric('18', '18+0').verdict, 'correct');
  assert.equal(judgeNumeric('18', '17').verdict, 'wrong');
  assert.equal(judgeNumeric('0.2', '0.2000001').verdict, 'correct');
  assert.equal(judgeNumeric('18', '18*x').verdict, 'wrong');
});

test('judge: 选择题', () => {
  const question = { type: 'choice', choices: ['σ1', 'σ1-μ(σ2+σ3)', 'σ1-σ3'], answerIndex: 0 };
  assert.equal(judgeChoice(question, 0).verdict, 'correct');
  assert.equal(judgeChoice(question, 2).verdict, 'wrong');
  assert.equal(judgeChoice(question, -1).kind, 'empty');
});

test('sample: 示例题都能解析，且拿标准答案自判为对', () => {
  for (const question of SAMPLE_QUESTIONS) {
    if (question.type === 'choice') {
      assert.ok(question.choices.length >= 2, question.prompt);
      assert.ok(question.answerIndex >= 0 && question.answerIndex < question.choices.length, question.prompt);
      for (const choice of question.choices)
        assert.doesNotThrow(() => parse(choice), `${question.prompt} 的选项：${choice}`);
      assert.equal(judgeQuestion(question, question.answerIndex).verdict, 'correct', question.prompt);
      continue;
    }
    assert.doesNotThrow(() => parse(question.answer), `${question.prompt} 的答案`);
    if (question.lhs) assert.doesNotThrow(() => parse(question.lhs), `${question.prompt} 的等号左边`);
    const result = judgeQuestion(question, question.answer);
    assert.equal(result.verdict, 'correct', `${question.prompt} 自判失败：${result.reason}`);
  }
});
