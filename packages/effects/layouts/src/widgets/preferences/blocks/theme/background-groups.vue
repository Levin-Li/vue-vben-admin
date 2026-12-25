<script setup lang="ts">
import type {
  GradientPreset,
  GradientTarget,
  SurfaceGradient,
  Preferences,
  SystemThemeSnapshot,
} from '@vben-core/foundation/preferences';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  readDefaultBackgroundPreviews,
  parseBackgroundPreview,
} from './default-background-preview';
import type { DefaultBackgroundPreview } from './default-background-preview';
import { Checkbox, Tag, theme as antTheme } from 'ant-design-vue';
import { TinyColor } from '@vben/runtime/utils';
import {
  preferences,
  preferencesManager,
  createSystemThemePreset,
  isSystemThemePreset,
  surfaceGradientValue,
  updatePreferences,
} from '@vben-core/foundation/preferences';
import { ColorPicker, GradientPicker } from '@vben/common-ui/color-picker';

defineProps<{ disabled: boolean }>();
const { token: antTokens } = antTheme.useToken();
type ColorField = {
  section: 'theme' | 'tabbar' | 'footer';
  color: string;
  enabled: string;
  transparency?: string;
};
type BackgroundItem = {
  target: GradientTarget;
  label: string;
  field?: ColorField;
};

// 既有布局单色沿用原字段，表格与表单使用同一份区域配置。
const groups: { name: string; items: BackgroundItem[] }[] = [
  {
    name: '布局',
    items: [
      {
        target: 'baseBackground',
        label: '基础背景色',
        field: {
          section: 'theme',
          color: 'baseBackgroundColor',
          enabled: 'baseBackgroundColorCustom',
          transparency: 'baseBackgroundTransparency',
        },
      },
      {
        target: 'contentBackground',
        label: '内容区域背景色',
        field: {
          section: 'theme',
          color: 'contentBackgroundColor',
          enabled: 'contentBackgroundColorCustom',
          transparency: 'contentBackgroundTransparency',
        },
      },
      {
        target: 'tabbarBackground',
        label: '标签栏背景色',
        field: {
          section: 'tabbar',
          color: 'backgroundColor',
          enabled: 'backgroundColorCustom',
          transparency: 'backgroundTransparency',
        },
      },
      {
        target: 'sidebar',
        label: '侧边栏背景色',
        field: {
          section: 'theme',
          color: 'semiDarkSidebarColor',
          enabled: 'semiDarkSidebar',
          transparency: 'semiDarkSidebarColorTransparency',
        },
      },
      {
        target: 'menuBackground',
        label: '导航菜单背景色',
        field: {
          section: 'theme',
          color: 'sidebarMenuBackgroundColor',
          enabled: 'sidebarMenuBackgroundColorCustom',
          transparency: 'sidebarMenuBackgroundColorTransparency',
        },
      },
      {
        target: 'menuHover',
        label: '菜单项悬停颜色',
        field: {
          section: 'theme',
          color: 'sidebarMenuHoverColor',
          enabled: 'sidebarMenuHoverColorCustom',
        },
      },
      {
        target: 'header',
        label: '顶栏背景色',
        field: {
          section: 'theme',
          color: 'semiDarkHeaderColor',
          enabled: 'semiDarkHeader',
          transparency: 'semiDarkHeaderColorTransparency',
        },
      },
      {
        target: 'headerMenuTheme',
        label: '顶栏主题色',
        field: {
          section: 'theme',
          color: 'headerMenuThemeColor',
          enabled: 'headerMenuThemeColorCustom',
          transparency: 'headerMenuThemeColorTransparency',
        },
      },
      {
        target: 'headerMenuBackground',
        label: '顶栏导航菜单背景色',
        field: {
          section: 'theme',
          color: 'headerMenuBackgroundColor',
          enabled: 'headerMenuBackgroundColorCustom',
          transparency: 'headerMenuBackgroundColorTransparency',
        },
      },
      {
        target: 'footerBackground',
        label: '底栏背景色',
        field: {
          section: 'footer',
          color: 'backgroundColor',
          enabled: 'backgroundColorCustom',
          transparency: 'backgroundTransparency',
        },
      },
    ],
  },
  {
    name: '表格',
    items: [
      { target: 'crudToolbar', label: '工具栏背景色' },
      { target: 'crudHeader', label: '表头背景色' },
      { target: 'crudRows', label: '表行背景色' },
      {
        target: 'tableHover',
        label: '表格行悬停颜色',
        field: {
          section: 'theme',
          color: 'tableRowHoverColor',
          enabled: 'tableRowHoverColorCustom',
        },
      },
    ],
  },
  {
    name: '表单',
    items: [
      { target: 'crudQuery', label: '查询区域背景色' },
      { target: 'crudCreateForm', label: '新增表单背景色' },
      { target: 'crudEditForm', label: '编辑表单背景色' },
      { target: 'crudDetailForm', label: '详情表单背景色' },
    ],
  },
];

