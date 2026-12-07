// 工具清单的结构测试：章节分组、id 唯一、旧题库兼容。
import test from 'node:test';
import assert from 'node:assert/strict';

import { TOOL_GROUPS, TOOLS, deriveSymbol, toolById } from '../src/core/tools.js';

test('tools: 按材料力学章节顺序分组', () => {
  assert.deepEqual(
    TOOL_GROUPS.map((group) => group.name),
    ['轴向拉伸与压缩', '扭转', '弯曲（内力 + 应力）', '截面的几何性质'],
  );
});

test('tools: id 唯一，符号能过符号规则', () => {
  const ids = TOOLS.map((tool) => tool.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const tool of TOOLS) {
    assert.match(tool.id, /^[a-zA-Z][A-Za-z0-9]*$/, tool.id);
    assert.match(tool.symbol, /^[A-Za-z][A-Za-z0-9_]*$/, tool.id);
    assert.ok(tool.name, tool.id);
  }
});

test('tools: 旧题库用到的 id 都还在', () => {
  for (const id of ['axialForce', 'area', 'reaction']) assert.ok(toolById(id), id);
});

test('tools: 总面积和单根角钢面积是两个工具', () => {
  assert.ok(toolById('area'));
  assert.ok(toolById('singleAngleArea'));
  assert.notEqual(deriveSymbol('area', '1'), deriveSymbol('singleAngleArea', '1'));
});

test('tools: 轴向正应力和弯曲正应力分开', () => {
  assert.equal(toolById('normalStress').group, 'axial');
  assert.equal(toolById('bendingNormalStress').group, 'bending');
});
