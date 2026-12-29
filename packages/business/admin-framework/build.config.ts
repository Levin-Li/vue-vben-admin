import { prepareLibrary } from './scripts/agency-zh.mjs';
import { syncExperts } from './scripts/experts.mjs';
import { defineBuildConfig } from 'unbuild';

import { prepareBusinessPackage } from '../../../scripts/build-business-package.mjs';

export default defineBuildConfig({
  clean: true,
  hooks: {
    'build:before': async (ctx) => {
      syncExperts(ctx.options.rootDir);
      await prepareLibrary(ctx.options.rootDir, { production: true });
    },
    'build:done': prepareBusinessPackage,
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
