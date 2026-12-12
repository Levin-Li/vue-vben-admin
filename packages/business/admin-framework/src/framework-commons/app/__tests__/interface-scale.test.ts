import { describe, expect, it } from 'vitest';

import {
  availableInterfaceScales,
  interfaceScaleOptions,
  interfaceScaleStorageKey,
  parseInterfaceScale,
  readInterfaceScale,
  readInterfaceScalePreference,
  resolveInterfaceScale,
  saveInterfaceScale,
  saveInterfaceScalePreference,
} from '../interface-scale';

describe('interface scale', () => {
  it('uses the smaller viewport dimension with a 100% minimum and 400% maximum', () => {
    expect(resolveInterfaceScale('auto', 1920, 932)).toBe(1);
    expect(resolveInterfaceScale('auto', 2304, 1296)).toBe(1.2);
    expect(resolveInterfaceScale('auto', 3840, 2160)).toBe(2);
    expect(resolveInterfaceScale('auto', 5760, 3240)).toBe(3);
    expect(resolveInterfaceScale('auto', 7680, 4320)).toBe(4);
    expect(resolveInterfaceScale('auto', 9000, 5000)).toBe(4);
    expect(resolveInterfaceScale('auto', 3840, 1080)).toBe(1);
    expect(resolveInterfaceScale('auto', 0, 0)).toBe(1);
  });
  it('generates steps based on the available viewport limit', () => {
    expect(availableInterfaceScales(1.23)).toEqual([
      '1',
      '1.05',
      '1.1',
      '1.15',
      '1.2',
    ]);
    expect(availableInterfaceScales(2)).toHaveLength(21);
    expect(availableInterfaceScales(2).at(-1)).toBe('2');
    expect(availableInterfaceScales(3)).toHaveLength(21);
    expect(availableInterfaceScales(3).at(-1)).toBe('3');
    expect(availableInterfaceScales(4)).toHaveLength(21);
    expect(availableInterfaceScales(4).at(-1)).toBe('4');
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
  it('limits manual choices by viewport and rejects invalid storage', () => {
    expect(resolveInterfaceScale('1.25', 800, 600)).toBe(1);
    expect(resolveInterfaceScale('1.25', 3840, 2160)).toBe(1.25);
    expect(parseInterfaceScale('1.2')).toBe('1.2');
    expect(parseInterfaceScale('bad')).toBe('auto');
  });
  it('remembers all three modes and migrates previous saved values', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    } as unknown as Storage;
    const key = interfaceScaleStorageKey('a');
    data.set(key, '1.25');
    expect(readInterfaceScalePreference(storage, key)).toEqual({
      mode: 'custom',
      custom: '1.25',
    });
    data.set(key, '1');
    expect(readInterfaceScalePreference(storage, key)).toEqual({
      mode: 'off',
      custom: '1',
    });
    for (const mode of ['auto', 'off', 'custom'] as const) {
      expect(
        saveInterfaceScalePreference(storage, key, { mode, custom: '1.75' }),
      ).toBe(true);
      expect(readInterfaceScalePreference(storage, key)).toEqual({
        mode,
        custom: '1.75',
      });
    }
    expect(readInterfaceScalePreference(storage, 'b')).toEqual({
      mode: 'auto',
      custom: '1',
    });
  });
});
