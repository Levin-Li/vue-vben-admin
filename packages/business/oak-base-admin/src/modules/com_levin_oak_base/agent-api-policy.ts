import { readOf, resourceOf } from './agent-resource-policy';
import catalog from './api/agent-api-candidates.json';

type Entry = (typeof catalog.candidates)[number];

// 审查范围按业务服务登记，不以名字中没有敏感词推断为安全写入。
const reviewedWrites = new Set([
  'AreaService',
  'ArticleChannelService',
  'BrandService',
  'ChannelPartnerService',
  'CustomerService',
  'DemoService',
  'JobPostService',
  'NationService',
  'SupplierPartnerService',
]);
const legacyReads = new Set([
  'AddressService',
  'ArticleService',
  'DictService',
  'I18nResService',
  'LegalSubjectService',
  'NoticeService',
  'OpenAreaService',
  'OrgService',
  'PartnerService',
  'SimpleFormService',
  'SimplePageService',
  'TicketQueueService',
  'TicketService',
  'WorkflowDefinitionService',
  'WorkflowExpenseService',
  'WorkflowRequestService',
]);

const byOwner = new Map<string, Entry[]>();
const controllers = new Map<string, number>();
for (const row of catalog.candidates) {
  const key = row.owner + '.' + row.method;
  byOwner.set(key, [...(byOwner.get(key) ?? []), row]);
  if (row.controllerClass && row.method) {
    const id = row.controllerClass + '.' + row.method;
    controllers.set(id, (controllers.get(id) ?? 0) + 1);
  }
}

export function generatedEntry(owner: string, method: string) {
  const matches = byOwner.get(owner + '.' + method);
  const entry = matches?.[0];
  if (
    !entry ||
    matches?.length !== 1 ||
    !entry.controllerClass ||
    entry.dynamic ||
    controllers.get(entry.controllerClass + '.' + method) !== 1
  )
    throw new Error('接口没有唯一的业务服务绑定');
  if (!entry.permissionMetadata) throw new Error('缺少权限声明');
  // 旧版已审查过的服务保留原有策略；新资源必须通过页面和 API 编译契约。
  if (!reviewedWrites.has(owner) && !legacyReads.has(owner)) {
    const resource = resourceOf(owner);
    const contract = readOf(owner, method);
    if (
      !resource ||
      !contract ||
      resource.controller !== entry.controllerClass ||
      resource.title !== entry.title ||
      contract.action !== entry.action
    )
      throw new Error('该接口需要专门的业务技能');
    return { entry, risk: 'read' as const, contract };
  }
  if (
    !entry.parameters[0] ||
    entry.parameters[0].type !== 'any' ||
    entry.parameters.slice(1).some((p) => !p.optional)
  )
    throw new Error('接口参数需要专门适配');
  if (
    (method === 'list' && entry.action === '查询列表') ||
    (method === 'retrieve' && entry.action === '查看详情') ||
    (method === 'stat' && entry.action === '统计')
  )
    return { entry, risk: 'read' as const };
  if (
    reviewedWrites.has(owner) &&
    ((method === 'create' &&
      /^(新增|保存客户|保存供应伙伴|保存渠道伙伴)$/.test(entry.action ?? '')) ||
      (method === 'update' &&
        /^(更新|更新客户|更新供应伙伴|更新渠道伙伴)$/.test(entry.action ?? '')))
  )
    return { entry, risk: 'confirm' as const };
  throw new Error('该操作需要专门的业务技能');
}

export function generatedFields(method: string) {
  const scope = ['tenantId', 'orgId'];
  switch (method) {
    case 'retrieve':
      return [...scope, 'id'];
    case 'list':
      return [
        ...scope,
        'id',
        'name',
        'code',
        'containsName',
        'enable',
        'pageIndex',
        'pageSize',
      ];
    case 'stat':
      return [...scope, 'id', 'name', 'code', 'containsName', 'enable'];
    case 'create':
      return [...scope, 'name', 'code'];
    case 'update':
      return [...scope, 'id', 'name', 'optimisticLock'];
    default:
      throw new Error('该操作需要专门的业务技能');
  }
}

export function validateGeneratedData(
  method: string,
  data: Record<string, unknown>,
) {
  const allowed = generatedFields(method);
  for (const [key, value] of Object.entries(data)) {
    if (!allowed.includes(key)) throw new Error('参数包含受保护或未登记字段');
    if (key === 'pageIndex' || key === 'pageSize' || key === 'optimisticLock') {
      const min = key === 'optimisticLock' ? 0 : 1;
      const max =
        key === 'pageSize' ? 20 : key === 'pageIndex' ? 1000 : 2147483647;
      if (
        !Number.isSafeInteger(value) ||
        Number(value) < min ||
        Number(value) > max
      )
        throw new Error('分页或版本号超出范围');
    } else if (key === 'enable') {
      if (typeof value !== 'boolean') throw new Error('启用状态无效');
    } else if (
      typeof value !== 'string' ||
      !value.trim() ||
      value.length > 128 ||
      (['id', 'tenantId', 'orgId'].includes(key) && !/^[-.\w]+$/.test(value))
    ) {
      throw new Error('标识或文本参数无效');
    }
  }
  if (['retrieve', 'update'].includes(method) && !Object.hasOwn(data, 'id'))
    throw new Error('缺少记录 ID');
  if (method === 'create' && !Object.hasOwn(data, 'name'))
    throw new Error('缺少名称');
}
