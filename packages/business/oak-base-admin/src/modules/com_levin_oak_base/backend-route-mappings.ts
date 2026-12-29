import type { AdminBackendRouteMapping } from '@levin/admin-framework';

type ReportAwareRouteMapping = AdminBackendRouteMapping & {
  menuInstancePath?: { prefix: string; parameter: string };
};

import {
  buildAdminPageOperations,
  getServiceMeta,
} from '@levin/admin-framework';

import {
  oakBaseAdminCrudResources,
  oakPaymentMenuGroup,
  oakReportCenterMenuGroup,
  oakReportViewMenuGroup,
  oakWorkflowMenuGroup,
  oakWorkflowResources,
} from './admin-crud';
import * as oakBaseApi from './api';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import scanned from './generated-menu-permissions.json';
import { reportDataSourceService } from './api/report-data-source-service';
import { reportSharedDatasetService } from './api/report-shared-dataset-service';
import { pageMeta as dailyAccessStatPageMeta } from './views/daily-access-stat/config';
import { pageMeta as dataModelRecordPageMeta } from './views/data-model-record-page/config';
import { pageMeta as dataModelPageMeta } from './views/domain-data-dynamic-model/config';
import { pageMeta as notificationAuditPageMeta } from './views/notification-audit/config';
import { pageMeta as myTicketsPageMeta } from './views/my-tickets/config';
import { pageMeta as myHandlingTicketsPageMeta } from './views/my-handling-tickets/config';
import { pageMeta as robotNotifyGroupPageMeta } from './views/robot-notify-group/config';
import { pageMeta as reportDataSourcePageMeta } from './views/report-data-source/config';
import { pageMeta as reportSharedDatasetPageMeta } from './views/report-shared-dataset/config';
import { pageMeta as reportCenterPageMeta } from './views/report-center/config';
import { pageMeta as reportViewPageMeta } from './views/report-view/config';
import { pageMeta as reportDesignerPageMeta } from './views/report-designer/config';
import { pageMeta as supportMailboxSettingPageMeta } from './views/support-mailbox-setting/config';
import { pageMeta as ticketQueuePageMeta } from './views/ticket-queue/config';
import { pageMeta as ticketPageMeta } from './views/ticket/config';
import { pageMeta as workflowNotificationRoutePageMeta } from './views/workflow-notification-route/config';

const MODULE_VIEW_PREFIX = '/system/com_levin_oak_base';
const MODULE_SOURCE_PREFIX = 'modules/com_levin_oak_base/views';

interface PageMeta {
  description: string;
  name: string;
  title: string;
}

// 新业务页的元数据显式 eager 注册，服务运行期间新增文件也不会依赖旧 glob 缓存。
// 源码与构建包分别使用 ts/mjs，索引键统一为同一个逻辑页面位置。
const discoveredPageMeta = import.meta.glob(
  ['./views/**/config.ts', './views/**/config.mjs'],
  {
    eager: true,
    import: 'pageMeta',
  },
) as Record<string, PageMeta>;
const pageMetaModules: Record<string, PageMeta> = {
  ...Object.fromEntries(
    Object.entries(discoveredPageMeta).map(([path, metadata]) => [
      path.replace(/\.mjs$/, '.ts'),
      metadata,
    ]),
  ),
  './views/domain-data-dynamic-model/config.ts': dataModelPageMeta,
  './views/data-model-record-page/config.ts': dataModelRecordPageMeta,
  './views/daily-access-stat/config.ts': dailyAccessStatPageMeta,
  './views/notification-audit/config.ts': notificationAuditPageMeta,
  './views/my-tickets/config.ts': myTicketsPageMeta,
  './views/my-handling-tickets/config.ts': myHandlingTicketsPageMeta,
  './views/robot-notify-group/config.ts': robotNotifyGroupPageMeta,
  './views/report-center/config.ts': reportCenterPageMeta,
  './views/report-data-source/config.ts': reportDataSourcePageMeta,
  './views/report-shared-dataset/config.ts': reportSharedDatasetPageMeta,
  './views/report-view/config.ts': reportViewPageMeta,
  './views/report-designer/config.ts': reportDesignerPageMeta,
  './views/support-mailbox-setting/config.ts': supportMailboxSettingPageMeta,
  './views/ticket-queue/config.ts': ticketQueuePageMeta,
  './views/ticket/config.ts': ticketPageMeta,
  './views/workflow-notification-route/config.ts':
    workflowNotificationRoutePageMeta,
};

