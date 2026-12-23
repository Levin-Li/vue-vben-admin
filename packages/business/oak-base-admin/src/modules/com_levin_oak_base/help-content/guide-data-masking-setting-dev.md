# 数据脱敏设置 · 开发与测试

## 入口与边界

页面资源 `DataMaskingSetting`，组件 `./views/data-masking-setting/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/DataMaskingSetting/list`、`/Dict/retrieveByCode`。操作权限需要单独核对。

## 实现与回归

验证数据范围、字段权限和脱敏的组合；前端遮挡不能替代后端裁剪。

使用公共 CrudPage，规则字段由注册接口目录中的响应与请求字段勾选。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 用不同角色检查列表、详情与导出，确保接口没有返回无权查看的原值。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `DataMaskingSettingService.create` | 新增 | data?、options? |
| `DataMaskingSettingService.delete` | 删除 | params?、options? |
| `DataMaskingSettingService.list` | 查询列表 | params?、options? |
| `DataMaskingSettingService.retrieve` | 查看详情 | params?、options? |
| `DataMaskingSettingService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-data-masking-setting-user)
