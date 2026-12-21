import { onBeforeUnmount, ref, watch } from 'vue';

import {
  preferences,
  updatePreferences,
} from '@vben-core/foundation/preferences';
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core';

export function useAssistantSidebar() {
  const assistantDocked = ref(false);
  const viewport = useBreakpoints(breakpointsTailwind);
  let previousCollapse = false;
  let restoreOnDesktop = false;

  function setCollapsed(collapsed: boolean) {
    if (preferences.sidebar.collapsed !== collapsed) {
      updatePreferences({ sidebar: { collapsed } });
    }
  }

  function dockAssistant(enabled: boolean) {
    if (assistantDocked.value === enabled) return;
    if (enabled) previousCollapse = preferences.sidebar.collapsed;
    assistantDocked.value = enabled;
    // resize 事件可能早于布局的媒体查询回调。移动布局会强制收起菜单，
    // 因此跨断点回退时等桌面布局恢复后再还原，避免弹出移动端抽屉。
    restoreOnDesktop = !enabled && viewport.isSmaller('md');
    setCollapsed(enabled || restoreOnDesktop || previousCollapse);
  }

  watch(
    () => preferences.app.isMobile,
    (mobile) => {
      if (!mobile && restoreOnDesktop) {
        restoreOnDesktop = false;
        setCollapsed(previousCollapse);
      }
    },
    { flush: 'post' },
  );
  onBeforeUnmount(() => {
    if (assistantDocked.value || restoreOnDesktop)
      setCollapsed(previousCollapse);
  });
  return { assistantDocked, dockAssistant };
}
