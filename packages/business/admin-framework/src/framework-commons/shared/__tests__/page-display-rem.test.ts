import { expect, it } from 'vitest';

import {
  modalInput,
  readDisplayRem,
  runtimeDisplaySizes,
  saveDisplayRem,
} from '../page-display-rem';

it('旧值按基础字号解释，保存 REM 后不随偏好和分辨率重复换算', () => {
  const original = {
    version: 1 as const,
    list: {
      headers: [
        { key: 'a', width: 180, minWidth: 80, maxWidth: 320 },
        { key: 'b', width: 'auto' as const },
      ],
      actions: [{ key: 'read', label: '查看', width: 90 }],
      defaultMinColumnWidth: 60,
      defaultMaxColumnWidth: 360,
    },
    create: { fields: [], modalMaxWidth: '960px', modalMaxHeight: '70vh' },
  };
  const rem = readDisplayRem(original, 16);
  expect(rem.list?.headers[0]?.width).toBe(11.25);
  expect(readDisplayRem(original, 20).list?.headers[0]?.width).toBe(9);
  expect(rem.create?.modalMaxWidth).toBe('60rem');
  const stored = saveDisplayRem(rem);
  expect(stored.list?.headers[0]).toMatchObject({
    width: '11.25rem',
    minWidth: '5rem',
    maxWidth: '20rem',
  });
  expect(stored.list?.headers[1]?.width).toBe('auto');
  expect(stored.list?.defaultMinColumnWidth).toBe('3.75rem');
  expect(stored.list?.actions?.[0]?.width).toBe('5.625rem');
  expect(stored.create?.modalMaxHeight).toBe('70vh');
  const next = readDisplayRem(stored, 20);
  expect(saveDisplayRem(next)).toEqual(stored);
  expect(runtimeDisplaySizes(next, 35).list?.headers[0]?.width).toBe(393.75);
  expect(original.list.headers[0]?.width).toBe(180);
});
it('仅转换指定的长度字段，弹窗可输入小数和相对单位', () => {
  expect(modalInput(' 12.25 ')).toBe('12.25rem');
  expect(modalInput('90%')).toBe('90%');
  expect(modalInput('80vw')).toBe('80vw');
  expect(modalInput('')).toBeUndefined();
  expect(modalInput('20px')).toBeUndefined();
  expect(modalInput('Infinity')).toBeUndefined();
  expect(modalInput('0')).toBeUndefined();
  const rem = readDisplayRem(
    {
      version: 1,
      list: {
        headers: [{ key: 'a', width: '144px', order: 99 }],
        actions: [{ key: 'view', label: '查看', minWidth: -1 }],
      },
    },
    18,
  );
  expect(saveDisplayRem(rem).list?.headers[0]).toEqual({
    key: 'a',
    width: '8rem',
    order: 99,
  });
  expect(saveDisplayRem(rem).list?.actions?.[0]?.minWidth).toBe(-1);
});

it('显式清空的上限重开后保留，未设置的旧记录仍沿用默认值', async () => {
  const { resolveCrudPageDisplayDefaults } =
    await import('../crud-page-display');
  const original = {
    version: 1 as const,
    list: { headers: [], defaultMaxColumnWidth: 0 },
  };
  const rem = resolveCrudPageDisplayDefaults(
    readDisplayRem(saveDisplayRem(original), 20),
    false,
    'rem',
  );
  expect(runtimeDisplaySizes(rem, 35).list?.defaultMaxColumnWidth).toBe(0);
  expect(
    resolveCrudPageDisplayDefaults(undefined, false, 'rem').list
      ?.defaultMaxColumnWidth,
  ).toBe(22.5);
});
