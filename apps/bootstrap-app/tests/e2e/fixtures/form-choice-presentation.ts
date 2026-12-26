import { createApp, h, ref, nextTick } from 'vue';
import {
  ConfigProvider,
  Select,
  AutoComplete,
  Cascader,
  TreeSelect,
  Form,
} from 'ant-design-vue';
import type { Pinia } from 'pinia';
import type { Router } from 'vue-router';
import CrudPage from '../../../../../packages/business/admin-framework/src/framework-commons/shared/dynamic-crud-page.vue';
import { setAdminFrameworkRuntime } from '../../../../../packages/business/admin-framework/src/framework-commons/runtime';
import { antControlTheme } from '../../../../../packages/business/admin-framework/src/framework-commons/shared/ant-control-theme';
import { installFormControlPresentation } from '../../../../../packages/business/admin-framework/src/framework-commons/shared/form-control-presentation';
import '../../../../../packages/business/admin-framework/src/framework-commons/app/styles/form-control-presentation.css';

export function mountFormChoice(pinia: Pinia, router: Router) {
  const params = new URLSearchParams(location.search);
  const root = Number(params.get('root')) || 16;
  document.documentElement.style.fontSize = `${root}px`;
  document.documentElement.style.zoom = params.get('zoom') || '1';
  const long =
    '百度智能云企业工商信息查询（工商信息查询，完整业务说明）'.repeat(8);
  const options = [
    { label: '用户管理', value: 'users' },
    { label: '短名称', value: 'short' },
    { label: long, value: 'long' },
  ];
  const state: any = {
    version: 1,
    query: {
      fields: [
        { key: 'name', placeholder: '输入名称或编号，支持完整关键字' },
        { key: 'choice', emptyQueryLabel: '任意服务插件' },
      ],
      addAllOption: params.get('all') === 'true',
      multiRowLayout: params.get('layout') || 'equal',
      collapsedRows: 1,
      defaultExpanded: params.has('expanded'),
    },
    create: { fields: [{ key: 'name', placeholder: '新增名称提示' }] },
    edit: { fields: [{ key: 'name', placeholder: '编辑名称提示' }] },
    list: { headers: [] },
  };
  if (params.has('queryTitles')) state.query.defaultHideFieldTitle = false;
  if (params.get('trim') === 'off') {
    state.query.trimTextInput = false;
    state.create.trimTextInput = false;
    state.edit.trimTextInput = false;
  }
  if (params.get('emptyNull') === 'off') {
    state.create.emptyTextAsNull = false;
    state.edit.emptyTextAsNull = false;
  }
  const nil = async () => null as any;
  const rowCount = Number(params.get('rows')) || 0;
  const listItems = params.has('empty')
    ? []
    : rowCount > 0
      ? Array.from({ length: rowCount }, (_, index) => ({
          id: String(index + 1),
          name: `第 ${index + 1} 条数据`,
          choice: 'users',
          remote: 'users',
        }))
      : [{ id: '1', name: '一条数据', choice: 'users', remote: 'users' }];
  setAdminFrameworkRuntime({
    requestClient: {
      get: async (path: string) =>
        path.includes('UiSetting/use/resolve')
          ? {
              data: {
                data: {
                  id: 'fixture-setting',
                  code: '/form-choice',
                  valueContent: { pageDisplay: state },
                },
              },
              headers: {},
            }
          : null,
      post: nil,
      put: nil,
      delete: nil,
      request: nil,
    } as any,
  });
  const config: any = {
    dataAttrPolicyProvider: async (operation: string) => ({
      id: 'local-fixture',
      operation,
      methods: [],
      pathPatterns: [],
      restricted: false,
      groups: [],
      nodes: {},
      requestRoots: [],
      viewRoots: { request: [], response: [] },
    }),
    queryPermission: [],
    apiBase: '/Presentation',
    title: '表单选择展示验收',
    allowCreate: true,
    allowEdit: true,
    allowRetrieve: false,
    allowDelete: false,
    allowExport: false,
    apiService: {
      list: async (...args: unknown[]) => {
        (window as any).__lastListArgs = args;
        return { items: listItems, totals: listItems.length };
      },
      create: async (payload: unknown) => {
        (window as any).__lastCreatePayload = payload;
        return null;
      },
      update: async (...args: unknown[]) => {
        (window as any).__lastUpdateArgs = args;
        return null;
      },
    },
    fields: [
      {
        key: 'name',
        label: '名称',
        type: 'text',
        search: true,
        table: true,
        width: 350,
      },
      {
        key: 'choice',
        label: '服务插件',
        type: 'select',
        search: true,
        table: true,
        options,
        width: 400,
      },
      {
        key: 'status',
        label: '状态',
        type: 'select',
        search: true,
        options: [{ label: '草稿', value: 'draft' }],
      },
      { key: 'enabled', label: '是否启用', type: 'switch', search: true },
      {
        key: 'remote',
        label: '远程候选',
        type: 'select',
        search: true,
        remoteSearch: true,
        loadOptions: async (keyword: string) => {
          (window as any).remoteTerms.push(keyword);
          return options;
        },
      },
      { key: 'date', label: '业务日期', type: 'date', search: true },
      { key: 'count', label: '数量', type: 'number', search: true },
    ],
  };
  if (params.has('range')) {
    config.fields.push(
      { key: 'gteTime', label: '业务时间开始', type: 'datetime', search: true },
      { key: 'lteTime', label: '业务时间结束', type: 'datetime', search: true },
    );
    state.query.fields.push({
      key: 'gteTime',
      rangeStartPlaceholder: '选择起始日期',
      rangeEndPlaceholder: '选择截止日期',
    });
  }
  if (params.has('datetime')) {
    config.fields.push({
      key: 'occurredAt',
      label: '发生时间',
      type: 'datetime',
      table: true,
    });
  }
  if (params.has('textarea')) {
    config.fields.push({ key: 'notes', label: '备注', type: 'textarea' });
  }
  if (params.has('dynamic-placeholder')) {
    config.fields.find((field: any) => field.key === 'name').placeholder = (values: Record<string, unknown>) => values.name ? '动态提示变长后仍保持初始化宽度，不应引起表单跳动' : '短提示';
    delete state.query.fields.find((field: any) => field.key === 'name').placeholder;
    delete state.create.fields.find((field: any) => field.key === 'name').placeholder;
  }
  (window as any).remoteTerms = [];
  const page = ref<any>();
  const app = createApp({
    render: () =>
      h(ConfigProvider, { theme: antControlTheme(root, 14, false) }, () => [
        h('main', { style: 'padding:1rem; min-height:85vh;' }, [
          h(CrudPage as any, { config, ref: page }),
          h(
            Form,
            {
              layout: 'inline',
              style: 'margin-top:1rem',
              'data-test': 'all-choices',
            },
            () => [
              h(Form.Item, { label: '普通下拉' }, () =>
                h(Select, {
                  options,
                  style: 'width:12rem',
                  'aria-label': '普通下拉',
                }),
              ),
              h(Form.Item, { label: '自动完成' }, () =>
                h(AutoComplete, {
                  options,
                  style: 'width:12rem',
                  'aria-label': '自动完成',
                }),
              ),
              h(Form.Item, { label: '级联' }, () =>
                h(Cascader, {
                  options: [
                    { label: '系统', value: 'system', children: options },
                  ],
                  style: 'width:12rem',
                  'aria-label': '级联',
                }),
              ),
              h(Form.Item, { label: '树选择' }, () =>
                h(TreeSelect, {
                  treeData: options.map((item) => ({
                    ...item,
                    title: item.label,
                  })),
                  style: 'width:12rem',
                  'aria-label': '树选择',
                }),
              ),
            ],
          ),
        ]),
      ]),
  });
  installFormControlPresentation(app);
  app
    .provide('levin:single-page', ref(false))
    .use(pinia)
    .use(router)
    .mount('#app');
  void nextTick(() => {
    page.value.$.setupState.previewPageDisplay(state);
  });
}