// 主题 CSS 光影作为只读默认预览；不写入用户的渐变列表或覆盖字段。
const defaultPreviews = ref<
  Partial<Record<GradientTarget, DefaultBackgroundPreview>>
>({});
let previewFrame = 0;
let previewRootObserver: MutationObserver | undefined;
let previewStyleObserver: MutationObserver | undefined;
let previewBodyObserver: MutationObserver | undefined;
let previewMounted = false;
let previewAnimating = false;
function refreshDefaultPreviews() {
  if (
    !previewMounted ||
    previewFrame ||
    typeof requestAnimationFrame === 'undefined'
  )
    return;
  previewFrame = requestAnimationFrame(() => {
    previewFrame = 0;
    const items = groups.flatMap((group) => group.items);
    const next = readDefaultBackgroundPreviews(
      items.map((item) => item.target),
      (target) => {
        const item = items.find((candidate) => candidate.target === target);
        return !!item && customMode(item) === 'theme';
      },
      (target) => {
        const item = items.find((candidate) => candidate.target === target)!;
        return defaultThemeFallback(item);
      },
    );
    // 主题切换存在颜色过渡时，结束后再读取一次最终默认色。
    const running =
      document
        .querySelector('.galaxy-layout')
        ?.getAnimations({ subtree: true })
        .filter(
          (animation) =>
            animation.playState === 'running' &&
            animation.effect?.getTiming().iterations !== Infinity,
        ) ?? [];
    if (running.length && !previewAnimating) {
      previewAnimating = true;
      void Promise.all(
        running.map((animation) => animation.finished.catch(() => {})),
      ).then(() => {
        previewAnimating = false;
        refreshDefaultPreviews();
      });
    }
    if (JSON.stringify(defaultPreviews.value) !== JSON.stringify(next))
      defaultPreviews.value = next;
  });
}
watch(
  preferences,
  () => {
    void nextTick(refreshDefaultPreviews);
  },
  { deep: true, flush: 'post' },
);
onMounted(() => {
  previewMounted = true;
  previewRootObserver = new MutationObserver(refreshDefaultPreviews);
  previewRootObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'style', 'data-galaxy', 'data-theme'],
  });
  previewStyleObserver = new MutationObserver(refreshDefaultPreviews);
  previewStyleObserver.observe(document.head, {
    childList: true,
    subtree: true,
  });
  previewBodyObserver = new MutationObserver((records) => {
    if (
      records.some((record) =>
        [...record.addedNodes, ...record.removedNodes].some(
          (node) =>
            node instanceof Element &&
            !node.hasAttribute('data-default-background-probe') &&
            !node.closest('[data-default-background-probe]'),
        ),
      )
    )
      refreshDefaultPreviews();
  });
  previewBodyObserver.observe(document.body, {
    childList: true,
    subtree: true,
  });
  document.addEventListener('load', refreshDefaultPreviews, true);
  refreshDefaultPreviews();
});
onUnmounted(() => {
  previewMounted = false;
  previewBodyObserver?.disconnect();
  previewRootObserver?.disconnect();
  previewStyleObserver?.disconnect();
  document.removeEventListener('load', refreshDefaultPreviews, true);
  if (previewFrame) cancelAnimationFrame(previewFrame);
});

