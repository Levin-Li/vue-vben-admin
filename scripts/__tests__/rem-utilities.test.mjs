// @vitest-environment node
import { readFile } from 'node:fs/promises';

import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import { expect, it } from 'vitest';

import config from '../../apps/bootstrap-app/tailwind.config.mjs';
import designRem from '../../packages/business/admin-framework/scripts/postcss-design-rem.cjs';

// Compare the declarations, including variants and pseudo-elements, after both plugins.
async function compile(utilities) {
  const css = utilities
    .map((name, i) => '.probe' + i + ' { @apply ' + name + '; }')
    .join('\n');
  const { root } = await postcss([
    tailwindcss({
      ...config,
      content: [{ raw: '<div class="block"></div>' }],
      safelist: [],
    }),
    designRem(),
  ]).process(css, { from: undefined });
  const rules = utilities.map(() => []);
  root.walkRules((rule) => {
    const index = rule.selector.match(/\.probe(\d+)/)?.[1];
    if (index !== undefined)
      rules[Number(index)].push([rule.parent.params, rule.toString()]);
  });
  return rules;
}

it('迁移清单中的 Tailwind 写法编译后保持等价', async () => {
  const report = await readFile(
    new URL('../design-rem-source-audit.tsv', import.meta.url),
    'utf8',
  );
  const pairs = new Map();
  for (const row of report.split(/\r?\n/).slice(1)) {
    const [, , , , , , after, before] = row.split('\t');
    if (before && before !== '—') pairs.set(before, after);
  }
  expect(pairs.size).toBe(123);
  const before = await compile([...pairs.keys()]);
  const after = await compile([...pairs.values()]);
  [...pairs.keys()].forEach((name, index) => {
    expect(before[index].length, name).toBeGreaterThan(0);
    expect(after[index], name).toEqual(before[index]);
  });
});
