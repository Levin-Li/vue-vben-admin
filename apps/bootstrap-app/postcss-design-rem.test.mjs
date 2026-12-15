import assert from 'node:assert/strict';
import { test } from 'vitest';
import postcss from 'postcss';
import designRem from '@levin/admin-framework/postcss-design-rem';

test('only convert design lengths, including calculations and negative offsets', async () => {
  const css =
    '@media (min-width: 640px){html{--font-size-base:16px;font-size:16px}.x{width:calc(100% - 32px);margin:-8px 1px 0.5px 1rem;content:"16px";background:url(/32px.png)}}';
  const expected = css.replace('32px);', '2rem);').replace('-8px', '-0.5rem');
  const result = await postcss([designRem()]).process(css, { from: undefined });
  assert.equal(result.css, expected);
  assert.equal(
    (await postcss([designRem()]).process(result.css, { from: undefined })).css,
    expected,
  );
});

test('package styles preserve canvas coordinates and script measurements', async () => {
  const { convertStyleSource } =
    await import('../../scripts/build-design-rem.mjs');
  const source = `<template><div/></template><script setup>const width="48px"</script>
<style scoped lang="scss">.outer{padding:16px;.title{font-size:14px}}
/*! design-rem: off */
.node {width:180px;height:64px}
/*! design-rem: on */
.tools{margin:8px}</style><style>.next{height:32px}</style>`;
  const result = await convertStyleSource(source, 'graph.vue');
  assert.equal(
    result,
    source
      .replace('16px', '1rem')
      .replace('14px', '0.875rem')
      .replace('margin:8px', 'margin:0.5rem')
      .replace('32px', '2rem'),
  );
  assert.equal(await convertStyleSource(result, 'graph.vue'), result);
});

test('线宽保留 px，圆角、内边距和轮廓偏移仍用 rem', async () => {
  const css =
    '@media(min-width:1px){.x{border:1px solid;border-block-start-width:2px;border-width:1px 2px 3px 4px;border-inline-end:3px solid;outline:2px dashed;outline-width:4px;stroke-width:3px;--step-line-width:2px;box-shadow:0 0 0 2px red;border-radius:8px;outline-offset:2px;padding:12px}}';
  const result = await postcss([designRem()]).process(css, { from: undefined });
  assert.equal(
    result.css,
    css
      .replace('radius:8px', 'radius:0.5rem')
      .replace('offset:2px', 'offset:0.125rem')
      .replace('padding:12px', 'padding:0.75rem'),
  );
});
