import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';

import { readFileSync } from 'node:fs';

import {
  initializeDataAttrFieldGrants,
  loadDataAttrPolicy,
} from '@levin/admin-framework';
import { resolveCrudDataAttrTarget } from '@levin/admin-framework/framework-commons/shared/crud-data-attr-access';
import {
  nameIdKey,
  withNameIdQuery,
} from '@levin/admin-framework/framework-commons/shared/crud-name-id';
import { describe, expect, it } from 'vitest';

import { OAK_BASE_API_MODULE } from '../api/_module';
import { oakDataAttrIndex } from '../api/generated-data-attr-shards';
import { registerLazyOakDataAttrContract } from '../api/register-lazy-data-attr-contract';
import { reportDefinitionManagementService } from '../api/report-definition-management-service';
import { definitionCrudConfig } from '../views/domain-data-dynamic-model/definition-crud-adapter';
import { createReportCrudConfig } from '../views/report-center/report-crud-config';
import { dataSourceCrudConfig } from '../views/report-data-source/crud-config';

const inventory = JSON.parse(
  readFileSync('scripts/admin-page-inventory.json', 'utf8'),
);
const modules = import.meta.glob('../views/*/config.ts', { eager: true });
const factories: Record<string, () => CrudPageConfig> = {
  'report-center': () =>
    createReportCrudConfig(reportDefinitionManagementService, {
      writeEnabled: true,
      openDesign: async () => {},
    }),
  'report-data-source': () => dataSourceCrudConfig(),
  'domain-data-dynamic-model': () =>
    definitionCrudConfig({
      context: () => '',
      ownerAllowed: true,
      rowActions: [],
      scopes: [],
    }),
};
function load(page: string, platform: boolean): CrudPageConfig {
  const create = factories[page];
  if (create) return create();
  const source = Object.entries(
    modules[`../views/${page === 'org-user' ? 'user' : page}/config.ts`] || {},
  );
  const fixed = source.find(
    ([key, value]) =>
      /Page(?:Crud)?Config$/.test(key) && typeof value === 'object',
  );
  if (fixed) return fixed[1] as CrudPageConfig;
  const factory = source.find(([key]) =>
    /^create.*CrudConfig$/.test(key),
  )?.[1] as (options: Record<string, unknown>) => CrudPageConfig;
  return factory({
    apiService: {},
    isPlatformUser: platform,
    canSelectTenant: platform,
    showOrganization: platform,
    canQueryTenant: platform,
    target: 'Internal',
    statuses: [],
    businessOptions: [],
    canCreate: true,
  });
}

// 数据集由页面内 computed 组装，直接在 shared-dataset-page.test.ts 挂载并核对。
// 组织用户复用用户配置，再由页面关闭组织与租户的独立查询项。
describe('管理页面规范', () => {
  registerLazyOakDataAttrContract();
  initializeDataAttrFieldGrants({ version: 1, allowed: [] });
  for (const route of inventory.routes) {
    const page = route.view.split('/')[2];
    if (
      route.classification !== 'shared-crud' ||
      page === 'report-shared-dataset'
    )
      continue;
    it(route.resource, async () => {
      for (const platform of [true, false]) {
        const c = {
          apiModuleBase: OAK_BASE_API_MODULE,
          ...load(page, platform),
        };
        for (const field of [
          ...c.fields,
          ...(c.detailFields || []),
          ...(c.detailExtraFields || []),
        ]) {
          if (
            ['__tenant', 'tenantId', 'tenantName'].includes(field.key) ||
            field.type === 'tenant'
          )
            expect(field.visibleForPlatformUser, field.key).toBe(true);
        }
        for (const path of c.listTables?.map((t) => t.listPath) || [
          c.listPath,
        ]) {
          const target = resolveCrudDataAttrTarget(
            c,
            'list',
            path || `${c.apiBase}/list`,
          );
          if (!target) throw new Error(`缺少列表接口 ${page}`);
          const policy = await loadDataAttrPolicy(target.method, target.path);
          // 缺少静态声明时运行时会返回兼容策略，不能将它当成真实列表契约。
          expect(
            oakDataAttrIndex.policies.some(
              (item) =>
                item.id === policy.id &&
                item.methods.includes(target.method) &&
                item.pathPatterns.includes(target.path),
            ),
            target.path,
          ).toBe(true);
          const supported = policy.requestRoots.some((root) =>
            policy.nodes[root.nodeId]?.fields?.some(
              (field) =>
                field.name === nameIdKey &&
                policy.nodes[field.nodeId]?.kind === 'array',
            ),
          );
          const fields = withNameIdQuery(c.fields, supported);
          if (supported) {
            expect(
              fields.filter((field) => field.key === nameIdKey && field.search),
            ).toHaveLength(1);
            for (const field of fields.filter(
              (item) =>
                item.search &&
                ['containsId', 'containsName', 'id', 'name'].includes(item.key),
            ))
              expect(field.defaultHidden?.query, field.key).toBe(true);
          } else {
            expect(fields).toBe(c.fields);
          }
        }
      }
    });
  }
});
