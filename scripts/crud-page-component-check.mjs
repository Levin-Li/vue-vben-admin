/** 只检查真实模板标签，不能把注释、脚本字符串或相似组件名当作公共 CRUD。 */
export function hasSharedCrud(template) {
  const content = template
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '');
  return /<(?:DynamicCrudPage|CrudPage|SettingCrudPage|PartnerCrudPage|SimpleContentResourcePage|dynamic-crud-page|crud-page|setting-crud-page|partner-crud-page|simple-content-resource-page)(?=[\s/>])/u.test(content);
}
