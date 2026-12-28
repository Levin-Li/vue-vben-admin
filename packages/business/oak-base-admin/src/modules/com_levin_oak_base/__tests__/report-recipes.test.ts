import { expect, it } from 'vitest';
import { planReport } from '../agent-report-design';
import {
  recipes,
  roleLabels,
  type Role,
} from '../views/report-center/report-recipes';
import { sheetValues } from '../views/report-center/report-sheet';

const source = {
  id: 'facts',
  title: '模拟业务',
  fields: Object.keys(roleLabels).map((id) => ({
    id,
    title: roleLabels[id as Role],
    type: id === 'date' ? ('DATE' as const) : ('DECIMAL' as const),
  })),
};
const catalog = { sources: [source], relations: [] };
function request(
  [scenario, ...roles]: readonly string[],
  year = 2026,
  startMonth = 4,
) {
  const fields = Object.fromEntries(roles.map((k) => [k, k]));
  return {
    source: source.id,
    name: scenario!,
    recipe: JSON.stringify({ scenario, year, startMonth, fields }),
  };
}
// 只依赖公开配置，所有组合必须通过现有编辑校验，二次添加不得改写人工设计。
it.each(recipes.map((r) => ({ name: r[0], r })))(
  '$name · 可从空白创建和追加',
  ({ r }) => {
    const args = request(r);
    const { design } = planReport(args, catalog);
    const ds = design.datasets[0]!;
    expect(ds.filters[0]?.literal).toBe(
      (args.name === '集团经营' ? '2025' : '2026') + '-04-01',
    );
    expect(ds.filters[1]?.literal).toBe(
      args.name === '留存' ? '2026-06-01' : '2027-04-01',
    );
    const original = structuredClone(design);
    const next = planReport(args, catalog, {
      reportId: 'demo',
      name: args.name,
      draft: design,
      definitionVersion: 1,
      optimisticLock: 0,
    });
    expect(next.design.datasets).toHaveLength(2);
    expect(next.design.components.slice(0, design.components.length)).toEqual(
      original.components,
    );
    expect(design).toEqual(original);
  },
);
it('同比以绝对值为分母，缺期与零分母均为空', () => {
  const { design } = planReport(request(recipes[0]), catalog);
  const sheet = design.components[0]!.sheet!;
  expect(design.datasets[0]!.fields[2]!.formula).toMatchObject({op:'ABS'});
  expect(sheet[2]![2]).toMatchObject({kind:'RATE',left:'c',right:'den'});
  const growth = (row:unknown[],s3:string,s6:string) =>
    sheetValues(sheet,['g','m1','m2'],row,{s3,s6}).at(-1)?.at(-1);
  expect(growth([800,1000,800],'200','25%')).toBe('25%');
  expect(growth([-100,-50,100],'50','50%')).toBe('50%');
  expect(growth([0,500,0],'500','')).toBe('');
  expect(growth([null,500,null],'','')).toBe('');
  expect(()=>sheetValues(sheet,['g','m1','m2'],[800,1000,800])).toThrow('数据库');
});
it('跨年留存、失效字段和错误期间', () => {
  const { design } = planReport(request(recipes[8], 2026, 12), catalog);
  expect(design.datasets[0]!.filters[1]!.literal).toBe('2027-02-01');
  expect(() => planReport(request(recipes[1], 2026, 13), catalog)).toThrow();
  expect(() =>
    planReport(request(recipes[1]), { ...catalog, sources: [] }),
  ).toThrow();
  expect(() =>
    planReport(request(recipes[1]), {
      ...catalog,
      sources: [
        { ...source, fields: source.fields.filter((f) => f.id !== 'amount') },
      ],
    }),
  ).toThrow();
});

// 复现示例报表原有必联条件，不能串用不同来源、私有条件或其他组织。
it('追加业务分析保留公共组织与日期范围，冲突时拒绝', () => {
  const order = {
    ...source,
    fields: [
      ...source.fields,
      { id: 'orgId', type: 'ORGANIZATION' as const, title: '组织' },
    ],
  };
  const cat = { sources: [order], relations: [] };
  const args = request(recipes[0]);
  const original = planReport(args, cat).design;
  original.parameters.push(
    {
      key: 'org',
      title: '组织',
      required: false,
      requiredForAll: true,
      type: 'ORGANIZATION',
    },
    {
      key: 'dates',
      title: '日期范围',
      required: false,
      requiredForAll: true,
      type: 'DATE_RANGE',
    },
  );
  const dataset = original.datasets[0]!;
  dataset.filters.push(
    { source: 'facts', name: 'orgId', operator: 'EQ', parameter: 'orgFilter' },
    {
      source: 'facts',
      name: 'date',
      operator: 'GE',
      parameter: 'start',
      boundary: 'START',
    },
    {
      source: 'facts',
      name: 'date',
      operator: 'LE',
      parameter: 'end',
      boundary: 'END',
    },
  );
  for (const c of original.components)
    c.bindings = { orgFilter: 'org', start: 'dates', end: 'dates' };
  const current = {
    name: args.name,
    draft: original,
    reportId: '1',
    definitionVersion: 1,
    optimisticLock: 0,
  };
  const result = planReport(args, cat, current).design;
  expect(result.datasets[1]?.filters).toHaveLength(5);
  expect(Object.values(result.components[2]!.bindings).sort()).toEqual([
    'dates',
    'dates',
    'org',
  ]);
  dataset.filterMatch = 'ANY';
  expect(() => planReport(args, cat, current)).toThrow('分组');
});
