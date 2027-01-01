import {captureWriteEvidence} from '@levin/admin-framework/framework-commons/agent-operation-policy';
import type { CrudApiService } from '@levin/admin-framework/framework-commons/shared/types';
import type { ReportDefinitionManagementService, ReportManagementInfo, ReportManagementSummary } from '../../api/report-definition-management-service';

import { formatVersionLabel } from '../design-versions/version-time';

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

export function reportStatus(value?: string) {
  return value ? reportStatusNames.get(value) ?? value : value;
}

function versionSummary(info: ReportManagementSummary) {
  return {
    onlineApprovedAt: info.onlineApprovedAt, baseApprovedAt: info.baseApprovedAt,
    latestApprovedAt: info.latestApprovedAt, hasDraft: info.hasDraft, latestApprovedVersion: info.latestApprovedVersion,
    onlineVersion: info.onlineVersion, baseVersion: info.baseVersion,
    changeDescription: info.changeDescription, rejectionReason: info.rejectionReason,
  };
}

// 标准 CRUD 只接触基本信息；设计内容和菜单绑定始终留在专用接口。
function basicRecord(info: ReportManagementInfo) {
  return {
    ...versionSummary(info),
    // CRUD 详情按单字段展示，合并正式号与时间，避免直接展示内部修订号。
    baseApprovedAt: info.hasDraft === false ? '无草稿' : info.baseVersion
      ? formatVersionLabel(info.baseVersion, info.baseApprovedAt) : '首次设计',
    latestApprovedAt: info.latestApprovedVersion ? formatVersionLabel(info.latestApprovedVersion, info.latestApprovedAt) : '暂无',
    onlineApprovedAt: info.onlineVersion ? formatVersionLabel(info.onlineVersion, info.onlineApprovedAt) : '未上线',
    reportId: info.reportId,
    name: info.name,
    tenantId: info.tenantId,
    editable: info.editable,
    orgId: info.orgId,
    optimisticLock: info.optimisticLock,
    definitionVersion: info.definitionVersion,
    menuBound: info.menuId != null,
    publishedVersion: info.publishedVersion,
    draftReviewStatus: reportStatus(info.draftReviewStatus),
    publishedOnline: info.publishedOnline,
  };
}

