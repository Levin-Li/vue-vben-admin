# 查询输入可辨识、文本输入策略与日期时间最小宽度发布

以 `f9ad48614` 为比较基线，本批只有 `@levin/admin-framework` 与 `@levin/oak-base-admin` 两个候选包：

| 包 | 原版本 | 发布版本 |
| --- | --- | --- |
| `@levin/admin-framework` | 6.1.30 | 6.1.31 |
| `@levin/oak-base-admin` | 6.1.24 | 6.1.25 |

## 改动

- 查询字段标题被隐藏且字段已有有效内容时，悬停或键盘聚焦显示原字段标题；标题可见、空值或纯空白不显示，清空后立即取消。
- 公共 CRUD 查询、新增、编辑的单行文本和密码输入默认去除首尾空白；失焦、查询和提交前统一执行，纯空白按空值处理。文本域与 string-array 保留原始首尾空白、缩进和换行。
- 页面展示设置的新增/编辑页签提供页面级默认“文本自动去首尾空格”“空文本按 null 提交”，并可逐字段覆盖为跟随默认、开启或关闭。两项默认开启；空文本转 null 适用于 text、password、textarea，关闭时保持新建省略、编辑提交空字符串的旧行为。查询页签也提供页面级及字段级去首尾空格。
- 按完整值实测修正日期时间最小宽度：单日期时间 12.125rem、日期时间范围 24.25rem，日期单值 8.125rem、日期范围 16.25rem。删除“日期时间范围至少日期范围两倍”的错误下限，并覆盖查询自然/等宽列计算、新增编辑单值日期时间、报表筛选栅格与卡片局部筛选。
- 同步查询表单规则、页面开发规则、CRUD 布局、报表中心文档和帮助中心文档。

## 验证

- `crud-query-layout.test.ts` 9 项、`report-runtime-view.test.ts` 47 项通过；输入规范化、页面展示设置与默认值相关 5 个测试文件共 122 项通过。
- `crud-data-attr-page.test.ts` 的编辑空文本断言已按新默认改为 `null`。
- `form-choice` Playwright 16 项通过，包含隐藏标题悬停、文本 trim/null 设置、等宽查询和新增编辑日期时间最小宽度。
- `bootstrap-app typecheck`、`check:rem`、`check:crud-page-layout`、`check:frontend-rules` 通过；标准 tarball 与文档门禁通过，`npm publish` 成功。

## 已发布制品

| 包与版本 | 大小 | SHA-256 |
| --- | --- | --- |
| `@levin/admin-framework@6.1.31` | 5,548,590 字节 | `d66256feb0fa7412ac38542acc0d06c019d06028b50d126d3ac64836af072b6c` |
| `@levin/oak-base-admin@6.1.25` | 8,367,194 字节 | `0e0a313a6012df8f0f4ce566766b7b7e823d5f8f5b040b37973581b2673fbdaf` |

子项目升级到 `@levin/admin-framework@~6.1.31` 与 `@levin/oak-base-admin@~6.1.25`，更新锁文件并重新构建。仅发布前端 npm；未发布后端、未部署站点。
