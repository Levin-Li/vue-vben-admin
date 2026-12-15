export type InterfaceScale = 'auto' | `${number}`;
export type InterfaceScaleMode = 'auto' | 'custom' | 'off';
export interface InterfaceScalePreference {
  custom: InterfaceScale;
  mode: InterfaceScaleMode;
}

export const interfaceScaleOptions: InterfaceScale[] = [
  'auto',
  ...Array.from(
    { length: 61 },
    (_, index) => String((100 + index * 5) / 100) as InterfaceScale,
  ),
];

// 按浏览器 CSS 视口计算。自定义上限与自动模式的增长系数相互独立。
function viewportRatio(width: number, height: number) {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return 1;
  return Math.max(1, Math.min(width / 1920, height / 1080));
}

function percentFloor(scale: number) {
  return Math.floor(scale * 100 + 1e-8) / 100;
}

export function customScaleLimit(width: number, height: number) {
  return percentFloor(viewportRatio(width, height));
}

/** 保留分段步长，并把末端非整档倍率也提供给用户。 */
export function availableInterfaceScales(maxScale: number): InterfaceScale[] {
  const max = Number.isFinite(maxScale)
    ? Math.max(100, Math.floor(maxScale * 100 + 1e-8))
    : 100;
  const step =
    max <= 200 ? 5 : max <= 300 ? 10 : Math.max(15, Math.ceil(max / 100));
  const result: InterfaceScale[] = [];
  for (let percent = 100; percent < max; percent += step) {
    result.push(String(percent / 100) as InterfaceScale);
  }
  result.push(String(max / 100) as InterfaceScale);
  return result;
}

export function resolveInterfaceScale(
  choice: InterfaceScale,
  width: number,
  height: number,
): number {
  if (choice === 'auto')
    return percentFloor(
      Math.min(2, 1 + (viewportRatio(width, height) - 1) * 0.3),
    );
  return Math.max(1, Math.min(Number(choice), customScaleLimit(width, height)));
}

export function parseInterfaceScale(value: null | string): InterfaceScale {
  if (value === 'auto') return 'auto';
  if (!value || !/^\d+(?:\.\d{1,2})?$/.test(value)) return 'auto';
  const number = Number(value);
  return number >= 1 && Number.isSafeInteger(Math.round(number * 100))
    ? (String(number) as InterfaceScale)
    : 'auto';
}

export function interfaceScaleStorageKey(id: unknown): string {
  return id === null || id === undefined || id === ''
    ? ''
    : `admin-interface-scale:${String(id)}`;
}

export function readInterfaceScale(
  storage: Storage,
  key: string,
): InterfaceScale {
  try {
    return parseInterfaceScale(key ? storage.getItem(key) : null);
  } catch {
    return 'auto';
  }
}

/** 读取当前模式并兼容以前只保存单个倍率的格式。 */
export function readInterfaceScalePreference(
  storage: Storage,
  key: string,
): InterfaceScalePreference {
  const fallback: InterfaceScalePreference = { mode: 'off', custom: '1' };
  try {
    const raw = key ? storage.getItem(key) : null;
    if (!raw) return fallback;
    if (raw === 'auto') return { mode: 'auto', custom: '1' };
    if (raw.startsWith('{')) {
      const parsed = JSON.parse(raw) as Partial<InterfaceScalePreference>;
      const custom = parseInterfaceScale(parsed.custom || '1');
      if (
        (parsed.mode === 'auto' ||
          parsed.mode === 'off' ||
          parsed.mode === 'custom') &&
        custom !== 'auto'
      ) {
        return { mode: parsed.mode, custom };
      }
      return fallback;
    }
    const previous = parseInterfaceScale(raw);
    if (previous === 'auto') return fallback;
    return previous === '1'
      ? { mode: 'off', custom: '1' }
      : { mode: 'custom', custom: previous };
  } catch {
    return fallback;
  }
}

export function saveInterfaceScalePreference(
  storage: Storage,
  key: string,
  value: InterfaceScalePreference,
): boolean {
  try {
    if (!key) return false;
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function saveInterfaceScale(
  storage: Storage,
  key: string,
  value: InterfaceScale,
): boolean {
  try {
    if (!key) return false;
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
