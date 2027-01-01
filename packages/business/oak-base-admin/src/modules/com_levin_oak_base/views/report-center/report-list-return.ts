import type { CrudListViewState } from '@levin/admin-framework/framework-commons/shared/types';
import type { Router, RouteLocationRaw } from 'vue-router';

import { effectScope, watch } from 'vue';

interface ReportListReturn {
  origin: string;
  designer: string;
  view: CrudListViewState;
  returning: boolean;
  clear: () => void;
}

// 单页模式切换时原列表会卸载。只在同一次“列表 → 设计 → 原列表”导航内保留查询控件状态。
const returns = new WeakMap<Router, ReportListReturn>();

export async function enterReportDesigner(
  router: Router,
  target: RouteLocationRaw,
  view: CrudListViewState | undefined,
  scope: () => unknown[],
) {
  returns.get(router)?.clear();
  if (!view) return router.push(target);

  const origin = router.currentRoute.value.fullPath;
  const designer = router.resolve(target).fullPath;
  const lifetime = effectScope(true);
  const state: ReportListReturn = { origin, designer, view, returning: false, clear };
  const removeGuard = router.afterEach((to, from, failure) => {
    if (failure) return;
    if (from.fullPath === origin && to.fullPath === designer && !state.returning) return;
    if (from.fullPath === designer && to.fullPath === origin && !state.returning) {
      state.returning = true;
      return;
    }
    clear();
  });
  function clear() {
    if (returns.get(router) === state) returns.delete(router);
    removeGuard();
    lifetime.stop();
  }

  returns.set(router, state);
  // 与列表与设计器的组件生命周期无关，登录、组织、权限或租户视角变化立即废弃。
  lifetime.run(() => watch(scope, clear, { deep: true, flush: 'sync' }));
  try {
    const failure = await router.push(target);
    if (failure) clear();
    return failure;
  } catch (error) {
    clear();
    throw error;
  }
}

export function reportListPath(router: Router) {
  const state = returns.get(router);
  return state && router.currentRoute.value.fullPath === state.designer
    ? state.origin
    : '/clob/V1/ReportDefinition';
}

export function takeReportListView(router: Router) {
  const state = returns.get(router);
  if (!state?.returning || state.origin !== router.currentRoute.value.fullPath) return;
  state.clear();
  return state.view;
}
