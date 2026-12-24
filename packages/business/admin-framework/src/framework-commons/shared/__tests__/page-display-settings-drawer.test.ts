import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { defineComponent, nextTick } from 'vue';

import { Select, Switch } from 'ant-design-vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchDictOptions, fetchEnumOptions, fetchOptions } from '../../api';
import { roleOptionsLoader } from '../config-helpers';
import PageDisplaySettingsDrawer from '../page-display-settings-drawer-v2.vue';
import PageDisplaySettingsDetailTab from '../page-display-settings-detail-tab-v2.vue';
import PageDisplaySettingsListTab from '../page-display-settings-list-tab-v2.vue';

vi.mock('../../api', () => ({
  fetchDictOptions: vi.fn().mockResolvedValue([]),
  fetchEnumOptions: vi.fn().mockResolvedValue([]),
  fetchOptions: vi.fn().mockResolvedValue([]),
}));

vi.mock('../config-helpers', () => ({
  OAK_BASE_API_MODULE: 'com.levin.oak.base',
  roleOptionsLoader: vi.fn().mockResolvedValue([]),
}));

vi.mock('../script-workbench-dialog.vue', () => ({
  default: defineComponent({
    name: 'ScriptWorkbenchDialog',
    props: { testContext: Object },
    template: '<div />',
  }),
}));

// 大字段抽屉挂载真实 Ant Design 控件，全量并行运行时给渲染留出有界时间。
vi.setConfig({ testTimeout: 20_000 });

// 测试失败时也卸载 Teleport 和事件监听，避免下一例读到上例的页签或字段行。
enableAutoUnmount(afterEach);
beforeEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function mountDrawer(saving: boolean, showOperationColumn = false) {
  return mount(PageDisplaySettingsDrawer, {
    attachTo: document.body,
    props: {
      code: '/clob/V1/Area',
      fields: [{ key: 'name', label: '名称', search: true }],
      detailFields: [{ key: 'name', label: '名称' }],
      modelValue: { version: 1 },
      open: true,
      saving,
      showOperationColumn,
    },
  });
}

function getUploadButton() {
  return Array.from(document.body.querySelectorAll('button')).find((button) =>
    button.textContent?.includes('上传设置'),
  ) as HTMLButtonElement;
}

function getTitleAliasInput() {
  return document.body.querySelector(
    'input[placeholder="名称"]',
  ) as HTMLInputElement;
}

function getTab(title: string) {
  return Array.from(document.body.querySelectorAll('[role="tab"]')).find(
    (tab) => tab.textContent?.trim() === title,
  ) as HTMLElement;
}



