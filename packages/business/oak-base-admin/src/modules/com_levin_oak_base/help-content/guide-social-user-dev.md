# 社交用户 · 开发与测试

## 入口与边界

页面资源 `SocialUser`，组件 `./views/social-user/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/SocialUser/list`。操作权限需要单独核对。

## 实现与回归

按平台和外部标识定位，敏感令牌不进入查询响应；验证重复绑定拒绝。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 切换用户检查绑定可见范围，解绑前确认替代登录方式。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `SocialUserService.batchCreate` | 批量新增 | data?、options? |
| `SocialUserService.batchDelete` | 批量删除 | params?、options? |
| `SocialUserService.batchUpdate` | 批量更新 | data?、options? |
| `SocialUserService.clearCache` | 清除缓存 | params?、options? |
| `SocialUserService.create` | 新增 | data?、options? |
| `SocialUserService.delete` | 删除 | params?、options? |
| `SocialUserService.list` | 查询列表 | params?、options? |
| `SocialUserService.retrieve` | 查看详情 | params?、options? |
| `SocialUserService.stat` | 统计 | params?、options? |
| `SocialUserService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-social-user-user)
