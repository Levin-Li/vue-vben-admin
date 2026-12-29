import type { DetailDisplayEntry } from './detail-display';
import type { CrudFieldConfig } from './types';
import type {
  ColumnBeautifyDisplay,
  ListBeautifyCellConfig,
  ListBeautifyDisplay,
} from './list-beautify';

import { formatDetailDisplayValue } from './detail-display';
import { getListBeautifyColumnType, isListBeautifyCellEligible } from './list-beautify';

/**
 * 按字段键继承列表元数据，详情标题别名不改变预设。
 *
 * 详情只有存在对应列表字段且通过列表同一套资格判断时才标签化；详情附加的
 * options（普通字段也会带空数组）只用于展示文案与说明，不能作为有限选项证据。
 */
export function resolveDetailListBeautifyConfig(
  entry: DetailDisplayEntry,
  listField?: CrudFieldConfig,
  column?: { title?: string; taggingDisplay?: ColumnBeautifyDisplay },
  listDisplay?: ListBeautifyDisplay,
  loading = false,
  listOptions?: CrudFieldConfig['options'],
): ListBeautifyCellConfig | undefined {
  if (!listField) return;

  if (
    entry.summaryId ||
    entry.summaryParts ||
    entry.field?.detailFormatter ||
    !['scalar', 'array'].includes(entry.kind)
  )
    return;
  const config: ListBeautifyCellConfig = {
    field: listField,
    columnType: getListBeautifyColumnType(listField, listOptions),
    options: entry.field?.options ?? listField.options,
    title: column?.title || listField.label || entry.label,
    value: entry.value,
    listDisplay,
    columnDisplay: column?.taggingDisplay ?? listField.taggingDisplay,
    loading,
    maxItems: Number.POSITIVE_INFINITY,
    formatValue: (value) =>
      formatDetailDisplayValue({ ...entry, kind: 'scalar', value }),
  };
  return isListBeautifyCellEligible(config) ? config : undefined;
}
