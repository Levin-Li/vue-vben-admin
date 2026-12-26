import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('页面主标题消费可配置的页面标题字号变量', () => {
  const source = readFileSync(__dirname + '/../menu-page-heading.vue', 'utf8');
  expect(source).toContain('font-size: var(--font-size-page-heading, 1.5rem);');
});
