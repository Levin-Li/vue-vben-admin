import type { CrudApiService } from '@levin/admin-framework/framework-commons/shared/types';
import type { ReportDefinitionManagementService, ReportManagementInfo } from '../../api/report-definition-management-service';

// 不同 JSON 转换器可能返回枚举名称或名称与中文描述的组合；未知值保留以便失败关闭。
const reportStatusNames = new Map([
  ['Draft-草稿', 'Draft'],
  ['AuditPending-待审核', 'AuditPending'],
  ['AuditRejected-审核拒绝', 'AuditRejected'],
  ['Approved-审核通过', 'Approved'],
  ['Published-已发布', 'Published'],
  ['Offline-已下线', 'Offline'],
  ['Archived-已存档', 'Archived'],
  ['Deleted-已删除', 'Deleted'],
]);

function reportStatus(value?: string) {
  return value ? reportStatusNames.get(value) ?? value : value;
}

// 标准 CRUD 只接触基本信息；设计内容和菜单绑定始终留在专用接口。
function basicRecord(info: ReportManagementInfo) {
  return {
    reportId: info.reportId,
    name: info.name,
    orgId: info.orgId,
    optimisticLock: info.optimisticLock,
    definitionVersion: info.definitionVersion,
    publishedVersion: info.publishedVersion,
    draftReviewStatus: reportStatus(info.draftReviewStatus),
    publishedOnline: info.publishedOnline,
  };
}

/** 将受控报表业务接口适配到标准 CRUD，不扩展默认 CRUD 接口。 */
export function createReportCrudAdapter(service: ReportDefinitionManagementService): CrudApiService {
  return {
    async list(params) {
      const name = typeof params?.name === 'string' ? params.name.trim() : '';
      const page = await service.list({ pageIndex: Number(params?.pageIndex ?? 1), pageSize: Number(params?.pageSize ?? 10),
        ...(name ? { name } : {}) });
      return { ...page, items: (page.items || []).map((row) => ({
        reportId: row.reportId, name: row.name, orgId: row.orgId,
        definitionVersion: row.definitionVersion, publishedVersion: row.publishedVersion,
        optimisticLock: row.optimisticLock, draftReviewStatus: reportStatus(row.draftReviewStatus),
        publishedOnline: row.publishedOnline,
      })) };
    },
    async retrieve(params) {
      return basicRecord(await service.getDraft(String(params?.reportId ?? '')));
    },
    async create(data) {
      return service.createBasic({ name: String(data?.name ?? ''), orgId: data?.orgId || null });
    },
    async update(data) {
      const reportId = String(data?.reportId ?? '');
      const optimisticLock = data?.optimisticLock;
      if (!reportId || !Number.isInteger(optimisticLock) || optimisticLock < 0) {
        throw new Error('报表版本不可用，请重新打开后重试');
      }
      // 重新读取定义版本，但不能用新读到的乐观锁替代编辑器初始版本。
      const current = await service.getDraft(reportId);
      if (current.optimisticLock !== optimisticLock || !Number.isInteger(current.definitionVersion)) {
        throw new Error('报表已被修改，请重新打开后重试');
      }
      return service.updateBasic({ reportId, expectedLock: optimisticLock,
        expectedDefinitionVersion: current.definitionVersion, name: String(data?.name ?? '') });
    },
  };
}
