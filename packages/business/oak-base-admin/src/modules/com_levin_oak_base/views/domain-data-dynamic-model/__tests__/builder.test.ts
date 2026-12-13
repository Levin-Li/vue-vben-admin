import { describe, expect, it } from 'vitest';
import {
  addOption,
  newModelKey,
  templateFields,
  copyStructure,
} from '../builder';
import type { DataModelDefinition } from '../../../api/data-model-service';
import { validLinks } from '../../data-model-record/relations';
import { validateFixedOptions } from '../field-options';
describe('引导创建', () => {
  it('模板有独立编号和可用联动，删除中间选项后不与现有值重复', () => {
    const fields = templateFields('purchase');
    expect(validLinks(fields)).toBe(true);
    expect(newModelKey()).toMatch(/^[a-z][a-z0-9_]{0,47}$/);
    const status = fields.find((f) => f.name === 'status')!;
    status.options!.splice(1, 1);
    addOption(status);
    status.options!.at(-1)!.label = '待确认';
    expect(validateFixedOptions(status)).toBeUndefined();
    expect(
      templateFields('purchase').find((f) => f.name === 'status')!.options![1]!
        .label,
    ).toBe('已通过');
  });
  it('复制仅携带结构，清理动态选项数据，不携带授权或隐藏规则', () => {
    const original = {
      key: 'old',
      ownerId: 'other',
      fields: [
        {
          name: 'x',
          optionSource: 'DICT',
          optionRef: 'status',
          options: [{ value: '1', label: '旧' }],
        },
      ],
      operationDefinitions: [{ hiddenConditions: { orgId: 'currentOrgId' } }],
    } as unknown as DataModelDefinition;
    const clone = copyStructure(original);
    expect(Object.keys(clone).sort()).toEqual(['fields', 'permissionGroups']);
    expect(clone.fields[0]?.options).toBeUndefined();
    expect(original.fields[0]?.options).toHaveLength(1);
  });
});
