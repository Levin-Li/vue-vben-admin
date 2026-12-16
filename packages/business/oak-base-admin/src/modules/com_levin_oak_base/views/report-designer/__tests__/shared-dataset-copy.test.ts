import { describe, expect, it } from 'vitest';
import { canCopyScopeConditions, cloneReportDatasetDefinition, copySharedDataset, referenceSharedDataset } from '../shared-dataset-copy';
import type { ReportDataset } from '../../../api/report-definition-management-service';
import { addComponent, newReportDesign, validateReportDesign } from '../../report-center/report-design';

describe('共享数据集复制', () => {
  it('分配不冲突的报表内标识并深复制定义', () => {
    const source: ReportDataset = { id: 'shared', root: 'user', relations: [], filters: [], fields: [{ source: 'user', name: 'name', aggregation: 'NONE' }] };
    const copy = copySharedDataset(source, [{ ...source, id: 'dataset1' }]);
    expect(copy.id).toBe('dataset2');
    copy.fields[0]!.name = 'other';
    expect(source.fields[0]!.name).toBe('name');
  });
  it('报表达到上限时拒绝复制', () => {
    const source: ReportDataset = { id: 'shared', root: 'user', relations: [], filters: [], fields: [], parameterBindings: { source: 'oldPageParameter' } };
    expect(() => copySharedDataset(source, Array(32).fill(source))).toThrow('32');
  });
  it('引用保留共享标识与版本，复制为本地时清除关联', () => {
    const source: ReportDataset = { id: 'shared', root: 'user', relations: [], filters: [], fields: [], parameterBindings: { source: 'oldPageParameter' } };
    const reference = referenceSharedDataset(source, [], 'shared-id', 3);
    expect(reference).toMatchObject({ id: 'dataset1', sharedDatasetId: 'shared-id', sharedDatasetVersion: 3 });
    expect(reference.parameterBindings).toBeUndefined();
    const copy = copySharedDataset(reference, [reference]);
    expect(copy.id).toBe('dataset2');
    expect(copy.sharedDatasetId).toBeUndefined();
    expect(copy.sharedDatasetVersion).toBeUndefined();
    expect(() => referenceSharedDataset(source, [], 'shared-id', 0)).toThrow();
  });
  it('复制关闭范围条件的共享配置需要对应权限', () => {
    const source: ReportDataset = { id: 'shared', root: 'user', relations: [], filters: [], fields: [],
      scopeConditions: [{ source: 'user', kind: 'TENANT', enabled: false }, { source: 'user', kind: 'ORGANIZATION', enabled: false }] };
    expect(canCopyScopeConditions(source, { sources: [], relations: [] })).toBe(false);
    expect(canCopyScopeConditions(source, { sources: [], relations: [], scopeConditionPermissions: { canDisableTenant: true, canDisableOrganization: false } })).toBe(false);
    expect(canCopyScopeConditions(source, { sources: [], relations: [], scopeConditionPermissions: { canDisableTenant: true, canDisableOrganization: true } })).toBe(true);
    expect(copySharedDataset(source, []).scopeConditions).toEqual(source.scopeConditions);
  });
  it('兼容实体返回的嵌套 null，同时保留 false、0 和空数组', () => {
    const value = { id: 'shared', root: 'users', title: null, limit: 0, relations: [], filters: [],
      fields: [{ source: 'users', name: 'name', aggregation: 'NONE', unit: null, title: null }],
      scopeConditions: [{ source: 'users', kind: 'TENANT', enabled: false }] } as unknown as ReportDataset;
    const cloned = cloneReportDatasetDefinition(value);
    expect(cloned).not.toHaveProperty('title');
    expect(cloned.fields[0]).not.toHaveProperty('unit');
    expect(cloned.fields[0]).not.toHaveProperty('title');
    expect(cloned.limit).toBe(0);
    expect(cloned.relations).toEqual([]);
    expect(cloned.scopeConditions?.[0]?.enabled).toBe(false);
  });
  it('共享接口真实 null 形态复制后可通过报表设计校验', () => {
    const input = { id: 'shared', root: 'users', title: null, limit: null, relations: [], filters: [], leftRelations: null,
      fields: [{ source: 'users', name: 'name', aggregation: 'NONE', fieldId: 'field1', title: null, unit: null, grain: null }] } as unknown as ReportDataset;
    const design = newReportDesign('测试');
    const copied = referenceSharedDataset(input, [], 'shared', 1); design.datasets.push(copied); addComponent(design, copied.id);
    const errors = validateReportDesign(design, { relations: [], sources: [{ id: 'users', title: '用户', fields: [{ id: 'name', title: '名称', type: 'STRING' }] }] });
    expect(errors).toEqual([]);
  });
});
