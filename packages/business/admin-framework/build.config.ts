import { prepareLibrary } from './scripts/agency-zh.mjs';
import { checkAssets } from './scripts/connector-assets.mjs';
import { syncExperts } from './scripts/experts.mjs';
import { defineBuildConfig } from 'unbuild';

import { convertPackageStyles } from '../../../scripts/build-design-rem.mjs';

export default defineBuildConfig({
  clean: true,
  hooks: {
    'build:before': async (ctx) => {
      checkAssets(ctx.options.rootDir + '/connection-assistant');
      syncExperts(ctx.options.rootDir);
      await prepareLibrary(ctx.options.rootDir, { production: true });
    },
    'build:done': convertPackageStyles,
  },
  declaration: true,
  entries: [
    {
      builder: 'mkdist',
      input: './src',
      pattern: ['**/*'],
    },
    {
      builder: 'mkdist',
      input: './src',
      loaders: ['vue'],
      pattern: ['**/*.vue'],
    },
    {
      builder: 'mkdist',
      esbuild: {
        tsconfigRaw: {
          compilerOptions: {
            experimentalDecorators: true,
          },
        },
      },
      format: 'esm',
      input: './src',
      loaders: ['js'],
      pattern: ['**/*.ts'],
    },
  ],
});
