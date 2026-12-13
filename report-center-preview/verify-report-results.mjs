// 对接 report-crypto-ui-runner.py，只访问本机隔离页面。字段变化场景另需 --field-cycle 及私有控制目录。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

import { chromium, expect } from '@playwright/test';

const base = 'http://127.0.0.1:5190';
const browser = await chromium.launch({
  ...(process.env.REPORT_CHROME_PATH ? { executablePath: process.env.REPORT_CHROME_PATH } : {}),
  args: ['--disable-gpu', '--disable-background-networking', '--disable-component-update'],
  headless: true,
});
const page = await browser.newPage({ viewport: { height: 1050, width: 1680 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.name));

async function visibleRows(container) {
  // 表格组件还会插入一行空的测量单元格。
  const rows = await container.locator('tbody tr').allInnerTexts();
  return rows.map((row) => row.trim()).filter(Boolean).map((row) => row.split('\t'));
}

async function checkDraft() {
  await page.goto(base + '/isolated-crud.html');
  const row = page.locator('tr').filter({ hasText: '动态接口元数据验收-' });
  await row.first().waitFor();
  const design = row.first().getByText(/^(设计|查看设计)$/).first();
  if (await design.isVisible()) {
    await design.click();
  } else {
    await row.first().getByText('更多').first().click();
    await page.getByText(/^(设计|查看设计)$/).first().click();
  }
  const preview = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/previewQuery'));
  await page.getByText('预览已保存草稿', { exact: true }).first().click();
  assert.equal((await preview).status(), 200);
  const modal = page.locator('.ant-modal:visible').last();
  await modal.getByText('草稿标题-BETA', { exact: true }).first().waitFor();
  assert.deepEqual(await visibleRows(modal), [['ALPHA', '草稿标题-ALPHA'], ['BETA', '草稿标题-BETA']]);
  assert.doesNotMatch(await modal.innerText(), /RETIRED|旧标题/);
  console.log('专用库草稿的两行数据、排序及退役过滤通过');
}

// 从浏览器下载文件独立读取工作表，不以导出回调的输入代替文件内容。
async function downloadRows(card, expectedColumns) {
  await card.locator('button[title="导出"]').click();
  const modal = page.locator('.ant-modal:visible').last();
  if (expectedColumns) {
    await expect.poll(() => modal.locator('.report-export-field .ant-checkbox-wrapper').allInnerTexts())
      .toEqual(expectedColumns);
  } else {
    await modal.getByRole('button', { name: '上移收入' }).click();
  }
  const pending = page.waitForEvent('download');
  await modal.locator('.ant-modal-footer .ant-btn-primary').click();
  const download = await pending;
  try {
    assert.match(download.suggestedFilename(), /\.xlsx$/);
    const json = execFileSync('python3', ['-c', `
import json, sys, zipfile, xml.etree.ElementTree as ET
with zipfile.ZipFile(sys.argv[1]) as archive:
    root = ET.fromstring(archive.read('xl/worksheets/sheet1.xml'))
    if root.findall('.//{*}f'):
        raise ValueError('工作簿包含公式')
    print(json.dumps([[''.join(cell.itertext()) for cell in row.findall('{*}c')]
                      for row in root.findall('.//{*}row')]))
`, await download.path()], { encoding: 'utf8' });
    return JSON.parse(json);
  } finally {
    await download.delete();
  }
}

async function checkIncome() {
  await page.goto(base + '/');
  const channel = page.locator('.report-card').filter({ hasText: '渠道收入排行' });
  const product = page.locator('.report-card').filter({ hasText: '产品收入排行' });
  const check = async (channels, products) => {
    await expect.poll(() => visibleRows(channel), { timeout: 15_000 }).toEqual(channels);
    await expect.poll(() => visibleRows(product), { timeout: 15_000 }).toEqual(products);
    assert.deepEqual(await downloadRows(channel), [['收入', '渠道'], ...channels.map(([name, amount]) => [amount, name])]);
  };
  await check([['渠道丙', '35,1000元'], ['渠道甲', '34,7000元'], ['渠道乙', '22,3000元']],
    [['产品甲', '41,7000元'], ['产品乙', '34,1000元'], ['产品丙', '16,3000元']]);
  await page.getByText('全部组织', { exact: true }).first().click();
  await page.locator('.ant-select-dropdown:visible').getByText('华北组织', { exact: true }).click();
  await check([['渠道丙', '27,1000元'], ['渠道甲', '14,6000元'], ['渠道乙', '4,6000元']],
    [['产品甲', '41,7000元'], ['产品乙', '4,6000元']]);
  console.log('固定样本的组织联动、两组排行及两次 Excel 文件回读通过');
}

// 仅向本次启动器的私有目录发出两个固定步骤，权限和用户标识由数据库夹具自行确定。
async function checkFieldCycle(directory) {
  const control = realpathSync(directory);
  assert.equal(basename(control), 'field-control');
  assert.match(basename(dirname(control)), /^report-crypto-runner-[a-zA-Z0-9_-]+$/);
  assert.equal(dirname(dirname(control)), realpathSync(tmpdir()));
  assert.equal(lstatSync(control).mode & 0o077, 0);
  await page.goto(base + '/isolated-crud.html');
  const table = page.locator('.report-card').filter({ hasText: '当前用户' });
  const chart = page.locator('.report-card').filter({ hasText: '用户统计' });
  const empty = page.locator('.report-card').filter({ hasText: '组织筛选对照' });
  let original;
  const runtimeResponse = (action, component) => page.waitForResponse((response) => {
    if (!new URL(response.url()).pathname.endsWith('/ReportDefinition/use/' + action)) return false;
    return !component || response.request().postDataJSON()?.componentId === component;
  });
  for (const step of ['initial', 'revoke', 'restore']) {
    if (step !== 'initial') {
      writeFileSync(join(control, step), '', { flag: 'wx', mode: 0o600 });
      await expect.poll(() => existsSync(join(control, step + '.done')), { timeout: 20_000 }).toBe(true);
    }
    const visible = step !== 'revoke';
    const columns = visible ? ['用户名称', '所属组织'] : ['用户名称'];
    const pending = [runtimeResponse('page'), runtimeResponse('query', 'table'), runtimeResponse('query', 'empty')];
    if (visible) pending.push(runtimeResponse('query', 'chart'));
    const responses = Promise.all(pending);
    if (step === 'initial') await page.getByText('打开测试报表', { exact: true }).click();
    else await page.getByText('重新打开报表', { exact: false }).first().click();
    const [definition, data, controlData, chartData] = await responses;
    for (const response of [definition, data, controlData]) assert.equal(response.status(), 200);
    const report = (await definition.json()).data;
    assert.equal(report.snapshotId, '1');
    const components = report.components;
    assert.deepEqual(components.find((c) => c.id === 'table').columns, columns);
    const query = (await data.json()).data;
    const rows = query.rows;
    assert.deepEqual(query.outputFieldIds, visible ? ['field-0', 'field-1'] : ['field-0']);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].length, columns.length);
    if (step === 'initial') {
      assert.match(rows[0][0], /^通知管理元数据空数据验收-/);
      assert.ok(rows[0][1]);
      original = rows[0];
    }
    assert.deepEqual(rows[0], original.slice(0, columns.length));
    assert.deepEqual((await controlData.json()).data.rows, []);
    await empty.locator('.ant-empty').waitFor();
    await expect.poll(() => visibleRows(table)).toEqual(rows);
    if (visible) {
      assert.equal(chartData.status(), 200);
      assert.deepEqual((await chartData.json()).data.rows, [[original[1], '1']]);
      await chart.locator('canvas, [_echarts_instance_] svg').first().waitFor();
    } else {
      await chart.getByText('无权查看此图表所需的字段', { exact: true }).waitFor();
      assert.equal(await chart.locator('button[title="导出"]').count(), 0);
    }
    const exported = runtimeResponse('export', 'table');
    const [file, response] = await Promise.all([downloadRows(table, columns), exported]);
    assert.equal(response.status(), 200);
    const result = (await response.json()).data;
    assert.deepEqual(result.columns, columns);
    assert.deepEqual(result.outputFieldIds, query.outputFieldIds);
    assert.equal(result.snapshotId, report.snapshotId);
    assert.deepEqual(result.rows, rows);
    assert.deepEqual(file, [columns, ...rows]);
    console.log(step, '页面、查询、筛选对照及工作簿已核对', columns.length, '列');
  }
}

try {
  if (process.argv[2] === '--field-cycle') await checkFieldCycle(process.argv[3]);
  else {
    await checkDraft();
    await checkIncome();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
