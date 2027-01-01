import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { compileStyle, parse } from 'vue/compiler-sfc';
import { describe, expect, it } from 'vitest';

// 用 Vue 实际的 scoped 样式编译器，防止深色选择器退化为全局规则。
describe('报表组件深色样式隔离', () => {
  it.each([
    ['report-view/report-runtime-card.vue', '.report-card-title'],
    ['report-center/report-design-preview-card.vue', '.design-tone-lavender'],
    ['report-center/report-database-icon.vue', 'img.database-logo'],
  ])('%s 的深色样式仅作用于组件', (file, target) => {
    const path = resolve('packages/business/oak-base-admin/src/modules/com_levin_oak_base/views', file);
    const source = readFileSync(path, 'utf8');
    const styles = parse(source, { filename: path }).descriptor.styles;
    const css = styles.map((style) => {
      const result = compileStyle({ source: style.content, filename: path, id: 'data-v-test', scoped: style.scoped });
      expect(result.errors).toEqual([]);
      return result.code;
    }).join('\n');
    expect(css).not.toMatch(/(?:^|[},])\s*\.dark\s*(?:,|\{)/m);
    expect(css).toContain(`.dark ${target}[data-v-test]`);
  });
});
