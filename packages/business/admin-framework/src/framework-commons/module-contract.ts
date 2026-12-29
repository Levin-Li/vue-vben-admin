import type { Pinia } from 'pinia';

import type { App, Component } from 'vue';
import type { Router, RouteRecordRaw } from 'vue-router';

import type { AdminLocaleMessagesMap } from './locale-utils';
import type { AdminPageMap } from './page-registry';
import type { CrudPageConfig } from './shared/types';

export { collectAdminModuleLocales } from './locale-utils';

export interface AdminMenuItem {
  badge?: number | string;
  children?: AdminMenuItem[];
  disabled?: boolean;
  icon?: string;
  order?: number;
  path: string;
  permission?: string | string[];
  title: string;
}

export interface AdminModuleContext<
  RequestClient = unknown,
  UserInfo = unknown,
> {
  app: App;
  config?: Record<string, unknown>;
  getUser?: () => null | Promise<null | UserInfo> | UserInfo;
  hasPermission?: (permission: string | string[]) => boolean;
  pinia: Pinia;
  request: RequestClient;
  router: Router;
}

export interface AdminBackendRouteMapping {
  /** 旧标准菜单路径。仅在新页面已授权时提供旧链接跳转。 */
  previousPath?: string;
  description: string;
  /** false 表示同一页面的不同查询参数共用一个顶部页签。 */
  fullPathKey?: boolean;
  /** 隐藏此映射原路径的菜单并排除菜单同步；复用组件的独立业务路径不受影响。 */
  hideInMenu?: boolean;
  icon: string;
  /** 后端菜单映射后的本地页面是否保留标签实例状态。 */
  keepAlive?: boolean;
  /** 为菜单固定参数创建独立地址；参数只取自已授权菜单，不从 URL 接受。 */
  menuInstancePath?: { prefix: string; parameter: string };
  /** 仅在授权完成后调整菜单显示位置，不改变路由或后端菜单。 */
  menuGroup?: {
    /** 仅在同一分组已有同名标准入口时收起无固定参数的重复别名。 */
    collapsePageAliases?: boolean;
    icon?: string;
    parentPath: string;
    path: string;
    title: string;
  };
  /** 映射不声明路由名称；运行时始终从最终 path 生成。 */
  name?: string;
  /** 显式声明页面仅要求登录，不依赖后端菜单授权；默认仍要求菜单授权。 */
  onlyRequireAuthenticated?: boolean;
  /** 页面基本权限，不包含仅限具体操作的依赖。 */
  requireAuthorizations?: string[];
  operations?: AdminPageOperation[];
  path: string;
  /** 页面文案明确改名时，仅此映射优先使用本地标题；其它自定义菜单名仍由后端决定。 */
  preferLocalTitle?: boolean;
  resource: string;
  sourceFilePath: string;
  title: string;
  viewPath: string;
}

export interface AdminPageOperation {
  apiMethods: string[];
  description: string;
  label: string;
  opName: string;
  requireAuthorizations: string[];
}

export interface AdminFrontendModule<
  RequestClient = unknown,
  UserInfo = unknown,
> {
  apiModuleBase?: string;
  backendRouteMappings?: AdminBackendRouteMapping[];
  /** 由文档中心在框架侧统一提供。只在检索时加载章节元数据。 */
  agentDocuments?: () => Promise<import('./app/ai-agent/document-lookup').DocumentSource>;
  /** 仅在当前授权菜单内本地匹配的帮助标题，不向模型发送正文。 */
  agentHelp?: Array<{ title: string; pages: Array<{ path: string }> }>;
  components?: Record<string, Component>;
  locales?: AdminLocaleMessagesMap;
  menus?: AdminMenuItem[];
  name: string;
  order?: number;
  /** 发布包自身提供的元数据，用于展示实际引用的框架包版本。 */
  packageInfo?: {
    buildTime: string;
    name: string;
    version: string;
  };
  pageMap?: AdminPageMap;
  /** 按页面 viewPath 注册实际 CRUD 查询配置，用于菜单固定条件编辑。 */
  queryConfigLoaders?: Record<string, () => Promise<CrudPageConfig>>;
  routes?: RouteRecordRaw[];
  setup?: (
    context: AdminModuleContext<RequestClient, UserInfo>,
  ) => Promise<void> | void;
  title: string;
  version?: string;
}

export function collectAdminModuleRoutes(
  modules: AdminFrontendModule[],
): RouteRecordRaw[] {
  return modules.flatMap((module) => module.routes || []);
}

export function collectAdminModuleMenus(
  modules: AdminFrontendModule[],
): AdminMenuItem[] {
  return modules
    .flatMap((module) => module.menus || [])
    .toSorted((left, right) => (left.order || 0) - (right.order || 0));
}

export function collectAdminModuleBackendRouteMappings(
  modules: AdminFrontendModule[],
): AdminBackendRouteMapping[] {
  return modules.flatMap((module) => module.backendRouteMappings || []);
}

export function collectAdminModulePageMap(
  modules: AdminFrontendModule[],
): AdminPageMap {
  return Object.assign({}, ...modules.map((module) => module.pageMap || {}));
}

export async function setupAdminModules<RequestClient, UserInfo>(
  modules: AdminFrontendModule<RequestClient, UserInfo>[],
  context: AdminModuleContext<RequestClient, UserInfo>,
) {
  for (const module of modules) {
    await module.setup?.(context);
  }
}
