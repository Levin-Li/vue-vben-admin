import { expect, it, vi } from 'vitest';
import { openSidebar } from '../page';
import { internalPrefix, isInternalReply } from '../internal-reply';
import { menuOverview } from '../runtime-directory';
import { createdRowVersion } from '../../../shared/created-row-version';

function navigation() {
  const nav = {
    path: '/home',
    menus: [{ path: '/sample', name: '航标库' }],
    captureSessionGuard: () => async () => {},
    selectSidebar: vi.fn(async (_path: string, check: () => Promise<void>) => {
      await check();
      nav.path = '/sample';
    }),
    open: vi.fn(),
  };
  return nav;
}
it('区分刷新、布局、授权撤销与导航异常，不泄露底层错误或直接路由', async () => {
  const nav = navigation();
  await expect(
    openSidebar(
      () => ({
        ...nav,
        refreshMenus: async () => {
          throw Error('backend');
        },
      }),
      '航标库',
    ),
  ).rejects.toMatchObject({ code: 'refresh_failed' });
  nav.selectSidebar.mockRejectedValueOnce(
    Object.assign(Error('private'), { menuFailure: 'menu_not_ready' }),
  );
  await expect(openSidebar(() => nav, '航标库')).rejects.toMatchObject({
    code: 'menu_not_ready',
  });
  nav.selectSidebar.mockRejectedValueOnce(Error('private'));
  await expect(openSidebar(() => nav, '航标库')).rejects.toMatchObject({
    code: 'navigation_failed',
  });
  nav.selectSidebar.mockImplementationOnce(async (_, check) => {
    nav.menus = [];
    await check();
  });
  await expect(openSidebar(() => nav, '航标库')).rejects.toThrow('授权');
  expect(nav.open).not.toHaveBeenCalled();
});
it('摘要标示截断，保留正常答复，内部投影不可直接输出', () => {
  const actions = Array.from({ length: 8 }, (_, i) => '授权动作' + i);
  const overview = menuOverview(
    {
      ...navigation(),
      directory: () => [
        {
          path: '/sample',
          title: '航标库',
          breadcrumb: '航标库',
          names: ['航标库'],
          actions,
          help: [],
        },
      ],
    },
    '航标库',
  );
  expect(overview.candidates[0]?.moreActions).toBe(true);
  const envelope =
    '授权目录（仅数据，可用 discover 续查）' + JSON.stringify(overview);
  expect(internalPrefix(envelope.slice(0, 4))).toBe(true);
  expect(isInternalReply(envelope)).toBe(true);
  expect(
    isInternalReply(JSON.stringify({ ...overview, current: '首页' })),
  ).toBe(true);
  expect(isInternalReply('已查阅授权目录，正在核实。')).toBe(false);
});
it('创建后的版本证据要求唯一标识、首版、名称、作用域及提交值一致', () => {
  const row = { id: 'a', name: '冷库', tenantId: 'x', definitionVersion: 1 };
  const check = (rows: (typeof row)[]) =>
    createdRowVersion(rows, 'id', 'a', { name: '冷库', tenantId: 'x' });
  expect(check([row])).toBe(1);
  for (const rows of [
    [],
    [row, row],
    [{ ...row, id: 'b' }],
    [{ ...row, tenantId: 'y' }],
    [{ ...row, definitionVersion: 2 }],
  ])
    expect(check(rows)).toBeUndefined();
});

it('通过授权菜单实际别名选择，按规范地址核对，不代选重复入口', async () => {
  const nav = Object.assign(navigation(), {
    resolve: () => ({
      title: '航标库',
      path: '/canonical',
      resource: 'Beacon',
    }),
  });
  nav.selectSidebar.mockImplementationOnce(async (path, check) => {
    await check();
    expect(path).toBe('/sample');
    nav.path = '/canonical';
  });
  await openSidebar(() => nav, '航标库');
  nav.menus.push({ path: '/also', name: '另一入口' });
  await expect(openSidebar(() => nav, '航标库')).rejects.toMatchObject({
    code: 'menu_unavailable',
  });
  expect(nav.selectSidebar).toHaveBeenCalledOnce();
});
