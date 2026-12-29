import { getListBeautifyColumnType } from '@levin/admin-framework/framework-commons/shared/list-beautify';
import { describe, expect, it, vi } from 'vitest';

import { createNotificationAuditCrudConfig } from '../views/notification-audit/config';
import { createSupportMailboxSettingCrudConfig } from '../views/support-mailbox-setting/config';
import { createWorkflowInstanceCrudConfig } from '../views/workflow-instance/config';
import { createWorkflowNotificationRouteCrudConfig } from '../views/workflow-notification-route/config';

describe('模块列表选项来源', () => {
  it('渠道文案转换后保留已加载候选，展示不增加请求', () => {
    const channels = [{ label: '邮件通知', value: 'Email' }];
    const channelLabel = (value: string) =>
      value === 'Email' ? '邮件通知' : value;
    const list = vi.fn();
    const loadChannels = vi.fn();
    const audit = createNotificationAuditCrudConfig({
      apiService: { list },
      canQueryTenant: false,
      channels,
      channelLabel,
      statuses: [],
      statusLabel: String,
    });
    const mailbox = createSupportMailboxSettingCrudConfig({
      list,
      channels,
      channelLabel,
    });
    const route = createWorkflowNotificationRouteCrudConfig({
      apiService: { list },
      channels,
      loadChannels,
    });
    for (const page of [audit, mailbox, route]) {
      const field = page.fields.find(
        (f) => f.key === 'channel' || f.key === 'inboundChannel',
      )!;
      expect(field.options).toBe(channels);
      expect(getListBeautifyColumnType(field)).toBe('enum');
    }
    expect(loadChannels).not.toHaveBeenCalled();
    expect(list).not.toHaveBeenCalled();
  });

  it('流程展示列有固定来源，流程定义关联查询不被当成枚举', () => {
    const config = createWorkflowInstanceCrudConfig({
      apiService: {},
      loadDefinitions: async () => [],
      showOrganization: false,
    });
    for (const key of ['outcome', 'effectStatus', 'executionStatus']) {
      expect(
        getListBeautifyColumnType(config.fields.find((f) => f.key === key)),
      ).toBe('enum');
    }
    const relation = config.fields.find((f) => f.key === 'definitionId');
    expect(relation).toBeDefined();
    expect(getListBeautifyColumnType(relation)).toBe('other');
  });
});
