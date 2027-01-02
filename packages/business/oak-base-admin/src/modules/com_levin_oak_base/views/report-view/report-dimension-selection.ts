import type { ReportFieldSelection, ReportRuntimePage } from './report-runtime';

type Choices = NonNullable<ReportRuntimePage['components'][number]['chartSelection']>;

export function initialSelection(config: Choices): ReportFieldSelection {
  const metrics = [...config.defaultMetrics];
  const dimensions = [...config.defaultDimensions];
  if (config.multiDimension && !config.fixedDisplay) {
    for (const { id } of config.dimensions) {
      if (!metrics.includes(id) && !dimensions.includes(id)) dimensions.push(id);
    }
  }
  return { dimensions, metrics };
}

// 自动匹配与设计者手选的图表可切换维度子集，不能改轴顺序或切换指标。
export function matchesDisplay(config: Choices, selection: ReportFieldSelection) {
  if (!config.fixedDisplay) return true;
  const expected = config.defaultDimensions.filter(id => selection.dimensions.includes(id));
  return expected.length > 0 && expected.length === selection.dimensions.length
    && expected.every((id, index) => selection.dimensions[index] === id)
    && config.defaultMetrics.length === selection.metrics.length
    && config.defaultMetrics.every((id,index) => selection.metrics[index] === id);
}
