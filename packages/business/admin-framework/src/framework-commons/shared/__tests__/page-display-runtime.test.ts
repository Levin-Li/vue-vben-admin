import { describe, expect, it, vi } from 'vitest';
import { loadPageDisplayRuntime } from '../page-display-runtime';
import { resolveUiSettingRuntimeWithScope } from '../../app/api/ui-setting-runtime';

vi.mock('../../app/api/ui-setting-runtime', () => ({
  resolveUiSettingRuntimeWithScope: vi.fn(),
}));

describe('页面系统配置匹配与自身覆盖', () => {
  it('按新页面真实路径和上下文匹配，明确值优先，未配置项使用匹配结果', async () => {
    vi.mocked(resolveUiSettingRuntimeWithScope).mockResolvedValue({
      scope: {},
      setting: { code: '/clob/V1/Org_lite', valueContent: { pageDisplay: {
        query: { autoSearch: true, trimTextInput: true },
        list: { headers: [{ key: 'name', title: '系统名称' }, { key: 'status', title: '状态' }] },
      } } },
    });
    const loaded = await loadPageDisplayRuntime('/clob/V1/Org_lite', 'tenant-context', {
      query: { autoSearch: false },
      list: { headers: [{ key: 'name', title: '' }] },
    }, true);
    expect(resolveUiSettingRuntimeWithScope).toHaveBeenLastCalledWith('/clob/V1/Org_lite', 'tenant-context', { refresh: true });
    expect(loaded.config.query).toMatchObject({ autoSearch: false, trimTextInput: true });
    expect(loaded.config.list?.headers).toEqual([{ key: 'name', title: '' }, { key: 'status', title: '状态' }]);
  });

  it('没有匹配配置时仍应用页面配置，不依赖固定配置引用', async () => {
    vi.mocked(resolveUiSettingRuntimeWithScope).mockResolvedValue({ scope: {}, setting: null });
    const loaded = await loadPageDisplayRuntime('/clob/V1/Org_lite', 'other-context', { query: { autoSearch: false } }, false);
    expect(loaded.config.query?.autoSearch).toBe(false);
    expect(loaded.baseSettings).toBeUndefined();
  });
});
