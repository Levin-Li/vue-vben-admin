import { flushPromises, mount } from '@vue/test-utils';

import { Button, Form, Modal } from 'ant-design-vue';
import { createPinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';

import CrudPage from '../dynamic-crud-page.vue';

const mocks = vi.hoisted(() => ({
  get: vi.fn(async () => ({ items: [], total: 0 })),
  post: vi.fn(async () => ({ id: 'created' })),
  route: { path: '/test', fullPath: '/test', matched: [], meta: {}, query: {} },
}));
vi.mock('@levin/admin-framework/framework-commons/app/api/request', () => ({
  requestClient: { get: mocks.get, post: mocks.post },
  baseRequestClient: { get: mocks.get },
}));
vi.mock('@levin/admin-framework/framework-commons/runtime', () => ({
  requestClient: { get: mocks.get, post: mocks.post },
}));
vi.mock('@levin/admin-framework/framework-commons/rbac-access', () => ({
  useRbacAccess: () => ({ hasPermission: () => true }),
}));
vi.mock('@vben/runtime/stores', () => ({
  getTabKey: (r: { path: string }) => r.path,
  useUserStore: () => ({ userInfo: { id: 'sa', roles: ['R_PLATFORM_SA'] } }),
  useAccessStore: () => ({ accessCodes: [] }),
  useTabbarStore: () => ({ setPageKeepAlive: vi.fn() }),
}));
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRoute: () => mocks.route,
  useRouter: () => ({ push: vi.fn() }),
}));

let wrapper: ReturnType<typeof mount> | undefined;
afterEach(() => {
  wrapper?.unmount();
  document.body.innerHTML = '';
});

async function open(fields: any[], extra: Record<string, unknown> = {}) {
  wrapper = mount(CrudPage, {
    attachTo: document.body,
    props: {
      config: { title: '测试', apiBase: '/Test', fields, ...extra } as any,
    },
    global: {
      plugins: [createPinia()],
      stubs: { Page: { template: '<div><slot /></div>' }, ATable: true },
    },
  });
  await flushPromises();
  await (wrapper.vm as any).openCreate();
  await flushPromises();
  const modal = wrapper
    .findAllComponents(Modal)
    .find((item) => item.props('open'));
  if (!modal) throw new Error('新增弹窗未打开');
  return modal;
}

async function openEdit(fields: any[]) {
  wrapper = mount(CrudPage, {
    attachTo: document.body,
    props: { config: { title: '测试', apiBase: '/Test', fields } as any },
    global: {
      plugins: [createPinia()],
      stubs: { Page: { template: '<div><slot /></div>' }, ATable: true },
    },
  });
  await flushPromises();
  await (wrapper.vm as any).$.setupState.handleEdit({
    id: '1',
    name: '原值',
    note: '原备注',
  });
  await flushPromises();
  const modal = wrapper
    .findAllComponents(Modal)
    .find((item) => item.props('open'));
  if (!modal) throw new Error('编辑弹窗未打开');
  return modal;
}

// 每组至少三个字段，符合真实静态分组的展示条件。
const wizardFields = () => [
  {
    key: 'name',
    label: '名称',
    required: true,
    layoutGroup: 'a',
    layoutGroupTitle: '基本信息',
  },
  { key: 'a2', label: '编号', layoutGroup: 'a', layoutGroupTitle: '基本信息' },
  { key: 'a3', label: '简称', layoutGroup: 'a', layoutGroupTitle: '基本信息' },
  {
    key: 'contact',
    label: '联系人',
    required: true,
    layoutGroup: 'b',
    layoutGroupTitle: '联系人信息',
  },
  {
    key: 'b2',
    label: '电话',
    layoutGroup: 'b',
    layoutGroupTitle: '联系人信息',
  },
  {
    key: 'b3',
    label: '邮箱',
    layoutGroup: 'b',
    layoutGroupTitle: '联系人信息',
  },
  {
    key: 'note',
    label: '备注',
    layoutGroup: 'c',
    layoutGroupTitle: '其他信息',
  },
  { key: 'c2', label: '说明', layoutGroup: 'c', layoutGroupTitle: '其他信息' },
  { key: 'c3', label: '标签', layoutGroup: 'c', layoutGroupTitle: '其他信息' },
];

