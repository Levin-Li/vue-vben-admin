import { flushPromises, mount } from '@vue/test-utils';

import { afterEach, expect, it, vi } from 'vitest';

import CopyLocalSkill from '../copy-local-skill.vue';
import { localSkillText } from '../local-skill';

afterEach(() => vi.unstubAllGlobals());
it('只输出站点来源和安全的模型标识', () => {
  const text = localSkillText(
    'https://admin.example.org:8443/page?token=private#demo',
    'bad\ncommand',
    'bad input',
  );
  expect(text).toContain('目标网页来源：https://admin.example.org:8443');
  expect(text).toContain('pnpm agent:codex');
  expect(text).not.toContain('agent:codex https://');
  expect(text).toContain('实际 Origin 和六位数字');
  expect(text).not.toMatch(/private|command|bad input|#demo/);
  expect(text).toContain('/pair');
  expect(text).not.toContain('report.catalog');
});
it('未连接时复制启动说明，连接后读取当前模型和档位', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const wrapper = mount(CopyLocalSkill);
  await wrapper.get('button').trigger('click');
  await flushPromises();
  expect(writeText.mock.calls[0]?.[0]).toContain('使用账号目录默认值');
  expect(wrapper.text()).toContain('已复制');
  await wrapper.setProps({ model: 'example-model', effort: 'high' });
  await wrapper.get('button').trigger('click');
  expect(writeText.mock.calls[1]?.[0]).toContain(
    '本机模型：example-model\n推理强度：high',
  );
  wrapper.unmount();
});
it('剪贴板失败可手工复制并收起', async () => {
  vi.stubGlobal('navigator', {
    clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
  });
  const wrapper = mount(CopyLocalSkill);
  await wrapper.get('button').trigger('click');
  await flushPromises();
  const field = wrapper.get('textarea').element as HTMLTextAreaElement;
  expect(field.value).toContain('codex app-server');
  expect(field.readOnly).toBe(true);
  await wrapper.get('.manual-copy button').trigger('click');
  expect(wrapper.find('textarea').exists()).toBe(false);
  wrapper.unmount();
});
