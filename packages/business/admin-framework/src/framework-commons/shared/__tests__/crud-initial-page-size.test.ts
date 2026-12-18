import { reactive } from 'vue';

import { expect, it } from 'vitest';

import { initialPageSize, tabPageSizes } from '../crud-initial-page-size';

it.each([
  [0, 10],
  [9, 10],
  [14, 10],
  [15, 15],
  [19, 15],
  [23, 20],
  [25, 25],
  [38, 30],
  [40, 40],
  [52, 50],
  [99, 50],
  [100, 100],
  [183, 100],
])('容量为 %i 行时首个请求选择 %i 条', (rows, expected) => {
  expect(initialPageSize(rows * 42, 42)).toBe(expected);
});

it('临界高度向下选档，无测量结果时仅接受固定档位', () => {
  expect(initialPageSize(635, 42.4)).toBe(10);
  expect(initialPageSize(636, 42.4)).toBe(15);
  expect(initialPageSize(0, 42, 23)).toBe(10);
  expect(initialPageSize(0, 42, 20)).toBe(20);
  expect(initialPageSize(1000, 42, 50)).toBe(20);
  expect(initialPageSize(1000, Number.NaN)).toBe(10);
});

it('同一标签更新或重挂载保留，关闭他页不影响，关闭本页后重新测算', () => {
  const store = reactive({
    tabs: ['a', 'b'],
    getTabByKey(key: string) {
      return this.tabs.includes(key);
    },
  });
  const a = tabPageSizes(store, 'a');
  a.set('first', 25);
  expect(tabPageSizes(store, 'b').size).toBe(0);
  store.tabs = ['a'];
  expect(tabPageSizes(store, 'a').get('first')).toBe(25);
  expect(a.has('second')).toBe(false);
  store.tabs = [];
  store.tabs = ['a'];
  expect(tabPageSizes(store, 'a').size).toBe(0);
});
