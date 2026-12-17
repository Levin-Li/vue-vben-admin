import { configureAdminApplication } from '../../../../../packages/business/admin-framework/src/framework-commons/app/options';
const placeholder = async () => ({ default: { render: () => null } });
configureAdminApplication({
  pageOverrides: {
    '/system/com_levin_oak_base/my-messages/index.vue': placeholder,
    '/system/com_levin_oak_base/data-permission-preview/index.vue': placeholder,
  },
  modules: [
    {
      name: 'fixture',
      title: '示例业务',
      backendRouteMappings: [
        {
          path: '/example',
          title: '示例管理',
          description: '测试菜单',
          icon: 'lucide:table',
          resource: 'fixture',
          viewPath: '/example/index.vue',
          sourceFilePath: 'src/example/index.vue',
        },
      ],
    },
  ],
});
