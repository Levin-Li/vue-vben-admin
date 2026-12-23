# 组织管理 · 开发与测试

## 入口与边界

页面资源 `Org`，组件 `./views/org/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Dict/retrieveByCode`、`/Org/list`。操作权限需要单独核对。

## 实现与回归

用稳定 ID 绑定父子关系。校验同租户、循环引用、同级重名及带下级授权后的可见范围。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 刷新组织树，核对完整路径，再从组织与用户查看成员。找不到下级先清空筛选并检查上级权限。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `OrgService.clearCache` | 清除缓存 | params?、options? |
| `OrgService.create` | 新增 | data?、options? |
| `OrgService.delete` | 删除 | params?、options? |
| `OrgService.list` | 查询列表 | params?、options? |
| `OrgService.retrieve` | 查看详情 | params?、options? |
| `OrgService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-org-user)
