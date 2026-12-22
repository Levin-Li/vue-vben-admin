import { mount } from '@vue/test-utils';

import { preferences } from '@vben-core/foundation/preferences';

import { describe, expect, it } from 'vitest';

import SystemTheme from '../system-theme.vue';

describe('系统主题入口', () => {
  it('保留原八个按钮，两组共享一个选择值', async () => {
    const wrapper = mount(SystemTheme);
    const buttons = wrapper.findAll('[role="group"] button');
    expect(buttons.map((b) => b.text())).toEqual([
      '默认',
      '经典',
      '云海浅蓝',
      '冰川蓝',
      '清澈蓝',
      '晴空橙',
      '暖杏橙',
      '晨光橙',
      '玻璃拟态',
      '极光科技',
      '轻拟物',
    ]);
    for (const i of [8, 9, 10, 0]) {
      const button = buttons[i];
      if (!button) throw new Error('缺少主题按钮');
      await button.trigger('click');
      expect(
        wrapper.findAll('[aria-pressed=true]').map((b) => b.text()),
      ).toEqual([button.text()]);
    }
    expect(preferences.theme.systemPreset).toBe('default');
    wrapper.unmount();
  });
});
