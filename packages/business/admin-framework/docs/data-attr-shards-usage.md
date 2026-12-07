# API 字段契约按需加载使用指南

原 `@levin/oak-base-admin` 入口保留完整同步字段契约；有同步读取依赖的宿主无需修改。确认调用方使用异步字段策略后，可以通过 `@levin/oak-base-admin/lazy` 的 `createLazyOakBaseAdminModule()` 选择按需加载。模块初始化时登记完整接口索引，登录后使用服务端返回的字段组许可；不应构造本地全允许许可。

需要目标策略时使用现有异步 `loadDataAttrPolicy(method, path)` 或按操作读取；兼容服务的 `resolve` 会等待对应分片，`snapshot` 会加载全部分片。同步 `readDataAttrLocalPolicies` 在目标分片未加载时会报错，不能当作接口未声明。分片失败时检查部署版本与资源可用性，再重试；真实接口授权仍由后端执行。

修改后端控制器、模型或 Jackson 映射后，先按后端导出命令更新完整契约、控制器归属和类型归属，再运行 `node scripts/generate-data-attr-shards.mjs`，提交完整契约、归属、索引和全部分片，运行 `--check` 与后端导出检查。下游可使用 `@levin/oak-base-admin` 包内 `scripts/generate-data-attr-shards.mjs --api-dir <模块API目录> --namespace <唯一模块名>` 生成自己的分片，API 目录中应包含 `data-attr-contract.json`、`data-attr-controllers.json` 和 `data-attr-types.json`；存在独立报表契约时还须提供对应的报表控制器及类型索引。导出时须使用其真实控制器和实际 ObjectMapper；不同模块的加载器和分片标识必须唯一，禁止从 URL 猜控制器或配置授权结果。

下游后端导出时，沿用现有 `DataAttrContractExporter` 的 `--package` 或 `--controller` 与 `--output` 参数，并增加 `--controller-index <API目录>/data-attr-controllers.json` 和 `--type-index <API目录>/data-attr-types.json`。生成后，在模块初始化期间登记索引：

```ts
import { registerDataAttrStaticIndex } from '@levin/admin-framework';
import { oakDataAttrIndex, oakDataAttrLoaders } from './api/generated-data-attr-shards';

registerDataAttrStaticIndex(oakDataAttrIndex, oakDataAttrLoaders);
```

此步骤必须早于页面读取权限；已有登录流程仍负责安装服务端计算的 `fieldGroupGrants`。下游后端 CI 应以同一 Mapper 运行导出器 `--check`，前端 CI 运行生成脚本 `--check`。部署时索引与类型文件必须来自同一构建，加载或摘要校验失败时页面应提示重试，不能自行设置全允许权限。
