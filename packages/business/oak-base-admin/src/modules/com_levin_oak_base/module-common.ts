import type { AdminFrontendModule } from '@levin/admin-framework';

import type { RouteRecordRaw } from 'vue-router';

import type { CreateOakBaseAdminCrudRoutesOptions } from './admin-crud';

import { defineAsyncComponent } from 'vue';

import {
  addLayoutHeaderExtensionAreaItem,
  addUserDropdownMenuItem,
  registerAdminAgentModelTransport,
  registerAdminAgentSkills,
} from '@levin/admin-framework';
import { registerCrudHelpAction } from '@levin/admin-framework/framework-commons/shared/crud-help-action';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { registerProfileArrangements } from '@levin/admin-framework/framework-commons/shared/profile-arrangements';

import { packageVersion } from '../../../package-version.mjs';
import { createOakBaseAdminCrudRoutes } from './admin-crud';
import { adminAgentSkills } from './agent-admin-skills';
import { agentApiCatalogSkill } from './agent-api-catalog-skill';
import { contentAgentSkills } from './agent-content-skills';
import { customerAgentSkills } from './agent-customer-skills';
import { financeAgentSkills } from './agent-finance-skills';
import { generatedBusinessSkills } from './agent-generated-business-skills';
import { messageAgentSkills } from './agent-message-skills';
import { authorizationSkills } from './agent-authorization-skills';
import { reportSkills } from './agent-report-skills';
import { oakBaseAgentSkills } from './agent-skills';
import { workflowAgentSkills } from './agent-workflow-skills';
import { OAK_BASE_API_MODULE, OAK_BASE_MODULE_NAME } from './api-module';
import { oakBrowserAgentTransport } from './api/ai-browser-agent-service';
import { registerOakSessionDirectories } from './api/session-directories';
import { ticketService } from './api/ticket-service';
import { oakBaseAdminBackendRouteMappings } from './backend-route-mappings';
import GlobalPlatformDomainSelector from './global-platform-domain-selector.vue';
import { oakBaseAdminLocales } from './locales';
import { oakBaseAdminPageMap } from './page-map';
import { oakBaseQueryConfigLoaders } from './query-config-loaders';
import {
  aclTestRoute,
  helpCenterRoute,
  namedScopeVariableAcceptanceRoute,
  oakBaseAdminHomeRoute,
  oakBaseAdminRoutes,
} from './routes';
import { captureVisiblePage } from './views/ticket-workbench/capture-page';
import { ticketHelpContext } from './views/ticket-workbench/help-context';

export interface CreateOakBaseAdminModuleOptions {
  crud?: CreateOakBaseAdminCrudRoutesOptions | false;
}

export function createOakBaseAdminModuleWithContract(
  options: CreateOakBaseAdminModuleOptions,
  registerContract: () => void,
): AdminFrontendModule {
  const routes =
    options.crud === false
      ? oakBaseAdminRoutes
      : withOakBaseAdminHomeRoute(
          createOakBaseAdminCrudRoutes(options.crud || {}),
        );

  return {
    apiModuleBase: OAK_BASE_API_MODULE,
    backendRouteMappings: oakBaseAdminBackendRouteMappings,
    locales: oakBaseAdminLocales,
    name: OAK_BASE_MODULE_NAME,
    order: 100,
    packageInfo: packageVersion,
    pageMap: oakBaseAdminPageMap,
    queryConfigLoaders: oakBaseQueryConfigLoaders,
    routes,
    setup: (context) => {
      registerProfileArrangements(
        defineAsyncComponent(
          () => import('./views/user/approval-arrangements.vue'),
        ),
      );
      // 标准 CRUD 的帮助动作由业务模块注册，框架不依赖工单实现。
      let captureInFlight = false;
      registerCrudHelpAction({
        permissions: buildApiMethodPermissions(ticketService, 'createInternal'),
        open: async (source) => {
          if (captureInFlight) return;
          captureInFlight = true;
          let screenshotBase64: string | undefined;
          let captureError: string | undefined;
          try {
            try {
              screenshotBase64 = await captureVisiblePage();
            } catch {
              captureError = '自动截图失败，可点击加号手动上传图片。';
            }
            ticketHelpContext.value = {
              ...source,
              screenshotBase64,
              captureError,
            };
            await context.router.push('/clob/V1/MyTickets?create=1');
          } finally {
            captureInFlight = false;
          }
        },
      });
      // 字段结构在开发阶段确定，页面与子组件共同消费本地契约。
      registerContract();
      // 会话统一加载目录，业务页面只消费内存结果。
      registerOakSessionDirectories();
      // 仅将本模块审核过的业务接口登记为 Agent 技能。
      registerAdminAgentSkills(OAK_BASE_MODULE_NAME, [
        ...authorizationSkills,
        ...oakBaseAgentSkills,
        ...reportSkills(async path => context.router.push(path)),
        ...customerAgentSkills,
        ...financeAgentSkills,
        ...contentAgentSkills,
        ...workflowAgentSkills,
        ...messageAgentSkills,
        ...adminAgentSkills,
        agentApiCatalogSkill,
        ...generatedBusinessSkills,
      ]);
      // 网页 Agent 读取独立网页配置后，由浏览器直接请求模型端点。
      registerAdminAgentModelTransport(oakBrowserAgentTransport);
      // 模块初始化不处于 Vue 组件生命周期，使用应用级注册避免错误绑定自动卸载钩子。
      addLayoutHeaderExtensionAreaItem('center', {
        component: GlobalPlatformDomainSelector,
        id: 'global-platform-domain-selector',
        order: 30,
      });
      // 文档中心与个人设置同处用户下拉菜单，点击后保留当前单页应用会话。
      addUserDropdownMenuItem({
        handler: async () => {
          await context.router.push('/clob/V1/HelpCenter');
        },
        icon: 'lucide:book-open',
        id: 'help-center',
        order: 110,
        text: '文档中心',
      });
    },
    title: '基础模块',
    version: packageVersion.version,
  };
}

function withOakBaseAdminHomeRoute(routes: RouteRecordRaw[]) {
  return routes.map((route, index) =>
    index === 0
      ? {
          ...route,
          children: [
            oakBaseAdminHomeRoute,
            ...(route.children || []).map((child) => {
              if (child.meta?.title === '开发&工具') {
                return {
                  ...child,
                  children: [
                    ...(child.children || []),
                    aclTestRoute,
                    namedScopeVariableAcceptanceRoute,
                  ],
                };
              }
              if (child.meta?.title === '个人&中心') {
                return {
                  ...child,
                  children: [...(child.children || []), helpCenterRoute],
                };
              }
              return child;
            }),
          ],
        }
      : route,
  );
}
