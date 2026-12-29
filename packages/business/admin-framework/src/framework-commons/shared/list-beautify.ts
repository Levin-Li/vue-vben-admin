import type { SelectOption } from '../api';
import type { CrudFieldConfig } from './types';

import { choiceSource } from './choice-source';
import { isCrudBooleanField } from './crud-boolean-display';

export type ListBeautifyDisplay = 'default' | 'off';
export type ColumnBeautifyDisplay = 'default' | 'on';
export type ListBeautifyMode = 'name' | 'none' | 'tag';
export type ListBeautifyColumnType =
  | 'boolean'
  | 'enum'
  | 'dictionary'
  | 'other';
export type ListBeautifyTone = 'normal' | 'success' | 'failure';
export type ListBeautifyValue =
  | boolean
  | number
  | string
  | {
      value: boolean | number | string;
      /** 既有选项映射或格式化文案，仅用于状态语义，不参与哈希。 */
      label?: string;
    };

/** 列表和详情共用同一渲染契约；详情可显示完整多值。 */
export interface ListBeautifyCellConfig {
  columnDisplay?: ColumnBeautifyDisplay;
  columnType?: ListBeautifyColumnType;
  field?: CrudFieldConfig;
  formatValue?: (value: unknown) => string;
  listDisplay?: ListBeautifyDisplay;
  loading?: boolean;
  /** 列表沿用该列原有换行/截断策略的最大行数；详情不传，保留完整展示。 */
  maxLines?: number;
  maxItems?: number;
  options?: SelectOption[];
  title: string;
  value: unknown;
}

export interface ListBeautifyPreset {
  booleanValue?: boolean;
  colorIndex?: number;
  dotted: boolean;
  filled: boolean;
  index?: number;
  styleIndex: number;
  tone: ListBeautifyTone;
}

/** 枚举/字典来源优先，不能仅因两个选项或布尔编码误判成布尔列。 */
export function getListBeautifyColumnType(
  field?: CrudFieldConfig,
  options?: readonly SelectOption[],
): ListBeautifyColumnType {
  // 来源由加载器或当前结果携带，不能写回共享字段，避免跨页面、租户或请求串用。
  const source = field?.loadOptions?.optionSource ??
    choiceSource(options) ?? choiceSource(field?.options);
  if (source === 'enum' || source === 'dictionary') return source;
  if (isCrudBooleanField(field)) return 'boolean';
  if (!field || source === 'remote') return 'other';
  if (Array.isArray(field.options) ||
    (field.type === 'select' && !field.loadOptions && !field.remoteSearch))
    return 'enum';
  return 'other';
}

/** 顺序属于持久展示契约，不能按加载顺序重排或随意增删。 */
export const LIST_BEAUTIFY_COLORS = [
  '晴蓝',
  '湖蓝',
  '薄荷',
  '翠绿',
  '草绿',
  '明黄',
  '蜜橙',
  '珊瑚',
  '樱粉',
  '丁香',
] as const;
export const LIST_BEAUTIFY_STYLES = [
  '空心',
  '实心',
  '空心带点',
  '实心带点',
] as const;
export const LIST_BEAUTIFY_TONE_COLORS = {
  normal: [0, 1, 2, 9],
  success: [3, 4],
  failure: [5, 6, 7, 8],
} as const;

function statusTone(label: string): ListBeautifyTone {
  const text = label.replace(/([a-z\d])([A-Z])/g, '$1 $2').replaceAll('_', ' ');
  const scoped = text
    .replace(
      /(?:无|没有|未发生)(?:任何)?(?:失败|错误|异常)|(?:尚未|未)(?:过期|失效)/g,
      '',
    )
    .replace(/\b(?:no|without)\s+(?:errors?|failures?)\b/gi, '');
  const failure =
    /失败|错误|异常|拒绝|驳回|不通过|未通过|超时|失效|过期|无效|不可用|不正常|非正常|\b(?:fail|failed|failure|error|rejected|denied|timeout|expired|invalid|unavailable)\b/i.test(
      scoped,
    );
  // 明确失败/错误优先；未达成、等待和关闭等不因局部词语误标成功。
  if (failure) return 'failure';
  if (
    /(?:未|待|不|没(?:有)?)(?:成功|完成|启用|生效|支付|发布)|等待|待审核|待处理|待支付|待发布|处理中|审核中|申请中|执行中|草稿|关闭|停用|禁用|离线|取消|撤销|\b(?:pending|waiting|processing|draft|disabled|offline|closed|cancelled|canceled|not)\b/i.test(
      text,
    )
  )
    return 'normal';
  return /成功|通过|完成|正常|启用|有效|生效|在线|可用|已支付|已发布|\b(?:success|succeeded|approved|completed|passed|active|enabled|valid|online|available)\b/i.test(
    scoped,
  )
    ? 'success'
    : 'normal';
}

export function isFiniteChoiceField(
  field?: CrudFieldConfig,
  options?: readonly SelectOption[],
): boolean {
  return getListBeautifyColumnType(field, options) !== 'other';
}

/** 标题以名称/姓名/用户名/组织/人员/部门/机构/公司/员工/成员结尾时默认启用首字名称样式，保留 xxx名称。 */
export function isListNameTitle(title: string) {
  return /(?:名称|姓名|用户名|组织|人员|部门|机构|公司|员工|成员)$/.test(title.trim());
}

