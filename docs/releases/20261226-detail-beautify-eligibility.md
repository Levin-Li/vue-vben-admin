# 详情标签化资格修复发布

## 范围与比较基线

以 `6.1.21` 发布提交 `ebc7410c4` 为比较基线，`pnpm run plan:packages -- --since=ebc7410c4` 仅选出 `@levin/admin-framework`：

| 包 | 原版本 | 发布版本 |
| --- | --- | --- |
| `@levin/admin-framework` | 6.1.21 | 6.1.22 |

`@levin/oak-base-admin` 的 `@levin/admin-framework` 依赖范围 `~6.1.21` 已兼容补丁版，不需要重发；其余包无交付变化。

## 修复内容

- 详情面板只对列表中已存在、且通过列表同套 `isListBeautifyCellEligible` 资格判断的字段做标签化。
- 将 `isListBeautifyCellEligible` / `isListBeautifyLinkField` 提取到 `list-beautify.ts`，列表与详情共用同一套资格规则。
- `resolveDetailListBeautifyConfig` 必须传入 `listField`，`options` 只用于展示，不再参与标签化资格；删除空 `options` 被当作有限选项的问题。
- 动态 CRUD 页的详情标签化判断复用列表 helper。

## 验证与发布

- 详情标签化相关 10 个测试文件共 135 项通过；`pnpm run check:rem` 通过；任务态已通过 `pnpm -C apps/bootstrap-app typecheck`。
- 通过标准发布入口 `pnpm run publish:packages -- --since=ebc7410c4` 发布，@levin/admin-framework@6.1.22 上传成功。
- 本批仅发布前端 npm 构建包，未发布后端、未部署站点。

| 包与版本 | SHA-256 |
| --- | --- |
| `@levin/admin-framework@6.1.22` | `bba4d49f9cd9e1323a1e6c573b5468846c44acd366a2ce17aa1be1102a6fea62` |

## 升级

```bash
pnpm add @levin/admin-framework@~6.1.22
```

如需同时更新基础业务模块，可保持 `@levin/oak-base-admin@~6.1.21`；更新锁文件并重新构建即可。
