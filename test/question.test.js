// 题目分类文案的测试。
import test from 'node:test';
import assert from 'node:assert/strict';

import { questionTypeLabel, questionCategory } from '../src/core/question.js';

test('question: 计算题统一叫计算题', () => {
  assert.equal(questionTypeLabel({ type: 'target' }), '计算题');
  assert.equal(questionTypeLabel({ type: 'system' }), '计算题');
  assert.equal(questionCategory({ type: 'target' }), 'calc');
  assert.equal(questionCategory({ type: 'system' }), 'calc');
});

test('question: 其它题型标签', () => {
  assert.equal(questionTypeLabel({ type: 'formula' }), '公式题');
  assert.equal(questionTypeLabel({ type: 'numeric' }), '数值题');
  assert.equal(questionTypeLabel({ type: 'choice' }), '选择题');
  assert.equal(questionTypeLabel({ type: 'multi' }), '分步题');
  assert.equal(questionCategory({ type: 'choice' }), 'choice');
});
