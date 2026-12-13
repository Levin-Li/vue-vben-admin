import { describe, it, expect } from 'vitest';
import {
  candidateFilter,
  actorValues,
  clearRelated,
  validLinks,
} from '../relations';
import type { CandidateRule, Relation } from '../relations';
const rule: CandidateRule = {
  mode: 'AND',
  children: [
    {
      mode: 'OR',
      children: [
        {
          mode: 'MATCH',
          field: 'type',
          source: 'VALUE',
          values: ['供应', '采购'],
        },
        { mode: 'MATCH', field: 'email', source: 'ACTOR', ref: 'email' },
      ],
    },
    { mode: 'MATCH', field: 'orgId', source: 'FIELD', ref: 'department' },
    {
      mode: 'NOT',
      children: [
        { mode: 'MATCH', field: 'status', source: 'VALUE', values: ['停用'] },
      ],
    },
  ],
};
describe('关联数据筛选', () => {
  it('同一条件匹配多个分类，联动和排除始终生效', () => {
    const filter = candidateFilter(
      rule,
      { department: 'a' },
      { email: 'me@example.test' },
    );
    const common = { status: '正常', orgId: 'a' };
    expect(filter.match({ ...common, type: '采购' })).toBe(true);
    expect(filter.match({ ...common, type: '供应', orgId: 'b' })).toBe(false);
    expect(filter.match({ ...common, email: 'me@example.test' })).toBe(true);
    expect(
      filter.match({ ...common, email: 'me@example.test', status: '停用' }),
    ).toBe(false);
    expect(filter.match({ type: '供应', orgId: 'a' })).toBe(false);
  });
  it('上级和变量缺失时不提供候选，不向规则写入个人资料', () => {
    const before = JSON.stringify(rule);
    const actor = actorValues(
      {
        mobile: '123',
        email: 'me@example.test',
        category: '员工',
        type: '内部',
      },
      { type: '部门', category: '销售' },
    );
    expect(actor).toMatchObject({
      telephone: '123',
      orgType: '部门',
      orgCategory: '销售',
      category: '员工',
      type: '内部',
    });
    expect(candidateFilter(rule, {}, actor).missing).toBeTruthy();
    expect(
      candidateFilter(rule, { department: 'a' }, {}).match({
        type: '供应',
        orgId: 'a',
        status: '正常',
      }),
    ).toBe(false);
    expect(JSON.stringify(rule)).toBe(before);
  });
  it('级联清除并识别循环依赖', () => {
    const link = (ref: string): Relation => ({
      target: 'USER',
      label: 'name',
      rule: { mode: 'MATCH', field: 'orgId', source: 'FIELD', ref },
    });
    const fields = [
      { name: 'department' },
      { name: 'owner', relation: link('department') },
      { name: 'project', relation: link('owner') },
    ];
    const state = { department: 'new', owner: 'old', project: 'p' };
    expect(validLinks(fields)).toBe(true);
    clearRelated(fields, state, 'department');
    expect(state).toEqual({
      department: 'new',
      owner: undefined,
      project: undefined,
    });
    expect(
      validLinks([
        { name: 'department', relation: link('project') },
        ...fields.slice(1),
      ]),
    ).toBe(false);
  });
});
