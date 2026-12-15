import { defineBuildConfig } from 'unbuild';

import { convertPackageStyles } from '../../../scripts/build-design-rem.mjs';

export default defineBuildConfig({
  clean: true,
  hooks: { 'build:done': convertPackageStyles },
  declaration: true,
  entries: [
    {
      builder: 'mkdist',
      input: './src',
      loaders: [],
      pattern: ['**/*.css', '**/*.scss', '**/*.svg', '**/*.json'],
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
