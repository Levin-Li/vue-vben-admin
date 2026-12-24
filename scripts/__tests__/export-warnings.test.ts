// @vitest-environment node
import { build } from 'vite';
import { describe, expect, it, vi } from 'vitest';

import { getCommonConfig } from '../../internal/vite-config/src/config/common';
import { checkExportWarning } from '../export-warnings.mjs';

describe('公共入口导出检查', () => {
  it('应用和库的公共配置启用同一检查', async () => {
    const config = await getCommonConfig();
    expect(config.build?.rollupOptions?.onwarn).toBe(checkExportWarning);
  });

  it('真实构建遇到两个不同的同名绑定时失败', async () => {
    const { build: options } = await getCommonConfig();
    const modules = new Map([
      ['entry', "export * from 'first'; export * from 'second';"],
      ['first', 'export const duplicate = 1;'],
      ['second', 'export const duplicate = 2;'],
    ]);
    await expect(
      build({
        configFile: false,
        logLevel: 'silent',
        plugins: [
          {
            name: 'export-conflict-fixture',
            resolveId: (id) => (modules.has(id) ? id : null),
            load: (id) => modules.get(id),
          },
        ],
        build: {
          ...options,
          write: false,
          lib: { entry: 'entry', formats: ['es'] },
          rollupOptions: { ...options?.rollupOptions, input: 'entry' },
        },
      }),
    ).rejects.toThrow(/NAMESPACE_CONFLICT.*duplicate/);
  });

  it.each([
    ['NAMESPACE_CONFLICT', 'index.mjs'],
    ['AMBIGUOUS_EXTERNAL_NAMESPACES', 'index.mjs'],
    ['DUPLICATE_EXPORT', 'index.mjs'],
    ['PLUGIN_WARNING', 'Conflicting namespaces: index.mjs'],
    ['PLUGIN_WARNING', 'Duplicate export: foo'],
    ['PLUGIN_WARNING', 'Multiple exports with the same name "foo"'],
    ['PLUGIN_WARNING', 'Export "foo" will be ignored'],
  ])('拦截 %s %s', (code, message) => {
    const forward = vi.fn();
    expect(() => checkExportWarning({ code, message }, forward)).toThrow(
      message,
    );
    expect(forward).not.toHaveBeenCalled();
  });

  it('保留普通警告和上下文', () => {
    const forward = vi.fn();
    const warning = {
      code: 'UNUSED_EXTERNAL_IMPORT',
      message: 'unused import',
    };
    checkExportWarning(warning, forward);
    expect(forward).toHaveBeenCalledWith(warning);
  });
});
