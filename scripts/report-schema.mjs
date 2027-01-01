// 从源设计契约中读取公开的静态属性说明，不导入或运行服务代码。
import ts from 'typescript';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const folder =
  'packages/business/oak-base-admin/src/modules/com_levin_oak_base';
const files = {
  'api/report-definition-management-service.ts':
    'ReportParameter ReportCaseResult ReportFormula ReportAnalysis ReportDatasetField ReportDatasetFilter ReportHaving ReportJoinRule ReportDataset ReportSpacing ReportDecoration PivotAxes PivotOptions ReportInteraction ReportHeight ReportWidth ReportArrangement ReportPieStyle ReportComponent ReportLayoutNode ReportDashboard ReportPageDesign ReportGradient',
  'views/report-view/visuals/options.ts': 'VisualStyle',
  'views/report-view/visuals/official-themes.ts': 'ChartTheme',
  'views/report-center/report-formats.ts': 'Test FormatRule',
  'views/report-center/report-sheet.ts': 'SheetCell',
  'views/report-center/report-business.ts': 'BusinessStep',
  'views/report-center/report-combinations.ts': 'ColumnPair ReportCombination',
  'views/report-center/report-metrics.ts': 'MetricLink',
  'views/report-center/report-cascade.ts': 'ReportCascade',
  'views/report-view/printing/print-types.ts': 'PrintTemplate Col PrintOptions',
};
const protectedFields = new Set([
  'queryOnly', 'surfaceColor', 'themeColor',
  'scopeConditions', 'permissionModel', 'modelSources', 'queryRelations', 'attributeGroups',
  'dataSourceId',
  'sharedDatasetId',
  'sharedDatasetVersion',
  'version',
  'defaultContextIdentity',
]);
export function schemas() {
  const result = [];
  const clean = (type) =>
    type
      .replace(/import\(['"][^'"]+['"]\)\./g, '')
      .replace(/\s+/g, ' ')
      .trim();
  for (const [file, declarations] of Object.entries(files)) {
    const source = ts.createSourceFile(
      file,
      readFileSync(path.join(folder, file), 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    );
    for (const name of declarations.split(' ')) {
      const node = source.statements.find(
        (s) =>
          (ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) &&
          s.name.text === name,
      );
      if (!node) throw Error('配置声明已移除 ' + name);
      const walk = (part) => {
        if (ts.isUnionTypeNode(part) || ts.isIntersectionTypeNode(part)) {
          part.types.forEach(walk);
          return;
        }
        if (ts.isParenthesizedTypeNode(part)) {
          walk(part.type);
          return;
        }
        if (!ts.isTypeLiteralNode(part) && !ts.isInterfaceDeclaration(part))
          return;
        for (const member of part.members) {
          if (!ts.isPropertySignature(member) || !member.type)
            throw Error(name + ' 包含未检查的声明');
          const key = member.name.getText(source);
          if (protectedFields.has(key)) continue;
          result.push({
            object: name,
            key,
            type: clean(member.type.getText(source)),
            optional: !!member.questionToken,
          });
        }
        for (const clause of part.heritageClauses ?? [])
          for (const parent of clause.types)
            result.push({
              object: name,
              key: 'extends',
              type: parent.expression.getText(source),
              optional: false,
            });
      };
      walk(ts.isTypeAliasDeclaration(node) ? node.type : node);
    }
  }
  return result;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const output = path.join(folder, 'agent-report-schema.json');
  const content = JSON.stringify(schemas(), null, 2) + '\n';
  if (process.argv.includes('--write')) writeFileSync(output, content);
  else if (readFileSync(output, 'utf8') !== content)
    throw Error('报表配置目录已变化，请核对后更新');
}
