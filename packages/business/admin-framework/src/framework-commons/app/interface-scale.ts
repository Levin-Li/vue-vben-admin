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

/** 固定档位按可用上限分段生成，100% 始终可选。 */
export function availableInterfaceScales(maxScale: number): InterfaceScale[] {
  const max = Math.max(100, Math.min(400, Math.floor(maxScale * 100 + 1e-8)));
  let step = 15;
  if (max <= 200) step = 5;
  else if (max <= 300) step = 10;
  const result: InterfaceScale[] = [];
  for (let percent = 100; percent <= max; percent += step) {
    result.push(String(percent / 100) as InterfaceScale);
  }
  return result;
}

/** Uses unscaled browser viewport CSS pixels, not physical display resolution. */
export function resolveInterfaceScale(
  choice: InterfaceScale,
  width: number,
  height: number,
): number {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  )
    return 1;
  const maxScale =
    Math.floor(
      Math.max(1, Math.min(4, width / 1920, height / 1080)) * 100 + 1e-8,
    ) / 100;
  return choice === 'auto' ? maxScale : Math.min(Number(choice), maxScale);
}

export function parseInterfaceScale(value: null | string): InterfaceScale {
  if (value === 'auto') return 'auto';
  if (!value || !/^\d+(?:\.\d{1,2})?$/.test(value)) return 'auto';
  const number = Number(value);
  return number >= 1 && number <= 4 && Math.round(number * 100) % 5 === 0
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
  const fallback: InterfaceScalePreference = { mode: 'auto', custom: '1' };
  try {
    const raw = key ? storage.getItem(key) : null;
    if (!raw) return fallback;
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
