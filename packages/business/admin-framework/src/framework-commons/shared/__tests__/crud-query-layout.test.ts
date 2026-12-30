import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  queryPanelLayout,
  singleRowQueryScale,
  naturalQueryRangeWidth,
  naturalQuerySingleWidth,
  inlineQueryVisibleCount,
  defaultCrudKeepAlive,
  inlineQueryRectsSpanMultipleRows,
  inlineQueryRectsOverflowHorizontally,
} from '../crud-query-layout';

it('独立查询面板与表头行内查询的按钮组使用不同的剩余空间策略', () => {
  const source = readFileSync(
    __dirname + '/../dynamic-crud-page.vue',
    'utf8',
  );
  expect(source).toContain(
    `:class="inlineQuery ? 'crud-query-actions-inline' : 'crud-query-actions-panel'"`,
  );
  expect(source).toContain('.crud-query-actions-panel { margin-inline-start: auto; }');
  expect(source).toContain('.crud-query-actions-panel > .vben-crud-search-actions { margin-inline-start: auto; }');
  expect(source).toContain('.crud-query-actions-inline { flex: 0 0 auto; justify-content: flex-start; margin-inline-start: 0; }');
  expect(source).toContain('.crud-query-actions-inline > .vben-crud-search-actions { margin-inline-start: 0; }');
});

it('面板按格数预留按钮，范围占两格，默认不自动增加条件行', () => {
  const spans = [1, 2, 1, 1, 1, 1];
  expect(queryPanelLayout(75, spans)).toEqual({ columns: 5, visible: 3 });
  expect(queryPanelLayout(60, spans)).toEqual({ columns: 4, visible: 2 });
  expect(queryPanelLayout(31.25, spans)).toEqual({ columns: 2, visible: 1 });
  expect(queryPanelLayout(18.75, spans)).toEqual({ columns: 1, visible: 1 });
  expect(queryPanelLayout(Number.NaN, [])).toEqual({ columns: 1, visible: 0 });
});

it('宽屏按可用宽度继续增加等宽列，不再固定封顶五列', () => {
  const spans = [1, 1, 1, 1, 1, 1];
  expect(queryPanelLayout(100, spans)).toEqual({ columns: 6, visible: 5 });
  expect(queryPanelLayout(150, spans)).toEqual({ columns: 7, visible: 6 });
  expect(queryPanelLayout(500, spans)).toEqual({ columns: 7, visible: 6 });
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

it('单行余量按同比例分配且严格限制2倍，固定宽度与按钮不参与扩张', () => {
  const fields = [{ width: 100 }, { width: 200 }, { width: 100, fixed: true }];
  expect(singleRowQueryScale(fields, 800, 100)).toBeCloseTo(1.9);
  expect(singleRowQueryScale(fields, 900, 100)).toBe(2);
  expect(singleRowQueryScale(fields, 10000, 100)).toBe(2);
  expect(singleRowQueryScale(fields, 590, 100)).toBe(1.2);
  expect(singleRowQueryScale(fields, 500, 100)).toBe(1);
  expect(singleRowQueryScale(fields, 300, 100)).toBe(1);
  expect(singleRowQueryScale([{ width: 200, fixed: true }], 1000, 100)).toBe(1);
  expect(singleRowQueryScale([], 1000, 100)).toBe(1);
});

it('自然范围按完整格式、分隔符及图标测宽，日期时间不再被日期宽度两倍下限撑宽', () => {
  const measure = (text: string) => text.length * 8;
  const date = naturalQueryRangeWidth('date', measure);
  const datetime = naturalQueryRangeWidth('datetime', measure);
  expect(date).toBeGreaterThan(measure('2000-12-31 至 2000-12-31'));
  expect(datetime).toBeGreaterThan(measure('2000-12-31 23:59:59 至 2000-12-31 23:59:59'));
  expect(datetime).toBeLessThan(date * 2);
  expect(naturalQueryRangeWidth(undefined, measure)).toBe(datetime);
  expect(naturalQueryRangeWidth('unknown', measure)).toBe(datetime);
  expect(naturalQueryRangeWidth('time', measure)).toBeLessThan(date);
  expect(naturalQuerySingleWidth('date', measure)).toBe(date / 2);
  expect(naturalQuerySingleWidth('datetime', measure)).toBe(datetime / 2);
  expect(naturalQuerySingleWidth('time', measure)).toBe(naturalQueryRangeWidth('time', measure) / 2);
});

it('表头查询按中心点判断多行，不同高度和基线的同一行不算换行', () => {
  const rect = (top: number, bottom: number, left = 0, right = 100) => ({
    top,
    bottom,
    left,
    right,
  });
  expect(inlineQueryRectsSpanMultipleRows([])).toBe(false);
  expect(
    inlineQueryRectsSpanMultipleRows([
      rect(10, 46),
      rect(12, 42),
      rect(11, 45),
    ]),
  ).toBe(false);
  expect(
    inlineQueryRectsSpanMultipleRows([rect(10, 46), rect(56, 92)]),
  ).toBe(true);
  // 自定义按钮组内部的第二行：即使外层字段仍占一个盒子，也要回退。
  expect(
    inlineQueryRectsSpanMultipleRows([
      rect(10, 30, 0, 60),
      rect(34, 54, 0, 60),
      rect(12, 42, 70, 120),
    ]),
  ).toBe(true);
});

it('表头查询可见控件越过容器左右边界时判定越界', () => {
  const bounds = { top: 0, bottom: 40, left: 0, right: 300 };
  expect(
    inlineQueryRectsOverflowHorizontally(
      [{ top: 0, bottom: 36, left: 0, right: 300 }],
      bounds,
    ),
  ).toBe(false);
  expect(
    inlineQueryRectsOverflowHorizontally(
      [{ top: 0, bottom: 36, left: 0, right: 302 }],
      bounds,
    ),
  ).toBe(true);
  expect(
    inlineQueryRectsOverflowHorizontally(
      [{ top: 0, bottom: 36, left: -2, right: 100 }],
      bounds,
    ),
  ).toBe(true);
  expect(inlineQueryRectsOverflowHorizontally([], bounds)).toBe(false);
});

it('切换展开按钮不改变其他按钮的真实宽度基准，支持无间距、缩放和单独展开', async () => {
 const {queryActionSizes}=await import('../crud-query-layout');
 const actions=[{width:63.796875,margin:0}];
 const disclosure={width:24,margin:0,toggle:true};
 expect(queryActionSizes(actions,0,1,1).base).toBe(63.796875);
 expect(queryActionSizes([...actions,disclosure],0,1,1)).toEqual({base:63.796875,disclosure:24});
 expect(queryActionSizes([disclosure],8,1,1)).toEqual({base:0,disclosure:24});
 expect(queryActionSizes([{width:128,margin:4},{width:48,margin:2,toggle:true}],8,2,1)).toEqual({base:68,disclosure:34});
});
