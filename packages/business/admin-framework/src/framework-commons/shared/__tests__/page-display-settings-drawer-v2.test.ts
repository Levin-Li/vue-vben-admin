import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent } from 'vue';

import { Modal } from 'ant-design-vue';
import { describe, expect, it, vi } from 'vitest';

import type { CrudPageDisplayConfig } from '../types';

import PageDisplaySettingsDrawerV2 from '../page-display-settings-drawer-v2.vue';
import PropertyPanel from '../page-display-settings-v2-property-panel.vue';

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
    props: ['open', 'modelValue', 'testContext', 'title', 'variableGroups'],
    emits: ['update:modelValue', 'update:open'],
    template: '<div />',
  }),
}));

function fieldRow(key: string) {
  const row = document.body.querySelector<HTMLElement>(
    `[data-test="page-display-v2-field-row"][data-field-key="${key}"]`,
  );
  if (!row) throw new Error(`缺少字段 ${key}`);
  return row;
}
async function clickTab(title: string) {
  const tab = [
    ...document.body.querySelectorAll<HTMLElement>('[role="tab"]'),
  ].find((item) => item.textContent?.trim() === title);
  if (!tab) throw new Error(`缺少页签 ${title}`);
  tab.click();
  await flushPromises();
}

function setLeftAlias(key: string, value: string) {
  const input = fieldRow(key).querySelector('input');
  if (!input) throw new Error('缺少左侧别名输入');
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function clickGroupConfirmation(text: string) {
  const button = [
    ...document.body.querySelectorAll<HTMLButtonElement>(
      '.ant-modal-confirm button',
    ),
  ].find((item) => item.textContent?.replaceAll(/\s/g, '') === text);
  if (!button) throw new Error(`缺少确认按钮：${text}`);
  button.click();
  await flushPromises();
}
function mountEditor(modelValue: CrudPageDisplayConfig = { version: 1 }) {
  const fields = Array.from({ length: 30 }, (_, index) => ({
    key: `field_${index}`,
    label: `字段 ${index}`,
    layoutGroup: index < 15 ? 'basic' : 'extra',
    layoutGroupTitle: index < 15 ? '基本信息' : '补充信息',
    search: true,
    table: true,
  }));
  return mount(PageDisplaySettingsDrawerV2, {
    attachTo: document.body,
    props: {
      code: '/clob/V1/User',
      fields,
      detailFields: [
        ...fields,
        { key: 'admin', label: '管理员', hasBackingField: false },
      ],
      modelValue,
      open: true,
      actionCandidates: [{ key: 'builtin:edit', label: '编辑' }],
      showOperationColumn: true,
    },
  });
}
function upload() {
  const button = [
    ...document.body.querySelectorAll<HTMLButtonElement>('button'),
  ].find((item) => item.textContent?.includes('上传设置'));
  if (!button) throw new Error('缺少上传按钮');
  button.click();
}

describe('页面展示设置', () => {
  it('按新增和编辑分别保存必填，同时保留旧的全视图必填', async () => {
    const wrapper = mount(PageDisplaySettingsDrawerV2, {
      attachTo: document.body,
      props: {
        code: '/test',
        fields: [
          { key: 'type', label: '类型', requiredByView: { create: true } },
          { key: 'name', label: '名称', required: true },
          {
            key: 'duplicate',
            label: '分视图',
            formEdit: false,
            required: true,
          },
          { key: 'duplicate', label: '分视图', formCreate: false },
        ],
        detailFields: [
          { key: 'type', label: '类型' },
          { key: 'name', label: '名称' },
          { key: 'duplicate', label: '分视图' },
        ],
        modelValue: {
          version: 1,
          create: { fields: [{ key: 'type', required: false }] },
          edit: { fields: [{ key: 'type', required: false }] },
        },
        open: true,
      },
    });
    try {
      await flushPromises();
      await clickTab('新增表单');
      await clickTab('编辑表单');
      setLeftAlias('type', '验收类型');
      await flushPromises();
      upload();
      await flushPromises();
      const saved = wrapper.emitted('save')?.at(-1)?.[0] as any;
      const create = saved.config.create.fields;
      const edit = saved.config.edit.fields;
      expect(create.find((field: any) => field.key === 'type').required).toBe(
        true,
      );
      expect(edit.find((field: any) => field.key === 'type').required).not.toBe(
        true,
      );
      expect(create.find((field: any) => field.key === 'name').required).toBe(
        true,
      );
      expect(edit.find((field: any) => field.key === 'name').required).toBe(
        true,
      );
      expect(
        create.find((field: any) => field.key === 'duplicate').required,
      ).toBe(true);
      expect(
        edit.find((field: any) => field.key === 'duplicate').required,
      ).not.toBe(true);
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });
  it('租户字段未修改角色时保存平台身份默认，避免写入超管角色', async () => {
    const wrapper = mount(PageDisplaySettingsDrawerV2, {
      attachTo: document.body,
      props: {
        code: '/clob/V1/User',
        fields: [{ key: 'tenantId', label: '租户', search: true, table: true }],
        detailFields: [{ key: 'tenantId', label: '租户' }],
        modelValue: { version: 1 },
        open: true,
      },
    });
    try {
      await flushPromises();
      for (const tab of ['查询表单', '新增表单', '编辑表单', '详情表单', '展示列表']) {
        await clickTab(tab);
        fieldRow('tenantId').click();
        await flushPromises();
        expect(document.body.textContent, tab).toContain('平台用户（默认）');
        expect(document.body.textContent, tab).toContain('系统限制，无法关闭');
      }
      upload();
      await flushPromises();
      const payload = wrapper.emitted('save')?.at(-1)?.[0] as {
        config: CrudPageDisplayConfig;
      };
      for (const view of ['query', 'create', 'edit', 'detail'] as const) {
        const tenant = payload.config[view]?.fields.find((field) => field.key === 'tenantId');
        expect(tenant).toBeDefined();
        expect(tenant).not.toHaveProperty('visibleRoleCodes');
      }
      expect(payload.config.list?.headers.find((field) => field.key === 'tenantId')?.visibleRoleCodes).toEqual([]);
      expect(payload.config.edit?.fields.find((field) => field.key === 'tenantId')?.hidden).toBe(false);
      expect(payload.config.create?.fields.find((field) => field.key === 'tenantId')?.hidden).toBe(false);
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('在整页设置中覆盖标签缓存并可恢复路由默认', async () => {
    const wrapper = mountEditor();
    try {
      await wrapper.setProps({ defaultKeepAlive: true });
      await flushPromises();
      const switchButton = document.body.querySelector<HTMLButtonElement>(
        '[data-test="page-display-v2-keep-alive"]',
      );
      expect(switchButton?.getAttribute('aria-checked')).toBe('true');
      switchButton?.click();
      await flushPromises();
      upload();
      const disabled = wrapper.emitted('save')?.at(-1)?.[0] as {
        config: CrudPageDisplayConfig;
      };
      expect(disabled.config.keepAlive).toBe(false);

      const restore = [...document.body.querySelectorAll('button')].find(
        (button) => button.textContent?.includes('恢复路由默认'),
      );
      restore?.click();
      await flushPromises();
      upload();
      const inherited = wrapper.emitted('save')?.at(-1)?.[0] as {
        config: CrudPageDisplayConfig;
      };
      expect(inherited.config.keepAlive).toBeUndefined();
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('首次打开后异步返回未命中配置时可直接关闭', async () => {
    const wrapper = mountEditor();
    try {
      await wrapper.setProps({
        modelValue: {
          version: 1,
          create: { fields: [] },
          edit: { fields: [] },
          query: { fields: [] },
        },
      });
      await flushPromises();
      document.body
        .querySelector<HTMLButtonElement>('.ant-drawer-close')
        ?.click();
      await flushPromises();
      expect(wrapper.emitted('update:open')?.at(-1)).toEqual([false]);
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('将复杂对象字段固定归入对象组，而非旧扩展信息组', async () => {
    const fields = [
      ...['remark', 'tag', 'owner'].map((key) => ({
        key,
        label: key,
        layoutGroup: 'extension',
        layoutGroupTitle: '扩展信息',
      })),
      ...['legalName', 'legalPhone', 'legalIdNo', 'legalIdType'].map((key) => ({
        key,
        label: key,
        complexGroupKey: 'legal',
        layoutGroup: 'extension',
        layoutGroupTitle: '扩展信息',
      })),
    ];
    const wrapper = mount(PageDisplaySettingsDrawerV2, {
      attachTo: document.body,
      props: {
        code: '/clob/V1/Partner',
        complexGroups: [
          {
            key: 'legal',
            title: '法人信息',
            submitKey: 'legalInfo',
            fieldMappings: { legalName: 'name' },
          },
        ],
        fields,
        detailFields: fields,
        modelValue: {
          version: 1,
          create: {
            fields: [{ key: 'legalName', layoutGroup: 'extension' }],
            groups: [{ key: 'extension', title: '扩展信息', order: 0 }],
          },
          detail: {
            fields: [{ key: 'legalName', layoutGroup: 'extension' }],
            groups: [{ key: 'extension', title: '扩展信息', order: 0 }],
          },
        },
        open: true,
      },
    });
    try {
      await clickTab('新增表单');
      const legalGroupSelect = fieldRow(
        'legalName',
      ).querySelector<HTMLSelectElement>(
        'select[aria-label="legalName所属分组"]',
      );
      expect(legalGroupSelect?.value).toBe('complex:legal');
      expect(legalGroupSelect?.disabled).toBe(true);
      expect(document.body.textContent).toContain('法人信息');
      expect(
        fieldRow('remark').querySelector<HTMLSelectElement>(
          'select[aria-label="remark所属分组"]',
        )?.value,
      ).toBe('extension');
      await clickTab('详情表单');
      expect(
        fieldRow('legalName').querySelector<HTMLSelectElement>(
          'select[aria-label="legalName所属分组"]',
        )?.value,
      ).toBe('complex:legal');
      // 旧配置异步返回后，自动补齐对象组不应触发放弃修改提示。
      await wrapper.setProps({
        modelValue: {
          version: 1,
          create: {
            fields: [{ key: 'legalName', layoutGroup: 'extension' }],
            groups: [{ key: 'extension', title: '扩展信息', order: 0 }],
          },
        },
      });
      await flushPromises();
      document.body
        .querySelector<HTMLButtonElement>('.ant-drawer-close')
        ?.click();
      await flushPromises();
      expect(wrapper.emitted('update:open')?.at(-1)).toEqual([false]);
    } finally {
      wrapper.unmount();
    }
  });

  it('加载记录后用记录范围整体替换旧范围，未命中时清空', async () => {
    const wrapper = mountEditor();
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
      upload();
      expect(savedScope()).toMatchObject({
        tenantId: 'old-tenant',
        domain: 'old.example.com',
      });
      await wrapper.setProps({
        initialScope: { tenantId: 'saved-tenant' },
        scopeLoadVersion: 2,
      });
      upload();
      expect(savedScope()).toMatchObject({
        tenantId: 'saved-tenant',
        domain: undefined,
      });
      await wrapper.setProps({ initialScope: {}, scopeLoadVersion: 3 });
      upload();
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

  it('保持打开加载并显示和替换记录标题', async () => {
    const wrapper = mountEditor();
    try {
      await wrapper.setProps({ open: false });
      await wrapper.setProps({ open: true });
      expect(wrapper.emitted('load')).toHaveLength(1);
      await wrapper.setProps({
        settingRecord: {
          id: 'loaded',
          name: '加载记录',
          lastUpdateTime: '2026-09-21T10:00:00',
        },
      });
      expect(
        document.body.querySelector(
          '[data-testid="page-display-setting-record"]',
        )?.textContent,
      ).toContain('loaded');
      await wrapper.setProps({
        settingRecord: {
          id: 'saved',
          name: '上传记录',
          lastUpdateTime: '2026-09-21T11:00:00',
        },
      });
      const title = document.body.querySelector(
        '[data-testid="page-display-setting-record"]',
      )?.textContent;
      expect(title).toContain('saved');
      expect(title).toContain('上传记录');
      expect(title).toContain('2026-09-21T11:00:00');
      expect(title).not.toContain('loaded');
      await wrapper.setProps({ settingRecord: null });
      expect(
        document.body.querySelector(
          '[data-testid="page-display-setting-record"]',
        ),
      ).toBeNull();
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('清楚说明页面编码与作用范围的填写语义', () => {
    const wrapper = mountEditor();
    try {
      const scope = document.querySelector<HTMLElement>(
        '[data-test="page-display-v2-scope"]',
      );
      if (!scope) throw new Error('缺少作用范围设置区');

      expect(scope.textContent).toContain('页面编码（自动生成）');
      expect(scope.textContent).toContain('适用租户（留空匹配任意）');
      expect(scope.textContent).toContain(
        '适用站点（留空匹配任意；请先选择租户）',
      );
      expect(scope.textContent).toContain('适用用户类型（留空匹配任意）');
      expect(scope.textContent).toContain('适用用户类别（留空匹配任意）');
      expect(scope.textContent).toContain('适用组织类别（留空匹配任意）');
      expect(scope.textContent).toContain('适用组织类型（留空匹配任意）');
    } finally {
      wrapper.unmount();
    }
  });

  it('列表操作位于搜索之前，默认 true，保存回显且不使用首行测试上下文', async () => {
    const wrapper = mountEditor();
    let savedConfig: CrudPageDisplayConfig;
    try {
      await wrapper.setProps({
        scriptTestContext: {
          user: { id: 'user' },
          org: {},
          tenant: {},
          row: { secret: 'row' },
          form: {},
        },
      });
      await flushPromises();
      await clickTab('展示列表');
      expect(document.querySelectorAll('[role="tab"]')).toHaveLength(5);
      const area = document.querySelector(
        '[data-test="page-display-v2-list-operations"]',
      );
      const tools = document.querySelector(
        '[data-test="page-display-field-tools"]',
      );
      if (!area || !tools) throw new Error('缺少列表操作或搜索区域');
      expect(
        area.compareDocumentPosition(tools) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      const openScript = area.querySelector<HTMLButtonElement>(
        '[aria-label="配置导出显示脚本"]',
      );
      if (!openScript) throw new Error('缺少导出显示脚本入口');
      openScript.click();
      await flushPromises();
      const dialog = wrapper.findComponent({ name: 'ScriptWorkbenchDialog' });
      expect(dialog.props('modelValue')).toBe('true');
      expect(dialog.props('testContext')).toEqual({
        user: { id: 'user' },
        org: {},
        tenant: {},
      });
      dialog.vm.$emit('update:modelValue', 'false');
      await flushPromises();
      upload();
      await flushPromises();
      const payload = wrapper.emitted('save')?.at(-1)?.[0] as {
        config: CrudPageDisplayConfig;
      };
      expect(payload.config.listOperations?.['tool:export']?.expression).toBe(
        'false',
      );
      expect(payload.config.list?.headers.length).toBeGreaterThan(0);
      savedConfig = payload.config;
    } finally {
      wrapper.unmount();
    }
    const reopened = mountEditor(savedConfig);
    try {
      await flushPromises();
      await clickTab('展示列表');
      document
        .querySelector<HTMLButtonElement>('[aria-label="配置导出显示脚本"]')
        ?.click();
      await flushPromises();
      expect(
        reopened
          .findComponent({ name: 'ScriptWorkbenchDialog' })
          .props('modelValue'),
      ).toBe('false');
    } finally {
      reopened.unmount();
    }
  });

  it('默认详情标题重名不阻止上传，但新增别名冲突仍拒绝', async () => {
    const wrapper = mountEditor();
    try {
      await wrapper.setProps({
        detailFields: [
          { key: 'orgId', label: '所属组织' },
          { key: 'orgName', label: '所属组织' },
          { key: 'name', label: '名称' },
        ],
      });
      await flushPromises();
      upload();
      await flushPromises();
      expect(wrapper.emitted('save')).toHaveLength(1);
      await clickTab('详情表单');
      setLeftAlias('name', '所属组织');
      upload();
      await flushPromises();
      expect(wrapper.emitted('save')).toHaveLength(1);
      setLeftAlias('name', '验收名称');
      upload();
      await flushPromises();
      expect(wrapper.emitted('save')).toHaveLength(2);
    } finally {
      wrapper.unmount();
    }
  });

  it('行操作名称仅作标签，排序控件一致且拖拽不跨入字段列表', async () => {
    const wrapper = mountEditor();
    try {
      await wrapper.setProps({
        actionCandidates: [
          { key: 'builtin:detail', label: '详情' },
          { key: 'builtin:edit', label: '编辑' },
        ],
      });
      await clickTab('展示列表');
      const operationLabel = fieldRow('__actions').querySelector('.font-bold');
      expect(operationLabel?.textContent?.trim()).toBe('操作列');
      expect(operationLabel?.classList.contains('text-primary')).toBe(true);
      const actions = () => [
        ...document.body.querySelectorAll<HTMLElement>(
          '[data-test="page-display-v2-action-row"]',
        ),
      ];
      const actionAt = (index: number) => {
        const row = actions()[index];
        if (!row) throw new Error(`缺少操作行 ${index}`);
        return row;
      };
      const label = actionAt(0).querySelector<HTMLElement>(
        '[data-test="page-display-v2-action-label"]',
      );
      if (!label) throw new Error('缺少操作名称标签');
      expect(label.tagName).toBe('SPAN');
      expect(label.hasAttribute('tabindex')).toBe(false);
      expect(
        actionAt(0).querySelector('[aria-label="拖动排序"]'),
      ).not.toBeNull();
      label.click();
      await flushPromises();
      expect(wrapper.findComponent(PropertyPanel).props('kind')).toBe('action');
      expect(wrapper.emitted('save')).toBeUndefined();

      // 操作拖拽只改变操作顺序；输入框拖拽、跨类型拖放及取消后落点均无效。
      const initialKeys = actions().map((row) => row.dataset.actionKey);
      const fieldKeys = () =>
        [
          ...document.body.querySelectorAll<HTMLElement>(
            '[data-test="page-display-v2-field-row"]',
          ),
        ].map((row) => row.dataset.fieldKey);
      const originalFields = fieldKeys();
      actionAt(1).dispatchEvent(new Event('dragstart', { bubbles: true }));
      actionAt(0).dispatchEvent(new Event('drop', { bubbles: true }));
      await flushPromises();
      expect(actions().map((row) => row.dataset.actionKey)).toEqual(
        initialKeys.toReversed(),
      );
      const inputDrag = new Event('dragstart', {
        bubbles: true,
        cancelable: true,
      });
      const input = actionAt(0).querySelector('input');
      if (!input) throw new Error('缺少操作别名输入框');
      input.dispatchEvent(inputDrag);
      expect(inputDrag.defaultPrevented).toBe(true);
      actionAt(1).dispatchEvent(new Event('drop', { bubbles: true }));
      actionAt(0).dispatchEvent(new Event('dragstart', { bubbles: true }));
      fieldRow('field_1').dispatchEvent(new Event('drop', { bubbles: true }));
      actionAt(0).dispatchEvent(new Event('dragend', { bubbles: true }));
      actionAt(1).dispatchEvent(new Event('drop', { bubbles: true }));
      fieldRow('field_1').dispatchEvent(
        new Event('dragstart', { bubbles: true }),
      );
      actionAt(0).dispatchEvent(new Event('drop', { bubbles: true }));
      await flushPromises();
      expect(fieldKeys()).toEqual(originalFields);
      expect(actions().map((row) => row.dataset.actionKey)).toEqual(
        initialKeys.toReversed(),
      );
      const moveDown = actionAt(0).querySelector<HTMLButtonElement>(
        '[aria-label="下移操作"]',
      );
      if (!moveDown) throw new Error('缺少操作下移按钮');
      moveDown.click();
      await flushPromises();
      expect(actions().map((row) => row.dataset.actionKey)).toEqual(
        initialKeys,
      );
    } finally {
      wrapper.unmount();
    }
  });

  it('列表状态在左侧直接操作，保留脚本角色且右侧没有重复开关', async () => {
    const modelValue: CrudPageDisplayConfig = {
      version: 1,
      list: {
        headers: [
          {
            key: 'field_0',
            visible: { mode: 'script', expression: 'true' },
            visibleRoleCodes: ['admin'],
          },
        ],
        actions: [
          {
            key: 'builtin:edit',
            label: '编辑',
            visible: { mode: 'script', expression: 'row.active' },
            visibleRoleCodes: ['editor'],
          },
        ],
      },
    };
    const wrapper = mountEditor(modelValue);
    try {
      await flushPromises();
      await clickTab('展示列表');
      expect(
        [...document.body.querySelectorAll('th')].at(-1)?.textContent?.trim(),
      ).toBe('是否展示');
      expect(
        wrapper
          .findComponent(PropertyPanel)
          .find('[aria-label="是否展示"]')
          .exists(),
      ).toBe(false);
      const toggle = fieldRow('field_0').querySelector<HTMLButtonElement>(
        'td:last-child button[role="switch"]',
      );
      if (!toggle) throw new Error('缺少列表字段开关');
      expect(toggle.getAttribute('aria-checked')).toBe('true');
      toggle.click();
      await flushPromises();
      expect(toggle.getAttribute('aria-checked')).toBe('false');

      // 切换操作行的状态无需改变右侧正在编辑的其它字段，也不自动上传。
      fieldRow('field_1').click();
      await flushPromises();
      const actionToggle = document.body.querySelector<HTMLButtonElement>(
        '[data-test="page-display-v2-action-row"] td:last-child button[role="switch"]',
      );
      if (!actionToggle) throw new Error('缺少操作行开关');
      actionToggle.click();
      await flushPromises();
      expect(actionToggle.getAttribute('aria-checked')).toBe('false');
      expect(wrapper.findComponent(PropertyPanel).props('item').key).toBe(
        'field_1',
      );
      expect(wrapper.emitted('save')).toBeUndefined();
      upload();
      await flushPromises();
      const payload = wrapper.emitted('save')?.at(-1)?.[0] as {
        config: CrudPageDisplayConfig;
      };
      expect(payload.config.list?.headers).toHaveLength(31);
      expect(
        payload.config.list?.headers.find((item) => item.key === 'field_0'),
      ).toMatchObject({
        visible: { mode: 'hidden', expression: 'true' },
        visibleRoleCodes: ['admin'],
      });
      expect(payload.config.list?.actions?.[0]).toMatchObject({
        visible: { mode: 'hidden', expression: 'row.active' },
        visibleRoleCodes: ['editor'],
      });
      expect(modelValue.list?.headers[0]?.visible?.mode).toBe('script');
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('取消删除分组保持完整草稿与字段归属不变', async () => {
    const wrapper = mountEditor();
    try {
      await flushPromises();
      upload();
      await flushPromises();
      const before = wrapper.emitted('save')?.at(-1)?.[0];
      document.body
        .querySelector<HTMLButtonElement>(
          'button[aria-label="删除分组 基本信息"]',
        )
        ?.click();
      await flushPromises();
      expect(document.body.textContent).toContain('确认删除分组“基本信息”？');
      expect(fieldRow('field_0').querySelector('select')?.value).toBe('basic');
      await clickGroupConfirmation('取消');
      upload();
      await flushPromises();
      expect(wrapper.emitted('save')?.at(-1)?.[0]).toEqual(before);
      expect(fieldRow('field_0').querySelector('select')?.value).toBe('basic');
    } finally {
      Modal.destroyAll();
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('表单视图左侧状态只读，右侧修改会同步标记', async () => {
    const wrapper = mountEditor();
    try {
      await flushPromises();
      for (const tab of ['查询表单', '新增表单', '编辑表单', '详情表单']) {
        await clickTab(tab);
        expect(
          [...document.body.querySelectorAll('th')].at(-1)?.textContent?.trim(),
        ).toBe('所属分组');
        const badge = fieldRow('field_0').querySelector<HTMLElement>(
          '[data-test="page-display-v2-visibility"]',
        );
        if (!badge) throw new Error('缺少展示状态标记');
        expect(badge.tagName).toBe('SPAN');
        expect(badge.textContent?.trim()).toBe('展示');
        badge.click();
        await flushPromises();
        expect(badge.textContent?.trim()).toBe('展示');

        // 通过右侧面板的补丁事件修改配置，左侧只消费状态，不提供修改事件。
        wrapper
          .findComponent(PropertyPanel)
          .vm.$emit('patch', { hidden: true, submitWhenHidden: true });
        await flushPromises();
        expect(badge.textContent?.trim()).toBe('隐藏');
        badge.click();
        await flushPromises();
        expect(badge.textContent?.trim()).toBe('隐藏');
        wrapper
          .findComponent(PropertyPanel)
          .vm.$emit('patch', { hidden: false, disabled: true });
        await flushPromises();
        expect(badge.textContent?.trim()).toBe('展示');
      }
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('删除默认分组不会在后续渲染中重建，字段回到不分组', async () => {
    const wrapper = mountEditor();
    try {
      await flushPromises();
      const groupButton = [
        ...document.body.querySelectorAll<HTMLButtonElement>('button'),
      ].find((button) => button.textContent?.trim() === '基本信息');
      if (!groupButton) throw new Error('缺少分组入口');
      groupButton.click();
      await flushPromises();
      expect(wrapper.findComponent(PropertyPanel).props('kind')).toBe('group');
      expect(document.body.textContent).toContain('分组 1：');
      document.body
        .querySelector<HTMLButtonElement>(
          'button[aria-label="删除分组 基本信息"]',
        )
        ?.click();
      await flushPromises();
      expect(fieldRow('field_0').querySelector('select')?.value).toBe('basic');
      expect(document.body.textContent).toContain('不会删除字段');
      await clickGroupConfirmation('删除分组');
      expect(fieldRow('field_0').querySelector('select')?.value).toBe('');
      upload();
      await flushPromises();
      const payload = wrapper.emitted('save')?.at(-1)?.[0] as {
        config: Record<string, any>;
      };
      expect(
        payload.config.query.groups.some(
          (group: { key: string }) => group.key === 'basic',
        ),
      ).toBe(false);
      expect(payload.config.query.fields[0]).toMatchObject({
        layoutGroupExcluded: true,
      });
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('完整字段清单只保留三列，右侧仅挂载一套属性控件', async () => {
    const wrapper = mountEditor();
    try {
      await flushPromises();
      expect(document.body.textContent).toContain('页面展示设置');
      expect(
        document.body.querySelectorAll(
          '[data-test="page-display-v2-field-row"]',
        ),
      ).toHaveLength(30);
      expect(
        [...document.body.querySelectorAll('th')].map(
          (item) => item.textContent,
        ),
      ).toEqual(['字段全部提交方式', '标题别名', '所属分组']);
      expect(
        document.body.querySelectorAll(
          '[data-test="page-display-v2-field-list"] tbody .ant-select',
        ),
      ).toHaveLength(0);
      expect(
        document.body.querySelectorAll(
          '[data-test="page-display-v2-property-panel"]',
        ),
      ).toHaveLength(1);
      fieldRow('field_29').click();
      await flushPromises();
      expect(wrapper.findComponent(PropertyPanel).props('item').key).toBe(
        'field_29',
      );
      expect(
        document.body.querySelectorAll(
          '[data-test="page-display-v2-property-panel"]',
        ),
      ).toHaveLength(1);
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('切换字段和视图后保留独立草稿，搜索末行不截断保存', async () => {
    const wrapper = mountEditor();
    try {
      await flushPromises();
      setLeftAlias('field_0', '查询标题');
      wrapper.findComponent(PropertyPanel).vm.$emit('patch', {
        hidden: true,
        submitWhenHidden: true,
      });
      await clickTab('新增表单');
      expect(wrapper.findComponent(PropertyPanel).props('item').label).not.toBe(
        '查询标题',
      );
      setLeftAlias('field_0', '新增标题');
      await clickTab('查询表单');
      expect(wrapper.findComponent(PropertyPanel).props('item').label).toBe(
        '查询标题',
      );
      const search = document.body.querySelector<HTMLInputElement>(
        'input[aria-label="搜索字段"]',
      );
      if (!search) throw new Error('缺少搜索框');
      search.value = 'field_29';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      await flushPromises();
      expect(
        document.body.querySelectorAll(
          '[data-test="page-display-v2-field-row"]',
        ),
      ).toHaveLength(1);
      expect(wrapper.findComponent(PropertyPanel).props('item').key).toBe(
        'field_29',
      );
      setLeftAlias('field_29', '末行修改');
      upload();
      await flushPromises();
      const payload = wrapper.emitted('save')?.at(-1)?.[0] as {
        config: Record<string, any>;
      };
      expect(payload.config.query.fields).toHaveLength(30);
      expect(payload.config.query.fields).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: 'field_0',
            label: '查询标题',
            submitWhenHidden: true,
          }),
          expect.objectContaining({ key: 'field_29', label: '末行修改' }),
        ]),
      );
      expect(payload.config.create.fields[0].label).toBe('新增标题');
      expect(wrapper.props('modelValue')).toEqual({ version: 1 });
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('展示列表字段可保存左固定、不固定和右固定位置', async () => {
    const wrapper = mountEditor();
    try {
      await clickTab('展示列表');
      fieldRow('field_0').click();
      await flushPromises();
      expect(document.body.textContent).toContain('列固定位置');

      wrapper
        .findComponent(PropertyPanel)
        .vm.$emit('patch', { fixed: 'right' });
      upload();
      await flushPromises();
      const payload = wrapper.emitted('save')?.at(-1)?.[0] as {
        config: CrudPageDisplayConfig;
      };
      expect(payload.config.list?.headers).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ fixed: 'right', key: 'field_0' }),
        ]),
      );
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('展示列表字段可关闭排序并保存到展示配置', async () => {
    const wrapper = mountEditor();
    try {
      await clickTab('展示列表');
      fieldRow('field_0').click();
      await flushPromises();
      expect(document.body.textContent).toContain('是否可排序');

      wrapper.findComponent(PropertyPanel).vm.$emit('patch', {
        sortable: false,
      });
      upload();
      await flushPromises();
      const payload = wrapper.emitted('save')?.at(-1)?.[0] as {
        config: CrudPageDisplayConfig;
      };
      expect(payload.config.list?.headers).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ key: 'field_0', sortable: false }),
        ]),
      );
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('虚拟字段开启排序必须从候选项选择，保存真实字段键', async () => {
    const wrapper = mountEditor({
      version: 1,
      list: {
        headers: [
          {
            key: 'virtual_test',
            label: '组合展示',
            virtual: true,
            valueDisplay: { mode: 'script', expression: 'record.field_0' },
          },
        ],
      },
    });
    try {
      await wrapper.setProps({
        sortTargets: [{ value: 'field_0', label: '字段 0' }],
      });
      await clickTab('展示列表');
      fieldRow('virtual_test').click();
      await flushPromises();
      const panel = wrapper.findComponent(PropertyPanel);
      expect(document.body.textContent).not.toContain('请选择真实排序字段');
      panel.vm.$emit('patch', { sortable: true });
      await flushPromises();
      expect(document.body.textContent).toContain('排序字段');
      upload();
      await flushPromises();
      expect(wrapper.emitted('save')).toBeUndefined();
      panel.vm.$emit('patch', { sortField: 'field_0' });
      await flushPromises();
      upload();
      await flushPromises();
      expect(wrapper.emitted('save')?.at(-1)?.[0]).toMatchObject({
        config: {
          list: {
            headers: expect.arrayContaining([
              expect.objectContaining({
                key: 'virtual_test',
                sortable: true,
                sortField: 'field_0',
              }),
            ]),
          },
        },
      });
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('没有可选实体字段时虚拟列不能开启排序', async () => {
    const wrapper = mountEditor();
    try {
      await clickTab('展示列表');
      const addVirtualField = [
        ...document.body.querySelectorAll<HTMLButtonElement>('button'),
      ].find((button) => button.textContent?.includes('添加虚拟字段'));
      if (!addVirtualField) throw new Error('缺少添加虚拟字段入口');
      addVirtualField.click();
      await flushPromises();

      const virtualField = document.querySelector<HTMLElement>(
        '[data-test="page-display-v2-field-row"][data-field-key^="virtual_"]',
      );
      if (!virtualField) throw new Error('缺少虚拟字段');
      virtualField.click();
      await flushPromises();

      expect(
        document.body
          .querySelector('[aria-label="是否可排序"]')
          ?.getAttribute('disabled'),
      ).not.toBeNull();
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('支持上下排序、跨组拖拽以及调整分组', async () => {
    const wrapper = mountEditor();
    try {
      await flushPromises();
      fieldRow('field_1')
        .querySelector<HTMLButtonElement>(
          'button[aria-label="上移字段 field_1"]',
        )
        ?.click();
      await flushPromises();
      expect(
        document.body.querySelector('[data-test="page-display-v2-field-row"]')
          ?.dataset.fieldKey,
      ).toBe('field_1');
      const select = fieldRow('field_0').querySelector('select');
      if (!select) throw new Error('缺少分组选择');
      select.value = '';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await flushPromises();
      fieldRow('field_0').dispatchEvent(
        new Event('dragstart', { bubbles: true, cancelable: true }),
      );
      fieldRow('field_15').dispatchEvent(new Event('drop', { bubbles: true }));
      await flushPromises();
      expect(fieldRow('field_0').querySelector('select')?.value).toBe('extra');
      upload();
      await flushPromises();
      const payload = wrapper.emitted('save')?.at(-1)?.[0] as {
        config: Record<string, any>;
      };
      expect(
        payload.config.query.fields.find(
          (item: { key: string }) => item.key === 'field_0',
        ),
      ).toMatchObject({ layoutGroup: 'extra', layoutGroupExcluded: false });
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });

  it('未编辑时跨详情和列表切换后可直接关闭，原身份字段不触发递归更新', async () => {
    const wrapper = mountEditor();
    try {
      await flushPromises();
      for (const name of ['详情表单', '展示列表', '编辑表单', '查询表单'])
        await clickTab(name);
      document.body
        .querySelector<HTMLButtonElement>('.ant-drawer-close')
        ?.click();
      await flushPromises();
      expect(wrapper.emitted('update:open')?.at(-1)).toEqual([false]);
    } finally {
      wrapper.unmount();
      document.body.innerHTML = '';
    }
  });
});

describe('仅平台用户可见', () => {
  it('五视图锁定源字段，普通字段可独立保存、回显和取消', async () => {
    const fields = [
      {
        key: 'tenantId',
        label: '归属租户',
        visibleForPlatformUser: true,
        search: true,
        table: true,
      },
      { key: 'name', label: '姓名', search: true, table: true },
    ];
    const wrapper = mount(PageDisplaySettingsDrawerV2, {
      attachTo: document.body,
      props: {
        code: '/test',
        open: true,
        fields,
        detailFields: fields,
        modelValue: { version: 1 },
      },
    });
    const toggle = () =>
      document.body.querySelector<HTMLButtonElement>(
        '[aria-label="仅平台用户可见"]',
      )!;
    try {
      await flushPromises();
      for (const title of [
        '查询表单',
        '新增表单',
        '编辑表单',
        '详情表单',
        '展示列表',
      ]) {
        await clickTab(title);
        fieldRow('tenantId').click();
        await flushPromises();
        expect(toggle().disabled).toBe(true);
        expect(toggle().getAttribute('aria-checked')).toBe('true');
        fieldRow('name').click();
        await flushPromises();
        expect(toggle().disabled).toBe(false);
        expect(toggle().getAttribute('aria-checked')).toBe('false');
        toggle().click();
        await flushPromises();
      }
      upload();
      await flushPromises();
      const payload = wrapper.emitted('save')?.at(-1)?.[0] as {
        config: CrudPageDisplayConfig;
      };
      for (const view of [
        'query',
        'create',
        'edit',
        'detail',
        'list',
      ] as const) {
        const rows =
          view === 'list'
            ? payload.config.list?.headers
            : payload.config[view]?.fields;
        expect(
          rows?.find((field) => field.key === 'name')?.visibleForPlatformUser,
        ).toBe(true);
      }
      await wrapper.setProps({ open: false });
      await wrapper.setProps({ open: true, modelValue: payload.config });
      await clickTab('展示列表');
      fieldRow('name').click();
      await flushPromises();
      expect(toggle().getAttribute('aria-checked')).toBe('true');
      toggle().click();
      await flushPromises();
      expect(toggle().getAttribute('aria-checked')).toBe('false');
    } finally {
      wrapper.unmount();
    }
  });
});

it('归属租户历史不提交恢复展示提交，主动再选不提交后重开保留，身份开关仍锁定', async () => {
  const fields = [
    {
      key: 'tenantId',
      label: '归属租户',
      search: true,
      visibleForPlatformUser: true,
    },
  ];
  const wrapper = mount(PageDisplaySettingsDrawerV2, {
    attachTo: document.body,
    props: {
      code: '/clob/V1/TenantCustomMenu',
      fields,
      detailFields: fields,
      open: true,
      modelValue: {
        version: 1,
        edit: { fields: [{ key: 'tenantId', hidden: true }] },
      },
    },
  });
  const current = () =>
    document.body.querySelector<HTMLInputElement>(
      '[aria-label="展示与提交"] input:checked',
    )?.value;
  try {
    await flushPromises();
    for (const title of ['查询表单', '新增表单', '编辑表单']) {
      await clickTab(title);
      fieldRow('tenantId').click();
      await flushPromises();
      expect(current()).toBe('display-submit');
    }
    document.body
      .querySelector<HTMLInputElement>('[aria-label="展示与提交"] input[value="hidden-omit"]')!
      .click();
    await flushPromises();
    expect(current()).toBe('hidden-omit');
    upload();
    await flushPromises();
    const saved = wrapper.emitted('save')?.at(-1)?.[0] as {
      config: CrudPageDisplayConfig;
    };
    await wrapper.setProps({ open: false });
    await wrapper.setProps({ open: true, modelValue: saved.config });
    await clickTab('编辑表单');
    fieldRow('tenantId').click();
    await flushPromises();
    expect(current()).toBe('hidden-omit');
    expect(
      document.body.querySelector<HTMLButtonElement>(
        '[aria-label="仅平台用户可见"]',
      )?.disabled,
    ).toBe(true);
  } finally {
    wrapper.unmount();
  }
});

it('新增编辑的接口必填标记、四态筛选与填写模式完整宽度', async () => {
  const wrapper = mount(PageDisplaySettingsDrawerV2, { attachTo: document.body, props: {
    code: '/Test', fields: [
      { key: 'name', label: '名称', required: true },
      { key: 'note', label: '备注' },
    ], detailFields: [{ key: 'name', label: '名称' }], open: true,
    modelValue: { version: 1, create: { fields: [{ key: 'name', disabled: true, defaultValue: { value: '默认名称' } }, { key: 'note' }] } },
  } });
  try {
    await flushPromises(); await clickTab('新增表单');
    expect(fieldRow('name').textContent).toContain('* 必填');
    expect(fieldRow('name').querySelector('[data-test="page-display-v2-visibility"]')?.textContent).toContain('隐藏');
    const mode = wrapper.findAllComponents((await import('ant-design-vue')).Select).find(item => item.attributes('aria-label') === '填写模式')!;
    expect(mode.classes()).toContain('min-w-[11rem]');
    expect(mode.props('dropdownMatchSelectWidth')).toBe(false);
    const filter = wrapper.findAllComponents((await import('ant-design-vue')).Select).find(item => item.attributes('aria-label') === '筛选提交方式')!;
    expect(filter.element.closest('thead')).toBeTruthy();
    filter.vm.$emit('update:value', 'disabled-submit'); await flushPromises();
    expect(document.body.querySelectorAll('[data-test="page-display-v2-field-row"]')).toHaveLength(1);
    expect(fieldRow('name')).toBeTruthy();
    await clickTab('编辑表单');
    expect(fieldRow('name').textContent).toContain('* 必填');
  } finally { wrapper.unmount(); document.body.innerHTML = ''; }
});

it('页面返回不刷新默认开启，已保存关闭和显式路由关闭保持关闭', async () => {
  const wrapper = mountEditor();
  try {
    await flushPromises();
    const checked = () => document.body.querySelector('[data-test="page-display-v2-keep-alive"]')?.getAttribute('aria-checked');
    expect(checked()).toBe('true');
    expect(document.body.textContent).toContain('本页面被切换回来后不自动刷新');
    await wrapper.setProps({ defaultKeepAlive: false });
    expect(checked()).toBe('false');
    await wrapper.setProps({ open: false });
    await wrapper.setProps({ open: true, defaultKeepAlive: true, modelValue: { version: 1, keepAlive: false } });
    await flushPromises(); expect(checked()).toBe('false');
  } finally { wrapper.unmount(); document.body.innerHTML = ''; }
});

it('上传与预览不能跳过接口必填默认值校验，字段强制更新三态可保存回读', async () => {
  const wrapper = mount(PageDisplaySettingsDrawerV2, { attachTo: document.body, props: {
    code: '/Test', fields: [{ key: 'count', label: '数量', type: 'number', required: true }],
    detailFields: [{ key: 'count', label: '数量' }], open: true,
    modelValue: { version: 1, create: { fields: [{ key: 'count', disabled: true }] } },
  } });
  try {
    await flushPromises(); upload(); await flushPromises();
    expect(wrapper.emitted('save')).toBeUndefined();
    const panel = wrapper.findComponent(PropertyPanel);
    panel.vm.$emit('patch', { defaultValue: { value: 0 } }); await flushPromises();
    upload(); await flushPromises();
    expect(wrapper.emitted('save')).toHaveLength(1);
    await clickTab('编辑表单'); fieldRow('count').click(); await flushPromises();
    for (const forceUpdate of [true, false, undefined]) {
      wrapper.findComponent(PropertyPanel).vm.$emit('patch', { forceUpdate }); await flushPromises();
      upload(); await flushPromises();
      const saved = wrapper.emitted('save')?.at(-1)?.[0] as { config: CrudPageDisplayConfig };
      expect(saved.config.edit?.fields.find(item => item.key === 'count')?.forceUpdate).toBe(forceUpdate);
    }
  } finally { wrapper.unmount(); document.body.innerHTML = ''; }
});

it('保存时相对开发默认仅输出实际差异', async () => {
  const wrapper = mount(PageDisplaySettingsDrawerV2, {
    attachTo: document.body,
    props: {
      code: '/Test',
      fields: [{ key: 'name', label: '名称', search: true }],
      detailFields: [{ key: 'name', label: '名称' }],
      open: true,
      modelValue: { version: 1, query: { autoSearch: false } },
    },
  });
  try {
    await flushPromises();
    upload();
    await flushPromises();
    const saved = wrapper.emitted('save')?.at(-1)?.[0] as {
      config: CrudPageDisplayConfig;
      displayDefaultOverride?: Record<string, any>;
    };
    expect(saved.displayDefaultOverride).toEqual({
      query: { autoSearch: false },
    });
    expect(saved.config.query?.autoSearch).toBe(false);
  } finally {
    wrapper.unmount();
    document.body.innerHTML = '';
  }
});

it('保存时相对所选基础配置计算增量，不把继承值写成覆盖', async () => {
  const wrapper = mount(PageDisplaySettingsDrawerV2, {
    attachTo: document.body,
    props: {
      code: '/Test',
      displayBaseSettings: { query: { autoSearch: false } },
      fields: [{ key: 'name', label: '名称', search: true }],
      detailFields: [{ key: 'name', label: '名称' }],
      open: true,
      modelValue: { version: 1, query: { autoSearch: false } },
    },
  });
  try {
    await flushPromises();
    upload();
    await flushPromises();
    const saved = wrapper.emitted('save')?.at(-1)?.[0] as {
      displayBaseOverride?: Record<string, any>;
      displayDefaultOverride?: Record<string, any>;
    };
    expect(saved.displayDefaultOverride).toEqual({
      query: { autoSearch: false },
    });
    expect(saved.displayBaseOverride).toEqual({});
  } finally {
    wrapper.unmount();
    document.body.innerHTML = '';
  }
});

it('另存为新页面仅出现在抽屉标题栏右侧，内容区没有重复入口', async () => {
  const wrapper = mount(PageDisplaySettingsDrawerV2, {
    attachTo: document.body,
    props: { code: '/clob/V1/Org', menuId: 'org-menu', fields: [], open: true },
  });
  try {
    await flushPromises();
    const buttons = [...document.body.querySelectorAll('button')].filter(
      (button) => button.textContent?.trim() === '另存为新页面',
    );
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.closest('.ant-drawer-header')).not.toBeNull();
    expect(document.querySelector('.ant-drawer-body')?.textContent).not.toContain('另存为新页面');
  } finally {
    wrapper.unmount();
    document.body.innerHTML = '';
  }
});
