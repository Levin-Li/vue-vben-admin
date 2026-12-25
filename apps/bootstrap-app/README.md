# 后台启动应用

<!-- cspell:ignore inapp FEISHU JSAPI -->

本应用的企业 App 内授权交互验收入口为 [Playwright 独立配置](enterprise-inapp.playwright.config.ts) 和 [三家交互矩阵](tests/e2e/enterprise-inapp.spec.ts)，供应商边界配置见 [测试辅助程序](tests/e2e/support/enterprise-inapp-fixture.ts)。

## 名称或 ID 组合查询验收

在管理前端根目录执行 `pnpm -C apps/bootstrap-app exec playwright test -c common-search.playwright.config.ts`。先安装工作区依赖并构建 admin-framework 和 oak-base-admin，使用本机 Chrome。测试自动启动仅监听 127.0.0.1 的隔离服务，端口 5678 需空闲。服务使用业务页面组件和静态字段声明，身份及列表数据由本地夹具提供，无需登录业务库。

[浏览器用例](tests/e2e/common-search.spec.ts)依次检查 25 个标准页面的组合查询、导出参数、下载和重置，以及菜单树的名称、拼音和 ID 匹配与未授权账号的入口限制。菜单沿用授权树，不新增导出权限。TenantApp 没有独立页面。端口冲突、字段缺失、错误请求或下载失败时应检查测试输出和相应的服务契约。

## 企业授权交互验收

在 `frontend/admin` 工程根目录执行。先启动专用前端 `127.0.0.1:15667`、后端 `127.0.0.1:18082` 与供应商模拟服务 `127.0.0.1:18093`，使用专用 PostgreSQL/Redis 与虚构用户；不得对日常开发或生产数据库执行本矩阵。模拟服务的 `/control/config` 提供此次验收的应用地址及虚构账号。

前端新启动前按仓库规则刷新依赖；使用现有声明版本，不升级依赖。开发代理只允许本机目标，并保留Host以供真实后端校验站点及回调：

```sh
pnpm install --force
LEVIN_DEV_BACKEND_TARGET=http://127.0.0.1:18082 pnpm --filter @levin/bootstrap-app dev --host 127.0.0.1 --port 15667 --strictPort
```

全套的 [初始夹具校验](tests/e2e/support/enterprise-inapp-global-setup.ts) 只运行一次，要求5个用户及3条预置绑定。主动绑定用例会合法新增虚构记录，重跑前先按根仓库夹具说明执行受限恢复；worker因用例失败重启不重新判定初始数量。单worker串行执行，不支持共享夹具并发。

```sh
pnpm exec playwright test --config apps/bootstrap-app/enterprise-inapp.playwright.config.ts
```

默认使用已安装的 Playwright Chromium。若机器缺少其独立浏览器缓存，但已经安装 Google Chrome，可明确选择 Chrome 通道；Playwright 创建独立 headless 测试 profile，不使用用户现有 Chrome 会话。

```sh
ENTERPRISE_INTERACTION_BROWSER_CHANNEL=chrome pnpm exec playwright test --config apps/bootstrap-app/enterprise-inapp.playwright.config.ts
```

只验证首个飞书成功链路，可追加 `--grep 'FEISHU.*已绑定身份 LOGIN'`。浏览器不可用属于环境失败，不会通过跳过用例冒充验收完成，也不由此配置安装新依赖。

本地业务接口、Cookie、令牌交换和数据库操作均实际执行；仅严格匹配的供应商授权网页/官方 JSAPI 脚本使用模拟边界。本套件证明模拟容器全栈流程，不代表实体 App 或真实企业凭据验收。脱敏节点记录及截图位于 `/tmp/enterprise-inapp-browser`；原始 Playwright trace 默认关闭，避免记录 Authorization、授权码和平台令牌。

飞书授权页实际点击同意或取消；企微snsapi_base直接静默302回调；钉钉通过原生桥接成功或onFail。无平台code/回调的钉钉取消场景检查无证明PENDING及零会话写入，不要求FAILED。每个创建/回调/兑换节点读取真实PG/Redis，重放允许正常访问审计，但不得追加供应商调用、绑定或会话。迟到兑换必须等实际响应后确认当前本地用户未被替换。

可用 `ENTERPRISE_EVIDENCE_DIR` 为每轮设置独立证据目录。安全reporter记录场景、状态、耗时、断言位置和错误数量，默认不输出异常原文；原始trace/video关闭，截图故障仍释放浏览器并保留Node证据。35个适用浏览器场景须实际通过；钉钉没有外部state回传的1项明确不适用，不计为成功。

## 平台名称显示验收

[独立显示配置](platform-name.playwright.config.ts)使用[真实组件夹具](tests/e2e/fixtures/social-platform-name.ts)验证按钮及绑定卡片的中文名称。复用本地15666前端，平台与绑定列表按当前API的sourcePlatform字段提供夹具，不生成令牌、不写数据库，不代替认证全栈验收。IAB不支持Document替换，使用独立Chrome提供测试HTML及两项列表响应；组件仍由真实Vite编译。

```sh
pnpm exec playwright test --config apps/bootstrap-app/platform-name.playwright.config.ts
```

截图保存至/tmp/enterprise-platform-name-browser/platform-names.png。

## 权限树性能基线

1. 在独立前端工作树的仓库根按前端规则同步依赖。进入 apps/bootstrap-app 后执行 `../../node_modules/.bin/vite --config rbac-performance.vite.mts`，打开 [本地测量入口](./rbac-performance.html) 对应的 `http://127.0.0.1:15673/rbac-performance.html`。
2. 分别选择 1000 和 5000 个操作。页面从本地构造资源与操作，在实际 Vue 资源权限树编辑器中依次挂载、勾选首项、搜索最后一项。测试只在开发服务器运行，不注册业务路由，不需要真实账号或业务数据。
3. 保持窗口前台，勿使用浏览器节能或后台标签页。每档预热一次并记录五轮。每轮显示三个毫秒值，均包含 Vue 更新与两个动画帧等待。检验实际操作数、选中表达式与搜索结果。若页面报告错误，不能将未完成的轮次记作通过。
4. 只衡量独立编辑器的主线程与帧调度成本，不能替代真实角色详情请求、权限目录请求和完整页面验收。没有加载字段组或字典菜单，真实复杂树可能更慢。

[连接助手使用、构建和配置](../../tools/codex-connector/README.md)

## 连接助手下载

[独立发布和下载](../../tools/codex-connector/README.md#独立发布和下载)。站点在应用基路径下将 connection-assistant/ 映射到独立静态目录。可在同源清单设置 cdnBase。安装程序和清单不得放进 public 或 dist。用户选定平台后才开始下载。

## 表单选择展示验收

按启动规则刷新依赖并构建 admin-framework、oak-base-admin。在管理前端根执行 `pnpm exec playwright test -c apps/bootstrap-app/form-choice.playwright.config.ts`。使用仅监听 127.0.0.1:5678 的隔离真实组件服务，不写业务数据。覆盖布局、全部标题、匹配、远程调用、长项提示、空态、单条滚动、占位符和缩放高度。属于本地组件补充验收，不替代生产站点、真实后端和用户当前浏览器。证据目录为 `/tmp/levin-form-choice-results`。
