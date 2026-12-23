import { shallowReactive } from 'vue';

export interface MenuCopy {
  pageTitle?: string | null;
  pageDescription?: string | null;
  label?: string | null;
  remark?: string | null;
  name?: string;
}
export interface MenuCopyEditor {
  permissions: string[];
  read: (
    id: string,
  ) => Promise<
    MenuCopy & { id: string; optimisticLock?: number; editable?: boolean }
  >;
  write: (id: string, copy: MenuCopy, version?: number) => Promise<unknown>;
}

// 同一会话内按菜单 ID 更新，不能按复用的组件名覆盖其他菜单。
export const menuCopyChanges = shallowReactive(new Map<string, MenuCopy>());
export function rememberMenuCopy(id: string, value: MenuCopy) {
  menuCopyChanges.set(id, {
    name: value.name,
    label: value.label,
    remark: value.remark,
    pageTitle: value.pageTitle,
    pageDescription: value.pageDescription,
  });
}

// 未设置时继承原菜单。管理员显式保存空串时隐藏对应行。
export function resolveMenuCopy(item: MenuCopy, fallback = '') {
  const name = item.label?.trim() || item.name?.trim() || fallback;
  return {
    name,
    title: item.pageTitle?.trim() ?? name,
    description: item.pageDescription?.trim() ?? item.remark?.trim() ?? '',
  };
}
