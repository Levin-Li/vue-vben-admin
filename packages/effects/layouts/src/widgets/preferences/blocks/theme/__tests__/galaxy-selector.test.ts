import { mount } from '@vue/test-utils';

import { preferences } from '@vben-core/foundation/preferences';

import { describe, expect, it } from 'vitest';

import SystemTheme from '../system-theme.vue';

describe('系统主题入口', () => {
  it('保留七个常规主题，两组共享一个选择值', async () => {
    const wrapper = mount(SystemTheme);
    const buttons = wrapper.findAll('[role="group"] button');
    expect(buttons.map((b) => b.text())).toEqual([
      '默认',
      '经典',
      '云海浅蓝',
      '冰川蓝',
      '晴空橙',
      '暖杏橙',
      '晨光橙',
      '玻璃拟态',
      '极光科技',
      '轻拟物',
    ]);
    for (const i of [7, 8, 9, 0]) {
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

it('恢复默认清除当前覆盖并隐藏入口，保留渐变列表与账号偏好', async () => {
  const { preferencesManager, updatePreferences } =
    await import('@vben-core/foundation/preferences');
  preferencesManager.resetPreferences();
  // 模拟旧偏好中已经不属于主题定义的自定义颜色字段。
  updatePreferences({
    theme: { animationEnabled: false, retiredBackgroundColor: '#112233' },
  } as never);
  updatePreferences({ app: { watermark: true } });
  const before = JSON.stringify(preferences.theme.gradientPresets);
  const wrapper = mount(SystemTheme);
  try {
    const reset = wrapper
      .findAll('button')
      .find((button) => button.text() === '恢复默认设置');
    expect(reset).toBeDefined();
    await reset!.trigger('click');
    expect(wrapper.text()).not.toContain('恢复默认设置');
    expect(wrapper.text()).not.toContain('自定义');
    expect(Reflect.has(preferences.theme, 'retiredBackgroundColor')).toBe(
      false,
    );
    expect(JSON.stringify(preferences.theme.gradientPresets)).toBe(before);
    expect(preferences.app.watermark).toBe(true);
  } finally {
    wrapper.unmount();
    preferencesManager.resetPreferences();
  }
});
