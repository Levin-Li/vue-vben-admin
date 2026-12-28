import type { ReportRuntimePage } from './report-runtime';

type Chart = ReportRuntimePage['components'][number];

// 这里只收集筛选参数依赖。结果集始终由服务端在同一授权计划中组合。
export function queryInputs(page: ReportRuntimePage, chart: Chart) {
  const inputs: Chart[] = [];
  const seen = new Set<string>();
  let current: Chart | undefined = chart;
  while (current) {
    if (seen.has(current.id) || current.outputRestricted)
      return { inputs, error: '组合来源存在循环或无权查看，请检查报表设置' };
    seen.add(current.id);
    inputs.push(current);
    const spec:
      | NonNullable<ReportRuntimePage['combinations']>[string]
      | undefined = page.combinations?.[current.id];
    if (!spec) return { inputs };
    if (spec.database !== true)
      return {
        inputs,
        error: '服务端尚未支持数据库组合，请升级报表服务后重新打开',
      };
    if (spec.restricted || seen.size > 8)
      return { inputs, error: '组合来源未授权或步骤超过八层，请检查报表设置' };
    if (spec.mode === 'LOCAL' && spec.source === current.id) return { inputs };
    current = page.components.find((c) => c.id === spec.source);
  }
  return { inputs, error: '组合来源缺失，请重新选择报表数据' };
}
