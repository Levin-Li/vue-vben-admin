import type { SelectorFilters } from './user-org-selector-utils';
import {
  filteredCandidate,
  intersectFilters,
  matchesSelectorUser,
  normalizeUserSelectorRecord,
  scopedLoader,
  selectorFilters,
} from './user-org-selector-utils';
import type { CrudFieldConfig } from './types';
import type {
  UserOrgSelectorLoadUsers,
  UserOrgSelectorResolveRecords,
} from './user-org-selector-types';

import { fetchCrudList } from '../api';
import { rbacService } from '../app/api/rbac-service';
import { filterTenantOrganizations } from './crud-org-selector';

type UserConditions = { userTypes?: string[]; userCategories?: string[] };
function userLoader(
  field: CrudFieldConfig,
  apiModuleBase: string,
  tenantId?: string,
  filters?: SelectorFilters,
) {
  const fixed = intersectFilters(
    selectorFilters(field.userTypes, field.userCategories),
    filters,
  );
  const scope = { tenantId, filters: fixed };
  function conditions(context: UserConditions) {
    return (
      fixed &&
      intersectFilters(
        fixed,
        selectorFilters(context.userTypes, context.userCategories),
      )
    );
  }

  async function read(
    context: UserConditions & { orgId: string; keyword?: string },
  ) {
    const where = conditions(context);
    if (!where) return [];
    const { orgId, keyword } = context;
    const users: Record<string, any>[] = [];
    const seen = new Set<string>();
    const search = keyword !== undefined;
    for (let pageIndex = 1; ; pageIndex++) {
      const page = await fetchCrudList<Record<string, any>>(
        tenantId ? '/User/selectorCandidates' : '/User/list',
        {
          ...(tenantId ? { tenantId } : {}),
          ...(search
            ? tenantId
              ? { keyword }
              : { containsName: keyword }
            : { loadOrg: true }),
          orgId,
          ...where,
          enable: field.userEnable ?? true,
          pageIndex,
          pageSize: 500,
        },
        apiModuleBase,
        {
          globalUserOrgContext: tenantId
            ? { tenantId, orgIds: [orgId] }
            : { orgIds: [orgId] },
        },
      );
      if (!page.items.length) {
        if (seen.size < page.totals)
          throw new Error(
            search ? '用户搜索结果未完整加载' : '用户列表未完整加载',
          );
        return users;
      }
      if (page.totals <= 0)
        throw new Error(
          search ? '用户搜索结果缺少有效总数' : '用户列表缺少有效总数',
        );
      for (const user of page.items) {
        const id = String(user.id ?? '');
        if (!id || seen.has(id))
          throw new Error(
            search ? '用户搜索分页数据不完整' : '用户列表分页数据不完整',
          );
        seen.add(id);
        if (user.orgId != null && String(user.orgId) !== orgId) continue;
        if (
          tenantId &&
          user.tenantId != null &&
          String(user.tenantId) !== tenantId
        )
          continue;
        users.push(
          tenantId && (where.inType || where.inCategory)
            ? { ...user, [filteredCandidate]: where }
            : user,
        );
      }
      if (seen.size >= page.totals) return users;
    }
  }
  return { conditions, read, scope };
}

export function getCrudUserLoadApi(
  field: CrudFieldConfig,
  apiModuleBase: string,
  tenantId?: string,
  filters?: SelectorFilters,
): UserOrgSelectorLoadUsers {
  const { conditions, read, scope } = userLoader(
    field,
    apiModuleBase,
    tenantId,
    filters,
  );
  const custom = field.userLoadApi;
  if (!custom) return scopedLoader(read, scope);
  if (
    !tenantId &&
    scope.filters &&
    !scope.filters.inType &&
    !scope.filters.inCategory
  )
    return custom;
  const load: UserOrgSelectorLoadUsers = async (context) => {
    const where = conditions(context);
    if (!where) return [];
    const userTypes = where.inType ?? [],
      userCategories = where.inCategory ?? [];
    const users = await custom({ ...context, userTypes, userCategories });
    return users.filter(
      (item) =>
        (!tenantId ||
          (String(item.tenantId || '') === tenantId &&
            String(item.orgId || '') === context.orgId)) &&
        matchesSelectorUser(
          normalizeUserSelectorRecord(item),
          userTypes,
          userCategories,
        ),
    );
  };
  return scopedLoader(load, scope);
}

/** 搜索只使用公共授权接口；自定义候选必须自行提供安全搜索。 */
export function getCrudUserSearchApi(
  field: CrudFieldConfig,
  apiModuleBase: string,
  tenantId?: string,
  filters?: SelectorFilters,
) {
  if (field.userLoadApi) return undefined;
  const { read, scope } = userLoader(field, apiModuleBase, tenantId, filters);
  return scopedLoader(
    (context: UserConditions & { orgId: string; keyword: string }) =>
      read(context),
    scope,
  );
}

/** 读取已有 ID 的名称，特殊候选范围由页面提供对应解析器。 */
export function getCrudUserResolveRecords(
  field: CrudFieldConfig,
  apiModuleBase: string,
  tenantId?: string,
): undefined | UserOrgSelectorResolveRecords {
  const userResolveRecords = field.userResolveRecords;
  if (userResolveRecords && !tenantId) return userResolveRecords;
  if (field.userLoadApi && !userResolveRecords) return undefined;
  return async (ids) => {
    // 回显缺少单个组织，显式使用当前授权组织，避免服务端回退到默认组织。
    const tree = tenantId
      ? filterTenantOrganizations(
          await rbacService.fetchAuthorizedOrgTreeByTenant(tenantId),
          tenantId,
        )
      : await rbacService.fetchAuthorizedOrgTree({ assembleTree: true });
    let orgIds: string[] = [];
    const visit = (nodes: Record<string, any>[]) => {
      for (const node of nodes) {
        if (node.id) orgIds.push(String(node.id));
        visit(node.children || []);
      }
    };
    visit(tree);
    orgIds = [...new Set(orgIds)];
    if (orgIds.length === 0) return [];
    if (userResolveRecords && tenantId) {
      const records = await userResolveRecords(ids);
      const authorized = new Set(orgIds);
      const requested = new Set(ids);
      return records.filter(
        (item) =>
          requested.has(item.id) &&
          String(item.tenantId || item.raw?.tenantId || '') === tenantId &&
          authorized.has(String(item.orgId || item.raw?.orgId || '')),
      );
    }
    const items: Record<string, any>[] = [];
    for (let offset = 0; offset < ids.length; offset += 100) {
      const batch = ids.slice(offset, offset + 100);
      const page = await fetchCrudList<Record<string, any>>(
        tenantId ? '/User/selectorCandidates' : '/User/list',
        {
          ...(tenantId ? { tenantId } : {}),
          idList: batch,
          pageIndex: 1,
          pageSize: batch.length,
        },
        apiModuleBase,
        tenantId
          ? { globalUserOrgContext: { tenantId, orgIds } }
          : { globalUserOrgContext: { orgIds } },
      );
      items.push(...(page.items || []));
    }
    const allowedIds = new Set(ids);
    return items
      .filter((item) => allowedIds.has(String(item.id)))
      .map((item) => ({
        id: String(item.id),
        kind: 'user' as const,
        name: String(item.name || item.id),
        raw: item,
      }));
  };
}
