import type {
  SliceInput, SliceResponse, ReportRuntimePage,
  ReportRuntimeResult,
  ReportFieldSelection,
} from '../views/report-view/report-runtime';

import { ResAuthorize, Service } from '@levin/admin-framework';
import { ReportRequestService } from './report-request-service';

import { OAK_BASE_API_MODULE } from './_module';

@Service({
  basePath: '/ReportDefinition/use',
  controllerClass: 'com.levin.oak.base.controller.BizReportRuntimeController',
  description: '读取已发布报表及其受授权的数据。',
  title: '报表运行',
  type: '平台数据-报表定义',
})
export class ReportRuntimeService extends ReportRequestService {
  @ResAuthorize({domain:'com.levin.oak.base',type:'平台数据-报表定义',action:'分批查询报表',onlyRequireAuthenticated:true})
  async slice(reportId:string,snapshotId:string,input:SliceInput,signal:AbortSignal):Promise<SliceResponse>{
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
    const page = await this.post<ReportRuntimePage>('page', { ...(this.silentErrors ? { __silentError: true } : {}), data: { reportId } });
    if (!page.snapshotId || !/^[1-9][0-9]{0,18}$/.test(page.snapshotId)) throw new Error('报表版本不可用，请稍后重试');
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
    return this.post<{
      title: string; columns: string[]; snapshotId?: string; outputFieldIds?: null | string[];
      formats: NonNullable<ReportRuntimePage['components'][number]['formats']>;
      pivot?: import('../views/report-view/report-pivot').PivotData;
      rows: unknown[][];
    }>('export', { ...(this.silentErrors ? { __silentError: true } : {}), data: { reportId, componentId, parameters, ...(selection ? { selection } : {}) } });
  }
}

export const reportRuntimeService = new ReportRuntimeService();
