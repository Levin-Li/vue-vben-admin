import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';

import { computed, ref } from 'vue';

// 与后端普通资料边界对应；新增字段须同时核对后端白名单，不按名称推断授权。
export const userAuthorizationFields = new Set([
  'type',
  'level',
  'category',
  'lastLoginTime',
  'loginFailedCount',
  'lockExpiredTime',
  'expiredTime',
  'state',
  'jobPostCode',
  'registerSource',
  'registerIp',
  'domainList',
  'roleList',
  'confidentialLevel',
  'confidentialDataAccessLevel',
  'tenantScopeList',
  'deniedTenantScopeList',
  'domainScopeList',
  'deniedDomainScopeList',
  'orgScopeList',
  'deniedOrgScopeList',
  'mfaSecretKey',
  'wxOpenId',
  'aliOpenId',
  'exInfo',
  'transientExInfo',
  'enable',
  'editable',
  'orgId',
  'domainId',
]);
export const roleAuthorizationFields = new Set([
  'expiredTime',
  'type',
  'exclusiveRoleList',
  'coexistRoleList',
  'assignPreCondition',
  'confidentialLevel',
  'confidentialDataAccessLevel',
  'tenantScopeList',
  'deniedTenantScopeList',
  'domainScopeList',
  'deniedDomainScopeList',
  'orgScopeList',
  'deniedOrgScopeList',
  'permissionList',
  'exInfo',
  'enable',
  'editable',
  'domainId',
]);
const readOnlyReason =
  '当前权限未完整覆盖目标授权，只能修改普通资料；权限相关字段只读';
type ProfileService = {
  canEditAuthorization(params: { id: unknown }): Promise<unknown>;
  retrieve(params: { id: unknown }): Promise<any>;
};

/** 编辑前重新读取目标；初始及异常状态保持只读，最终保存由后端独立比较。 */
export function useProfileAuthorizationEdit(
  service: ProfileService,
  fields: Set<string>,
) {
  const authorizationAllowed = ref(false);
  let generation = 0;
  async function loadEditRecord(record: Record<string, any>) {
    const current = ++generation;
    authorizationAllowed.value = false;
    const [detail, allowed] = await Promise.all([
      service.retrieve({ id: record.id }),
      service.canEditAuthorization({ id: record.id }),
    ]);
    if (
      current !== generation ||
      !detail ||
      String(detail.id) !== String(record.id)
    )
      throw new Error('编辑目标已变化，请重新打开');
    authorizationAllowed.value = allowed === true;
    return detail;
  }
  function decorate(config: CrudPageConfig): CrudPageConfig {
    return {
      ...config,
      loadEditRecord,
      fields: config.fields.map((field) =>
        fields.has(field.key) && !authorizationAllowed.value
          ? {
              ...field,
              disabledOnEdit: true,
              omitOnEdit: true,
              help: readOnlyReason,
            }
          : field,
      ),
    };
  }
  return {
    authorizationAllowed: computed(() => authorizationAllowed.value),
    decorate,
    loadEditRecord,
  };
}
