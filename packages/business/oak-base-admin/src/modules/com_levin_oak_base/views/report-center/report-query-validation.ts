import type { InjectionKey, Ref } from 'vue';
export interface QueryEditorValidation { scope: string; validate: () => string | undefined }
/** 编辑中的空组等临时状态不写入业务 JSON，由所属数据集完成前统一核对。 */
export const reportQueryValidationKey: InjectionKey<Map<symbol, QueryEditorValidation>> = Symbol('report-query-validation');

export const reportQueryDatasetScopeKey: InjectionKey<Readonly<Ref<string>>> = Symbol('report-query-dataset-scope');

export const reportQueryVariablesEditorKey: InjectionKey<()=>void> = Symbol('report-query-variables-editor');
/** 弹层留在当前编辑窗口，避免多层分支窗口遮住选择列表。 */
export function queryPopupContainer(trigger:HTMLElement){return trigger.closest<HTMLElement>('.ant-modal-content')??trigger.parentElement??trigger;}

/** 条件菜单越过树的滚动裁剪，仍在所属弹窗中继承浮层层级与缩放。 */
export function queryMenuPopupContainer(trigger:HTMLElement){return trigger.closest<HTMLElement>('.ant-modal-content')??trigger.ownerDocument.body;}
