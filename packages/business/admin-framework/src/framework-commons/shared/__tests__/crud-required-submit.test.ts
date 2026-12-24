import { describe, expect, it } from 'vitest';
import {
  requiredSubmitModeError,
  requiredSubmitValueError,
  requiredSubmitHidden,
  isRequiredSubmitField,
} from '../crud-required-submit';
import type { CrudFieldConfig } from '../types';

const source: CrudFieldConfig = {
  key: 'count',
  label: '数量',
  type: 'number',
  required: true,
  validator: (v) => (v < 0 ? '不能为负数' : undefined),
};
describe('接口必填提交保护', () => {
  it.each(['create', 'edit'])(
    '%s 必填不提交禁用，隐藏提交与置灰提交验证默认值',
    (view) => {
      for (const config of [
        { key: 'count', hidden: true, submitWhenHidden: true },
        { key: 'count', disabled: true },
      ]) {
        expect(requiredSubmitModeError(source, config, view)).toContain(
          '默认值',
        );
        expect(
          requiredSubmitModeError(
            source,
            { ...config, defaultValue: { value: 0 } },
            view,
          ),
        ).toBeUndefined();
        expect(
          requiredSubmitModeError(
            source,
            { ...config, defaultValue: { value: -1 } },
            view,
          ),
        ).toContain('不能为负数');
        expect(
          requiredSubmitModeError(
            source,
            { ...config, defaultValue: { value: 'bad' } },
            view,
          ),
        ).toContain('格式');
      }
      expect(
        requiredSubmitModeError(source, { key: 'count', hidden: true }, view),
      ).toContain('不能选择不提交');
      expect(
        requiredSubmitHidden(source, { key: 'count', disabled: true }, view),
      ).toBe(true);
    },
  );
  it('false 是合法布尔值，空白及非法类型不可接受', () => {
    const field = {
      ...source,
      type: 'switch' as const,
      valueType: 'boolean' as const,
      validator: undefined,
    };
    expect(requiredSubmitValueError(field, false)).toBeUndefined();
    for (const value of ['', ' ', [], null, undefined, 'invalid'])
      expect(requiredSubmitValueError(field, value)).toBeTruthy();
  });
  it('源视图必填与前端加严分开，保留静态选项与自定义校验', () => {
    const field = {
      ...source,
      required: false,
      requiredByView: { create: true },
    };
    expect(isRequiredSubmitField(field, 'create')).toBe(true);
    expect(isRequiredSubmitField(field, 'edit')).toBe(false);
    expect(
      requiredSubmitHidden(source, { key: 'count', disabled: true }, 'query'),
    ).toBe(false);
    expect(
      requiredSubmitValueError(
        { ...source, options: [{ label: '一', value: 1 }] },
        2,
      ),
    ).toContain('选项');
  });
});
