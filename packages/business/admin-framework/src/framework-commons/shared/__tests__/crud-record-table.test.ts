import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const tableStyles = readFileSync(
  __dirname + '/../crud-record-table.css',
  'utf8',
);

it('普通列和固定列的相邻行合计只有一条 1px 分隔线', () => {
  const container = document.createElement('div');
  container.className = 'crud-record-table';
  container.style.setProperty('--record-line', '#edf1f6');
  const row =
    '<tr class="ant-table-row"><td class="ant-table-cell"></td><td class="ant-table-cell ant-table-cell-fix-right"></td></tr>';
  container.innerHTML = `<style>
    .ant-table-row + .ant-table-row > td { border-top: 1px solid #e4e4e7; }
    ${tableStyles}
  </style><table><tbody class="ant-table-tbody">${row}${row}</tbody></table>`;
  document.body.append(container);
  try {
    const [first, second] = container.querySelectorAll('tr');
    for (const cell of second!.cells) {
      expect(getComputedStyle(cell).borderTopWidth).toBe('0px');
      expect(getComputedStyle(cell).borderBottomWidth).toBe('0px');
      expect(
        getComputedStyle(first!.cells[cell.cellIndex]!).borderBottomWidth,
      ).toBe('1px');
    }
  } finally {
    container.remove();
  }
});
