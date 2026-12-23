import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

// 仅检查应用构建输出。安装包由独立静态目录提供，不能由 public 或组件隐式带入。
export function connectorAssets() {
  let output: string;
  return {
    name: 'levin-exclude-connector-installers',
    apply: 'build' as const,
    configResolved(config: { build: { outDir: string }; root: string }) {
      output = resolve(config.root, config.build.outDir);
    },
    writeBundle() {
      for (const file of readdirSync(output, {
        recursive: true,
        encoding: 'utf8',
      })) {
        if (
          /(^|[/\\])connection-assistant[/\\]|(^|[/\\])LevinConnector-[^/\\]+\.(exe|zip)$/i.test(
            file,
          )
        )
          throw Error('请将连接助手移出应用构建目录：' + file);
      }
    },
  };
}
