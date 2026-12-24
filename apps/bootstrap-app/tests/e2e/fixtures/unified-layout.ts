import { computed, createApp, h, ref } from 'vue';
import { ConfigProvider, Drawer, Button } from 'ant-design-vue';
import {
  preferences,
  preferencesManager,
  updatePreferences,
} from '@vben-core/foundation/preferences';
import { antControlTheme } from '../../../../../packages/business/admin-framework/src/framework-commons/shared/ant-control-theme';
import { resolveDetailDrawerLayout } from '../../../../../packages/business/admin-framework/src/framework-commons/shared/crud-form-layout';
import { detailDrawerData } from '../../../../../packages/business/admin-framework/src/framework-commons/shared/detail-display';
import DetailPanel from '../../../../../packages/business/admin-framework/src/framework-commons/shared/detail-display-panel.vue';
import Navigation from '../../../../../packages/effects/layouts/src/widgets/preferences/blocks/theme/navigation-visual-style.vue';
import Surface from '../../../../../packages/effects/layouts/src/widgets/preferences/blocks/theme/surface-gradient.vue';
import type { DetailDisplayEntry } from '../../../../../packages/business/admin-framework/src/framework-commons/shared/detail-display';
import type { GradientTarget } from '@vben-core/foundation/preferences';
import type { Pinia } from 'pinia';
import type { Router } from 'vue-router';

export function mountUnifiedLayout(pinia: Pinia, router: Router) {
  if (location.hostname !== '127.0.0.1') throw Error('Local fixture only');
  preferencesManager.resetPreferences();
  updatePreferences({ navigation: { gradientEnabled: true } });
  const open = ref(false),
    count = ref(8);
  const entries = computed<DetailDisplayEntry[]>(() =>
    Array.from({ length: count.value }, (_, i) => ({
      key: 'field' + i,
      label: '字段 ' + (i + 1),
      kind: 'scalar',
      value: '示例内容 ' + (i + 1),
      field: { key: 'field' + i, label: '字段 ' + (i + 1), type: 'text' },
    })),
  );
  const layout = computed(() =>
    resolveDetailDrawerLayout({
      ...detailDrawerData(entries.value, false),
      actionCount: 0,
      rootSize: 16,
      viewportWidth: innerWidth,
      viewportHeight: innerHeight,
    }),
  );
  createApp({
    setup: () => () =>
      h(ConfigProvider, { theme: antControlTheme(16, 14, false) }, () => [
        h('h2', '公共布局组件验收'),
        h('div', { 'data-test': 'detail-controls' }, [
          ...[8, 20, 45].map((n) =>
            h(
              Button,
              {
                onClick: () => {
                  count.value = n;
                  open.value = true;
                },
              },
              () => n + ' 个字段',
            ),
          ),
          h(
            'span',
            { 'data-test': 'detail-plan' },
            JSON.stringify(layout.value),
          ),
        ]),
        h(
          Drawer,
          {
            open: open.value,
            'onUpdate:open': (v: boolean) => (open.value = v),
            width: layout.value.width,
            title: '详情布局验收',
            placement: 'right',
          },
          () =>
            h(DetailPanel, {
              entries: entries.value,
              drawerColumns: layout.value.columns,
            }),
        ),
        h(Navigation, {
          disabled: preferences.theme.mode === 'dark',
          ...Object.fromEntries(
            Object.entries(preferences.navigation)
              .filter(([k]) => k.startsWith('gradient'))
              .flatMap(([k, v]) => {
                const model = 'navigation' + k[0]!.toUpperCase() + k.slice(1);
                return [
                  [model, v],
                  [
                    'onUpdate:' + model,
                    (next: unknown) =>
                      updatePreferences({ navigation: { [k]: next } as any }),
                  ],
                ];
              }),
          ),
        }),
        h(
          'div',
          { 'data-test': 'regions' },
          (['sidebar', 'header', 'tabbarBackground'] as GradientTarget[]).map(
            (target) =>
              h(
                Surface,
                {
                  target,
                  label: target,
                  color: '#ffffff',
                  disabled: preferences.theme.mode === 'dark',
                },
                () => h('span', target),
              ),
          ),
        ),
        h(
          'div',
          {
            class: 'galaxy-layout',
            style: {
              display: 'flex',
              gap: '16px',
              padding: '16px',
            },
          },
          [
            h(
              'aside',
              {
                class: 'layout-sidebar',
                style: { width: '180px', height: '100px' },
              },
              '侧栏示例',
            ),
            h(
              'header',
              {
                class: 'bg-header',
                style: { width: '180px', height: '100px' },
              },
              '顶栏示例',
            ),
            h(
              'div',
              {
                class: 'layout-tabbar',
                style: { width: '180px', height: '100px' },
              },
              '标签栏示例',
            ),
          ],
        ),
        h(
          Button,
          {
            onClick: () =>
              updatePreferences({
                theme: {
                  mode: preferences.theme.mode === 'dark' ? 'light' : 'dark',
                },
              }),
          },
          () => (preferences.theme.mode === 'dark' ? '切回浅色' : '切到深色'),
        ),
      ]),
  })
    .use(pinia)
    .use(router)
    .mount('#app');
}
