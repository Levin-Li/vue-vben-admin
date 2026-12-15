import type { Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';

export async function captureGeometry(
  page: Page,
  name: string,
  screenshot = true,
) {
  const target = process.env.REM_EVIDENCE;
  if (!target) return;
  const dir = resolve(target);
  await mkdir(dir, { recursive: true });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const sizes = await page.evaluate(() => {
    const entries: Record<string, number[]> = {};
    for (const selector of [
      'html',
      'aside.layout-sidebar',
      'header.bg-header',
      'main',
      '.vben-crud-list-toolbar',
      '.ant-table-body',
      '.ant-pagination',
      '.ant-modal',
      '.ant-modal-body',
      '.ant-drawer-content',
      '.vxe-grid',
      '.graph-node',
      'canvas',
      '[data-measure]',
    ]) {
      for (const el of document.querySelectorAll<HTMLElement>(selector)) {
        if (!el.offsetWidth) continue;
        const style = getComputedStyle(el);
        const { x, y, width, height } = el.getBoundingClientRect();
        entries[el.dataset.measure || selector] = [
          x,
          y,
          width,
          height,
          parseFloat(style.fontSize),
          parseFloat(style.paddingLeft),
          parseFloat(style.gap) || 0,
          el.scrollWidth,
          el.scrollHeight,
          el.scrollTop,
        ];
        if (selector !== '[data-measure]') break;
      }
    }
    return entries;
  });
  await writeFile(resolve(dir, name + '.json'), JSON.stringify(sizes, null, 2));
  if (screenshot)
    await page.screenshot({
      path: resolve(dir, name + '.png'),
      animations: 'disabled',
      mask: [
        page.locator(
          'header .header-user-dropdown, .ant-table-tbody, .vxe-table--body, .ant-modal-body, input, .ant-avatar',
        ),
      ],
    });
}
