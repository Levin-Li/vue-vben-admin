import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(
  resolve(
    process.cwd(),
    'packages/business/admin-framework/src/framework-commons/shared/dynamic-crud-page.vue',
  ),
  'utf8',
);

describe('公共 CRUD 调用方属性透传', () => {
  it('多根模板关闭自动继承并把调用方属性绑定到 Page', () => {
    expect(source).toContain('defineOptions({ inheritAttrs: false })');
    expect(source).toContain('v-bind="$attrs"');
  });
});
