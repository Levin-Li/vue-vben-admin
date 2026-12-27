import { flushPromises, shallowMount } from '@vue/test-utils';

import { Button, Modal } from 'ant-design-vue';
import { describe, expect, it, vi } from 'vitest';

import FixedQueryEditor from '../fixed-query-editor.vue';

vi.mock('@vben/runtime/stores', () => ({ useUserStore: () => ({ userInfo: {} }) }));
vi.mock(
  '@levin/admin-framework/framework-commons/app/api/json-schema-service',
  () => ({
    jsonSchemaService: {
      genJsonSchema: vi.fn().mockRejectedValue(new Error('加载失败')),
    },
  }),
);
vi.mock('@levin/admin-framework/framework-commons/runtime', () => ({
  requestClient: { get: vi.fn().mockRejectedValue(new Error('加载失败')) },
}));

async function openEditor(props: Record<string, any>) {
  const wrapper = shallowMount(FixedQueryEditor, {
    props,
    global: { renderStubDefaultSlot: true },
  });
  wrapper.findComponent(Button).vm.$emit('click');
  await flushPromises();
  return wrapper;
}

describe('菜单参数编辑器回退', () => {
  it('没有可复用查询表单时禁用表单条件，并仍可逐项编辑扩展条件', async () => {
    const wrapper = shallowMount(FixedQueryEditor, {
      props: { modelValue: {} },
      global: { renderStubDefaultSlot: true },
    });
    const buttons = wrapper.findAllComponents(Button);

    const formButton = buttons[0];
    const extensionButton = buttons[1];
    if (!formButton || !extensionButton) throw new Error('缺少查询编辑按钮');
    expect(formButton.props('disabled')).toBe(true);
    extensionButton.vm.$emit('click');
    await flushPromises();

    expect(wrapper.findComponent(Modal).props('title')).toBe('扩展查询条件');
    expect(wrapper.text()).toContain('新增条件');
    wrapper.unmount();
  });

  it('没有公共查询配置时使用JSON，保存仍为原对象', async () => {
    const wrapper = await openEditor({
      modelValue: { success: false, count: 0 },
    });
    expect(wrapper.findComponent({ name: 'json-editor-field' }).exists()).toBe(
      true,
    );
    wrapper.findComponent(Modal).vm.$emit('ok');
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([
      { success: false, count: 0 },
    ]);
    wrapper.unmount();
  });
  it('schema加载失败后回退JSON且不丢失现有条件', async () => {
    const wrapper = await openEditor({
      modelValue: { names: ['甲'] },
      paramsEditor: 'class:demo.Query',
    });
    expect(wrapper.findComponent({ name: 'json-editor-field' }).exists()).toBe(
      true,
    );
    wrapper.findComponent(Modal).vm.$emit('ok');
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([
      { names: ['甲'] },
    ]);
    wrapper.unmount();
  });
  it('显式Schema优先于页面查询配置且保留原有值', async () => {
    const loadConfig = vi.fn();
    const wrapper = await openEditor({
      modelValue: { count: 0 },
      paramsEditor:
        '{"type":"object","properties":{"count":{"type":"number"}}}',
      loadConfig,
    });
    expect(loadConfig).not.toHaveBeenCalled();
    expect(
      wrapper.findComponent({ name: 'json-schema-form-field' }).exists(),
    ).toBe(true);
    wrapper.findComponent(Modal).vm.$emit('ok');
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([{ count: 0 }]);
    wrapper.unmount();
  });

  it('表单已配置的固定条件不会重复计入扩展条件，扩展保存也不丢它', async () => {
    const loadConfig = vi.fn().mockResolvedValue({
      fields: [{ key: 'name', label: '名称', search: true, type: 'text' }],
    });
    const wrapper = shallowMount(FixedQueryEditor, {
      props: { modelValue: { name: '客户甲' }, loadConfig },
      global: { renderStubDefaultSlot: true },
    });
    await flushPromises();
    const vm = wrapper.vm as any;
    expect(vm.formCount).toBe(1);
    expect(vm.extensionCount).toBe(0);
    await vm.edit(true);
    expect(vm.extensionRows).toHaveLength(0);
    vm.save();
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([
      { name: '客户甲' },
    ]);
    wrapper.unmount();
  });
});
