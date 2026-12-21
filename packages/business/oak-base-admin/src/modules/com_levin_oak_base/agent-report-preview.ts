import type {
  ReportPageDesign,
  ReportSourceCatalog,
} from './api/report-definition-management-service';

import { shallowRef } from 'vue';

export interface AgentReportPreview {
  catalog: ReportSourceCatalog;
  catalogFor?: (id:string)=>ReportSourceCatalog;
  changes?:string[];
  design: ReportPageDesign;
  done: () => void;
  fail: (reason: unknown) => void;
  name: string;
  signal: AbortSignal;
}
export const reportProposal = shallowRef<AgentReportPreview>();
