import './adaptive-setup';

import { createApp } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { setupI18n } from '@vben/runtime/locales';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import App from '../../../../../packages/business/admin-framework/src/framework-commons/app/app.vue';
import Controls from './preferences-rem.vue';

const pinia = createPinia();
setActivePinia(pinia);
const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/', component: Controls }],
});
await router.push('/');
await router.isReady();
const app = createApp(App).use(pinia).use(router);
await setupI18n(app);
app.mount('#app');
