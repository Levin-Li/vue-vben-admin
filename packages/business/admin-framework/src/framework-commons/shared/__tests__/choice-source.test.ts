import type { CrudFieldConfig } from '../types';

import { describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';

import {
  fetchDictOptions,
  fetchEnumOptions,
  fetchOptions,
  fetchTreeOptions,
} from '../../api';
import { normalizeCrudChoiceOptions } from '../crud-choice-value';
import { resolveDetailListBeautifyConfig } from '../detail-list-beautify';
import {
  getListBeautifyColumnType,
  isListBeautifyCellEligible,
  resolveListBeautifyMode,
} from '../list-beautify';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../runtime', () => ({ requestClient: { get } }));

// 不提供静态来源，模拟仅安装框架包、没有编译插件的下游字段。
const field: CrudFieldConfig = {
  key: 'stage',
  label: '阶段',
  type: 'select',
  loadOptions: vi.fn(),
};

describe('选项来源跨接口、缓存、列表与详情传递', () => {
  it('自定义枚举过滤和数值转换后保留标签与原始编码，不序列化来源', async () => {
    const raw = { value: 'ZERO', ordinal: 0, label: '起点' };
    get.mockResolvedValueOnce({ options: [raw] });
    const result = await fetchEnumOptions('acme.Project$Stage', '/acme');
    const filtered = result.filter((item) => item.value === 'ZERO');
    const options = reactive(
      normalizeCrudChoiceOptions({ valueType: 'number' }, filtered),
    );
    expect(options[0]?.value).toBe(0);
    expect(getListBeautifyColumnType(field, options)).toBe('enum');
    expect(
      isListBeautifyCellEligible({ field, options, title: '阶段', value: 0 }),
    ).toBe(true);
    expect(
      isListBeautifyCellEligible({
        field,
        options,
        title: '阶段',
        value: 0,
        loading: true,
      }),
    ).toBe(false);
    expect(JSON.stringify(result)).toBe(JSON.stringify([raw]));
    expect(await fetchEnumOptions('acme.Project$Stage', '/acme')).toEqual(
      result,
    );
    expect(getListBeautifyColumnType(field)).toBe('other');
    expect(field.loadOptions?.optionSource).toBeUndefined();
  });

  it('字典 ETag 复用仍能标记多值及详情，列表关闭优先', async () => {
    get
      .mockResolvedValueOnce({
        status: 200,
        headers: { etag: 'v1' },
        data: { itemList: [{ name: '东区', code: 'east' }] },
      })
      .mockResolvedValueOnce({ status: 304 });
    const first = await fetchDictOptions('acme.zone');
    const options = await fetchDictOptions('acme.zone');
    expect(options).toBe(first);
    expect(getListBeautifyColumnType(field, [...options])).toBe('dictionary');
    const config = { title: field.label, field, options, value: ['east'] };
    expect(isListBeautifyCellEligible(config)).toBe(true);
    expect(resolveListBeautifyMode({ ...config, listDisplay: 'off' })).toBe(
      'none',
    );
    const entry = {
      field: { ...field, options },
      key: field.key,
      label: field.label,
      value: 'east',
      kind: 'scalar' as const,
    };
    expect(resolveDetailListBeautifyConfig(entry, field)).toBeUndefined();
    expect(
      resolveDetailListBeautifyConfig(
        entry,
        field,
        undefined,
        undefined,
        false,
        options,
      ),
    ).toBeDefined();
    expect(
      resolveDetailListBeautifyConfig(
        entry,
        field,
        undefined,
        'off',
        false,
        options,
      ),
    ).toBeUndefined();
    expect(resolveDetailListBeautifyConfig(entry, undefined)).toBeUndefined();
    expect(
      resolveDetailListBeautifyConfig(
        { ...entry, field: { ...field, options: [] } },
        field,
      ),
    ).toBeUndefined();
  });

  it('关联选项就算被放入字段 options 也不等同固定选项', async () => {
    get
      .mockResolvedValueOnce([{ id: '1', name: '甲' }])
      .mockResolvedValueOnce([{ id: '2', name: '乙' }]);
    for (const options of [
      await fetchOptions('/User/list'),
      await fetchTreeOptions('/Org/tree'),
    ]) {
      expect(getListBeautifyColumnType({ ...field, options })).toBe('other');
      expect(
        getListBeautifyColumnType(
          field,
          normalizeCrudChoiceOptions({}, options),
        ),
      ).toBe('other');
    }
    expect(
      getListBeautifyColumnType({
        ...field,
        options: [{ label: '甲', value: '1' }],
      }),
    ).toBe('enum');
    expect(
      getListBeautifyColumnType(field, [{ label: '甲', value: '1' }]),
    ).toBe('other');
  });
});
