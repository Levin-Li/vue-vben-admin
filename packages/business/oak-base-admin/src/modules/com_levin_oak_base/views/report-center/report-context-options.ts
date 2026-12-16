import type { ReportTextContext } from '../../api/report-definition-management-service';

/** 仅包含服务端显式允许的当前主体信息，不接受任意用户属性路径。 */
export const reportTextContextOptions: ReadonlyArray<{ label: string; value: ReportTextContext }> = [
  { label: '当前用户 ID', value: 'CURRENT_USER_ID' },
  { label: '当前用户名称', value: 'CURRENT_USER_NAME' },
  { label: '当前用户登录名', value: 'CURRENT_USER_LOGIN_NAME' },
  { label: '当前用户昵称', value: 'CURRENT_USER_NICKNAME' },
  { label: '当前用户邮箱', value: 'CURRENT_USER_EMAIL' },
  { label: '当前用户电话', value: 'CURRENT_USER_TELEPHONE' },
  { label: '当前租户 ID', value: 'CURRENT_TENANT_ID' },
  { label: '当前组织名称', value: 'CURRENT_ORG_NAME' },
];
export function isReportTextContext(value: string): value is ReportTextContext {
  return reportTextContextOptions.some((item) => item.value === value);
}
