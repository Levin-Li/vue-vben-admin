import { CRUD, ResAuthorize, Service } from '@levin/admin-framework';
import { RequestService } from '@levin/admin-framework';
import { OAK_BASE_API_MODULE } from './_module';

@Service({
  basePath: '/Role',
  controllerClass: 'com.levin.oak.base.controller.BizRoleController',
  description: '角色管理',
  title: '角色',
  type: '系统数据-角色',
})
export class RoleService extends RequestService {
  constructor() {
    super(OAK_BASE_API_MODULE);
  }

  // 沿用更新操作，只返回目标授权资格；不能代替实际保存的服务端校验。
  // 普通维护页面使用，角色分配下拉仍调用原 list。
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '系统数据-角色', action: '查询列表' })
  async maintenanceList(params?: any, options?: any) {
    return this.get('maintenanceList', { ...options, params });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '系统数据-角色',
    action: '更新',
  })
  async canEditAuthorization(params: { id: unknown }) {
    return this.get('canEditAuthorization', { params });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '系统数据-角色',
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
    type: '系统数据-角色',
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
    type: '系统数据-角色',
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
    type: '系统数据-角色',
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
    type: '系统数据-角色',
    action: '新增',
  })
  @CRUD.Op({
    opRefTargetType: 'None',
  })
  async create(data?: any, options?: any) {
    return this.post('create', {
      ...options,
      data,
    });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '系统数据-角色',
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
    type: '系统数据-角色',
    action: '查询列表',
  })
  @CRUD.ListTable({
    refEntityClass: 'com.levin.oak.base.entities.Role',
  })
  async list(params?: any, options?: any) {
    return this.get('list', {
      ...options,
      params,
    });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '系统数据-角色',
    action: '查询用户能访问的角色编码列表',
    onlyRequireAuthenticated: true,
  })
  async listUserRoleCode(params?: any, options?: any) {
    return this.get('listUserRoleCode', {
      ...options,
      params,
    });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '系统数据-角色',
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
    type: '系统数据-角色',
    action: '更新',
  })
  @CRUD.Op()
  async update(data?: any, options?: any) {
    return this.put('update', {
      ...options,
      data,
    });
  }
}

export const roleService = new RoleService();
