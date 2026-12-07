// ---------------------------------------------------------------------------
// 工具清单：学生选「这一步求什么」。
//
// 归类跟着孙训方《材料力学》（上册）的章节顺序：
//   轴向拉伸与压缩 → 扭转 → 弯曲（内力 + 应力）→ 截面的几何性质
//
// 三条规则（和章节一起定下来的）：
//   1. 只列「这一步能算出来的量」。E、G、ν、[σ] 这类题目给定的常数不进清单。
//   2. 同一个量在不同章节公式不同，就拆成两个工具（轴向正应力 / 弯曲正应力），
//      否则同一个截面上两种应力会撞车。单根角钢面积和总面积也按这个思路拆开。
//   3. 拉应力/压应力不拆：它们是正应力的正负号，不是两个量。
//
// 每个工具：id（代码里别改，老题库按它保存）、显示名、默认符号、量纲。
// dim 只用于阅读，判分时的单位量纲由 units.js 里题目声明的单位决定。
//
// 符号：题目里的 target 可以显式写 symbol（比如 A_11、sigma_max），界面会优先显示它；
// 这里的 symbol 只是题目没写 symbol 时 deriveSymbol 的兜底。
// 注意：默认符号相同的工具（面积/所需截面积、轴向正应力/弯曲正应力）如果同一题里
// 同时出现，题目必须显式写不同的 symbol，否则 sanitize 会按符号去重。
// ---------------------------------------------------------------------------

export const TOOL_GROUPS = [
  {
    id: 'axial',
    name: '轴向拉伸与压缩',
    tools: [
      { id: 'axialForce', name: '轴力', symbol: 'F_N', dim: 'force' },
      { id: 'normalStress', name: '正应力（拉/压）', symbol: 'sigma', dim: 'stress' },
      { id: 'strain', name: '线应变', symbol: 'epsilon', dim: 'dimensionless' },
      { id: 'axialDeformation', name: '纵向变形', symbol: 'Delta_l', dim: 'length' },
      { id: 'requiredArea', name: '所需截面积', symbol: 'A', dim: 'area' },
      { id: 'singleAngleArea', name: '单根角钢面积', symbol: 'A_s', dim: 'area' },
      { id: 'netArea', name: '净截面面积', symbol: 'A_n', dim: 'area' },
    ],
  },
  {
    id: 'torsion',
    name: '扭转',
    tools: [
      { id: 'torque', name: '扭矩', symbol: 'T', dim: 'moment' },
      { id: 'shearStress', name: '切应力（扭转）', symbol: 'tau', dim: 'stress' },
      { id: 'twistAngle', name: '扭转角', symbol: 'phi', dim: 'angle' },
      { id: 'unitTwistAngle', name: '单位长度扭转角', symbol: 'theta', dim: 'anglePerLength' },
      { id: 'torsionModulus', name: '扭转截面系数', symbol: 'W_p', dim: 'sectionModulus' },
      { id: 'polarInertiaMoment', name: '极惯性矩', symbol: 'I_p', dim: 'inertia' },
    ],
  },
  {
    id: 'bending',
    name: '弯曲（内力 + 应力）',
    tools: [
      // 支反力严格说属于静力学，但它是弯曲内力题的第一步，也兼容已有的简支梁题
      { id: 'reaction', name: '支反力', symbol: 'F', dim: 'force' },
      { id: 'shearForce', name: '剪力', symbol: 'F_S', dim: 'force' },
      { id: 'bendingMoment', name: '弯矩', symbol: 'M', dim: 'moment' },
      { id: 'bendingNormalStress', name: '弯曲正应力', symbol: 'sigma', dim: 'stress' },
      { id: 'bendingShearStress', name: '弯曲切应力', symbol: 'tau', dim: 'stress' },
      { id: 'sectionModulus', name: '抗弯截面系数', symbol: 'W_z', dim: 'sectionModulus' },
    ],
  },
  {
    id: 'section',
    name: '截面的几何性质',
    tools: [
      { id: 'area', name: '面积', symbol: 'A', dim: 'area' },
      { id: 'centroid', name: '形心', symbol: 'y_C', dim: 'length' },
      // 静矩和体积都是 L³，单位表里共用 m^3 / mm^3
      { id: 'firstMoment', name: '静矩', symbol: 'S_z', dim: 'volume' },
      { id: 'inertiaMoment', name: '惯性矩', symbol: 'I_z', dim: 'inertia' },
    ],
  },
];

export const TOOLS = TOOL_GROUPS.flatMap((group) =>
  group.tools.map((tool) => ({ ...tool, group: group.id, groupName: group.name })),
);

export function toolById(id) {
  return TOOLS.find((tool) => tool.id === id) ?? null;
}

// 符号由「工具 + 构件」自动拼出来，学生不用自己起名。
//   轴力 F_N + 构件 1  → F_N1   （工具自带下标，直接拼）
//   面积 A   + 构件 1  → A_1    （工具没下标，补下划线）
//   支反力 F + 支座 A  → F_A
// 题目显式写了 symbol 时以题目为准，这里只是兜底。
export function deriveSymbol(toolId, memberId) {
  const tool = toolById(toolId);
  const base = tool?.symbol ?? 'X';
  const suffix = String(memberId ?? '').replace(/[^A-Za-z0-9]/g, '');
  if (!suffix) return base;
  return base.includes('_') ? `${base}${suffix}` : `${base}_${suffix}`;
}
