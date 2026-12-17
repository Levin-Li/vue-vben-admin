import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';

import { buildCrudQueryItems } from '@levin/admin-framework/framework-commons/shared/crud-query-items';
import { describe, expect, it, vi } from 'vitest';

import { areaPageCrudConfig } from '../area/config';
import { backendFixedJobPageCrudConfig } from '../backend-fixed-job/config';
import { domainSslCertPageCrudConfig } from '../domain-ssl-cert/config';
import { electronicContractTemplatePageCrudConfig } from '../electronic-contract-template/config';
import { electronicContractPageCrudConfig } from '../electronic-contract/config';
import { globalOrgSelectorSettingPageCrudConfig } from '../global-org-selector-setting/config';
import { importExportTemplatePageCrudConfig } from '../import-export-template/config';
import { nationPageCrudConfig } from '../nation/config';
import { platformDomainPageCrudConfig } from '../platform-domain/config';
import { settingPageCrudConfig } from '../setting/config';
import { createTicketQueueCrudConfig } from '../ticket-queue/config';
import { createTicketCrudConfig } from '../ticket/config';
import { workflowRequestPageConfig } from '../workflow-request/config';

vi.mock('@vben/runtime/stores', async (original) => ({
  ...(await original<typeof import('@vben/runtime/stores')>()),
  useUserStore: () => ({ userInfo: { platformUser: true } }),
}));

// 实际配置经公共查询项构造器生成入口，不依赖同名列表列或编辑字段。
function queryKeys(config: CrudPageConfig) {
  return buildCrudQueryItems(config.fields.filter((field) => field.search)).map(
    (item) => item.key,
  );
}

describe('名称查询遵循真实接口参数', () => {
  it.each([
    [domainSslCertPageCrudConfig, 'containsName'],
    [electronicContractPageCrudConfig, 'containsName'],
    [electronicContractTemplatePageCrudConfig, 'containsName'],
    [globalOrgSelectorSettingPageCrudConfig, 'containsName'],
    [importExportTemplatePageCrudConfig, 'name'],
    [workflowRequestPageConfig, 'title'],
  ] as const)('页面提供正确名称条件', (config, key) => {
    expect(queryKeys(config)).toContain(key);
    expect(
      queryKeys(config).filter((item) =>
        ['containsName', 'name', 'title'].includes(item),
      ),
    ).toEqual([key]);
  });
  it('专用工单和受理队列也提供标题和名称入口', () => {
    const service = { list: vi.fn() };
    const ticket = createTicketCrudConfig({
      apiService: service,
      statuses: [],
      stateLabel: String,
    });
    const queue = createTicketQueueCrudConfig({ apiService: service });
    expect(queryKeys(ticket)).toContain('title');
    expect(queryKeys(queue)).toContain('name');
  });
});

describe('非自动生成编号保留且默认可达', () => {
  it.each([
    areaPageCrudConfig,
    backendFixedJobPageCrudConfig,
    nationPageCrudConfig,
    platformDomainPageCrudConfig,
    settingPageCrudConfig,
  ])('收起查询仍保留编号', (config) => {
    expect(queryKeys(config)).toContain('id');
    const visible = config.fields
      .filter((field) => field.search)
      .toSorted(
        (a, b) =>
          (a.searchOrder ?? config.fields.indexOf(a)) -
          (b.searchOrder ?? config.fields.indexOf(b)),
      );
    expect(
      visible
        .slice(0, config.searchCollapsedCount ?? 2)
        .map((field) => field.key),
    ).toContain('id');
  });
});
