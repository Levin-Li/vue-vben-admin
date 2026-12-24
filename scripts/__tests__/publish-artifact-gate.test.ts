import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  packWorkspacePackage,
  publishAfterStandaloneConsumerGate,
  verifyPageMetadata,
  verifyTarballDependencyProtocols,
  verifyTarballManifest,
  verifyTarballModuleDevelopmentStandard,
  verifyTarballStandaloneInstall,
  verifyTarballStandaloneViteBuild,
} from '../publish-artifact-gate.mjs';

const temporaryDirectories: string[] = [];
const execFileAsync = promisify(execFile);

afterEach(() => {
  vi.unstubAllEnvs();
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { force: true, recursive: true });
  }
});

describe('发布前独立消费者门禁', () => {
  const packages = [
    { name: '@levin/bpm-designer' },
    { name: '@levin/bpm-runtime-ui' },
    { name: '@levin/oak-base-admin' },
  ];
  const tarballs = new Map(
    packages.map(({ name }) => [name, `/tmp/${name.slice(7)}.tgz`]),
  );

  it('把本批 tarball 传给各公开入口验证后才上传', async () => {
    const calls: string[] = [];
    const install = vi.fn((info: { name: string }) =>
      calls.push(`安装 ${info.name}`),
    );
    const build = vi.fn((info: { name: string }) =>
      calls.push(`构建 ${info.name}`),
    );
    const publish = vi.fn(() => calls.push('上传'));

    await publishAfterStandaloneConsumerGate(packages, tarballs, {}, publish, {
      install,
      build,
    });

    expect(calls).toEqual([
      '安装 @levin/bpm-designer',
      '构建 @levin/bpm-designer',
      '安装 @levin/bpm-runtime-ui',
      '构建 @levin/bpm-runtime-ui',
      '安装 @levin/oak-base-admin',
      '构建 @levin/oak-base-admin',
      '上传',
    ]);
    expect(install).toHaveBeenCalledWith(
      packages[0],
      tarballs.get(packages[0].name),
      {},
      tarballs,
    );
    expect(build).toHaveBeenCalledWith(
      packages[2],
      tarballs.get(packages[2].name),
      packages[2].name,
      {},
      tarballs,
    );
  });

  it('消费者构建失败时本批零上传', async () => {
    const publish = vi.fn();
    const build = vi.fn((info: { name: string }) => {
      if (info.name === '@levin/bpm-runtime-ui')
        throw new Error('公开入口缺失');
    });

    await expect(
      publishAfterStandaloneConsumerGate(packages, tarballs, {}, publish, {
        install: vi.fn(),
        build,
      }),
    ).rejects.toThrow('公开入口缺失');
    expect(publish).not.toHaveBeenCalled();
    expect(build).not.toHaveBeenCalledWith(
      packages[2],
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
    );
  });

  it('本批缺少所选 tarball 时零上传', async () => {
    const publish = vi.fn();
    await expect(
      publishAfterStandaloneConsumerGate(packages, new Map(), {}, publish, {
        install: vi.fn(),
        build: vi.fn(),
      }),
    ).rejects.toThrow('缺少本批 tarball');
    expect(publish).not.toHaveBeenCalled();
  });
});

function createTemporaryDirectory() {
  const directory = mkdtempSync(join(tmpdir(), 'publish-artifact-gate-test-'));
  temporaryDirectories.push(directory);
  return directory;
}

