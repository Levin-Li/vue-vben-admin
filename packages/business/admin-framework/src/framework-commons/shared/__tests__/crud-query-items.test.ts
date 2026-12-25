import { describe, expect, it } from 'vitest';

import { allQueryLabel, queryOptions, querySelection, buildCrudQueryItems, normalizeCrudBetweenParams, serializeCrudBetweenRange } from '../crud-query-items';

describe('标准 CRUD 时间范围查询项', () => {
  it('将 After/Before 后缀的日期时间字段合并为一个范围', () => {
    expect(
      buildCrudQueryItems([
        {
          key: 'expiresAfter',
          label: '到期时间起',
          type: 'datetime',
          search: true,
        },
        {
          key: 'expiresBefore',
          label: '到期时间止',
          type: 'datetime',
          search: true,
        },
      ]),
    ).toEqual([
      {
        kind: 'range',
        key: 'expiresAfter__expiresBefore',
        label: '到期时间',
        format: 'datetime',
        startKey: 'expiresAfter',
        endKey: 'expiresBefore',
      },
    ]);
  });

  it('保留既有前缀范围，并让单个时间字段保持独立', () => {
    const fields = [
      { key: 'gteJoinDate', label: '加入时间开始', type: 'datetime' as const },
      { key: 'lteJoinDate', label: '加入时间结束', type: 'datetime' as const },
      { key: 'createdAt', label: '创建时间', type: 'datetime' as const },
    ];
    expect(buildCrudQueryItems(fields)).toEqual([
      {
        kind: 'range',
        key: 'gteJoinDate__lteJoinDate',
        label: '加入时间',
        format: 'datetime',
        startKey: 'gteJoinDate',
        endKey: 'lteJoinDate',
      },
      { kind: 'field', key: 'createdAt', field: fields[2] },
    ]);
  });

  it('显式配置范围参数时保留单个控件并序列化开放端点', () => {
    const items = buildCrudQueryItems([
      { key: 'gteCreateTime', label: '创建时间起', type: 'datetime', rangeQueryKey: 'betweenCreateTime' },
      { key: 'lteCreateTime', label: '创建时间止', type: 'datetime', rangeQueryKey: 'betweenCreateTime' },
    ]);
    expect(items).toEqual([expect.objectContaining({ kind: 'range', queryKey: 'betweenCreateTime' })]);
    expect(serializeCrudBetweenRange(['2026-11-01T08:15:00', '2026-12-05T18:30:00']))
      .toBe('2026-11-01T08:15:00,2026-12-05T18:30:00');
    expect(serializeCrudBetweenRange([null, '2026-12-05T18:30:00'])).toBe(',2026-12-05T18:30:00');
    expect(serializeCrudBetweenRange([null, null])).toBeUndefined();
  });

  it('拆开的范围端点仍使用控制器范围参数，拒绝与已有范围混用', () => {
    const fields = [
      { key: 'gteCreateTime', label: '创建时间起', type: 'datetime' as const, rangeQueryKey: 'betweenCreateTime' },
      { key: 'lteCreateTime', label: '创建时间止', type: 'datetime' as const, rangeQueryKey: 'betweenCreateTime' },
    ];
    const params: Record<string, unknown> = { gteCreateTime: '2030-01-01T00:00:00' };
    normalizeCrudBetweenParams(params, fields);
    expect(params).toEqual({ betweenCreateTime: '2030-01-01T00:00:00,' });
    expect(() => normalizeCrudBetweenParams({ ...params, lteCreateTime: '2030-12-31T23:59:59' }, fields)).toThrow();
  });
});

describe('公共查询的全部选项', () => {
  it('首项仅用于清除筛选，不修改共享选项或误清零值', () => {
    const options = [{ label: '零', value: 0 }, { label: '全部', value: '' }];
    expect(queryOptions('状态', options, true)).toEqual([
      { label: '全部状态', value: '' },
      options[0],
    ]);
    expect(options).toHaveLength(2);
    for (const value of ['', [0, ''], ['']]) {
      expect(querySelection(value)).toBeUndefined();
    }
    for (const value of [0, false, 'false', [0], ['110000', '110100']]) {
      expect(querySelection(value)).toEqual(value);
    }
  });
});

it('布尔筛选仅占位使用字段名，否仍是有效值', () => {
  const options = [{ label: '是', value: 'true' }, { label: '否', value: 'false' }];
  for (const field of [
    { key: 'editable', label: '是否可编辑', type: 'switch' },
    { key: 'shared', label: '共享', type: 'select', valueType: 'boolean' },
  ] as const) {
    expect(allQueryLabel(field)).toBe(field.label);
    expect(queryOptions(field, [{ label: '不限', value: '' }, ...options])).toEqual(options);
  }
  expect(querySelection('false')).toBe('false');
  expect(querySelection('')).toBeUndefined();
  expect(allQueryLabel({ key: 'tenantId', label: '归属租户', type: 'select' })).toBe('全部租户');
});

it('空租户筛选可以标明实际数据范围，不改变空值语义', () => {
  const field = { key: 'tenantId', label: '所属租户', type: 'select' as const, emptyQueryLabel: '平台公共' };
  expect(allQueryLabel(field)).toBe('平台公共');
  expect(queryOptions(field, [])).toEqual([{ label: '平台公共', value: '' }]);
});

it('默认不添加全部，显式标题优先总开关，包括布尔字段', () => {
  const options = [{ label: '启用', value: 1 }];
  expect(queryOptions('状态', options)).toEqual(options);
  const field = { key: 'enabled', label: '启用', type: 'switch' as const, emptyQueryLabel: '任意状态' };
  for (const enabled of [false, true]) expect(queryOptions(field, options, enabled)[0]).toEqual({ label: '任意状态', value: '' });
  expect(queryOptions({ ...field, emptyQueryLabel: ' ' }, options, false)).toEqual(options);
});
