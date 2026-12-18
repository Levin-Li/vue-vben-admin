import type { VxeTableGridOptions } from '@levin/admin-framework/framework-commons/app/adapter/vxe-table';

import type { MenuRecord, SelectOption } from './types';

export const fallbackPageTypeOptions: SelectOption[] = [
  { color: 'success', label: '本地页面', value: 'LocalPage' },
  { color: 'warning', label: 'Html页面', value: 'HtmlPage' },
];

export const fallbackActionTypeOptions: SelectOption[] = [
  { label: '默认', value: 'Default' },
  { label: 'Tab栏', value: 'TabPanel' },
  { label: '模态窗口', value: 'ModalWindow' },
  { label: '新浏览器窗口', value: 'NewWindow' },
  { label: '地址栏重定向', value: 'Redirect' },
  { label: 'jsonp回调', value: 'Jsonp' },
  { label: '服务端动作', value: 'ServerSideAction' },
];

function findOptionLabel(options: SelectOption[], value?: boolean | string) {
  return String(
    options.find((item) => item.value === value)?.label || value || '-',
  );
}

export function resolvePageTypeLabel(value?: string) {
  return findOptionLabel(fallbackPageTypeOptions, value);
}

export function resolveActionTypeLabel(value?: string) {
  return findOptionLabel(fallbackActionTypeOptions, value);
}

function resolveBooleanLabel(value?: boolean) {
  if (value === false) {
    return '禁用';
  }

  return '启用';
}

export function useColumns(
  tablePx: (value: number) => number = (value) => value,
  pinColumns = true,
): VxeTableGridOptions<MenuRecord>['columns'] {
  return [
    {
      align: 'center',
      fixed: pinColumns ? 'left' : undefined,
      type: 'checkbox',
      width: tablePx(48),
    },
    {
      align: 'left',
      field: 'name',
      fixed: pinColumns ? 'left' : undefined,
      minWidth: tablePx(260),
      slots: { default: 'title' },
      title: '菜单名称',
      treeNode: true,
    },
    {
      align: 'center',
      field: 'pageType',
      formatter: ({ row }) => resolvePageTypeLabel(row.pageType),
      title: '页面类型',
      width: tablePx(120),
    },
    {
      align: 'center',
      field: 'actionType',
      formatter: ({ row }) => resolveActionTypeLabel(row.actionType),
      title: '打开方式',
      width: tablePx(130),
    },
    {
      align: 'left',
      field: 'moduleId',
      headerAlign: 'center',
      minWidth: tablePx(160),
      title: '模块ID',
    },
    {
      align: 'left',
      field: 'path',
      headerAlign: 'center',
      minWidth: tablePx(220),
      title: '路径',
    },
    {
      align: 'center',
      field: 'orderCode',
      title: '排序',
      width: tablePx(90),
    },
    {
      align: 'center',
      field: 'publicAccess',
      slots: { default: 'publicAccessSwitch' },
      title: '公开访问',
      width: tablePx(110),
    },
    {
      align: 'center',
      field: 'enable',
      slots: { default: 'enableSwitch' },
      title: '是否启用',
      width: tablePx(110),
    },
    {
      align: 'center',
      field: 'editable',
      formatter: ({ row }) => resolveBooleanLabel(row.editable),
      title: '是否可编辑',
      width: tablePx(120),
    },
    {
      align: 'left',
      field: 'viewPath',
      headerAlign: 'center',
      slots: { default: 'delayedPath' },
      title: '视图路径',
      width: tablePx(200),
    },
    {
      align: 'left',
      field: 'sourceFilePath',
      headerAlign: 'center',
      slots: { default: 'delayedPath' },
      title: '源码文件路径',
      width: tablePx(200),
    },
    {
      align: 'right',
      field: 'operation',
      fixed: pinColumns ? 'right' : undefined,
      headerAlign: 'center',
      showOverflow: false,
      slots: { default: 'operation' },
      title: '操作',
      // 六个操作、计数徽标及单元格留白需在固定列内完整显示。
      width: tablePx(440),
    },
  ];
}
