import type { CrudPageDisplayConfig } from './types';

import { DESIGN_ROOT_SIZE } from '@vben-core/foundation/shared/utils';

type List = NonNullable<CrudPageDisplayConfig['list']>;
type LengthKey =
  | 'defaultMaxColumnWidth'
  | 'defaultMinColumnWidth'
  | 'maxWidth'
  | 'minWidth'
  | 'width';
type StoredWidths<T> = {
  [K in keyof T]: K extends LengthKey ? string | T[K] : T[K];
};
type StoredConfig = Omit<CrudPageDisplayConfig, 'list'> & {
  list?: StoredWidths<Omit<List, 'actions' | 'headers'>> & {
    actions?: StoredWidths<NonNullable<List['actions']>[number]>[];
    headers: StoredWidths<List['headers'][number]>[];
  };
};

// 旧配置使用的是未放大的基准像素。不能用实际根字号倒推，否则不同屏幕会写回不同值。
export function displayBaseSize() {
  if (typeof document === 'undefined') return DESIGN_ROOT_SIZE;
  const value = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue(
      '--font-size-base',
    ),
  );
  return value > 0 && Number.isFinite(value) ? value : DESIGN_ROOT_SIZE;
}

const lengthPattern = /^(\d+(?:\.\d+)?|\.\d+)(rem|px|%|vh|vw|vmin|vmax)?$/i;
const round = (n: number) => Number(n.toFixed(6));

export function modalInput(value?: string) {
  const match = value?.trim().match(lengthPattern);
  if (!match || match[2]?.toLowerCase() === 'px') return;
  const n = Number(match[1]);
  if (n > 0 && Number.isFinite(n))
    return `${n}${match[2]?.toLowerCase() || 'rem'}`;
}

function legacyWidth(value: unknown, base: number) {
  if (value === 'auto') return value;
  const match = String(value).trim().match(lengthPattern);
  if (!match || (match[2] && !/^(?:px|rem)$/i.test(match[2]))) return;
  const n = Number(match[1]);
  if (!Number.isFinite(n)) return;
  return match[2]?.toLowerCase() === 'rem' ? n : round(n / base);
}

// 只复制有尺寸的层级，绝不递归替换脚本、默认值或业务数据中的数字。
function mapWidths(
  config: StoredConfig,
  convert: (value: unknown) => number | string | undefined,
): StoredConfig {
  if (!config.list) return { ...config };
  const list = { ...config.list };
  for (const key of [
    'defaultMinColumnWidth',
    'defaultMaxColumnWidth',
  ] as const) {
    if (key in list) list[key] = convert(list[key]);
  }
  function row<
    T extends {
      maxWidth?: number | string;
      minWidth?: number | string;
      width?: number | string;
    },
  >(item: T) {
    const copy = { ...item };
    for (const key of ['width', 'minWidth', 'maxWidth'] as const) {
      if (key in item) copy[key] = convert(item[key]);
    }
    return copy;
  }
  list.headers = (list.headers ?? []).map((item) => row(item));
  if (list.actions) list.actions = list.actions.map((item) => row(item));
  return { ...config, list };
}

function mapModals(
  config: StoredConfig,
  convert: (s: string) => string | undefined,
) {
  for (const key of ['create', 'edit', 'detail'] as const) {
    const view = config[key];
    if (!view) continue;
    const copy = { ...view };
    for (const prop of ['modalMaxWidth', 'modalMaxHeight'] as const) {
      if (view[prop] !== undefined && view[prop] !== null)
        copy[prop] = convert(String(view[prop]).trim());
    }
    config[key] = copy;
  }
}

// 编辑模型的列宽数字表示 rem，控件模型的列宽数字表示布局像素。
export function readDisplayRem(
  config: StoredConfig,
  base = displayBaseSize(),
): CrudPageDisplayConfig {
  const result = mapWidths(config, (v) =>
    typeof v === 'number' && v <= 0 ? v : legacyWidth(v, base),
  );
  mapModals(result, (value) => {
    const width = legacyWidth(value, base);
    return typeof width === 'number' ? `${width}rem` : value;
  });
  return result as CrudPageDisplayConfig;
}

export function saveDisplayRem(config: CrudPageDisplayConfig): StoredConfig {
  const result = mapWidths(config, (value) => {
    if (value === 'auto') return value;
    if (typeof value !== 'number' || !Number.isFinite(value)) return;
    return value > 0 ? `${value}rem` : value;
  });
  mapModals(result, modalInput);
  return result;
}

export function runtimeDisplaySizes(
  config: CrudPageDisplayConfig,
  root: number,
): CrudPageDisplayConfig {
  const layout = mapWidths(config, (value) => {
    if (value === 'auto') return value;
    if (typeof value !== 'number') return;
    return value > 0 ? round(value * root) : value;
  }) as CrudPageDisplayConfig;
  // 按钮原生支持 rem，不走表格数字宽度路径。
  if (layout.list) layout.list.actions = config.list?.actions;
  return layout;
}
