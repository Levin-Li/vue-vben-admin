import { createApp, defineComponent, reactive } from 'vue/dist/vue.esm-bundler.js';
import layoutSource from '../../../../../packages/effects/layouts/src/basic/layout.vue?raw';
import { isSuperAdminUser } from '../../../../../packages/runtime/src/vendor/utils/user-identity';

const fixedEntry = layoutSource.match(/<template\s+v-if="\s*preferencesButtonPosition\.fixed[\s\S]*?<\/template>/)?.[0];
if (!fixedEntry) throw new Error('固定偏好设置入口不存在');

const state = reactive({
  preferencesButtonPosition: { fixed: true },
  userStore: { userInfo: { tenantAdmin: true, superAdmin: false } },
});
const fixture = defineComponent({
  components: { Preferences: { template: '<button>偏好设置</button>' } },
  setup: () => ({ ...state, isSuperAdminUser }),
  template: `<div>${fixedEntry}</div>`,
});
Object.assign(window, { preferenceAccessFixture: state });
createApp(fixture).mount('#app');
