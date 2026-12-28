import type { UserDropdownMenuRecord } from '@levin/admin-framework';

import { createApp } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import { getTabKey, useTabbarStore } from '@vben/runtime/stores';

import {
  getUserDropdownMenuItems,
  removeUserDropdownMenuItem,
} from '@levin/admin-framework';
import { createPinia } from 'pinia';
import { describe, expect, it, vi } from 'vitest';

import { oakBaseAdminBackendRouteMappings } from '../backend-route-mappings';
import {
  findHelpDocument,
  helpDocuments,
  helpDocumentUrl,
} from '../help-center';
import { renderHelpMarkdown } from '../help-markdown';
import { createOakBaseAdminModule } from '../module';

describe('随包文档中心', () => {
  it('目录正文随模块载入并保留稳定业务页关联', () => {
    expect(helpDocuments.length).toBeGreaterThanOrEqual(3);
    expect(findHelpDocument('mail-ticket-guide')?.title).toContain('工单');
    expect(findHelpDocument('mail-ticket-guide')).not.toHaveProperty('content');
    expect(findHelpDocument('mail-receiving-admin')?.pages).toEqual(
      expect.arrayContaining([{ path: '/clob/V1/Domain', view: 'domain' }]),
    );
    expect(
      helpDocumentUrl('mail-ticket-guide', '配置受理队列与支持邮箱'),
    ).toContain('/clob/V1/HelpCenter?doc=mail-ticket-guide#');
  });

  it('右上角入口和页面路由指向同一帮助中心', async () => {
    const module = createOakBaseAdminModule();
    const personalGroup = module.routes?.[0]?.children?.find(
      (route) => route.meta?.title === '个人&中心',
    );
    const page = personalGroup?.children?.find(
      (route) => route.path === '/clob/V1/HelpCenter',
    );
    const mapping = oakBaseAdminBackendRouteMappings.find(
      (route) => route.path === page?.path,
    );
    // 使用完整模块上下文夹具，路由跳转单独受控模拟。
    const router = createRouter({ history: createMemoryHistory(), routes: [] });
    const push = vi.spyOn(router, 'push').mockResolvedValue(undefined);
    await module.setup?.({
      app: createApp({}),
      pinia: createPinia(),
      request: {},
      router,
    });
    const menu = getUserDropdownMenuItems().value.find(
      (item: UserDropdownMenuRecord) => item.id === 'help-center',
    );

    expect(menu?.superAdminOnly).toBe(true);
    expect(page?.name).toBe('_clob_V1_HelpCenter');
    expect(page?.meta?.fullPathKey).toBe(false);
    expect(mapping).toMatchObject({
      fullPathKey: false,
      onlyRequireAuthenticated: true,
      sourceFilePath: 'modules/com_levin_oak_base/views/help-center/index.vue',
      viewPath: '/system/com_levin_oak_base/help-center/index.vue',
    });
    expect(menu?.text).toBe('文档中心');
    await menu?.handler();
    expect(push).toHaveBeenCalledWith('/clob/V1/HelpCenter');
    removeUserDropdownMenuItem('help-center');
  });

  it('切换文档仍复用一个页签并保留最新阅读地址', () => {
    const module = createOakBaseAdminModule();
    const personalGroup = module.routes?.[0]?.children?.find(
      (route) => route.meta?.title === '个人&中心',
    );
    const page = personalGroup?.children?.find(
      (route) => route.path === '/clob/V1/HelpCenter',
    );
    if (!page) throw new Error('文档中心路由未注册');
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [page],
    });
    const store = useTabbarStore(createPinia());
    const firstResolved = router.resolve(helpDocumentUrl('mail-ticket-guide'));
    const secondResolved = router.resolve(
      helpDocumentUrl('mail-receiving-admin', '部署前置条件'),
    );
    if (!firstResolved.name || !secondResolved.name)
      throw new Error('文档中心路由名称缺失');
    const first = { ...firstResolved, name: firstResolved.name };
    const second = { ...secondResolved, name: secondResolved.name };

    store.addTab(first);
    store.addTab(second);

    expect(getTabKey(first)).toBe('/clob/V1/HelpCenter');
    expect(store.tabs).toHaveLength(1);
    expect(store.tabs[0]?.fullPath).toBe(second.fullPath);
  });

  it('markdown 渲染转义脚本、限制链接，并支持表格与章节定位', () => {
    const html = renderHelpMarkdown(
      [
        '# 工单配置',
        '<script>alert(1)</script>',
        '[危险](javascript:alert(1)) [可用](?doc=mail-ticket-guide#工单配置)',
        '| 项目 | 值 |',
        '| --- | --- |',
        '| 入口 | 支持邮箱 |',
      ].join('\n'),
    );

    expect(html).toContain('id="工单配置"');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain('href="?doc=mail-ticket-guide#工单配置"');
    expect(html).toContain('<table>');
  });
});

it('目录只包含元数据，正文按 ID 单独下载，失败可重试并共享并发请求', async () => {
  const { readHelpDocument } = await import('../help-center');
  const { vi } = await import('vitest');
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      new Response('<html></html>', {
        headers: { 'content-type': 'text/html' },
      }),
    )
    .mockResolvedValueOnce(new Response('# 测试'));
  vi.stubGlobal('fetch', fetcher);
  try {
    await expect(readHelpDocument('../unlisted')).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
    const id = 'guide-domain-ssl-cert-user';
    await expect(readHelpDocument(id)).rejects.toThrow();
    const result = await Promise.all([
      readHelpDocument(id),
      readHelpDocument(id),
    ]);
    expect(result).toEqual(['# 测试', '# 测试']);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1]?.[0]).toMatch(/\.md(?:\?|$)/);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('AI 助手能够检索页面展示设置用户手册并获取稳定文档ID', async () => {
  const { setActivePinia } = await import('pinia');
  const { useAccessStore } = await import('@vben/runtime/stores');
  const { helpSkills } = await import('../agent-help-skills');
  const pinia = createPinia();
  setActivePinia(pinia);
  const access = useAccessStore(pinia);
  access.setAccessToken('local-doc-guide-test');
  try {
    const search = helpSkills.find(skill => skill.id.endsWith('.docs.search'))!;
    expect(search.available?.()).toBe(true);
    const result = await search.execute({ query: '页面展示设置' }) as any;
    expect(result.data.items).toContainEqual({ id: 'page-display-settings-guide', title: '页面展示设置用户手册', audience: '管理员' });
    expect(findHelpDocument('page-display-settings-guide')?.source).toContain('admin-framework/docs/page-display-settings-user-guide.md');
    expect(createOakBaseAdminModule().agentHelp).toContainEqual({ title: '页面展示设置用户手册', pages: [] });
  } finally { access.setAccessToken(null); }
});

it('网页统一入口复用真实文档中心清单与章节，不在搜索时获取正文', async () => {
  const module = createOakBaseAdminModule();
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  try {
    const catalog = await module.agentDocuments!();
    expect(catalog.documents).toHaveLength(helpDocuments.length);
    expect(catalog.sections['guide-report-definition-user']?.some(s=>s.title==='核对结果与排错')).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  } finally {fetchSpy.mockRestore()}
});
