import type { ReportTextContext } from '../../api/report-definition-management-service';

/** 仅包含服务端显式允许的当前主体信息，不接受任意用户属性路径。 */
export const reportTextContextOptions: ReadonlyArray<{ label: string; value: ReportTextContext }> = [
  { label: '当前登录用户', value: 'CURRENT_USER_ID' },
  { label: '当前用户名称', value: 'CURRENT_USER_NAME' },
  { label: '当前用户登录名', value: 'CURRENT_USER_LOGIN_NAME' },
  { label: '当前用户昵称', value: 'CURRENT_USER_NICKNAME' },
  { label: '当前用户邮箱', value: 'CURRENT_USER_EMAIL' },
  { label: '当前用户电话', value: 'CURRENT_USER_TELEPHONE' },
  { label: '当前租户', value: 'CURRENT_TENANT_ID' },
  { label: '当前组织名称', value: 'CURRENT_ORG_NAME' },
];
export function isReportTextContext(value: string): value is ReportTextContext {
  return reportTextContextOptions.some((item) => item.value === value);
}

// 离线示例及旧目录不提供变量说明，仍需明确区分所属组织和授权集合。
export function contextTitle(id:string,catalog:import('../../api/report-definition-management-service').ReportSourceCatalog) {
  const configured=catalog.filterVariables?.find(variable=>variable.id===id)?.title;
  if(configured)return configured;
  if(id==='CURRENT_ORG_ID')return '我的组织';
  if(id==='AUTHORIZED_ORG_IDS')return '我有权限的组织';
  return reportTextContextOptions.find(option=>option.value===id)?.label??'身份条件';
}
