import { resolve } from 'node:path';
import {
  checkAssets,
  packages,
} from '../../packages/business/admin-framework/scripts/connector-assets.mjs';

export { checkAssets };
const directory = 'connection-assistant';

// 示例应用保留稳定地址。业务项目可直接采用其构建器生成的哈希文件名。
export function connectorAssets() {
  let output: string;
  return {
    name: 'levin-connector-assets',
    apply: 'build' as const,
    configResolved(config: { build: { outDir: string }; root: string }) {
      checkAssets(
        resolve(
          config.root,
          '../../packages/business/admin-framework',
          directory,
        ),
      );
      output = resolve(config.root, config.build.outDir, directory);
    },
    writeBundle() {
      checkAssets(output);
    },
  };
}
export function assetFileNames(asset: {
  names: string[];
  originalFileNames: string[];
}) {
  const name = asset.names[0];
  if (
    name &&
    [...packages, 'manifest.json'].includes(name) &&
    asset.originalFileNames.some((file) =>
      file.replaceAll('\\', '/').endsWith('/' + directory + '/' + name),
    )
  )
    return directory + '/' + name;
  return '[ext]/[name]-[hash].[ext]';
}
