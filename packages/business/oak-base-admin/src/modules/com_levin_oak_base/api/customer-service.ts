import type {
  QuickAddPayload,
  QuickAddResult,
} from './quick-partner-onboarding';

import {
  CRUD,
  RequestService,
  ResAuthorize,
  Service,
} from '@levin/admin-framework';

import { OAK_BASE_API_MODULE } from './_module';
import { withLegalSubjectStatus } from './legal-subject-status';

@Service({
  basePath: '/Customer',
  controllerClass: 'com.levin.oak.base.controller.BizCustomerController',
  description: '客户管理',
  title: '客户',
  type: '业务数据-客户',
})
export class CustomerService extends RequestService {

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '业务数据-客户', action: '绑定归属' })
  async bindOwnershipStatus(params: { id: string; tenantId?: string }) {
    return this.get<Record<string, boolean>>('bindOwnership/status', { params });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '业务数据-客户', action: '调整归属' })
  async adjustOwnershipStatus(params: { id: string; tenantId?: string }) {
    return this.get<Record<string, boolean>>('adjustOwnership/status', { params });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '业务数据-客户', action: '绑定归属' })
  async bindOwnership(group: string, data: Record<string, unknown> & { id: string }) {
    if (!['subject', 'business', 'presales', 'aftersales', 'finance'].includes(group)) throw new Error('未知的归属分组');
    return this.put<boolean>(`bindOwnership/${group}`, { data });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '业务数据-客户', action: '调整归属' })
  async adjustOwnership(group: string, data: Record<string, unknown> & { id: string }) {
    if (!['subject', 'business', 'presales', 'aftersales', 'finance'].includes(group)) throw new Error('未知的归属分组');
    return this.put<boolean>(`adjustOwnership/${group}`, { data });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-客户',
    action: '更新客户',
  })
  async bindLegalSubject(data?: any) {
    return this.put('bindLegalSubject', { data });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-客户',
    action: '更新客户',
  })
  async createAndBindLegalSubject(data?: any) {
    return this.post('createAndBindLegalSubject', { data });
  }
  constructor() {
    super(OAK_BASE_API_MODULE);
  }

  @CRUD.Op({ label: '保存客户', opRefTargetType: 'None' })
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-客户',
    action: '保存客户',
  })
  async create(data?: any, options?: any) {
    return this.post('saveCustomer', { ...options, data });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-客户',
    action: '新增我的客户',
  })
  async createMine(data?: any, options?: any) {
    return this.post('saveMyCustomer', { ...options, data });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '业务数据-客户', action: '新增我的客户' })
  async mineCreateAvailable() {
    return this.get<boolean>('mineCreateAvailable');
  }

  @CRUD.ListTable({ refEntityClass: 'com.levin.oak.base.entities.Customer' })
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-客户',
    action: '查询列表',
  })
  async list(params?: any, options?: any) {
    return this.get('list', { ...options, params });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-客户',
    action: '快捷添加',
  })
  quickAdd(data: QuickAddPayload) {
    return this.post<QuickAddResult>('quickAdd', { data });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-客户',
    action: '快捷添加',
  })
  quickAddMine(data: QuickAddPayload) {
    return this.post<QuickAddResult>('quickAddMine', { data });
  }

  @CRUD.Op({ confirmText: 'None' })
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-客户',
    action: '查看详情',
  })
  async retrieve(params?: any, options?: any) {
    return withLegalSubjectStatus(
      await this.get('retrieve', { ...options, params }),
    );
  }

  @CRUD.Op({ label: '更新客户' })
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-客户',
    action: '更新客户',
  })
  async update(data?: any, options?: any) {
    return this.put('updateCustomer', { ...options, data });
  }
}

export const customerService = new CustomerService();
