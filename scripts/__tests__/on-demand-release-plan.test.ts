import { syncedDependency } from '../internal-version-range.mjs';
import { describe, expect, it } from 'vitest';

import {
  collectChangedPackages,
  isGeneratedMetadataOnly,
  selectReleasePackages,
  preparePackageVersions,
  topologicalLayers,
} from '../on-demand-release-plan.mjs';

const packages = [
  {
    name: '@vben-core/foundation',
    path: 'packages/@core/foundation',
    packageJson: {},
  },
  {
    name: '@vben-core/ui',
    path: 'packages/@core/ui',
    packageJson: {
      dependencies: { '@vben-core/foundation': 'workspace:~5.6.119' },
    },
  },
  {
    name: '@vben/runtime',
    path: 'packages/runtime',
    packageJson: { dependencies: { '@vben-core/ui': 'workspace:~5.6.119' } },
  },
  {
    name: '@vben/common-ui',
    path: 'packages/effects/common-ui',
    packageJson: { dependencies: { '@vben/runtime': 'workspace:~5.6.119' } },
  },
  {
    name: '@vben/layouts',
    path: 'packages/effects/layouts',
    packageJson: { dependencies: { '@vben/runtime': 'workspace:~5.6.119' } },
  },
  {
    name: '@levin/admin-framework',
    path: 'packages/business/admin-framework',
    packageJson: {
      peerDependencies: {
        '@vben/common-ui': '~5.6.119',
        '@vben/layouts': '~5.6.119',
      },
    },
  },
  {
    name: '@levin/oak-base-admin',
    path: 'packages/business/oak-base-admin',
    packageJson: { peerDependencies: { '@levin/admin-framework': '~5.6.119' } },
  },
];

const versions = {
  packages: Object.fromEntries(packages.map(({ name }) => [name, '5.6.119'])),
};

describe('按需发布候选', () => {
  it('只选择有交付变更的叶子包，忽略测试和临时产物', () => {
    expect(
      collectChangedPackages(packages, [
        'packages/business/oak-base-admin/src/index.ts',
        'packages/business/oak-base-admin/src/__tests__/index.test.ts',
        'packages/business/oak-base-admin/dist/index.mjs',
        'scripts/publish-packages.mjs',
      ]),
    ).toEqual(['@levin/oak-base-admin']);
    expect(
      selectReleasePackages(
        packages,
        ['@levin/oak-base-admin'],
        versions,
        versions,
      ),
    ).toEqual(['@levin/oak-base-admin']);
  });

  it('兼容补丁不带动下游，同时保留候选的构建顺序', () => {
    expect(
      selectReleasePackages(
        packages,
        ['@vben-core/foundation'],
        versions,
        versions,
      ),
    ).toEqual(['@vben-core/foundation']);
    expect(
      topologicalLayers(
        packages,
        packages.map(({ name }) => name),
      ),
    ).toEqual([
      ['@vben-core/foundation'],
      ['@vben-core/ui'],
      ['@vben/runtime'],
      ['@vben/common-ui', '@vben/layouts'],
      ['@levin/admin-framework'],
      ['@levin/oak-base-admin'],
    ]);
  });

  it('跨次版本仅更新直接不兼容的普通依赖和 peer，不传递兼容补丁', () => {
    const current = {
      packages: { ...versions.packages, '@vben/runtime': '5.7.0' },
    };
    expect(
      selectReleasePackages(packages, ['@vben/runtime'], current, versions),
    ).toEqual(['@vben/runtime', '@vben/common-ui', '@vben/layouts']);
    const framework = {
      packages: { ...versions.packages, '@levin/admin-framework': '6.0.0' },
    };
    expect(
      selectReleasePackages(
        packages,
        ['@levin/admin-framework'],
        framework,
        versions,
      ),
    ).toEqual(['@levin/admin-framework', '@levin/oak-base-admin']);
  });

  it('登录页补丁和消费者主动提高最低版本分别只选归属包', () => {
    for (const [file, owner] of [
      [
        'packages/business/admin-framework/src/layouts/auth.vue',
        '@levin/admin-framework',
      ],
      [
        'packages/business/oak-base-admin/package.json',
        '@levin/oak-base-admin',
      ],
    ]) {
      const names = collectChangedPackages(packages, [file]);
      expect(
        selectReleasePackages(packages, names, versions, versions),
      ).toEqual([owner]);
    }
    expect(selectReleasePackages(packages, [], versions, versions)).toEqual([]);
  });

  it('各包独立升补丁版本，已准备的版本不再次递增', () => {
    const first = preparePackageVersions(versions, versions, [
      '@levin/oak-base-admin',
    ]);
    expect(first.packages['@levin/oak-base-admin']).toBe('5.6.120');
    expect(first.packages['@vben-core/foundation']).toBe('5.6.119');
    expect(
      preparePackageVersions(
        first,
        versions,
        ['@levin/oak-base-admin'],
        versions,
        versions,
      ),
    ).toEqual(first);
  });
});

