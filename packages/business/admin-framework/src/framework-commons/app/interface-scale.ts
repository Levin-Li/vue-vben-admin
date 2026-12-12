export type InterfaceScale = '1' | '1.1' | '1.2' | '1.5' | '1.25' | 'auto';

export const interfaceScaleOptions: InterfaceScale[] = [
  'auto',
  '1',
  '1.1',
  '1.2',
  '1.25',
  '1.5',
];

/** Uses unscaled browser viewport CSS pixels, not physical display resolution. */
export function resolveInterfaceScale(
  choice: InterfaceScale,
  width: number,
  height: number,
): number {
  if (choice !== 'auto') return Number(choice);
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  )
    return 1;
  return (
    Math.round(Math.max(1, Math.min(1.5, width / 1920, height / 1080)) * 100) /
    100
  );
}

export function parseInterfaceScale(value: null | string): InterfaceScale {
  return interfaceScaleOptions.includes(value as InterfaceScale)
    ? (value as InterfaceScale)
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
