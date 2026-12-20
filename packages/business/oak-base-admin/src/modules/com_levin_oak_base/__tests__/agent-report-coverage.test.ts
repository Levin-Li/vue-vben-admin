import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { expect, it } from 'vitest';
import { reportProperties } from '../agent-report-operations';
import { analysisNames } from '../views/report-center/report-analysis';
import { reportDirectory } from '../agent-report-directory';
import { barPlotModes } from '../views/report-center/report-plot-modes';

// 人工模型新增属性时必须在助手中明确编辑入口或声明受保护原因。解析接口继承，避免漏掉尺寸属性。
const file =
  'packages/business/oak-base-admin/src/modules/com_levin_oak_base/api/report-definition-management-service.ts';
const source = ts.createSourceFile(
  file,
  readFileSync(file, 'utf8'),
  ts.ScriptTarget.Latest,
  true,
);
const declarations = source.statements.filter(ts.isInterfaceDeclaration);
function properties(name: string): string[] {
  const type = declarations.find((x) => x.name.text === name);
  if (!type) throw new Error('未找到设计接口 ' + name);
  return [
    ...type.members.map((m) => m.name!.getText()),
    ...(type.heritageClauses ?? []).flatMap((h) =>
      h.types.flatMap((t) => properties(t.expression.getText())),
    ),
  ];
}
const dedicated = {
  page: ['title', 'version', 'datasets', 'components', 'parameters'],
  component: ['id'],
  dataset: [
    'id',
    'root',
    'dataSourceId',
    'scopeConditions',
    'sharedDatasetId',
    'sharedDatasetVersion',
  ],
  field: ['fieldId'],
  parameter: ['key'],
};
it.each([
  ['page', 'ReportPageDesign'],
  ['component', 'ReportComponent'],
  ['dataset', 'ReportDataset'],
  ['field', 'ReportDatasetField'],
  ['parameter', 'ReportParameter'],
] as const)('%s 配置面与人工接口保持一致', (kind, name) => {
  const mapped = reportProperties[kind].split(' ');
  expect([...mapped, ...dedicated[kind]].sort()).toEqual(
    properties(name).sort(),
  );
});
it('助手与手工分析和图形选择器共用枚举', () => {
  const [schema] = reportDirectory(
    { sources: [], relations: [] },
    { section: 'operations' },
  );
  expect(schema).toMatchObject({
    analysisNames,
    plotModes: { BAR: barPlotModes },
  });
});
