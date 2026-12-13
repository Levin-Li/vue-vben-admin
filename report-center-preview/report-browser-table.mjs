import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { expect } from '@playwright/test';

export async function visibleRows(container) {
  // 表格组件还会插入一行空的测量单元格。
  const rows = await container.locator('tbody tr').allInnerTexts();
  return rows.map((row) => row.trim()).filter(Boolean).map((row) => row.split('\t'));
}

// 从浏览器下载文件独立读取工作表，不以导出回调的输入代替文件内容。
export async function downloadRows(card, expectedColumns) {
  const page = card.page();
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
