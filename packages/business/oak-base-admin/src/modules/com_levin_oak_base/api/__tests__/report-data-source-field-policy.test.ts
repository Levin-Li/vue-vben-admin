import type { DataAttrStaticContract } from '@levin/admin-framework';

import { describe, expect, it } from 'vitest';
import {
  clearDataAttrPolicies,
  fieldAllowed,
  initializeDataAttrFieldGrants,
  loadDataAttrPolicy,
  registerDataAttrStaticContract,
} from '@levin/admin-framework';

import contractJson from '../report-data-attr-contract.json?raw';

const contract = JSON.parse(contractJson) as DataAttrStaticContract;

describe('数据源连接配置静态字段契约', () => {
  it('无连接配置字段组时仍可获得删除候选和乐观版本', async () => {
    clearDataAttrPolicies();
    registerDataAttrStaticContract(contract);
    initializeDataAttrFieldGrants({ version: 1, allowed: [] });
    try {
      const policy = await loadDataAttrPolicy('GET', '/com.levin.oak.base/V1/api/ReportDataSource/list');
      expect(fieldAllowed(policy, 'output', 'host')).toBe(false);
      for (const field of ['id', 'optimisticLock', 'systemDefault', 'deleteCandidate']) {
        expect(fieldAllowed(policy, 'output', field)).toBe(true);
      }
    } finally { clearDataAttrPolicies(); }
  });

  it('按接口动作和字段组显示字段，撤权后立即拒绝', async () => {
    clearDataAttrPolicies();
    registerDataAttrStaticContract(contract);
    const base = '/com.levin.oak.base/V1/api/ReportDataSource/';
    const create = contract.policies.find((item) => item.pathPatterns.includes(`${base}create`))!;
    const list = contract.policies.find((item) => item.pathPatterns.includes(`${base}list`))!;
    const update = contract.policies.find((item) => item.pathPatterns.includes(`${base}update`))!;
    const group = create.groups.find((item) => item.name === '连接配置')!;
    initializeDataAttrFieldGrants({ version: 1, allowed: [] });
    for (const name of ['databaseType', 'host', 'port', 'databaseName', 'schemaName', 'username', 'password', 'connectionProperties', 'maxPoolSize'])
      expect(fieldAllowed(await loadDataAttrPolicy('POST', `${base}create`), 'input', name)).toBe(false);
    for (const name of ['databaseType', 'host', 'port', 'databaseName', 'schemaName', 'username', 'passwordConfigured', 'connectionProperties', 'maxPoolSize'])
      expect(fieldAllowed(await loadDataAttrPolicy('GET', `${base}list`), 'output', name)).toBe(false);
    expect(fieldAllowed(await loadDataAttrPolicy('GET', `${base}list`), 'output', 'name')).toBe(true);
    initializeDataAttrFieldGrants({ version: 1, allowed: [{ operation: create.operation!, groupKeys: [group.id] }] });
    expect(fieldAllowed(await loadDataAttrPolicy('POST', `${base}create`), 'input', 'host')).toBe(true);
    expect(fieldAllowed(await loadDataAttrPolicy('GET', `${base}list`), 'output', 'host')).toBe(false);
    initializeDataAttrFieldGrants({ version: 1, allowed: [{ operation: list.operation!, groupKeys: [group.id] }] });
    expect(fieldAllowed(await loadDataAttrPolicy('POST', `${base}create`), 'input', 'host')).toBe(false);
    expect(fieldAllowed(await loadDataAttrPolicy('GET', `${base}list`), 'output', 'host')).toBe(true);
    initializeDataAttrFieldGrants({ version: 1, allowed: [{ operation: update.operation!, groupKeys: [group.id] }] });
    expect(fieldAllowed(await loadDataAttrPolicy('POST', `${base}update`), 'input', 'host')).toBe(true);
    expect(fieldAllowed(await loadDataAttrPolicy('GET', `${base}list`), 'output', 'host')).toBe(false);
    clearDataAttrPolicies();
  });
});
