import type { AdminBackendRouteMapping } from '../../../module-contract';

import type { RouteRecordStringComponent } from '@vben/runtime/types';

import type { MenuFixedQuery } from '../../../menu-fixed-query';

import { parseMenuFixedQuery } from '../../../menu-fixed-query';
import { toPathRouteName } from '../../../page-registry';

export interface BackendMenuInfo {
  actionType?: null | string;
  alwaysShow?: boolean;
  children?: BackendMenuInfo[] | null;
  enable?: boolean;
  hidden?: boolean;
  icon?: null | string;
  id?: string;
  label?: null | string;
  pageTitle?: null | string;
  pageDescription?: null | string;
  name?: string;
  opButtonList?: any[] | null;
  orderCode?: number;
  pageType?: null | string;
  params?: MenuFixedQuery | null;
  path?: null | string;
  remark?: null | string;
  replacePath?: null | string;
  requireAuthorizations?: null | string[];
  viewPath?: null | string;
  displayBaseSettingId?: null | string;
  displaySettings?: Record<string, any> | null;
}

interface RouteMappingLookup {
  byPath: Map<string, AdminBackendRouteMapping>;
  currentPaths: Set<string>;
  byResource: Map<string, AdminBackendRouteMapping>;
  byViewPath: Map<string, AdminBackendRouteMapping>;
}

const DEFAULT_LEAF_MENU_ICON = 'lucide:panel-right-open';
const DEFAULT_GROUP_MENU_ICON = 'lucide:folder-tree';
const FORBIDDEN_PAGE_COMPONENT = '/_core/fallback/forbidden.vue';
const NOT_FOUND_PAGE_COMPONENT = '/_core/fallback/not-found.vue';
const DEFAULT_BACKEND_MENU_ICONS = new Set([
  DEFAULT_GROUP_MENU_ICON,
  DEFAULT_LEAF_MENU_ICON,
]);

function createRouteMappingLookup(
  routeMappings: AdminBackendRouteMapping[] = [],
): RouteMappingLookup {
  const byPath = new Map<string, AdminBackendRouteMapping>();

  routeMappings.forEach((item) => {
    if (item.previousPath) byPath.set(item.previousPath, item);
    byPath.set(item.path, item);
  });

  return {
    byPath,
    currentPaths: new Set<string>(),
    byViewPath: new Map(routeMappings.map((item) => [item.viewPath, item])),
    byResource: new Map(
      routeMappings.map((item) => [item.resource.toLowerCase(), item]),
    ),
  };
}

function extractResourceFromMenuPath(path?: null | string) {
  const normalizedPath = String(path || '').trim();
  if (!normalizedPath.startsWith('/clob/V1/')) {
    return '';
  }

  return normalizedPath.replace('/clob/V1/', '').split('/')[0] || '';
}

function collectRoutePaths(
  routes: RouteRecordStringComponent[],
  paths = new Set<string>(),
) {
  routes.forEach((route) => {
    paths.add(route.path);
    if (route.children?.length) {
      collectRoutePaths(route.children as RouteRecordStringComponent[], paths);
    }
  });
  return paths;
}

function normalizeEnumValue(value?: null | string) {
  return String(value || '').split('-')[0] || '';
}

function normalizeActionType(value?: null | string) {
  const actionType = normalizeEnumValue(value) || 'Default';
  return actionType === 'TabPanelIFrame' ? 'TabPanel' : actionType;
}

function normalizePageType(value?: null | string) {
  return normalizeEnumValue(value) || 'LocalPage';
}

function normalizePath(path?: null | string) {
  if (!path) {
    return '';
  }

  if (/^https?:\/\//i.test(path)) {
    return path;
  }

  return path.startsWith('/') ? path : `/${path}`;
}

function toAuthority(item: BackendMenuInfo) {
  return item.requireAuthorizations?.filter(Boolean).length
    ? item.requireAuthorizations.filter(Boolean)
    : undefined;
}

function toRouteName(path: string) {
  return toPathRouteName(path);
}

function toDefaultChildRouteName(routeName: string) {
  return `${routeName}__default`;
}

function buildIframeSrc(path: string) {
  if (!path || path === '/') {
    return '/admin';
  }

  if (/^https?:\/\//i.test(path)) {
    return path;
  }

  return `/admin/m${path}`;
}

