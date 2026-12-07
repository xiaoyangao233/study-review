// ---------------------------------------------------------------------------
// 题目分类的显示文案。
//
// 内部 type 保持兼容（formula/numeric/choice/multi/target/system），
// 界面上「target / system」统一叫「计算题」（用户 2026-12-07 定的叫法）。
// ---------------------------------------------------------------------------

export function questionTypeLabel(question) {
  switch (question?.type) {
    case 'numeric':
      return '数值题';
    case 'choice':
      return '选择题';
    case 'multi':
      return '分步题';
    case 'target':
    case 'system':
      return '计算题';
    default:
      return '公式题';
  }
}

// 筛选用的粗分类：计算题单独一类，其它按 type。
export function questionCategory(question) {
  const type = question?.type ?? 'formula';
  return type === 'target' || type === 'system' ? 'calc' : type;
}
