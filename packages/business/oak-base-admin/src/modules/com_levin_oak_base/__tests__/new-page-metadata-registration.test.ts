import {
  flattenSyncMenuItems,
  toEditableSyncMenuItems,
  toSelectedSyncMenuItems,
} from '@levin/admin-framework/framework-commons/app/layouts/sync-menu-routes-state';
import { getResAuthorizeMeta, getServiceMeta } from '@levin/admin-framework';
import { buildModuleSyncMenuPayload } from '@levin/admin-framework/framework-commons/app/utils/sync-menu-routes';
import { describe, expect, it } from 'vitest';

import { dailyAccessStatService } from '../api/daily-access-stat-service';
import { workflowNotificationRouteService } from '../api/workflow-notification-route-service';
import { oakBaseAdminBackendRouteMappings } from '../backend-route-mappings';
import { createOakBaseAdminModule } from '../module';
import { oakBaseAdminPageMap } from '../page-map';
import { pageMeta as dailyAccessStatMeta } from '../views/daily-access-stat/config';
import { pageMeta as auditMeta } from '../views/notification-audit/config';
import { pageMeta as robotNotifyGroupMeta } from '../views/robot-notify-group/config';
import { pageMeta as mailboxMeta } from '../views/support-mailbox-setting/config';
import { pageMeta as queueMeta } from '../views/ticket-queue/config';
import { pageMeta as ticketMeta } from '../views/ticket/config';
import { pageMeta as workflowRouteMeta } from '../views/workflow-notification-route/config';

// 导入真实配置与真实映射模块，不替换glob/pageMeta或API服务元数据。
describe('新增业务页真实eager元数据注册', () => {
  it('真实启用模块能同步全部页面，mapping不声明name且payload内部名来自path', () => {
    const module = createOakBaseAdminModule();
    expect(
      module.backendRouteMappings?.every(
        (mapping) => !Object.hasOwn(mapping, 'name'),
      ),
    ).toBe(true);
    const payload = buildModuleSyncMenuPayload([module]);
    const flatten = (items: typeof payload.menuList): typeof payload.menuList =>
      items.flatMap((item) => [item, ...flatten(item.children || [])]);
    const items = flatten(payload.menuList);
    expect(items.length).toBeGreaterThan(5);
    expect(
      items.every((item) => item.name === item.path.replaceAll('/', '_')),
    ).toBe(true);
    for (const resource of [
      'WorkflowStart',
      'WorkflowNotificationRoute',
      'Ticket',
      'TicketQueue',
      'SupportMailboxSetting',
      'NotificationAudit',
      'RobotNotifyGroup',
    ]) {
      expect(
        items.filter((item) => item.path === `/clob/V1/${resource}`),
      ).toHaveLength(1);
    }
  });

  it.each([
    'notification-audit',
    'robot-notify-group',
    'support-mailbox-setting',
    'ticket-queue',
    'ticket',
    'workflow-notification-route',
  ])('%s真实lazy loader返回Vue页面组件', async (directory) => {
    const loader =
      oakBaseAdminPageMap[`/system/com_levin_oak_base/${directory}/index.vue`];
    expect(loader).toBeTypeOf('function');
    if (typeof loader !== 'function') throw new Error('页面loader未注册');
    const component = await loader();
    expect(component).toHaveProperty('default');
    expect(
      (component as { default: { render?: unknown; setup?: unknown } }).default
        .setup,
    ).toBeTypeOf('function');
    expect(
      (component as { default: { render?: unknown; setup?: unknown } }).default
        .render,
    ).toBeTypeOf('function');
  });

  it('通知路由五个动作与资源均使用真实业务权限，其他资源不被放宽', () => {
    expect(getServiceMeta(workflowNotificationRouteService).type).toBe(
      '业务数据-工作流通知路由',
    );
    for (const key of [
      'list',
      'retrieve',
      'create',
      'update',
      'remove',
    ] as const) {
      const metadata = getResAuthorizeMeta(
        workflowNotificationRouteService[key] as Parameters<
          typeof getResAuthorizeMeta
        >[0],
      );
      expect(metadata.type).toBe('业务数据-工作流通知路由');
      expect(metadata.onlyRequireAuthenticated).not.toBe(true);
      expect(metadata.ignored).not.toBe(true);
    }
  });

  it('性能监控以只读操作进入运维路由并指向真实页面', () => {
    expect(dailyAccessStatMeta.title).toBe('性能监控');
    expect(getServiceMeta(dailyAccessStatService).controllerClass).toBe(
      'com.levin.oak.base.controller.BizDailyAccessMonitorController',
    );
    const mapping = oakBaseAdminBackendRouteMappings.find(
      (item) => item.path === '/clob/V1/DailyAccessStat',
    );
    expect(mapping).toMatchObject({
      title: dailyAccessStatMeta.title,
      description: dailyAccessStatMeta.description,
      sourceFilePath:
        'modules/com_levin_oak_base/views/daily-access-stat/index.vue',
      viewPath: '/system/com_levin_oak_base/daily-access-stat/index.vue',
    });
    expect(mapping?.operations?.map((operation) => operation.opName)).toEqual([
      'overview',
      'top20',
    ]);
    expect(
      getResAuthorizeMeta(
        dailyAccessStatService.top20 as Parameters<
          typeof getResAuthorizeMeta
        >[0],
      ),
    ).toMatchObject({
      domain: 'com.levin.oak.base',
      type: '系统数据-每日访问统计',
      action: '查询 IP 或用户访问 Top 20',
    });
    expect(
      getResAuthorizeMeta(
        dailyAccessStatService.overview as Parameters<
          typeof getResAuthorizeMeta
        >[0],
      ),
    ).toMatchObject({
      domain: 'com.levin.oak.base',
      type: '系统数据-每日访问统计',
      action: '查询每日访问及节点性能概览',
    });
  });

  it.each([
    ['NotificationAudit', 'notification-audit', auditMeta],
    ['RobotNotifyGroup', 'robot-notify-group', robotNotifyGroupMeta],
    ['SupportMailboxSetting', 'support-mailbox-setting', mailboxMeta],
    ['TicketQueue', 'ticket-queue', queueMeta],
    ['Ticket', 'ticket', ticketMeta],
    [
      'WorkflowNotificationRoute',
      'workflow-notification-route',
      workflowRouteMeta,
    ],
  ] as const)('%s具备唯一的真实页面元数据', (resource, directory, metadata) => {
    const mappings = oakBaseAdminBackendRouteMappings.filter(
      (item) => item.path === `/clob/V1/${resource}`,
    );
    expect(mappings).toHaveLength(1);
    expect(mappings[0]).toMatchObject({
      title: metadata.title,
      description: metadata.description,
      sourceFilePath: `modules/com_levin_oak_base/views/${directory}/index.vue`,
      viewPath: `/system/com_levin_oak_base/${directory}/index.vue`,
    });
    expect(mappings[0]?.operations?.length).toBeGreaterThan(0);
  });
});

