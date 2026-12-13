import type {
  DataModelField,
  DataModelDefinition,
} from '../../api/data-model-service';
import { cloneDataModelDto } from './field-table';

export function newModelKey() {
  const bytes = crypto.getRandomValues(new Uint32Array(3));
  return 'model_' + Array.from(bytes, (n) => n.toString(36)).join('');
}
export function templateFields(kind: string): DataModelField[] {
  const field = (
    name: string,
    title: string,
    type: DataModelField['type'] = 'STRING',
  ): DataModelField => ({
    name,
    key: name,
    title,
    type,
    nullable: true,
    queryEnabled: true,
    listEnabled: true,
    detailEnabled: true,
    createEnabled: true,
    editEnabled: true,
    queryOperators: ['EQ'],
    ...(type === 'STRING'
      ? { length: 128 }
      : type === 'MONEY'
        ? { precision: 18, scale: 2 }
        : {}),
  });
  if (kind === 'purchase')
    return [
      { ...field('item', '采购物品'), nullable: false },
      field('amount', '申请金额', 'MONEY'),
      field('applied', '申请日期', 'DATE'),
      {
        ...field('department', '申请部门', 'TEXT'),
        relation: { target: 'ORG', label: 'name' },
      },
      {
        ...field('applicant', '申请人', 'TEXT'),
        relation: {
          target: 'USER',
          label: 'name',
          rule: {
            mode: 'MATCH',
            source: 'FIELD',
            field: 'orgId',
            ref: 'department',
          },
        },
      },
      {
        ...field('status', '审批状态'),
        optionSource: 'FIXED',
        options: [
          { label: '待审核', value: '1' },
          { label: '已通过', value: '2' },
          { label: '未通过', value: '3' },
        ],
        defaultValue: '1',
      },
      {
        ...field('note', '备注', 'TEXT'),
        queryEnabled: false,
        listEnabled: false,
      },
    ];
  if (kind === 'asset')
    return [
      field('asset', '资产名称'),
      field('serial', '资产编号'),
      field('received', '领用日期', 'DATE'),
      {
        ...field('holder', '领用人', 'TEXT'),
        relation: { target: 'USER', label: 'name' },
      },
    ];
  return [];
}
export function copyStructure(source: DataModelDefinition) {
  return cloneDataModelDto({
    fields: source.fields.map((f) => {
      const field = { ...f };
      if (field.optionSource !== 'FIXED') delete field.options;
      return field;
    }),
    permissionGroups: source.permissionGroups || [],
  });
}
export function addOption(field: DataModelField) {
  const options = (field.options ||= []);
  let n = 1;
  while (options.some((o) => String(o.value) === String(n))) n++;
  const value =
    field.type === 'BOOLEAN'
      ? !options.some((o) => o.value === true)
      : field.type === 'INTEGER'
        ? n
        : String(n);
  options.push({ label: '', value });
}
export function sample(field: DataModelField) {
  if (field.options?.length)
    return (
      field.options.find((o) => o.value === field.defaultValue)?.label ||
      field.options[0]?.label
    );
  if (field.relation) return '示例' + field.title;
  if (field.defaultValue !== undefined && field.defaultValue !== null)
    return String(field.defaultValue);
  switch (field.type) {
    case 'MONEY':
      return '1,200.00';
    case 'DECIMAL':
    case 'INTEGER':
    case 'BIG_INTEGER':
      return '12';
    case 'DATE':
      return '2026-12-13';
    case 'DATETIME':
      return '2026-12-13 09:30';
    case 'TIME':
      return '09:30';
    case 'BOOLEAN':
      return '是';
    default:
      return '示例' + field.title;
  }
}
