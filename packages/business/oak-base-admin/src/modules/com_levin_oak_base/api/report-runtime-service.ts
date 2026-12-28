import type {
  SliceInput, SliceResponse, ReportRuntimePage,
  ReportRuntimeResult,
  ReportFieldSelection,
} from '../views/report-view/report-runtime';

import { ResAuthorize, Service } from '@levin/admin-framework';
import { ReportRequestService } from './report-request-service';
import { withinAgentOperation } from '@levin/admin-framework/framework-commons/agent-operation-policy';

import { OAK_BASE_API_MODULE } from './_module';

@Service({
  basePath: '/ReportDefinition/use',
  controllerClass: 'com.levin.oak.base.controller.BizReportRuntimeController',
  description: '读取已发布报表及其受授权的数据。',
  title: '报表运行',
  type: '平台数据-报表定义',
})
export class ReportRuntimeService extends ReportRequestService {
  // 仅缓存来源限制结论，不缓存授权或业务数据；查询仍由服务端按本次快照复核。
  private readonly agentSources = new Map<string, boolean>();
  private readonly agentPages = new Map<string, Promise<void>>();
  private async requireAgentPage(reportId: string) {
    if (!withinAgentOperation() || this.agentSources.get(reportId) === false) return;
    if (this.agentSources.get(reportId) === true) throw new Error('租户对象禁止 AI 操作');
    let pending = this.agentPages.get(reportId);
    if (!pending) {
      pending = this.page(reportId).then(() => {}).finally(() => this.agentPages.delete(reportId));
      this.agentPages.set(reportId, pending);
    }
    await pending;
  }
  @ResAuthorize({domain:'com.levin.oak.base',type:'平台数据-报表定义',action:'分批查询报表',onlyRequireAuthenticated:true})
  async slice(reportId:string,snapshotId:string,input:SliceInput,signal:AbortSignal):Promise<SliceResponse>{
    await this.requireAgentPage(reportId);
    return this.post('slice',{data:{reportId,snapshotId,...input},signal,__silentError:true});
  }
  @ResAuthorize({domain:'com.levin.oak.base',type:'平台数据-报表定义',action:'取消本人的报表请求',onlyRequireAuthenticated:true})
  async cancel(reportId:string,requestId:string){
    return this.post('cancel',{data:{reportId,requestId},__silentError:true});
  }
  constructor(private readonly silentErrors = false) {
    super(OAK_BASE_API_MODULE);
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '平台数据-报表定义',
    action: '读取报表页面',
    onlyRequireAuthenticated: true,
  })
  async page(reportId: string): Promise<ReportRuntimePage> {
    const assistant = withinAgentOperation();
    const page = await this.post<ReportRuntimePage>('page', { ...(this.silentErrors ? { __silentError: true } : {}), data: { reportId } });
    if (!page.snapshotId || !/^[1-9][0-9]{0,18}$/.test(page.snapshotId)) throw new Error('报表版本不可用，请稍后重试');
    if (typeof page.agentRestricted === 'boolean') this.agentSources.set(reportId, page.agentRestricted);
    if (assistant && page.agentRestricted !== false) throw new Error('无法证明报表不含租户对象，AI不得读取该运行页');
    return page;
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '平台数据-报表定义',
    action: '查询报表组件',
    onlyRequireAuthenticated: true,
  })
  async query(
    reportId: string,
    componentId: string,
    parameters: Readonly<Record<string, string>>,
    selection?: ReportFieldSelection,
  ): Promise<ReportRuntimeResult> {
    await this.requireAgentPage(reportId);
    return this.post<ReportRuntimeResult>('query', {
      ...(this.silentErrors ? { __silentError: true } : {}),
      data: { reportId, componentId, parameters, ...(selection ? { selection } : {}) },
    });
  }

  @ResAuthorize({
    domain: 'com.levin.oak.base', type: '平台数据-报表定义',
    action: '导出报表组件', onlyRequireAuthenticated: true,
  })
  async exportComponent(reportId: string, componentId: string, parameters: Readonly<Record<string, string>>, selection?: ReportFieldSelection) {
    await this.requireAgentPage(reportId);
    return this.post<{
      title: string; columns: string[]; snapshotId?: string; outputFieldIds?: null | string[];
      formats: NonNullable<ReportRuntimePage['components'][number]['formats']>;
      pivot?: import('../views/report-view/report-pivot').PivotData;
      rows: unknown[][];
      cells?: Record<string,string>[];
    }>('export', { ...(this.silentErrors ? { __silentError: true } : {}), data: { reportId, componentId, parameters, ...(selection ? { selection } : {}) } });
  }
}

export const reportRuntimeService = new ReportRuntimeService();