it('上传页面路由时随所选页面和按钮发送已确认的依赖，不覆盖已有菜单', () => {
  const module = createOakBaseAdminModule();
  const { menuList } = buildModuleSyncMenuPayload([module]);
  const tree = toEditableSyncMenuItems(menuList);
  const selected = new Set(flattenSyncMenuItems(tree).map((item) => item.key));
  const payload = toSelectedSyncMenuItems(tree, selected, {
    overrideExisting: new Set(),
  });
  const flatten = (rows: typeof payload): typeof payload =>
    rows.flatMap((item) => [item, ...flatten(item.children ?? [])]);
  const uploaded = flatten(JSON.parse(JSON.stringify(payload)));
  const tested = (module.backendRouteMappings ?? []).filter(
    (page) =>
      !page.hideInMenu &&
      (page.requireAuthorizations?.length || page.operations?.length),
  );
  for (const page of tested) {
    const item = uploaded.find((row) => row.path === page.path);
    expect(item?.mergeDependencies, page.path).toBe(true);
    expect(item?.overrideExisting, page.path).toBe(false);
    expect(item?.requireAuthorizations ?? [], page.path).toEqual(
      page.requireAuthorizations ?? [],
    );
    for (const op of page.operations ?? []) {
      const button = item?.opButtonList?.find((o) => o.opName === op.opName);
      expect(
        button?.requireAuthorizations,
        page.path + '/' + op.opName,
      ).toEqual([...new Set(op.requireAuthorizations)]);
    }
  }
  const customer = uploaded.find((item) => item.path === '/clob/V1/Customer');
  expect(customer?.requireAuthorizations).toContain(
    'com.levin.oak.base:业务数据-法律主体::查询列表',
  );
  expect(customer?.requireAuthorizations).not.toContain(
    'com.levin.oak.base:平台数据-平台租户::查询列表',
  );
  console.log(
    '已核对路由上传权限',
    tested.length,
    '个页面',
    tested.reduce((count, page) => count + (page.operations?.length ?? 0), 0),
    '个操作',
  );
});
