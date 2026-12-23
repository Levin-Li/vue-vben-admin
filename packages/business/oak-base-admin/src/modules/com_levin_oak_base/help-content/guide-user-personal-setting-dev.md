# 用户个性化设置 · 开发与测试

## 入口与边界

页面资源 `UserPersonalSetting`，组件 `./views/user-setting/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

## 实现与回归

检查所有者和键名白名单，不批量导出或覆盖私有凭据。

使用 SettingCrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 在目标账号重新打开页面，检查其他账号未变化。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `UserPersonalSettingService.batchCreate` | 批量新增 | data?、options? |
| `UserPersonalSettingService.batchDelete` | 批量删除 | params?、options? |
| `UserPersonalSettingService.batchUpdate` | 批量更新 | data?、options? |
| `UserPersonalSettingService.clearCache` | 清除缓存 | params?、options? |
| `UserPersonalSettingService.create` | 新增 | data?、options? |
| `UserPersonalSettingService.delete` | 删除 | params?、options? |
| `UserPersonalSettingService.list` | 查询列表 | params?、options? |
| `UserPersonalSettingService.retrieve` | 查看详情 | params?、options? |
| `UserPersonalSettingService.stat` | 统计 | params?、options? |
| `UserPersonalSettingService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-user-personal-setting-user)