describe('标准表单首次模式交互', () => {
  it('分步填写保留未勾选的复杂信息入口并按勾选状态校验提交', async () => {
    const create = vi.fn().mockResolvedValue({ id: 'created' });
    const fields = wizardFields().map((field) => ({
      ...field,
      required: false,
    }));
    fields.push({
      key: 'bankName',
      label: '开户行',
      required: true,
      layoutGroup: 'c',
      layoutGroupTitle: '其他信息',
      complexGroupKey: 'bank',
    } as any);
    const modal = await open(fields, {
      apiService: { create },
      complexGroups: [
        {
          key: 'bank',
          title: '银行账户',
          submitKey: 'bankAccount',
          fieldMappings: { bankName: 'name' },
        },
      ],
    });
    const wizard = modal
      .findAllComponents({ name: 'ACheckbox' })
      .find((item) => item.text().includes('分步填写'));
    if (!wizard) throw new Error('缺少分步填写开关');
    wizard.vm.$emit('update:checked', true);
    await flushPromises();
    modal.vm.$emit('ok');
    await flushPromises();
    modal.vm.$emit('ok');
    await flushPromises();
    modal.vm.$emit('ok');
    await flushPromises();
    expect(
      document.querySelector('[data-crud-complex-group="bank"]'),
    ).not.toBeNull();
    expect(document.body.textContent).toContain('4 / 4');
    const checkbox = modal
      .findAllComponents({ name: 'ACheckbox' })
      .find((item) => item.text().includes('银行账户'));
    if (!checkbox) throw new Error('缺少银行账户勾选框');
    checkbox.vm.$emit('update:checked', true);
    await flushPromises();
    expect(document.body.textContent).toContain('4 / 4');
    modal.vm.$emit('ok');
    await flushPromises();
    expect(create).not.toHaveBeenCalled();
    const bank = modal
      .findAllComponents(Form.Item)
      .find((item) => item.props('label') === '开户行');
    if (!bank) throw new Error('缺少开户行字段');
    await bank.get('input').setValue('测试银行');
    modal.vm.$emit('ok');
    await flushPromises();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ bankAccount: { name: '测试银行' } }),
    );
  });

  it('新增快捷填写包含新增必填字段并拒绝空值', async () => {
    const create = vi.fn().mockResolvedValue({ id: 'created' });
    const modal = await open(
      [
        { key: 'name', label: '名称', required: true },
        { key: 'type', label: '设置项类型', requiredByView: { create: true } },
        { key: 'note', label: '备注' },
      ],
      { apiService: { create } },
    );
    const type = modal
      .findAllComponents(Form.Item)
      .find((item) => item.props('label') === '设置项类型');
    expect(type?.isVisible()).toBe(true);
    expect(type?.props('required')).toBe(true);
    const name = modal
      .findAllComponents(Form.Item)
      .find((item) => item.props('label') === '名称');
    if (!name || !type) throw new Error('缺少必填字段');
    await name.get('input').setValue('测试');
    modal.vm.$emit('ok');
    await flushPromises();
    expect(create).not.toHaveBeenCalled();
    await type.get('input').setValue('test');
    modal.vm.$emit('ok');
    await flushPromises();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'test' }),
    );
  });

  it('编辑时新增专用必填不限制现有字段', async () => {
    const modal = await openEdit([
      { key: 'name', label: '名称', required: true },
      { key: 'type', label: '设置项类型', requiredByView: { create: true } },
    ]);
    const type = modal
      .findAllComponents(Form.Item)
      .find((item) => item.props('label') === '设置项类型');
    expect(type?.props('required')).toBe(false);
  });
  it('平台用户快捷填写展示租户前置项和暂不可选的必填目标', async () => {
    const modal = await open([
      { key: 'tenantId', label: '归属租户' },
      {
        key: 'partnerId',
        label: '结算目标',
        required: true,
        tenantDependent: true,
      },
      { key: 'remark', label: '备注' },
    ]);
    const items = modal.findAllComponents(Form.Item);
    expect(
      items.find((item) => item.props('label') === '归属租户')?.isVisible(),
    ).toBe(true);
    expect(
      items.find((item) => item.props('label') === '结算目标')?.isVisible(),
    ).toBe(true);
  });
  it('编辑默认进入快捷，手动开启后可恢复完整表单及输入', async () => {
    const modal = await openEdit([
      { key: 'name', label: '名称', required: true },
      { key: 'note', label: '备注' },
    ]);
    const quick = modal
      .findAllComponents({ name: 'ACheckbox' })
      .find((item) => item.text().includes('快捷填写'));
    if (!quick) throw new Error('缺少快捷填写开关');
    expect(quick.props('checked')).toBe(true);
    quick.vm.$emit('update:checked', true);
    await flushPromises();
    const name = modal
      .findAllComponents(Form.Item)
      .find((item) => item.props('label') === '名称');
    const note = modal
      .findAllComponents(Form.Item)
      .find((item) => item.props('label') === '备注');
    if (!name || !note) throw new Error('缺少编辑字段');
    expect(name.isVisible()).toBe(true);
    expect(note.isVisible()).toBe(false);
    await name.get('input').setValue('更新值');
    const more = modal
      .findAllComponents(Button)
      .find((item) => item.text() === '更多');
    if (!more) throw new Error('缺少更多按钮');
    await more.trigger('click');
    await flushPromises();
    const restored = modal
      .findAllComponents(Form.Item)
      .find((item) => item.props('label') === '备注');
    if (!restored) throw new Error('缺少恢复字段');
    expect(restored.isVisible()).toBe(true);
    expect((name.get('input').element as HTMLInputElement).value).toBe(
      '更新值',
    );
  });

  it('没有有效必填字段时快捷填写选项可见但不可用', async () => {
    const modal = await open([{ key: 'note', label: '备注' }]);
    const quick = modal
      .findAllComponents({ name: 'ACheckbox' })
      .find((item) => item.text().includes('快捷填写'));
    if (!quick) throw new Error('缺少快捷填写开关');
    expect(quick.props('disabled')).toBe(true);
    expect(quick.props('checked')).toBe(false);
  });
  it('页面声明有效简要字段时优先显示简要表单', async () => {
    const modal = await open(
      [
        { key: 'name', label: '名称', required: true },
        { key: 'note', label: '备注' },
        { key: 'extra', label: '扩展' },
      ],
      { briefFields: { create: ['note'] }, autoQuickFill: false },
    );
    const brief = modal
      .findAllComponents({ name: 'ACheckbox' })
      .find((item) => item.text().includes('简要表单'));
    expect(brief?.props('checked')).toBe(true);
    expect(
      modal
        .findAllComponents(Form.Item)
        .some((item) => item.props('label') === '备注'),
    ).toBe(true);
  });
  it('新增默认集中必填字段，点击更多恢复完整表单且保留输入', async () => {
    const create = vi.fn(async () => 'created');
    const modal = await open(
      [
        { key: 'name', label: '名称', required: true },
        { key: 'note', label: '备注' },
      ],
      { apiService: { create } },
    );
    const name = modal
      .findAllComponents(Form.Item)
      .find((item) => item.props('label') === '名称');
    if (!name) throw new Error('缺少名称字段');
    const note = modal
      .findAllComponents(Form.Item)
      .find((item) => item.props('label') === '备注');
    if (!note) throw new Error('缺少备注字段');
    expect(name.isVisible()).toBe(true);
    expect(note.isVisible()).toBe(false);
    await name.get('input').setValue('保留内容');
    const more = modal
      .findAllComponents(Button)
      .find((item) => item.text() === '更多');
    if (!more) throw new Error('缺少更多按钮');
    await more.trigger('click');
    await flushPromises();
    expect((name.get('input').element as HTMLInputElement).value).toBe(
      '保留内容',
    );
    const expanded = modal
      .findAllComponents(Form.Item)
      .find((item) => item.props('label') === '备注');
    if (!expanded) throw new Error('缺少展开后的备注字段');
    expect(expanded.isVisible()).toBe(true);
    await expanded.get('input').setValue('其他信息');
    modal.vm.$emit('ok');
    await flushPromises();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ name: '保留内容', note: '其他信息' }),
    );
  });

  it('三个有效分组的新增默认快捷，切换向导后校验当前步骤', async () => {
    const modal = await open(wizardFields());
    const wizard = modal
      .findAllComponents({ name: 'ACheckbox' })
      .find((item) => item.text().includes('分步填写'));
    if (!wizard) throw new Error('缺少向导选项');
    wizard.vm.$emit('update:checked', true);
    await flushPromises();
    expect(document.body.textContent).toContain('1 / 3');
    const steps = document.querySelector('[aria-label="填写步骤"]');
    expect(steps?.querySelectorAll('li')).toHaveLength(3);
    expect(
      steps?.querySelector('[aria-current="step"]')?.textContent,
    ).toContain('基本信息');
    expect(
      modal.findAllComponents(Button).some((item) => item.text() === '上一步'),
    ).toBe(false);
    const next = modal
      .findAllComponents(Button)
      .find((item) => item.text() === '下一步');
    if (!next) throw new Error('缺少底部下一步按钮');
    await next.trigger('click');
    await flushPromises();
    expect(document.body.textContent).toContain('1 / 3');
    const name = modal
      .findAllComponents(Form.Item)
      .find((item) => item.props('label') === '名称');
    if (!name) throw new Error('缺少向导名称字段');
    await name.get('input').setValue('客户甲');
    await next.trigger('click');
    await flushPromises();
    expect(document.body.textContent).toContain('2 / 3');
    expect(
      steps?.querySelector('[aria-current="step"]')?.textContent,
    ).toContain('联系人信息');
    const quick = modal
      .findAllComponents({ name: 'ACheckbox' })
      .find((item) => item.text().includes('快捷填写'));
    if (!quick) throw new Error('缺少快捷填写开关');
    quick.vm.$emit('update:checked', true);
    await flushPromises();
    const more = modal
      .findAllComponents(Button)
      .find((item) => item.text() === '更多');
    if (!more) throw new Error('缺少更多按钮');
    await more.trigger('click');
    await flushPromises();
    expect(document.body.textContent).toContain('2 / 3');
    const previous = modal
      .findAllComponents(Button)
      .find((item) => item.text() === '上一步');
    if (!previous) throw new Error('缺少上一步按钮');
    await previous.trigger('click');
    await flushPromises();
    const nameAgain = modal
      .findAllComponents(Form.Item)
      .find((item) => item.props('label') === '名称');
    if (!nameAgain) throw new Error('缺少恢复后的名称字段');
    expect((nameAgain.get('input').element as HTMLInputElement).value).toBe(
      '客户甲',
    );
  });

  it('分步侧栏不将桌面普通表单的多列挤成单列', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 1440,
    });
    try {
      const modal = await open(wizardFields());
      const wizard = modal
        .findAllComponents({ name: 'ACheckbox' })
        .find((item) => item.text().includes('分步填写'));
      if (!wizard) throw new Error('缺少分步填写开关');
      wizard.vm.$emit('update:checked', true);
      await flushPromises();
      const grid = document.querySelector<HTMLElement>(
        '.vben-crud-step-layout .grid',
      );
      expect(grid?.style.gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))');
      expect(String(modal.props('width'))).toContain('1128px');
      const name = modal
        .findAllComponents(Form.Item)
        .find((item) => item.props('label') === '名称');
      if (!name) throw new Error('缺少名称字段');
      await name.get('input').setValue('字段保持');
      modal.vm.$emit('ok');
      await flushPromises();
      expect(
        document.querySelector<HTMLElement>('.vben-crud-step-layout .grid')
          ?.style.gridTemplateColumns,
      ).toBe('repeat(2, minmax(0, 1fr))');
    } finally {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        value: originalWidth,
      });
    }
  });

  it('向导最终保存会校验早期步骤并跳回错误字段', async () => {
    const create = vi.fn(async () => 'created');
    const modal = await open(wizardFields(), { apiService: { create } });
    const wizard = modal
      .findAllComponents({ name: 'ACheckbox' })
      .find((item) => item.text().includes('分步填写'));
    if (!wizard) throw new Error('缺少向导选项');
    wizard.vm.$emit('update:checked', true);
    await flushPromises();
    const first = modal
      .findAllComponents(Form.Item)
      .find((item) => item.props('label') === '名称');
    if (!first) throw new Error('缺少名称字段');
    await first.get('input').setValue('客户甲');
    modal.vm.$emit('ok');
    await flushPromises();
    const second = modal
      .findAllComponents(Form.Item)
      .find((item) => item.props('label') === '联系人');
    if (!second) throw new Error('缺少联系人字段');
    await second.get('input').setValue('张三');
    modal.vm.$emit('ok');
    await flushPromises();
    expect(document.body.textContent).toContain('3 / 3');

    // 从最后一步进入快捷视图后清空第一步字段，再恢复最后一步并保存。
    const quick = modal
      .findAllComponents({ name: 'ACheckbox' })
      .find((item) => item.text().includes('快捷填写'));
    if (!quick) throw new Error('缺少快捷填写开关');
    quick.vm.$emit('update:checked', true);
    await flushPromises();
    const name = modal
      .findAllComponents(Form.Item)
      .find((item) => item.props('label') === '名称');
    if (!name) throw new Error('快捷视图缺少名称字段');
    await name.get('input').setValue('');
    const more = modal
      .findAllComponents(Button)
      .find((item) => item.text() === '更多');
    if (!more) throw new Error('缺少更多按钮');
    await more.trigger('click');
    await flushPromises();
    expect(document.body.textContent).toContain('3 / 3');
    modal.vm.$emit('ok');
    await flushPromises();
    expect(create).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('1 / 3');
  });
});

