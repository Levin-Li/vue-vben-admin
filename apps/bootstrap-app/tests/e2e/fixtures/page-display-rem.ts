import { updatePreferences } from '@vben-core/foundation/preferences';
import { createApp, h, nextTick, ref, shallowRef } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import {
  useAccessStore,
  useTabbarStore,
  useUserStore,
} from '@vben/runtime/stores';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import { setAdminFrameworkRuntime } from '../../../../../packages/business/admin-framework/src/framework-commons/runtime';
import CrudPage from '../../../../../packages/business/admin-framework/src/framework-commons/shared/dynamic-crud-page.vue';
import InterfaceScaleControl from '../../../../../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';
import LayoutContent from '../../../../../packages/@core/ui/src/vendor/layout/components/layout-content.vue';

const pinia = createPinia();
setActivePinia(pinia);
useUserStore().setUserInfo({
  id: 'crud-height',
  superAdmin: true,
  isSuperAdmin: true,
  roles: [],
} as any);
useAccessStore().setAccessCodes([]);
const noSettings = async () => null as any;
setAdminFrameworkRuntime({
  requestClient: {
    get: async <T>(url: string) =>
      (url.includes('/Role/listUserRoleCode')
        ? [{ label: '平台超管', value: 'R_PLATFORM_SA' }]
        : null) as T,
    post: noSettings,
    put: noSettings,
    delete: noSettings,
    request: noSettings,
  },
});
const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/', component: { render: () => null } }],
});
await router.push('/');
await router.isReady();
const params = new URLSearchParams(location.search);
const fit = params.has('fit');
const sizes: number[] = [];
const mounted = ref(true);
const page = ref();
const tabs = useTabbarStore();
function openPage() {
  tabs.addTab(router.currentRoute.value);
  mounted.value = true;
}
if (fit) {
  openPage();
  Object.assign(window, {
    paginationDemo: {
      sizes,
      refresh: () => page.value.reload(),
      hide: (close: boolean) => {
        mounted.value = false;
        if (close) tabs.tabs = [];
      },
      open: openPage,
    },
  });
}
const records = Array.from(
  { length: fit ? Number(params.get('fit')) : 25 },
  (_, i) => ({
    id: String(i + 1),
    name: `记录 ${i + 1}`,
    districtCode: '640323',
    longText: '这是一段超过四行的演示说明。'.repeat(12),
    detail: `详细内容 ${i + 1}`,
    owner: `负责人 ${i + 1}`,
  }),
);
const longForm = location.search.includes('long');
let layoutPolicyReady = false;
const config = {
  apiBase: '/Fixture',
  paginationMode: params.has('cursor') ? 'cursor' : undefined,
  defaultQuery: params.has('size')
    ? { pageSize: Number(params.get('size')) }
    : undefined,
  title: '页面展示设置测试',
  pageDisplaySettingCode: 'fixture',
  allowCreate: true,
  allowEdit: longForm,
  allowDelete: false,
  allowRetrieve: true,
  allowExport: false,
  apiService: {
    update: async () => true,
    retrieve: async () => ({
      ...records[0],
      ...Object.fromEntries(
        Array.from({ length: 30 }, (_, i) => ['extra' + i, '示例值' + i]),
      ),
    }),
    create: async () => '1',
    list: async ({ pageIndex = 1, pageSize = 10, cursor, size }: any) => {
      if (params.has('cursor')) pageSize = size;
      if (params.has('layoutPolicy') && !layoutPolicyReady)
        throw new Error('未等待新字段策略');
      sizes.push(pageSize);
      const changes = Number(params.get('policyChanges'));
      if (sizes.length <= changes) {
        await replaceConfig();
        return { items: [{ id: 'old', name: '过期响应' }], totals: 1 };
      }
      if (params.has('holdRefresh') && sizes.length === 2) {
        await new Promise<void>((resolve) =>
          Object.assign(window, { returnFirstPage: resolve }),
        );
        throw new Error('刷新失败，请重试');
      }
      if (params.has('delay') && sizes.length === 1) {
        await new Promise<void>((resolve) =>
          Object.assign(window, { returnFirstPage: resolve }),
        );
      }
      if (params.has('cursor')) {
        const start = Number(cursor ?? 0);
        const end = start + pageSize;
        return {
          items: records.slice(start, end),
          hasMore: end < records.length,
          nextCursor: end < records.length ? String(end) : undefined,
        };
      }
      return {
        items: records.slice((pageIndex - 1) * pageSize, pageIndex * pageSize),
        totals: records.length,
      };
    },
  },
  fields: [
    ...(location.search.includes('wrapLines')
      ? [
          {
            key: 'districtCode',
            label: '区域编码',
            type: 'area-cascader',
            table: true,
            width: 120,
          },
          {
            key: 'longText',
            label: '长文本',
            type: 'textarea',
            table: true,
            width: 120,
          },
        ]
      : []),
    ...(location.search.includes('tenantRoles')
      ? [
          {
            key: 'tenantId',
            label: '归属租户',
            visibleForPlatformUser: true,
            search: true,
            detail: true,
          },
          {
            key: '__tenant',
            visibleForPlatformUser: true,
            label: '归属租户',
            table: true,
            form: false,
            detail: false,
          },
        ]
      : []),
    {
      key: 'name',
      label: '名称',
      table: true,
      create: true,
      detail: true,
      edit: true,
      width: 400,
      fixed: 'left',
    },
    { key: 'detail', label: '内容', table: true, width: 1500 },
    { key: 'owner', label: '负责人', table: true, width: 400, fixed: 'right' },
    ...Array.from({ length: longForm ? 30 : 8 }, (_, i) => ({
      key: 'extra' + i,
      label: '附加列' + i,
      table: i < 8,
      create: true,
      edit: true,
      detail: true,
      width: 320,
    })),
  ],
};
const currentConfig = shallowRef(config);
async function replaceConfig() {
  currentConfig.value = { ...config };
  await nextTick();
}
if (params.has('layoutPolicy')) {
  // 模拟首屏布局等待期间字典到达，配置被替换且新策略异步返回。
  window.addEventListener(
    'fixture-layout',
    () => {
      Object.assign(config, {
        dataAttrPolicyProvider: async () => {
          await new Promise<void>((resolve) => setTimeout(resolve, 500));
          layoutPolicyReady = true;
          return {
            id: 'fixture',
            operation: '',
            restricted: false,
            nodes: {},
            methods: [],
            pathPatterns: [],
            groups: [],
            requestRoots: [],
            viewRoots: { request: [], response: [] },
          };
        },
      });
      void replaceConfig();
    },
    { once: true },
  );
}
createApp({
  render: () =>
    h('div', { class: 'fixture' }, [
      h('header', [
        ...[14, 16, 18, 20].map((size) =>
          h(
            'button',
            { onClick: () => updatePreferences({ theme: { fontSize: size } }) },
            '基础字号' + size,
          ),
        ),
        h(InterfaceScaleControl, { userId: 'crud-height' }),
      ]),
      h('div', { class: 'fixture-main' }, [
        h(
          LayoutContent as any,
          {
            contentCompact: 'wide',
            contentCompactWidth: 1200,
            padding: 0,
            marginTop: 0,
            marginBottom: 0,
            marginLeft: 0,
            marginRight: 0,
          },
          {
            default: () =>
              mounted.value
                ? h(CrudPage as any, { config: currentConfig.value, ref: page })
                : null,
          },
        ),
      ]),
    ]),
})
  .use(pinia)
  .use(router)
  .mount('#app');
