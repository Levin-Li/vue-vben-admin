import { resolve } from 'node:path';
import { build } from 'vite';
import { checkExportWarning } from './export-warnings.mjs';

// 从包内消费正式 exports。仅执行被测函数，完整应用由生产构建覆盖。
const result = await build({
  configFile: false,
  build: {
    write: false,
    minify: false,
    lib: { entry: resolve('locale-consumer.ts'), formats: ['es'] },
    rollupOptions: {
      external: (id) =>
        (!id.startsWith('.') &&
          !id.startsWith('/') &&
          !id.startsWith('@levin/admin-framework')) ||
        /\.(vue|css|scss)$/.test(id),
      onwarn: checkExportWarning,
      treeshake: { moduleSideEffects: false },
    },
  },
});
const entry = result[0].output.find((chunk) => chunk.isEntry);
await import(
  `data:text/javascript;charset=utf-8,${encodeURIComponent(entry.code)}`
);
