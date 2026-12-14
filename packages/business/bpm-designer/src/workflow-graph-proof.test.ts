/* eslint-disable vue/one-component-per-file -- 测试需要多个受控宿主验证重挂载与独立任务图。 */
/* 多个受控测试宿主用于模拟窗口保留挂载和重新挂载。 */

import type { WorkflowDefinitionVersion } from './types';
import type { WorkflowStateGraph } from './workflow-state-graph';
import type { WorkflowTaskGraph } from './workflow-task-graph';

import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, ref, toRaw } from 'vue';

import { Button, Input } from 'ant-design-vue';
import { describe, expect, it, vi } from 'vitest';

import { definitionFingerprint } from './definition-model';
import WorkflowDefinitionWorkbench from './workflow-definition-workbench.vue';
import { WorkflowDesignerService } from './workflow-designer-service';
import { createTaskGraph } from './workflow-task-graph';

vi.mock('@levin/admin-framework', () => ({
  RequestService: class {
    constructor(readonly basePath: string) {}
  },
  UserOrgSelector: {
    name: 'UserOrgSelector',
    props: [
      'modelValue',
      'disabled',
      'selectedRecords',
      'userSearchApi',
      'resolveRecords',
    ],
    template: '<div />',
  },
}));
function definition(): WorkflowStateGraph {
  return {
    schemaVersion: 4,
    name: '真实审批',
    processKey: 'proof_review',
    businessBinding: {
      businessEntityKey: 'example.Order',
      stateField: 'state',
      stateType: 'string',
      stateMapping: [
        { value: 'Draft', label: '草稿' },
        { value: 'Review', label: '审批' },
        { value: 'Done', label: '完成' },
      ],
    },
    startNodeId: 'draft',
    nodes: [
      { id: 'draft', name: '草稿', stateValue: 'Draft' },
      {
        id: 'review',
        name: '审批',
        stateValue: 'Review',
        approval: {
          mode: 'NONE',
          candidateUsers: ['u'],
          candidateGroups: [],
          completionEvent: 'approved',
        },
      },
      {
        id: 'done',
        name: '完成',
        stateValue: 'Done',
        terminal: true,
        outcome: 'Approved',
      },
    ],
    events: [
      { id: 'submit', title: '提交', trigger: 'manual' },
      { id: 'approved', title: '同意', trigger: 'task' },
    ],
    edges: [
      { id: 'a', source: 'draft', event: 'submit', target: 'review' },
      { id: 'b', source: 'review', event: 'approved', target: 'done' },
    ],
    simulationPolicy: {
      cases: [
        {
          variables: {},
          steps: [{ event: 'submit' }, { action: 'approve', userId: 'u' }],
        },
      ],
    },
  };
}

