import { nextTick, ref } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { mixedFavoritesEntry, useMixedFavorites } from '../use-mixed-favorites';

describe('双列菜单本地收藏入口', () => {
  it('打开收藏后保留右侧面板，切换普通菜单和页面时恢复导航', async () => {
    const visible = ref(false);
    const path = ref('/home');
    const select = vi.fn();
    const enter = vi.fn();
    const leave = vi.fn();
    const state = useMixedFavorites(
      visible,
      () => path.value,
      select,
      enter,
      leave,
    );
    state.selectMixedMenu(mixedFavoritesEntry);
    expect(state.mixedFavoritesOpen.value).toBe(true);
    expect(state.mixedSidebarExtraVisible.value).toBe(true);
    state.mixedSidebarExtraVisible.value = false;
    state.leaveMixedMenu();
    expect(state.mixedSidebarExtraVisible.value).toBe(true);
    expect(leave).not.toHaveBeenCalled();
    const other = { path: '/work', name: '工作区' };
    state.selectMixedMenu(other);
    expect(state.mixedFavoritesOpen.value).toBe(false);
    expect(select).toHaveBeenCalledWith(other);
    state.selectMixedMenu(mixedFavoritesEntry);
    path.value = '/another';
    await nextTick();
    expect(state.mixedFavoritesOpen.value).toBe(false);
    state.enterMixedMenu(other);
    state.leaveMixedMenu();
    expect(enter).toHaveBeenCalledWith(other);
    expect(leave).toHaveBeenCalledOnce();
  });
});
