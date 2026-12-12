import { readFileSync } from 'node:fs';

import { mount } from '@vue/test-utils';
import { defineComponent, nextTick, reactive } from 'vue';

import { describe, expect, it } from 'vitest';

describe('固定偏好设置入口', () => {
  it('仅向超级管理员显示，并跟随身份和位置变化', async () => {
    const source = readFileSync(
      'packages/effects/layouts/src/basic/layout.vue',
      'utf8',
    );
    const fixedEntry = source.match(
      /<template\s+v-if="\s*preferencesButtonPosition\.fixed[\s\S]*?<\/template>/,
    )?.[0];
    expect(fixedEntry).toBeTruthy();
    const state = reactive({
      preferencesButtonPosition: { fixed: true },
      userStore: {
        userInfo: {
          tenantAdmin: true,
          superAdmin: false,
          loginName: 'sa',
          roles: ['R_PLATFORM_SA'],
        },
      },
    });
    const wrapper = mount(
      defineComponent({
        setup: () => ({ ...state }),
        template: `<div>${fixedEntry}</div>`,
      }),
      {
        global: {
          stubs: { Preferences: { template: '<button>偏好设置</button>' } },
        },
      },
    );
    expect(wrapper.find('button').exists()).toBe(false);
    state.userStore.userInfo = {
      tenantAdmin: false,
      superAdmin: false,
      loginName: '',
      roles: [],
    };
    await nextTick();
    expect(wrapper.find('button').exists()).toBe(false);
    state.userStore.userInfo = {
      tenantAdmin: false,
      superAdmin: true,
      loginName: '',
      roles: [],
    };
    await nextTick();
    expect(wrapper.find('button').exists()).toBe(true);
    state.preferencesButtonPosition.fixed = false;
    await nextTick();
    expect(wrapper.find('button').exists()).toBe(false);
  });
});
