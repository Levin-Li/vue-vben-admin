import { mount, flushPromises } from '@vue/test-utils';
import { afterEach, expect, it } from 'vitest';
import {
  preferencesManager,
  preferences,
  surfaceGradientValue,
} from '@vben-core/foundation/preferences';
import { Checkbox } from 'ant-design-vue';
import { ColorPicker, GradientPicker } from '@vben/common-ui/color-picker';
import Backgrounds from '../background-groups.vue';
afterEach(() => preferencesManager.resetPreferences());
it('十八个背景逐项列出，单色渐变互斥且互不影响', async () => {
  const wrapper = mount(Backgrounds, { props: { disabled: false } });
  try {
    expect(wrapper.findAll('[data-background-target]')).toHaveLength(18);
    expect(wrapper.findAll('input[type=checkbox]:checked')).toHaveLength(0);
    expect(wrapper.text()).not.toContain('开启渐变');
    const preset = {
      name: '测试',
      colors: [
        { color: '#112233', weight: 1 },
        { color: '#ddeeff', weight: 2 },
      ],
      angle: 180,
      transparency: 20,
    };
    const header = wrapper.get('[data-background-target="crudHeader"]');
    header
      .findComponent(GradientPicker)
      .vm.$emit('confirm', { value: preset, presets: [preset] });
    await flushPromises();
    expect(surfaceGradientValue(preferences, 'crudHeader').enabled).toBe(true);
    expect(surfaceGradientValue(preferences, 'crudToolbar').enabled).toBe(
      false,
    );
    expect(preferences.theme.gradientPresets).toEqual([preset]);
    header.findComponent(ColorPicker).vm.$emit('confirm', '#abcdef');
    await flushPromises();
    expect(surfaceGradientValue(preferences, 'crudHeader')).toMatchObject({
      enabled: false,
      solidEnabled: true,
      solidColor: '#abcdef',
    });
    expect(
      header
        .findAll('[data-selected]')
        .map((item) => item.attributes('data-selected')),
    ).toEqual(['true', 'false']);
    header
      .findAllComponents(Checkbox)[0]!
      .vm.$emit('change', { target: { checked: false } });
    await flushPromises();
    expect(surfaceGradientValue(preferences, 'crudHeader').mode).toBe('theme');
    expect(
      surfaceGradientValue(preferences, 'crudHeader').colors,
    ).toBeUndefined();
    expect(header.findAll('input[type=checkbox]:checked')).toHaveLength(0);
    expect(header.text()).toContain('默认');
  } finally {
    wrapper.unmount();
  }
});

it('取消最后一项颜色覆盖后主题不再显示自定义，两个框都不勾选', async () => {
  const { buildSystemThemeResetUpdate } =
    await import('@vben-core/foundation/preferences');
  const { default: SystemTheme } = await import('../system-theme.vue');
  preferencesManager.updatePreferences(
    buildSystemThemeResetUpdate(
      preferences,
      preferencesManager.getInitialPreferences(),
    ),
  );
  const backgrounds = mount(Backgrounds, { props: { disabled: false } });
  const system = mount(SystemTheme);
  try {
    expect(system.text()).not.toContain('恢复默认设置');
    const row = backgrounds.get('[data-background-target="crudHeader"]');
    const preset = {
      name: '覆盖',
      colors: [
        { color: '#112233', weight: 1 },
        { color: '#ddeeff', weight: 1 },
      ],
      angle: 90,
      transparency: 0,
    };
    row
      .findComponent(GradientPicker)
      .vm.$emit('confirm', { value: preset, presets: [preset] });
    await flushPromises();
    expect(system.text()).toContain('恢复默认设置');
    row
      .findAllComponents(Checkbox)[1]!
      .vm.$emit('change', { target: { checked: false } });
    await flushPromises();
    expect(system.text()).not.toContain('恢复默认设置');
    expect(row.findAll('input[type=checkbox]:checked')).toHaveLength(0);
    expect(row.findComponent(ColorPicker).props('showPreview')).toBe(true);
    expect(
      row.findComponent(GradientPicker).props('previewValue'),
    ).toBeUndefined();
  } finally {
    backgrounds.unmount();
    system.unmount();
  }
});
