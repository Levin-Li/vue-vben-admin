import './adaptive-setup';

import { createApp } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { updatePreferences } from '@vben-core/foundation/preferences';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import App from '../../../../../packages/business/admin-framework/src/framework-commons/app/app.vue';
import Controls from './ant-controls.vue';

const pinia = createPinia();
setActivePinia(pinia);
const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/', component: Controls }],
});
await router.push('/');
await router.isReady();
Object.assign(window, { updatePreferences });
createApp(App).use(pinia).use(router).mount('#app');
