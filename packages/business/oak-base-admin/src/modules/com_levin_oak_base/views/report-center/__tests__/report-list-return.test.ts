import { describe, expect, it } from 'vitest';
import { ref } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { enterReportDesigner, reportListPath, takeReportListView } from '../report-list-return';

const original = '/clob/V1/ReportDefinition?menu=original';
const designer = '/clob/V1/ReportDesigner?reportId=scope-one';
const state = { listKey: 'reports', pageIndex: 3, pageSize: 20, sorter: { field: 'name', order: 'ascend' as const },
  expanded: true, query: { name: '星河', orgIdList: ['a'] } };

async function open() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['/clob/V1/ReportDefinition', '/clob/V1/ReportDesigner', '/elsewhere'].map(path => ({ path, component: {} })),
  });
  await router.push(original);
  const scope = ref(['session', 'account', 'tenant', 'org', 'permissions']);
  await enterReportDesigner(router, designer, state, () => scope.value);
  return { router, scope };
}

describe('报表设计器一次性返回列表状态', () => {
  it('返回原菜单时只恢复一次，不把查询内容带入 URL', async () => {
    const { router } = await open();
    expect(router.currentRoute.value.fullPath).toBe(designer);
    expect(reportListPath(router)).toBe(original);
    expect(takeReportListView(router)).toBeUndefined();
    await router.push(reportListPath(router));
    expect(takeReportListView(router)).toEqual(state);
    expect(takeReportListView(router)).toBeUndefined();
  });

  it.each([0, 1, 2, 3, 4])('上下文变化后即使恢复原身份也不使用旧快照 %s', async index => {
    const { router, scope } = await open();
    const prior = scope.value[index]!;
    scope.value[index] = 'changed';
    scope.value[index] = prior;
    expect(reportListPath(router)).toBe('/clob/V1/ReportDefinition');
    await router.push(original);
    expect(takeReportListView(router)).toBeUndefined();
  });

  it('取消离开设计器后仍可返回，完成一次往返后不再恢复', async () => {
    const { router } = await open();
    const remove = router.beforeEach(() => false);
    expect(await router.push(original)).toBeTruthy();
    expect(takeReportListView(router)).toBeUndefined();
    expect(reportListPath(router)).toBe(original);
    remove();
    await router.push(reportListPath(router));
    expect(takeReportListView(router)).toEqual(state);
    await router.push(designer);
    expect(reportListPath(router)).toBe('/clob/V1/ReportDefinition');
    await router.push(original);
    expect(takeReportListView(router)).toBeUndefined();
  });

  it('设计器未能进入时清除快照，后续直接打开不承接旧条件', async () => {
    const { router } = await open();
    await router.push(original);
    const remove = router.beforeEach(() => false);
    expect(await enterReportDesigner(router, designer, state, () => [])).toBeTruthy();
    remove();
    await router.push(designer);
    expect(reportListPath(router)).toBe('/clob/V1/ReportDefinition');
    await router.push(original);
    expect(takeReportListView(router)).toBeUndefined();
  });

  it('绕道其他页面后旧查询失效', async () => {
    const { router } = await open();
    await router.push('/elsewhere');
    await router.push(original);
    expect(takeReportListView(router)).toBeUndefined();
  });
});
