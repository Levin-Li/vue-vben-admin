import type { CrudPageConfig } from '@levin/admin-framework/framework-commons/shared/types';

import { servicePluginService } from '../../api/service-plugin-service';
import { fixedCrudDataAttrTargets } from '../../api/standard-crud-data-attr-targets';
import {
  DEFAULT_CRUD_MODAL_WIDTH,
  FILE_STORAGE_SINGLE_UPLOAD_PATH,
} from '../api-module';

export const pageMeta = {
  name: 'ServicePlugin',
  title: '服务插件管理',
  description: '维护服务插件。',
} as const;

// 历史空值等同“允许”，普通编辑其它字段时不把它回填成显式 true。
export function preserveUnsetPluginConfigurationRule(
  values: Record<string, any>,
  record: null | Record<string, any>,
) {
  const payload = { ...values };
  if (
    (record?.__originalAllowMultipleConfigurations === null ||
      record?.__originalAllowMultipleConfigurations === undefined) &&
    payload.allowMultipleConfigurations === true
  ) {
    delete payload.allowMultipleConfigurations;
  }
  return payload;
}

export const servicePluginPageCrudConfig: CrudPageConfig = {
  apiBase: '/ServicePlugin',
  domainObject: true,
  apiService: servicePluginService,
  dataAttrTargets: fixedCrudDataAttrTargets(servicePluginService, {
    create: { method: 'POST', path: 'create' },
    update: { method: 'POST', path: 'update' },
    delete: { method: 'DELETE', path: 'delete' },
    retrieve: { method: 'GET', path: 'retrieve' },
  }),
  defaultQuery: {
    pageIndex: 1,
    pageSize: 10,
  },
  listTables: [
    {
      allowCreate: false,
      allowDelete: false,
      allowEdit: true,
      allowRetrieve: true,
      key: 'list',
      label: '服务插件列表',
      listPath: '/ServicePlugin/list',
      tableName: 'default',
    },
    {
      allowCreate: false,
      allowDelete: false,
      allowEdit: false,
      allowRetrieve: false,
      key: 'list2',
      listPath: '/ServicePlugin/list2',
      name: '服务插件列表-2',
      tableName: '服务插件列表-2',
      title: '表格2',
    },
    {
      allowCreate: false,
      allowDelete: false,
      allowEdit: false,
      allowRetrieve: false,
      key: 'list3',
      listPath: '/ServicePlugin/list3',
      name: '服务插件列表-3',
      tableName: '服务插件列表-3',
      title: '表格3',
    },
  ],
  detailExtraFields: [
    { key: 'logo', label: '插件标志' },
    { key: 'domain', label: '域名' },
    { key: 'icon', label: '图标' },
    {
      key: 'pluginType',
      label: '插件接口类型',
      layoutOrder: -39,
    },
    {
      key: 'pluginImplType',
      label: '插件实现类型',
      layoutOrder: -38,
    },
    { key: 'providerList', label: '供应商列表' },
    { key: 'domainId', label: '领域标识' },
    { key: 'creator', label: '创建者' },
    { key: 'orderCode', label: '排序代码' },
    { key: 'optimisticLock', label: '乐观锁版本号', detail: false },
  ],
  fields: [
    {
      key: 'id',
      label: '插件ID',
      fixed: 'left',
      form: false,
      search: true,
      table: true,
      width: 180,
    },
    {
      key: 'containsName',
      label: '名称',
      form: false,
      search: true,
      searchOrder: -100,
    },
    {
      key: 'name',
      label: '名称',
      required: true,
      table: true,
      width: 180,
      layoutOrder: -50,
    },
    {
      key: 'containsCategoryName',
      label: '分类名称',
      form: false,
      search: true,
    },
    {
      key: 'categoryName',
      label: '分类名称',
      table: true,
      width: 140,
      layoutOrder: -30,
    },
    {
      key: 'containsGroupName',
      label: '分组名称',
      form: false,
      search: true,
    },
    {
      key: 'groupName',
      label: '分组名称',
      table: true,
      width: 140,
    },
    {
      key: 'containsPluginTypeName',
      label: '插件类型名称',
      form: false,
      search: true,
    },
    {
      key: 'pluginTypeName',
      label: '插件类型名称',
      form: false,
      table: true,
      width: 140,
      layoutOrder: -40,
    },
    {
      key: 'logo',
      label: 'Logo',
      form: false,
      table: true,
      type: 'image',
      uploadPath: FILE_STORAGE_SINGLE_UPLOAD_PATH,
      width: 120,
    },
    {
      key: 'expiredTime',
      label: '到期时间',
      form: true,
      table: true,
      type: 'datetime',
      width: 180,
      layoutOrder: -10,
    },
    {
      key: 'enable',
      label: '是否启用',
      form: false,
      search: true,
      table: true,
      type: 'switch',
      valueType: 'boolean',
      width: 100,
    },
    {
      key: 'editable',
      label: '是否可编辑',
      form: false,
      search: true,
      table: true,
      type: 'switch',
      valueType: 'boolean',
      width: 110,
    },
    {
      key: 'configEditor',
      label: '配置编辑器',
      form: false,
    },
    {
      key: 'baseConfig',
      label: '基本配置',
      fullRow: true,
      type: 'json',
      jsonSchemaEditor: false,
      jsonSchema: ':configEditor',
    },
    {
      key: 'allowMultipleConfigurations',
      label: '允许多条配置并存',
      formCreate: false,
      formEdit: true,
      formVisibleForSuperAdmin: true,
      type: 'switch',
      valueType: 'boolean',
    },
    {
      key: 'providerSelectionMode',
      label: '供应商选择模式',
      formCreate: false,
      formEdit: true,
      table: true,
      type: 'select',
      width: 180,
      layoutOrder: -20,
    },
    {
      key: 'exInfo',
      label: '扩展信息',
      form: false,
      type: 'json',
    },
    {
      key: 'remark',
      label: '备注',
      form: false,
      fullRow: true,
      type: 'textarea',
    },
    {
      key: 'createTime',
      label: '创建时间',
      form: false,
      table: true,
      type: 'datetime',
      width: 180,
      layoutOrder: 1000,
    },
    {
      key: 'lastUpdateTime',
      label: '更新时间',
      form: false,
      table: true,
      type: 'datetime',
      width: 180,
      layoutOrder: 1010,
    },
  ],
  modalWidth: DEFAULT_CRUD_MODAL_WIDTH,
  title: '服务插件管理',
};
