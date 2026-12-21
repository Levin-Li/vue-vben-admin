import { pluginApprovalOptions } from './plugin-approval';
import type { PluginApprovalPreview } from './plugin-approval';
import {
  CRUD,
  RequestService,
  ResAuthorize,
  Service,
} from '@levin/admin-framework';

import { OAK_BASE_API_MODULE } from './_module';

@Service({
  basePath: '/ServicePlugin',
  controllerClass: 'com.levin.oak.base.controller.BizServicePluginController',
  description: '服务插件管理',
  title: '服务插件',
  type: '专家数据-服务插件',
})
export class ServicePluginService extends RequestService {
  constructor() {
    super(OAK_BASE_API_MODULE);
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '专家数据-服务插件',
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
    type: '专家数据-服务插件',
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
    type: '专家数据-服务插件',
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
    type: '专家数据-服务插件',
    action: '清除缓存',
  })
  async clearCache(params?: any, options?: any) {
    return this.get('clearCache', {
      ...options,
      params,
    });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '专家数据-服务插件',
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
    type: '专家数据-服务插件',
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
    type: '专家数据-服务插件',
    action: '查询列表',
  })
  @CRUD.ListTable({
    refEntityClass: 'com.levin.oak.base.entities.ServicePlugin',
  })
  async list(params?: any, options?: any) {
    return this.get('list', {
      ...options,
      params,
    });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '专家数据-服务插件',
    action: '查询列表',
  })
  async providerSelectionModeOptions(options?: any) {
    return this.get('providerSelectionModeOptions', options);
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '专家数据-服务插件',
    action: '查询列表',
  })
  async providerSelectionModes(options?: any) {
    return this.get('providerSelectionModes', options);
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '专家数据-服务插件',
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
    type: '专家数据-服务插件',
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
    type: '专家数据-服务插件',
    action: '更新',
  })
  @CRUD.Op()
  async update(data?: any, options?: any) {
    const approved = await pluginApprovalOptions(
      () => this.post<PluginApprovalPreview>('previewUpdateApproval', { ...options, data }),
      options,
    );
    return this.post('update', {
      ...approved,
      data,
    });
  }
}

export const servicePluginService = new ServicePluginService();
