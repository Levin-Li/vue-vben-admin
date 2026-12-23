import type { AgentSkill } from '@levin/admin-framework';
import type { Router } from 'vue-router';

import { helpSkills } from './agent-help-skills';
import { adminAgentSkills } from './agent-admin-skills';
import { agentApiCatalogSkill } from './agent-api-catalog-skill';
import { contentAgentSkills } from './agent-content-skills';
import { customerAgentSkills } from './agent-customer-skills';
import { financeAgentSkills } from './agent-finance-skills';
import { generatedBusinessSkills } from './agent-generated-business-skills';
import { messageAgentSkills } from './agent-message-skills';
import { authorizationSkills } from './agent-authorization-skills';
import { configurationSkills } from './agent-configuration-skills';
import { pluginSkills } from './agent-plugin-skills';
import { reportSkills } from './agent-report-skills';
import { oakBaseAgentSkills } from './agent-skills';
import { workflowDesignSkills } from './agent-workflow-design';
import { workflowPluginSkills } from './agent-workflow-plugin-skills';
import { workflowAgentSkills } from './agent-workflow-skills';

// 模块启动和覆盖检查共用同一份技能清单，避免新增业务仅在测试目录可见。
export function oakBusinessSkills(
  router: Pick<Router, 'push' | 'resolve' | 'currentRoute'>,
): AgentSkill[] {
  return [
    ...helpSkills,
    ...authorizationSkills,
    ...oakBaseAgentSkills,
    ...reportSkills(async (path) => router.push(path)),
    ...customerAgentSkills,
    ...financeAgentSkills,
    ...contentAgentSkills,
    ...workflowAgentSkills,
    ...workflowDesignSkills,
    ...workflowPluginSkills,
    ...messageAgentSkills,
    ...adminAgentSkills,
    ...configurationSkills,
    ...pluginSkills(async (path) => {
      const target = router.resolve(path);
      await router.push(path);
      const current = router.currentRoute.value;
      return current.fullPath === target.fullPath && current.matched.length > 0;
    }),
    agentApiCatalogSkill,
    ...generatedBusinessSkills,
  ];
}