it('页面助手通过已授权普通新增入口预填，等待用户保存', async () => {
  const { pageTools } = await import('../../app/ai-agent/page');
  const path = '/clob/V1/Customer';
  const previous = mocks.route.path;
  mocks.route.path = path;
  mocks.post.mockClear();
  const prepareAgentCreate = vi.fn(() => true);
  try {
    wrapper = mount(CrudPage, {
      attachTo: document.body,
      props: {
        config: {
          title: '客户',
          apiBase: '/Customer',
          prepareAgentCreate,
          fields: [{ key: 'name', label: '完整名称', required: true }],
        } as any,
      },
      global: {
        plugins: [createPinia()],
        stubs: { Page: { template: '<div><slot /></div>' }, ATable: true },
      },
    });
    await flushPromises();
    const tool = pageTools(
      () => ({ path, menus: [{ path }], open: vi.fn() }),
      '新增客户',
    );
    await tool!.skill.execute!({ action: 'create', name: '测试名称' }, false);
    await flushPromises();
    expect(prepareAgentCreate).toHaveBeenCalledOnce();
    expect(
      [...document.querySelectorAll('input')].some(
        (el) => el.value === '测试名称',
      ),
    ).toBe(true);
    expect(mocks.post).not.toHaveBeenCalled();
  } finally {
    mocks.route.path = previous;
  }
});

