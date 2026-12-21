import { reportStatus } from './views/report-center/report-crud-adapter';
import type {
  ReportDefinitionManagementService,
  ReportManagementInfo,
  ReportPageDesign,
} from './api/report-definition-management-service';

// 外部设计的受权目录在更新阶段验证。先取得空白草稿并复核归属，失败时保留 ID，禁止隐式重建。
export async function saveNewExternalDesign(
  service: ReportDefinitionManagementService,
  name: string,
  design: ReportPageDesign,
  orgId: string | undefined,
  check: () => void,
  scope: (draft: ReportManagementInfo) => void,
  beforeSave?: (draft: ReportManagementInfo) => Promise<void>,
) {
  check();
  const reportId = await service.createBasic({ name, orgId });
  try {
    check();
    const draft = await service.getDraft(reportId);
    check();
    scope(draft);
    if (
      draft.reportId !== reportId ||
      draft.name !== name ||
      draft.editable === false ||
      !draft.draft ||
      draft.draft.datasets?.length ||
      draft.draft.components?.length ||
      draft.definitionVersion !== 1 ||
      (draft.draftReviewStatus &&
        reportStatus(draft.draftReviewStatus) !== 'Draft')
    )
      throw new Error('不是初始草稿');
    const leaseId = await service.acquireEditLease(reportId);
    try {
      check();
      // 仅使用刚建立并已复核的基础草稿，预览失败不会写入设计。
      if (beforeSave) {
        await beforeSave(draft);
        check();
      }
      await service.saveDraft({
        reportId,
        leaseId,
        expectedLock: draft.optimisticLock,
        expectedDefinitionVersion: draft.definitionVersion,
        menuId: draft.menuId ?? null,
        name,
        design,
      });
    } finally {
      await service.releaseEditLease(reportId, leaseId).catch(() => false);
    }
    return reportId;
  } catch {
    check();
    throw new Error(
      '基础草稿已创建（ID ' +
        reportId +
        '），尚未核实设计保存结果，请按 ID 重读后继续，勿重复创建',
    );
  }
}
