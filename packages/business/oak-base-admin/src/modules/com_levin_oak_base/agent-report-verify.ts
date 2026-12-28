import {queryInputs} from './views/report-view/report-query-inputs';
import type {
  ReportPageDesign,
  ReportVersion,
} from './api/report-definition-management-service';
import { reconcileMetrics } from './agent-report-reconcile';
import type { ReportPreviewService } from './api/report-preview-service';

// 服务端复核当前设计，前端只汇报组件状态，不把明细或异常正文回传模型。
export async function verifyReportDesign(
  viewer: Pick<ReportPreviewService, 'workingPage' | 'workingQuery'>,
  version: ReportVersion,
  design: ReportPageDesign,
  check: () => void,
  componentId?: string,
  requireQuery = false,
) {
  check();
  const input = { ...version, design };
  const page = await viewer.workingPage(input);
  check();
  const target = page.components.find(
    (c) => !c.queryOnly && c.type !== 'DECORATION' && (!componentId || c.id === componentId),
  );
  if (!target || target.outputRestricted)
    throw new Error('预览组件不存在或输出受限');
  const plan=queryInputs(page,target);
  if(plan.error)throw new Error(plan.error);
  const required = [
    ...page.parameters,
    ...plan.inputs.flatMap(c=>c.localParameters??[]),
  ].filter((p) => p.required || p.requiredForAll);
  if (required.length) {
    if (requireQuery) throw new Error('需在已有草稿中填写必填项后核对');
    return '结构通过，需填写筛选条件后核对真实结果';
  }
  try {
    const result = await viewer.workingQuery(input, target.id, {});
    check();
    // 仅对当前版本的同一次查询复核输出列契约，禁止用历史缓存或额外查询补齐结果。
    const expected = target.outputFieldIds;
    if (
      !Array.isArray(result.rows) ||
      (expected?.length &&
        JSON.stringify(expected) !== JSON.stringify(result.outputFieldIds)) ||
      (!result.pivot &&
        target.columns?.length &&
        result.rows.some(
          (row) => !Array.isArray(row) || row.length !== target.columns.length,
        )) ||
      (page.snapshotId && result.snapshotId !== page.snapshotId)
    )
      throw new Error('预览结果与页面字段或快照不匹配');
    const summary = reconcileMetrics(design, target, result);
    return (
      (summary ? summary + '。' : '') +
      '当前设计真实预览 ' +
      target.title +
      ' 返回 ' +
      result.rows.length +
      (result.hasMore
        ? ' 行，仅为部分结果，统计口径仍需核对'
        : ' 行，统计口径仍需核对')
    );
  } catch (error) {
    check();
    if (
      error instanceof Error &&
      error.message === '派生指标与基础列不符，请检查汇总方式、精度和字段绑定'
    )
      throw error;
    throw new Error('当前设计查询失败，请在设计器核对参数、数据权限和统计条件');
  }
}
