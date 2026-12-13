import { onScopeDispose, ref, watchEffect } from 'vue';
import { isDataAttrPolicyReady, subscribeDataAttrPolicyInvalidation } from '@levin/admin-framework/framework-commons/data-attr-policy';
import { usePermission } from '@levin/admin-framework/framework-commons/permission';

const rules = {
  resources: { read: 'retrieve', write: 'update', fields: ['permissionList'] },
  roles: { read: 'list', write: 'assignRoles', fields: ['roleList'] },
  scope: {
    read: 'retrieve', write: 'update',
    fields: ['tenantScopeList', 'deniedTenantScopeList', 'orgScopeList',
      'deniedOrgScopeList', 'domainScopeList', 'deniedDomainScopeList'],
  },
} as const;
type Kind = keyof typeof rules;
type FieldChecks = { canReadField(path: string): boolean; canWriteField(path: string): boolean };
type Checks = {
  canCall(service: object, method: string): boolean;
  forMethod(service: object, method: string): Promise<FieldChecks>;
};

/** 只做页面预检。打开与提交均重新执行，禁止将缺失的原授权直接解释为空列表。 */
export function createAssignmentAccess(permission: Checks, service: object) {
  function canOpen(kind: Kind) {
    const {read, write} = rules[kind];
    return permission.canCall(service, read) && permission.canCall(service, write);
  }
  async function require(kind: Kind) {
    if (!canOpen(kind)) throw new Error('缺少查询或分配权限');
    const {read, write, fields} = rules[kind];
    const [source, target] = await Promise.all([
      permission.forMethod(service, read), permission.forMethod(service, write),
    ]);
    if (!canOpen(kind) || !fields.every(field => source.canReadField(field) && target.canWriteField(field)))
      throw new Error('当前账号不能完整读取或写入该授权，请检查字段权限');
  }
  return {canOpen, require};
}

// 每个页面只准备一次所需的本地字段分片。切换身份和刷新期间先隐藏，再按新快照计算。
export function useAssignmentAccess(service: { buildRequestPath(path: string): string }, kinds: Kind[]) {
  const permission = usePermission();
  const guard = createAssignmentAccess({
    canCall: permission.canCall,
    forMethod: (api, method) => permission.forMethod(api, method, {
      method: method === 'list' || method === 'retrieve' ? 'GET' : 'PUT',
      path: service.buildRequestPath(method),
    }),
  }, service);
  const revision = ref(0);
  const ready = ref<Kind[]>([]);
  onScopeDispose(subscribeDataAttrPolicyInvalidation(() => {
    ready.value = [];
    revision.value++;
  }));
  watchEffect(onCleanup => {
    const epoch = revision.value;
    ready.value = [];
    let active = true;
    onCleanup(() => { active = false; });
    if (!isDataAttrPolicyReady()) return;
    for (const kind of kinds.filter(guard.canOpen)) {
      void guard.require(kind).then(() => {
        if (active && epoch === revision.value) ready.value.push(kind);
      }).catch(() => { /* 未获许可或未声明字段时不展示入口。 */ });
    }
  });
  return {
    canOpen: (kind: Kind) => ready.value.includes(kind) && guard.canOpen(kind),
    require: guard.require,
  };
}
