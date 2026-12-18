import { describe, expect, it } from 'vitest';
import { formatScope, orgScopeSummary } from '../scope-display';

describe('role scope display', () => {
  it('renders built-in scopes and organization modes', () => {
    expect(formatScope('tenant', ['_DEFAULT_'])).toBe('用户默认租户');
    expect(formatScope('domain', ['_ALL_'])).toBe('全部领域');
    expect(formatScope('org', ['_ALL_ROOT_|SelfAndAllChild'])).toBe(
      '全部根组织（自身及全部下级）',
    );
  });
  it('uses authorized names and reports unresolved or unknown values', () => {
    expect(formatScope('org', ['o1|Self'], { o1: '采购部' })).toBe(
      '采购部（仅自身）',
    );
    expect(formatScope('tenant', ['secret'])).toBe('未能解析的租户');
    expect(formatScope('org', ['o1|unknown'])).toBe(
      '未能解析的组织（未知匹配方式）',
    );
  });
});

describe('组织范围列', () => {
  it('单条规则直接展示，允许与禁止同时存在时保留匹配方式', () => {
    expect(
      orgScopeSummary(
        {
          orgScopeList: ['_ALL_ROOT_|SelfAndAllChild'],
          deniedOrgScopeList: null,
        },
        {},
      ),
    ).toMatchObject({
      summary: '允许全部根组织（自身及全部下级）',
      complex: false,
    });
    const detail = orgScopeSummary(
      {
        orgScopeList: ['_DEFAULT_|Self', 'o1|DirectChild'],
        deniedOrgScopeList: ['_NONE_'],
      },
      { o1: '采购部' },
    );
    expect(detail).toMatchObject({
      summary: '允许 2 项，禁止 1 项',
      allowed: ['用户默认组织（仅自身）', '采购部（仅直接下级）'],
      denied: ['无组织'],
      complex: true,
    });
  });

  it('未设置、字段未返回及无法解析的规则不混淆，不暴露 ID 或表达式', () => {
    expect(
      orgScopeSummary({ orgScopeList: [], deniedOrgScopeList: null }, {})
        .summary,
    ).toBe('未设置');
    expect(orgScopeSummary({}, {}).summary).toBe('不可见');
    expect(orgScopeSummary({ orgScopeList: ['_ALL_ROOT_'] }, {}).summary).toBe(
      '允许全部根组织（自身及全部下级）',
    );
    expect(
      orgScopeSummary({ deniedOrgScopeList: ['_NONE_'] }, {}).summary,
    ).toBe('禁止无组织');
    const data = orgScopeSummary(
      { orgScopeList: null, deniedOrgScopeList: ['secret|Groovy#internal'] },
      {},
    );
    expect(data.complex).toBe(true);
    expect(data.denied[0]).toContain('未能解析的组织');
    expect(JSON.stringify(data)).not.toMatch(/secret|internal/);
  });
});
