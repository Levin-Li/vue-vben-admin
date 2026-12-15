<script lang="ts" setup>
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useEffectiveRootFontSize } from '@vben-core/foundation/composables';

import { useAntdDesignTokens } from '@vben/runtime/hooks';
import { preferences, usePreferences } from '@vben-core/foundation/preferences';
import { useAccessStore } from '@vben/runtime/stores';

import { App, ConfigProvider, theme } from 'ant-design-vue';

import { antdLocale } from '@levin/admin-framework/framework-commons/app/locales';

import { antTypography } from '../shared/ant-typography';
import DraggableFloatingPanelHost from '../shared/draggable-floating-panel-host.vue';
import { shouldShowDraggableFloatingPanelHost } from './floating-panel-visibility';

defineOptions({ name: 'App' });

const { isDark } = usePreferences();
const { tokens } = useAntdDesignTokens();
const accessStore = useAccessStore();
const route = useRoute();

const effectiveFontSize = useEffectiveRootFontSize();
const tokenTheme = computed(() => {
  const typography = antTypography(
    effectiveFontSize.value,
    preferences.theme.antBodyMin,
  );
  const algorithm: (typeof theme.compactAlgorithm)[] = isDark.value
    ? [theme.darkAlgorithm]
    : [theme.defaultAlgorithm];

  // antd 紧凑模式算法
  if (preferences.app.compact) {
    // 紧凑算法会再次缩小正文，保留紧凑控件尺寸和标准正文字号。
    algorithm.push((seed, map) => {
      const compact = theme.compactAlgorithm(seed, map);
      return {
        ...compact,
        fontSize: typography.fontSize,
        lineHeight: map?.lineHeight ?? compact.lineHeight,
      };
    });
  }

  return {
    algorithm,
    token: { ...tokens, ...typography },
  };
});

const showDraggableFloatingPanelHost = computed(() =>
  shouldShowDraggableFloatingPanelHost(accessStore.accessToken, route.path),
);
</script>

<template>
  <ConfigProvider :locale="antdLocale" :theme="tokenTheme">
    <App>
      <RouterView />
      <DraggableFloatingPanelHost v-if="showDraggableFloatingPanelHost" />
    </App>
  </ConfigProvider>
</template>
