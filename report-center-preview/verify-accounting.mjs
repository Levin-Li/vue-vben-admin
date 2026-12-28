// 指标核对、树表、单元格和授权负例均使用现有两份草稿的只读副本。
import { startFixture } from './twelve-fixture.mjs';
import assert from 'node:assert/strict';
const { page, browser, root, ids } = await startFixture('manual');
try {
  const result = await page.evaluate(
    async ({ root, id, other }) => {
      const d = await window.svc.getDraft(id);
      const before = window.version(d);
      const plan = await window.action('edit').preview({
        reportId: id,
        version: d.definitionVersion,
        verifyComponent: 'analysis1Rows',
        operations: JSON.stringify([
          { component: 'analysis1Rows', set: { treeFields: ['g'] } },
        ]),
      });
      const note = plan.description;
      plan.dismiss();
      let cancelled = false;
      try {
        await plan.execute();
      } catch (error) {
        cancelled = String(error).includes('取消');
      }
      if (!cancelled) throw Error('取消未生效');
      const latest = await window.svc.getDraft(id);
      if (latest.definitionVersion !== d.definitionVersion)
        throw Error('取消后出现写入');
      const { planReport } = await import(root + '/agent-report-design.ts');
      const ds = d.draft.datasets[0];
      const metadata = await window.svc.designDataSourceMetadata(
        ds.dataSourceId,
      );
      const resources = {
        imports: [],
        metadata: { [ds.dataSourceId]: metadata },
      };
      const catalog = await window.svc.catalog();
      const table = 'analysis1Chart';
      const totals = [
        [
          { id: 'r', kind: 'COLUMN_SUM', style: 'TOTAL', field: 'm1', span: 1 },
          { id: 'p', kind: 'COLUMN_SUM', style: 'TOTAL', field: 'm3', span: 1 },
          {
            id: 'v',
            kind: 'RATE',
            style: 'TOTAL',
            span: 1,
            left: 'p',
            right: 'r',
          },
        ],
      ];
      const { design } = planReport(
        {
          operations: JSON.stringify([
            { component: table, set: { sheet: totals } },
            { component: 'analysis1Rows', set: { treeFields: ['g'] } },
          ]),
        },
        catalog,
        d,
        resources,
      );
      const request = { ...before, design };
      const p = await window.view.workingPage(request);
      const target = p.components.find((c) => c.id === table);
      const data = await window.view.workingQuery(request, table, {});
      const { sheetGrid } = await import(
        root + '/views/report-center/report-sheet.ts'
      );
      const grid = sheetGrid(
        target.sheet,
        data.outputFieldIds,
        data.outputFieldIds.map((_, i) => i),
        data.rows,
        data.cells,
      );
      const levels = p.components.find(
        (c) => c.id === 'analysis1Rows',
      ).treeFields;
      // 使用已验证草稿的错误公式、错版和目录外列分别发起请求，预期失败且持久化版本不变。
      let denied = 0;
      for (const type of ['version', 'formula', 'column']) {
        const invalid = structuredClone(request);
        if (type === 'version') invalid.expectedLock++;
        if (type === 'formula')
          invalid.design.datasets[0].fields[3].formula.op = 'ADD';
        if (type === 'column')
          invalid.design.datasets[0].fields[2].name = 'unavailable';
        try {
          await window.view.workingPage(invalid);
        } catch (e) {
          if (
            e?.response?.data?.code === 400 ||
            e?.response?.data?.code === 409
          )
            denied++;
        }
      }
      const final = await window.svc.getDraft(id);
      if (final.definitionVersion !== d.definitionVersion)
        throw Error('异常改变版本');
      const first = await window.svc.getDraft(other);
      const nested = await window
        .action('edit')
        .preview({
          reportId: other,
          version: first.definitionVersion,
          operations: JSON.stringify([
            {
              component: table,
              at: ['sheet', 0, 0],
              set: { text: '复核标题' },
            },
          ]),
        });
      nested.dismiss();
      return {
        denied,
        levels,
        note: note.includes('派生公式已核对 4 项'),
        totals: grid.lines[0].map((c) => c.text),
        cancelled,
      };
    },
    { root, id: ids[5], other: ids[1] },
  );
  console.log(result);
  assert.equal(result.denied, 3);
  assert.equal(result.note, true);
  assert.deepEqual(result.levels, ['field-0']);
  assert.deepEqual(result.totals, ['1000', '140', '14%']);
} finally {
  await browser.close();
}
