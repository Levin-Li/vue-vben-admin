import { mount } from '@vue/test-utils';
import ListBeautifyCell from '@levin/admin-framework/framework-commons/shared/list-beautify-cell.vue';
import {
  getListBeautifyColumnType,
  resolveListBeautifyMode,
} from '@levin/admin-framework/framework-commons/shared/list-beautify';
import { describe, expect, it } from 'vitest';

import { rolePageCrudConfig } from '../../role/config';
import { userPageCrudConfig } from '../config';

describe('用户及角色静态选项的标签识别', () => {
  it.each([
    ['用户', 'type', 'dictionary'],
    ['用户', 'level', 'dictionary'],
    ['用户', 'category', 'enum'],
    ['用户', 'state', 'enum'],
    ['用户', 'sex', 'enum'],
    ['用户', 'confidentialLevel', 'enum'],
    ['角色', 'type', 'dictionary'],
  ])('%s %s 保留 %s 来源并遵循列表开关', (page, key, source) => {
    const config = page === '用户' ? userPageCrudConfig : rolePageCrudConfig;
    const field = config.fields.find((item) => item.key === key)!;
    expect(field.loadOptions?.optionSource).toBe(source);
    expect(getListBeautifyColumnType(field)).toBe(source);
    const column = { field, title: field.label };
    expect(resolveListBeautifyMode(column)).toBe('tag');
    expect(resolveListBeautifyMode({ ...column, listDisplay: 'off' })).toBe(
      'none',
    );
  });
});

it.each([
  ['type', 'Traffic', '投流'],
  ['category', 'Staff', '正式员工'],
])('原始 %s 字段在公共单元格中渲染选项标签 %s', (key, value, label) => {
  const field = userPageCrudConfig.fields.find((item) => item.key === key)!;
  const wrapper = mount(ListBeautifyCell, {
    props: { field, title: field.label, value, options: [{ label, value }] },
  });
  expect(wrapper.get('[data-beautify-mode="tag"]').text()).toBe(label);
  wrapper.unmount();
});
