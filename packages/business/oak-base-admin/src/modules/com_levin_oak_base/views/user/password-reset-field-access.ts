import {
  fieldAllowed,
  isDataAttrPolicyEnabled,
  loadDataAttrPolicy,
} from '@levin/admin-framework/framework-commons/data-attr-policy';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';

const credentialGroup = 'com.levin.oak.base.entities.User#用户登录凭据';

/** 字段契约启用时，仅接受明确包含密码字段组的真实重置接口策略。 */
export async function canInputResetPassword(service: {
  buildRequestPath(path: string): string;
}) {
  if (!isDataAttrPolicyEnabled()) return true;
  const [operation] = buildApiMethodPermissions(service, 'resetPassword');
  if (!operation) return false;
  const policy = await loadDataAttrPolicy(
    'PUT',
    service.buildRequestPath('resetPassword'),
  );
  if (policy.operation !== operation || !policy.restricted) return false;
  const declared = policy.viewRoots.request.some((id) =>
    policy.nodes[id]?.fields?.some(
      (field) =>
        field.name === 'newPassword' &&
        field.groupIds?.includes(credentialGroup),
    ),
  );
  return Boolean(declared && fieldAllowed(policy, 'input', 'newPassword'));
}
