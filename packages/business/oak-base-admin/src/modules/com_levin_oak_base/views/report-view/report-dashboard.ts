import type { ReportDashboard } from '../../api/report-definition-management-service';
import type { ReportRuntimePage } from './report-runtime';
import { datasetPreviewPage } from './report-runtime';

// 只在显式启用且未分组时，根据当前授权投影生成页签。旧报表不隐式开启。
function singleChartScreens(board?: ReportDashboard) {
  return board?.tabsEnabled === true && board.tabs.length === 0;
}

export function displayDashboard(page: ReportRuntimePage, restricted: (id: string) => boolean = () => false) {
  const board = page.dashboard;
  if (!board) return;
  if (board.tabsEnabled === false) return { ...board, tabs: [], rotateSeconds: 0 };
  const tabs = singleChartScreens(board)
    ? page.components
        .filter(c => !c.queryOnly && !c.outputRestricted && c.type !== 'DECORATION' && !restricted(c.id))
        .map(c => ({ title: c.title, componentIds: [c.id] }))
    : board.tabs;
  return { ...board, tabs, rotateSeconds: tabs.length > 1 ? board.rotateSeconds : 0 };
}

export function tabSurface(page: ReportRuntimePage, index: number, board = displayDashboard(page)) {
  const tabs = board?.tabs ?? [];
  const active = tabs[index] ?? tabs[0];
  // 自动分屏不共享其它图表。权限变更后不回退到展示全部组件。
  if (singleChartScreens(page.dashboard)) {
    return datasetPreviewPage(page, (active?.componentIds ?? []).map(id => ({id,bindings:{}})));
  }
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
    return '请检查大屏主题和轮播页设置';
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
    (t !== 0 && (t < 5 || t > 3600))
  )
    return '轮播间隔为 5 至 3600 秒，填 0 关闭';
  if (
    tabs.length > 12 ||
    tabs.some((tab) => !tab.title?.trim() || tab.title.length > 30) ||
    new Set(tabs.map((tab) => tab.title.trim())).size !== tabs.length
  )
    return '最多添加 12 个轮播页，页面名称不能为空或重复';
  if (
    tabs.some(
      (tab) =>
        !tab.componentIds.length ||
        tab.componentIds.some((id) => !ids.has(id)) ||
        new Set(tab.componentIds).size !== tab.componentIds.length,
    )
  )
    return '每个轮播页请至少选择一张图表，同一页内不能重复选择';
  return '';
}
