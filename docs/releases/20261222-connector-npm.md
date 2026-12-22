# 连接助手随前端框架交付

2026-12-22 已向私服发布 @levin/admin-framework、@levin/bpm-designer 和 @levin/bpm-runtime-ui 6.1.7，@levin/oak-base-admin 6.1.8。框架 tarball SHA-256 为 f0d3458af0dd553c1d69a880a0aba9f080e3bdfa1ae0109d568c0f12887bc3de。框架包含通用清单、macOS 通用 ZIP 和 Windows x64、ARM64 程序。无需业务项目安装 Go 或依赖示例应用的静态目录。

短剧分销管理端在隔离工作树使用私服依赖和冻结锁文件，业务 Vite 配置未改。pnpm check 通过，生产构建输出 1574 个文件。Chrome 打开隔离站点登录页，使用独立验收页挂载同一下载组件，三个按钮直接从短剧构建目录下载并校验。未进行系统安装或生产部署。Mac 通用包使用临时签名，清理 AppleDouble 后通过严格签名校验，不等于开发者身份认证或公证。

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| macOS | 5848488 | 8542633dbf61c68e8d2d174d7b1b2742c81938fc5cd692c70e0487b18d37ea50 |
| Windows x64 | 7488512 | 66bf85e0203ba470a6c5d061c5d9a1fa0ca8da30f2ac35dd32d0031ef3795ccb |
| Windows ARM64 | 6788096 | efc0614a33ff0887682ceed4ba19801ea578b9dd857360fb2ced35d5e49b41c7 |

详见[使用说明与站点检查](../../tools/codex-connector/README.md#随管理端构建和下载)。