it('页面助手组合名称查询、行定位和编辑，仅带出可见摘要', async () => {
  const { pageTools } = await import('../../app/ai-agent/page');
  const path = '/clob/V1/Customer';
  const previous = mocks.route.path;
  mocks.route.path = path;
  const list = vi.fn(async () => ({
    items: [{ id: 'private-id', name: '测试客户', mobile: 'private-phone' }],
    totals: 1,
  }));
  const update = vi.fn();
  try {
    wrapper = mount(CrudPage, {
      attachTo: document.body,
      props: {
        config: {
          title: '客户',
          apiBase: '/Customer',
          apiService: { list, update },
          fields: [
            { key: 'containsName', label: '名称', search: true, form: false },
            { key: 'name', label: '完整名称', table: true },
            { key: 'mobile', label: '电话', table: true },
          ],
        } as any,
      },
      global: {
        plugins: [createPinia()],
        stubs: { Page: { template: '<div><slot /></div>' }, ATable: true },
      },
    });
    await flushPromises();
    const tool = pageTools(
      () => ({ path, menus: [{ path }], open: vi.fn() }),
      '查询客户，选中并编辑',
    );
    const execute = tool!.skill.execute!;
    const response = await execute({ action: 'query', name: '测试' }, false);
    expect(list).toHaveBeenLastCalledWith(
      expect.objectContaining({ containsName: '测试' }),
    );
    expect(JSON.stringify(response)).toContain('测试客户');
    expect(JSON.stringify(response)).not.toContain('private');
    await execute({ action: 'select', row: 1 }, false);
    await execute({ action: 'edit', name: '新名称' }, false);
    await flushPromises();
    expect(
      [...document.querySelectorAll('input')].some(
        (el) => el.value === '新名称',
      ),
    ).toBe(true);
    expect(update).not.toHaveBeenCalled();
  } finally {
    mocks.route.path = previous;
  }
});