// 主题定义作为基线，清除当前区域覆盖时只恢复该区域的字段。
const themeDefinition = computed(() =>
  createSystemThemePreset(
    preferencesManager.getInitialPreferences(),
    isSystemThemePreset(preferences.theme.systemPreset)
      ? preferences.theme.systemPreset
      : 'default',
  ),
);
function configuredSolidColor(
  item: BackgroundItem,
  state: Preferences | SystemThemeSnapshot,
) {
  const field = item.field;
  const color = field
    ? Reflect.get(state[field.section], field.color)
    : surfaceGradientValue(state, item.target).solidColor;
  const parsed = new TinyColor(color || '#ffffff');
  return parsed.isValid ? parsed.toHexString() : '#ffffff';
}
function configuredTransparency(
  item: BackgroundItem,
  state: Preferences | SystemThemeSnapshot,
): number {
  if (item.field?.transparency)
    return (
      Number(Reflect.get(state[item.field.section], item.field.transparency)) ||
      0
    );
  return surfaceGradientValue(state, item.target).solidTransparency ?? 0;
}
function customMode(item: BackgroundItem): 'theme' | 'solid' | 'gradient' {
  const value = surfaceGradientValue(preferences, item.target);
  if (value.mode) return value.mode;
  if (value.enabled) return 'gradient';
  if (value.solidEnabled) return 'solid';
  const field = item.field;
  if (!field || Reflect.get(preferences[field.section], field.enabled) !== true)
    return 'theme';
  const base = themeDefinition.value[field.section];
  const baseColor = new TinyColor(
    Reflect.get(base, field.color) || '#ffffff',
  ).toHexString();
  return Reflect.get(base, field.enabled) !== true ||
    baseColor !== configuredSolidColor(item, preferences) ||
    (field.transparency &&
      Number(Reflect.get(base, field.transparency) || 0) !==
        configuredTransparency(item, preferences))
    ? 'solid'
    : 'theme';
}
// 默认模式的两个预览均取主题定义，和自定义编辑值分开读取。
function solidColor(item: BackgroundItem) {
  if (customMode(item) === 'theme' && defaultPreviews.value[item.target])
    return defaultPreviews.value[item.target]!.color;
  return configuredSolidColor(
    item,
    customMode(item) === 'theme' ? themeDefinition.value : preferences,
  );
}
function solidTransparency(item: BackgroundItem) {
  if (customMode(item) === 'theme' && defaultPreviews.value[item.target])
    return defaultPreviews.value[item.target]!.transparency;
  return configuredTransparency(
    item,
    customMode(item) === 'theme' ? themeDefinition.value : preferences,
  );
}
function preset(item: BackgroundItem): GradientPreset {
  const state =
    customMode(item) === 'theme' ? themeDefinition.value : preferences;
  const value = surfaceGradientValue(state, item.target);
  const navigation = state.navigation;
  const colors =
    value.colors ??
    (value.palette === 'navigation'
      ? [
          navigation.gradientStartColorEnabled
            ? navigation.gradientStartColor
            : solidColor(item),
          ...(navigation.gradientTransitionColorEnabled
            ? [navigation.gradientTransitionColor]
            : []),
          navigation.gradientEndColor,
        ]
      : [value.start, ...(value.middle ? [value.middle] : []), value.end]
    ).map((color) => ({
      color: new TinyColor(color).toHexString(),
      weight: 1,
    }));
  return {
    name:
      preferences.theme.gradientPresets?.find(
        (entry) =>
          JSON.stringify(entry.colors) === JSON.stringify(colors) &&
          entry.angle === value.angle &&
          entry.transparency === value.transparency,
      )?.name ?? '当前渐变',
    colors,
    angle: value.angle,
    transparency: value.transparency,
  };
}
// 未选择过渐变时从已有列表开始，避免每个背景自动产生重复占位项。
// 令牌与主题绘制共用来源，不挂载假弹窗或业务节点来读取默认颜色。
function defaultThemeFallback(item: BackgroundItem): DefaultBackgroundPreview {
  const base = themeDefinition.value;
  const colors = getComputedStyle(document.documentElement);
  const css = (name: string) => colors.getPropertyValue(name).trim();
  const native =
    !!item.field &&
    Reflect.get(base[item.field.section], item.field.enabled) === true;
  let value: DefaultBackgroundPreview = {
    color: configuredSolidColor(item, base),
    transparency: configuredTransparency(item, base),
  };
  if (!native) {
    if (
      [
        'contentBackground',
        'footerBackground',
        'crudToolbar',
        'headerMenuBackground',
      ].includes(item.target)
    )
      value = parseBackgroundPreview('transparent');
    else if (
      ['crudCreateForm', 'crudEditForm', 'crudDetailForm'].includes(item.target)
    )
      value = parseBackgroundPreview(
        css('--galaxy-face') || antTokens.value.colorBgElevated,
      );
    else if (item.target === 'baseBackground')
      value = parseBackgroundPreview(`hsl(${css('--background-deep')})`);
    else if (item.target === 'header')
      value = parseBackgroundPreview(`hsl(${css('--header')})`);
    else if (item.target === 'sidebar')
      value = parseBackgroundPreview(`hsl(${css('--sidebar')})`);
    else if (
      item.target === 'tabbarBackground' ||
      item.target.startsWith('crud')
    )
      value = parseBackgroundPreview(`hsl(${css('--background')})`);
  }
  const keys: Partial<Record<GradientTarget, string>> = {
    baseBackground: '--galaxy-wall',
    sidebar: '--galaxy-layout-overlay',
    header: '--galaxy-layout-overlay',
    tabbarBackground: '--galaxy-layout-overlay',
    menuBackground: '--galaxy-menu-overlay',
    crudCreateForm: '--galaxy-dialog-overlay',
    crudEditForm: '--galaxy-dialog-overlay',
    crudDetailForm: '--galaxy-dialog-overlay',
    crudQuery: '--galaxy-section-overlay',
    headerMenuTheme: '--galaxy-action',
  };
  const image =
    document.documentElement.dataset.galaxy && keys[item.target]
      ? css(keys[item.target]!)
      : '';
  return { ...value, ...(image && image !== 'none' ? { image } : {}) };
}
function defaultBaseColor(item: BackgroundItem) {
  return new TinyColor(solidColor(item))
    .setAlpha(1 - solidTransparency(item) / 100)
    .toRgbString();
}
function defaultType(item: BackgroundItem): 'solid' | 'gradient' {
  if (defaultPreviews.value[item.target])
    return defaultPreviews.value[item.target]!.image ? 'gradient' : 'solid';
  return surfaceGradientValue(themeDefinition.value, item.target).enabled
    ? 'gradient'
    : 'solid';
}
function gradientSelection(item: BackgroundItem): GradientPreset | undefined {
  if (customMode(item) === 'theme') return undefined;
  const value = surfaceGradientValue(preferences, item.target);
  return value.enabled || value.colors ? preset(item) : undefined;
}
function gradientPreview(item: BackgroundItem): GradientPreset | undefined {
  return customMode(item) !== 'theme' || defaultType(item) === 'gradient'
    ? preset(item)
    : undefined;
}
function updateRegion(
  item: BackgroundItem,
  value: SurfaceGradient,
  extra: Record<string, unknown> = {},
) {
  updatePreferences({
    ...extra,
    theme: {
      ...((extra.theme as object) ?? {}),
      surfaceGradients: { [item.target]: value },
    },
  } as Parameters<typeof updatePreferences>[0]);
}

