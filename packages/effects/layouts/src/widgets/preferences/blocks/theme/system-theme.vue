<script setup lang="ts">
import { computed } from 'vue';
import {
  buildSystemThemeResetUpdate,
  buildSystemThemeUpdate,
  captureSystemTheme,
  createSystemThemePreset,
  isSystemThemePreset,
  preferences,
  preferencesManager,
  updatePreferences,
} from '@vben-core/foundation/preferences';

import ToggleItem from '../toggle-item.vue';

// 系统主题应用的是颜色、布局和交互的一组实际配置。
const systemTheme = computed({
  get: () => preferences.theme.systemPreset || 'default',
  set: (value: string) => {
    if (!isSystemThemePreset(value)) return;
    const update = buildSystemThemeUpdate(
      preferences,
      preferencesManager.getInitialPreferences(),
      value,
    );
    if (update) updatePreferences(update);
  },
});

// 递归排序键后比较，避免对象属性顺序产生误判。
function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, stableValue(item)]),
    );
  return value;
}
const customized = computed(() => {
  const current = captureSystemTheme(preferences);
  const preset = createSystemThemePreset(
    preferencesManager.getInitialPreferences(),
    systemTheme.value,
  );
  // 默认模式不是自定义覆盖，比较时以该主题定义替代临时恢复记录。
  for (const [target, value] of Object.entries(
    current.theme.surfaceGradients ?? {},
  )) {
    if (value?.mode !== 'theme') continue;
    const key = target as keyof NonNullable<
      typeof current.theme.surfaceGradients
    >;
    const defined = preset.theme.surfaceGradients?.[key];
    if (defined) current.theme.surfaceGradients![key] = defined;
    else delete current.theme.surfaceGradients![key];
  }
  // 每种侧栏样式的历史快照只是恢复信息，不是当前展示值。
  delete current.sidebar.styleSnapshots;
  delete preset.sidebar.styleSnapshots;
  return (
    JSON.stringify(stableValue(current)) !== JSON.stringify(stableValue(preset))
  );
});
</script>

<template>
  <ToggleItem
    v-model="systemTheme"
    class="system-theme-selector"
    :items="[
      { label: '默认', value: 'default' },
      { label: '经典', value: 'classic' },
      { label: '云海浅蓝', value: 'cloud-blue' },
      { label: '冰川蓝', value: 'glacier-blue' },
      { label: '晴空橙', value: 'sunny-orange' },
      { label: '暖杏橙', value: 'apricot-orange' },
      { label: '晨光橙', value: 'morning-orange' },
    ]"
  >
    系统主题
    <span v-if="customized" class="system-theme-custom"
      >（自定义
      <button
        type="button"
        @click.stop="
          updatePreferences(
            buildSystemThemeResetUpdate(
              preferences,
              preferencesManager.getInitialPreferences(),
            ),
          )
        "
      >
        恢复默认设置</button
      >）</span
    >
  </ToggleItem>
  <ToggleItem
    v-model="systemTheme"
    class="system-theme-selector galaxy-selector"
    :items="[
      { label: '玻璃拟态', value: 'galaxy-glass' },
      { label: '极光科技', value: 'galaxy-aurora' },
      { label: '轻拟物', value: 'galaxy-soft' },
    ]"
  >
    Galaxy 系统主题
  </ToggleItem>
</template>

<style scoped>
.system-theme-selector {
  flex-wrap: wrap;
  gap: 0.375rem;
}
.system-theme-selector :deep([role='group']) {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  width: 100%;
}
.galaxy-selector :deep([role='group']) {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.system-theme-custom {
  color: hsl(var(--muted-foreground));
  font-size: 0.75rem;
  white-space: nowrap;
}
.system-theme-custom button {
  color: hsl(var(--primary));
  cursor: pointer;
}
.system-theme-custom button:hover {
  text-decoration: underline;
}
</style>
