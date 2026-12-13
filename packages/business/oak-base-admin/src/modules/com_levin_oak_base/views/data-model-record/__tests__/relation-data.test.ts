import { describe, expect, it, vi } from 'vitest';
import { pageOf, readLabels } from '../relation-data';
import { candidateFilter, type Relation } from '../relations';
const fixtures = vi.hoisted(() => ({ list: vi.fn(), project: vi.fn() }));
vi.mock('../../../api/customer-service', () => ({ customerService: fixtures }));
vi.mock('../../../api/channel-partner-service', () => ({
  channelPartnerService: fixtures,
}));
vi.mock('../../../api/supplier-partner-service', () => ({
  supplierPartnerService: fixtures,
}));
vi.mock('../../../api/data-model-service', () => ({
  dataModelService: { queryRecords: fixtures.project },
}));
vi.mock(
  '@levin/admin-framework/framework-commons/app/api/rbac-service',
  () => ({ rbacService: {} }),
);
vi.mock(
  '@levin/admin-framework/framework-commons/shared/crud-user-selector',
  () => ({}),
);
describe('关联对象候选', () => {
  it.each(['CUSTOMER', 'CHANNEL', 'SUPPLIER'] as const)(
    '%s 在授权列表上筛选，停用项可回显',
    async (target) => {
      const link: Relation = {
        target,
        label: 'name',
        rule: {
          mode: 'MATCH',
          source: 'VALUE',
          field: 'level',
          values: ['A', 'B'],
        },
      };
      fixtures.list.mockResolvedValue({
        items: [
          { id: '1', name: '甲', level: 'B', enable: true },
          { id: '2', name: '乙', level: 'A', enable: false },
          { id: '3', name: '丙', level: 'C', enable: true },
        ],
        totals: 3,
      });
      const page = await pageOf(link, 1);
      const filter = candidateFilter(link.rule, {}, {});
      expect(
        page.items
          .filter((row) => row.enable && filter.match(row))
          .map((row) => row.name),
      ).toEqual(['甲']);
      expect((await readLabels(link, ['2'])).get('2')).toBe('乙');
    },
  );
  it('回显超过100项时先去重分批，搜索词与当前页传给目标列表', async () => {
    fixtures.project.mockClear();
    fixtures.project.mockResolvedValue({ items: [], total: 0 });
    const link: Relation = {
      target: 'MODEL',
      model: 'orders',
      label: 'subject',
    };
    const keys = Array.from({ length: 101 }, (_, i) => String(i));
    await readLabels(link, [...keys, '1']);
    expect(fixtures.project).toHaveBeenCalledTimes(2);
    expect(fixtures.project.mock.calls[0]?.[1].ids).toHaveLength(100);
    expect(fixtures.project.mock.calls[1]?.[1].ids).toEqual(['100']);
    await pageOf(link, 2, '纸');
    expect(fixtures.project).toHaveBeenLastCalledWith(
      'orders',
      expect.objectContaining({
        keyword: '纸',
        searchField: 'subject',
        activeOnly: true,
        pageIndex: 2,
      }),
    );
    fixtures.project.mockReset();
  });
  it('按编号批量回显，不逐页查找或展示无权限的数据', async () => {
    fixtures.project.mockResolvedValueOnce({
      total: 101,
      items: [{ id: '2', title: '乙' }],
    });
    const names = await readLabels(
      { target: 'MODEL', model: 'project', label: 'title' },
      ['2', '3'],
    );
    expect(fixtures.project).toHaveBeenCalledTimes(1);
    expect(fixtures.project).toHaveBeenCalledWith(
      'project',
      expect.objectContaining({ ids: ['2', '3'] }),
    );
    expect(names.get('2')).toBe('乙');
    expect(names.has('3')).toBe(false);
  });
});
