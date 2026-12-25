import { afterEach, expect, it } from 'vitest';
import { paintCrudRowBackground } from '../crud-row-background';

afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.style.zoom = '';
});
it('每行使用自己的高度，固定列与普通列共享横坐标且消除一次根缩放', () => {
  document.documentElement.style.zoom = '4';
  const root = document.createElement('div');
  root.className = 'vben-crud-page';
  root.innerHTML =
    '<div class="ant-table"><div class="ant-table-body"><table><tbody class="ant-table-tbody"><tr class="ant-table-row"><td>普通</td><td class="ant-table-cell-fix-right">固定</td></tr><tr class="ant-table-row"><td>普通</td><td class="ant-table-cell-fix-right">固定</td></tr></tbody></table></div></div>';
  document.body.append(root);
  const viewport = root.querySelector<HTMLElement>('.ant-table-body')!;
  Object.defineProperty(viewport, 'clientWidth', { value: 800 });
  viewport.getBoundingClientRect = () =>
    ({ left: 100, right: 3300, top: 0, bottom: 800 }) as DOMRect;
  root.querySelectorAll<HTMLElement>('tr').forEach((row, index) => {
    Object.defineProperty(row, 'offsetHeight', { value: 40 });
    row.getBoundingClientRect = () =>
      ({ top: index * 160, bottom: (index + 1) * 160 }) as DOMRect;
    row.querySelectorAll<HTMLElement>('td').forEach((cell, column) => {
      cell.getBoundingClientRect = () =>
        ({ left: 100 + column * 2000, right: 1000 + column * 2000 }) as DOMRect;
    });
  });
  expect(paintCrudRowBackground(root).size).toBe(4);
  const cells = [...root.querySelectorAll<HTMLElement>('td')];
  expect(
    cells.map((cell) =>
      cell.style.getPropertyValue('--crud-row-background-size'),
    ),
  ).toEqual(Array(4).fill('800px 40px'));
  expect(
    cells.map((cell) =>
      cell.style.getPropertyValue('--crud-row-background-position'),
    ),
  ).toEqual(['0px 0px', '-500px 0px', '0px 0px', '-500px 0px']);
  expect(
    cells.every(
      (cell) =>
        cell.style.getPropertyValue('--crud-row-background-attachment') ===
        'scroll',
    ),
  ).toBe(true);
});