describe('补丁范围与最低版本', () => {
  const app = '@levin/admin-framework';
  const bpm = '@levin/bpm-designer';
  const runtime = '@levin/bpm-runtime-ui';
  const graph = [
    { name: app, packageJson: {} },
    { name: bpm, packageJson: { peerDependencies: { [app]: '~6.1.13' } } },
    {
      name: runtime,
      packageJson: { optionalDependencies: { [bpm]: 'workspace:~6.1.13' } },
    },
  ];
  const baseline = {
    packages: { [app]: '6.1.13', [bpm]: '6.1.13', [runtime]: '6.1.13' },
  };
  it('仅修改管理框架时不发布 BPM，跨版本只更新直接受影响的包', () => {
    expect(selectReleasePackages(graph, [app], baseline, baseline)).toEqual([
      app,
    ]);
    const next = { packages: { ...baseline.packages, [app]: '6.2.0' } };
    expect(selectReleasePackages(graph, [app], next, baseline)).toEqual([
      app,
      bpm,
    ]);
    next.packages[bpm] = '6.2.0';
    expect(selectReleasePackages(graph, [app], next, baseline)).toEqual([
      app,
      bpm,
      runtime,
    ]);
  });
  it('同步保留已有下限，拒绝降级和宽泛声明', () => {
    expect(syncedDependency('peerDependencies', '~6.1.13', '6.1.25', app)).toBe(
      '~6.1.13',
    );
    expect(
      syncedDependency('dependencies', 'workspace:~6.1.13', '6.2.0', app),
    ).toBe('workspace:~6.2.0');
    expect(
      syncedDependency(
        'optionalDependencies',
        'workspace:~6.1.15',
        '6.1.15',
        app,
      ),
    ).toBe('workspace:~6.1.15');
    for (const range of [
      '~6.2.0',
      '~6.1.26',
      '^6.1.0',
      'latest',
      '6.1.x',
      'link:foo',
      '~6.1.13-beta',
    ]) {
      expect(() =>
        syncedDependency('peerDependencies', range, '6.1.25', app),
      ).toThrow();
    }
  });
});

it('忽略单独变化的时间和版本，保留声明和导出的实际差异', () => {
  const path = 'packages/a/package.json';
  const before = JSON.stringify({
    version: '6.1.13',
    peerDependencies: { b: '~6.1.1' },
  });
  expect(
    isGeneratedMetadataOnly(path, before, before.replace('6.1.13', '6.1.14')),
  ).toBe(true);
  expect(
    isGeneratedMetadataOnly(path, before, before.replace('~6.1.1', '~6.1.2')),
  ).toBe(false);
  const meta = 'packages/a/package-version.mjs';
  expect(
    isGeneratedMetadataOnly(meta, "  buildTime: 'a',", "  buildTime: 'b',"),
  ).toBe(true);
  expect(isGeneratedMetadataOnly(meta, "name: 'a',", "name: 'b',")).toBe(false);
});
