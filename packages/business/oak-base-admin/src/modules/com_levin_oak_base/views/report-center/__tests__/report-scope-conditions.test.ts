import { describe, expect, it } from 'vitest';
import { reconcileSavedScopeConditions, syncScopeConditions } from '../report-scope-conditions';
import type { ReportDataset, ReportPageDesign, ReportSourceCatalog } from '../../../api/report-definition-management-service';

describe('数据集默认范围条件', () => {
  it('同步保存结果时不覆盖保存期间修改的条件或来源', () => {
    const original: ReportDataset = { id: 'd', root: 'a', fields: [], filters: [], relations: [], dataSourceId: '__system__' };
    const confirmed = { ...original, dataSourceId: undefined, scopeConditions: [{ source: 'a', kind: 'TENANT' as const, enabled: true }] };
    const page = (dataset: ReportDataset) => ({ datasets: [dataset] }) as unknown as ReportPageDesign;
    const changedCondition = { ...original, scopeConditions: [{ source: 'a', kind: 'TENANT' as const, enabled: false }] };
    reconcileSavedScopeConditions(page(changedCondition), page(original), page(confirmed));
    expect(changedCondition.scopeConditions[0]!.enabled).toBe(false);
    const changedSource = { ...original, root: 'b' };
    reconcileSavedScopeConditions(page(changedSource), page(original), page(confirmed));
    expect(changedSource.scopeConditions).toBeUndefined();
    const unchanged = { ...original };
    reconcileSavedScopeConditions(page(unchanged), page(original), page(confirmed));
    expect(unchanged.scopeConditions).toEqual(confirmed.scopeConditions);
  });
  it('显式系统来源补全本地范围，不把外部关联当作有效本地配置', () => {
    const catalog: ReportSourceCatalog = { sources: [{ id: 'a', title: 'A', fields: [], scopeCapabilities: { tenant: true, organization: true } }], relations: [] };
    const dataset: ReportDataset = { id: 'd', dataSourceId: '__system__', root: 'a', fields: [], filters: [], relations: [] };
    syncScopeConditions(dataset, catalog);
    expect(dataset.scopeConditions).toEqual([{ source: 'a', kind: 'TENANT', enabled: true }, { source: 'a', kind: 'ORGANIZATION', enabled: true }]);
    const invalid: ReportDataset = { ...dataset, scopeConditions: undefined, externalRelations: [{ id: 'bad' } as any] };
    syncScopeConditions(invalid, catalog); expect(invalid.scopeConditions).toBeUndefined();
  });
  it('依据受信目录补全租户组织条件并保留已有管理员选择', () => {
    const dataset: ReportDataset = { id: 'd', root: 'a', fields: [], filters: [], relations: ['join'], scopeConditions: [{ source: 'a', kind: 'TENANT', enabled: false }] };
    const catalog: ReportSourceCatalog = { sources: [
      { id: 'a', title: 'A', fields: [], scopeCapabilities: { tenant: true, organization: true } },
      { id: 'b', title: 'B', fields: [], scopeCapabilities: { tenant: true, organization: false } },
    ], relations: [{ id: 'join', leftSource: 'a', rightSource: 'b', leftField: 'id', rightField: 'id', multipliesLeft: false }] };
    syncScopeConditions(dataset, catalog);
    expect(dataset.scopeConditions).toEqual([{ source: 'a', kind: 'TENANT', enabled: false },
      { source: 'a', kind: 'ORGANIZATION', enabled: true }, { source: 'b', kind: 'TENANT', enabled: true }]);
    dataset.relations = []; syncScopeConditions(dataset, catalog);
    expect(dataset.scopeConditions).toHaveLength(2);
  });
  it('旧目录和外部数据源不猜测权限范围', () => {
    const dataset: ReportDataset = { id: 'd', root: 'a', fields: [], filters: [], relations: [], scopeConditions: [{ source: 'a', kind: 'TENANT', enabled: false }] };
    syncScopeConditions(dataset, { sources: [{ id: 'a', title: 'A', fields: [] }], relations: [] });
    expect(dataset.scopeConditions).toEqual([{ source: 'a', kind: 'TENANT', enabled: false }]);
    dataset.dataSourceId = 'external';
    syncScopeConditions(dataset, { sources: [{ id: 'a', title: 'A', fields: [], scopeCapabilities: { tenant: true, organization: true } }], relations: [] });
    expect(dataset.scopeConditions).toHaveLength(1);
  });
});

it('按后端默认项使用授权范围，保留旧所属组织及关闭选择',()=>{
  const data:ReportDataset={id:'d',root:'a',relations:[],filters:[],fields:[]};
  const catalog:ReportSourceCatalog={sources:[{id:'a',title:'订单',fields:[],scopeCapabilities:{
    tenant:true,organization:true,personal:true,confidential:true,
    defaultKinds:['TENANT','ORG_ACCESS','PERSONAL','CONFIDENTIAL'],
  }}],relations:[]};
  syncScopeConditions(data,catalog);
  expect(data.scopeConditions?.map(c=>c.kind)).toEqual(['TENANT','ORG_ACCESS','PERSONAL','CONFIDENTIAL']);
  data.scopeConditions![1]!.kind='ORGANIZATION';
  data.scopeConditions![2]!.enabled=false;
  syncScopeConditions(data,catalog);
  expect(data.scopeConditions![1]!.kind).toBe('ORGANIZATION');
  expect(data.scopeConditions![2]!.enabled).toBe(false);
});
