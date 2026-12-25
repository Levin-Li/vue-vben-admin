import type { DetailDisplayEntry } from './detail-display';
import type { CrudFieldConfig } from './types';
import type {
  ColumnBeautifyDisplay,
  ListBeautifyCellConfig,
  ListBeautifyDisplay,
} from './list-beautify';

import { formatDetailDisplayValue } from './detail-display';
import { resolveListBeautifyMode } from './list-beautify';

/** 按字段键继承列表元数据，详情标题别名不改变预设，专用显示继续优先。 */
export function resolveDetailListBeautifyConfig(
  entry: DetailDisplayEntry,
  listField?: CrudFieldConfig,
  column?: { title?: string; beautifyDisplay?: ColumnBeautifyDisplay },
  listDisplay?: ListBeautifyDisplay,
): ListBeautifyCellConfig | undefined {
  const field = listField
    ? {
        ...entry.field,
        ...listField,
        options: entry.field?.options ?? listField.options,
      }
    : entry.field;
  if (
    entry.summaryId ||
    entry.summaryParts ||
    entry.field?.detailFormatter ||
    field?.userOrgSummary ||
    field?.complexValue ||
    /(?:url|link)$/i.test(entry.key) ||
    /链接|入口|回调|网址/.test(field?.label || entry.label) ||
    /^https?:\/\//i.test(String(entry.value)) ||
    !['scalar', 'array'].includes(entry.kind) ||
    [
      'tenant',
      'org-tree-select',
      'user-select',
      'role-select',
      'file',
      'image',
      'json',
      'html',
      'qrcode',
      'code',
      'css',
      'cron',
      'password',
    ].includes(field?.type || '')
  )
    return;
  const config: ListBeautifyCellConfig = {
    field,
    title: column?.title || listField?.label || entry.label,
    value: entry.value,
    listDisplay,
    columnDisplay: column?.beautifyDisplay ?? field?.beautifyDisplay,
    maxItems: Number.POSITIVE_INFINITY,
    formatValue: (value) =>
      formatDetailDisplayValue({ ...entry, kind: 'scalar', value }),
  };
  return resolveListBeautifyMode(config) === 'none' ? undefined : config;
}
