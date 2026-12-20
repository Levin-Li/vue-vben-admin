import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';

// 路由仅用于定位，不携带表单内容，不从 URL 触发写入。
export function usePluginFocus(
  page: 'ServicePlugin' | 'ServicePluginSetting' | 'TenantPluginSetting',
) {
  const route = useRoute();
  const router = useRouter();
  const focus = computed(() => {
    if (route?.path !== '/clob/V1/' + page) return;
    const { aiPlugin, aiProvider } = route.query;
    if (typeof aiPlugin !== 'string' || !aiPlugin || aiPlugin.length > 256)
      return;
    if (page === 'ServicePlugin') return { id: aiPlugin, code: '' };
    if (
      typeof aiProvider === 'string' &&
      aiProvider &&
      aiProvider.length <= 128
    )
      return { id: aiPlugin, code: aiProvider };
  });
  function clearFocus() {
    const { aiPlugin: _plugin, aiProvider: _provider, ...query } = route.query;
    return router.replace({ path: route.path, query });
  }
  return { focus, clearFocus };
}
