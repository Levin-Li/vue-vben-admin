import type { ReportDashboard } from '../../api/report-definition-management-service';
import type { ReportRuntimePage } from './report-runtime';
import { datasetPreviewPage } from './report-runtime';

export function tabSurface(page: ReportRuntimePage, index: number) {
  const tabs = page.dashboard?.tabs ?? [];
  const active = tabs[index];
  if (!active) return page;
  const assigned = new Set(tabs.flatMap((tab) => tab.componentIds));
  const ids = new Set(active.componentIds);
  return datasetPreviewPage(
    page,
    page.components
      .filter((c) => !assigned.has(c.id) || ids.has(c.id))
      .map(({ id }) => ({ id, bindings: {} })),
  );
}

const dashboardPath =
  /^\/clob\/V1\/(?:ReportView\/[a-f0-9]{32}|[A-Za-z][A-Za-z0-9]{0,95})$/;
interface MenuItem {
  path?: string;
  name?: string;
  children?: MenuItem[];
}
export function dashboardMenus(items: readonly MenuItem[]) {
  const allowed = new Map<string, string>();
  function visit(nodes: readonly MenuItem[]) {
    for (const node of nodes) {
      if (node.children?.length) visit(node.children);
      else if (node.path && dashboardPath.test(node.path))
        allowed.set(node.path, node.name || node.path);
    }
  }
  visit(items);
  return allowed;
}

export function dashboardError(value: ReportDashboard, ids: Set<string>) {
  const { refreshSeconds: r, rotateSeconds: t, tabs } = value;
  if (
    !['DEFAULT', 'NIGHT', 'OCEAN'].includes(value.theme) ||
    !Array.isArray(tabs) ||
    tabs.some(
      (tab) =>
        !tab ||
        typeof tab.title !== 'string' ||
        !Array.isArray(tab.componentIds),
    )
  )
    return '请检查大屏主题及页签格式';
  const links = value.links ?? [];
  if (
    !Array.isArray(links) ||
    links.length > 8 ||
    links.some(
      (path) => typeof path !== 'string' || !dashboardPath.test(path),
    ) ||
    new Set(links).size !== links.length
  )
    return '请从内部菜单选择最多 8 个不重复的页面';
  if (!Number.isInteger(r) || (r !== 0 && (r < 30 || r > 3600)))
    return '刷新间隔为 30 至 3600 秒，填 0 关闭';
  if (
    !Number.isInteger(t) ||
    (t !== 0 && (t < 5 || t > 3600 || tabs.length < 2))
  )
    return '轮播需至少两个页签，间隔 5 至 3600 秒，填 0 关闭';
  if (
    tabs.length > 12 ||
    tabs.some((tab) => !tab.title?.trim() || tab.title.length > 30) ||
    new Set(tabs.map((tab) => tab.title.trim())).size !== tabs.length
  )
    return '最多 12 个页签，请填写不重复的页签名称';
  if (
    tabs.some(
      (tab) =>
        !tab.componentIds.length ||
        tab.componentIds.some((id) => !ids.has(id)) ||
        new Set(tab.componentIds).size !== tab.componentIds.length,
    )
  )
    return '每个页签至少选择一个有效组件，不能重复';
  return '';
}
