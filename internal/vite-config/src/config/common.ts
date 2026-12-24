import type { UserConfig } from 'vite';

import { checkExportWarning } from '../../../../scripts/export-warnings.mjs';

async function getCommonConfig(): Promise<UserConfig> {
  return {
    build: {
      chunkSizeWarningLimit: 2000,
      reportCompressedSize: false,
      rollupOptions: { onwarn: checkExportWarning },
      sourcemap: false,
    },
  };
}

export { getCommonConfig };
