import { describe, expect, it } from 'vitest';

import {
  isCrudSingleLineTextInputField,
  resolveCrudTextInputSetting,
  trimCrudSingleLineInputValue,
} from '../crud-input-normalization';
import {
  crudQueryFieldHoverTitle,
  hasCrudQueryContent,
} from '../crud-query-field-hint';

describe('公共 CRUD 单行输入去首尾空白', () => {
  it('只对单行文本输入启用，文本域保留原始值', () => {
    expect(isCrudSingleLineTextInputField({ type: 'text' })).toBe(true);
    expect(isCrudSingleLineTextInputField({ type: 'password' })).toBe(true);
    expect(isCrudSingleLineTextInputField({ type: undefined })).toBe(true);
    for (const type of [
      'textarea',
      'string-array',
      'code',
      'html',
      'json',
      'number',
      'date',
      'select',
    ] as const) {
      expect(isCrudSingleLineTextInputField({ type })).toBe(false);
    }
  });

  it('保留中间空格并只去除首尾空白', () => {
    expect(trimCrudSingleLineInputValue('  张 三  ')).toBe('张 三');
    expect(trimCrudSingleLineInputValue('   ')).toBe('');
  });

  it('字段覆盖优先于页面默认，缺省默认开启', () => {
    expect(resolveCrudTextInputSetting(undefined, undefined)).toBe(true);
    expect(resolveCrudTextInputSetting(undefined, false)).toBe(false);
    expect(resolveCrudTextInputSetting(true, false)).toBe(true);
    expect(resolveCrudTextInputSetting(false, true)).toBe(false);
  });
});

describe('查询隐藏标题的悬停提示', () => {
  it('标题隐藏且有内容时才显示原标题', () => {
    expect(crudQueryFieldHoverTitle('名称', false, 'abc')).toBe('名称');
    expect(crudQueryFieldHoverTitle('名称', true, 'abc')).toBeUndefined();
    expect(crudQueryFieldHoverTitle('名称', false, '')).toBeUndefined();
    expect(crudQueryFieldHoverTitle('名称', false, '   ')).toBeUndefined();
    expect(crudQueryFieldHoverTitle('   ', false, 'abc')).toBeUndefined();
  });

  it('按实际值判断内容，覆盖 0、false、数组和对象', () => {
    for (const value of [0, false, ['a'], { id: '1' }, new Date()]) {
      expect(crudQueryFieldHoverTitle('数量', false, value)).toBe('数量');
    }
    for (const value of [undefined, null, [], ['', '  '], {}, { value: '' }]) {
      expect(hasCrudQueryContent(value)).toBe(false);
    }
  });
});
