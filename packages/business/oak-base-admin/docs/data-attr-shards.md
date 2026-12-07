# 基础管理模块字段契约按需加载

原入口 `@levin/oak-base-admin` 保留同步完整契约，旧项目无需修改；确认不依赖同步读取后，可从 `@levin/oak-base-admin/lazy` 引入 `createLazyOakBaseAdminModule` 并代替原工厂。基础契约和报表契约均按真实控制器分片、按接口使用加载。登录授权由后端返回，字段和业务请求仍受服务端权限控制。

开发时修改控制器、模型或 Jackson 映射后，应在后端根目录执行静态契约导出，随后在前端根目录运行 `node scripts/generate-data-attr-shards.mjs`，提交完整契约、控制器归属、类型归属及生成结果。`--check` 检查分片和索引是否与完整契约一致；后端导出检查仍须单独通过。下游可调用本包 `scripts/generate-data-attr-shards.mjs`，用 `--api-dir` 指向自己的契约目录并指定唯一 `--namespace`。不要手写权限许可、通过 URL 猜测控制器、删减受控路径或忽略分片加载失败。

如果下游直接同步读取策略，在分片模式下应迁移到异步 `loadDataAttrPolicy`；继续使用旧入口即可维持同步行为。首次读取会等待目标分片，失败会拒绝，不得降级为无字段限制。加载后可通过目标接口的受限字段及用户许可核对显示和提交结果。完整的设计、实现和公共扩展接口说明见 `@levin/admin-framework` 随包的 `docs/data-attr-shards-*.md`。
