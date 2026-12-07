// ---------------------------------------------------------------------------
// 单位（判分用）
//
// 工科题几乎都带单位：q = 300 kN/m、[σ] = 170 MPa、A = 1765 mm²。
// 学生写「1765 mm^2」还是「1.765e-3 m^2」，物理上是同一个数，引擎要认。
//
// 做法：
//   1. 每个单位登记 [量纲, 换算到 SI 的系数]
//   2. 学生输入拆成「数值 + 单位」，换算成 SI
//   3. 标准答案也按题目声明的单位换算成 SI，两边比（带容差）
//   4. 量纲不同（比如拿 MPa 去填一个力）直接判错，并说清楚
//
// 不追求覆盖所有单位：先把理论力学/材料力学最常用的收进来。
// ---------------------------------------------------------------------------

// 单位名 → [量纲, 到 SI 的系数]
const UNITS = {
  // 力
  N: ['force', 1],
  kN: ['force', 1e3],
  MN: ['force', 1e6],
  // 长度
  m: ['length', 1],
  mm: ['length', 1e-3],
  cm: ['length', 1e-2],
  // 面积
  'm^2': ['area', 1],
  'mm^2': ['area', 1e-6],
  'cm^2': ['area', 1e-4],
  // 应力、压强
  Pa: ['stress', 1],
  kPa: ['stress', 1e3],
  MPa: ['stress', 1e6],
  GPa: ['stress', 1e9],
  // 力矩
  'N*m': ['moment', 1],
  'kN*m': ['moment', 1e3],
  'N*mm': ['moment', 1e-3],
  'kN*mm': ['moment', 1],
  // 均布载荷集度
  'N/m': ['lineLoad', 1],
  'kN/m': ['lineLoad', 1e3],
  // 体积
  'm^3': ['volume', 1],
  'cm^3': ['volume', 1e-6],
  'mm^3': ['volume', 1e-9],
  // 惯性矩
  'm^4': ['inertia', 1],
  'cm^4': ['inertia', 1e-8],
  'mm^4': ['inertia', 1e-12],
  // 角度
  rad: ['angle', 1],
  '°': ['angle', Math.PI / 180],
  // 单位长度扭转角（刚度条件）
  'rad/m': ['anglePerLength', 1],
  '°/m': ['anglePerLength', Math.PI / 180],
};

export const DIM_NAMES = {
  force: '力',
  length: '长度',
  area: '面积',
  stress: '应力/压强',
  moment: '力矩',
  lineLoad: '均布载荷集度',
  volume: '体积',
  inertia: '惯性矩',
  angle: '角度',
  anglePerLength: '单位长度转角',
};

// 把各种写法归一：N·m / N*m / N×m 都算 N*m；mm2 当成 mm^2
export function normalizeUnit(text) {
  return String(text ?? '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/[×·⋅∙]/g, '*')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/⁴/g, '^4')
    .replace(/([A-Za-z])([234])(?![\d^])/g, '$1^$2');
}

export function unitInfo(unit) {
  const name = normalizeUnit(unit);
  const entry = UNITS[name];
  if (!entry) return null;
  return { name, dim: entry[0], factor: entry[1] };
}

const QUANTITY_RE = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(?:[eE]([+-]?\d+))?(.*)$/;

// "300 kN" → { value: 300, unit: 'kN', dim: 'force', si: 300000 }
// "1765"   → { value: 1765, unit: '', dim: null, si: 1765 }（没有单位，调用方决定怎么理解）
export function parseQuantity(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return null;

  const match = raw.match(QUANTITY_RE);
  if (!match) return { error: '先写数值再写单位，比如 300 kN。' };

  const value = Number(`${match[1]}${match[2] ? `e${match[2]}` : ''}`);
  if (!Number.isFinite(value)) return { error: `这个数字看不懂：${raw}` };

  const rest = (match[3] ?? '').replace(/^[\s,，]+/, '');
  if (!rest) return { value, unit: '', dim: null, si: value };

  const unit = normalizeUnit(rest);
  const info = unitInfo(unit);
  if (!info) return { error: `不认识单位 “${rest}”。`, value, unit };

  return { value, unit: info.name, dim: info.dim, factor: info.factor, si: value * info.factor };
}
