<script lang="ts" setup>
import { computed } from 'vue';
import { useRoute } from 'vue-router';

import { useAntdDesignTokens } from '@vben/runtime/hooks';
import { useAccessStore } from '@vben/runtime/stores';

import { useEffectiveRootFontSize } from '@vben-core/foundation/composables';
import { preferences, usePreferences } from '@vben-core/foundation/preferences';

import { antdLocale } from '@levin/admin-framework/framework-commons/app/locales';
import { App, ConfigProvider, theme } from 'ant-design-vue';

import { antControlTheme } from '../shared/ant-control-theme';
import DraggableFloatingPanelHost from '../shared/draggable-floating-panel-host.vue';
import { shouldShowDraggableFloatingPanelHost } from './floating-panel-visibility';

defineOptions({ name: 'App' });

const { isDark } = usePreferences();
const { tokens } = useAntdDesignTokens();
const accessStore = useAccessStore();
const route = useRoute();

const effectiveFontSize = useEffectiveRootFontSize();
const tokenTheme = computed(() => {
  const controls = antControlTheme(
    effectiveFontSize.value,
    preferences.theme.antBodyMin,
    preferences.app.compact,
  );
  return {
    ...controls,
    algorithm: isDark.value
      ? [controls.algorithm, theme.darkAlgorithm]
      : [controls.algorithm],
    token: { ...tokens, ...controls.token },
  };
});

const showDraggableFloatingPanelHost = computed(() =>
  shouldShowDraggableFloatingPanelHost(accessStore.accessToken, route.path),
);
</script>

<template>
  <ConfigProvider
    :locale="antdLocale"
    :space="{ size: effectiveFontSize / 2 }"
    :theme="tokenTheme"
  >
    <App>
      <RouterView />
      <DraggableFloatingPanelHost v-if="showDraggableFloatingPanelHost" />
    </App>
  </ConfigProvider>
</template>
