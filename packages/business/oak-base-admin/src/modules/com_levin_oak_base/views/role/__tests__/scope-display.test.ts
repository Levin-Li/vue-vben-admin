import { describe, expect, it } from 'vitest';
import { formatScope } from '../scope-display';

describe('role scope display', () => {
  it('renders built-in scopes and organization modes', () => {
    expect(formatScope('tenant', ['_DEFAULT_'])).toBe('用户默认租户');
    expect(formatScope('domain', ['_ALL_'])).toBe('全部领域');
    expect(formatScope('org', ['_ALL_ROOT_|SelfAndAllChild'])).toBe('全部根组织（自身及全部下级）');
  });
  it('uses authorized names and reports unresolved or unknown values', () => {
    expect(formatScope('org', ['o1|Self'], { o1: '采购部' })).toBe('采购部（仅自身）');
    expect(formatScope('tenant', ['secret'])).toBe('未能解析的租户');
    expect(formatScope('org', ['o1|unknown'])).toBe('未能解析的组织（未知匹配方式）');
  });
});