function resolveBackendMenuIcon(
  item: BackendMenuInfo,
  _normalizedPath: string,
  fallbackIcon: string,
) {
  if (item.icon && !DEFAULT_BACKEND_MENU_ICONS.has(item.icon)) {
    return item.icon;
  }

  return fallbackIcon;
}

function toMeta(
  item: BackendMenuInfo,
  normalizedPath: string,
  extra: Record<string, any> = {},
) {
  return {
    authority: toAuthority(item),
    backendIframeSrc: buildIframeSrc(normalizedPath),
    crudResource: extractResourceFromMenuPath(normalizedPath),
    disabled: item.enable === false,
    icon: resolveBackendMenuIcon(item, normalizedPath, DEFAULT_LEAF_MENU_ICON),
    hideInMenu: item.hidden === true,
    menuActionType: normalizeActionType(item.actionType),
    pageMenuId: item.id,
    pageCopy: {name:item.name, label:item.label, remark:item.remark, pageTitle:item.pageTitle,pageDescription:item.pageDescription},
    pageDescription: item.remark || '',
    pageName: item.name || '',
    pageOperations: item.opButtonList || [],
    replacePath: item.replacePath || undefined,
    menuPageType: normalizePageType(item.pageType),
    order: item.orderCode,
    title: item.label || item.name || normalizedPath || '未命名页面',
    ...extra,
  };
}

function toMissingRouteMeta(item: BackendMenuInfo, normalizedPath: string) {
  const { backendIframeSrc: _backendIframeSrc, ...meta } = toMeta(
    item,
    normalizedPath,
    {
      hideInMenu: true,
      hideInTab: true,
      menuRouteMissingPage: true,
      title: item.name || '404',
    },
  );

  return meta;
}

function findRouteMapping(lookup: RouteMappingLookup, normalizedPath: string) {
  return (
    lookup.byPath.get(normalizedPath) ||
    lookup.byResource.get(
      extractResourceFromMenuPath(normalizedPath).toLowerCase(),
    )
  );
}

function resolveLocalPageIcon(
  backendIcon: null | string | undefined,
  mappingIcon: string,
) {
  return backendIcon && backendIcon !== DEFAULT_LEAF_MENU_ICON
    ? backendIcon
    : mappingIcon;
}

