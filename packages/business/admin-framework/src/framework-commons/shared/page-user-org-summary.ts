import { inject, onScopeDispose, provide, ref, watch } from 'vue';

import { useAccessStore, useUserStore } from '@vben/runtime/stores';

import { rbacService } from '../app/api/rbac-service';
import { requestClient } from '../app/api/request';
import {
  currentGlobalDomainIds,
  globalDomainContextRevision,
} from '../app/global-domain-context-state';
import {
  currentGlobalOrgIds,
  currentGlobalOwnerIds,
  currentGlobalTenantId,
  globalOrgContextRevision,
  isGlobalUserOrgContextEnabled,
} from '../app/global-org-context-state';
import { subscribeDataAttrPolicyInvalidation } from '../data-attr-policy';
import { isPlatformUser } from './user-identity';

export interface UserOrgSummary {
  enable?: boolean | null;
  id: string;
  label: string;
  status?: null | string;
}
export type UserOrgKind = 'org' | 'user';
export interface UserOrgSummaryRequest {
  orgIds?: string[];
  tenantId?: string;
  userIds?: string[];
}
type Result = { organizations?: UserOrgSummary[]; users?: UserOrgSummary[] };
type Loader = (request: UserOrgSummaryRequest) => Promise<Result>;

export function formatUserOrgSummary(item: UserOrgSummary): string {
  return item.label;
}

async function loadSummaries(request: UserOrgSummaryRequest): Promise<Result> {
  return requestClient.post<Result>(
    rbacService.buildRequestPath('loadUserAndOrgById'),
    {
      targetOrgIdList: request.orgIds,
      userIdList: request.userIds,
    },
    {
      params: {
        tenantId: request.tenantId,
      },
    },
  );
}

/** 每个页面创建独立实例；调用方在身份、授权或范围变化时调用 clear。 */
export function createPageUserOrgSummaryCache(loader: Loader = loadSummaries) {
  const revision = ref(0);
  const items = new Map<string, UserOrgSummary>();
  const pending = new Map<string, Promise<void>>();
  const absentUntil = new Map<string, number>();
  let generation = 0;
  const key = (tenant: string | undefined, kind: UserOrgKind, id: string) =>
    JSON.stringify([tenant || '', kind, id]);
  function clear() {
    generation++;
    items.clear();
    absentUntil.clear();
    pending.clear();
    revision.value++;
  }
  function get(kind: UserOrgKind, id: unknown, tenantId?: string) {
    void revision.value;
    return items.get(key(tenantId, kind, String(id ?? '')));
  }
  async function load(request: UserOrgSummaryRequest) {
    const tenantId = request.tenantId;
    const collect = (ids: string[] | undefined, kind: UserOrgKind) =>
      [...new Set(ids || [])].filter(
        (id) =>
          typeof id === 'string' &&
          id.trim() &&
          !items.has(key(tenantId, kind, id)) &&
          (absentUntil.get(key(tenantId, kind, id)) ?? 0) <= Date.now(),
      );
    const orgIds = collect(request.orgIds, 'org');
    const userIds = collect(request.userIds, 'user');
    const waits = new Set<Promise<void>>();
    const missing = (ids: string[], kind: UserOrgKind) =>
      ids.filter((id) => {
        const existing = pending.get(key(tenantId, kind, id));
        if (existing) waits.add(existing);
        return !existing;
      });
    const orgs = missing(orgIds, 'org');
    const users = missing(userIds, 'user');
    const ticket = generation;
    for (
      let offset = 0;
      offset < Math.max(orgs.length, users.length);
      offset += 1000
    ) {
      const batchOrgs = orgs.slice(offset, offset + 1000);
      const batchUsers = users.slice(offset, offset + 1000);
      const keys = [
        ...batchOrgs.map((id) => key(tenantId, 'org', id)),
        ...batchUsers.map((id) => key(tenantId, 'user', id)),
      ];
      const task = (async () => {
        try {
          const result = await loader({
            tenantId,
            orgIds: batchOrgs,
            userIds: batchUsers,
          });
          if (generation !== ticket) return;
          for (const [kind, requested, list] of [
            ['org', batchOrgs, result.organizations],
            ['user', batchUsers, result.users],
          ] as const) {
            const allowed = new Set(requested);
            for (const item of list || []) {
              if (
                allowed.has(item.id) &&
                typeof item.label === 'string' &&
                item.label.trim()
              )
                items.set(key(tenantId, kind, item.id), item);
            }
          }
          const until = Date.now() + 30 * 60_000;
          for (const k of keys) {
            if (items.has(k)) {
              absentUntil.delete(k);
            } else {
              absentUntil.set(k, until);
            }
          }
          revision.value++;
        } finally {
          if (generation === ticket) for (const k of keys) pending.delete(k);
        }
      })();
      for (const k of keys) pending.set(k, task);
      waits.add(task);
    }
    await Promise.all(waits);
  }
  return { clear, get, load };
}

type PageSummaryCache = ReturnType<typeof createPageUserOrgSummaryCache> & {
  contextRevision: ReturnType<typeof ref<number>>;
};
const pageSummaryKey = Symbol('page-user-org-summary');

/** 在组件 setup 中调用；优先复用页面父组件提供的缓存。 */
export function usePageUserOrgSummaryCache(
  options?: { tenantBoundOrganizations?: boolean },
): PageSummaryCache {
  const inherited = inject<PageSummaryCache | undefined>(
    pageSummaryKey,
    undefined,
  );
  if (inherited) return inherited;
  const user = useUserStore();
  const cache = createPageUserOrgSummaryCache((request) => {
    // 同租户摘要由服务端按当前身份确定范围。只调整发送参数，缓存键仍使用原记录租户。
    const current = user.userInfo;
    const boundOrgOnly = options?.tenantBoundOrganizations === true &&
      current?.tenantUser === true && current.tenantId == null && !request.userIds?.length;
    if (request.tenantId && (current?.tenantId === request.tenantId || boundOrgOnly) && !isPlatformUser(current)) {
      return loadSummaries({ ...request, tenantId: undefined });
    }
    return loadSummaries(request);
  });
  const access = useAccessStore();
  const contextRevision = ref(0);
  const reset = () => {
    cache.clear();
    contextRevision.value++;
  };
  const unsubscribe = subscribeDataAttrPolicyInvalidation(reset);
  watch(
    () =>
      JSON.stringify([
        user.userInfo,
        access.accessToken,
        access.accessCodes,
        currentGlobalTenantId.value,
        currentGlobalOrgIds.value,
        currentGlobalOwnerIds.value,
        currentGlobalDomainIds.value,
        globalOrgContextRevision.value,
        globalDomainContextRevision.value,
        isGlobalUserOrgContextEnabled(),
      ]),
    reset,
    { immediate: true, flush: 'sync' },
  );
  onScopeDispose(() => {
    unsubscribe();
    cache.clear();
  });
  return { ...cache, contextRevision };
}

/** 自定义页面在 setup 中提供缓存给子级标准 CRUD。 */
export function providePageUserOrgSummaryCache(
  options?: { tenantBoundOrganizations?: boolean },
): PageSummaryCache {
  const cache = usePageUserOrgSummaryCache(options);
  provide(pageSummaryKey, cache);
  return cache;
}
