import type { Ref } from 'vue';
import type { MenuRecordRaw } from '@vben/runtime/types';

import { computed, ref, watch } from 'vue';

export const mixedFavoritesPath = '__local_favorites__';
export const mixedFavoritesEntry = {
  path: mixedFavoritesPath,
  name: '我的收藏',
  icon: 'lucide:star',
} as MenuRecordRaw;

export function useMixedFavorites(
  sidebarExtraVisible: Ref<boolean>,
  routePath: () => string,
  selectMenu: (menu: MenuRecordRaw) => void | Promise<void>,
  enterMenu: (menu: MenuRecordRaw) => void,
  leaveMenu: () => void,
) {
  const mixedFavoritesOpen = ref(false);
  const mixedSidebarExtraVisible = computed({
    get: () => mixedFavoritesOpen.value || sidebarExtraVisible.value,
    set: (visible: boolean) => {
      if (!mixedFavoritesOpen.value) sidebarExtraVisible.value = visible;
    },
  });
  function selectMixedMenu(menu: MenuRecordRaw) {
    if (menu.path === mixedFavoritesPath) {
      mixedFavoritesOpen.value = true;
      sidebarExtraVisible.value = true;
      return;
    }
    mixedFavoritesOpen.value = false;
    void selectMenu(menu);
  }
  function enterMixedMenu(menu: MenuRecordRaw) {
    if (menu.path === mixedFavoritesPath || mixedFavoritesOpen.value) return;
    enterMenu(menu);
  }
  function leaveMixedMenu() {
    if (!mixedFavoritesOpen.value) leaveMenu();
  }
  watch(routePath, () => {
    mixedFavoritesOpen.value = false;
  });
  return {
    mixedFavoritesOpen,
    mixedSidebarExtraVisible,
    selectMixedMenu,
    enterMixedMenu,
    leaveMixedMenu,
  };
}
