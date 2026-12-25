import { describe, expect, it, vi } from 'vitest';

import { fetchEnumOptions, fetchOptions } from '../api';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('../runtime', () => ({ requestClient: { get } }));

describe('枚举选项字段策略路由', () => {
  it('读取唯一的枚举详情路径并缓存候选', async () => {
    const enumName = 'com.levin.oak.base.entities.SupplierPartner$SupplierType';
    get.mockResolvedValueOnce({
      fullName: enumName,
      options: [{ label: '商品供应商', value: 'Goods' }],
    });

    const first = await fetchEnumOptions(
      enumName,
      '/com.levin.oak.base/V1/api',
    );
    const second = await fetchEnumOptions(
      enumName,
      '/com.levin.oak.base/V1/api',
    );

    expect(first).toEqual([{ label: '商品供应商', value: 'Goods' }]);
    expect(second).toEqual(first);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(
      '/com.levin.oak.base/V1/api/enums/com.levin.oak.base.entities.SupplierPartner%24SupplierType',
      { baseURL: '' },
    );
  });
  it('所有枚举入口分离描述，缓存回读保留短名称和原始值', async () => {
    get.mockResolvedValueOnce({ options: [{ label: '法人(企业法人等组织)', value: 'Legal' }] });
    const options = await fetchEnumOptions('EnumDescriptionGlobal', '/enum-test');
    expect(options[0]).toMatchObject({ label: '法人', value: 'Legal', enumDescription: '企业法人等组织', enumFullLabel: '法人(企业法人等组织)' });
    expect(await fetchEnumOptions('EnumDescriptionGlobal', '/enum-test')).toEqual(options);
  });

  it('普通选项中的名称括号保持原样，不作为枚举说明拆分', async () => {
    get.mockResolvedValueOnce([{ id: '123', name: '福建公司（供应伙伴）' }]);
    const options = await fetchOptions('/ordinary-options');
    expect(options[0]).toMatchObject({ label: '福建公司（供应伙伴）', value: '123' });
    expect(options[0]?.enumDescription).toBeUndefined();
  });

});
