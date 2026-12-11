import type { ReportVersion } from './report-definition-management-service';

import { ResAuthorize, Service } from '@levin/admin-framework';
import { ReportRequestService } from './report-request-service';
import { OAK_BASE_API_MODULE } from './_module';

@Service({
  basePath: '/ReportDefinition',
  controllerClass: 'com.levin.oak.base.controller.BizReportMenuController',
  description: '为未发布报表创建专用菜单。',
  title: '报表定义',
  type: '平台数据-报表定义',
})
export class ReportMenuService extends ReportRequestService {
  constructor(private readonly silentErrors = false) {
    super(OAK_BASE_API_MODULE);
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '平台数据-报表定义',
    action: '更新',
  })
  async generateMenu(data: ReportVersion & { tenantId?: string }): Promise<string> {
    return this.post<string>('generateMenu', { data, ...(this.silentErrors ? { __silentError: true } : {}) });
  }
}
export const reportMenuService = new ReportMenuService();
