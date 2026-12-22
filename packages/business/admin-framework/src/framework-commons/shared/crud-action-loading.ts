import type { CrudRowAction } from './types';

import { reactive } from 'vue';

import { resolveCrudActionAfterSuccess } from './crud-action-model';
import { getCrudRowActionDisplayKey } from './crud-page-display';

type Action = Pick<
  CrudRowAction,
  'action' | 'displayKey' | 'label' | 'loading' | 'successAction'
>;

// 未声明类型的 handler 也可能打开编辑器，不能将它一律当成接口操作。
function loadingKey(action: Action, scope: string) {
  if (action.loading === false) return;
  const kind = action.action?.trim().toLowerCase();
  if (kind && !['ajax', 'auto', 'toast'].includes(kind)) return;
  if (
    !['toast', 'reloadDataList'].includes(
      resolveCrudActionAfterSuccess(action.action, action.successAction),
    )
  )
    return;
  if (
    !action.loading &&
    kind !== 'ajax' &&
    action.successAction?.toLowerCase() !== 'toast'
  )
    return;
  const group = typeof action.loading === 'string' && action.loading.trim();
  return JSON.stringify([
    scope,
    group ? 'group' : 'button',
    group || getCrudRowActionDisplayKey(action),
  ]);
}

export function useCrudActionLoading() {
  const pending = reactive(new Map<string, string | null>());

  function state(action: Action, scope: string) {
    const key = loadingKey(action, scope);
    return {
      busy: !!key && pending.has(key),
      active: !!key && pending.get(key) === getCrudRowActionDisplayKey(action),
    };
  }

  async function run(
    action: Action,
    scope: string,
    invoke: () => Promise<void>,
    confirm?: () => Promise<boolean>,
  ) {
    const key = loadingKey(action, scope);
    if (key && pending.has(key)) return;
    // 在首次 await 前占位，确认期间防连击，但不显示请求进度。
    if (key) pending.set(key, null);
    try {
      if (confirm && !(await confirm())) return;
      if (key) pending.set(key, getCrudRowActionDisplayKey(action));
      await invoke();
    } finally {
      if (key) pending.delete(key);
    }
  }

  return { run, state };
}
