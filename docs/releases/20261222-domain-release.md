# 6.1.0 组织选择、名称或 ID 查询与 AI 配套发布

管理端 6.1.0 分支以 2d5b9873 为源码基线，从上批 a2f34c50 计算候选。框架更新组织选择、名称或 ID 查询与字段访问，基础后台更新 AI 配置与菜单树。两个 BPM 包跟随框架的精确依赖升版。独立应用和测试夹具不发布。

详情检查已按工作流、报表中心的新目录解析 Java 类型。上传前核对发布清单、导出、路由、随包文档和内部精确依赖，通过独立安装和 Vite 消费验证。下游同步修改四个包的精确版本与锁文件，再配合后端 6.1.0-SNAPSHOT 构建。

## npm 私服版本和同批 tarball 的 SHA-256

```text
@levin/admin-framework 6.1.9 a4291a42cac3c4a5a20f5b37f2174bc93f6de125ca11e299fe167ee5f6368105
@levin/bpm-designer 6.1.9 497fe92afecdfef60468a5e75dfe78df557ce202210a177c33f7466b2df984ca
@levin/bpm-runtime-ui 6.1.9 707804a974cb1e6d51304de224a4c4b9ad80f10e03d7143b053ea9b3a33fdfcf
@levin/oak-base-admin 6.1.10 27013ec1ab5b7096beb5d7c50b7a1ccdd03aea97bf85e8f456be1a5cb145c3c7
```
