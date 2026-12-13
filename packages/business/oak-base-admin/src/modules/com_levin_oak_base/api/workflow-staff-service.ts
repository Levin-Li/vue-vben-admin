import { RequestService, ResAuthorize, Service } from '@levin/admin-framework';

import { OAK_BASE_API_MODULE } from './_module';

export interface StaffView {
  arrangements: {
    end?: string;
    kind: string;
    reviewer: string;
    start: string;
    state: string;
  }[];
  employee: string;
  head?: string;
  manager?: string;
}

@Service({
  basePath: '/workflow-staff',
  controllerClass: 'com.levin.oak.base.controller.BizWorkflowStaffController',
  title: '审批安排',
  type: '业务数据-审批安排',
})
export class WorkflowStaffService extends RequestService {
  constructor() {
    super(OAK_BASE_API_MODULE);
  }
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '系统数据-用户',
    action: '查看详情',
  })
  employee(employeeId: string) {
    return this.get<StaffView>('employee', { params: { employeeId } });
  }
  @ResAuthorize({ onlyRequireAuthenticated: true })
  mine() {
    return this.get<StaffView>('mine');
  }
}
export const workflowStaffService = new WorkflowStaffService();