describe('新增标准页面零适配', () => {
  const path = '/samples/warehouse';
  const navigation = () => ({
    path,
    menus: [{ path, name: '仓库管理' }],
    open: vi.fn(),
  });
  const previous = mocks.route.path;
  afterEach(() => {
    mocks.route.path = previous;
    vi.restoreAllMocks();
  });
  async function warehouse(extra: Record<string, unknown> = {}) {
    mocks.route.path = path;
    const items = [
      { id: '01', name: '北仓', category: '原类别', enable: true },
      { id: '02', name: '南仓', category: '原类别', enable: true },
    ];
    // 模拟后端独立存储，回读必须按实际 ID 和保存后的字段核验。
    const db = new Map<string,Record<string,unknown>>(items.map(row=>[row.id,{...row}]));
    const apiService = {
      list: vi.fn(async (params: Record<string,unknown>={}) => {
        const records=[...db.values()].filter(row=>!params.id||params.id===row.id);
        return {items:records.map(row=>({...row})),totals:params.id?records.length:22};
      }),
      create: vi.fn(async (data:Record<string,unknown>) => {
        db.set('03',{...data,id:'03'});return {id:'03'};
      }),
      update: vi.fn(async (data:Record<string,unknown>) => {
        const id=String(data.id); db.set(id,{...db.get(id),...data});return 1;
      }),
      delete: vi.fn(async (params:Record<string,unknown>) => Number(db.delete(String(params.id)))),
      retrieve: vi.fn(async (params:Record<string,unknown>) => ({...db.get(String(params.id))})),
    };
    wrapper = mount(CrudPage, {
      attachTo: document.body,
      props: {
        config: {
          title: '仓库管理',
          apiBase: '/Warehouse',
          apiService,
          fields: [
            { key: 'id', label: '标识', form: false, table: false },
            {
              key: 'containsName',
              label: '仓库名称',
              search: true,
              form: false,
            },
            {
              key: 'name',
              label: '仓库名称',
              table: true,
              required: true,
              sortable: true,
            },
            { key: 'category', label: '类别', table: true },
            { key: 'enable', label: '启用', type: 'switch', table: true },
            { key: 'password', label: '密码', type: 'password' },
          ],
          ...extra,
        } as any,
      },
      global: {
        plugins: [createPinia()],
        stubs: { Page: { template: '<div><slot /></div>' }, ATable: true },
      },
    });
    await flushPromises();
    const { pageTools } = await import('../../app/ai-agent/page');
    const turn = (text: string) => pageTools(navigation, text)!;
    return { apiService, turn, items };
  }
  function answer(yes: boolean) {
    return vi.spyOn(Modal, 'confirm').mockImplementation((options: any) => {
      queueMicrotask(() => (yes ? options.onOk() : options.onCancel()));
      return { destroy: vi.fn(), update: vi.fn() } as any;
    });
  }
  it('通用查询、排序、翻页、定位、编辑、查看差异与校验', async () => {
    const { apiService, turn } = await warehouse({
      // 真实列表必须同时有后端字段排序映射。
      dataAttrPolicyProvider: (operation:string) => ({
        id: 'warehouse', operation, methods: ['GET'], pathPatterns: ['/Warehouse/list'],
        restricted: false, groups: [], nodes: {}, requestRoots: [],
        viewRoots: { request: [], response: [] }, sortFields: {name:{stringLength:128}},
      }),
    });
    const tools = turn('查询仓库，排序，下一页，选中并编辑，检查差异');
    const execute = (action: string, args = {}) =>
      tools.skill.execute!({ action, ...args }, false);
    expect(JSON.stringify(tools.context)).not.toContain('password');
    await execute('query', { values: '{"containsName":"北"}' });
    expect(apiService.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ containsName: '北' }),
    );
    await execute('sort', { field: 'name', order: 'asc' });
    await execute('nextPage');
    expect(apiService.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ pageIndex: 2 }),
    );
    await execute('select', { row: 1 });
    await execute('edit', { values: '{"category":"冷藏"}' });
    expect(JSON.stringify(await execute('diff'))).toContain('类别');
    expect(JSON.stringify(await execute('validate'))).toContain('通过');
    expect(apiService.update).not.toHaveBeenCalled();
  });
  it('导出必须先打开已授权的设置窗口，撤销权限后不能下载',async()=>{
    const {turn}=await warehouse();
    const task=turn('导出仓库');
    const response=await task.skill.execute!({action:'export'},false);
    expect(JSON.stringify(response)).toContain('尚未下载');
    const { config } = wrapper!.props() as { config: object };
    await wrapper!.setProps({config:{...config,allowExport:false}});
    await expect(task.confirmWrite({action:'export'})).rejects.toThrow();
  });
  const userConfig = {
    apiBase:'/User',apiModuleBase:'/com.levin.oak.base/V1/api',agentProfile:'user',
    title:'用户管理',confirmUpdate:async()=>true,
    defaultFormValues:{enable:true,category:'Staff'},
    fields:[
      {key:'name',label:'名称',required:true,table:true},
      {key:'loginName',label:'登录名',table:true},
      {key:'nickname',label:'昵称',table:true},
      {key:'enable',label:'启用',type:'switch'},
      {key:'password',label:'密码',type:'password'},
      {key:'roleList',label:'角色'},
    ],
  };
  it('用户专用清单只提交获准资料，登录名查重后逐条回读', async()=>{
    const {turn,apiService}=await warehouse(userConfig);
    const task=turn('新增用户，名称为甲，登录名为qaTest，保存');
    await task.skill.execute!({action:'create',values:JSON.stringify({name:'甲',loginName:'qaTest'})},false);
    apiService.list.mockResolvedValueOnce({items:[],totals:0});
    answer(true);
    expect(await task.confirmWrite({action:'save'})).toContain('已完成 1 条');
    expect(apiService.list).toHaveBeenCalledWith(expect.objectContaining({loginName:'qaTest'}));
    expect(apiService.create).toHaveBeenCalledWith({name:'甲',loginName:'qaTest',enable:true,category:'Staff'});
    expect(apiService.retrieve).toHaveBeenCalledOnce();
  });
  it('用户登录名缺失只修正原指令明确值，重复时停止，身份字段不可写',async()=>{
    const {turn,apiService}=await warehouse(userConfig);
    const task=turn('新增用户，名称为甲，登录名为qaTest，保存');
    await task.skill.execute!({action:'create',name:'甲'},false);
    await expect(task.confirmWrite({action:'save'})).rejects.toThrow('修正');
    for(const key of ['roleList','enable','password']) {
      await expect(turn('填写当前表单').skill.execute!({action:'fill',values:JSON.stringify({[key]:'x'})},false)).rejects.toThrow();
    }
    await expect(turn('保存').confirmWrite({action:'save'})).rejects.toThrow('已存在');
    expect(apiService.create).not.toHaveBeenCalled();
    expect(apiService.list).toHaveBeenCalledWith(expect.objectContaining({loginName:'qaTest'}));
  });
  it('用户不允许以通用清单执行删除或批量修改',async()=>{
    const {turn,apiService}=await warehouse(userConfig);
    await expect(turn('删除第一行').confirmWrite({action:'delete',row:1})).rejects.toThrow('专用授权');
    expect(apiService.delete).not.toHaveBeenCalled();
  });
  it('按用户确认新增，只能执行一次', async () => {
    const { apiService, turn } = await warehouse();
    const task = turn('新增仓库并保存');
    await task.skill.execute!(
      { action: 'create', values: '{"name":"西仓"}' },
      false,
    );
    expect(apiService.create).not.toHaveBeenCalled();
    answer(true);
    expect(await task.confirmWrite({ action: 'save' })).toContain(
      '已完成 1 条',
    );
    expect(apiService.create).toHaveBeenCalledOnce();
    await expect(task.confirmWrite({ action: 'save' })).rejects.toThrow();
  });
  it('缺少必填值时从原指令修正表单，重新校验后等待新的确认',async()=>{
    const {apiService,turn}=await warehouse();
    const task=turn('新增仓库，仓库名称为西仓，保存');
    await task.skill.execute!({action:'create'},false);
    await expect(task.confirmWrite({action:'save'})).rejects.toThrow('已按原指令修正');
    expect(apiService.create).not.toHaveBeenCalled();
    await expect(task.confirmWrite({action:'save'})).rejects.toThrow();
    answer(true);
    expect(await turn('保存').confirmWrite({action:'save'})).toContain('已完成 1 条');
    expect(apiService.create).toHaveBeenCalledWith(expect.objectContaining({name:'西仓'}));
  });
  it('业务拒绝时仅报告授权字段和错误类别，不重复创建',async()=>{
    const {apiService,turn}=await warehouse();
    const task=turn('新增仓库，仓库名称为北仓，保存');
    await task.skill.execute!({action:'create',name:'北仓'},false);
    apiService.create.mockRejectedValueOnce({response:{status:200,data:{code:10001,successful:false,msg:'仓库名称已存在 private-token'}}});
    answer(true);
    await expect(task.confirmWrite({action:'save'})).rejects.toThrow(/^「仓库名称」存在重复值。未保存，请核对表单并提供正确的值。$/);
    expect(apiService.create).toHaveBeenCalledOnce();
    await expect(task.confirmWrite({action:'save'})).rejects.toThrow();
  });
  it('仓库新增回读不一致时报告未确定，不能重复写入',async()=>{
    const {apiService,turn}=await warehouse();
    const task=turn('新增仓库并保存');
    await task.skill.execute!({action:'create',values:'{"name":"西仓"}'},false);
    apiService.retrieve.mockResolvedValueOnce({id:'03',name:'错误记录'});
    answer(true);
    expect(await task.confirmWrite({action:'save'})).toContain('结果不确定');
    expect(apiService.create).toHaveBeenCalledOnce();
    await expect(task.confirmWrite({action:'save'})).rejects.toThrow();
  });
  it('仓库删除后仅核对目标 ID，保留双确认',async()=>{
    const {apiService,turn}=await warehouse();
    const confirm=answer(true);
    expect(await turn('删除第一行').confirmWrite({action:'delete',row:1})).toContain('已完成 1 条');
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(apiService.list).toHaveBeenCalledWith(expect.objectContaining({id:'01',pageSize:1}));
  });
  it('二次确认和逐行中止，不重复提交', async () => {
    const { apiService, turn } = await warehouse();
    await turn('选中两行').skill.execute!(
      { action: 'selectMultiple', rows: '1,2' },
      false,
    );
    const confirm = answer(true);
    apiService.delete.mockRejectedValueOnce(new Error('请求异常'));
    const result = await turn('批量删除').confirmWrite({
      action: 'batchDelete',
    });
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(result).toContain('未处理 1 条');
    expect(apiService.delete).toHaveBeenCalledOnce();
  });
  it('同一批修改只确认一次，每条走实际编辑表单', async () => {
    const { apiService, turn } = await warehouse();
    await turn('选择记录').skill.execute!(
      { action: 'selectMultiple', rows: '1,2' },
      false,
    );
    const confirm = answer(true);
    const result = await turn('批量修改类别').confirmWrite({
      action: 'batchEdit',
      values: '{"category":"冷藏"}',
    });
    expect(result).toContain('已完成 2 条');
    expect(confirm).toHaveBeenCalledOnce();
    expect(apiService.update).toHaveBeenCalledTimes(2);
  });
  it('取消、未授权、表单敏感字段和已失效任务不写入', async () => {
    const { apiService, turn } = await warehouse({ allowEdit: false });
    answer(false);
    await expect(
      turn('编辑').skill.execute!({ action: 'edit', row: 1 }, false),
    ).rejects.toThrow();
    await expect(
      turn('仅查询').confirmWrite({ action: 'delete', row: 1 }),
    ).rejects.toThrow();
    expect(
      await turn('删除').confirmWrite({ action: 'delete', row: 1 }),
    ).toContain('取消');
    await expect(
      turn('新增').skill.execute!(
        { action: 'create', values: '{"password":"x"}' },
        false,
      ),
    ).rejects.toThrow();
    expect(apiService.delete).not.toHaveBeenCalled();
    expect(apiService.create).not.toHaveBeenCalled();
  });
  it('自动打开前可通过授权路由发现，详情复用原服务', async () => {
    const { apiService, turn } = await warehouse();
    await turn('查看详情').skill.execute!({ action: 'detail', row: 2 }, false);
    expect(apiService.retrieve).toHaveBeenCalledOnce();
  });
  it('授权过程中切换用户范围或撤销共享，确认不再有效', async () => {
    const { apiService } = await warehouse();
    const { pageTools } = await import('../../app/ai-agent/page');
    let enabled = true;
    const task = pageTools(
      () => (enabled ? navigation() : undefined),
      '删除第一行',
    )!;
    vi.spyOn(Modal, 'confirm').mockImplementation((options: any) => {
      enabled = false;
      queueMicrotask(() => options.onOk());
      return { destroy: vi.fn(), update: vi.fn() } as any;
    });
    await expect(
      task.confirmWrite({ action: 'delete', row: 1 }),
    ).rejects.toThrow();
    enabled = true;
    await expect(
      task.confirmWrite({ action: 'delete', row: 1 }),
    ).rejects.toThrow();
    expect(apiService.delete).not.toHaveBeenCalled();
  });
  it('预览后记录变化，不转移授权', async () => {
    const { turn, apiService } = await warehouse();
    vi.spyOn(Modal, 'confirm').mockImplementation((options: any) => {
      queueMicrotask(() => {
        (wrapper!.vm as any).$.setupState.dataSource[0].name = '变更后的仓库';
        options.onOk();
      });
      return { destroy: vi.fn(), update: vi.fn() } as any;
    });
    await expect(
      turn('删除第一行').confirmWrite({ action: 'delete', row: 1 }),
    ).rejects.toThrow();
    expect(apiService.delete).not.toHaveBeenCalled();
  });
  it('已关闭的新增和删除操作均不提供写入入口', async () => {
    const { turn, apiService } = await warehouse({
      allowCreate: false,
      allowDelete: false,
    });
    const modal = answer(true);
    await expect(
      turn('新建').skill.execute!({ action: 'create' }, false),
    ).rejects.toThrow();
    await expect(
      turn('删除第一行').confirmWrite({ action: 'delete', row: 1 }),
    ).rejects.toThrow();
    expect(modal).not.toHaveBeenCalled();
    expect(apiService.delete).not.toHaveBeenCalled();
  });
});