function createTarball(
  manifest: Record<string, unknown>,
  files: Record<string, string> = {},
) {
  const directory = createTemporaryDirectory();
  const packageDirectory = join(directory, 'package');
  const tarballPath = join(directory, 'package.tgz');

  mkdirSync(packageDirectory);
  writeFileSync(
    join(packageDirectory, 'package.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );

  // 模拟 npm tarball 中的文档结构，覆盖发布门禁的成功和失败分支。
  for (const [path, content] of Object.entries(files)) {
    const filePath = join(packageDirectory, path);
    mkdirSync(resolve(filePath, '..'), { recursive: true });
    writeFileSync(filePath, content);
  }

  execFileSync('tar', ['-czf', tarballPath, '-C', directory, 'package']);

  return tarballPath;
}

const packageInfo = {
  dir: resolve('packages/@core/ui'),
  name: '@vben-core/ui',
};

describe('publish artifact gate', () => {
  it('rejects pages without complete page metadata', () => {
    const directory = createTemporaryDirectory();
    const pageDirectory = join(directory, 'src/modules/example/views/demo');
    mkdirSync(pageDirectory, { recursive: true });
    writeFileSync(join(pageDirectory, 'index.vue'), '<template />\n');
    writeFileSync(
      join(pageDirectory, 'config.ts'),
      "export const pageMeta = { name: 'Demo', title: '示例页面' } as const;\n",
    );

    expect(() =>
      verifyPageMetadata({ dir: directory, name: '@scope/example' }),
    ).toThrow('缺少 pageMeta.description');
  });

  it('accepts complete page metadata', () => {
    const directory = createTemporaryDirectory();
    const pageDirectory = join(directory, 'src/modules/example/views/demo');
    mkdirSync(pageDirectory, { recursive: true });
    writeFileSync(join(pageDirectory, 'index.vue'), '<template />\n');
    writeFileSync(
      join(pageDirectory, 'config.ts'),
      "export const pageMeta = { name: 'Demo', title: '示例页面', description: '展示示例功能。' } as const;\n",
    );

    expect(() =>
      verifyPageMetadata({ dir: directory, name: '@scope/example' }),
    ).not.toThrow();
  });

  it('rejects workspace and catalog protocols in a tarball manifest', () => {
    const tarballPath = createTarball({
      dependencies: {
        '@scope/catalog': 'catalog:',
        '@scope/workspace': 'workspace:*',
      },
      name: '@scope/test-package',
      version: '1.0.0',
    });

    expect(() =>
      verifyTarballDependencyProtocols(
        { name: '@scope/test-package', dir: createTemporaryDirectory() },
        tarballPath,
        '本地 tarball',
      ),
    ).toThrow('dependencies.@scope/workspace=workspace:*');
  });

  it('accepts a tarball manifest with published dependency versions', () => {
    const tarballPath = createTarball({
      dependencies: {
        '@scope/dependency': '1.2.3',
      },
      name: '@scope/test-package',
      version: '1.0.0',
    });

    expect(() =>
      verifyTarballDependencyProtocols(
        { name: '@scope/test-package', dir: createTemporaryDirectory() },
        tarballPath,
        '本地 tarball',
      ),
    ).not.toThrow();
  });

  it('checks the real tarball version, internal versions and export files', () => {
    const info = {
      name: '@scope/test-package',
      version: '1.2.4',
      dir: createTemporaryDirectory(),
    };
    const versions = new Map([['@scope/core', '1.2.3']]);
    const valid = createTarball(
      {
        name: info.name,
        version: info.version,
        dependencies: { '@scope/core': '1.2.3' },
        exports: { '.': './dist/index.mjs' },
      },
      { 'dist/index.mjs': 'export const ready = true;\n' },
    );
    expect(() => verifyTarballManifest(info, valid, versions)).not.toThrow();

    const wrongVersion = createTarball({ name: info.name, version: '1.2.3' });
    expect(() => verifyTarballManifest(info, wrongVersion, versions)).toThrow(
      '版本不匹配',
    );
    const wrongDependency = createTarball({
      name: info.name,
      version: info.version,
      dependencies: { '@scope/core': '1.2.2' },
    });
    expect(() =>
      verifyTarballManifest(info, wrongDependency, versions),
    ).toThrow('内部依赖版本不匹配');
    const missingExport = createTarball({
      name: info.name,
      version: info.version,
      exports: { '.': './dist/missing.mjs' },
    });
    expect(() => verifyTarballManifest(info, missingExport, versions)).toThrow(
      '导出文件缺失',
    );
  });

  it('实际压缩包必须保留声明的最低版本并覆盖目标补丁', () => {
    const info = {
      name: '@scope/test',
      version: '1.0.0',
      packageJson: {
        dependencies: { '@scope/core': 'workspace:~6.1.13' },
      },
    };
    const versions = new Map([['@scope/core', '6.1.15']]);
    const verify = (range?: string) =>
      verifyTarballManifest(
        info,
        createTarball({
          name: info.name,
          version: info.version,
          dependencies: { '@scope/core': range },
        }),
        versions,
      );
    expect(() => verify('~6.1.13')).not.toThrow();
    for (const invalid of [
      '~6.1.14',
      '^6.1.13',
      '~6.1.16',
      '~6.0.13',
      'workspace:~6.1.13',
      undefined,
    ]) {
      expect(() => verify(invalid)).toThrow('内部依赖版本不匹配');
    }
  });

  it('requires the module development standard and a README reference', () => {
    const manifest = { name: '@scope/test-package', version: '1.0.0' };
    const packageInfo = {
      dir: createTemporaryDirectory(),
      name: '@scope/test-package',
    };

    expect(() =>
      verifyTarballModuleDevelopmentStandard(
        packageInfo,
        createTarball(manifest),
        '本地 tarball',
      ),
    ).toThrow('缺少模块使用与二次开发规范');

    expect(() =>
      verifyTarballModuleDevelopmentStandard(
        packageInfo,
        createTarball(manifest, {
          'README.md': '# 包说明\n',
          'docs/MODULE-DEVELOPMENT-STANDARD.md': '# 模块规范\n',
        }),
        '本地 tarball',
      ),
    ).toThrow('README 未引用模块使用规范');

    expect(() =>
      verifyTarballModuleDevelopmentStandard(
        packageInfo,
        createTarball(manifest, {
          'README.md': '[模块规范](docs/MODULE-DEVELOPMENT-STANDARD.md)\n',
          'docs/MODULE-DEVELOPMENT-STANDARD.md': '# 模块规范\n',
        }),
        '本地 tarball',
      ),
    ).not.toThrow();
  });

  it('框架 tarball 必须同时从 AGENTS 与 README 链接详情及组织选择器指南', () => {
    const info = {
      dir: createTemporaryDirectory(),
      name: '@levin/admin-framework',
    };
    const common = {
      'docs/MODULE-DEVELOPMENT-STANDARD.md': '# 模块规范\n',
      'docs/crud-detail-static-fields.md': '# 详情字段\n',
      'docs/interface-scale.md': '# 界面缩放\n',
      'docs/components/user-org-selector.md': '# 用户与组织选择器\n',
      'README.md':
        '[模块规范](docs/MODULE-DEVELOPMENT-STANDARD.md)\n[详情字段](docs/crud-detail-static-fields.md)\n[组织选择器](docs/components/user-org-selector.md)\n[界面缩放](docs/interface-scale.md)\n',
    };
    expect(() =>
      verifyTarballModuleDevelopmentStandard(
        info,
        createTarball(
          {},
          {
            ...common,
            'AGENTS.md': '[模块规范](docs/MODULE-DEVELOPMENT-STANDARD.md)\n',
          },
        ),
        '本地 tarball',
      ),
    ).toThrow('AGENTS 或 README 未引用使用指南');
    expect(() =>
      verifyTarballModuleDevelopmentStandard(
        info,
        createTarball(
          {},
          {
            ...common,
            'AGENTS.md': '[详情字段](docs/crud-detail-static-fields.md)\n',
          },
        ),
        '本地 tarball',
      ),
    ).toThrow('docs/components/user-org-selector.md');
    expect(() =>
      verifyTarballModuleDevelopmentStandard(
        info,
        createTarball(
          {},
          {
            ...common,
            'AGENTS.md':
              '[详情字段](docs/crud-detail-static-fields.md)\n[组织选择器](docs/components/user-org-selector.md)\n[界面缩放](docs/interface-scale.md)\n',
          },
        ),
        '本地 tarball',
      ),
    ).not.toThrow();
  });

  it('oak tarball 必须同时从 AGENTS 与 README 链接邀请链接指南', () => {
    const info = {
      dir: createTemporaryDirectory(),
      name: '@levin/oak-base-admin',
    };
    const common = {
      'docs/MODULE-DEVELOPMENT-STANDARD.md': '# 模块规范\n',
      'docs/invitation-registration.md': '# 邀请链接\n',
      'docs/report-center.md': '# 报表使用指南\n',
      'docs/report-center-design.md': '# 报表设计\n',
      'docs/report-center-implementation.md': '# 报表实现\n',
      'docs/report-center-development.md': '# 报表开发\n',
      'docs/electronic-contract-template.md': '# 电子合同使用指南\n',
      'README.md':
        '[模块规范](docs/MODULE-DEVELOPMENT-STANDARD.md)\n[邀请链接](docs/invitation-registration.md)\n[使用](docs/report-center.md)\n[设计](docs/report-center-design.md)\n[实现](docs/report-center-implementation.md)\n[开发](docs/report-center-development.md)\n[电子合同](docs/electronic-contract-template.md)\n',
    };
    expect(() =>
      verifyTarballModuleDevelopmentStandard(
        info,
        createTarball(
          {},
          {
            ...common,
            'AGENTS.md': '[模块规范](docs/MODULE-DEVELOPMENT-STANDARD.md)\n',
          },
        ),
        '本地 tarball',
      ),
    ).toThrow('AGENTS 或 README 未引用邀请链接使用指南');
    expect(() =>
      verifyTarballModuleDevelopmentStandard(
        info,
        createTarball(
          {},
          {
            ...common,
            'AGENTS.md': '[邀请链接](docs/invitation-registration.md)\n[使用](docs/report-center.md)\n[设计](docs/report-center-design.md)\n[实现](docs/report-center-implementation.md)\n[开发](docs/report-center-development.md)\n[电子合同](docs/electronic-contract-template.md)\n',
          },
        ),
        '本地 tarball',
      ),
    ).not.toThrow();
    const { 'docs/report-center-design.md': _omitted, ...withoutDesign } = common;
    expect(() => verifyTarballModuleDevelopmentStandard(info, createTarball({}, {
      ...withoutDesign,
      'AGENTS.md': '[邀请链接](docs/invitation-registration.md)\n[使用](docs/report-center.md)\n[设计](docs/report-center-design.md)\n[实现](docs/report-center-implementation.md)\n[开发](docs/report-center-development.md)\n[电子合同](docs/electronic-contract-template.md)\n',
    }), '本地 tarball')).toThrow('缺少报表文档');
    const { 'docs/electronic-contract-template.md': _missingContract, ...withoutContract } = common;
    expect(() => verifyTarballModuleDevelopmentStandard(info, createTarball({}, {
      ...withoutContract,
      'AGENTS.md': '[邀请链接](docs/invitation-registration.md)\n[使用](docs/report-center.md)\n[设计](docs/report-center-design.md)\n[实现](docs/report-center-implementation.md)\n[开发](docs/report-center-development.md)\n[电子合同](docs/electronic-contract-template.md)\n',
    }), '本地 tarball')).toThrow('缺少电子合同使用指南');
    expect(() => verifyTarballModuleDevelopmentStandard(info, createTarball({}, {
      ...common,
      'AGENTS.md': '[邀请链接](docs/invitation-registration.md)\n[使用](docs/report-center.md)\n[设计](docs/report-center-design.md)\n[实现](docs/report-center-implementation.md)\n[开发](docs/report-center-development.md)\n',
    }), '本地 tarball')).toThrow('未引用电子合同使用指南');
  });

  it('packs workspace dependencies as published versions', () => {
    const destination = createTemporaryDirectory();
    const tarballPath = packWorkspacePackage(packageInfo, destination);

    verifyTarballDependencyProtocols(packageInfo, tarballPath, '本地 tarball');

    const manifest = JSON.parse(
      execFileSync('tar', ['-xOf', tarballPath, 'package/package.json'], {
        encoding: 'utf8',
      }),
    );
    const source = JSON.parse(
      readFileSync(join(packageInfo.dir, 'package.json'), 'utf8'),
    );
    expect(manifest.dependencies['@vben-core/foundation']).toBe(
      source.dependencies['@vben-core/foundation'].replace(/^workspace:/, ''),
    );
    expect(manifest.dependencies['@vben-core/foundation']).toMatch(/^~/);
  });

  it.each(['install', 'vite'])(
    '清理继承的大小写registry覆盖并保留私服npmrc：%s',
    (mode) => {
      // 使用真实子进程读取其环境和消费者配置，不模拟spawnSync参数。
      const directory = createTemporaryDirectory();
      const bin = join(directory, 'bin');
      const captures = join(directory, 'captured.jsonl');
      const auth = join(directory, 'auth.npmrc');
      mkdirSync(bin);
      writeFileSync(
        auth,
        '//private.example/repository/npm/:_authToken=fixture-token\n',
      );
      const executable = join(bin, 'pnpm');
      writeFileSync(
        executable,
        String.raw`#!/usr/bin/env node
const fs = require('node:fs');
fs.appendFileSync(process.env.CAPTURE_CONSUMER_ENV, JSON.stringify({
 args: process.argv.slice(2),
 overrides: Object.keys(process.env).filter(key => /^npm_config_(registry|userconfig|fallback_registry)$/i.test(key)),
 npmrc: fs.readFileSync('.npmrc', 'utf8'),
 guard: fs.existsSync('export-warnings.mjs') && fs.readFileSync('vite.config.mjs', 'utf8').includes('onwarn: checkExportWarning'),
}) + '\n');
`,
      );
      chmodSync(executable, 0o755);
      vi.stubEnv('npm_config_registry', 'https://registry.npmmirror.com/');
      vi.stubEnv('npm_config_userconfig', '/inherited/user.npmrc');
      vi.stubEnv('npm_config_fallback_registry', 'https://inherited.invalid/');
      const tarball = createTarball({
        name: '@scope/environment-test',
        version: '1.0.0',
      });
      const env = {
        PATH: `${bin}:${process.env.PATH}`,
        CAPTURE_CONSUMER_ENV: captures,
        NPM_CONFIG_REGISTRY: 'https://private.example/repository/npm/',
        NPM_CONFIG_FALLBACK_REGISTRY: 'https://registry.npmjs.org/',
        NPM_CONFIG_USERCONFIG: auth,
      };
      if (mode === 'install')
        verifyTarballStandaloneInstall(
          { name: '@scope/environment-test' },
          tarball,
          env,
        );
      else
        verifyTarballStandaloneViteBuild(
          { name: '@scope/environment-test' },
          tarball,
          '@scope/environment-test',
          env,
        );
      const records = readFileSync(captures, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line));
      expect(records).toHaveLength(mode === 'install' ? 1 : 2);
      for (const record of records) {
        if (mode === 'vite') expect(record.guard).toBe(true);
        expect(record.overrides).toEqual([]);
        expect(record.npmrc).toContain('registry=https://registry.npmjs.org/');
        expect(record.npmrc).toContain(
          '@levin:registry=https://private.example/repository/npm/',
        );
        expect(record.npmrc).toContain(
          '@vben:registry=https://private.example/repository/npm/',
        );
        expect(record.npmrc).toContain(
          '@vben-core:registry=https://private.example/repository/npm/',
        );
        expect(record.npmrc).toContain(
          '//private.example/repository/npm/:_authToken=fixture-token',
        );
      }
    },
  );

  it('installs a tarball in a temporary standalone consumer', () => {
    const tarballPath = createTarball({
      name: '@scope/test-package',
      version: '1.0.0',
    });

    expect(() =>
      verifyTarballStandaloneInstall(
        { name: '@scope/test-package' },
        tarballPath,
      ),
    ).not.toThrow();
  }, 30_000);

  it('installs the same tarball from a deep workspace path', () => {
    const tarballPath = createTarball({
      name: '@scope/deep-package',
      version: '1.0.0',
    });
    const root = mkdtempSync(join(tmpdir(), 'deep-release-'));
    temporaryDirectories.push(root);
    const deepDirectory = join(
      root,
      ...Array.from({ length: 5 }, () => 'nested-workspace-directory'),
    );
    mkdirSync(deepDirectory, { recursive: true });
    const deepTarball = join(deepDirectory, 'deep-package.tgz');
    copyFileSync(tarballPath, deepTarball);

    expect(() =>
      verifyTarballStandaloneInstall(
        { name: '@scope/deep-package' },
        deepTarball,
      ),
    ).not.toThrow();
  }, 30_000);

  it.each(['9.8.7', '~9.8.5'])('独立消费者从本批压缩包安装符合 %s 的内部 peer', (range) => {
    const dependency = createTarball({
      name: '@scope/local-peer',
      version: '9.8.7',
    });
    const consumer = createTarball({
      name: '@scope/local-consumer',
      peerDependencies: { '@scope/local-peer': range },
      version: '1.0.0',
    });
    const batchTarballs = new Map([
      ['@scope/local-consumer', consumer],
      ['@scope/local-peer', dependency],
    ]);

    expect(() =>
      verifyTarballStandaloneInstall(
        { name: '@scope/local-consumer' },
        consumer,
        {},
        batchTarballs,
      ),
    ).not.toThrow();
  }, 30_000);

  it('fails registry-consumer production certification when an entry cannot be resolved', async () => {
    const tarballPath = createTarball({
      exports: { '.': './index.js' },
      name: '@scope/test-package',
      version: '1.0.0',
    });

    // 独立消费者安装可能耗时较长；放在子进程执行，避免阻塞 Vitest worker 通信。
    const moduleUrl = pathToFileURL(
      resolve('scripts/publish-artifact-gate.mjs'),
    );
    const script = `import { verifyTarballStandaloneViteBuild } from ${JSON.stringify(moduleUrl.href)};
verifyTarballStandaloneViteBuild({ name: '@scope/test-package' }, process.argv[1], '@scope/test-package/missing.vue');`;
    let stderr = '';
    try {
      await execFileAsync(
        process.execPath,
        ['--input-type=module', '-e', script, tarballPath],
        { maxBuffer: 10 * 1024 * 1024, timeout: 115_000 },
      );
    } catch (error) {
      stderr = String((error as { stderr?: string }).stderr || error);
    }
    expect(stderr).toContain('registry 消费者生产构建失败');
  }, 120_000);
});

describe('打包命令生命周期日志', () => {
  it('保留前置日志后的对象和数组结果', async () => {
    const { parsePackOutput } = await import('../publish-artifact-gate.mjs');
    expect(
      parsePackOutput(
        '> prepack\n元数据已生成\n{\n"filename":"example.tgz"\n}\n',
      ),
    ).toEqual({ filename: 'example.tgz' });
    expect(
      parsePackOutput('> prepack\n[{"filename":"example.tgz"}]\n'),
    ).toEqual([{ filename: 'example.tgz' }]);
    expect(() => parsePackOutput('> prepack\n没有打包结果')).toThrow(
      '未返回有效 JSON',
    );
  });
});

it('逐文件校验发布设计资料并拒绝内容篡改', async () => {
  const { verifyTarballProjectDocs } =
    await import('../publish-artifact-gate.mjs');
  const root = createTemporaryDirectory();
  const reference = join(root, 'package/docs/project-reference');
  mkdirSync(reference, { recursive: true });
  writeFileSync(join(reference, 'design.md'), '设计正文');
  writeFileSync(
    join(reference, 'manifest.json'),
    JSON.stringify([
      {
        path: 'design.md',
        sha256: createHash('sha256').update('设计正文').digest('hex'),
      },
    ]),
  );
  const tarball = join(root, 'docs.tgz');
  execFileSync('tar', ['-czf', tarball, '-C', root, 'package']);
  const info = { name: '@scope/docs', dir: join(root, 'package') };
  expect(() => verifyTarballProjectDocs(info, tarball, '测试包')).not.toThrow();
  const internal = join(reference, 'openspec/changes/c20261130-1933-branch-consolidation');
  mkdirSync(internal, { recursive: true });
  writeFileSync(join(internal, 'design.md'), '内部执行资料');
  execFileSync('tar', ['-czf', tarball, '-C', root, 'package']);
  expect(() => verifyTarballProjectDocs(info, tarball, '测试包')).toThrow('内部执行资料');
  rmSync(internal, { recursive: true });
  writeFileSync(join(reference, 'design.md'), '被修改');
  execFileSync('tar', ['-czf', tarball, '-C', root, 'package']);
  expect(() => verifyTarballProjectDocs(info, tarball, '测试包')).toThrow(
    '内容不一致',
  );
});