function convertLeafRoute(
  item: BackendMenuInfo,
  normalizedPath: string,
  lookup: RouteMappingLookup,
): RouteRecordStringComponent {
  if (normalizedPath === '/') {
    return {
      component: '/_core/home/index.vue',
      meta: toMeta(item, '/index', {
        title: item.label || item.name || '首页',
      }),
      name: toRouteName('/index'),
      path: '/index',
    };
  }

  const finalPath = normalizedPath;
  const actionType = normalizeActionType(item.actionType);
  const pageType = normalizePageType(item.pageType);
  const mapping = item.viewPath
    ? lookup.byViewPath.get(item.viewPath)
    : findRouteMapping(lookup, normalizedPath);
  const isSeparatePageEntry = Boolean(
    item.viewPath && mapping && normalizedPath !== mapping.path && normalizedPath !== mapping.previousPath,
  );
  let fixedQuery;
  let fixedQueryError = '';
  try {
    fixedQuery = parseMenuFixedQuery(item.params);
    if (
      (Object.keys(fixedQuery).length > 0 || isSeparatePageEntry) &&
      !item.id
    ) {
      throw new Error('独立页面菜单缺少菜单标识');
    }
    if (
      Object.keys(fixedQuery).length > 0 &&
      (pageType !== 'LocalPage' ||
        !['Default', 'TabPanel'].includes(actionType))
    ) {
      throw new Error('固定查询条件仅支持本地页面菜单');
    }
    if (pageType === 'LocalPage' && /[?#]/.test(normalizedPath)) {
      throw new Error('页面路径不能包含查询参数，请通过固定查询条件配置');
    }
  } catch (error) {
    fixedQueryError = (error as Error).message;
  }
  const hasFixedQuery = Boolean(
    fixedQuery && Object.keys(fixedQuery).length > 0,
  );
  const independentEntry = hasFixedQuery || isSeparatePageEntry;
  let instancePath: string | undefined;
  if (!fixedQueryError && independentEntry && mapping?.menuInstancePath) {
    const { prefix, parameter } = mapping.menuInstancePath;
    const value = fixedQuery?.[parameter];
    if (!/^\/menu\/[a-z][a-z0-9-]*$/.test(prefix) || !/^[A-Za-z][A-Za-z0-9_]*$/.test(parameter)
      || typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(value)) {
      fixedQueryError = '独立页面菜单标识无效';
    } else instancePath = `${prefix}/${encodeURIComponent(value)}`;
  }
  const routePath =
    independentEntry || fixedQueryError
      ? instancePath || (
          !fixedQueryError && isSeparatePageEntry && (item.displayBaseSettingId || (item.displaySettings !== undefined && item.displaySettings !== null)) && normalizedPath.startsWith('/')
            ? normalizedPath
            : `/menu/${encodeURIComponent(item.id || normalizedPath)}`
        )
      : mapping?.path || finalPath;
  if (fixedQueryError) {
    return {
      component: NOT_FOUND_PAGE_COMPONENT,
      meta: { ...toMissingRouteMeta(item, normalizedPath), fixedQueryError },
      name: toRouteName(routePath),
      path: routePath,
    };
  }

  if (actionType === 'NewWindow') {
    return {
      component: 'IFrameView',
      meta: toMeta(item, normalizedPath, {
        link: normalizedPath,
        openInNewWindow: true,
      }),
      name: toRouteName(finalPath),
      path: finalPath,
    };
  }

  if (actionType === 'Redirect') {
    return {
      component: 'IFrameView',
      meta: toMeta(item, normalizedPath, {
        link: normalizedPath,
        redirectPath: normalizedPath,
      }),
      name: toRouteName(finalPath),
      path: finalPath,
    };
  }

  if (actionType === 'ModalWindow') {
    return {
      component: '/system/shared/menu-modal-page.vue',
      meta: toMeta(item, normalizedPath),
      name: toRouteName(finalPath),
      path: finalPath,
    };
  }

  if (actionType === 'ServerSideAction') {
    return {
      component: '/system/shared/server-action-page.vue',
      meta: toMeta(item, normalizedPath),
      name: toRouteName(finalPath),
      path: finalPath,
    };
  }

  if (pageType === 'LocalPage' && mapping) {
    return {
      component: mapping.viewPath,
      meta: {
        ...(independentEntry
          ? { fixedQuery, sourcePagePath: mapping.path, ...(instancePath ? { menuInstanceId: item.id } : {}) }
          : {}),
        crudResource: mapping.resource,
        authority: toAuthority(item),
        disabled: item.enable === false,
        ...(mapping.fullPathKey === false ? { fullPathKey: false } : {}),
        icon: resolveLocalPageIcon(item.icon, mapping.icon),
        hideInMenu:
          item.hidden === true ||
          (mapping.hideInMenu === true && normalizedPath === mapping.path),
        ...(typeof mapping.keepAlive === 'boolean' ? { keepAlive: mapping.keepAlive } : {}),
        menuActionType: actionType,
        menuPageType: pageType,
        order: item.orderCode,
        pageMenuId: item.id,
        pageCopy: {name:item.name, label:item.label, remark:item.remark, pageTitle:item.pageTitle,pageDescription:item.pageDescription},
        pageDescription: item.remark || mapping.description,
        pageName: item.name || mapping.name,
        pageOperations: item.opButtonList || mapping.operations || [],
        replacePath: item.replacePath || undefined,
        title: mapping.preferLocalTitle
          ? mapping.title
          : item.label ||
            item.name ||
            mapping.title ||
            normalizedPath ||
            '未命名页面',
      },
      name: toRouteName(routePath),
      path: routePath,
    };
  }

  if (pageType === 'LocalPage') {
    return {
      component: NOT_FOUND_PAGE_COMPONENT,
      meta: toMissingRouteMeta(item, normalizedPath),
      name: toRouteName(routePath),
      path: routePath,
    };
  }

  if (pageType === 'HtmlPage') {
    return {
      component: 'IFrameView',
      meta: toMeta(item, normalizedPath, {
        link: buildIframeSrc(normalizedPath),
      }),
      name: toRouteName(finalPath),
      path: finalPath,
    };
  }

  return {
    component: mapping?.viewPath || NOT_FOUND_PAGE_COMPONENT,
    meta: mapping
      ? toMeta(item, normalizedPath)
      : toMissingRouteMeta(item, normalizedPath),
    name: toRouteName(routePath),
    path: routePath,
  };
}

export function convertMenuNode(
  item: BackendMenuInfo,
  lookup: RouteMappingLookup = createRouteMappingLookup(),
  depth = 0,
): null | RouteRecordStringComponent {
  const normalizedPath = normalizePath(item.path);
  const mapping = lookup.byPath.get(normalizedPath);
  if (mapping?.previousPath === normalizedPath && lookup.currentPaths.has(mapping.path)
      && !item.children?.length && !item.params && (!item.viewPath || item.viewPath === mapping.viewPath)
      && normalizePageType(item.pageType) === 'LocalPage') return null;
  const children = (item.children || [])
    .map((child) => convertMenuNode(child, lookup, depth + 1))
    .filter(Boolean) as RouteRecordStringComponent[];

  const groupPageCandidate =
    children.length > 0 && Boolean(normalizedPath) && normalizedPath !== '/'
      ? convertLeafRoute(item, normalizedPath, lookup)
      : undefined;
  const groupPageRoute = groupPageCandidate?.meta?.menuRouteMissingPage
    ? undefined
    : groupPageCandidate;
  const groupChildren = groupPageRoute
    ? [
        {
          ...groupPageRoute,
          meta: {
            ...groupPageRoute.meta,
            hideInMenu: true,
            replacePath: undefined,
            title:
              groupPageRoute.meta?.title ||
              item.label ||
              item.name ||
              normalizedPath ||
              '未命名页面',
          },
          name: toDefaultChildRouteName(
            String(groupPageRoute.name || normalizedPath),
          ),
          path: '',
        },
        ...children,
      ]
    : children;

  if (groupChildren.length > 0) {
    const groupPath =
      normalizedPath && normalizedPath !== '/'
        ? normalizedPath
        : `/menu/${item.id || 'root'}`;
    const routePath = groupPageRoute?.meta?.fixedQuery
      ? groupPageRoute.path
      : groupPath;
    const component = groupPageRoute || depth > 0 ? 'RouteView' : 'BasicLayout';

    return {
      children: groupChildren,
      component,
      meta: {
        authority: toAuthority(item),
        alwaysShow: item.alwaysShow,
        disabled: item.enable === false,
        hideInMenu: item.hidden === true,
        ...(component === 'RouteView' &&
        groupChildren.some((child) => child.meta?.keepAlive === true)
          ? { keepAlive: true }
          : {}),
        icon: resolveBackendMenuIcon(
          item,
          normalizedPath,
          DEFAULT_GROUP_MENU_ICON,
        ),
        menuActionType: normalizeActionType(item.actionType),
        menuPageType: normalizePageType(item.pageType),
        navigateOnClick: Boolean(groupPageRoute),
        order: item.orderCode,
        preserveComponentWhenChildren: Boolean(groupPageRoute),
        replacePath: item.replacePath || undefined,
        title: item.label || item.name || normalizedPath || '未命名分组',
      },
      name: toRouteName(routePath),
      path: routePath,
    };
  }

  if (!normalizedPath) {
    return null;
  }

  return convertLeafRoute(item, normalizedPath, lookup);
}

export function buildMenuRoutes(
  backendMenus: BackendMenuInfo[],
  routeMappings: AdminBackendRouteMapping[] = [],
) {
  const lookup = createRouteMappingLookup(routeMappings);
  // 菜单拥有自己的展示设置；繁衍页面以最原始页面为系统级基础。
  const menuById = new Map<string, BackendMenuInfo>();
  const collectMenus = (items: BackendMenuInfo[]) => {
    for (const item of items) {
      const path = normalizePath(item.path);
      const mapping = lookup.byPath.get(path);
      if (mapping?.previousPath && path === mapping.path && !item.params &&
          (!item.viewPath || item.viewPath === mapping.viewPath) && normalizePageType(item.pageType) === 'LocalPage')
        lookup.currentPaths.add(path);
      if (item.id) menuById.set(String(item.id), item);
      if (item.children) collectMenus(item.children);
    }
  };
  collectMenus(backendMenus);
  const routes = backendMenus
    .map((item) => convertMenuNode(item, lookup))
    .filter(Boolean) as RouteRecordStringComponent[];

  const attachDisplaySettings = (items: RouteRecordStringComponent[]) => {
    for (const route of items) {
      const menu = route.meta?.pageMenuId
        ? menuById.get(String(route.meta.pageMenuId))
        : undefined;
      const baseMapping = menu?.viewPath
        ? lookup.byViewPath.get(String(menu.viewPath))
        : undefined;
      const menuPath = normalizePath(menu?.path);
      const derived = Boolean(
        menu && baseMapping && menuPath && menuPath !== normalizePath(baseMapping.path) && menuPath !== baseMapping.previousPath
        && (menu.displayBaseSettingId || (menu.displaySettings !== undefined && menu.displaySettings !== null)),
      );
      if (menu && derived) {
        route.meta = {
          ...route.meta,
          displayBaseSettingCode: baseMapping?.path,
          displayBaseSettingId: menu.displayBaseSettingId ?? undefined,
          displayDerived: true,
          displaySettings: menu.displaySettings ?? {},
        };
      }
      if (route.children) attachDisplaySettings(route.children as RouteRecordStringComponent[]);
    }
  };
  attachDisplaySettings(routes);

  // 不允许多个菜单占用同一业务实例地址，避免路由覆盖和身份混淆。
  const instances = new Map<string, RouteRecordStringComponent[]>();
  function collectInstances(items: RouteRecordStringComponent[]) {
    for (const route of items) {
      if (route.meta?.menuInstanceId) instances.set(route.path, [...(instances.get(route.path) || []), route]);
      if (route.children) collectInstances(route.children as RouteRecordStringComponent[]);
    }
  }
  collectInstances(routes);
  for (const duplicates of instances.values()) if (duplicates.length > 1) {
    duplicates.forEach((route, index) => {
      route.path = `/menu/invalid-${encodeURIComponent(String(route.meta?.menuInstanceId))}-${index}`;
      route.name = toRouteName(route.path);
      route.component = NOT_FOUND_PAGE_COMPONENT;
      route.meta = { ...route.meta, title: route.meta?.title || '无效菜单', hideInMenu: true, fixedQueryError: '多个菜单绑定同一业务实例' };
    });
  }

  const existingPaths = collectRoutePaths(routes);

  // 旧地址不单独授予访问权，也不覆盖仍在使用的独立菜单。
  for (const { path, previousPath } of routeMappings) {
    if (!previousPath || !existingPaths.has(path) || existingPaths.has(previousPath)) continue;
    routes.push({
      path: previousPath,
      name: toRouteName(previousPath),
      redirect: path,
      meta: { hideInMenu: true, title: '旧页面地址' },
    } as unknown as RouteRecordStringComponent);
    existingPaths.add(previousPath);
  }

  // 替换入口必须先注册，防止后续缺省禁止路由占用同一个系统路径。
  collectRouteEntryReplacements(routes).forEach(
    ({ replacePath, targetPath }) => {
      if (
        !replacePath ||
        replacePath === targetPath ||
        existingPaths.has(replacePath)
      ) {
        return;
      }
      routes.push({
        meta: { hideInMenu: true, title: '菜单路径替换' },
        name: toRouteName(replacePath),
        path: replacePath,
        redirect: targetPath,
      } as unknown as RouteRecordStringComponent);
      existingPaths.add(replacePath);
    },
  );

  routeMappings.forEach((mapping) => {
    if (existingPaths.has(mapping.path)) {
      return;
    }

    routes.push({
      component:
        mapping.onlyRequireAuthenticated === true
          ? mapping.viewPath
          : FORBIDDEN_PAGE_COMPONENT,
      meta: {
        crudResource: mapping.resource,
        ...(mapping.fullPathKey === false ? { fullPathKey: false } : {}),
        hideInMenu: true,
        icon: mapping.icon,
        menuRouteForbidden: mapping.onlyRequireAuthenticated !== true,
        title: mapping.title,
      },
      name: toRouteName(mapping.path),
      path: mapping.path,
    });
    existingPaths.add(mapping.path);
  });

  return routes;
}

function collectRouteEntryReplacements(routes: RouteRecordStringComponent[]) {
  const replacements: Array<{ replacePath: string; targetPath: string }> = [];
  routes.forEach((route) => {
    const replacePath = String((route.meta as any)?.replacePath || '').trim();
    if (replacePath) {
      replacements.push({ replacePath, targetPath: route.path });
    }
    if (route.children?.length) {
      replacements.push(
        ...collectRouteEntryReplacements(
          route.children as RouteRecordStringComponent[],
        ),
      );
    }
  });
  return replacements;
}

export function convertMenuNodeForTest(
  item: BackendMenuInfo,
  routeMappings: AdminBackendRouteMapping[] = [],
) {
  return convertMenuNode(item, createRouteMappingLookup(routeMappings));
}
