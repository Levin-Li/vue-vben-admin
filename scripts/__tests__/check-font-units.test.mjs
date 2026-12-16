import { expect, it } from 'vitest';

import { fixedFonts } from '../check-font-units.mjs';

it('识别 HTML、内联、动态字号、数字配置和 Tailwind 工具类', () => {
  for (const text of [
    'body{font: 600 15px/1.5 sans-serif}',
    '<p style="font-size: 12px">标题</p>',
    'const style = { fontSize: 14 }',
    'fontSize: size + "px"',
    'fontSize: toFixedPx(16)',
    "'--report-title-size': toFixedPx(component.titleSize || 16)",
    'fontSize: `$' + '{size}px`',
    'class="text-[13px]"',
  ])
    expect(fixedFonts('page.vue', text), text).toHaveLength(1);
});

it('只放行标记范围内的流程画布，不放行普通页面', () => {
  const source = [
    '/*! design-rem: off */',
    '.node { font-size: 14px; }',
    '/*! design-rem: on */',
    '.title { font-size: 16px; }',
    '/* font-size: 20px */',
    '.text { font-size: 1rem; border: 1px solid; }',
  ].join('\n');
  expect(fixedFonts('page.vue', source)).toHaveLength(2);
  expect(
    fixedFonts(
      'packages/business/bpm-designer/src/workflow-graph-canvas.vue',
      source,
    ),
  ).toHaveLength(1);
});
