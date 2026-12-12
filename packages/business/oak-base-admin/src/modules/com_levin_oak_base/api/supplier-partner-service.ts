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
  basePath: '/SupplierPartner',
  controllerClass: 'com.levin.oak.base.controller.BizSupplierPartnerController',
  description: '供应伙伴管理',
  title: '供应伙伴',
  type: '业务数据-供应伙伴',
})
export class SupplierPartnerService extends RequestService {

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '业务数据-供应伙伴', action: '绑定归属' })
  async bindOwnershipStatus(params: { id: string; tenantId?: string }) {
    return this.get<Record<string, boolean>>('bindOwnership/status', { params });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '业务数据-供应伙伴', action: '调整归属' })
  async adjustOwnershipStatus(params: { id: string; tenantId?: string }) {
    return this.get<Record<string, boolean>>('adjustOwnership/status', { params });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '业务数据-供应伙伴', action: '绑定归属' })
  async bindOwnership(group: string, data: Record<string, unknown> & { id: string }) {
    if (!['subject', 'business', 'presales', 'aftersales', 'finance'].includes(group)) throw new Error('未知的归属分组');
    return this.put<boolean>(`bindOwnership/${group}`, { data });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '业务数据-供应伙伴', action: '调整归属' })
  async adjustOwnership(group: string, data: Record<string, unknown> & { id: string }) {
    if (!['subject', 'business', 'presales', 'aftersales', 'finance'].includes(group)) throw new Error('未知的归属分组');
    return this.put<boolean>(`adjustOwnership/${group}`, { data });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-供应伙伴',
    action: '更新供应伙伴',
  })
  async bindLegalSubject(data?: any) {
    return this.put('bindLegalSubject', { data });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-供应伙伴',
    action: '更新供应伙伴',
  })
  async createAndBindLegalSubject(data?: any) {
    return this.post('createAndBindLegalSubject', { data });
  }
  constructor() {
    super(OAK_BASE_API_MODULE);
  }

  @CRUD.Op({
    label: '保存供应伙伴',
    opRefTargetType: 'None',
    confirmText: 'None',
  })
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-供应伙伴',
    action: '保存供应伙伴',
  })
  async create(data?: any, options?: any) {
    return this.post('saveSupplierPartner', { ...options, data });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-供应伙伴',
    action: '新增我的供应伙伴',
  })
  async createMine(data?: any, options?: any) {
    return this.post('saveMySupplierPartner', { ...options, data });
  }

  @ResAuthorize({ domain: 'com.levin.oak.base', type: '业务数据-供应伙伴', action: '新增我的供应伙伴' })
  async mineCreateAvailable() {
    return this.get<boolean>('mineCreateAvailable');
  }

  @CRUD.ListTable({
    refEntityClass: 'com.levin.oak.base.entities.SupplierPartner',
  })
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-供应伙伴',
    action: '查询列表',
  })
  async list(params?: any, options?: any) {
    return this.get('list', { ...options, params });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-供应伙伴',
    action: '快捷添加',
  })
  quickAdd(data: QuickAddPayload) {
    return this.post<QuickAddResult>('quickAdd', { data });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-供应伙伴',
    action: '快捷添加',
  })
  quickAddMine(data: QuickAddPayload) {
    return this.post<QuickAddResult>('quickAddMine', { data });
  }

  @CRUD.Op({ confirmText: 'None' })
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-供应伙伴',
    action: '查看详情',
  })
  async retrieve(params?: any, options?: any) {
    return withLegalSubjectStatus(
      await this.get('retrieve', { ...options, params }),
    );
  }

  @CRUD.Op({ confirmText: 'None', label: '更新供应伙伴' })
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '业务数据-供应伙伴',
    action: '更新供应伙伴',
  })
  async update(data?: any, options?: any) {
    return this.put('updateSupplierPartner', { ...options, data });
  }
}

export const supplierPartnerService = new SupplierPartnerService();
