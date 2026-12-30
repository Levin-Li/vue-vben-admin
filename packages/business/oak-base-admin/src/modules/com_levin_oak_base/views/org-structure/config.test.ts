import { describe, expect, it } from 'vitest';

import { orgPageCrudConfig } from '../org/config';
import { createStructureCrudConfig } from './config';

describe('组织机构录入与列', () => {
  it('简版新增和编辑共享布局，保留层级和负责人，移除成员统计列', () => {
    const config = createStructureCrudConfig();
    const fields = config.fields.map((field) => field.key);
    expect(fields).not.toContain('directMembers');
    const columns = config.fields.filter((field) => field.table);
    expect(config.sortFieldPrefix).toBeUndefined();
    for (const [key, label] of [['enable', '是否启用'], ['editable', '是否可编辑']]) {
      const column = columns.find(field => field.key === key);
      expect(column).toMatchObject({ label, search: true });
      expect(column?.width).toBeGreaterThanOrEqual(130);
    }
    const start = columns.findIndex((field) => field.key === 'name');
    expect(columns.slice(start, start + 4).map((field) => field.key)).toEqual([
      'name', 'type', 'category', 'parent.name',
    ]);
    for (const key of ['type', 'category']) {
      const original = orgPageCrudConfig.fields.find((field) => field.key === key);
      expect(columns.find((field) => field.key === key)?.loadOptions).toBe(original?.loadOptions);
    }
    expect(fields).toEqual(expect.arrayContaining(['structureDepth', 'responsibleUserId', 'level', 'code']));
    expect(config.singlePageForm).toEqual({
      columns: 2,
      fields: ['tenantId', 'name', 'parentId', 'type', 'category', 'responsibleUserId', 'remark'],
      lockPreparedFields: ['tenantId', 'parentId'],
    });
    expect(config.fields.find((field) => field.key === 'remark')?.fullRow).toBe(true);
    expect(config.defaultFormValues?.type).toBe('Department');
    expect(orgPageCrudConfig.singlePageForm).toBeUndefined();
    expect(orgPageCrudConfig.title).toBe('组织管理');
  });

  it('查询、表单和列表使用相同的组织称谓', () => {
    for (const config of [orgPageCrudConfig, createStructureCrudConfig()]) {
      const labels = Object.fromEntries(config.fields.map((field) => [field.key, field.label]));
      expect(labels).toMatchObject({
        name: '组织名称', inCategory: '组织类别', category: '组织类别',
        level: '组织级别', inLevel: '组织级别',
      });
    }
  });
});
