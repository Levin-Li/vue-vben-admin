import './adaptive-setup';

import { createApp } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { updatePreferences } from '@vben-core/foundation/preferences';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import App from '../../../../../packages/business/admin-framework/src/framework-commons/app/app.vue';
import Controls from './vendor-runtime.vue';
import { initTippy } from '../../../../../packages/effects/common-ui/src/components/tippy';

const pinia = createPinia();
setActivePinia(pinia);
const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/', component: Controls }],
});
await router.push('/');
await router.isReady();
Object.assign(window, { updatePreferences });
const app = createApp(App).use(pinia).use(router);
initTippy(app);
app.mount('#app');
