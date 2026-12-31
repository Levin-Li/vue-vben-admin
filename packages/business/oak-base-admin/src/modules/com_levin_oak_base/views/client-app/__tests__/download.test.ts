import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';

import ClientAppPage from '../index.vue';

const mocks = vi.hoisted(() => ({ download: vi.fn(), visible: vi.fn() }));
vi.mock('@vben/runtime/icons', () => ({ IconifyIcon: 'i' }));
vi.mock('@vben/runtime/stores', () => ({ useUserStore: () => ({}) }));
vi.mock('@vben/runtime/utils', () => ({
  downloadFileFromBlob: mocks.download,
}));
vi.mock(
  '@levin/admin-framework/framework-commons/app/api/rbac-service',
  () => ({ rbacService: {} }),
);
vi.mock('../../../api/tenant-site-service', () => ({ tenantSiteService: {} }));
vi.mock('../config', () => ({ clientAppPageCrudConfig: {} }));
vi.mock('../../pattern-list-form-field.vue', () => ({ default: {} }));
vi.mock('ant-design-vue', () => ({
  Button: 'button',
  Modal: 'section',
  Select: 'div',
  message: { error: vi.fn() },
}));
vi.mock('../../crud-page.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    setup(_, { slots }) {
      return () =>
        slots['toolbar-extra']?.({ isListOperationVisible: mocks.visible });
    },
  }),
}));

afterEach(() => vi.unstubAllGlobals());

it('工具栏无需选中应用即可下载指定对接指南，并遵循工具栏可见设置', async () => {
  const fetch = vi.fn(async () => new Response('指南'));
  vi.stubGlobal('fetch', fetch);
  mocks.visible.mockReturnValue(false);
  expect(mount(ClientAppPage).find('button').exists()).toBe(false);
  mocks.visible.mockReturnValue(true);
  const page = mount(ClientAppPage);
  expect(page.get('button').text()).toBe('下载对接文档');
  await page.get('button').trigger('click');
  await flushPromises();
  expect(fetch).toHaveBeenCalledOnce();
  expect(mocks.download).toHaveBeenCalledWith(
    expect.objectContaining({ fileName: '第三方应用API接入指南.md' }),
  );
});
