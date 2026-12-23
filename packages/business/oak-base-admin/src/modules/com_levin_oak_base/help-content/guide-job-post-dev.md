# 岗位管理 · 开发与测试

## 入口与边界

页面资源 `JobPost`，组件 `./views/job-post/index.vue`。从模块的 backend-route-mappings.ts 核对页面映射与操作权限。

基础访问权限标识为 `/JobPost/list`。操作权限需要单独核对。

## 实现与回归

校验成员关系和可选范围，测试停用岗位与历史成员回显。

使用 CrudPage；继续按接口和字段规则验收。

1. 在隔离环境准备可访问及无权访问两种身份，按用户指南复现操作。
2. 从成员设置选择岗位，核对所属组织。岗位不等于角色权限。
3. 核对接口结果与实际页面。失败时只记录操作、范围和脱敏错误；禁止通过替换身份或关闭鉴权复测。

### 接口契约索引

以下方法来自服务扫描清单。请以服务声明核对入参类型和返回值，清单不代表已授权给助手。

| 服务方法 | 用途 | 参数名（? 表示可选） |
| --- | --- | --- |
| `JobPostService.batchCreate` | 批量新增 | data?、options? |
| `JobPostService.batchDelete` | 批量删除 | params?、options? |
| `JobPostService.batchUpdate` | 批量更新 | data?、options? |
| `JobPostService.clearCache` | 清除缓存 | params?、options? |
| `JobPostService.create` | 新增 | data?、options? |
| `JobPostService.delete` | 删除 | params?、options? |
| `JobPostService.list` | 查询列表 | params?、options? |
| `JobPostService.retrieve` | 查看详情 | params?、options? |
| `JobPostService.stat` | 统计 | params?、options? |
| `JobPostService.update` | 更新 | data?、options? |

[查看操作步骤](?doc=guide-job-post-user)
