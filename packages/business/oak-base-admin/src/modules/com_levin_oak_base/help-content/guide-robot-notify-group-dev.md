# 机器人通知群 · 开发与测试

## 入口与边界

页面资源 `RobotNotifyGroup`，组件 `./views/robot-notify-group/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/RobotNotifyGroup/list`。操作权限需要单独核对。

## 实现与回归

检查多段时间序列化和回显，覆盖边界、跨日和错误格式。sendTest 是真实发送动作，不得在只读验收中调用。禁止输出 webhook 和签名密钥。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 保存后重开检查时段。获得授权后向测试群发一条无敏感内容的测试通知，核对通道、目标和投递记录。未收到时先检查免打扰、签名和群配置。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `RobotNotifyGroupService.clearCache` | 清除缓存 | params? |
| `RobotNotifyGroupService.create` | 新增 | data |
| `RobotNotifyGroupService.delete` | 删除 | params |
| `RobotNotifyGroupService.list` | 查询列表 | params |
| `RobotNotifyGroupService.retrieve` | 查看详情 | params |
| `RobotNotifyGroupService.sendTest` | 测试发送 | data |
| `RobotNotifyGroupService.stat` | 统计 | params |
| `RobotNotifyGroupService.update` | 更新 | data |

[查看操作步骤](?doc=guide-robot-notify-group-user)
