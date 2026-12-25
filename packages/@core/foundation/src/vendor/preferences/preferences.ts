import { synchronizeSurfaceGradients } from './surface-gradients';
import type { DeepPartial } from '@vben-core/foundation/typings';

import type { InitialOptions, Preferences } from './types';

import { markRaw, reactive, readonly, watch } from 'vue';

import { StorageManager } from '@vben-core/foundation/shared/cache';
import { isMacOs, merge } from '@vben-core/foundation/shared/utils';

import {
  breakpointsTailwind,
  useBreakpoints,
  useDebounceFn,
} from '@vueuse/core';

import { defaultPreferences } from './config';
import {
  migrateSidebarPreferences,
  migrateSystemThemePreferences,
} from './migrate-sidebar-preferences';
import {
  buildSystemThemeUpdate,
  isGalaxyPreset,
  migrateThemeLayoutStandard,
} from './system-theme';
import { updateCSSVariables } from './update-css-variables';
import {
  normalizeAntBodyMin,
  normalizeRemGrowth,
  normalizeRemMax,
} from '../shared/utils/design-length';

const STORAGE_KEYS = {
  MAIN: 'preferences',
  LOCALE: 'preferences-locale',
  THEME: 'preferences-theme',
} as const;

// 普通对象保持既有合并语义，仅渐变列表和每个区域的颜色数组采用覆盖。
function replaceGradientArrays(
  state: Preferences,
  source: DeepPartial<Preferences>,
) {
  if (source.theme?.gradientPresets !== undefined) {
    state.theme.gradientPresets = JSON.parse(
      JSON.stringify(source.theme.gradientPresets),
    );
  }
  for (const [target, value] of Object.entries(
    source.theme?.surfaceGradients ?? {},
  )) {
    if (value?.mode === 'theme') {
      state.theme.surfaceGradients![
        target as keyof NonNullable<Preferences['theme']['surfaceGradients']>
      ] = JSON.parse(JSON.stringify(value));
      continue;
    }
    if (value?.colors !== undefined) {
      state.theme.surfaceGradients![
        target as keyof NonNullable<Preferences['theme']['surfaceGradients']>
      ]!.colors = JSON.parse(JSON.stringify(value.colors));
    }
  }
}

class PreferenceManager {
  private cache: StorageManager;
  private debouncedSave: (preference: Preferences) => void;
  private initialPreferences: Preferences = defaultPreferences;
  private isInitialized = false;
  private state: Preferences;

  constructor() {
    this.cache = new StorageManager();
    this.state = reactive<Preferences>(
      this.loadFromCache() || { ...defaultPreferences },
    );
    this.debouncedSave = useDebounceFn(
      (preference) => this.saveToCache(preference),
      150,
    );
  }

  /**
   * 清除所有缓存的偏好设置
   */
  clearCache = () => {
    Object.values(STORAGE_KEYS).forEach((key) => this.cache.removeItem(key));
  };

  /**
   * 获取初始化偏好设置
   */
  getInitialPreferences = () => {
    return this.initialPreferences;
  };

  /**
   * 获取当前偏好设置（只读）
   */
  getPreferences = () => {
    return readonly(this.state);
  };

  /**
   * 初始化偏好设置
   * @param options - 初始化配置项
   * @param options.namespace - 命名空间，用于隔离不同应用的配置
   * @param options.overrides - 要覆盖的偏好设置
   */
  initPreferences = async ({ namespace, overrides }: InitialOptions) => {
    // 防止重复初始化
    if (this.isInitialized) {
      return;
    }

    // 使用命名空间初始化存储管理器
    this.cache = new StorageManager({ prefix: namespace });

    // 合并初始偏好设置
    this.initialPreferences = merge({}, overrides, defaultPreferences);
    replaceGradientArrays(this.initialPreferences, overrides ?? {});

    // 加载缓存的偏好设置并与初始配置合并
    const cachedPreferences = migrateSystemThemePreferences(
      migrateSidebarPreferences(this.loadFromCache() || {}),
    );
    let mergedPreference = merge(
      {},
      cachedPreferences,
      this.initialPreferences,
    );
    replaceGradientArrays(mergedPreference, cachedPreferences);

    // 老缓存一次性应用新的主题布局，之后保留用户的再次调整。
    if (
      cachedPreferences.theme &&
      cachedPreferences.theme.layoutStandardVersion !== 9
    ) {
      mergedPreference.theme.layoutStandardVersion =
        cachedPreferences.theme.layoutStandardVersion;
      mergedPreference = migrateThemeLayoutStandard(mergedPreference);
    }

    // 更新偏好设置
    this.updatePreferences(mergedPreference);

    // 设置监听器
    this.setupWatcher();

    // 初始化平台标识
    this.initPlatform();

    this.isInitialized = true;
  };