describe('页面展示设置抽屉', () => {
  it('首次以打开状态挂载时也初始化编辑目录一次', async () => {
    for (const loader of [
      fetchOptions,
      fetchDictOptions,
      fetchEnumOptions,
      roleOptionsLoader,
    ]) {
      vi.mocked(loader).mockClear();
    }
    const wrapper = mountDrawer(false);
    try {
      await flushPromises();
      expect(fetchOptions).toHaveBeenCalledTimes(1);
      expect(roleOptionsLoader).toHaveBeenCalledTimes(1);
      await nextTick();
      expect(fetchOptions).toHaveBeenCalledTimes(1);
      expect(roleOptionsLoader).toHaveBeenCalledTimes(1);
    } finally {
      wrapper.unmount();
    }
  });

  it('加载记录后用记录范围整体替换旧范围，未命中时清空', async () => {
    const wrapper = mountDrawer(false);
    const savedScope = () =>
      (
        wrapper.emitted('save')?.at(-1)?.[0] as
          | { scope: Record<string, unknown> }
          | undefined
      )?.scope;
    try {
      await flushPromises();
      await wrapper.setProps({
        initialScope: { tenantId: 'old-tenant', domain: 'old.example.com' },
        scopeLoadVersion: 1,
      });
      getUploadButton().click();
      expect(savedScope()).toMatchObject({
        tenantId: 'old-tenant',
        domain: 'old.example.com',
      });
      await wrapper.setProps({
        initialScope: { tenantId: 'saved-tenant' },
        scopeLoadVersion: 2,
      });
      getUploadButton().click();
      expect(savedScope()).toMatchObject({
        tenantId: 'saved-tenant',
        domain: undefined,
      });
      await wrapper.setProps({ initialScope: {}, scopeLoadVersion: 3 });
      getUploadButton().click();
      expect(savedScope()).toEqual({
        domain: undefined,
        orgCategory: undefined,
        orgType: undefined,
        tenantId: undefined,
        userCategory: undefined,
        userType: undefined,
      });
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('计算属性详情补齐后保持数组与字段身份稳定', async () => {
    // 一个计算属性就能触发旧实现的重复替换，测试不依赖大字段规模。
    const wrapper = mountDrawer(false);
    try {
      await wrapper.setProps({
        detailFields: [
          { key: 'admin', label: '管理员', hasBackingField: false },
        ],
      });
      const state = wrapper.vm.$.setupState as unknown as {
        ensureFields: (
          view: 'detail',
        ) => Array<{ hidden?: boolean; key: string; label?: string }>;
      };
      const fields = state.ensureFields('detail');
      const field = fields[0];
      if (!field) throw new Error('缺少计算属性详情草稿');
      field.label = '身份标识';

      // 补齐既不能反复生成对象，也不能丢弃已有字段草稿。
      expect(state.ensureFields('detail')).toBe(fields);
      expect(state.ensureFields('detail')[0]).toBe(fields[0]);
      expect(fields[0]).toMatchObject({ hidden: true, label: '身份标识' });

      // 显式错误的展示值只纠正一次，纠正后仍应复用已补齐结果。
      field.hidden = false;
      const corrected = state.ensureFields('detail');
      expect(corrected[0]).toMatchObject({ hidden: true, label: '身份标识' });
      expect(state.ensureFields('detail')).toBe(corrected);
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('将详情和展示列表的专属设置交由独立 Tab 组件渲染', async () => {
    const wrapper = mountDrawer(false);
    await flushPromises();

    getTab('详情表单').click();
    await flushPromises();
    expect(wrapper.findComponent(PageDisplaySettingsDetailTab).exists()).toBe(
      true,
    );

    getTab('展示列表').click();
    await flushPromises();
    expect(wrapper.findComponent(PageDisplaySettingsListTab).exists()).toBe(
      true,
    );

    wrapper.unmount();
    document.body.innerHTML = '';
  });

  it('含用户身份计算属性时可反复切换详情、修改标题并保存完整草稿', async () => {
    // 模拟用户页真实身份字段；只需两个字段便能覆盖递归更新的触发条件。
    const fields = [
      { key: 'name', label: '名称', search: true, table: true },
      { key: 'admin', label: '管理员', hasBackingField: false, form: false },
    ];
    const wrapper = mount(PageDisplaySettingsDrawer, {
      attachTo: document.body,
      props: {
        code: '/clob/V1/User',
        fields,
        detailFields: fields,
        modelValue: { version: 1 },
        open: false,
      },
    });
    try {
      await wrapper.setProps({ open: true });
      await flushPromises();

      // 等待每轮渲染稳定，任一未处理的递归更新异常都会使 Vitest 失败。
      for (const title of [
        '详情表单',
        '展示列表',
        '新增表单',
        '编辑表单',
        '详情表单',
      ]) {
        getTab(title).click();
        await flushPromises();
      }
      const aliasInput = getTitleAliasInput();
      aliasInput.value = '用户名称';
      aliasInput.dispatchEvent(new Event('input', { bubbles: true }));
      await flushPromises();
      getTab('查询表单').click();
      await flushPromises();
      getTab('详情表单').click();
      await flushPromises();
      expect(getTitleAliasInput().value).toBe('用户名称');

      // 保存仍包含身份字段的隐藏约束与用户修改，不能以过滤字段规避崩溃。
      getUploadButton().click();
      await flushPromises();
      const payload = wrapper.emitted('save')?.[0]?.[0] as {
        config: {
          detail: {
            fields: Array<{ hidden?: boolean; key: string; label?: string }>;
          };
        };
      };
      expect(payload.config.detail.fields).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ key: 'admin', hidden: true }),
          expect.objectContaining({ key: 'name', label: '用户名称' }),
        ]),
      );
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('大字段页签共用一棵活动编辑树并复用同键输入控件', async () => {
    // 允许旧实现完成帧调度，以直接对照切换是否不必要地重建控件。
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      queueMicrotask(() => callback(performance.now()));
      return 1;
    });
    const fields = Array.from({ length: 13 }, (_, index) => ({
      key: `field_${index}`,
      label: `字段 ${index}`,
      search: true,
      table: true,
    }));
    const wrapper = mount(PageDisplaySettingsDrawer, {
      attachTo: document.body,
      props: {
        code: '/clob/V1/LargeFieldSet',
        detailFields: fields,
        fields,
        modelValue: { version: 1 },
        open: true,
        saving: false,
      },
    });
    try {
      await flushPromises();
      const content = document.body.querySelector(
        '.page-display-settings-tab-content',
      );
      const input = document.body.querySelector('input[placeholder="字段 0"]');
      getTab('新增表单').click();
      await flushPromises();
      expect(
        document.body.querySelector('.page-display-settings-tab-content'),
      ).toBe(content);
      expect(document.body.querySelector('input[placeholder="字段 0"]')).toBe(
        input,
      );

      // 即使连续切换也只有最后一个视图，不留下后台缓存树；关闭时完整卸载。
      getTab('编辑表单').click();
      getTab('详情表单').click();
      getTab('展示列表').click();
      await flushPromises();
      expect(wrapper.findComponent(PageDisplaySettingsListTab).exists()).toBe(
        true,
      );
      expect(wrapper.findComponent(PageDisplaySettingsDetailTab).exists()).toBe(
        false,
      );
      expect(
        document.body.querySelectorAll('.page-display-settings-tab-content'),
      ).toHaveLength(1);
      await wrapper.setProps({ open: false });
      await flushPromises();
      expect(
        document.body.querySelector('.page-display-settings-tab-content'),
      ).toBeNull();
    } finally {
      vi.unstubAllGlobals();
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('复用控件后各视图的标题和提交状态仍独立读写', async () => {
    const wrapper = mountDrawer(false);
    // 同一字段在三个视图使用不同值，验证复用后事件始终写入当前草稿。
    const scenes = [
      { tab: '查询表单', alias: '查询标题', mode: 'hidden-submit' },
      { tab: '新增表单', alias: '新增标题', mode: 'disabled-submit' },
      { tab: '编辑表单', alias: '编辑标题', mode: 'hidden-omit' },
    ];
    try {
      await flushPromises();
      for (const scene of scenes) {
        getTab(scene.tab).click();
        await flushPromises();
        const input = getTitleAliasInput();
        expect(input.value).toBe('');
        input.value = scene.alias;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        const mode = document.body.querySelector<HTMLInputElement>(
          `[aria-label="展示与提交"] input[value="${scene.mode}"]`,
        );
        if (!mode) throw new Error('缺少字段提交状态');
        mode.click();
        await flushPromises();
      }

      // 逐一回访核验控件回显，再通过保存载荷检查没有发生跨视图写入。
      for (const scene of scenes) {
        getTab(scene.tab).click();
        await flushPromises();
        expect(getTitleAliasInput().value).toBe(scene.alias);
        expect(
          document.body.querySelector<HTMLInputElement>(
            `[aria-label="展示与提交"] input[value="${scene.mode}"]`,
          )?.checked,
        ).toBe(true);
      }
      getUploadButton().click();
      await flushPromises();
      expect(wrapper.emitted('save')?.at(-1)?.[0]).toMatchObject({
        config: {
          query: {
            fields: [
              { label: '查询标题', hidden: true, submitWhenHidden: true },
            ],
          },
          create: {
            fields: [{ label: '新增标题', hidden: false, disabled: true }],
          },
          edit: {
            fields: [
              { label: '编辑标题', hidden: true, submitWhenHidden: false },
            ],
          },
        },
      });
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('将脚本测试上下文传给公共脚本工作台', async () => {
    const wrapper = mountDrawer(false);
    await wrapper.setProps({
      scriptTestContext: {
        form: { name: '首条记录' },
        org: { name: '当前组织' },
        row: { name: '首条记录' },
        tenant: { name: '当前租户' },
        user: { username: '当前用户' },
      },
    });
    await flushPromises();
    expect(
      wrapper
        .findComponent({ name: 'ScriptWorkbenchDialog' })
        .props('testContext'),
    ).toMatchObject({
      user: { username: '当前用户' },
    });
    wrapper.unmount();
    document.body.innerHTML = '';
  });

  it('initializes domainId as hidden and omitted in every view until the page setting overrides it', async () => {
    const wrapper = mount(PageDisplaySettingsDrawer, {
      attachTo: document.body,
      props: {
        code: '/clob/V1/DomainOwned',
        detailFields: [{ key: 'domainId', label: '归属域' }],
        domainObject: true,
        fields: [
          { key: 'domainId', label: '归属域', search: true, table: true },
        ],
        modelValue: { version: 1 },
        open: true,
        saving: false,
      },
    });
    await flushPromises();

    getUploadButton().click();
    await nextTick();
    const payload = wrapper.emitted('save')![0]![0] as {
      config: Record<string, any>;
    };

    expect(payload.config.query.fields[0]).toMatchObject({ hidden: true });
    expect(payload.config.create.fields[0]).toMatchObject({ hidden: true });
    expect(payload.config.edit.fields[0]).toMatchObject({ hidden: true });
    expect(payload.config.query.fields[0].submitWhenHidden).not.toBe(true);
    expect(payload.config.create.fields[0].submitWhenHidden).not.toBe(true);
    expect(payload.config.edit.fields[0].submitWhenHidden).not.toBe(true);
    expect(payload.config.detail.fields[0]).toMatchObject({ hidden: true });
    expect(payload.config.list.headers[0]).toMatchObject({
      key: 'domainId',
      visible: { mode: 'hidden' },
    });
    wrapper.unmount();
    document.body.innerHTML = '';
  });

  it('上传中禁用上传按钮且不重复提交', async () => {
    const wrapper = mountDrawer(true);
    await flushPromises();

    const button = getUploadButton();
    expect(button).toBeTruthy();
    expect(button.disabled).toBe(true);

    button.click();
    await nextTick();
    expect(wrapper.emitted('save')).toBeUndefined();
    wrapper.unmount();
    document.body.innerHTML = '';
  });

  it('空闲时允许提交当前配置', async () => {
    const wrapper = mountDrawer(false);
    await flushPromises();

    const button = getUploadButton();
    expect(button).toBeTruthy();
    button.click();
    await nextTick();
    expect(wrapper.emitted('save')).toHaveLength(1);
    wrapper.unmount();
    document.body.innerHTML = '';
  });

  it('在查询页签保存独立字段标题别名', async () => {
    const wrapper = mountDrawer(false);
    await flushPromises();

    const input = getTitleAliasInput();
    expect(input).toBeTruthy();
    input.value = '机构名称';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    getUploadButton().click();
    await nextTick();
    expect(wrapper.emitted('save')?.at(-1)?.[0]).toMatchObject({
      config: {
        query: { fields: [{ key: 'name', label: '机构名称' }] },
      },
    });
    wrapper.unmount();
    document.body.innerHTML = '';
  });

  it('切换页签后由共享草稿保留字段编辑值', async () => {
    const wrapper = mountDrawer(false);
    await flushPromises();

    const queryAliasInput = getTitleAliasInput();
    expect(queryAliasInput).toBeTruthy();
    queryAliasInput.value = '查询别名';
    queryAliasInput.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    getTab('展示列表').click();
    await nextTick();
    expect(getTitleAliasInput()).not.toBe(queryAliasInput);

    getTab('查询表单').click();
    await nextTick();
    expect(getTitleAliasInput().value).toBe('查询别名');

    wrapper.unmount();
    document.body.innerHTML = '';
  });

  it('在展示列表的最后提供操作列配置，并保留自动宽度', async () => {
    const wrapper = mountDrawer(false, true);
    await flushPromises();

    getTab('展示列表').click();
    await nextTick();

    expect(document.body.textContent).toContain('编辑');
    getUploadButton().click();
    await nextTick();
    expect(wrapper.emitted('save')?.at(-1)?.[0]).toMatchObject({
      config: {
        list: {
          headers: [
            {
              key: '__actions',
              label: '操作',
            },
          ],
        },
      },
    });

    expect(wrapper.emitted('save')?.at(-1)?.[0]).not.toHaveProperty(
      'config.list.headers.0.width',
    );
    wrapper.unmount();
    document.body.innerHTML = '';
  });

  it('详情空值展示默认开启，关闭后保存并重开回显', async () => {
    const wrapper = mountDrawer(false);
    await flushPromises();
    getTab('详情表单').click();
    await flushPromises();
    const getToggle = () =>
      wrapper
        .findAllComponents(Switch)
        .find((component) => component.attributes('aria-label') === '展示空值');
    expect(getToggle()?.props('checked')).toBe(true);
    getToggle()?.vm.$emit('update:checked', false);
    await nextTick();
    getUploadButton().click();
    await nextTick();
    const saved = (
      wrapper.emitted('save')?.at(-1)?.[0] as { config: Record<string, any> }
    ).config;
    expect(saved.detail.showEmptyValues).toBe(false);
    await wrapper.setProps({ open: false });
    await wrapper.setProps({ open: true, modelValue: saved });
    await flushPromises();
    expect(getToggle()?.props('checked')).toBe(false);
    wrapper.unmount();
    document.body.innerHTML = '';
  });

  it('详情设置排除查询专用字段和显式虚拟列，不按标签误删真实字段', async () => {
    const wrapper = mountDrawer(false);
    await wrapper.setProps({ open: false });
    await wrapper.setProps({
      open: true,
      fields: [
        { key: 'tenantId', label: '归属租户', search: true },
        {
          key: '__tenant',
          label: '归属租户',
          form: false,
          table: true,
          detail: false,
        },
        { key: 'containsName', label: '角色名称', form: false, search: true },
        { key: 'name', label: '角色名称', table: true },
        { key: 'containsCode', label: '角色编码', form: false, search: true },
        { key: 'code', label: '角色编码', table: true },
        { key: 'inType', label: '角色类型', form: false, search: true },
        { key: 'type', label: '角色类型', table: true },
        { key: 'id', label: '角色ID', form: false, search: true, table: true },
        { key: 'createdAt', label: '创建时间', form: false, table: true },
      ],
    });
    await wrapper.setProps({
      detailFields: [
        { key: 'tenantId', label: '归属租户' },
        { key: 'name', label: '角色名称' },
        { key: 'code', label: '角色编码' },
        { key: 'type', label: '角色类型' },
        { key: 'id', label: '角色ID' },
        { key: 'createdAt', label: '创建时间' },
      ],
    });
    await flushPromises();
    getTab('详情表单').click();
    await flushPromises();
    getUploadButton().click();
    await nextTick();
    const saved = (
      wrapper.emitted('save')?.at(-1)?.[0] as { config: Record<string, any> }
    ).config;
    expect(
      saved.detail.fields.map((field: { key: string }) => field.key),
    ).toEqual(['tenantId', 'name', 'code', 'type', 'id', 'createdAt']);
    getTab('查询表单').click();
    await flushPromises();
    getUploadButton().click();
    await nextTick();
    const query = (
      wrapper.emitted('save')?.at(-1)?.[0] as { config: Record<string, any> }
    ).config.query;
    expect(query.fields.map((field: { key: string }) => field.key)).toContain(
      'containsName',
    );
    wrapper.unmount();
    document.body.innerHTML = '';
  });

  it.each([
    ['create', '新增表单'],
    ['edit', '编辑表单'],
  ] as const)('%s 填写模式默认自动，选择快捷后保存回显', async (view, title) => {
    const wrapper = mountDrawer(false);
    await flushPromises();
    getTab(title).click();
    await flushPromises();
    const initialMode = () =>
      wrapper
        .findAllComponents(Select)
        .find((component) => component.attributes('aria-label') === '填写模式');
    expect(initialMode()).toBeDefined();
    expect(initialMode()?.props('value')).toBe('auto');
    initialMode()?.vm.$emit('update:value', 'quick');
    await nextTick();
    getUploadButton().click();
    await nextTick();
    const saved = (
      wrapper.emitted('save')?.at(-1)?.[0] as {
        config: Record<string, any>;
      }
    ).config;
    expect(saved[view].initialMode).toBe('quick');
    await wrapper.setProps({ open: false });
    await wrapper.setProps({ open: true, modelValue: saved });
    await flushPromises();
    expect(initialMode()?.props('value')).toBe('quick');
    wrapper.unmount();
    document.body.innerHTML = '';
  });

  it('标题别名默认留空，未填写时沿用开发配置中的字段名称', async () => {
    const wrapper = mountDrawer(false);
    await flushPromises();

    const input = getTitleAliasInput();
    expect(input).toBeTruthy();
    expect(input.value).toBe('');
    expect(input.placeholder).toBe('名称');

    getUploadButton().click();
    await nextTick();
    expect(wrapper.emitted('save')?.at(-1)?.[0]).toMatchObject({
      config: { query: { fields: [{ key: 'name' }] } },
    });
    expect(
      (wrapper.emitted('save')?.at(-1)?.[0] as any).config.query.fields[0],
    ).not.toHaveProperty('label');
    wrapper.unmount();
    document.body.innerHTML = '';
  });

  it.each(['新增表单', '编辑表单'] as const)(
    '%s 按稳定字段键去重',
    async (tabName) => {
      const wrapper = mount(PageDisplaySettingsDrawer, {
        attachTo: document.body,
        props: {
          code: '/clob/V1/DeduplicatedField',
          detailFields: [],
          fields: [
            { key: 'tenantId', label: '归属租户' },
            { key: 'name', label: '名称' },
            { key: 'tenantId', label: '归属租户' },
          ],
          modelValue: { version: 1 },
          open: true,
          saving: false,
        },
      });
      await flushPromises();
      getTab(tabName).click();
      await flushPromises();
      expect(
        document.body.querySelectorAll('input[placeholder="归属租户"]'),
      ).toHaveLength(1);
      wrapper.unmount();
      document.body.innerHTML = '';
    },
  );

  it('阻止上传重复的最终列表标题', async () => {
    const wrapper = mountDrawer(false);
    await wrapper.setProps({ open: false });
    await wrapper.setProps({
      modelValue: {
        list: {
          headers: [
            {
              key: 'name',
              label: '名称',
              title: '重复标题',
              visible: { mode: 'always' },
            },
            {
              key: 'code',
              label: '编码',
              title: '重复标题',
              visible: { mode: 'always' },
            },
          ],
        },
        version: 1,
      },
      fields: [
        { key: 'name', label: '名称', search: true, table: true },
        { key: 'code', label: '编码', table: true },
      ],
    });
    await wrapper.setProps({ open: true });
    await flushPromises();
    getTab('展示列表').click();
    await flushPromises();
    getUploadButton().click();
    await nextTick();
    expect(wrapper.emitted('save')).toBeUndefined();
    wrapper.unmount();
    document.body.innerHTML = '';
  });

  it('阻止上传重复的最终表单标题', async () => {
    const wrapper = mountDrawer(false);
    await wrapper.setProps({ open: false });
    await wrapper.setProps({
      fields: [
        { key: 'name', label: '名称', search: true },
        { key: 'code', label: '编码' },
      ],
      modelValue: {
        create: {
          fields: [
            { key: 'name', label: '重复标题' },
            { key: 'code', label: '重复标题' },
          ],
        },
        version: 1,
      },
    });
    await wrapper.setProps({ open: true });
    await flushPromises();
    getTab('新增表单').click();
    await flushPromises();
    getUploadButton().click();
    await nextTick();
    expect(wrapper.emitted('save')).toBeUndefined();
    wrapper.unmount();
    document.body.innerHTML = '';
  });
});
