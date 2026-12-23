import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { flushPromises, mount } from '@vue/test-utils';
import { nextTick, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import AuthLayout from '../auth.vue';

const mocks = vi.hoisted(() => ({
  heroImageCandidates: undefined as any,
  loadAuthBrand: vi.fn().mockResolvedValue(undefined),
  techSupport: undefined as any,
}));

mocks.heroImageCandidates = ref<string[]>([]);
mocks.techSupport = ref('租户技术支持');

vi.mock('@vben/layouts', () => ({
  AuthenticationColorToggle: { template: '<button>AuthenticationColorToggle</button>' },
  AuthenticationLayoutToggle: { template: '<button>AuthenticationLayoutToggle</button>' },
  LanguageToggle: { template: '<button>LanguageToggle</button>' },
  ThemeToggle: { template: '<button>ThemeToggle</button>' },
}));

vi.mock('@vben-core/foundation/preferences', () => ({
  preferences: {
    logo: {
      source: '/logo.svg',
    },
    widget: { languageToggle: true, themeToggle: true },
  },
  usePreferences: () => ({
    authPanelCenter: ref(false),
    isDark: ref(false),
  }),
}));

vi.mock(
  '@levin/admin-framework/framework-commons/app/views/_core/authentication/auth-brand',
  () => ({
    useAuthBrand: () => ({
      appName: ref('租户门户'),
      copyright: ref('Copyright'),
      heroImageCandidates: mocks.heroImageCandidates,
      loadAuthBrand: mocks.loadAuthBrand,
      logoCandidates: ref(['/logo.svg']),
      techSupport: mocks.techSupport,
      titleImageCandidates: ref([]),
    }),
  }),
);

describe('authentication layout login hero image', () => {
  it('登录工具栏移除调色板和布局切换，保留语言和明暗模式', () => {
    const wrapper = mount(AuthLayout, { global: { stubs: { RouterView: true } } });
    expect(wrapper.get('.auth-toolbar').findAll('button').map((item) => item.text()))
      .toEqual(['LanguageToggle', 'ThemeToggle']);
    wrapper.unmount();
  });

  it('keeps the mobile footer in normal flow and makes the form scrollable', () => {
    const source = readFileSync(
      resolve(
        'packages/business/admin-framework/src/framework-commons/app/layouts/auth.vue',
      ),
      'utf8',
    );
    const mobileRules = source.split('@media (max-width: 767px)')[1] || '';
    expect(mobileRules).toMatch(
      /\.auth-page-footer\s*\{[^}]*position:\s*static/,
    );
    expect(mobileRules).toMatch(
      /\.auth-shell main\s*\{[^}]*overflow-y:\s*auto/,
    );
  });

  it('shows copyright before technical support and allows the footer to wrap', () => {
    const wrapper = mount(AuthLayout, {
      global: {
        stubs: {
          RouterView: true,
        },
      },
    });

    const footer = wrapper.get('.auth-copyright');
    expect(footer.text()).toBe('Copyright·租户技术支持');
    expect(footer.classes()).toContain('flex-wrap');
    expect(wrapper.get('main').text()).not.toContain('租户技术支持');
    expect(wrapper.text().match(/租户技术支持/g)).toHaveLength(1);
    wrapper.unmount();
  });

  it('uses the built-in illustration when the configured image is missing or fails', async () => {
    const wrapper = mount(AuthLayout, {
      global: {
        stubs: {
          RouterView: true,
        },
      },
    });

    await flushPromises();
    expect(wrapper.find('.auth-flow-art svg').exists()).toBe(true);

    mocks.heroImageCandidates.value = ['/tenant-login-hero.png'];
    await nextTick();
    expect(wrapper.find('.auth-flow-art img').attributes('src')).toBe(
      '/tenant-login-hero.png',
    );

    await wrapper.find('.auth-flow-art img').trigger('error');
    await nextTick();
    expect(wrapper.find('.auth-flow-art svg').exists()).toBe(true);

    mocks.heroImageCandidates.value = [
      '/ui-setting-hero.png',
      '/tenant-site-hero.png',
    ];
    await nextTick();
    await wrapper.find('.auth-flow-art img').trigger('error');
    await nextTick();
    expect(wrapper.find('.auth-flow-art img').attributes('src')).toBe(
      '/tenant-site-hero.png',
    );
  });
});