it.each(['create', 'edit'] as const)('%s 必填隐提禁提不显示，保留0、false及编辑原值并实际提交', async view => {
  const service = { create: vi.fn(async (_payload: Record<string, any>) => 'new'), update: vi.fn(async (_payload: Record<string, any>) => 1), list: vi.fn(async () => ({ items: [], total: 0 })) };
  await open([
    { key: 'name', label: '名称', required: true },
    { key: 'count', label: '数量', type: 'number', required: true },
    { key: 'enabled', label: '启用', type: 'switch', valueType: 'boolean', required: true },
  ], { apiService: service });
  const vm = (wrapper!.vm as any).$.setupState;
  vm.previewPageDisplay({ version: 1, [view]: { fields: [
    { key: 'name' },
    { key: 'count', disabled: true, defaultValue: { value: 0 } },
    { key: 'enabled', hidden: true, submitWhenHidden: true, defaultValue: { value: false } },
  ] } });
  if (view === 'edit') await vm.handleEdit({ id: '1', name: '原名称', count: 9, enabled: true });
  else await vm.handleCreate();
  await flushPromises();
  expect(vm.visibleFormFields.map((field: any) => field.key)).toEqual(['name']);
  vm.formState.name = '名称';
  await vm.handleSubmit();
  const save = view === 'create' ? service.create : service.update;
  expect(save).toHaveBeenCalledOnce();
  expect(save.mock.calls[0]?.[0]).toMatchObject(view === 'edit' ? { count: 9, enabled: true } : { count: 0, enabled: false });
});

