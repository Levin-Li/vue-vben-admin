# 性能监控 · 开发与测试

## 入口与边界

页面资源 `DailyAccessStat`，组件 `./views/daily-access-stat/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/DailyAccessStat/overview`、`/DailyAccessStat/top20`。操作权限需要单独核对。

## 实现与回归

检查日界线、分页和统计生成时间，聚合指标不要直接相加平均值。

按日聚合统计与多标签指标。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 同一时区下抽样对照访问日志，区分无访问和统计未生成。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `DailyAccessStatService.overview` | 查询每日访问及节点性能概览 | params |
| `DailyAccessStatService.top20` | 查询 IP 或用户访问 Top 20 | params |

[查看操作步骤](?doc=guide-daily-access-stat-user)
