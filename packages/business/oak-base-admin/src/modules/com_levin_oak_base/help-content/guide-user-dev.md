# 用户管理 · 开发与测试

## 入口与边界

页面资源 `User`，组件 `./views/user/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/Dict/retrieveByCode`、`/JobPost/list`、`/User/list`。操作权限需要单独核对。

## 实现与回归

区分账号、会员、社交身份。以用户 ID 关联角色与组织；列表统计读 total。验证跨租户查询、重名、停用和敏感字段过滤。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 核对用户标识、启用状态和实际组织。用普通测试账号检查可见菜单和一次只读查询。登录失败先查停用状态和租户归属，不在聊天中传口令。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `UserService.assignRoles` | 分配角色 | data?、options? |
| `UserService.clearCache` | 清除缓存 | params?、options? |
| `UserService.create` | 新增 | data?、options? |
| `UserService.delete` | 删除 | params?、options? |
| `UserService.list` | 查询列表 | params?、options? |
| `UserService.resetMfaSecretKey` | 重置MFA密钥 | params?、options? |
| `UserService.resetPassword` | 重置密码 | data?、options? |
| `UserService.retrieve` | 查看详情 | params?、options? |
| `UserService.update` | 更新 | data?、options? |
| `UserService.viewMfaQrCode` | MFA二维码 | params?、options? |
| `UserService.viewMyMfaQrCode` | 查看我的MFA二维码 | params?、options? |

[查看操作步骤](?doc=guide-user-user)
