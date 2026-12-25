# 列表美化及配套模块发布记录

## 范围与比较基线

以最近 AI 请求标记发布源码 `22712db6a` 为比较基线，按标准 `publish:packages --since=22712db6a` 选择包。候选归属覆盖该基线以来的真实交付文件：列表美化、权限手册及公共表单展示集中在管理框架和基础业务包；多色主题、颜色选择器及布局背景涉及 foundation、core UI、common UI、layouts；工作流运行台有查询占位符的实际变更。无变化的工作流设计器和 runtime 不重发。

| 包 | 原版本 | 候选版本 | 变更归属 |
| --- | --- | --- | --- |
| `@vben-core/foundation` | 6.1.3 | 6.1.4 | 多色渐变、主题及公开颜色类型/方法 |
| `@vben-core/ui` | 6.1.4 | 6.1.5 | 顶栏和侧栏自定义背景 |
| `@vben/common-ui` | 6.1.3 | 6.1.4 | 单色/渐变选择器与功能文档 |
| `@vben/layouts` | 6.1.6 | 6.1.7 | 新颜色选择器和偏好/布局接入 |
| `@levin/admin-framework` | 6.1.19 | 6.1.20 | 列表美化及规则/指南、公共表单、权限专家 |
| `@levin/bpm-runtime-ui` | 6.1.14 | 6.1.15 | 查询占位符与公共展示约定对齐 |
| `@levin/oak-base-admin` | 6.1.19 | 6.1.20 | 配套业务页面、权限手册与文档中心 |

## 接入和兼容

列表美化接入见 [使用指南](../../packages/business/admin-framework/docs/list-beautify-guide.md)、[设计](../../packages/business/admin-framework/docs/list-beautify-design.md)、[实现](../../packages/business/admin-framework/docs/list-beautify-implementation.md)。管理框架提供三参数方法、四类列类型、稳定预设、三种状态色系、固定布尔配色、名称首字及两级美化设置，保留子项目必要覆盖说明。

新增底层公开接口的实际消费者提高最低依赖：common-ui/layouts 及管理框架要求 foundation 至少 6.1.4，layouts 要求 common-ui 至少 6.1.4。其他补丁仍在兼容范围的依赖下限保持原值，不因统一批次重发消费者。

子项目升级 `@levin/admin-framework@~6.1.20`；需要基础业务页和新手册时同时升级 `@levin/oak-base-admin@~6.1.20`，更新锁文件并重新构建。公共列表按保存设置及默认规则生效，自定义列表需按指南接入公开组件。列表美化不新增数据库迁移，其他业务能力继续使用配套后端契约。

## 发布与验证

首批状态：七个候选均已上传成功，标准构建、tarball 与独立消费门禁通过。通过 hosted Nexus 的标准发布入口执行，复用本地 Maven 认证，不记录凭据。构建、精确 tarball 文件及文档、内部依赖、独立消费者全部通过后才允许上传。实际上传、SHA-256 和检查结果在本批结束后补充。

仅发布 npm 模块，不部署站点、不发布 Maven 构件、不修改相邻子项目。

## 首批已上传制品

| 包与版本 | SHA-256 |
| --- | --- |
| `@levin/admin-framework@6.1.20` | `1a2b78ba9b37b193d74c0cb725562f1b432c7eae2dc306925e0889695c040aa7` |
| `@levin/bpm-runtime-ui@6.1.15` | `1e3d1f6eb5575a889acd301e1141d917f6338147f47e58e4abaf2a2b1f9f1b46` |
| `@levin/oak-base-admin@6.1.20` | `18996787500fd24f5a6fd5025a9a0044a158ef214cfb8d088340de0c7ccbc1e3` |
| `@vben-core/foundation@6.1.4` | `3e4fe8a4c759a1e9bcaf19b2a91c2928874fd217ea1f42903c0e38c785a85803` |
| `@vben-core/ui@6.1.5` | `a6179c5b44c036c5a59a7a5282f595b1a429341a6b4bfa501a5d8dcdf0889fe5` |
| `@vben/common-ui@6.1.4` | `1c91f6b83af41216b4a96f025ca42b4b6e99d2a147aa0500f2f7386474e8b31b` |
| `@vben/layouts@6.1.7` | `df42e692d8e52ec2377f03021b209fb3f7a9ed1f5c241b5a4c9275ff04322c18` |

实际管理框架 tarball 的 12 个关键源码/样式/声明/文档文件与公开导出已核对，并实际运行三参数函数的状态、布尔和默认策略。定向五文件 30 项通过。发布后不再查询或重传上述成功版本。

## 发布兼容补充（历史，已由 6.1.6 撤销）

基础库旧主题辅助符号曾通过 preferences 公开导出；退役后仍需保留导入兼容，避免已有调用方缺少符号。本轮将另发基础库 6.1.5：旧常量保留，旧布局辅助函数无操作，旧预设仍退役，不恢复 UI/样式。其他六个成功包不重复发布；其兼容依赖范围允许采用该基础库补丁。补丁已上传成功。

## 首轮及兼容补丁结果（历史）

基础库兼容补丁 `@vben-core/foundation@6.1.5` 已经标准构建、tarball 规范及独立消费门禁上传成功，SHA-256：`f2f58f8ed0f784db7861e682d9fd3da9ac1fe734b13604dae6bf7bb29efe53cc`。最终推荐基础库 6.1.5、core UI 6.1.5、common-ui 6.1.4、layouts 6.1.7、admin-framework 6.1.20、bpm-runtime-ui 6.1.15、oak-base-admin 6.1.20。共七个包名、八个新制品，首批成功版本未覆盖或重传。

兼容与退役四项回归通过：旧辅助符号可导入，旧函数无操作，旧主题仍不可选，历史字段仍由统一管理器清理。本轮未部署、未发布后端。

## 当前最终版本：基础库 6.1.6

按用户明确要求，删除本轮新增的旧主题辅助兼容导出、空函数及 jadeVersion 兼容类型。不存在的任意主题统一回默认：优先已保存默认快照，否则代码默认；有效主题快照及字号保留。不再含旧主题专用判断，子项目有界面差异自行覆盖。业务和数据接口未改动。

`@vben-core/foundation@6.1.6` 经标准构建、tarball 和独立消费门禁发布成功，SHA-256：`e16a9e59f9d22a76c9b1e5f154849fe75f9a4a62e50f345067d03ca62451a87b`。实际 tarball 中没有 legacy-theme-helpers 源码/产物，类型声明无 jadeVersion。主题相关 24 项通过；管理框架和 Oak 仍为 6.1.20，其余成功包不重发。新安装推荐基础库 6.1.6，不再推荐临时兼容版 6.1.5。
