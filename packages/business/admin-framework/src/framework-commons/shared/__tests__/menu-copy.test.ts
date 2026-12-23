import { it, expect } from 'vitest';
import {
  resolveMenuCopy,
  rememberMenuCopy,
  menuCopyChanges,
} from '../menu-copy';
it('页面标题使用菜单标签，描述继承备注，显式空字符串表示隐藏', () => {
  const item = { name: '_clob_V1_User', label: '用户管理', remark: '菜单说明' };
  expect(resolveMenuCopy(item)).toEqual({
    name: '用户管理',
    title: '用户管理',
    description: '菜单说明',
  });
  expect(resolveMenuCopy({ name: '自定义' }).title).toBe('自定义');
  expect(
    resolveMenuCopy({ ...item, pageTitle: '  ', pageDescription: '' }),
  ).toEqual({ name: '用户管理', title: '', description: '' });
  expect(
    resolveMenuCopy({ ...item, pageTitle: null, pageDescription: null })
      .description,
  ).toBe('菜单说明');
  rememberMenuCopy('first', { ...item, pageTitle: '系统用户' });
  rememberMenuCopy('second', item);
  expect(resolveMenuCopy(menuCopyChanges.get('first')!).title).toBe('系统用户');
  expect(resolveMenuCopy(menuCopyChanges.get('second')!).title).toBe(
    '用户管理',
  );
  menuCopyChanges.clear();
});
