import { describe, expect, it, vi } from 'vitest';

import {
  flattenSyncMenuItems,
  outdatedMenuVersion,
  isSyncMenuRowIndeterminate,
  toEditableSyncMenuItems,
  toSelectedSyncMenuItems,
  toggleSyncMenuTreeKeys,
} from '../sync-menu-routes-state';

describe('sync-menu-routes-state', () => {
  const routes = toEditableSyncMenuItems([
    {
      children: [
        {
          children: [],
          label: '合同',
          moduleId: 'com.vma.fenz',
          path: '/cvf/V1/Contract',
        },
        {
          children: [],
          label: '合同文件',
          moduleId: 'com.vma.fenz',
          path: '/cvf/V1/ContractFile',
        },
      ],
      label: '合规账务系统',
      moduleId: 'com.vma.fenz',
      path: '/cvf/V1/index',
    },
  ]);

  it('cascades option checks from parent to descendants and marks partial parents indeterminate', () => {
    const [parent, firstChild, secondChild] = flattenSyncMenuItems(routes);

    let overrideKeys = toggleSyncMenuTreeKeys(
      routes,
      new Set<string>(),
      parent,
      true,
    );

    expect([...overrideKeys].sort()).toEqual(
      [parent.key, firstChild.key, secondChild.key].sort(),
    );

    overrideKeys = toggleSyncMenuTreeKeys(routes, overrideKeys, firstChild, false);

    expect(overrideKeys.has(parent.key)).toBe(false);
    expect(overrideKeys.has(firstChild.key)).toBe(false);
    expect(overrideKeys.has(secondChild.key)).toBe(true);
    expect(isSyncMenuRowIndeterminate(parent, overrideKeys)).toBe(true);
  });

  it('preserves necessary parents and serializes per-row upload options', () => {
    const [parent, child] = flattenSyncMenuItems(routes);
    const selectedKeys = new Set([child.key]);
    const overrideKeys = new Set([child.key]);

    expect(
      toSelectedSyncMenuItems(routes, selectedKeys, {
        overrideExisting: overrideKeys,
      }),
    ).toEqual([
      {
        children: [
          {
            children: [],
            label: '合同',
            moduleId: 'com.vma.fenz',
            overrideExisting: true,
            path: '/cvf/V1/Contract',
          },
        ],
        label: '合规账务系统',
        moduleId: 'com.vma.fenz',
        overrideExisting: false,
        path: '/cvf/V1/index',
      },
    ]);
  });
});

describe('系统菜单版本提示', () => {
  it('非超管、无构建信息时不发请求', async () => {
    const service = { syncVersion: vi.fn() };
    await outdatedMenuVersion(false, 20, service);
    await outdatedMenuVersion(true, undefined, service);
    expect(service.syncVersion).not.toHaveBeenCalled();
  });
  it('兼容十进制时间戳，拒绝空值', async () => {
    expect(await outdatedMenuVersion(true, 20, { syncVersion: async () => '19' })).toBe(19);
    await expect(outdatedMenuVersion(true, 20, { syncVersion: async () => '' })).rejects.toThrow();
  });
  it.each([0, 19, 20, 21])('仅较旧或缺失的版本提示 %i', async (current) => {
    const service = { syncVersion: vi.fn().mockResolvedValue(current) };
    expect(await outdatedMenuVersion(true, 20, service)).toBe(current < 20 ? current : undefined);
    expect(service.syncVersion).toHaveBeenCalledOnce();
  });
});
