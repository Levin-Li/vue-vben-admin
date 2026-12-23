import type { Ref } from 'vue';
import { computed, onUnmounted, provide, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getTabKey, useTabbarStore, useUserStore } from '@vben/runtime/stores';
import { preferences } from '@vben-core/foundation/preferences';

export interface TabMode {
  visible: Readonly<Ref<boolean>>;
  change: (show: boolean) => void;
}

export function usePageMode() {
  const user = useUserStore();
  const store = useTabbarStore();
  const router = useRouter();
  const route = useRoute();
  const key = computed(() =>
    JSON.stringify([
      'layout-tabbar-v1',
      user.userInfo?.tenantId ?? '',
      user.userInfo?.userId || user.userInfo?.id || '',
    ]),
  );
  const visible = ref(preferences.tabbar.enable);
  const dirty = new Map<symbol, { key: string; changed: () => boolean }>();
  provide('levin:page-draft', (key: string, changed: () => boolean) => {
    const id = Symbol();
    dirty.set(id, { key, changed });
    return () => dirty.delete(id);
  });
  function canDiscard(test: (key: string) => boolean) {
    return (
      ![...dirty.values()].some((d) => test(d.key) && d.changed()) ||
      window.confirm('即将关闭的页面有未保存的修改，确认放弃这些修改吗？')
    );
  }
  function change(show: boolean) {
    if (show === visible.value) return;
    if (!show && !canDiscard((k) => k !== getTabKey(route))) return;
    visible.value = show;
    try {
      localStorage.setItem(key.value, show ? '1' : '0');
    } catch {
      /* 禁用存储时只在当前会话使用 */
    }
  }
  watch(
    key,
    (k) => {
      let saved = null;
      try {
        saved = localStorage.getItem(k);
      } catch {
        /* 跟随原偏好 */
      }
      visible.value =
        saved === '1' || (saved !== '0' && preferences.tabbar.enable);
    },
    { immediate: true, flush: 'sync' },
  );
  watch(
    [visible, () => route.fullPath],
    ([show]) => {
      if (!show && route.matched.length)
        store.retainCurrentTab({
          ...route,
          meta: route.matched.at(-1)?.meta ?? route.meta,
        });
    },
    { immediate: true, flush: 'pre' },
  );
  const remove = router.beforeEach(
    (to, from) =>
      visible.value ||
      getTabKey(to) === getTabKey(from) ||
      canDiscard((k) => k === getTabKey(from)),
  );
  onUnmounted(remove);
  provide('levin:tab-mode', { visible, change } satisfies TabMode);
  provide(
    'levin:single-page',
    computed(() => !visible.value),
  );
  return visible;
}
