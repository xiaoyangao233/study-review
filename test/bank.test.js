// 题库文件合并 / 稳定 id 导入的测试。
import test from 'node:test';
import assert from 'node:assert/strict';

import { mergeBank, importJson } from '../src/store.js';

const question = (id, prompt = '题干') => ({
  id,
  type: 'formula',
  subject: '材料力学',
  prompt,
  answer: 'N/A',
});

test('bank: 文件里的题覆盖同 id 本地副本，本地新增保留', () => {
  const local = {
    version: 1,
    questions: [question('a', '本地 a'), question('b', '本地新增 b')],
    records: [],
    bankIds: [],
  };
  const merged = mergeBank(local, [question('a', '文件 a'), question('c', '文件 c')]);

  assert.deepEqual(
    merged.questions.map((item) => item.id),
    ['a', 'c', 'b'],
  );
  assert.equal(merged.questions.find((item) => item.id === 'a').prompt, '文件 a');
  assert.deepEqual(merged.bankIds, ['a', 'c']);
});

test('bank: 上次题库文件里、这次被删掉的题不再保留', () => {
  const local = {
    version: 1,
    questions: [question('old', '旧文件题'), question('local', '本地新增')],
    records: [],
    bankIds: ['old'],
  };
  const merged = mergeBank(local, [question('new', '新文件题')]);
  assert.deepEqual(
    merged.questions.map((item) => item.id),
    ['new', 'local'],
  );
});

test('bank: 导入带 id 的题会更新而不是新增', () => {
  const state = { version: 1, questions: [question('a', '旧题干')], records: [], bankIds: [] };
  const text = JSON.stringify({
    version: 1,
    questions: [question('a', '新题干'), question('b', '新题')],
  });
  const result = importJson(state, text);
  assert.equal(result.updated, 1);
  assert.equal(result.added, 1);
  assert.equal(state.questions.length, 2);
  assert.equal(state.questions.find((item) => item.id === 'a').prompt, '新题干');
});

test('bank: 没 id 的导入仍然生成新 id', () => {
  const state = { version: 1, questions: [], records: [], bankIds: [] };
  const text = JSON.stringify({ version: 1, questions: [{ ...question(''), id: undefined }] });
  const result = importJson(state, text);
  assert.equal(result.added, 1);
  assert.ok(state.questions[0].id);
});
