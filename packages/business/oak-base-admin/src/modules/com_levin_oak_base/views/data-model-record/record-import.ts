import type { DataModelField } from '../../api/data-model-service';

import { buildExcelXlsx, downloadExcelXlsx } from '@levin/admin-framework/framework-commons/shared/crud-file-export';
import { toCrudField } from './record-fields';

// 表头与公共 CRUD 的列映射一致，模板不带系统列、示例记录或身份值。
export function downloadRecordTemplate(title: string, fields: DataModelField[]) {
  const bytes = buildExcelXlsx({
    fields: fields.map(toCrudField),
    records: [],
    getFieldHeader: (field) => field.label,
    formatCellValue: () => '',
  });
  downloadExcelXlsx(bytes, title + '_导入模板.xlsx');
}

// 只接受 CREATE 契约中的业务列。先逐行预检再提交，避免清空未映射的默认值。
export function importValues(
  fields: DataModelField[],
  rows: Record<string, unknown>[],
) {
  const allowed = new Map(fields.map((field) => [field.name, field]));
  return rows.map((row, index) => {
    const values: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(row)) {
      const field = allowed.get(name);
      if (!field) throw new Error(`本批第 ${index + 1} 条存在不可导入的列`);
      if (value == null || value === '') continue;

      // 日期和金额保持原字符串，避免浮点舍入。关联值使用目标记录标识。
      if (['MONEY','DECIMAL','INTEGER','BIG_INTEGER'].includes(field.type)) {
        const valid = ['MONEY','DECIMAL'].includes(field.type)
          ? /^[-+]?\d+(?:\.\d+)?$/.test(String(value))
          : /^[-+]?\d+$/.test(String(value));
        if (!valid) throw new Error(`本批第 ${index+1} 条的${field.title}格式错误`);
      }
      values[name] = value;
    }
    for (const field of fields) {
      if (!field.nullable && field.defaultValue == null && !Object.hasOwn(values,field.name))
        throw new Error(`本批第 ${index+1} 条缺少${field.title}`);
    }
    return values;
  });
}
