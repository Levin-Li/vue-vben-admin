import { createApp, h, ref } from 'vue';
import { Button, ConfigProvider } from 'ant-design-vue';
import type { Pinia } from 'pinia';
import type { Router } from 'vue-router';
import type {
  CrudFieldConfig,
  CrudPageDisplayConfig,
} from '../../../../../packages/business/admin-framework/src/framework-commons/shared/types';
import CrudPage from '../../../../../packages/business/admin-framework/src/framework-commons/shared/dynamic-crud-page.vue';
import Settings from '../../../../../packages/business/admin-framework/src/framework-commons/shared/page-display-settings-drawer-v2.vue';
import { antControlTheme } from '../../../../../packages/business/admin-framework/src/framework-commons/shared/ant-control-theme';

// 本机真实组件夹具，保存仅显示模拟载荷，不写业务数据。
export function mountRequiredSubmit(pinia: Pinia, router: Router) {
  const rootSize = Number(new URLSearchParams(location.search).get('font')) || 16;
  document.documentElement.style.fontSize = rootSize + 'px';
  const fields: CrudFieldConfig[] = [
    { key: 'name', label: '名称', required: true, table: true },
    {
      key: 'count',
      label: '数量',
      type: 'number',
      required: true,
      table: true,
      validator: (value) => (value < 0 ? '数量不能小于零' : undefined),
    },
    {
      key: 'enabled',
      label: '启用',
      type: 'switch',
      valueType: 'boolean',
      required: true,
    },
    { key: 'note', label: '备注', type: 'text' },
  ];
  const settings = ref(false),
    page = ref<any>(),
    payload = ref('尚未提交');
  const config = ref<CrudPageDisplayConfig>({ version: 1 });
  const record = {
    id: '1',
    name: '已有名称',
    count: 9,
    enabled: true,
    note: '已有备注',
  };
  const apiService = {
    list: async () => ({ items: [record], total: 1 }),
    create: async (value: unknown) => {
      payload.value = JSON.stringify(value);
      return 'new';
    },
    update: async (value: unknown) => {
      payload.value = JSON.stringify(value);
      return 1;
    },
  };
  function apply(value: CrudPageDisplayConfig) {
    config.value = value;
    settings.value = false;
    page.value?.$?.setupState.previewPageDisplay(value);
  }
  createApp({
    setup: () => () =>
      h(ConfigProvider, { theme: antControlTheme(rootSize, 14, false) }, () => [
        h('h2', '接口必填与字段强制更新验收（本地模拟数据）'),
        h(
          Button,
          { onClick: () => (settings.value = true) },
          () => '打开验收设置',
        ),
        h(Button, { onClick: () => page.value.openCreate() }, () => '验收新增'),
        h(
          Button,
          { onClick: () => page.value.$.setupState.handleEdit(record) },
          () => '验收编辑',
        ),
        h('pre', { 'data-test': 'submitted-payload' }, payload.value),
        h(CrudPage, {
          ref: page,
          config: {
            title: '本地验收',
            apiBase: '/RequiredSubmitFixture',
            fields,
            apiService,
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
            autoQuickFill: false,
            defaultQueryAutoSearch: false,
          },
        }),
        h(Settings, {
          open: settings.value,
          code: '/RequiredSubmitFixture',
          fields,
          detailFields: fields,
          modelValue: config.value,
          onPreview: apply,
          onSave: (value: { config: CrudPageDisplayConfig }) =>
            apply(value.config),
          'onUpdate:open': (value: boolean) => (settings.value = value),
        }),
      ]),
  })
    .use(pinia)
    .use(router)
    .mount('#app');
}
