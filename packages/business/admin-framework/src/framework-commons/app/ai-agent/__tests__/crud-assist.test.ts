import { describe, expect, it, vi } from 'vitest';
import {
  convert,
  mergeSchema,
  parseValues,
  publicField,
  rangeValue,
  summary,
} from '../crud/fields';
import { ordinaryResource } from '../crud/approval';
import { pageTools, registerPage } from '../page';

describe('通用 CRUD 字段与操作边界', () => {
  it('只接收当前枚举名称和明确的候选', () => {
    const field = { key: 'color', label: '色彩', type: 'select' as const };
    const options = [{ label: '红色', value: 'R' }];
    expect(convert(field, '红色', options)).toBe('R');
    expect(convert(field, ['红色'], options, true)).toEqual(['R']);
    expect(() => convert(field, 'R', options)).toThrow();
    expect(() => convert(field, '红色', [...options, ...options])).toThrow();
    expect(() =>
      convert(field, '红色', [{ ...options[0]!, disabled: true }]),
    ).toThrow();
    expect(
      convert({ ...field, type: 'area-cascader' }, '省/市', [
        { label: '省', value: 1, children: [{ label: '市', value: 2 }] },
      ]),
    ).toEqual([1, 2]);
  });
  it('数值、日期范围、开关和字段约束', () => {
    const field = { key: 'price', label: '价格', type: 'number' as const };
    expect(convert(field, '10.20')).toBe(10.2);
    expect(() => convert(field, '9007199254740993')).toThrow();
    expect(convert({ ...field, type: 'switch' }, '启用')).toBe(true);
    expect(rangeValue('datetime', '昨天').map((x) => x.slice(-8))).toEqual([
      '00:00:00',
      '23:59:59',
    ]);
    expect(() => rangeValue('date', '2026-02-30')).toThrow();
    expect(() => rangeValue('date', ['2026-07-15', '2026-06-15'])).toThrow();
    expect(() => parseValues({ values: '[]' })).toThrow();
  });
  it('Schema 只合并声明的普通属性并保留其它值', () => {
    const schema = {
      properties: {
        count: { type: 'integer', minimum: 1 },
        password: { type: 'string' },
        fixed: { type: 'string', readOnly: true },
      },
    };
    expect(mergeSchema(schema, { fixed: 'X' }, { count: 3 })).toEqual({
      count: 3,
      fixed: 'X',
    });
    for (const raw of [
      { count: 0 },
      { password: 'x' },
      { unknown: 1 },
      { fixed: 'Y' },
    ])
      expect(() => mergeSchema(schema, {}, raw)).toThrow();
  });
  it('默认阻止主键、凭据、用户信息和高风险页面写入', () => {
    for (const key of [
      'apiKey',
      'accessToken',
      'password',
      'mobile',
      'constructor',
      '__proto__',
    ])
      expect(publicField({ key, label: key })).toBe(false);
    expect(summary({ key: 'id', label: '主键' }, 123)).toBeUndefined();
    expect(summary({ key: 'description', label: '介绍' }, '普通说明')).toBe(
      '普通说明',
    );
    expect(summary({ key: 'regionLabel', label: '地区' }, '华南')).toBe('华南');
    expect(
      summary({ key: 'description', label: '介绍' }, '临时密码'),
    ).toBeUndefined();
    for (const name of [
      'Role',
      'User',
      'Payment',
      'WorkflowDefinition',
      'Tenant',
      'ServicePluginSetting',
    ])
      expect(ordinaryResource(name)).toBe(false);
  });
  it('拒绝重复菜单、隐藏父菜单、缓存页、旧数据和撤销后的操作', async () => {
    const path = '/new/stock';
    const nav = { menus: [{ path, name: '库存' }], path, open: vi.fn() };
    let active = true;
    let version = '1';
    const act = vi.fn(async () => 'ok');
    const clear = registerPage(path, '/Stock', {
      active: () => active,
      revision: () => version,
      context: () => ({}),
      act,
    });
    try {
      expect(
        pageTools(
          () => ({
            ...nav,
            menus: [{ path: '/group', show: false, children: nav.menus }],
          }),
          '查询',
        ),
      ).toBeUndefined();
      const tools = pageTools(() => nav, '打开库存，查询')!;
      expect(tools.commit).toBeUndefined();
      nav.menus.push({ path: '/other', name: '库存' });
      await expect(
        tools.skill.execute!({ action: 'open', target: '库存' }, false),
      ).rejects.toThrow();
      version = '2';
      await expect(
        tools.skill.execute!({ action: 'query' }, false),
      ).rejects.toThrow();
      active = false;
      await expect(
        tools.skill.execute!({ action: 'query' }, false),
      ).rejects.toThrow();
      expect(act).not.toHaveBeenCalled();
    } finally {
      clear();
    }
  });
});