it('历史必填不提或非法隐提默认值都阻止请求', async () => {
  const create = vi.fn(async () => 'new');
  await open([{ key: 'count', label: '数量', type: 'number', required: true }], { apiService: { create } });
  const vm = (wrapper!.vm as any).$.setupState;
  for (const configured of [{ key: 'count', hidden: true }, { key: 'count', disabled: true, defaultValue: { value: 'bad' } }]) {
    vm.previewPageDisplay({ version: 1, create: { fields: [configured] } });
    await vm.handleCreate(); await flushPromises(); await vm.handleSubmit();
    expect(create).not.toHaveBeenCalled();
  }
});


it.each([true, false])('编辑字段强制更新覆盖表单默认 %s，合法载荷才可发送', async autoForce => {
  const update = vi.fn(async (_payload: Record<string, any>) => 1);
  await open([{ key: 'name', label: '名称', required: true }, { key: 'note', label: '备注' }], { apiService: { update } });
  const vm = (wrapper!.vm as any).$.setupState;
  vm.previewPageDisplay({ version: 1, edit: { autoForceUpdateField: autoForce, fields: [{ key: 'name', forceUpdate: false }, { key: 'note', forceUpdate: true }] } });
  await vm.handleEdit({ id: '1', name: '已有名称', note: '原备注' }); await flushPromises();
  vm.formState.note = null;
  await vm.handleSubmit();
  expect(update).toHaveBeenCalledOnce();
  expect(update.mock.calls[0]?.[0]).toMatchObject({ autoForceUpdateField: false, forceUpdateFields: ['note'], note: null });
});