// 模式互斥：单色清除渐变，渐变选择只更新当前背景，列表另存配置副本。
function selectSolid(
  item: BackgroundItem,
  color = solidColor(item),
  transparency = 0,
) {
  const value = surfaceGradientValue(preferences, item.target);
  const field = item.field;
  const extra = field
    ? {
        [field.section]: {
          [field.color]: color,
          [field.enabled]: true,
          ...(field.transparency ? { [field.transparency]: transparency } : {}),
        },
      }
    : {};
  updateRegion(
    item,
    {
      ...value,
      mode: 'solid',
      enabled: false,
      solidEnabled: !field,
      solidColor: color,
      solidTransparency: transparency,
    },
    extra,
  );
}
function selectGradient(
  item: BackgroundItem,
  result: { value?: GradientPreset; presets: GradientPreset[] },
) {
  updatePreferences({ theme: { gradientPresets: result.presets } });
  if (!result.value) return;
  const field = item.field;
  const extra = field ? { [field.section]: { [field.enabled]: false } } : {};
  const value = result.value;
  updateRegion(
    item,
    {
      ...surfaceGradientValue(preferences, item.target),
      mode: 'gradient',
      enabled: true,
      solidEnabled: false,
      palette: 'custom',
      colors: value.colors,
      start: value.colors[0]!.color,
      end: value.colors.at(-1)!.color,
      angle: value.angle,
      transparency: value.transparency,
    },
    extra,
  );
}
// 两个 Checkbox 由同一模式派生，允许均不选，取消时回到主题定义。
function clearBackground(item: BackgroundItem) {
  const base = themeDefinition.value;
  const field = item.field;
  const extra = field
    ? {
        [field.section]: {
          [field.color]: Reflect.get(base[field.section], field.color),
          [field.enabled]: Reflect.get(base[field.section], field.enabled),
          ...(field.transparency
            ? {
                [field.transparency]: Reflect.get(
                  base[field.section],
                  field.transparency,
                ),
              }
            : {}),
        },
      }
    : {};
  updateRegion(
    item,
    {
      ...surfaceGradientValue(base, item.target),
      mode: 'theme',
      solidEnabled: false,
    },
    extra,
  );
}
function toggleMode(
  item: BackgroundItem,
  mode: 'solid' | 'gradient',
  checked: boolean,
) {
  if (!checked) {
    clearBackground(item);
    return;
  }
  if (mode === 'solid')
    selectSolid(item, solidColor(item), solidTransparency(item));
  else
    selectGradient(item, {
      value: preset(item),
      presets: preferences.theme.gradientPresets ?? [],
    });
}
</script>

