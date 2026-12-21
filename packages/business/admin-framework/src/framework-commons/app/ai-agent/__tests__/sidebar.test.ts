import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { describe, expect, it, vi } from 'vitest';

import {
  preferences,
  updatePreferences,
} from '@vben-core/foundation/preferences';

import { useAssistantSidebar } from '../sidebar';

const viewport = vi.hoisted(() => ({ narrow: false }));
vi.mock('@vueuse/core', () => ({
  breakpointsTailwind: { md: 768 },
  useBreakpoints: () => ({ isSmaller: () => viewport.narrow }),
}));
vi.mock('@vben-core/foundation/preferences', async () => {
  const { reactive } = await import('vue');
  const state = reactive({
    app: { isMobile: false },
    sidebar: { collapsed: false },
  });
  return {
    preferences: state,
    updatePreferences: (patch: Partial<typeof state>) =>
      Object.assign(state, patch),
  };
});

describe('嵌入期间的菜单状态', () => {
  it.each([true, false])(
    '跨入移动布局再返回，恢复原收缩状态 %s',
    async (collapsed) => {
      viewport.narrow = false;
      updatePreferences({ sidebar: { collapsed } });
      let dockAssistant!: ReturnType<typeof useAssistantSidebar>['dockAssistant'];
      const view = mount({
        setup() {
          dockAssistant = useAssistantSidebar().dockAssistant;
          return () => null;
        },
      });
      dockAssistant(true);
      expect(preferences.sidebar.collapsed).toBe(true);
      updatePreferences({ sidebar: { collapsed: false } });
      viewport.narrow = true;
      dockAssistant(false);
      updatePreferences({ app: { isMobile: true } });
      await nextTick();
      expect(preferences.sidebar.collapsed).toBe(true);
      viewport.narrow = false;
      updatePreferences({ app: { isMobile: false } });
      await nextTick();
      expect(preferences.sidebar.collapsed).toBe(collapsed);
      view.unmount();
    },
  );
});
