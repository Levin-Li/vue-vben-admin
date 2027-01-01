import { mount, flushPromises } from '@vue/test-utils';
import { afterEach, expect, it } from 'vitest';
import {
  preferencesManager,
  preferences,
  surfaceGradientValue,
} from '@vben-core/foundation/preferences';
import { Checkbox } from 'ant-design-vue';
import { GradientPicker } from '@vben/common-ui/color-picker';
import Backgrounds from '../background-groups.vue';
afterEach(() => preferencesManager.resetPreferences());
it('十八个背景各有一个选色入口，单色和渐变自动切换且互不影响', async () => {
  const wrapper = mount(Backgrounds, { props: { disabled: false } });
  try {
    expect(wrapper.findAll('[data-background-target]')).toHaveLength(18);
    expect(wrapper.findAll('input[type=checkbox]:checked')).toHaveLength(0);
    expect(wrapper.findAllComponents(GradientPicker)).toHaveLength(18);
    expect(wrapper.findAll('input[type=checkbox]')).toHaveLength(18);
    expect(wrapper.get('button[aria-label="设置基础背景色"]').text()).toBe(
      '颜色',
    );
    expect(
      wrapper
        .findAllComponents(GradientPicker)
        .every((picker) => picker.props('allowSingle')),
    ).toBe(true);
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
    const single = {
      name: '单色',
      colors: [{ color: '#abcdef', weight: 1, transparency: 20 }],
      angle: 90,
      transparency: 50,
    };
    header
      .getComponent(GradientPicker)
      .vm.$emit('confirm', { value: single, presets: [single] });
    await flushPromises();
    expect(surfaceGradientValue(preferences, 'crudHeader')).toMatchObject({
      enabled: false,
      solidEnabled: true,
      solidColor: '#abcdef',
      solidTransparency: 60,
    });
    expect(
      header
        .findAll('[data-selected]')
        .map((item) => item.attributes('data-selected')),
    ).toEqual(['true']);
    expect(preferences.theme.gradientPresets).toEqual([preset]);
    expect(
      header.getComponent(GradientPicker).props('modelValue'),
    ).toMatchObject({
      colors: [{ color: '#abcdef', weight: 1 }],
      transparency: 60,
    });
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

it('取消最后一项颜色覆盖后恢复主题和单色预览', async () => {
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
      .findAllComponents(Checkbox)[0]!
      .vm.$emit('change', { target: { checked: false } });
    await flushPromises();
    expect(system.text()).not.toContain('恢复默认设置');
    expect(row.findAll('input[type=checkbox]:checked')).toHaveLength(0);
    expect(
      row.getComponent(GradientPicker).props('previewValue')?.colors,
    ).toHaveLength(1);
    expect(preferences.theme.gradientPresets).toEqual([preset]);
  } finally {
    backgrounds.unmount();
    system.unmount();
  }
});

it('旧版原生单色回显不写入渐变库，改色只更新当前区域，禁用时不接受修改', async () => {
  preferencesManager.updatePreferences({
    theme: {
      baseBackgroundColorCustom: true,
      baseBackgroundColor: '#1f2345',
      baseBackgroundTransparency: 35,
    },
  });
  const before = JSON.stringify(preferences.theme.gradientPresets);
  const other = JSON.stringify(surfaceGradientValue(preferences, 'crudHeader'));
  const wrapper = mount(Backgrounds, { props: { disabled: false } });
  try {
    const row = wrapper.get('[data-background-target="baseBackground"]');
    const picker = row.getComponent(GradientPicker);
    expect(picker.props('modelValue')).toMatchObject({
      colors: [{ color: '#1f2345', weight: 1 }],
      transparency: 35,
    });
    const solid = {
      name: '透明',
      colors: [{ color: '#ffffff', weight: 1, transparency: 100 }],
      angle: 0,
      transparency: 0,
    };
    picker.vm.$emit('confirm', { value: solid, presets: [solid] });
    await flushPromises();
    expect(preferences.theme.baseBackgroundColor).toBe('#ffffff');
    expect(preferences.theme.baseBackgroundTransparency).toBe(100);
    expect(JSON.stringify(preferences.theme.gradientPresets)).toBe(before);
    expect(
      JSON.stringify(surfaceGradientValue(preferences, 'crudHeader')),
    ).toBe(other);
    expect(surfaceGradientValue(preferences, 'baseBackground').enabled).toBe(
      false,
    );
    await wrapper.setProps({ disabled: true });
    expect(picker.props('disabled')).toBe(true);
    row
      .getComponent(Checkbox)
      .vm.$emit('change', { target: { checked: false } });
    expect(surfaceGradientValue(preferences, 'baseBackground').mode).toBe(
      'solid',
    );
  } finally {
    wrapper.unmount();
  }
});

it('单色临时项不会随多色选择进入预设列表，取消勾选与再次勾选不增加条目', async () => {
  const wrapper = mount(Backgrounds, { props: { disabled: false } });
  try {
    const row = wrapper.get('[data-background-target="crudToolbar"]');
    const picker = row.getComponent(GradientPicker);
    const single = {
      name: '临时色',
      colors: [{ color: '#222222', weight: 1 }],
      angle: 0,
      transparency: 30,
    };
    const multi = {
      name: '双色',
      colors: [
        { color: '#00ff00', weight: 2 },
        { color: '#123456', weight: 1, transparency: 15 },
      ],
      angle: 120,
      transparency: 43,
    };
    picker.vm.$emit('confirm', { value: multi, presets: [single, multi] });
    await flushPromises();
    expect(preferences.theme.gradientPresets).toEqual([multi]);
    expect(surfaceGradientValue(preferences, 'crudToolbar')).toMatchObject({
      enabled: true,
      solidEnabled: false,
      colors: multi.colors,
      angle: 120,
      transparency: 43,
    });
    const checkbox = row.getComponent(Checkbox);
    checkbox.vm.$emit('change', { target: { checked: false } });
    await flushPromises();
    expect(surfaceGradientValue(preferences, 'crudToolbar').mode).toBe('theme');
    checkbox.vm.$emit('change', { target: { checked: true } });
    await flushPromises();
    expect(surfaceGradientValue(preferences, 'crudToolbar').mode).not.toBe(
      'theme',
    );
    expect(preferences.theme.gradientPresets).toEqual([multi]);
    picker.vm.$emit('confirm', { presets: [] });
    await flushPromises();
    expect(preferences.theme.gradientPresets).toEqual([]);
  } finally {
    wrapper.unmount();
  }
});
