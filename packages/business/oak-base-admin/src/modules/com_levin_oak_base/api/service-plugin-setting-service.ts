import { pluginApprovalOptions } from './plugin-approval';
import type { PluginApprovalPreview } from './plugin-approval';
import { CRUD, ResAuthorize, Service } from '@levin/admin-framework';
import { RequestService } from '@levin/admin-framework';
import { OAK_BASE_API_MODULE } from './_module';

@Service({
  basePath: '/ServicePluginSetting',
  controllerClass: 'com.levin.oak.base.controller.BizServicePluginSettingController',
  description: '服务插件设置管理',
  title: '服务插件设置',
  type: '系统数据-服务插件设置',
})
export class ServicePluginSettingService extends RequestService {
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '系统数据-服务插件设置',
    action: '查看详情',
  })
  async checkConnectivity(data: { id: string; tenantId?: null | string }, version: number) {
    return this.post<{ business?: 'Local' | 'Skipped' | 'Passed' | 'Rejected' | 'Limited' | 'Failed' | 'Unconfigured'; valid: boolean; network: 'Connected' | 'Failed' | 'NotTested'; message: string }>(
      'checkConnectivity', { data, params: { version } },
    );
  }

  constructor() {
    super(OAK_BASE_API_MODULE);
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '系统数据-服务插件设置',
    action: '批量新增',
  })
  async batchCreate(data?: any, options?: any) {
    return this.post('batchCreate', {
      ...options,
      data,
    });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '系统数据-服务插件设置',
    action: '批量删除',
  })
  @CRUD.Op({
    opRefTargetType: 'MultipleRow',
  })
  async batchDelete(params?: any, options?: any) {
    return this.deleteRequest('batchDelete', {
      ...options,
      params,
    });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '系统数据-服务插件设置',
    action: '批量更新',
  })
  async batchUpdate(data?: any, options?: any) {
    return this.put('batchUpdate', {
      ...options,
      data,
    });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '系统数据-服务插件设置',
    action: '新增',
  })
  @CRUD.Op({
    opRefTargetType: 'None',
  })
  async create(data?: any, options?: any) {
    const approved = await pluginApprovalOptions(
      () => this.post<PluginApprovalPreview>('previewCreateApproval', { ...options, data }),
      options,
    );
    return this.post('create', {
      ...approved,
      data,
    });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '系统数据-服务插件设置',
    action: '删除',
  })
  @CRUD.Op()
  async delete(params?: any, options?: any) {
    return this.deleteRequest('delete', {
      ...options,
      params,
    });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '系统数据-服务插件设置',
    action: '查询列表',
  })
  @CRUD.ListTable({
    refEntityClass: 'com.levin.oak.base.entities.ServicePluginSetting',
  })
  async list(params?: any, options?: any) {
    return this.get('list', {
      ...options,
      params,
    });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '系统数据-服务插件设置',
    action: '查看详情',
  })
  @CRUD.Op({
    confirmText: 'None',
  })
  async retrieve(params?: any, options?: any) {
    return this.get('retrieve', {
      ...options,
      params,
    });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '系统数据-服务插件设置',
    action: '统计',
  })
  async stat(params?: any, options?: any) {
    return this.get('stat', {
      ...options,
      params,
    });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '系统数据-服务插件设置',
    action: '更新',
  })
  @CRUD.Op()
  async update(data?: any, options?: any) {
    const approved = await pluginApprovalOptions(
      () => this.post<PluginApprovalPreview>('previewUpdateApproval', { ...options, data }),
      options,
    );
    return this.put('update', {
      ...approved,
      data,
    });
  }
}

export const servicePluginSettingService = new ServicePluginSettingService();
