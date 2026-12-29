import { defineBuildConfig } from 'unbuild';

import { prepareBusinessPackage } from '../../../scripts/build-business-package.mjs';

export default defineBuildConfig({
  clean: true,
  hooks: { 'build:done': prepareBusinessPackage },
  declaration: true,
  entries: [
    {
      builder: 'mkdist',
      input: './src',
      loaders: ['vue'],
      pattern: ['**/*.vue'],
    },
    {
      builder: 'mkdist',
      format: 'esm',
      input: './src',
      loaders: ['js'],
      pattern: ['**/*.ts'],
    },
  ],
});
