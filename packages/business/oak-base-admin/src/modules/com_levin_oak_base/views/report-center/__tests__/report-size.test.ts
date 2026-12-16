import { expect, it } from 'vitest';

import { cardSize, changeHeight, validHeight } from '../report-size';

it('切换时清除旧值，正小数和高卡片都可以保存', () => {
  const item: Parameters<typeof changeHeight>[0] = {};
  changeHeight(item, 'REM');
  expect(item.heightRem).toBe(24);
  for (const n of [0, -1, Number.NaN, Infinity])
    expect(validHeight({ heightMode: 'REM', heightRem: n })).toBe(false);
  item.heightRem = 72.375;
  expect(validHeight(item)).toBe(true);
  expect(cardSize(item, false).height).toBe('72.375rem');
  changeHeight(item, 'FILL');
  expect(item).toEqual({ heightMode: 'FILL' });
  expect(cardSize(item, true).height).toBe('100%');
  expect(cardSize(item, false).height).toBeUndefined();
  expect(validHeight({ heightMode: 'FILL', heightRem: 12 })).toBe(false);
  changeHeight(item, 'AUTO');
  expect(cardSize(item, true).plot).toBe('16.25rem');
  expect(cardSize(item, true, true).plot).toBe('11.25rem');
});
