import { describe, expect, it } from 'vitest';
import {
  diffDisplaySettings,
  mergeDisplaySettings,
} from '../page-display-inheritance';
import type { CrudPageDisplayConfig } from '../types';

function config(headers: Array<Record<string, any>>, extra: Record<string, any> = {}) {
  return {
    version: 1,
    query: { fields: [], ...(extra.query ?? {}) },
    list: { headers, ...(extra.list ?? {}) },
  } as unknown as CrudPageDisplayConfig;
}

describe('展示设置继承和增量覆盖', () => {
  it('子页面只覆盖指定列，其余系统级设置继续继承', () => {
    const base = config([
      { key: 'name', hidden: false, width: 200 },
      { key: 'status', hidden: false, width: 120 },
      { key: 'owner', hidden: false, width: 160 },
    ], { query: { autoSearch: true } });
    const override = {
      list: { headers: [{ key: 'name', hidden: true }] },
      query: { autoSearch: false },
    } as unknown as Partial<CrudPageDisplayConfig>;
    const effective = mergeDisplaySettings(base, override);
    expect(effective.list?.headers).toEqual([
      { key: 'name', hidden: true, width: 200 },
      { key: 'status', hidden: false, width: 120 },
      { key: 'owner', hidden: false, width: 160 },
    ]);
    expect(effective.query?.autoSearch).toBe(false);
  });

  it('系统级未被子页面覆盖的调整继续生效，已覆盖项保持子页面值', () => {
    const base = config([
      { key: 'name', hidden: false, width: 200 },
      { key: 'status', hidden: false, width: 120 },
    ]);
    const child = mergeDisplaySettings(base, {
      list: { headers: [{ key: 'name', hidden: true }] },
    } as any);
    const updatedBase = config([
      { key: 'name', hidden: false, width: 320 },
      { key: 'status', hidden: true, width: 120 },
    ]);
    const next = mergeDisplaySettings(updatedBase, {
      list: { headers: [{ key: 'name', hidden: true }] },
    } as any);
    expect(child.list?.headers).toEqual([
      { key: 'name', hidden: true, width: 200 },
      { key: 'status', hidden: false, width: 120 },
    ]);
    expect(next.list?.headers).toEqual([
      { key: 'name', hidden: true, width: 320 },
      { key: 'status', hidden: true, width: 120 },
    ]);
  });

  it('比较系统级基准后只保存差异或新增项，不写相同项', () => {
    const base = config([
      { key: 'name', hidden: false, width: 200 },
      { key: 'status', hidden: false, width: 120 },
    ], { query: { autoSearch: true } });
    const current = config([
      { key: 'name', hidden: true, width: 200 },
      { key: 'status', hidden: false, width: 120 },
      { key: 'newColumn', hidden: false, width: 100 },
    ], { query: { autoSearch: true } });
    const diff = diffDisplaySettings(base, current);
    expect(diff).toEqual({
      list: { headers: [
        { key: 'name', hidden: true },
        { key: 'newColumn', hidden: false, width: 100 },
      ] },
    });
    expect(mergeDisplaySettings(base, diff).list?.headers).toHaveLength(3);
    expect(mergeDisplaySettings(base, diff).list?.headers?.[0]).toMatchObject({ key: 'name', hidden: true });
    expect(mergeDisplaySettings(base, diff).query?.autoSearch).toBe(true);
  });
});
