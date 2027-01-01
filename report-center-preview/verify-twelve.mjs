import { files } from './twelve-files.mjs';
import { startFixture, modelCases } from './twelve-fixture.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const { page, browser, root, dir, port, metadata, table, aliases, ids, save } =
  await startFixture('reports');
try {
  let passed = 0;
  for (
    let i = Number(process.env.FIRST || 1);
    i <= Number(process.env.COUNT || 12);
    i++
  ) {
    try {
      const input = modelCases[i - 1].create;
      const operations = JSON.stringify(input.operations, (key, value) =>
        key === 'source' && value === 'facts'
          ? table.id
          : key === 'name' && aliases.has(value)
            ? aliases.get(value)
            : value,
      );
      const args = {
        name: input.name + '-' + port,
        operations,
        asDataset: 'summary',
        verifyComponent:'detail',
        connection: metadata.dataSourceId,
        table: table.id,
      };
      if (!ids[i]) {
        await page.waitForTimeout(7300);
        await page.evaluate(async (args) => {
          const plan = await window.action('create').preview(args);
          plan.dismiss();
        }, args);
        const outcome = await page.evaluate(async (args) => {
          const plan = await window.action('create').preview(args);
          await plan.present(new AbortController().signal);
          try {
            return await plan.execute();
          } catch (e) {
            return 'ERROR ' + (e?.message || e?.response?.data?.msg);
          } finally {
            plan.dismiss();
          }
        }, args);
        console.log(i, outcome.slice(0, 136));
        const id = outcome.match(/ID\s*([\w.-]+)/)?.[1];
        if (!id) throw Error('创建缺少 ID');
        ids[i] = id;
        save();
      }
      const initial = await page.evaluate(async (id) => {
        const d = await window.svc.getDraft(id);
        return [d.definitionVersion, d.draft.components.length];
      }, ids[i]);
      if (initial[1] === 0) {
        const response = await page.evaluate(
          async (args) => {
            const plan = await window.action('edit').preview(args);
            return plan.execute();
          },
          { ...args, reportId: ids[i], version: initial[0] },
        );
        console.log('续编', i, response.slice(0, 85));
      }
      const state = await page.evaluate(async (id) => {
        const d = await window.svc.getDraft(id);
        const v = window.version(d);
        const result = await window.view.query(v, 'detail', {});
        return { version: v.expectedDefinitionVersion, rows: result.rows };
      }, ids[i]);
      console.log(i, JSON.stringify(state));
      const expected = [
        [
          ['2025', 800, null],
          ['2026', 1000, 25],
        ],
        [
          ['alice', 100, 3],
          ['bob', 500, 1],
          ['carol', 400, 2],
        ],
        [
          ['east', 2, 500, 40],
          ['west', 1, 500, 20],
        ],
        [
          ['B', 40],
          ['C', 30],
          ['D', -10],
          ['E', 20],
        ],
        [
          ['east', 500, 400, 100],
          ['west', 500, 460, 40],
        ],
        [
          ['2026-01', 400, 400, 400],
          ['2026-02', 500, 600, 1000],
        ],
        [
          ['31', 300],
          ['60', 200],
          ['61', 400],
        ],
        [
          ['2026-01', 6, 6],
          ['2026-02', 3, 9],
        ],
        [['C2', 2]],
        [
          ['east', 45.5, 15.5],
          ['west', 45.5, 14.5],
        ],
        [
          ['east', 500, 40],
          ['west', 500, 20],
        ],
        [
          ['east', 500, 50],
          ['west', 500, 50],
        ],
      ][i - 1];
      const normalize = (rows) =>
        rows
          .map(([k, ...rest]) => [
            String(k),
            ...rest.map((n) => (n == null ? null : Number(n))),
          ])
          .sort();
      assert.deepEqual(normalize(state.rows), expected);
      const reportId = ids[i];
      if (state.version === 2) {
        await page.evaluate(
          async (id) => window.openFixtureDesigner(id),
          reportId,
        );
        const style = page.getByRole('button', {
          name: '样式与打印',
          exact: true,
        });
        await page.locator('.report-design-workspace').waitFor();
        if (
          (await style.isVisible()) &&
          (await style.getAttribute('aria-expanded')) !== 'true'
        )
          await style.click();
        const padding = page.locator('input[aria-label="页面内边距"]');
        await padding.fill('1.25');
        await padding.blur();
        const rounds = modelCases[i - 1].edits;
        const edit = async (ops) =>
          page.evaluate(
            async (args) => {
              const pending = await window.action('edit').preview(args);
              await pending.present(new AbortController().signal);
              return pending.execute();
            },
            {
              reportId,
              version: state.version,
              operations: JSON.stringify(ops),
            },
          );
        for (const ops of rounds) {
          const response = await edit(ops);
          assert.match(response, /当前设计器/);
        }
        const current = await page.evaluate(
          async (id) => (await window.svc.getDraft(id)).definitionVersion,
          reportId,
        );
        assert.equal(current, state.version);
        const save = page.waitForResponse((r) =>
          r.url().endsWith('/ReportDefinition/saveDraft'),
        );
        await page
          .getByRole('button', { name: '保存', exact: true })
          .click();
        assert.equal((await save).status(), 200);
        await page
          .getByText('报表设计已保存', { exact: true })
          .last()
          .waitFor();
        const after = await page.evaluate(
          (id) => window.svc.getDraft(id),
          reportId,
        );
        assert.equal(after.definitionVersion, state.version + 1);
        assert.equal(after.draft.background.padding, 20);
        assert.equal(after.draft.components[0].titleFontScale, 1.25);
        assert.equal(after.draft.components[1].title, rounds[1][0].set.title);
        await assert.rejects(() => edit(rounds[0]), /版本已变化/);
        await page
          .getByRole('button', { name: '保存+预览', exact: true })
          .click();
        await page
          .locator('.ant-modal .report-responsive-table tbody tr')
          .first()
          .waitFor();
        console.log(
          '预览',
          i,
          (
            await page
              .locator('.ant-modal .report-responsive-table')
              .last()
              .innerText()
          ).slice(-66),
        );
        await page.waitForFunction(
          () => !document.querySelector('.ant-modal .ant-spin-spinning'),
        );
        await page.locator('.ant-modal-close').last().click();
        await page.getByRole('button', { name: '返回', exact: true }).click();
        await page
          .locator('.report-designer-toolbar')
          .waitFor({ state: 'detached' });
      }
      // 复查版本和三次编辑，测试恢复时也必须核对原先执行成功的节点。
      const stored = await page.evaluate(
        (id) => window.svc.getDraft(id),
        reportId,
      );
      assert.equal(stored.definitionVersion, 3);
      assert.equal(stored.draft.background.padding, 20);
      for (const batch of modelCases[i - 1].edits)
        for (const op of batch) {
          const c = stored.draft.components.find((c) => c.id === op.component);
          for (const [key, value] of Object.entries(op.set))
            assert.equal(c[key], value);
        }
      const data = await page.evaluate(files, { root, reportId });
      assert.deepEqual(normalize(data.rows), expected);
      for (const suffix of ['pdf', 'xlsx'])
        fs.writeFileSync(
          path.join(dir, 'case-' + i + '.' + suffix),
          Buffer.from(data[suffix], 'base64'),
        );
      fs.writeFileSync(
        path.join(dir, 'case-' + i + '.rows'),
        JSON.stringify(data.rows),
      );
      console.log('已核对', i, data.pages, data.version);
      passed++;
    } catch (e) {
      console.log('失败', i, e.message?.slice(0, 360));
      console.log((await page.locator('body').innerText()).slice(-300));
      break;
    }
  }
  assert.equal(
    passed,
    Number(process.env.COUNT || 12) - Number(process.env.FIRST || 1) + 1,
  );
} finally {
  await browser.close();
}