describe('固定版本模拟证明与查看状态', () => {
  it('真实组件模拟refreshed后缩窄、关闭重开及重挂载不产生坐标或别名修改，真实编辑仍撤销发布资格', async () => {
    const graph = definition();
    const current = ref<WorkflowDefinitionVersion>({
      id: 'v2',
      lifecycle: 'Draft',
      lowflowDefinition: structuredClone(graph),
    });
    const model = ref<WorkflowStateGraph>(structuredClone(graph));
    const key = ref(0);
    const open = ref(true);
    const width = ref('1280px');
    const service = new WorkflowDesignerService();
    // 服务响应对象键顺序与打开前不同，语义相同仍应是未修改状态。
    const responseGraph = {
      ...graph,
      nodes: graph.nodes.map(
        (node) =>
          Object.fromEntries(Object.entries(node).toReversed()) as typeof node,
      ),
    };
    vi.spyOn(service, 'startSimulation').mockResolvedValue({
      id: 'v2',
      lifecycle: 'Testing',
      lowflowDefinition: structuredClone(responseGraph),
      simulationReport: {
        successful: true,
        coveredBranches: ['a', 'b'],
        uncoveredBranches: [],
      },
    });
    const host = defineComponent({
      setup: () => () =>
        h(
          'div',
          { style: { display: open.value ? '' : 'none', width: width.value } },
          [
            h(WorkflowDefinitionWorkbench, {
              key: key.value,
              definition: model.value,
              version: current.value,
              service,
              options: {
                users: [{ id: 'u', label: '办理人' }],
                stateBusinessObjects: [
                  {
                    entityKey: 'example.Order',
                    title: '订单',
                    provider: 'jpa',
                    selectable: true,
                    fields: [
                      {
                        key: 'workflowStatus',
                        title: '业务状态',
                        type: 'string',
                        nullable: false,
                        stateFieldAllowed: true,
                        conditionAllowed: true,
                      },
                    ],
                  },
                ],
              },
              onRefreshed: (value) => {
                current.value = value;
              },
              'onUpdate:definition': (value) => {
                if (value.schemaVersion === 4) model.value = value;
              },
            }),
          ],
        ),
    });
    const wrapper = mount(host);
    await flushPromises();
    const button = (text: string) =>
      wrapper
        .findAllComponents(Button)
        .find((item) => item.text().replaceAll(/\s/g, '') === text);
    expect(button('保存草稿')?.props('disabled')).toBe(true);
    await button('试跑流程')?.trigger('click');
    await flushPromises();
    expect(button('发布')?.props('disabled')).toBe(false);
    expect(model.value).not.toBe(current.value.lowflowDefinition);
    const snapshot = definitionFingerprint(model.value);
    wrapper
      .findAllComponents(Input)
      .find((input) => input.props('value') === '草稿')
      ?.vm.$emit('update:value', '草稿');
    await flushPromises();
    expect(definitionFingerprint(model.value)).toBe(snapshot);
    const node = wrapper.get('button[aria-label="配置状态 草稿"]');
    Object.defineProperty(node.element, 'setPointerCapture', {
      value: () => {},
    });
    await node.trigger('pointerdown', {
      button: 0,
      buttons: 1,
      clientX: 100,
      clientY: 100,
    });
    await node.trigger('pointermove', {
      buttons: 1,
      clientX: 100,
      clientY: 100,
    });
    await node.trigger('lostpointercapture');
    width.value = '700px';
    open.value = false;
    await flushPromises();
    await node.trigger('pointermove', {
      buttons: 0,
      clientX: 160,
      clientY: 140,
    });
    open.value = true;
    await flushPromises();
    key.value++;
    await flushPromises();
    expect(definitionFingerprint(model.value)).toBe(snapshot);
    expect(model.value.nodes[0]).not.toHaveProperty('x');
    expect(model.value.variables).toBeUndefined();
    expect(button('保存草稿')?.props('disabled')).toBe(true);
    expect(button('发布')?.props('disabled')).toBe(false);
    wrapper
      .findAllComponents(Input)
      .find((input) => input.props('value') === '草稿')
      ?.vm.$emit('update:value', '草稿修改');
    await flushPromises();
    expect(button('保存草稿')?.props('disabled')).toBe(false);
    expect(button('发布')?.props('disabled')).toBe(true);
    const saved = current.value.lowflowDefinition;
    expect(saved?.schemaVersion === 4 ? saved.nodes[0]?.name : undefined).toBe(
      '草稿',
    );
  });
});

