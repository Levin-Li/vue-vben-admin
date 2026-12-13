import type { Relation, Row } from './relations';
import { dataModelService } from '../../api/data-model-service';
import { customerService } from '../../api/customer-service';
import { supplierPartnerService } from '../../api/supplier-partner-service';
import { channelPartnerService } from '../../api/channel-partner-service';
import { ids, isPeople } from './relations';
import { rbacService } from '@levin/admin-framework/framework-commons/app/api/rbac-service';
import { getCrudUserResolveRecords } from '@levin/admin-framework/framework-commons/shared/crud-user-selector';
import { OAK_BASE_API_MODULE } from '../../api-module';
export const personField = {
  key: 'relation',
  label: '关联人员',
  userEnable: true,
};
export async function organizations(tenant?: string): Promise<Row[]> {
  return tenant
    ? rbacService.fetchAuthorizedOrgTreeByTenant(tenant)
    : rbacService.fetchAuthorizedOrgTree({ assembleTree: true });
}
export function flatten(rows: Row[]): Row[] {
  return rows.flatMap((row) => [
    row,
    ...(Array.isArray(row.children) ? flatten(row.children) : []),
  ]);
}
export async function pageOf(
  link: Relation,
  pageIndex: number,
  keyword = '',
  selectedIds?: string[],
) {
  const search = (
    {
      name: 'containsName',
      shortName: 'containsShortName',
      groupName: 'containsGroupName',
    } as Record<string, string>
  )[link.label];
  const params = {
    pageIndex,
    pageSize: 100,
    ...(selectedIds ? { idList: selectedIds } : { enable: true }),
    ...(keyword && search ? { [search]: keyword } : {}),
  };
  let response: unknown;
  switch (link.target) {
    case 'MODEL':
      if (!link.model) throw Error('请选择关联对象');
      response = await dataModelService.queryRecords(link.model, {
        pageIndex,
        pageSize: 100,
        ids: selectedIds,
        activeOnly: !selectedIds,
        keyword,
        searchField: link.label,
      });
      break;
    case 'CUSTOMER':
      response = await customerService.list(params);
      break;
    case 'SUPPLIER':
      response = await supplierPartnerService.list(params);
      break;
    case 'CHANNEL':
      response = await channelPartnerService.list(params);
      break;
    default:
      throw Error('请选择可用的关联对象');
  }
  const page = response as { items: Row[]; total?: number; totals?: number };
  if (!page || !Array.isArray(page.items)) throw Error('关联列表加载失败');
  return {
    items: page.items,
    more:
      pageIndex * 100 <
        Number(page.total ?? page.totals ?? Number.MAX_SAFE_INTEGER) &&
      page.items.length > 0,
  };
}
export function labelOf(row: Row, link: Relation) {
  const value = Object.hasOwn(row, link.label) ? row[link.label] : null;
  return typeof value === 'string' || typeof value === 'number'
    ? String(value)
    : '';
}
export async function readLabels(
  link: Relation,
  selected: string[],
  tenant?: string,
) {
  const labels = new Map<string, string>();
  const need = new Set(selected);
  if (!need.size) return labels;
  if (isPeople(link.target)) {
    if (link.target !== 'USER') {
      for (const org of flatten(await organizations(tenant))) {
        const key = (link.target === 'BOTH' ? 'org:' : '') + org.id;
        if (need.has(key) && org.name) labels.set(key, String(org.name));
      }
    }
    if (link.target !== 'ORG') {
      const resolve = getCrudUserResolveRecords(
        personField,
        OAK_BASE_API_MODULE,
        tenant,
      );
      const users = [...need]
        .filter((id) => link.target === 'USER' || id.startsWith('user:'))
        .map((id) => id.replace(/^user:/, ''));
      for (let n = 0; resolve && n < users.length; n += 100) {
        for (const user of await resolve(users.slice(n, n + 100)))
          labels.set(
            (link.target === 'BOTH' ? 'user:' : '') + user.id,
            user.name,
          );
      }
    }
  } else {
    const unique = [...need];
    for (let i = 0; i < unique.length; i += 100) {
      const page = await pageOf(link, 1, '', unique.slice(i, i + 100));
      for (const row of page.items) {
        const id = String(row.id);
        if (need.delete(id) && labelOf(row, link))
          labels.set(id, labelOf(row, link));
      }
    }
  }
  return labels;
}
export function labelText(labels: Map<string, string>, value: unknown) {
  return (
    ids(value)
      .map((id) => labels.get(id) || '原选项暂不可见')
      .join('、') || '—'
  );
}
