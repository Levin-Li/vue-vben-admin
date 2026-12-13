export interface OrgTreeNode {
  children?: OrgTreeNode[];
  id: string;
  name?: string;
  title?: string;
}

export interface RbacDataAttrGroup {
  attributes: string[];
  entityName?: string;
  entityScope?: boolean;
  legacyPermissionExpr?: string;
  name: string;
  permissionExpr: string;
  remark?: string;
  scopeKey?: string;
  sourceKey?: string;
}

/** 后端提供的受控枚举或字典值候选；新授权使用来源类型与稳定来源键。 */
export interface DataAttrValuePermission {
  attribute: string;
  entityClass: string;
  entityName?: string;
  name: string;
  remark?: string;
  sourceKey?: string;
  sourceKind?: 'dict' | 'enum';
  values: { label: string; name: string; permissionExpr: string }[];
}

export interface RbacActionNode {
  action?: string;
  attrGroups?: RbacDataAttrGroup[];
  id?: null | string;
  label?: null | string;
  name?: null | string;
  permissionExpr: string;
}

export interface RbacResourceNode {
  actionList?: RbacActionNode[];
  domain?: string;
  id?: null | string;
  name?: null | string;
  type?: string;
}

export interface RbacTypeNode {
  id: string;
  name?: string;
  resList?: RbacResourceNode[];
}

export interface RbacModuleNode {
  id: string;
  name?: string;
  typeList?: RbacTypeNode[];
}

export enum PermissionTreeNodeType {
  Action = 'Action',
  Group = 'Group',
  Menu = 'Menu',
  Module = 'Module',
  Permission = 'Permission',
  Resource = 'Resource',
  ResourceType = 'ResourceType',
}

export interface PermissionTreeNode {
  attrGroups?: RbacDataAttrGroup[];
  children?: PermissionTreeNode[];
  dataAttrs?: DataAttrValuePermission[];
  id: string;
  label?: null | string;
  name: string;
  nodeType: `${PermissionTreeNodeType}`;
  permissionExpr?: null | string;
  remark?: null | string;
  resourcePermissions?: PermissionTreeNode[];
  wildcardOperation?: string;
}

export interface RbacMenuNode {
  children?: null | RbacMenuNode[];
  id?: string;
  label?: null | string;
  moduleId?: null | string;
  name?: null | string;
  opButtonList?: null | RbacMenuOpButton[];
  orderCode?: null | number;
  parentId?: null | string;
  path?: null | string;
}

export interface RbacMenuOpButton {
  disabled?: boolean;
  label?: null | string;
  name?: null | string;
  opName?: null | string;
  remark?: null | string;
  requireAuthorizations?: null | string[];
}

export type DataPermissionSubjectType = 'role' | 'user';

export type DataPermissionScopeField =
  | 'deniedDomainScopeList'
  | 'deniedOrgScopeList'
  | 'deniedTenantScopeList'
  | 'domainScopeList'
  | 'orgScopeList'
  | 'tenantScopeList';

export interface DataPermissionLoadedTarget {
  canInherit: boolean;
  detail: Record<string, any>;
  inheritedScopes?: Partial<Record<DataPermissionScopeField, string[]>>;
  label: string;
}

export type DataPermissionLoadTarget =
  () => Promise<DataPermissionLoadedTarget>;
export type DataPermissionSaveTarget = (
  changes: Record<string, any>,
) => Promise<Record<string, any>>;

export interface DataPermissionPreviewPayload {
  canInherit?: boolean;
  detail: Record<string, any>;
  domainOptions?: Array<{ label: string; value: string }>;
  tenantOptions?: Array<{ label: string; value: string }>;
  expressionTypes?: string[];
  modules?: RbacModuleNode[];
  orgTree: OrgTreeNode[];
}
