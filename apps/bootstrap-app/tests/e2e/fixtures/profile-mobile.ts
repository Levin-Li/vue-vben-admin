import { createApp, h } from 'vue';
import { Modal } from 'ant-design-vue';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { useUserStore } from '@vben/runtime/stores';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import ProfileCenter from '../../../../../packages/business/admin-framework/src/framework-commons/app/views/_core/profile/index.vue';

const pinia = createPinia();
setActivePinia(pinia);
useUserStore().setUserInfo({
  id: 'profile-test',
  userId: 'profile-test',
  username: 'long-profile-account-for-mobile-test',
  realName: '移动端测试用户',
  loginName: 'long-profile-account-for-mobile-test',
  telephone: '13800000000',
  email: 'long-profile-account-for-mobile-test@example.test',
  roles: [],
} as any);
const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/', component: { render: () => null } }],
});
await router.push('/');
await router.isReady();
createApp({
  render: () =>
    h(
      Modal,
      {
        open: true,
        width: 960,
        footer: null,
        title: '个人中心',
        maskClosable: false,
      },
      {
        default: () =>
          h(ProfileCenter, { class: 'max-h-[72vh] overflow-y-auto' }),
      },
    ),
})
  .use(pinia)
  .use(router)
  .mount('#app');
