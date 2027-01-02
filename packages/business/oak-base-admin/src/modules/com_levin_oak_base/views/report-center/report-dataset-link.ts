import type { InjectionKey } from 'vue';
import type { ReportDataset } from '../../api/report-definition-management-service';

// 仅由报表设计器提供，嵌套布局和旧画布共用同一编辑会话。
export const datasetLinkKey: InjectionKey<{
  readOnly: (dataset: ReportDataset) => boolean;
  fallback: (dataset: ReportDataset) => string;
  source: (dataset: ReportDataset) => string;
  open: (id: string) => void;
}> = Symbol('report-dataset-link');