  /**
   * 重置偏好设置到初始状态
   */
  resetPreferences = () => {
    // 将状态重置为初始偏好设置
    Object.assign(this.state, this.initialPreferences);

    // 保存偏好设置至缓存
    this.saveToCache(this.state);

    // 直接触发 UI 更新
    this.handleUpdates(this.state);
  };

  /**
   * 更新偏好设置
   * @param updates - 要更新的偏好设置
   */
  updatePreferences = (updates: DeepPartial<Preferences>) => {
    // 服务器保存的旧版完整偏好也需迁移；普通字段更新不触发迁移。
    const completePreferences = Boolean(
      updates.app && updates.navigation && updates.sidebar && updates.theme,
    );
    const migrateLayout =
      completePreferences &&
      updates.app?.accessMode !== undefined &&
      updates.theme?.layoutStandardVersion !== 9;
    if (completePreferences) {
      updates = migrateSystemThemePreferences(
        migrateSidebarPreferences(updates),
      );
    }
    // 深度合并更新内容和当前状态
    let mergedState = merge({}, updates, markRaw(this.state));
    // 颜色和列表按完整数组替换，避免 defu 拼接导致回读和删除异常。
    replaceGradientArrays(mergedState, updates);
    // 切换或恢复主题时，完整外观片段替换旧覆盖，避免废弃字段被深合并残留。
    // app 仍按布局键覆盖，保留账号、认证、权限和非主题功能设置。
    if (
      updates.theme?.systemSnapshots !== undefined &&
      updates.theme.systemPreset &&
      updates.navigation &&
      updates.sidebar
    ) {
      for (const key of [
        'theme',
        'navigation',
        'sidebar',
        'header',
        'tabbar',
        'footer',
        'breadcrumb',
        'transition',
      ] as const) {
        if (updates[key] !== undefined)
          Reflect.set(
            mergedState,
            key,
            JSON.parse(JSON.stringify(updates[key])),
          );
      }
    }
    // 两层快照是完整值，不能把另一套主题的子键深度合并进来。
    if (updates.sidebar?.styleSnapshots !== undefined) {
      mergedState.sidebar.styleSnapshots = JSON.parse(
        JSON.stringify(updates.sidebar.styleSnapshots),
      );
    }
    // 完整偏好及主题快照的渐变配置不能继承上一个主题的键。
    if (completePreferences || updates.theme?.systemSnapshots !== undefined) {
      mergedState.theme.surfaceGradients = JSON.parse(
        JSON.stringify(updates.theme?.surfaceGradients ?? {}),
      );
    }
    if (updates.theme?.systemSnapshots !== undefined) {
      mergedState.theme.systemSnapshots = JSON.parse(
        JSON.stringify(updates.theme.systemSnapshots),
      );
    }
    if (migrateLayout) {
      mergedState.theme.layoutStandardVersion =
        updates.theme?.layoutStandardVersion;
      mergedState = migrateThemeLayoutStandard(mergedState);
    }
    // 移除的预设回到已有默认快照，不能把其外观写成默认主题的自定义。
    if (String(mergedState.theme.systemPreset) === 'clear-blue') {
      const fallback = buildSystemThemeUpdate(
        mergedState,
        this.initialPreferences,
        'default',
      );
      if (fallback)
        mergedState = {
          ...mergedState,
          ...fallback,
          app: { ...mergedState.app, ...fallback.app },
        };
    }
    if (
      mergedState.theme.systemSnapshots &&
      Object.hasOwn(mergedState.theme.systemSnapshots, 'clear-blue')
    ) {
      mergedState.theme.systemSnapshots = {
        ...mergedState.theme.systemSnapshots,
      };
      Reflect.deleteProperty(mergedState.theme.systemSnapshots, 'clear-blue');
    }
    Reflect.deleteProperty(mergedState.theme, 'jadeVersion');
    synchronizeSurfaceGradients(
      mergedState,
      completePreferences ? {} : updates,
    );
    mergedState.theme.antBodyMin = normalizeAntBodyMin(
      mergedState.theme.antBodyMin,
    );
    const { theme } = mergedState;
    theme.remGrowthPercent = normalizeRemGrowth(theme.remGrowthPercent);
    theme.remMaxPx = normalizeRemMax(theme.remMaxPx);
    // 主题切换后可能立即刷新。涉及 Galaxy 或移除主题回退时同步写入。
    const previous = this.state.theme?.systemPreset;
    const persistSwitch =
      this.isInitialized &&
      previous !== theme.systemPreset &&
      (isGalaxyPreset(previous) ||
        isGalaxyPreset(theme.systemPreset) ||
        String(previous) === 'clear-blue');
    Object.assign(this.state, mergedState);

    // 根据更新的值执行更新
    this.handleUpdates(migrateLayout ? mergedState : updates);

    // 保存到缓存
    if (persistSwitch) {
      this.saveToCache(this.state);
    } else {
      this.debouncedSave(this.state);
    }
  };