function getPageMeta(sourceFilePath: string): PageMeta {
  const relativePagePath = sourceFilePath
    .replace(`${MODULE_SOURCE_PREFIX}/`, '')
    .replace(/\/[^/]+$/, '');
  const metadataPath = `./views/${relativePagePath}/config.ts`;
  const pageMeta = pageMetaModules[metadataPath];

  if (!pageMeta) {
    throw new Error(`页面缺少 pageMeta：${sourceFilePath}`);
  }

  return pageMeta;
}

/**
 * 实际页面目录不一定等于实体短类名的 kebab-case。
 * 电子合同以完整领域名称命名，避免生成 EContract 时产生难读且不存在的 e-contract 路径。
 */
const CRUD_PAGE_DIRECTORY_OVERRIDES: Readonly<Record<string, string>> = {
  EContract: 'electronic-contract',
  EContractTemplate: 'electronic-contract-template',
  EInvoice: 'electronic-invoice',
  EInvoiceProviderConnection: 'electronic-invoice-provider-connection',
  UserPersonalSetting: 'user-setting',
};
const CRUD_ROUTE_PATH_PREFIX = '/clob/V1';

function toKebabCase(value: string) {
  return value
    .replaceAll(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .replaceAll(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();
}

function getPageOperations(resource: string) {
  if (resource === 'MemberManagement')
    return buildAdminPageOperations(oakBaseApi.userService)
      .filter(op => ['create', 'retrieve', 'update', 'assignRoles', 'resetPassword'].includes(op.opName));
  // 两个组织页单独登记成员操作，组织查询不附带用户读取或写入权。
  if (resource === 'OrgStructure' || resource === 'Org') {
    return [
      ...buildAdminPageOperations(oakBaseApi.orgService)
        .filter(op => resource === 'Org' || op.opName !== 'delete'),
      ...(['list', 'create'] as const).map(method => ({
        apiMethods: [method === 'list' ? 'viewMembers' : 'addMember'],
        label: method === 'list' ? '查看成员' : '添加成员',
        description: method === 'list' ? '查询组织成员' : '在组织内新增用户',
        opName: method === 'list' ? 'viewMembers' : 'addMember',
        requireAuthorizations: buildApiMethodPermissions(oakBaseApi.userService, method),
      })),
    ];
  }
  // 组织与用户组合页仅复用用户编辑动作，不引入用户管理的其它专用权限。
  if (resource === 'OrgUser')
    return buildAdminPageOperations(oakBaseApi.userService).filter(op=>op.apiMethods.includes('update'));
  if (resource === 'ReportDataSource')
    return buildAdminPageOperations(reportDataSourceService);
  if (resource === 'ReportDataset')
    return buildAdminPageOperations(reportSharedDatasetService);
  if (resource === 'ReportDefinition')
    return buildAdminPageOperations(
      oakBaseApi.reportDefinitionManagementService,
    );
  if (resource === 'Ticket')
    return buildAdminPageOperations(oakBaseApi.ticketService);
  if (resource === 'TicketQueue')
    return buildAdminPageOperations(oakBaseApi.ticketQueueService);
  if (resource === 'SupportMailboxSetting')
    return buildAdminPageOperations(oakBaseApi.supportMailboxSettingService);
  if (resource === 'NotificationAudit')
    return buildAdminPageOperations(oakBaseApi.notificationAuditService);
  // 工作流宿主页组合两个明确控制器的操作；运行页复用公共服务但仍上传真实操作权限。
  if (resource === 'WorkflowDefinition') {
    return [
      ...buildAdminPageOperations(oakBaseApi.workflowDefinitionService),
      ...buildAdminPageOperations(
        oakBaseApi.workflowDefinitionVersionService,
      ).map((operation) =>
        operation.opName === 'create'
          ? { ...operation, opName: 'createVersion' }
          : operation,
      ),
    ];
  }
  if (resource === 'WorkflowStart') {
    return buildAdminPageOperations(oakBaseApi.workflowRuntimeService).filter(
      (operation) =>
        ['businessRecords', 'eligibility', 'manualStarts', 'start'].includes(
          operation.opName,
        ),
    );
  }
  if (resource === 'MyWorkflow')
    return buildAdminPageOperations(oakBaseApi.workflowRuntimeService);
  if (resource === 'WorkflowInstance')
    return buildAdminPageOperations(oakBaseApi.workflowManagementService);
  if (resource === 'WorkflowRequest') {
    return [
      ...buildAdminPageOperations(oakBaseApi.workflowRequestService),
      ...buildAdminPageOperations(oakBaseApi.workflowRuntimeService).filter(
        (operation) => ['retry', 'start'].includes(operation.opName),
      ),
    ];
  }
  const expectedBasePath = `/${resource}`;
  const service = Object.values<unknown>(oakBaseApi).find(
    (candidate): candidate is object =>
      Boolean(candidate) &&
      typeof candidate === 'object' &&
      getServiceMeta(candidate).basePath === expectedBasePath,
  );

  const operations = buildAdminPageOperations(service);
  // 原业务页的通用流程抽屉复用公开运行接口；登记权限仅用于分配，不会自动授予。
  if (
    [
      'Address',
      'Article',
      'ChannelPartner',
      'EContract',
      'SupplierPartner',
      'User',
    ].includes(resource)
  ) {
    return [
      ...operations,
      ...buildAdminPageOperations(oakBaseApi.workflowRuntimeService)
        .filter((operation) =>
          [
            'catalog',
            'eligibility',
            'history',
            'newRound',
            'resubmit',
            'retry',
            'roundState',
            'start',
          ].includes(operation.opName),
        )
        .map((operation) => ({
          ...operation,
          opName: `workflow${operation.opName.charAt(0).toUpperCase()}${operation.opName.slice(1)}`,
        })),
    ];
  }
  return operations;
}

function createCrudBackendRouteMapping(
  item: (typeof oakBaseAdminCrudResources)[number],
): AdminBackendRouteMapping {
  const pageDirectory =
    CRUD_PAGE_DIRECTORY_OVERRIDES[item.resource] || toKebabCase(item.name);
  const sourceFilePath =
    item.sourceFilePath || `${MODULE_SOURCE_PREFIX}/${pageDirectory}/index.vue`;
  const pageMeta = getPageMeta(sourceFilePath);

  return {
    description: pageMeta.description,
    icon: item.icon,
    keepAlive: true,
    // 分组只供前端授权后导航使用，不修改后端授权菜单或页面路径。
    ...(['ReportDefinition', 'ReportDataSource', 'ReportDataset'].includes(item.resource)
      ? { menuGroup: oakReportCenterMenuGroup }
      : {}),
    ...(item.resource === 'SettlementOrder'
      ? { menuGroup: oakPaymentMenuGroup }
      : {}),
    ...(oakWorkflowResources.includes(item.resource)
      ? { menuGroup: oakWorkflowMenuGroup }
      : {}),
    ...(['UserPersonalSetting', 'OrgStructure', 'MemberManagement'].includes(item.resource)
      ? {
          menuGroup: {
            icon: 'lucide:shield-check',
            parentPath: '/clob/V1/index',
            path: '/clob/V1/index/groups/用户&权限',
            title: '用户&权限',
          },
        }
      : {}),
    ...(item.resource === 'DataMaskingSetting'
      ? {
          menuGroup: {
            icon: 'lucide:settings-2',
            parentPath: '/clob/V1/index',
            path: '/clob/V1/index/groups/基础&设置',
            title: '基础&设置',
          },
        }
      : {}),
    ...(['MyTickets', 'MyHandlingTickets'].includes(item.resource)
      ? {
          fullPathKey: false,
          menuGroup: {
            icon: 'lucide:circle-user-round',
            parentPath: '/clob/V1/index',
            path: '/clob/V1/index/groups/个人&中心',
            title: '个人&中心',
          },
        }
      : {}),
    operations: getPageOperations(item.permissionResource || item.resource),
    ...(item.resource === 'WorkflowNotificationRoute'
      ? { preferLocalTitle: true }
      : {}),
    // 个人消息由登录态和服务端精确受众校验；没有菜单时仍允许从通知铃铛进入。
    ...(item.resource === 'MyMessages'
      ? { onlyRequireAuthenticated: true }
      : {}),
    path: `${CRUD_ROUTE_PATH_PREFIX}/${item.routePath || item.resource}`,
    ...(item.previousPath ? { previousPath: item.previousPath } : {}),
    resource: item.permissionResource || item.resource,
    sourceFilePath,
    title: pageMeta.title,
    viewPath:
      item.viewPath || `${MODULE_VIEW_PREFIX}/${pageDirectory}/index.vue`,
  };
}

const declaredMappings: ReportAwareRouteMapping[] = [
  {
    description: reportDesignerPageMeta.description,
    hideInMenu: true,
    icon: 'lucide:chart-no-axes-combined',
    menuGroup: oakReportCenterMenuGroup,
    operations: buildAdminPageOperations(oakBaseApi.reportDefinitionManagementService),
    path: '/clob/V1/ReportDesigner',
    onlyRequireAuthenticated: true,
    resource: 'ReportDefinition',
    sourceFilePath: `${MODULE_SOURCE_PREFIX}/report-designer/index.vue`,
    title: reportDesignerPageMeta.title,
    viewPath: `${MODULE_VIEW_PREFIX}/report-designer/index.vue`,
  },
  {
    description: reportViewPageMeta.description,
    hideInMenu: true,
    icon: 'lucide:chart-no-axes-combined',
    menuGroup: oakReportViewMenuGroup,
    menuInstancePath: { prefix: '/menu/report', parameter: 'reportId' },
    operations: buildAdminPageOperations(oakBaseApi.reportRuntimeService),
    path: '/clob/V1/ReportView',
    onlyRequireAuthenticated: true,
    resource: 'ReportView',
    sourceFilePath: `${MODULE_SOURCE_PREFIX}/report-view/index.vue`,
    title: reportViewPageMeta.title,
    viewPath: `${MODULE_VIEW_PREFIX}/report-view/index.vue`,
  },
  {
    description: dataModelRecordPageMeta.description,
    hideInMenu: true,
    icon: 'lucide:table-properties',
    operations: buildAdminPageOperations(oakBaseApi.dataModelService).filter(
      (item) =>
        [
          'createRecord',
          'deleteRecord',
          'queryRecords',
          'setEnabled',
          'updateRecord',
        ].includes(item.opName),
    ),
    path: '/clob/V1/DataModelRecord',
    onlyRequireAuthenticated: true,
    resource: 'DataModelRecord',
    sourceFilePath: `${MODULE_SOURCE_PREFIX}/data-model-record-page/index.vue`,
    title: dataModelRecordPageMeta.title,
    viewPath: `${MODULE_VIEW_PREFIX}/data-model-record-page/index.vue`,
  },
  {
    description: getPageMeta(`${MODULE_SOURCE_PREFIX}/help-center/index.vue`)
      .description,
    fullPathKey: false,
    icon: 'lucide:book-open',
    operations: [],
    onlyRequireAuthenticated: true,
    path: '/clob/V1/HelpCenter',
    resource: 'HelpCenter',
    sourceFilePath: `${MODULE_SOURCE_PREFIX}/help-center/index.vue`,
    title: getPageMeta(`${MODULE_SOURCE_PREFIX}/help-center/index.vue`).title,
    viewPath: `${MODULE_VIEW_PREFIX}/help-center/index.vue`,
  },
  {
    description: getPageMeta(
      `${MODULE_SOURCE_PREFIX}/named-scope-variable-acceptance/index.vue`,
    ).description,
    icon: 'lucide:scan-search',
    operations: [],
    onlyRequireAuthenticated: true,
    path: '/clob/V1/namedScopeVariableAcceptance',
    resource: 'NamedScopeVariableAcceptance',
    sourceFilePath: `${MODULE_SOURCE_PREFIX}/named-scope-variable-acceptance/index.vue`,
    title: getPageMeta(
      `${MODULE_SOURCE_PREFIX}/named-scope-variable-acceptance/index.vue`,
    ).title,
    viewPath: `${MODULE_VIEW_PREFIX}/named-scope-variable-acceptance/index.vue`,
  },
  {
    description: getPageMeta(`${MODULE_SOURCE_PREFIX}/acl-test/index.vue`)
      .description,
    title: getPageMeta(`${MODULE_SOURCE_PREFIX}/acl-test/index.vue`).title,
    icon: 'lucide:shield-check',
    operations: buildAdminPageOperations(oakBaseApi.aclTestService),
    onlyRequireAuthenticated: true,
    path: '/clob/V1/aclTest',
    resource: 'AclTest',
    sourceFilePath: `${MODULE_SOURCE_PREFIX}/acl-test/index.vue`,
    viewPath: `${MODULE_VIEW_PREFIX}/acl-test/index.vue`,
  },
  {
    description: getPageMeta(`${MODULE_SOURCE_PREFIX}/home/index.vue`)
      .description,
    icon: 'lucide:house',
    path: '/clob/V1/index',
    resource: 'AdminHome',
    sourceFilePath: `${MODULE_SOURCE_PREFIX}/home/index.vue`,
    title: getPageMeta(`${MODULE_SOURCE_PREFIX}/home/index.vue`).title,
    viewPath: `${MODULE_VIEW_PREFIX}/home/index.vue`,
  },
  {
    description: getPageMeta(
      `${MODULE_SOURCE_PREFIX}/setting-for-tenant/index.vue`,
    ).description,
    icon: 'lucide:building',
    path: '/clob/V1/SettingForTenant',
    resource: 'SettingForTenant',
    sourceFilePath: `${MODULE_SOURCE_PREFIX}/setting-for-tenant/index.vue`,
    title: getPageMeta(`${MODULE_SOURCE_PREFIX}/setting-for-tenant/index.vue`)
      .title,
    viewPath: `${MODULE_VIEW_PREFIX}/setting-for-tenant/index.vue`,
  },
  ...oakBaseAdminCrudResources.map((item) =>
    createCrudBackendRouteMapping(item),
  ),
];

// 只对编译时定位到的服务方法读取运行时授权注解，未声明的方法不会按路径拼接权限。
type DependencyMap = Record<string, Record<string, string[]>>;
const apiServices = new Map<string, object[]>();
for (const item of new Set<unknown>([
  ...Object.values(oakBaseApi),
  reportDataSourceService,
  reportSharedDatasetService,
])) {
  if (!item || typeof item !== 'object') continue;
  const path = getServiceMeta(item).basePath;
  if (path) apiServices.set(path, [...(apiServices.get(path) ?? []), item]);
}

export function resolveScannedPermission(ref:string){
 const separator=ref.lastIndexOf('/');
 const path=ref.slice(0,separator);
 const method=ref.slice(separator+1);
 const candidates=apiServices.get(path)?.filter(item=>typeof Reflect.get(item,method)==='function');
 return candidates?.length===1?buildApiMethodPermissions(candidates[0],method):[];
}

function applyScannedPermissions(mapping: ReportAwareRouteMapping): ReportAwareRouteMapping {
  const refs = (scanned as DependencyMap)[mapping.sourceFilePath];
  if (!refs || mapping.onlyRequireAuthenticated) return mapping;
  const resources = (name: string) => (refs[name] ?? []).flatMap(resolveScannedPermission);
  const basic = [...new Set([...(mapping.requireAuthorizations ?? []), ...resources('basic')])];
  const operations = mapping.operations?.map(op => ({
    ...op,
    requireAuthorizations: [...new Set([
      ...op.requireAuthorizations,
      ...op.apiMethods.flatMap(resources),
    ])],
  }));
  // 导出只绑定本页列表，绝不把关联下拉的读取权转换成导出权。
  const serviceResource = mapping.resource === 'OrgStructure' ? 'Org'
    : mapping.resource === 'MemberManagement' ? 'User' : mapping.resource;
  const services = apiServices.get('/' + serviceResource);
  const list = services?.length === 1
    ? buildApiMethodPermissions(services[0], 'list')
    : [];
  if (list.length === 1 && basic.includes(list[0]!) && !operations?.some(op=>op.opName==='export')) {
    return {
      ...mapping, requireAuthorizations: basic,
      operations: [...(operations || []), {
        apiMethods: ['list'], description: '导出当前列表的已授权字段和记录',
        label: '导出', opName: 'export', requireAuthorizations: list,
      }],
    };
  }
  return {
    ...mapping,
    ...(basic.length ? { requireAuthorizations: basic } : {}),
    ...(operations ? { operations } : {}),
  };
}

export const oakBaseAdminBackendRouteMappings = declaredMappings.map(applyScannedPermissions);