it('转换器清空隐藏必填值时，在最终载荷处阻止请求', async () => {
  const create = vi.fn(async (_payload: Record<string, any>) => 'new');
  await open([{ key: 'name', label: '名称', required: true }], { apiService: { create }, transformSubmit: () => ({ name: '' }) });
  const vm = (wrapper!.vm as any).$.setupState;
  vm.previewPageDisplay({ version: 1, create: { fields: [{ key: 'name', hidden: true, submitWhenHidden: true, defaultValue: { value: '合法名称' } }] } });
  await vm.handleCreate(); await flushPromises(); await vm.handleSubmit();
  expect(create).not.toHaveBeenCalled();
});


it('助手区分快捷填写实际呈现字段并回读非敏感0和false', async () => {
  await open([
    { key: 'name', label: '名称', required: true },
    { key: 'count', label: '数量', type: 'number' },
    { key: 'enabled', label: '启用', type: 'switch', valueType: 'boolean' },
    { key: 'password', label: '密码', type: 'password' },
  ]);
  const vm = (wrapper!.vm as any).$.setupState;
  vm.formState.count = 0;
  vm.formState.enabled = false;
  vm.formState.password = 'must-not-observe';
  const observed = vm.agentContext();
  expect(observed.formMode).toBe('quick');
  expect(observed.fields.find((f: any) => f.key === 'name').rendered).toBe(true);
  expect(observed.fields.find((f: any) => f.key === 'count').rendered).toBe(false);
  expect(observed.fields.find((f: any) => f.key === 'enabled').rendered).toBe(false);
  expect(observed.values).toMatchObject({ count: 0, enabled: false });
  expect(JSON.stringify(observed)).not.toContain('must-not-observe');
  vm.showCompleteForm();
  await flushPromises();
  const complete = vm.agentContext();
  expect(complete.formMode).toBe('normal');
  expect(complete.fields.find((f: any) => f.key === 'count').rendered).toBe(true);
});


it('助手分步观察只标记当前步骤实际呈现字段', async () => {
  const modal = await open(wizardFields());
  const wizard = modal.findAllComponents({ name: 'ACheckbox' }).find(item => item.text().includes('分步填写'));
  expect(wizard).toBeTruthy();
  wizard!.vm.$emit('update:checked', true);
  await flushPromises();
  const vm = (wrapper!.vm as any).$.setupState;
  const observed = vm.agentContext();
  expect(observed.formMode).toBe('wizard');
  expect(observed.fields.find((f: any) => f.key === 'name').rendered).toBe(true);
  expect(observed.fields.find((f: any) => f.key === 'contact')).toBeUndefined();
  expect(observed.fields.find((f: any) => f.key === 'c2').rendered).toBe(false);
});


it.each(['create', 'edit'] as const)('%s 显式分组全部展开覆盖自动折叠', async view => {
  const fields = ['a', 'b', 'c', 'status'].map(key => ({ key, label: key, layoutGroup: key, layoutGroupTitle: key }));
  await open(fields, { autoQuickFill: false });
  const vm = (wrapper!.vm as any).$.setupState;
  vm.previewPageDisplay({ version: 1, [view]: { fields: [], initialMode: 'normal', groups: [{ key: 'status', title: 'status', defaultExpandedRows: 'all' }] } });
  if (view === 'edit') await vm.handleEdit({ id: '1', status: '已有值' });
  else await vm.handleCreate();
  await flushPromises();
  expect(vm.pageDisplayGroupExpandedRows.status).toBe('all');
  expect(vm.agentContext().fields.find((f: any) => f.key === 'status').rendered).toBe(true);
});

it('助手观察尊重复杂分组祖先折叠', async () => {
  await open([{ key: 'nestedTitle', label: '子标题', complexGroupKey: 'child' }], {
    autoQuickFill: false,
    complexGroups: [{ key: 'parent', title: '父对象', submitKey: 'parent', fieldMappings: {} }, { key: 'child', title: '子对象', submitKey: 'parent.child', parentKey: 'parent', fieldMappings: { nestedTitle: 'title' } }],
  });
  const vm = (wrapper!.vm as any).$.setupState;
  vm.complexGroupCollapsed.parent = true;
  vm.complexGroupCollapsed.child = false;
  expect(vm.agentContext().fields.find((f: any) => f.key === 'nestedTitle').rendered).toBe(false);
  vm.complexGroupCollapsed.parent = false;
  expect(vm.agentContext().fields.find((f: any) => f.key === 'nestedTitle').rendered).toBe(true);
});
