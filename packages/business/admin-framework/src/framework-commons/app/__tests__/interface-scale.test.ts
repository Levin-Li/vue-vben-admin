import { describe, expect, it } from 'vitest';

import {
  interfaceScaleOptions,
  interfaceScaleStorageKey,
  parseInterfaceScale,
  readInterfaceScale,
  resolveInterfaceScale,
  saveInterfaceScale,
} from '../interface-scale';

describe('interface scale', () => {
  it('uses the smaller viewport dimension with a 100% minimum and 150% maximum', () => {
    expect(resolveInterfaceScale('auto', 1920, 932)).toBe(1);
    expect(resolveInterfaceScale('auto', 2304, 1296)).toBe(1.2);
    expect(resolveInterfaceScale('auto', 3840, 2160)).toBe(1.5);
    expect(resolveInterfaceScale('auto', 3840, 1080)).toBe(1);
    expect(resolveInterfaceScale('auto', 0, 0)).toBe(1);
  });
  it('isolates each user and handles unavailable storage', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    } as unknown as Storage;
    expect(
      saveInterfaceScale(storage, interfaceScaleStorageKey('a'), '1.25'),
    ).toBe(true);
    expect(saveInterfaceScale(storage, '', '1.25')).toBe(false);
    expect(
      saveInterfaceScale(
        {
          setItem: () => {
            throw new Error('blocked');
          },
        } as unknown as Storage,
        'a',
        '1.25',
      ),
    ).toBe(false);
    expect(readInterfaceScale(storage, interfaceScaleStorageKey('a'))).toBe(
      '1.25',
    );
    expect(readInterfaceScale(storage, interfaceScaleStorageKey('b'))).toBe(
      'auto',
    );
    expect(
      readInterfaceScale(
        {
          getItem: () => {
            throw new Error('blocked');
          },
        } as unknown as Storage,
        'a',
      ),
    ).toBe('auto');
  });
  it('remembers every available choice for each user', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    } as unknown as Storage;
    const key = interfaceScaleStorageKey('a');
    for (const choice of interfaceScaleOptions) {
      expect(saveInterfaceScale(storage, key, choice)).toBe(true);
      expect(readInterfaceScale(storage, key)).toBe(choice);
      expect(readInterfaceScale(storage, interfaceScaleStorageKey('b'))).toBe(
        'auto',
      );
    }
  });
  it('keeps manual choices independent of the viewport and rejects invalid storage', () => {
    expect(resolveInterfaceScale('1.25', 800, 600)).toBe(1.25);
    expect(parseInterfaceScale('1.2')).toBe('1.2');
    expect(parseInterfaceScale('bad')).toBe('auto');
  });
});
