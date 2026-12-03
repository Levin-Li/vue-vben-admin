import { mount } from '@vue/test-utils';
import { TinyColor } from '@vben/runtime/utils';
import { defineComponent, h, nextTick } from 'vue';
import { describe, expect, it, vi } from 'vitest';

import ColorSettings from '../color-settings.vue';
import PreferencesDrawer from '../../../preferences-drawer.vue';

vi.mock('@vben-core/ui/popup', () => ({
  useVbenDrawer: () => [
    defineComponent({
      name: 'TestDrawer',
      setup(_, { slots }) {
        return () => h('div', slots.default?.());
      },
    }),
  ],
  useVbenModal: () => [
    defineComponent({
      name: 'TestModal',
      setup(_, { slots }) {
        return () => h('div', slots.default?.());
      },
    }),
    { open: vi.fn() },
  ],
}));

const BackgroundSettingsStub = defineComponent({
  emits: ['update:transparency'],
  name: 'BackgroundSettings',
  props: {
    label: String,
    transparency: Number,
  },
  setup(_, { emit }) {
    return () =>
      h('button', {
        onClick: () => emit('update:transparency', 60),
      });
  },
});

describe('ColorSettings', () => {
  it('打开默认颜色时不改写配置，随后选择颜色会向上更新', async () => {
    const BuiltinThemeStub = defineComponent({
      name: 'BuiltinTheme',
      props: ['modelValue', 'themeColorPrimary', 'isDark'],
      emits: ['update:modelValue', 'update:themeColorPrimary'],
      setup() {
        return () => h('div');
      },
    });
    const wrapper = mount(ColorSettings, {
      global: {
        stubs: {
          BuiltinTheme: BuiltinThemeStub,
          BackgroundSettings: true,
          VbenButton: true,
        },
      },
      props: {
        isDark: false,
        themeBuiltinType: 'default',
        themeColorPrimary: 'hsl(212 100% 45%)',
        effectivePrimaryColor: 'hsl(230 46% 55%)',
      },
    });
    wrapper.vm.open('primary');
    await nextTick();
    expect(wrapper.emitted('update:themeBuiltinType')).toBeUndefined();
    expect(wrapper.emitted('update:themeColorPrimary')).toBeUndefined();
    const palette = wrapper.findComponent(BuiltinThemeStub);
    expect(palette.props('modelValue')).toBe('default');
    palette.vm.$emit('update:modelValue', 'classic-blue');
    palette.vm.$emit('update:themeColorPrimary', 'hsl(211 91% 39%)');
    await nextTick();
    expect(wrapper.emitted('update:themeBuiltinType')).toEqual([
      ['classic-blue'],
    ]);
    expect(wrapper.emitted('update:themeColorPrimary')).toEqual([
      ['hsl(211 91% 39%)'],
    ]);
  });

  it('起始色可独立设置并启用自定义起点', async () => {
    const wrapper = mount(ColorSettings, {
      global: {
        stubs: {
          BackgroundSettings: true,
          BuiltinTheme: true,
          VbenButton: true,
        },
      },
      props: {
        isDark: false,
        navigationGradientStartColor: '#ffffff',
        navigationGradientStartColorEnabled: false,
      },
    });
    wrapper.vm.open('gradientStart');
    await wrapper.find('input[type="color"]').setValue('#123456');
    expect(wrapper.emitted('update:navigationGradientStartColor')).toEqual([
      ['#123456'],
    ]);
    expect(
      wrapper.emitted('update:navigationGradientStartColorEnabled'),
    ).toEqual([[true]]);
  });

  it('emits the selected footer color to its parent', async () => {
    const wrapper = mount(ColorSettings, {
      global: {
        stubs: {
          BackgroundSettings: BackgroundSettingsStub,
          BuiltinTheme: true,
          VbenButton: true,
        },
      },
      props: {
        footerBackgroundColor: '#f2f4f7',
        footerBackgroundTransparency: 0,
        isDark: false,
      },
    });

    wrapper.vm.open('footerBackground');
    await wrapper.find('input[type="color"]').setValue('#0bd092');

    const emitted = wrapper.emitted('update:footerBackgroundColor');
    expect(emitted).toHaveLength(1);
    expect(new TinyColor(String(emitted?.[0]?.[0])).toHexString()).toBe(
      '#0bd092',
    );
  });

  it('emits watermark color and transparency updates from the shared dialog', async () => {
    const wrapper = mount(ColorSettings, {
      global: {
        stubs: {
          BackgroundSettings: BackgroundSettingsStub,
          BuiltinTheme: true,
          VbenButton: true,
        },
      },
      props: {
        appWatermarkColor: '#f2f4f7',
        appWatermarkTransparency: 75,
        isDark: false,
      },
    });

    wrapper.vm.open('watermark');
    await nextTick();
    await wrapper.find('input[type="color"]').setValue('#0bd092');

    expect(wrapper.emitted('update:appWatermarkColor')).toHaveLength(1);
    expect(
      new TinyColor(
        String(wrapper.emitted('update:appWatermarkColor')?.[0]?.[0]),
      ).toHexString(),
    ).toBe('#0bd092');

    const backgroundSettings = wrapper.findComponent(BackgroundSettingsStub);
    expect(backgroundSettings.props('label')).toBe(
      'preferences.watermarkTransparency',
    );
    await backgroundSettings.trigger('click');

    expect(wrapper.emitted('update:appWatermarkTransparency')).toEqual([[60]]);
  });

  it('forwards footer color updates through the preferences drawer', async () => {
    const ColorSettingsStub = defineComponent({
      emits: ['update:footerBackgroundColor', 'update:themeBuiltinType'],
      name: 'ColorSettings',
      props: {
        footerBackgroundColor: String,
      },
      setup() {
        return () => h('div');
      },
    });
    const AppearanceTabsStub = defineComponent({
      name: 'VbenSegmented',
      setup(_, { slots }) {
        return () => h('div', slots.appearance?.());
      },
    });
    const BlockStub = defineComponent({
      name: 'Block',
      setup(_, { slots }) {
        return () => h('div', slots.default?.());
      },
    });

    const wrapper = mount(PreferencesDrawer, {
      global: {
        stubs: {
          Block: BlockStub,
          ColorSettings: ColorSettingsStub,
          FontScale: true,
          FontSize: true,
          Radius: true,
          Theme: true,
          VbenSegmented: AppearanceTabsStub,
        },
      },
      props: {
        footerBackgroundColor: '#f2f4f7',
      },
    });

    const colorSettings = wrapper.findComponent(ColorSettings);
    expect(colorSettings.props('footerBackgroundColor')).toBe('#f2f4f7');

    colorSettings.vm.$emit('update:footerBackgroundColor', '#0bd092');
    await nextTick();

    expect(wrapper.emitted('update:footerBackgroundColor')).toEqual([
      ['#0bd092'],
    ]);

    colorSettings.vm.$emit('update:themeBuiltinType', 'classic-blue');
    await nextTick();
    expect(wrapper.emitted('update:themeBuiltinType')).toEqual([
      ['classic-blue'],
    ]);
  });
});
