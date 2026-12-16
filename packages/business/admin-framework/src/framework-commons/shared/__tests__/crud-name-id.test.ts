import { mount } from '@vue/test-utils';

import { describe, expect, it } from 'vitest';

import { nameIdKey, nameIdValues, withNameIdQuery } from '../crud-name-id';
import CrudNameIdInput from '../crud-name-id-input.vue';

describe('名称或 ID', () => {
  it('混合分隔、去重、前导零和长 ID', () => {
    expect(
      nameIdValues([' 甲，乙,甲  001\t\r\n', '90071992547409931234']),
    ).toEqual(['甲', '乙', '001', '90071992547409931234']);
  });
  it('仅在支持时合并，保留显式设置及无关字段', () => {
    const fields = [
      {
        key: 'name',
        label: '名称',
        search: true,
        defaultHidden: { query: false },
      },
      { key: 'containsName', label: '模糊', search: true },
      { key: 'tenantId', label: '租户', search: true },
    ];
    expect(withNameIdQuery(fields, false)).toBe(fields);
    const result = withNameIdQuery(fields, true);
    expect(result.map((f) => f.defaultHidden?.query)).toEqual([
      undefined,
      false,
      true,
      undefined,
    ]);
    expect(
      withNameIdQuery(
        [...fields, { key: nameIdKey, label: '不显示', search: false }],
        true,
      )[1]?.defaultHidden,
    ).toBeUndefined();
  });
  it('输入法选词不分隔，回车和 Tab 确认，粘贴多列后可删除、清空', async () => {
    const wrapper = mount(CrudNameIdInput, {
      props: {
        'onUpdate:value': (value: string[]) => wrapper.setProps({ value }),
      },
    });
    const input = wrapper.get('input');
    await input.setValue('甲');
    await input.trigger('keydown', { key: 'Enter', isComposing: true });
    expect(wrapper.emitted('update:value')).toBeUndefined();
    await input.trigger('keydown', { key: 'Enter' });
    await input.setValue('乙');
    await input.trigger('keydown', { key: 'Tab' });
    await input.trigger('paste', {
      clipboardData: { getData: () => '甲\t001\n丙' },
    });
    expect(wrapper.props('value')).toEqual(['甲', '乙', '001', '丙']);
    await wrapper.get('[aria-label="移除 乙"]').trigger('click');
    expect(wrapper.props('value')).toEqual(['甲', '001', '丙']);
    await wrapper.get('[aria-label="清空名称或 ID"]').trigger('click');
    expect(wrapper.props('value')).toEqual([]);
  });
});