/** 将受控报表业务接口适配到标准 CRUD，不扩展默认 CRUD 接口。 */
export function createReportCrudAdapter(service: ReportDefinitionManagementService, tenantNames = new Map<string, string>()): CrudApiService {
  let tenants = new Map<string, string>();
  let listSequence = 0;
  const adapter: CrudApiService = {
    async list(params, optionsForList) {
      const size = Number(params?.pageSize ?? 10), requestedPage = Number(params?.pageIndex ?? 1);
      if (!Number.isInteger(size) || size < 1 || size > 2000 || !Number.isInteger(requestedPage) || requestedPage < 1)
        throw new Error('分页参数无效');
      const normalList = optionsForList?.purpose !== 'export';
      const sequence = normalList ? ++listSequence : listSequence;
      if (normalList) tenants = new Map();
      const query: Record<string, unknown> = {};
      for (const key of ['tenantId', 'orgIdList', 'id', 'idList', 'name', 'menuId', 'definitionVersion', 'publishedVersion',
        'draftReviewStatus', 'inDraftReviewStatus', 'notInDraftReviewStatus', 'submittedDefinitionVersion', 'publishedOnline',
        'creator', 'betweenCreateTime', 'gteCreateTime', 'lteCreateTime', 'betweenLastUpdateTime', 'gteLastUpdateTime',
        'lteLastUpdateTime', 'orderCode', 'enable', 'editable', 'remark', 'orderBy', 'orderDir']) {
        const raw = params?.[key];
        const value = typeof raw === 'string' ? raw.trim() : raw;
        if (value !== undefined && value !== null && value !== '' && (!Array.isArray(value) || value.length)) query[key] = value;
      }
      const chunkSize = Math.min(size, 100);
      const start = (requestedPage - 1) * size, first = Math.floor(start / chunkSize) + 1, end = start + size;
      const collected: ReportManagementSummary[] = [], seen = new Set<string>();
      let total: number | undefined;
      for (let index = first; (index - 1) * chunkSize < end; index++) {
        const page = await (optionsForList?.headers ? service.list({ ...query, pageIndex: index, pageSize: chunkSize }, optionsForList.headers) : service.list({ ...query, pageIndex: index, pageSize: chunkSize }));
        if (!Array.isArray(page.items) || !Number.isSafeInteger(page.totals) || page.totals < 0
            || (total !== undefined && total !== page.totals)) throw new Error('报表列表已变化，请刷新');
        const expected = Math.max(0, Math.min(chunkSize, page.totals - (index - 1) * chunkSize));
        if (page.items.length !== expected) throw new Error('报表列表已变化，请刷新');
        for (const item of page.items) {
          if (!item.reportId || seen.has(item.reportId)) throw new Error('报表列表已变化，请刷新');
          seen.add(item.reportId);
        }
        total = page.totals; collected.push(...page.items);
        if (index * chunkSize >= total) break;
      }
      const offset = start - (first - 1) * chunkSize;
      const items = collected.slice(offset, offset + size);
      if (normalList && sequence === listSequence) tenants = new Map(query.tenantId
        ? items.map((item) => [item.reportId, String(query.tenantId)]) : []);
      return { pageIndex: requestedPage, pageSize: size, totals: total ?? 0, items: items.map((row) => ({
        ...versionSummary(row),
        reportId: row.reportId, name: row.name, tenantId: row.tenantId, orgId: row.orgId, enable: row.enable, editable: row.editable,
        ...(row.tenantId && tenantNames.has(row.tenantId) ? { tenantName: tenantNames.get(row.tenantId) } : {}),
        ...(query.tenantId ? { __selectedTenant: String(query.tenantId) } : {}),
        definitionVersion: row.definitionVersion, publishedVersion: row.publishedVersion,
        optimisticLock: row.optimisticLock, draftReviewStatus: reportStatus(row.draftReviewStatus), menuBound: row.menuId != null,
        publishedOnline: row.publishedOnline,
      })) };
    },
    listForExport(params, options) { return adapter.list!(params, { ...options, purpose: 'export' }); },
    async retrieve(params) {
      const id = String(params?.reportId ?? '');
      return basicRecord(await service.getDraft(id, tenants.get(id)));
    },
    async create(data) {
      const confirm=captureWriteEvidence();
      const name=String(data?.name??'');
      const id=await service.createBasic({name,orgId:data?.orgId||null,...(data?.tenantId?{tenantId:data.tenantId}:{})});
      if(confirm&&id){
        // 回读失败不把已成功的创建误报为可重新提交。
        const saved=await service.getDraft(id,data?.tenantId||undefined).catch(()=>undefined);
        if(saved?.reportId===id && saved.name===name && saved.definitionVersion===1 &&
          (!data?.tenantId||saved.tenantId===data.tenantId)&&(!data?.orgId||saved.orgId===data.orgId)&&saved.draft)
          confirm(id,saved.definitionVersion);
      }
      return id;
    },
    async update(data) {
      const reportId = String(data?.reportId ?? '');
      const optimisticLock = data?.optimisticLock;
      if (!reportId || !Number.isInteger(optimisticLock) || optimisticLock < 0) {
        throw new Error('报表版本不可用，请重新打开后重试');
      }
      // 重新读取定义版本，但不能用新读到的乐观锁替代编辑器初始版本。
      const tenantId = tenants.get(reportId);
      const current = await service.getDraft(reportId, tenantId);
      if (current.optimisticLock !== optimisticLock || !Number.isInteger(current.definitionVersion)) {
        throw new Error('报表已被修改，请重新打开后重试');
      }
      return service.updateBasic({ reportId, expectedLock: optimisticLock,
        expectedDefinitionVersion: current.definitionVersion, name: String(data?.name ?? ''), ...(tenantId ? { tenantId } : {}) });
    },
  };
  return adapter;
}
