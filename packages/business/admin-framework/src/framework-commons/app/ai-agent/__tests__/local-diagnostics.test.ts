import { flushPromises, mount } from '@vue/test-utils';

import { afterEach, expect, it, vi } from 'vitest';

import { addLocalIssue, diagnosticText } from '../local-diagnostics';
import LocalIssues from '../local-issues.vue';

afterEach(() => vi.unstubAllGlobals());
it('同类错误合并，保留最近五组且不把外部错误或网址参数带入说明', () => {
  let issues = addLocalIssue([], '检查连接', 'offline');
  issues = addLocalIssue(issues, '检查连接', 'offline');
  expect(issues).toHaveLength(1);
  expect(issues[0]?.count).toBe(2);
  for (const key of [
    'busy',
    'timeout',
    'login',
    'policy',
    'private-response-123456',
  ])
    issues = addLocalIssue(issues, '获取模型', key);
  expect(issues).toHaveLength(5);
  const text = diagnosticText(
    issues,
    'https://support.example.test/path?token=private#account',
  );
  expect(text).toContain('https://support.example.test');
  expect(text).not.toMatch(/private|123456|token=|#account/);
});
it('失败信息在对话内可复制，权限被拒绝时可手动复制', async () => {
  const writeText = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error('denied'));
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const issues = addLocalIssue([], '检查连接', 'offline');
  const wrapper = mount(LocalIssues, {
    props: { issues, retryAt: Date.now() + 5000, waiting: false },
  });
  expect(wrapper.text()).toContain('自动再试');
  await wrapper.get('button').trigger('click');
  await flushPromises();
  expect(wrapper.text()).toContain('已复制');
  expect(writeText.mock.calls[0]?.[0]).toContain('连续 1 次');
  await wrapper.get('button').trigger('click');
  await flushPromises();
  expect(wrapper.get('textarea').element.value).toBe(
    writeText.mock.calls[0]?.[0],
  );
  await wrapper.setProps({ issues: [] });
  expect(wrapper.find('article').exists()).toBe(false);
  wrapper.unmount();
});
