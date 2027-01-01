import { startFixture, modelCases } from './twelve-fixture.mjs';
import assert from 'node:assert/strict';
const { page, browser, session, port, aliases, ids, save } =
  await startFixture('manual');
try {
  // 由空白草稿逐项操作人工选择器。预期值独立于模型响应及模板生成器。
  const cases = [
    ['集团经营', [[800, 1000, 800]]],
    [
      '销售排名',
      [
        ['bob', 500, 1],
        ['carol', 400, 2],
        ['alice', 100, 3],
      ],
    ],
    [
      '客户价值',
      [
        ['east', 2, 500, 40, 460],
        ['west', 1, 500, 20, 480],
      ],
    ],
    [
      '订单利润',
      [
        ['B', 40],
        ['C', 30],
        ['D', -10],
        ['E', 20],
      ],
    ],
    [
      '财务利润',
      [
        ['east', 500, 400, 100, 20],
        ['west', 500, 460, 40, 8],
      ],
    ],
    [
      '年度预算',
      [
        ['2026-01', 400, 400, 100],
        ['2026-02', 500, 600, 120],
      ],
    ],
    [
      '账龄',
      [
        [31, 300],
        [60, 200],
        [61, 400],
      ],
    ],
    [
      '库存',
      [
        ['2026-01', 6, 6],
        ['2026-02', 3, 9],
      ],
    ],
    [
      '留存',
      [
        ['C1', 1, 0],
        ['C2', 1, 1],
      ],
    ],
    [
      '流程效率',
      [
        ['east', 45.5, 59.45],
        ['west', 45.5, 58.55],
      ],
    ],
    [
      '驾驶舱',
      [
        ['east', 500, 40],
        ['west', 500, 20],
      ],
    ],
    [
      '外部数据库',
      [
        ['east', 500, 50],
        ['west', 500, 50],
      ],
    ],
  ];
  const choices = {
    业务日期: 'pay_time',
    收入金额: 'amount',
    退款金额: 'refund_amount',
    成本: 'product_price',
    预算金额: 'discount_amount',
    销售员: 'pay_app_name',
    客户标识: 'owner_id',
    区域: 'title',
    订单号: 'biz_order_no',
    天数: 'pay_callback_retries',
    库存净变动: 'product_cnt',
  };
  for (
    let i = Number(process.env.FIRST || 1);
    i <= Number(process.env.COUNT || 12);
    i++
  ) {
    const [scenario, expected] = cases[i - 1];
    try {
      if (!ids[i]) {
        await page.waitForTimeout(7300);
        ids[i] = await page.evaluate((args) => window.svc.createBasic(args), {
          name: '人工' + scenario + '-' + port,
          orgId: session.fixtureOrgId,
        });
        save();
      }
      const id = ids[i];
      const draft = await page.evaluate((id) => window.svc.getDraft(id), id);
      if (!draft.draft.components.length) {
        await page.evaluate((id) => window.openFixtureDesigner(id), id);
        await page
          .getByRole('button', { name: '业务分析', exact: true })
          .click();
        await page
          .getByLabel('分析场景', { exact: true })
          .selectOption({ label: scenario });
        await page.getByLabel('起始年', { exact: true }).fill('2026');
        await page
          .getByRole('button', { name: '选择外部表', exact: true })
          .click();
        await page
          .locator('.ant-modal .ant-select')
          .filter({ hasText: '搜索并选择数据源' })
          .locator('input')
          .click();
        await page
          .locator('.ant-select-item-option-content')
          .filter({ hasText: '隔离外部源' })
          .last()
          .click();
        await page
          .locator('.ant-modal .ant-select:not(.ant-select-disabled)')
          .filter({ hasText: '搜索表名或描述' })
          .locator('input')
          .click();
        await page
          .locator('.ant-select-item-option-content')
          .filter({ hasText: 'base_pay_order' })
          .last()
          .click();
        await page
          .getByRole('button', { name: /^使\s*用$/ })
          .last()
          .click();
        await page.getByLabel('映射业务日期').waitFor();
        for (const field of await page
          .locator('select[aria-label^="映射"]')
          .all()) {
          const role = (await field.getAttribute('aria-label')).slice(2);
          await field.selectOption(aliases.get(choices[role]));
        }
        await page.getByRole('button', { name: '添加到报表' }).click();
        await page
          .locator('.analysis-form:visible')
          .waitFor({ state: 'hidden', timeout: 2500 });
        const saveResponse = page.waitForResponse((r) =>
          r.url().endsWith('/ReportDefinition/saveDraft'),
        );
        await page
          .getByRole('button', { name: '保存', exact: true })
          .click();
        assert.equal((await saveResponse).status(), 200);
        await page
          .getByText('报表设计已保存', { exact: true })
          .last()
          .waitFor();
        await page.getByRole('button', { name: '保存+预览' }).click();
        await page
          .locator('.ant-modal .report-responsive-table tbody tr')
          .first()
          .waitFor();
        await page.waitForFunction(
          () => !document.querySelector('.ant-modal .ant-spin-spinning'),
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
      // 人工建立报表后，模型按页面给出的稳定标识三轮续编，每轮重新从数据库读取。
      for (const [round, ops] of modelCases[i - 1].edits.entries()) {
        const before = await page.evaluate((id) => window.svc.getDraft(id), id);
        assert(before.definitionVersion >= round + 2);
        // 人工向导已带核对标题，用模型生成的独立配色请求避免第二轮无变化。
        const mapped =
          round === 1
            ? [
                {
                  component: 'analysis1Rows',
                  set: { title: '经营数据复核', tone: 'AMBER' },
                },
              ]
            : ops.map((op) => ({
                ...op,
                component:
                  op.component === 'detail'
                    ? 'analysis1Rows'
                    : 'analysis1Chart',
              }));
        if (before.definitionVersion === round + 2) {
          const args = {
            reportId: id,
            version: before.definitionVersion,
            operations: JSON.stringify(mapped),
          };
          const saved = await page.evaluate(async (args) => {
            const pending = await window.action('edit').preview(args);
            await pending.present(new AbortController().signal);
            try {
              return await pending.execute();
            } finally {
              pending.dismiss();
            }
          }, args);
          assert.match(saved, /草稿已保存并核验/);
        }
        const after = await page.evaluate((id) => window.svc.getDraft(id), id);
        assert(after.definitionVersion >= round + 3);
        assert.deepEqual(before.draft.datasets, after.draft.datasets);
        for (const op of mapped) {
          const c = after.draft.components.find((c) => c.id === op.component);
          for (const [key, value] of Object.entries(op.set))
            assert.equal(c[key], value);
        }
      }
      const result = await page.evaluate(async (id) => {
        const d = await window.svc.getDraft(id);
        const result = await window.view.query(
          window.version(d),
          'analysis1Rows',
          {},
        );
        return { rows: result.rows, version: d.definitionVersion };
      }, id);
      const actual = result.rows.map((row) =>
        row.map((v) =>
          v == null ? null : Number.isFinite(Number(v)) ? Number(v) : v,
        ),
      );
      console.log(i, scenario, result.version, actual);
      assert.deepEqual(actual.sort(), expected.sort());
    } catch (e) {
      console.log(i, scenario, e.message?.slice(0, 430));
      console.log((await page.locator('body').innerText()).slice(-480));
      await page
        .evaluate(async () => {
          await window.returnToReports?.();
        })
        .catch(() => {});
      await page.waitForTimeout(400);
      throw e;
    }
  }
} finally {
  await browser.close();
}
