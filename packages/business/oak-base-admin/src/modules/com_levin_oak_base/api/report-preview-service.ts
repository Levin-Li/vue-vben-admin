import type {
  ReportRuntimePage,
  ReportRuntimeResult,
  ReportFieldSelection,
} from '../views/report-view/report-runtime';
import type { ReportPageDesign, ReportVersion } from './report-definition-management-service';

import { ResAuthorize, Service } from '@levin/admin-framework';
import { ReportRequestService } from './report-request-service';

import { OAK_BASE_API_MODULE } from './_module';

export type ReportPreviewVersion = ReportVersion & { historyRevision?: number };

@Service({
  basePath: '/ReportDefinition',
  controllerClass: 'com.levin.oak.base.controller.BizReportPreviewController',
  description: '预览已保存的报表草稿、待审内容或正式版本。',
  title: '报表定义',
  type: '平台数据-报表定义',
})
export class ReportPreviewService extends ReportRequestService {
  /** @permissionUsage read */
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '预览' })
  async workingPage(data: ReportVersion & { design: ReportPageDesign }): Promise<ReportRuntimePage> {
    return this.post('workingPreviewPage',{data,__silentError:this.silentErrors});
  }
  /** @permissionUsage read */
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '预览' })
  async workingQuery(data: ReportVersion & { design: ReportPageDesign },componentId:string,parameters:Readonly<Record<string,string>>,selection?: ReportFieldSelection): Promise<ReportRuntimeResult> {
    return this.post('workingPreviewQuery',{data:{...data,componentId,parameters,selection},__silentError:this.silentErrors});
  }
  /** @permissionUsage read */
  @ResAuthorize({domain:'com.levin.oak.base',type:'平台数据-报表定义',action:'预览'})
  async previewSlice(version:ReportPreviewVersion,design:ReportPageDesign|undefined,
    input:import('../views/report-view/report-runtime').SliceInput,signal:AbortSignal):Promise<import('../views/report-view/report-runtime').SliceResponse>{
    const {componentId,parameters,selection,pageIndex,pageSize,requestId,diagnostic}=input;
    return this.post('previewSlice',{data:{...version,design,componentId,parameters,selection,pageIndex,pageSize,requestId,diagnostic},signal,__silentError:true});
  }
  constructor(private readonly silentErrors = false) {
    super(OAK_BASE_API_MODULE);
  }
  /** @permissionUsage read */
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '预览' })
  async reviewPage(data: ReportVersion): Promise<ReportRuntimePage> {
    return this.post('reviewPreviewPage', { ...(this.silentErrors ? { __silentError: true } : {}), data });
  }
  /** @permissionUsage read */
  @ResAuthorize({ domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '预览' })
  async reviewQuery(data: ReportVersion, componentId: string, parameters: Readonly<Record<string, string>>, selection?: ReportFieldSelection): Promise<ReportRuntimeResult> {
    return this.post('reviewPreviewQuery', { ...(this.silentErrors ? { __silentError: true } : {}), data: { ...data, componentId, parameters, ...(selection ? { selection } : {}) } });
  }
  /** @permissionUsage read */
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '平台数据-报表定义',
    action: '预览',
  })
  async page(data: ReportPreviewVersion): Promise<ReportRuntimePage> {
    return this.post('previewPage', { ...(this.silentErrors ? { __silentError: true } : {}), data });
  }
  /** @permissionUsage read */
  @ResAuthorize({
    domain: 'com.levin.oak.base',
    type: '平台数据-报表定义',
    action: '预览',
  })
  async query(
    data: ReportPreviewVersion,
    componentId: string,
    parameters: Readonly<Record<string, string>>,
    selection?: ReportFieldSelection,
  ): Promise<ReportRuntimeResult> {
    return this.post('previewQuery', {
      ...(this.silentErrors ? { __silentError: true } : {}),
      data: { ...data, componentId, parameters, ...(selection ? { selection } : {}) },
    });
  }
  /** @permissionUsage read */
  @ResAuthorize({
    domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '预览',
  })
  async datasetPage(data: ReportVersion, datasetId: string): Promise<ReportRuntimePage> {
    return this.post('previewDatasetPage', {
      ...(this.silentErrors ? { __silentError: true } : {}), data: { ...data, datasetId },
    });
  }
  /** @permissionUsage read */
  @ResAuthorize({
    domain: 'com.levin.oak.base', type: '平台数据-报表定义', action: '预览',
  })
  async datasetQuery(data: ReportVersion, datasetId: string, parameters: Readonly<Record<string, string>>, previewSize?: 5 | 10): Promise<ReportRuntimeResult> {
    return this.post('previewDatasetQuery', {
      ...(this.silentErrors ? { __silentError: true } : {}), data: { ...data, datasetId, parameters, ...(previewSize ? {previewSize} : {}) },
    });
  }
}
export const reportPreviewService = new ReportPreviewService();
