// ---------------------------------------------------------------------------
// 计算题（以前叫目标题 / 方程组题）：把 target 和 unknown 合成一个「量的池子」，
// 供分步作答和计分用。
//
// 每一步学生可以选：
//   · 公式步：算一个量（target）。
//   · 方程组步：一次声明多个未知量，列方程求解。
//
// 计分规则（2026-12-07 定的）：
//   · 每个量只算一次分，取最高；
//   · 方程分只用一次（多个方程组步取最高）；
//   · 整题用过方程组步，满分 = 量分 + 方程分；没用过，满分 = 量分。
// 这样公式路径和方程组路径都能拿满分。
// ---------------------------------------------------------------------------
import { standardValues } from './target.js';
import { unitInfo } from './units.js';

// 合并 targets 和 unknowns：同一个 symbol 合成一个量。
export function calculationQuantities(question) {
  const { values } = standardValues(question);
  const map = new Map();

  for (const target of question.targets ?? []) {
    map.set(target.symbol, {
      symbol: target.symbol,
      tool: target.tool,
      location: target.location,
      label: '',
      formulaPoints: Number(target.points?.formula) || 0,
      valuePoints: Number(target.points?.value) || 0,
      systemPoints: 0,
      standardValue: values[target.symbol],
      formulaUnit: target.unit,
      systemUnit: target.unit,
      hasTarget: true,
      hasUnknown: false,
      total: 0,
    });
  }

  for (const unknown of question.unknowns ?? []) {
    const item = map.get(unknown.symbol) ?? {
      symbol: unknown.symbol,
      tool: '',
      location: '',
      label: '',
      formulaPoints: 0,
      valuePoints: 0,
      systemPoints: 0,
      standardValue: undefined,
      formulaUnit: '',
      systemUnit: '',
      hasTarget: false,
      hasUnknown: false,
      total: 0,
    };
    const factor = unitInfo(unknown.unit)?.factor ?? 1;
    item.label = unknown.label || item.label;
    item.systemPoints = Number(unknown.points) || 0;
    item.standardValue = Number(unknown.value) * factor;
    item.systemUnit = unknown.unit || item.systemUnit;
    item.hasUnknown = true;
    map.set(unknown.symbol, item);
  }

  for (const item of map.values()) {
    item.total = Math.max(item.formulaPoints + item.valuePoints, item.systemPoints);
  }

  return [...map.values()];
}

export function calculationEquationTotal(question) {
  return (question.equations ?? []).reduce((sum, item) => sum + (Number(item.points) || 0), 0);
}

// steps：每步 { mode: 'formula'|'system', awards: { quantities: {symbol: 分}, equations: 分 } }
export function summarizeCalculation(question, steps = []) {
  const items = calculationQuantities(question).map((item) => ({ ...item, earned: 0 }));
  const bySymbol = new Map(items.map((item) => [item.symbol, item]));
  let equationEarned = 0;
  let systemUsed = false;

  for (const step of steps) {
    if (step.mode === 'system') systemUsed = true;
    for (const [symbol, points] of Object.entries(step.awards?.quantities ?? {})) {
      const item = bySymbol.get(symbol);
      if (!item) continue;
      item.earned = Math.max(item.earned, Math.min(Number(points) || 0, item.total));
    }
    if (step.mode === 'system') {
      equationEarned = Math.max(equationEarned, Math.min(Number(step.awards?.equations) || 0, calculationEquationTotal(question)));
    }
  }

  const quantityTotal = items.reduce((sum, item) => sum + item.total, 0);
  const equationTotal = systemUsed ? calculationEquationTotal(question) : 0;
  const total = quantityTotal + equationTotal;
  const earned = items.reduce((sum, item) => sum + item.earned, 0) + equationEarned;
  const score = Math.round(Math.min(earned, total) * 10) / 10;

  return {
    earned: score,
    total,
    verdict: total > 0 && score >= total ? 'correct' : score > 0 ? 'partial' : 'wrong',
    quantities: items,
    equationEarned,
    equationTotal,
    systemUsed,
  };
}
