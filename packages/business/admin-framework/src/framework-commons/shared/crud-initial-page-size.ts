import { effectScope, watch } from 'vue';

const sizes = [10, 15, 20, 25, 30, 40, 50, 100];
export const CRUD_PAGE_SIZES = sizes.map(String);

// 只接受空间和标准行高；不会产生额外的自定义分页档位。
export function initialPageSize(
  available: number,
  rowHeight: number,
  fallback = 10,
) {
  if (![available, rowHeight].every((n) => Number.isFinite(n) && n > 0)) {
    return sizes.includes(fallback) ? fallback : 10;
  }
  const capacity = Math.floor(available / rowHeight);
  return sizes.findLast((size) => size <= capacity) ?? 10;
}

type TabStore = { getTabByKey?: (key: string) => unknown };
const sizesByStore = new WeakMap<TabStore, Map<string, Map<string, number>>>();

// 标签关闭时立即回收。即使页面不启用 KeepAlive，也不把条数写进可持久化的标签状态。
export function tabPageSizes(store: TabStore, key: string) {
  if (!key || !store.getTabByKey?.(key)) return new Map<string, number>();
  const tabs =
    sizesByStore.get(store) ?? new Map<string, Map<string, number>>();
  const existing = tabs.get(key);
  if (existing) return existing;
  sizesByStore.set(store, tabs);
  const sizes = new Map<string, number>();
  tabs.set(key, sizes);
  const lifetime = effectScope(true);
  lifetime.run(() =>
    watch(
      () => Boolean(store.getTabByKey?.(key)),
      (open) => {
        if (!open) {
          tabs.delete(key);
          lifetime.stop();
        }
      },
      { flush: 'sync' },
    ),
  );
  return sizes;
}
