import { mount } from '@vue/test-utils';
import { defineComponent, h, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { globalOrgSelectorRuntimeState } from '../global-org-selector-runtime';
import GlobalOrgSelector from '../global-org-selector.vue';

vi.mock('@vben/runtime/stores', () => ({
  useUserStore: () => ({
    userInfo: { admin: true },
  }),
}));

vi.mock('ant-design-vue', () => ({
  Drawer: defineComponent({
    name: 'MobileDrawerStub',
    props: {
      open: Boolean,
      height: String,
      rootStyle: Object,
      bodyStyle: Object,
    },
    setup(props, { attrs, slots }) {
      return () => (props.open ? h('div', attrs, slots.default?.()) : null);
    },
  }),
}));

vi.mock('../../shared/user-org-selector.vue', () => ({
  default: defineComponent({
    name: 'UserOrgSelector',
    props: { inline: Boolean },
    setup(_props, { attrs }) {
      return () =>
        h('div', {
          ...attrs,
          'data-testid': 'global-user-org-selector',
        });
    },
  }),
}));

vi.mock('../global-org-context-state', () => ({
  currentGlobalUserOrgRecords: ref([]),
  setCurrentGlobalUserOrgRecords: vi.fn(),
}));

vi.mock('../global-org-selector-runtime', () => ({
  globalOrgSelectorRuntimeState: {
    enabled: true,
    valueContent: {},
  },
}));

describe('global org selector', () => {
  it('禁止手动选择时手机入口不可操作', async () => {
    globalOrgSelectorRuntimeState.valueContent = { disableUserSelection: true };
    const wrapper = mount(GlobalOrgSelector, {
      props: { mobileOnly: true },
      global: { stubs: { IconifyIcon: true } },
    });
    try {
      const trigger = wrapper.get('button');
      expect(trigger.attributes('disabled')).toBeDefined();
      await trigger.trigger('click');
      expect(wrapper.findComponent({ name: 'UserOrgSelector' }).exists()).toBe(false);
    } finally {
      wrapper.unmount();
      globalOrgSelectorRuntimeState.valueContent = {};
    }
  });

  it('offers a mobile trigger that opens a usable selector panel', async () => {
    const wrapper = mount(GlobalOrgSelector, {
      props: { mobileOnly: true },
      global: {
        stubs: {
          IconifyIcon: true,
        },
      },
    });
    const trigger = wrapper.find(
      '[data-testid="mobile-global-user-org-trigger"]',
    );
    expect(trigger.exists()).toBe(true);
    await trigger.trigger('click');
    expect(
      wrapper.find('[data-testid="mobile-global-user-org-drawer"]').exists(),
    ).toBe(true);
    expect(wrapper.findAllComponents({ name: 'UserOrgSelector' })).toHaveLength(
      1,
    );
    expect(
      wrapper.findComponent({ name: 'UserOrgSelector' }).props('inline'),
    ).toBe(true);
  });

  it('keeps a 220px minimum width', () => {
    const wrapper = mount(GlobalOrgSelector);

    expect(
      wrapper.get('[data-testid="global-user-org-selector"]').classes(),
    ).toContain('min-w-[13.75rem]');
  });

  it.each([1, 1.8, 3.5, 4])(
    '界面倍率 %s 下键盘缩短可视视口时收缩抽屉并抬离键盘',
    async (zoom) => {
      const root = document.documentElement;
      const previousZoom = root.style.zoom;
      root.style.zoom = String(zoom);
      vi.stubGlobal('innerHeight', 800 * zoom);
      let resizeViewport: (() => void) | undefined;
      const visualViewport = {
        height: 800 * zoom,
        offsetTop: 0,
        addEventListener: vi.fn((event, listener) => {
          if (event === 'resize') resizeViewport = listener;
        }),
        removeEventListener: vi.fn(),
      };
      vi.stubGlobal('visualViewport', visualViewport);

      const wrapper = mount(GlobalOrgSelector, { props: { mobileOnly: true } });
      try {
        await wrapper
          .get('[data-testid="mobile-global-user-org-trigger"]')
          .trigger('click');
        const drawer = wrapper.findComponent({ name: 'MobileDrawerStub' });
        expect(drawer.props('height')).toBe('600px');

        visualViewport.height = 500 * zoom;
        resizeViewport?.();
        await wrapper.vm.$nextTick();
        expect(drawer.props('height')).toBe('488px');
        expect(drawer.props('rootStyle')).toMatchObject({ bottom: '300px' });
      } finally {
        wrapper.unmount();
        root.style.zoom = previousZoom;
        vi.unstubAllGlobals();
      }
    },
  );
});
