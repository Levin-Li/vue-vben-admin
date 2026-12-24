import { expect, it } from 'vitest';
import {
  queryPanelLayout,
  inlineQueryVisibleCount,
  defaultCrudKeepAlive,
} from '../crud-query-layout';

it('面板按格数预留按钮，范围占两格，默认不自动增加条件行', () => {
  const spans = [1, 2, 1, 1, 1, 1];
  expect(queryPanelLayout(1200, spans)).toEqual({ columns: 5, visible: 3 });
  expect(queryPanelLayout(960, spans)).toEqual({ columns: 4, visible: 2 });
  expect(queryPanelLayout(500, spans)).toEqual({ columns: 2, visible: 1 });
  expect(queryPanelLayout(300, spans)).toEqual({ columns: 1, visible: 1 });
  expect(queryPanelLayout(Number.NaN, [])).toEqual({ columns: 1, visible: 0 });
});

it('表头优先预留真实按钮和展开入口宽度，从末尾收起且不平均拉伸', () => {
  const fields = [104, 218, 372, 160];
  expect(inlineQueryVisibleCount(fields, 1000, 96)).toBe(4);
  expect(inlineQueryVisibleCount(fields, 960, 96)).toBe(3);
  expect(inlineQueryVisibleCount(fields, 900, 96)).toBe(3);
  expect(inlineQueryVisibleCount(fields, 500, 96)).toBe(2);
  expect(inlineQueryVisibleCount(fields, 100, 96)).toBe(0);
});

it('CRUD 未声明策略时默认保留，显式关闭仍有效', () => {
  expect(defaultCrudKeepAlive(undefined)).toBe(true);
  expect(defaultCrudKeepAlive(true)).toBe(true);
  expect(defaultCrudKeepAlive(false)).toBe(false);
});
