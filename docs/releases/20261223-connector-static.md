# 连接助手拆包后的 npm 发布

基于上批 af695458，发布内容截至 2a2d5a9f。框架移出三平台安装程序及清单，下载组件仍随框架交付。BPM 设计器、运行包和基础业务包同步升级精确依赖。下游须按下表更新版本和锁文件。本次仅发布 npm 包，未发布 Maven 构件或部署站点。

## 升级顺序

1. 先按[独立发布指南](../../tools/codex-connector/README.md#独立发布和下载)配置静态目录。应用根路径下提供 connection-assistant/manifest.json 和对应版本目录。可在本站清单配置 HTTPS cdnBase，并允许站点跨域读取。不把程序放入项目 public 或 dist。
2. 更新前端依赖并构建。保留旧站点仍需的资源，避免未刷新的客户端请求旧地址失败。访问管理端、打开下载窗口时均不请求文件。点击具体平台时应只取本站清单和选定文件。
3. 下载失败时检查文件是否被首页路由覆盖、CDN 跨域设置、大小和 SHA-256。参见[框架下载配置](../../packages/business/admin-framework/docs/ai-agent.md#独立下载目录)。

## 验证与构件摘要

37 项定向测试通过。检查四包源码、构建输出、正式入口、文档和精确依赖。独立消费者验证四包安装和五个 Vite 入口。发布命令对四个包均返回成功。以下为本地同批 tarball 的包名、版本、字节数与 SHA-256。

```text
@levin/admin-framework 6.1.12 5056592 a45930c55eea3666f8d80d7b59e4a0c61734c162207e732e49bf3b9dc79edb27
@levin/bpm-designer 6.1.12 2508528 fd44119f020360766aa2d2a6276b5b6d378ee24751192373c9e02e5b9f0c2bbe
@levin/bpm-runtime-ui 6.1.12 2271503 a63e16de7c38d745c8ec800a5273e9e7e704b797b6dc42945fc261026696d4d2
@levin/oak-base-admin 6.1.14 8136494 4354603cc65bfac9bb0afae9c1258906899759884e174b6e560fb0856660d7e4
```
