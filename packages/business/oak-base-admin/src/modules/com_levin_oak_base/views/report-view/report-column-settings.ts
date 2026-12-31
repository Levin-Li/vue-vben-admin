import { computed, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import {
  buildTableColumnPreference,
  getTableColumnPreferenceStorageKey,
  readTableColumnPreference,
} from '@levin/admin-framework/framework-commons/shared/crud-table-column-preference';
import { moveColumn } from '@levin/admin-framework/framework-commons/shared/crud-list-presentation';

export interface ReportColumnItem {
  key: string;
  label: string;
  index: number;
  checked: boolean;
}

// 只在当前授权列中排序，始终用原投影下标读取数据、格式和排序字段。
export function useReportColumns(source: () => {
  scope?: string;
  id: string;
  labels: string[];
  ids?: string[] | null;
}) {
  const original = computed(() => {
    const { labels, ids } = source();
    return labels.map((label, index) => ({
      key: ids?.[index] ? 'id:' + ids[index] : JSON.stringify([index, label]),
      label, index, checked: true,
    }));
  });
  const storage = computed(() => {
    const { scope, id } = source();
    return scope ? getTableColumnPreferenceStorageKey('report:' + scope, id) : '';
  });
  const items = ref<ReportColumnItem[]>([]);
  const open = ref(false);
  const all = computed(() => items.value.every(item => item.checked));
  const visible = computed(() => items.value.filter(item => item.checked));
  const changed = computed(() => !all.value || items.value.some((item,i) => item.index !== i));

  watch([storage, () => JSON.stringify(original.value)], () => {
    open.value = false;
    const current = original.value;
    items.value = current;
    if (!storage.value || !current.length) return;
    try {
      const available = new Map(current.map(item => [item.key, item]));
      const { hiddenKeys, orderedKeys } = readTableColumnPreference(localStorage.getItem(storage.value), available.keys());
      const order = new Set([...orderedKeys, ...available.keys()]);
      const restored = [...order].map(key => ({ ...available.get(key)!, checked: !hiddenKeys.includes(key) }));
      if (restored.some(item => item.checked)) items.value = restored;
    } catch { /* 浏览器禁用存储时保留当前页操作。 */ }
  }, { immediate:true, flush:'sync' });

  function commit(next: ReportColumnItem[]) {
    if (!next.some(item => item.checked)) {
      message.warning('至少保留一列');
      return;
    }
    items.value = next;
    if (!storage.value) return;
    try {
      if (!changed.value) localStorage.removeItem(storage.value);
      else localStorage.setItem(storage.value, JSON.stringify(buildTableColumnPreference(
        next.filter(item => !item.checked).map(item => item.key), next.map(item => item.key),
      )));
    } catch { message.warning('浏览器无法保存列设置，本次调整仅在当前页面生效'); }
  }
  function move(from:string, to:string) {
    const byKey = new Map(items.value.map(item => [item.key,item]));
    commit(moveColumn([...byKey.keys()],from,to).map(key => byKey.get(key)!));
  }
  function shift(index:number, step:number) {
    const from=items.value[index], to=items.value[index+step];
    if (from && to) move(from.key,to.key);
  }
  function toggle(key:string,checked:boolean) {
    commit(items.value.map(item => item.key===key ? {...item,checked} : item));
  }
  return { items, visible, open, all, changed, move, shift, toggle,
    reset: () => commit(original.value),
    showAll: () => commit(items.value.map(item => ({...item,checked:true}))),
  };
}
