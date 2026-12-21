import { startFixture } from './twelve-fixture.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const { page, browser, aliases, root, metadata, table, ids, dir } =
  await startFixture('manual');
try {
  const samples = JSON.parse(
    fs.readFileSync(
      new URL('./twelve-recipe-fixtures.json', import.meta.url),
      'utf8',
    ),
  );
  assert.equal(samples.length, 12);
  for (const [index, fixture] of samples.entries()) {
    const recipe = structuredClone(fixture.recipe);
    for (const [key, name] of Object.entries(recipe.fields)) {
      assert(aliases.has(name));
      recipe.fields[key] = aliases.get(name);
    }
    const args = {
      name: fixture.name,
      source: table.id,
      connection: metadata.dataSourceId,
      recipe: JSON.stringify(recipe),
    };
    const output = await page.evaluate(
      async ({ args, id, root }) => {
        // 先用真实助手技能复核资源和计划，取消后不写入第三份报表。
        const plan = await window.action('create').preview(args);
        plan.dismiss();
        const { planReport } = await import(root + '/agent-report-design.ts');
        const { reportResources } = await import(
          root + '/agent-report-resources.ts'
        );
        const catalog = await window.svc.catalog();
        const caps = await window.svc.capabilities();
        const resources = await reportResources(args, caps, catalog, []);
        const { design } = planReport(args, catalog, undefined, resources);
        const d = await window.svc.getDraft(id);
        const expected = d.draft.datasets;
        const normalize = (value) =>
          JSON.stringify(value, (_, v) =>
            v && typeof v === 'object' && !Array.isArray(v)
              ? Object.fromEntries(
                  Object.entries(v)
                    .filter(([, x]) => x != null)
                    .sort(([a], [b]) => a.localeCompare(b)),
                )
              : v,
          );
        return (
          normalize(design.datasets) === normalize(expected) &&
          normalize(design.metricLinks) === normalize(d.draft.metricLinks)
        );
      },
      { args, id: ids[index + 1], root },
    );
    assert(output, recipe.scenario);
    console.log(recipe.scenario, '模型映射与人工数据集一致');
  }
} finally {
  await browser.close();
}
