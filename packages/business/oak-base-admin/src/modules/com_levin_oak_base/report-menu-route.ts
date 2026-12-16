/** 报表菜单实例与页面路由共享同一组固定路径。 */
export const reportMenuRoute = {
  menuInstancePath: { prefix: '/menu/report', parameter: 'reportId' },
  path: '/clob/V1/ReportView',
  sourceFilePath: 'modules/com_levin_oak_base/views/report-view/index.vue',
  viewPath: '/system/com_levin_oak_base/report-view/index.vue',
} as const;
