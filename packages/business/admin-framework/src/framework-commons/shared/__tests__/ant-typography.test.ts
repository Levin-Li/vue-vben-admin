import { theme } from 'ant-design-vue';
import { describe, expect, it } from 'vitest';

import { antControlTheme } from '../ant-control-theme';
import { antTypography } from '../ant-typography';
import {
  operationWidth,
  reconcileCrudPageDisplayHeaders,
} from '../crud-page-display';

it('默认尺寸不变，主题只随基础字号变化', () => {
  expect(antTypography(15)).toEqual({ fontSize: 14, controlHeight: 30 });
  expect(antTypography(16)).toEqual({ fontSize: 14, controlHeight: 32 });
  expect(antTypography(18)).toEqual({ fontSize: 15.75, controlHeight: 36 });
  expect(antTypography(22)).toEqual({ fontSize: 19.25, controlHeight: 44 });
  expect(antTypography(Number.NaN)).toEqual(antTypography(16));
});
it('只拓宽自动操作列，窄容器限制增量，不改变手动选择', () => {
  expect(operationWidth(undefined, 16, 1600)).toBe(220);
  expect(operationWidth('auto', 22, 1600)).toBe(303);
  expect(operationWidth(undefined, 22, 1000)).toBe(270);
  expect(operationWidth(undefined, 22, 600)).toBe(220);
  expect(operationWidth(220, 22, 1600)).toBe(220);
  expect(operationWidth(275, 18, 600)).toBe(275);
});

it('重复打开设置后保留明确填写的 220，清空后恢复自动', () => {
  const reconcile = (width?: number) =>
    reconcileCrudPageDisplayHeaders([{ key: '__actions', width }], [], {
      includeOperationColumn: true,
    })[0];
  expect(reconcile(220)?.width).toBe(220);
  expect(operationWidth(reconcile()?.width, 22, 1600)).toBe(303);
});

it('提高正文下限时控件预留行高，旧偏好及非法输入回退或限幅', () => {
  expect(antTypography(16, 18)).toEqual({ fontSize: 18, controlHeight: 42 });
  expect(antTypography(22, 18).fontSize).toBe(19.25);
  expect(antTypography(15, 13).fontSize).toBe(14);
  expect(antTypography(15, 99).fontSize).toBe(18);
  expect(antTypography(15, Number.NaN).fontSize).toBe(14);
});

describe('公共控件尺寸', () => {
  it.each([true, false])(
    '普通和紧凑模式分别继承设计比例，compact=%s',
    (compact) => {
      const build = (root: number, radius: number) => {
        const { algorithm, token } = antControlTheme(root, 14, compact);
        return algorithm({
          ...theme.defaultSeed,
          ...token,
          borderRadius: root * radius,
        });
      };
      for (const radius of [0, 0.25, 0.5, 0.75, 1]) {
        const normal = build(16, radius);
        for (const root of [18, 22.5, 24, 32]) {
          const large = build(root, radius);
          for (const key of [
            'controlHeight',
            'controlHeightLG',
            'controlHeightSM',
            'sizeMS',
            'sizeXS',
            'sizeLG',
            'borderRadius',
            'borderRadiusSM',
            'borderRadiusXS',
            'borderRadiusLG',
            'borderRadiusOuter',
          ] as const) {
            expect(large[key], key).toBeCloseTo((normal[key] * root) / 16);
          }
          expect(large.lineWidth).toBe(1);
        }
      }
    },
  );

  it('高正文下限只增加文字及必要高度，圆角仍跟随所选根字号', () => {
    const { algorithm, token } = antControlTheme(16, 18, false);
    const result = algorithm({
      ...theme.defaultSeed,
      ...token,
      borderRadius: 8,
    });
    expect(result).toMatchObject({
      fontSize: 18,
      controlHeight: 42,
      borderRadius: 8,
      sizeMS: 16,
    });
    expect(antControlTheme(Number.NaN, 14, false).token).toEqual(
      antControlTheme(16, 14, false).token,
    );
  });
});

it.each([true, false])(
  '单行控件默认统一 2.25rem，普通按钮及多行规则保持原契约，compact=%s',
  (compact) => {
    for (const root of [16, 18, 22, 32]) {
      const result = antControlTheme(root, 14, compact);
      for (const name of [
        'Form',
        'Input',
        'AutoComplete',
        'InputNumber',
        'Select',
        'TreeSelect',
        'Cascader',
        'DatePicker',
      ] as const) {
        expect(result.components[name].controlHeight).toBe(2.25 * root);
      }
      expect(result.components.Input.controlHeight).toBe(2.25 * root);
      expect(result.token.controlHeight).toBe(2 * root);
    }
  },
);