  /**
   * 处理更新
   * @param updates - 更新的偏好设置
   */
  private handleUpdates(updates: DeepPartial<Preferences>) {
    const { theme, app, footer, sidebar, navigation, tabbar } = updates;

    if (
      (theme &&
        (Object.keys(theme).length > 0 || Reflect.has(theme, 'fontSize'))) ||
      (sidebar && Reflect.has(sidebar, 'animationDuration')) ||
      (navigation &&
        Object.keys(navigation).some(
          (key) => key === 'visualStyle' || key.startsWith('gradient'),
        )) ||
      (tabbar &&
        [
          'backgroundColor',
          'backgroundColorCustom',
          'backgroundTransparency',
        ].some((key) => Reflect.has(tabbar, key))) ||
      (footer && Object.keys(footer).length > 0)
    ) {
      updateCSSVariables(this.state);
    }

    if (
      app &&
      (Reflect.has(app, 'colorGrayMode') || Reflect.has(app, 'colorWeakMode'))
    ) {
      this.updateColorMode(this.state);
    }
  }

  /**
   * 初始化平台标识
   */
  private initPlatform() {
    document.documentElement.dataset.platform = isMacOs() ? 'macOs' : 'window';
  }

  /**
   * 从缓存加载偏好设置
   * @returns 缓存的偏好设置，如果不存在则返回 null
   */
  private loadFromCache(): null | Preferences {
    return this.cache.getItem<Preferences>(STORAGE_KEYS.MAIN);
  }

  /**
   * 保存偏好设置到缓存
   * @param preference - 要保存的偏好设置
   */
  private saveToCache(preference: Preferences) {
    this.cache.setItem(STORAGE_KEYS.MAIN, preference);
    this.cache.setItem(STORAGE_KEYS.LOCALE, preference.app.locale);
    this.cache.setItem(STORAGE_KEYS.THEME, preference.theme.mode);
  }

  /**
   * 监听状态和系统偏好设置的变化
   */
  private setupWatcher() {
    if (this.isInitialized) {
      return;
    }

    // 监听断点，判断是否移动端
    const breakpoints = useBreakpoints(breakpointsTailwind);
    const isMobile = breakpoints.smaller('md');

    watch(
      () => isMobile.value,
      (val) => {
        this.updatePreferences({
          app: { isMobile: val },
        });
      },
      { immediate: true },
    );

    // 监听系统主题偏好设置变化
    window
      .matchMedia('(prefers-color-scheme: dark)')
      .addEventListener('change', ({ matches: isDark }) => {
        // 仅在自动模式下跟随系统主题
        if (this.state.theme.mode === 'auto') {
          // 先应用实际的主题
          this.updatePreferences({
            theme: { mode: isDark ? 'dark' : 'light' },
          });
          // 再恢复为 auto 模式，保持跟随系统的状态
          this.updatePreferences({
            theme: { mode: 'auto' },
          });
        }
      });
  }

  /**
   * 更新页面颜色模式（灰色、色弱）
   * @param preference - 偏好设置
   */
  private updateColorMode(preference: Preferences) {
    const { colorGrayMode, colorWeakMode } = preference.app;
    const dom = document.documentElement;

    dom.classList.toggle('invert-mode', colorWeakMode);
    dom.classList.toggle('grayscale-mode', colorGrayMode);
  }
}

const preferencesManager = new PreferenceManager();

export { PreferenceManager, preferencesManager };
