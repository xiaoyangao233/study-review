// ---------------------------------------------------------------------------
// 工具清单：材料力学里「学生这一步在算什么」的全部候选。
//
// 设计意图（来自实际讨论）：
//   工具清单给全量，而不是只给本题用得到的，否则学生能从选项反推出题人的思路。
//   学生选「工具 + 位置」其实就是在声明：我这一步要算什么量。
//
// 每个工具：id、显示名、标准符号、量纲（用于和单位表对照）
// ---------------------------------------------------------------------------

export const TOOL_GROUPS = [
  {
    id: 'external',
    name: '外力与约束',
    tools: [
      { id: 'reaction', name: '支反力', symbol: 'F', dim: 'force' },
      { id: 'externalForce', name: '外力', symbol: 'F', dim: 'force' },
    ],
  },
  {
    id: 'internal',
    name: '内力',
    tools: [
      { id: 'axialForce', name: '轴力', symbol: 'F_N', dim: 'force' },
      { id: 'shearForce', name: '剪力', symbol: 'F_S', dim: 'force' },
      { id: 'bendingMoment', name: '弯矩', symbol: 'M', dim: 'moment' },
      { id: 'torque', name: '扭矩', symbol: 'T', dim: 'moment' },
    ],
  },
  {
    id: 'stress',
    name: '应力与变形',
    tools: [
      { id: 'normalStress', name: '正应力', symbol: 'sigma', dim: 'stress' },
      { id: 'shearStress', name: '切应力', symbol: 'tau', dim: 'stress' },
      { id: 'equivalentStress', name: '相当应力', symbol: 'sigma_r', dim: 'stress' },
      { id: 'strain', name: '线应变', symbol: 'epsilon', dim: 'dimensionless' },
      { id: 'deflection', name: '挠度', symbol: 'w', dim: 'length' },
      { id: 'slope', name: '转角', symbol: 'theta', dim: 'angle' },
    ],
  },
  {
    id: 'section',
    name: '截面几何',
    tools: [
      { id: 'area', name: '面积', symbol: 'A', dim: 'area' },
      { id: 'inertiaMoment', name: '惯性矩', symbol: 'I_z', dim: 'inertia' },
      { id: 'sectionModulus', name: '抗弯截面系数', symbol: 'W_z', dim: 'sectionModulus' },
      { id: 'torsionModulus', name: '抗扭截面系数', symbol: 'W_p', dim: 'sectionModulus' },
    ],
  },
  {
    id: 'stability',
    name: '稳定与强度',
    tools: [
      { id: 'criticalForce', name: '临界力', symbol: 'F_cr', dim: 'force' },
      { id: 'slenderness', name: '柔度', symbol: 'lambda', dim: 'dimensionless' },
      { id: 'allowableStress', name: '许用应力', symbol: 'sigma_allow', dim: 'stress' },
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
export function deriveSymbol(toolId, memberId) {
  const tool = toolById(toolId);
  const base = tool?.symbol ?? 'X';
  const suffix = String(memberId ?? '').replace(/[^A-Za-z0-9]/g, '');
  if (!suffix) return base;
  return base.includes('_') ? `${base}${suffix}` : `${base}_${suffix}`;
}