// 新任务图同样必须保留已保存证明，查看字段目录不能成为一次设计修改。
describe('任务图工作台证明边界', () => {
  it('测试通过的任务图打开保持可发布，真实修改撤销发布资格且不污染版本', async () => {
    const graph = createTaskGraph(
      definition().businessBinding,
      'task_proof',
      '任务审批',
    );
    const current = ref<WorkflowDefinitionVersion>({
      id: 'task-v1',
      lifecycle: 'Testing',
      lowflowDefinition: structuredClone(graph),
      simulationReport: { successful: true },
    });
    const staff = ref([
      { id: 'alice', label: '部门经理', kind: 'user' as const },
    ]);
    const model = ref<WorkflowTaskGraph>(structuredClone(graph));
    const service = new WorkflowDesignerService();
    vi.spyOn(service, 'saveDraft').mockRejectedValue({
      msg: '草稿修订已改变，请刷新后重试。',
    });
    const host = defineComponent({
      setup: () => () =>
        h(WorkflowDefinitionWorkbench, {
          definition: model.value,
          version: current.value,
          service,
          options: {
            users: staff.value,
            stateBusinessObjects: [
              {
                entityKey: 'example.Order',
                title: '订单',
                provider: 'jpa',
                selectable: true,
                fields: [
                  {
                    key: 'amount',
                    title: '金额',
                    type: 'integer',
                    stateFieldAllowed: false,
                    nullable: false,
                    conditionAllowed: true,
                  },
                ],
              },
            ],
          },
          'onUpdate:definition': (value) => {
            if (value.schemaVersion === 5) model.value = value;
          },
        }),
    });
    const wrapper = mount(host);
    await flushPromises();
    const button = (text: string) =>
      wrapper
        .findAllComponents(Button)
        .find((item) => item.text().replaceAll(/\s/g, '') === text);
    expect(button('保存草稿')?.props('disabled')).toBe(true);
    expect(button('发布')?.props('disabled')).toBe(false);
    expect(model.value.variables).toEqual({});
    expect(wrapper.text()).toContain('简易审批');
    expect(wrapper.text()).toContain('业务审批设计');
    const workbench = wrapper.findComponent(WorkflowDefinitionWorkbench);
    await button('上级→部门负责人')?.trigger('click');
    await flushPromises();
    expect(wrapper.findAll('.review-step')).toHaveLength(2);
    expect(workbench.emitted('pending')?.at(-1)).toEqual([true]);
    expect(button('发布')?.props('disabled')).toBe(true);
    await button('取消本次设置')?.trigger('click');
    await flushPromises();
    expect(workbench.emitted('pending')?.at(-1)).toEqual([false]);
    await button('简易审批')?.trigger('click');
    expect(wrapper.find('.plans').exists()).toBe(false);
    await button('业务审批设计')?.trigger('click');
    const picker = wrapper.findComponent({ name: 'UserOrgSelector' });
    const search = picker.props('userSearchApi');
    expect(await search({ keyword: '经理' })).toEqual([
      { id: 'alice', name: '部门经理' },
    ]);
    expect(await search({ keyword: '其他' })).toEqual([]);
    staff.value = [];
    await flushPromises();
    expect(
      await wrapper
        .findComponent({ name: 'UserOrgSelector' })
        .props('userSearchApi')({ keyword: '经理' }),
    ).toEqual([]);
    staff.value = [{ id: 'alice', label: '部门经理', kind: 'user' }];
    await flushPromises();
    wrapper
      .findComponent({ name: 'UserOrgSelector' })
      .vm.$emit('update:modelValue', 'alice');
    await flushPromises();
    expect(button('发布')?.props('disabled')).toBe(true);
    expect(button('复杂流程设计')?.props('disabled')).toBe(true);
    await button('取消本次设置')?.trigger('click');
    await flushPromises();
    await button('复杂流程设计')?.trigger('click');
    await flushPromises();
    expect(button('发布')?.props('disabled')).toBe(false);
    wrapper
      .findAllComponents(Input)
      .find((input) => input.props('value') === '开始')
      ?.vm.$emit('update:value', '开始申请');
    await flushPromises();
    expect(button('保存草稿')?.props('disabled')).toBe(false);
    expect(button('发布')?.props('disabled')).toBe(true);
    const saved = current.value.lowflowDefinition;
    expect(saved?.schemaVersion === 5 ? saved.nodes[0]?.name : undefined).toBe(
      '开始',
    );
    await button('保存草稿')?.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('草稿修订已改变，请刷新后重试。');
    expect(model.value.nodes[0]?.name).toBe('开始申请');
    expect(button('保存草稿')?.props('disabled')).toBe(false);
    wrapper.unmount();
  });
});

