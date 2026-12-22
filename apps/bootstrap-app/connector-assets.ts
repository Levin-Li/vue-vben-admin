import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const directory = 'connection-assistant';
const packages = [
  'LevinConnector-macOS.zip',
  'LevinConnector-Windows-amd64.exe',
  'LevinConnector-Windows-arm64.exe',
];

export function checkAssets(dir: string) {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  if (manifest?.pairing !== 'per-origin' || 'origin' in manifest)
    throw new Error(
      '请提供支持逐站人工配对的通用安装包，或重新运行 pnpm build:connector',
    );
  for (const name of packages) {
    const path = join(dir, name);
    const size = statSync(path).size;
    const entry = manifest.files?.[name];
    if (!size || size > 64_000_000 || size !== entry?.size)
      throw new Error(`${path} 大小与清单不符或超限`);
    if (
      createHash('sha256').update(readFileSync(path)).digest('hex') !==
      entry.sha256
    )
      throw new Error(`${path} SHA-256 校验失败`);
  }
}

export function connectorAssets() {
  let output: string;
  return {
    name: 'levin-connector-assets',
    apply: 'build' as const,
    configResolved(config: {
      build: { outDir: string };
      publicDir: string;
      root: string;
    }) {
      const dir = join(config.publicDir, directory);
      output = resolve(config.root, config.build.outDir, directory);
      if (
        !['manifest.json', ...packages].some((name) =>
          existsSync(join(dir, name)),
        )
      ) {
        try {
          execFileSync(
            'bash',
            [resolve(config.root, '../../tools/codex-connector/build.sh')],
            { stdio: 'inherit' },
          );
        } catch (error) {
          throw new Error(
            `无法自动构建连接助手，请在 Mac 上配置 Go 和 Xcode 工具链，或将完整通用安装包和清单放入 ${dir}`,
            { cause: error },
          );
        }
      }
      checkAssets(dir);
    },
    writeBundle() {
      checkAssets(output);
    },
  };
}
