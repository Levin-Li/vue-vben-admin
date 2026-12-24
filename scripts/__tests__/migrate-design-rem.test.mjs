import { expect, it } from 'vitest';

import {
  fixedDesignSizes,
  inventory,
  migrateSource,
} from '../migrate-design-rem.mjs';

it('only rewrites equivalent CSS declarations, including SCSS and multiple SFC blocks', async () => {
  const source = `<template><div style="width: 48px" /></template>
<script setup>const left = "42px";</script>
<style lang="scss" scoped>
$gap: 12px;
.a {margin:-8px 0 1px 2px; .b{width:calc(100% - 32px); font-size:14px;}}
</style>
<style>.other{padding:8px;gap:var(--gap, 6px);}</style>`;
  const result = await migrateSource(source, 'test.vue');
  expect(result).toBe(
    source
      .replace('-8px 0 1px 2px', '-0.5rem 0 1px 0.125rem')
      .replace('32px', '2rem')
      .replace('14px', '0.875rem')
      .replace('padding:8px', 'padding:0.5rem')
      .replace('--gap, 6px', '--gap, 0.375rem'),
  );
  expect(await migrateSource(result, 'test.vue')).toBe(result);
});

it('keeps the root, breakpoints, fine strokes, strings, URLs and local canvas coordinates', async () => {
  const source = `html{--font-size-base:16px;font-size:16px} @media (min-width:960px){.x{content:"20px";border:1px solid;outline:0.5px;background:url(20px.png)}}
  /*! design-rem: off */
  .node{width:180px}
  /*! design-rem: on */
  .box{padding:1rem}`;
  expect(await migrateSource(source, 'test.css')).toBe(source);
  expect(await migrateSource('const x="23px"', 'a.ts')).toBe('const x="23px"');
});

it('counts each Tailwind dimension separated by underscores without treating identifiers as lengths', () => {
  const rows = inventory(
    'example.vue',
    [
      '<div class="grid-cols-[120px_72px_1fr] text-[11px]" />',
      '<style>',
      '.sample { @apply rounded-[4px_0_0_4px]; }',
      '</style>',
      'const key = "12px_suffix";',
    ].join('\n'),
    false,
  );
  expect(rows.map((row) => row.split('\t')[3])).toEqual([
    '120px',
    '72px',
    '11px',
    '4px',
    '4px',
  ]);
});

it('阻止组件与配置回退到固定设计尺寸，保留列宽和外部值', () => {
  const input = [
    '<Modal :width="840"/>',
    '<Drawer width="960px"/>',
    '<ReportChart :rows="rows" height="180px"/>',
    'modalWidth: 1280,',
    '<Table.Column :width="160"/>',
    '<Modal :width="customerWidth"/>',
    '<ReportChart height="11.25rem"/>',
    "modalWidth: '60rem',",
  ].join('\n');
  expect(fixedDesignSizes(input)).toEqual([1, 2, 3, 4]);
});

it('仅保留指定主题的阴影，继续检查同一规则内的普通尺寸和其他文件', async () => {
  const dir = 'packages/@core/foundation/src/vendor/design/css';
  for (const [theme, prop] of [
    ['galaxy', '--galaxy-glow'],
    ['jade', '--jade-shadow'],
    ['jade', 'box-shadow'],
  ]) {
    const source = `.card{${prop}:inset 0 -3px 4px var(--color);border:1px solid;outline-offset:-1px;padding:8px;backdrop-filter:blur(5px)}`;
    const expected = source.replace('8px', '0.5rem').replace('5px', '0.3125rem');
    expect(await migrateSource(source, `${dir}/${theme}.css`)).toBe(expected);
    expect(await migrateSource(source, `other/${theme}.css`)).toBe(
      expected.replace('-3px 4px', '-0.1875rem 0.25rem'),
    );
  }
});