describe('简易审批连续检查', () => {
  function setup() {
    const graph = createTaskGraph(
      definition().businessBinding,
      'quick',
      '请假',
    );
    const model = ref(graph);
    const version = ref<WorkflowDefinitionVersion>({
      id: 'v1',
      lifecycle: 'Draft',
      optimisticLock: 7,
      lowflowDefinition: structuredClone(graph),
    });
    const service = new WorkflowDesignerService();
    const save = vi
      .spyOn(service, 'saveDraft')
      .mockImplementation(async (id, body) => ({
        id,
        lifecycle: 'Draft' as const,
        optimisticLock: 8,
        lowflowDefinition: structuredClone(body),
      }));
    const check = vi
      .spyOn(service, 'startSimulation')
      .mockImplementation(async () => ({
        ...version.value,
        lifecycle: 'Testing' as const,
        simulationReport: { successful: true },
      }));
    const publish = vi.spyOn(service, 'publishAfterSimulation');
    const simulate = ref(true);
    const wrapper = mount(
      defineComponent({
        setup: () => () =>
          h(WorkflowDefinitionWorkbench, {
            definition: model.value,
            version: version.value,
            service,
            permissions: { simulate: simulate.value },
            options: {
              users: [{ id: 'alice', kind: 'user', label: '李经理' }],
              stateBusinessObjects: [
                {
                  entityKey: 'example.Order',
                  title: '请假单',
                  provider: 'demo',
                  selectable: true,
                  fields: [
                    {
                      key: 'state',
                      title: '状态',
                      type: 'string',
                      stateFieldAllowed: true,
                      nullable: false,
                      approvalDefaults: {
                        approved: 'Done',
                        rejected: 'Draft',
                        readableFields: ['reason', 'secret'],
                      },
                    },
                    {
                      key: 'reason',
                      title: '申请事由',
                      type: 'string',
                      stateFieldAllowed: false,
                      nullable: true,
                    },
                  ],
                },
              ],
            },
            onRefreshed: (value: WorkflowDefinitionVersion) => {
              version.value = value;
            },
            'onUpdate:definition': (value) => {
              if (value.schemaVersion === 5) model.value = value;
            },
          }),
      }),
    );
    const button = (name: string) =>
      wrapper
        .findAllComponents(Button)
        .find((item) => item.text().replaceAll(/\s/g, '') === name);
    wrapper
      .findComponent({ name: 'UserOrgSelector' })
      .vm.$emit('update:modelValue', 'alice');
    return { button, wrapper, save, check, publish, version, simulate };
  }
  it('只带入可选内容，按修订号保存再试跑，发布仍须确认', async () => {
    const { button, wrapper, save, check, publish } = setup();
    await flushPromises();
    expect(wrapper.text()).toContain('申请事由');
    await button('保存并检查')?.trigger('click');
    await flushPromises();
    expect(save).toHaveBeenCalledWith(
      'v1',
      expect.objectContaining({
        nodes: expect.arrayContaining([
          expect.objectContaining({ readableFields: ['reason'] }),
        ]),
      }),
      7,
    );
    expect(check).toHaveBeenCalledTimes(1);
    expect(button('发布')?.props('disabled')).toBe(false);
    expect(publish).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it.each([false, true])(
    '首次试跑补齐摘要，其他设计变更仍阻断 %s',
    async (changed) => {
      const { button, wrapper, check, version } = setup();
      const contractDigest = 'a'.repeat(64);
      check.mockImplementationOnce(async () => {
        const graph = structuredClone(toRaw(version.value.lowflowDefinition));
        if (graph?.schemaVersion !== 5) throw new Error('缺少审批设计');
        return {
          ...version.value,
          lifecycle: 'Testing',
          simulationReport: { successful: true },
          lowflowDefinition: {
            ...graph,
            name: changed ? '其他人改过的流程' : graph.name,
            businessBinding: { ...graph.businessBinding, contractDigest },
          },
        };
      });
      await flushPromises();
      await button('保存并检查')?.trigger('click');
      await flushPromises();
      expect(button('发布')?.props('disabled')).toBe(changed);
      if (changed) expect(wrapper.text()).toContain('流程已被修改');
      else
        expect(version.value.lowflowDefinition).toHaveProperty(
          'businessBinding.contractDigest',
          contractDigest,
        );
      wrapper.unmount();
    },
  );
  it('首次试跑不能接受格式错误的摘要', async () => {
    const { button, wrapper, check, version } = setup();
    check.mockImplementationOnce(async () => {
      const graph = structuredClone(toRaw(version.value.lowflowDefinition));
      if (graph?.schemaVersion !== 5) throw new Error('缺少审批设计');
      return {
        ...version.value,
        lifecycle: 'Testing',
        simulationReport: { successful: true },
        lowflowDefinition: {
          ...graph,
          businessBinding: {
            ...graph.businessBinding,
            contractDigest: 'invalid',
          },
        },
      };
    });
    await flushPromises();
    await button('保存并检查')?.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('流程已被修改');
    expect(button('发布')?.props('disabled')).toBe(true);
    wrapper.unmount();
  });
  it('已有摘要变化时不可沿用上次通过的发布资格', async () => {
    const { button, wrapper, check, version } = setup();
    for (const digest of ['a'.repeat(64), 'b'.repeat(64)]) {
      check.mockImplementationOnce(async () => {
        const graph = structuredClone(toRaw(version.value.lowflowDefinition));
        if (graph?.schemaVersion !== 5) throw new Error('缺少审批设计');
        return {
          ...version.value,
          lifecycle: 'Testing',
          simulationReport: { successful: true },
          lowflowDefinition: {
            ...graph,
            businessBinding: {
              ...graph.businessBinding,
              contractDigest: digest,
            },
          },
        };
      });
      await flushPromises();
      await button('保存并检查')?.trigger('click');
      await flushPromises();
      expect(button('发布')?.props('disabled')).toBe(digest.startsWith('b'));
    }
    expect(wrapper.text()).toContain('流程已被修改');
    wrapper.unmount();
  });
  it('当前版本返回检查失败时仍展示具体原因，不允许发布', async () => {
    const { button, wrapper, check, version } = setup();
    check.mockImplementationOnce(async () => ({
      ...version.value,
      lifecycle: 'Draft',
      simulationReport: { successful: false, message: '请补充驳回场景' },
    }));
    await flushPromises();
    await button('保存并检查')?.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('请补充驳回场景');
    expect(button('发布')?.props('disabled')).toBe(true);
    wrapper.unmount();
  });
  it('试跑失败保留草稿，可单独重试，不重复保存', async () => {
    const { button, wrapper, save, check, version } = setup();
    check.mockRejectedValueOnce(new Error('暂时无法检查'));
    await flushPromises();
    await button('保存并检查')?.trigger('click');
    await flushPromises();
    expect(version.value.optimisticLock).toBe(8);
    expect(wrapper.text()).toContain('暂时无法检查');
    expect(button('发布')?.props('disabled')).toBe(true);
    await button('保存并检查')?.trigger('click');
    await flushPromises();
    expect(save).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });
  it('保存冲突不试跑，无试跑权限仍可独立保存', async () => {
    const { button, wrapper, save, check, simulate } = setup();
    save.mockRejectedValueOnce(new Error('草稿已变化'));
    await flushPromises();
    await button('保存并检查')?.trigger('click');
    await flushPromises();
    expect(check).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('草稿已变化');
    simulate.value = false;
    await flushPromises();
    expect(button('保存并检查')).toBeUndefined();
    await button('保存草稿')?.trigger('click');
    await flushPromises();
    expect(save).toHaveBeenCalledTimes(2);
    expect(check).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('切换后丢弃原版本的保存结果，不为新版本发起试跑', async () => {
    const { button, wrapper, save, check, version } = setup();
    let finish!: (value: WorkflowDefinitionVersion) => void;
    save.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await flushPromises();
    await button('保存并检查')?.trigger('click');
    const prior = version.value;
    version.value = { ...prior, id: 'another' };
    await flushPromises();
    finish(prior);
    await flushPromises();
    expect(version.value.id).toBe('another');
    expect(check).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('准备复杂流程时沿用生成的步骤，不保存、不试跑', async () => {
    const { button, wrapper, save, check } = setup();
    await flushPromises();
    await button('生成后继续设计')?.trigger('click');
    await flushPromises();
    expect(button('试跑流程')).toBeDefined();
    expect(button('保存并检查')).toBeUndefined();
    expect(save).not.toHaveBeenCalled();
    expect(check).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
