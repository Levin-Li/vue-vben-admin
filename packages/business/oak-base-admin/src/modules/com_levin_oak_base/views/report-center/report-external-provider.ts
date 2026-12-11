import { reportDefinitionManagementService } from '../../api/report-definition-management-service';
import type { ReportDesignDataSource } from '../../api/report-definition-management-service';
import type { ReportExternalMetadata } from '../../api/report-data-source-service';

/** 按业务入口注入受控目录接口，避免共享数据集设计者被迫拥有报表管理权限。 */
export interface ReportExternalSourceProvider {
  list(): Promise<ReportDesignDataSource[]>;
  metadata(id: string): Promise<ReportExternalMetadata>;
}
export const reportExternalDesignProvider: ReportExternalSourceProvider = {
  list: () => reportDefinitionManagementService.designDataSources(),
  metadata: (id) => reportDefinitionManagementService.designDataSourceMetadata(id),
};