<template>
  <!-- 默认预览始终可见；方形勾选在前，勾选表示自定义覆盖。 -->
  <section v-for="group in groups" :key="group.name" class="background-group">
    <h3>{{ group.name }}</h3>
    <div
      v-for="item in group.items"
      :key="item.target"
      class="background-row"
      :data-background-target="item.target"
    >
      <span class="background-label"
        >{{ item.label
        }}<Tag
          :class="{ 'is-custom': customMode(item) !== 'theme' }"
          class="background-default"
          color="green"
          >默认</Tag
        ></span
      >
      <div role="group" :aria-label="`${item.label}模式`" class="mode-options">
        <ColorPicker
          :model-value="solidColor(item)"
          :show-preview="
            customMode(item) !== 'theme' || defaultType(item) === 'solid'
          "
          :transparency="solidTransparency(item)"
          :disabled="disabled"
          :z-index="12000"
          :label="`${item.label}单色`"
          :data-selected="customMode(item) === 'solid'"
          class="mode-choice"
          @confirm="
            (color, transparency) => selectSolid(item, color, transparency)
          "
        >
          <template #prefix
            ><Checkbox
              :checked="customMode(item) === 'solid'"
              :disabled="disabled"
              :aria-label="`${item.label}自定义单色`"
              @change="
                (event) =>
                  toggleMode(item, 'solid', event.target.checked === true)
              " /></template
          >单色
        </ColorPicker>
        <GradientPicker
          :model-value="gradientSelection(item)"
          :preview-value="gradientPreview(item)"
          :preview-image="
            customMode(item) === 'theme'
              ? defaultPreviews[item.target]?.image
              : undefined
          "
          :preview-base-color="
            customMode(item) === 'theme' ? defaultBaseColor(item) : undefined
          "
          :presets="preferences.theme.gradientPresets"
          :disabled="disabled"
          :z-index="12000"
          :label="`${item.label}渐变`"
          :data-selected="customMode(item) === 'gradient'"
          class="mode-choice"
          @confirm="selectGradient(item, $event)"
        >
          <template #prefix
            ><Checkbox
              :checked="customMode(item) === 'gradient'"
              :disabled="disabled"
              :aria-label="`${item.label}自定义渐变`"
              @change="
                (event) =>
                  toggleMode(item, 'gradient', event.target.checked === true)
              " /></template
          >渐变
        </GradientPicker>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* 窄抽屉仍保持一行一背景，浮层由公共弹窗负责视口适配。 */