/** 只识别已声明的选项来源；普通字段仅在列级显式开启时装饰。 */
export function resolveListBeautifyMode({
  columnDisplay,
  columnType,
  field,
  options,
  listDisplay,
  title,
}: {
  columnDisplay?: ColumnBeautifyDisplay;
  columnType?: ListBeautifyColumnType;
  field?: CrudFieldConfig;
  options?: readonly SelectOption[];
  listDisplay?: ListBeautifyDisplay;
  title: string;
}): ListBeautifyMode {
  const forced = columnDisplay === 'on';
  if (listDisplay === 'off' && !forced) return 'none';
  if ((columnType ?? getListBeautifyColumnType(field, options)) !== 'other')
    return 'tag';
  if (isListNameTitle(title)) return 'name';
  return forced ? 'tag' : 'none';
}

/** 跨列表和详情共用的链接字段排除，避免两处资格判断漂移。 */
export function isListBeautifyLinkField(
  field: CrudFieldConfig | undefined,
  value: unknown,
): boolean {
  if (!field || value === null || value === undefined || value === '') {
    return false;
  }

  return (
    /(?:url|link)$/i.test(field.key) ||
    /链接|入口|回调|网址/.test(field.label) ||
    /^https?:\/\//i.test(String(value))
  );
}

/**
 * 列表和详情共用的可标签化资格。
 *
 * 资格只读取列表字段、已授权的列表选项来源与显示设置；详情附加的 options 仅用于文案，
 * 不能作为有限选项证据（普通详情字段也会携带空数组）。
 */
export function isListBeautifyCellEligible(
  config: ListBeautifyCellConfig,
): boolean {
  const field = config.field;
  if (
    !field ||
    config.loading ||
    !config.title.trim() ||
    field.userOrgSummary ||
    field.complexValue ||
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
    ].includes(field.type || '') ||
    isListBeautifyLinkField(field, config.value)
  ) {
    return false;
  }
  const values = Array.isArray(config.value) ? config.value : [config.value];
  return (
    resolveListBeautifyMode(config) !== 'none' &&
    values.some(
      (value) =>
        isListBeautifyScalar(value) &&
        (!isCrudBooleanField(field) || typeof value === 'boolean'),
    )
  );
}

/** 缺值和短横线占位符只作普通文本，不能生成装饰。0、false 保留。 */
export function isListBeautifyEmptyValue(value: unknown): boolean {
  return value == null ||
    (typeof value === 'string' && ['', '-'].includes(value.trim()));
}

/** 租户列的真实展示值由 tenantName 提供，不能被通用的虚拟列空值占位拦截。 */
export function isCrudEmptyTableCellPlaceholder(
  field: CrudFieldConfig | undefined,
  value: unknown,
): boolean {
  return field?.type !== 'tenant' && isListBeautifyEmptyValue(value);
}

export function isListBeautifyScalar(
  value: unknown,
): value is boolean | number | string {
  return (
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value)) ||
    (typeof value === 'string' && !isListBeautifyEmptyValue(value))
  );
}

/** 列名、值类型和原始值使用无歧义组合键，同列同值跨刷新、排序保持稳定。 */
export function getListBeautifyPreset(
  title: string,
  value: ListBeautifyValue,
  columnType: ListBeautifyColumnType,
): ListBeautifyPreset {
  const columnTitle = title.trim();
  if (!columnTitle) throw new Error('标签化显示需要非空列名');
  if (!['boolean', 'enum', 'dictionary', 'other'].includes(columnType)) {
    throw new Error('标签化显示需要明确的列类型');
  }
  const rawValue = typeof value === 'object' ? value.value : value;
  const label =
    typeof value === 'object'
      ? (value.label ?? String(rawValue))
      : String(rawValue);
  if (!isListBeautifyScalar(rawValue))
    throw new Error('标签化显示需要非空标量列值');
  if (columnType === 'boolean') {
    if (typeof rawValue !== 'boolean') throw new Error('布尔列需要真实布尔值');
    return {
      booleanValue: rawValue,
      dotted: true,
      filled: true,
      styleIndex: 3,
      tone: rawValue ? 'success' : 'normal',
    };
  }
  const input = JSON.stringify([columnTitle, typeof rawValue, rawValue]);
  let hash = 0;
  for (let index = 0; index < input.length; index += 1) {
    hash = (31 * hash + input.charCodeAt(index)) >>> 0;
  }
  const state = columnType !== 'other' && /状态$/.test(columnTitle);
  const tone = state ? statusTone(label) : 'normal';
  const filled = hash % 2 === 1;
  const styleIndex = (state ? 2 : 0) + (filled ? 1 : 0);
  const decorativeName = columnType === 'other' && isListNameTitle(columnTitle);
  const pool: readonly number[] = decorativeName
    ? LIST_BEAUTIFY_COLORS.map((_, index) => index)
    : LIST_BEAUTIFY_TONE_COLORS[tone];
  const colorIndex = pool[Math.floor((hash % 40) / 4) % pool.length]!;
  return {
    colorIndex,
    dotted: state,
    filled,
    index: colorIndex * 4 + styleIndex,
    styleIndex,
    tone,
  };
}

const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' });
export function getListNameInitial(value: string): string {
  return (
    segmenter.segment(value.trim())[Symbol.iterator]().next().value?.segment ??
    ''
  );
}
