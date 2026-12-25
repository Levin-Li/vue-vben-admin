# 表单选择展示实现

## 配置与运行

CrudPageDisplayQueryViewConfig 新增 addAllOption、multiRowLayout；CrudPageDisplayFieldConfig 新增 placeholder、rangeStartPlaceholder、rangeEndPlaceholder、emptyQueryLabel。属性编辑器与助手补丁使用同名属性，按查询、新增、编辑分别保存。

crud-query-items 统一判断全部资格。dynamic-crud-page 解析提示、自然宽度与网格列数，按钮容器占余量。ant-control-theme 与名称或 ID 输入统一单行高度。

form-control-presentation 在 bootstrap 中安装搜索默认、最小宽度测量和浮层提示。初始化宽度保存在 WeakMap；输入和候选响应不解锁，相关展示设置及根字号变化重新测量，容器变化由响应式布局处理。卸载回收观察器、监听器、动画帧和提示节点。

## 接入与兼容

公共 bootstrap 自动启用，无需逐页注入全部选项或拼音算法。自定义宿主在挂载前调用 framework-commons/shared/form-control-presentation 的 installFormControlPresentation(app)，引入 framework-commons/app/styles/form-control-presentation.css。自定义插槽主动消费配置和可访问名称；功能不扩大权限或字段提交范围。

无业务数据迁移。回退代码恢复原默认，新增保存键不影响旧版读取，原字段 emptyQueryLabel 兼容。远程搜索的请求及显式过滤不变。

## 验证方法

定向回归覆盖全部选项优先级与布尔、独立配置、三种搜索及远程覆盖、初始化宽度稳定与解锁、卸载回收。使用方依照[使用指南](crud-layout.md#查询排列占位符与全部选项)核对实际页面、长选项、空态和真实请求。

[设计](form-choice-design.md)。