.background-group {
  width: 100%;
  flex: 0 0 100%;
  min-width: 0;
  border-top: 1px solid hsl(var(--border));
  padding-top: 1rem;
  margin-top: 1rem;
}
.background-group h3 {
  font-size: 0.875rem;
  font-weight: 600;
  margin-bottom: 0.75rem;
}
.background-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.625rem 0;
}
.background-label {
  font-size: 0.8125rem;
  min-width: 0;
}
.mode-options {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex: none;
}
</style>

<style scoped>
/* 状态标记放在按钮框内，不依赖焦点或悬停颜色表达选中。 */
.background-group :deep(.mode-choice[data-selected='true']) {
  color: #16866b;
  border-color: #16866b;
  background: rgb(22 134 107 / 6%);
}
.mode-checkbox {
  display: inline-flex;
  align-items: center;
  pointer-events: none;
}
.background-group :deep(.ant-checkbox-checked .ant-checkbox-inner) {
  border-color: #16866b;
  background-color: #16866b;
}
.background-group :deep(.mode-choice) {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.75rem;
  padding-inline: 0.375rem;
}
</style>

<style scoped>
.background-group :deep(.mode-choice) {
  border: 1px solid hsl(var(--border));
  border-radius: 0.25rem;
  padding-inline: 0.25rem;
  gap: 0.125rem;
}
.background-label {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem;
}
.background-default {
  margin: 0;
  padding-inline: 0.1875rem;
  font-size: 0.625rem;
  line-height: 1.1rem;
}
</style>

<style scoped>
/* 保留默认标记与选项的固定占位，切换状态不影响滚动位置及相邻行。 */
.background-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 11.5rem;
  gap: 0.5rem;
  min-height: 2.75rem;
}
.background-label {
  display: flex;
  flex-wrap: nowrap;
  min-width: 0;
  font-size: 0.78125rem;
}
.background-default {
  flex: none;
  width: 1.75rem;
  text-align: center;
}
.background-default.is-custom {
  visibility: hidden;
}
.mode-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.25rem;
  width: 11.5rem;
}
.background-group :deep(.mode-choice) {
  width: 100%;
  min-width: 0;
  padding-inline: 0.125rem;
}
.background-group :deep(.mode-choice .ant-btn) {
  flex: 1;
  min-width: 0;
  font-size: 0.75rem;
  padding-inline: 0.125rem;
  gap: 0.25rem;
}
.background-group :deep(.mode-choice .color-swatch),
.background-group :deep(.mode-choice .trigger-swatch) {
  width: 1.25rem;
  height: 0.875rem;
  flex: none;
}
</style>
