# 连接助手

这是管理网页使用个人 Codex 的可选桌面程序。源码、测试和打包脚本都在本目录。面向客服时，管理员应优先提供经过审核和签名的安装包。

## 客服使用

1. 在浏览器所在电脑上安装官方 Codex 并使用自己的 ChatGPT 账号登录。推理需要联网，消耗账号额度。
2. 打开管理系统的 AI 助手，在“选择模型”选择“本机 Codex”。点击“下载连接助手”，按电脑类型选择版本。也可使用原来的“复制连接说明”。两种连接程序共用 17653 端口，同一台电脑只需运行一个。
3. Mac 解压后将 Levin Connector.app 拖入“应用程序”，双击打开。Windows 打开对应的 EXE，选择安装到个人目录或仅运行本次。安装在 Windows 的 %LOCALAPPDATA%\LevinConnector 中。若系统无法验证发布者，请联系管理员，不要关闭系统安全保护。
4. 安装包通用于各网站，无需预设来源。任何 HTTP 或 HTTPS 网页都可以申请。只有本人发起的请求才应确认，拒绝陌生网站或意外弹出的申请。
5. 网页自动发起申请。核对连接助手中的来源、设备地址和网页上的数字，确认一致后点击“允许连接”。正常使用网页无需 API Key。等待确认超时或主动断开后可以点击“重新连接”。
6. 验证时可以问“只回复连接成功”。若模型下拉框有内容且收到回复，说明连接有效。在网页请求编辑或创建报表时，还需核对预览并明确确认。网页业务权限与本机服务权限相互独立。
7. 每个网页分别确认。在连接助手顶部选中网页后可单独断开。网页授权空闲约 30 分钟后失效。已打开的网页可能再次申请，未重新允许前不能调用。
8. 点击“退出助手”停止服务。程序不修改开机启动项。网页授权退出后清除，已保存的独立 Key 和连接设置会保留。退出后，按需要移除 Mac 应用或 Windows 个人安装文件。不再使用的证书由管理员另行保管。

## 网页助手的页面操作

使用本版程序重新配对，网页可从状态响应读取 pageTools。输入「打开用户管理」，再查询一个测试名称，核对表格和助手反馈。页面操作默认开启，可在网页助手中关闭。旧版程序仍支持普通文字会话。页面摘要和对话会交给个人 Codex 模型，计入个人用量。

只有已配对网页的 /chat 可以发送 pagePlan。只读临时线程返回一个结构化决策，网页复核本轮工具、权限和状态后执行。保存仍需用户确认，写入结果不确定时不得重复执行。普通文字、兼容 API 和未配对请求都不能触发页面执行。可用 LEVIN_LIVE_CODEX=yes go test -run TestRealPagePlanner -count=1 验证真实 CLI 协议。

## 连接范围与证书

首次启动未配置时只监听 127.0.0.1:17653。本机访问无需 HTTPS 证书。另一台电脑的 127.0.0.1 指向它自己，需要明确设置局域网连接。

### 选择局域网协议

1. 勾选“允许局域网连接”，在“连接协议”选择 HTTPS 或 HTTP。默认使用 HTTPS。确认地址是运行连接助手的电脑的私网 IPv4，端口固定为 17653。下拉选项决定协议，点击“应用设置”并确认后生效。
2. **HTTP 仅限可信网络**。访问电脑无需安装证书，但 API Key、网页配对、对话及工具数据可能被截获或篡改。建议限定客户端 IP，在共享或不可信网络使用 HTTPS。HTTP 和 HTTPS 在同一私网端口互斥，回环始终使用 HTTP。
3. 用“复制地址”取得网页地址，例如 `http://192.168.1.20:17653`。用“复制接口地址”取得兼容客户端的 Base URL，例如 `http://192.168.1.20:17653/v1`。切换后同步更新客户端地址，保留原 Key。访问 Base URL 检查运行状态，再带 Key 获取模型。
4. 重启沿用已保存协议。HTTP 无需创建或删除证书。切回 HTTPS 前按下节准备证书，HTTPS 验证失败不会自动切换到 HTTP。

### 生成和导出 IP 证书（仅 HTTPS）

1. 点击“生成 IP 证书”，在“指定 IP”中输入运行服务的电脑的地址，例如 192.168.1.20。只填地址，不要加端口。支持 10、172.16 至 172.31 和 192.168 开头的局域网 IPv4 地址，签发时不检查地址是否属于本机。
2. 有效期默认取最高值 **825 天**，也可输入 1 到 825 之间的整数。点“生成证书”，查看绑定的 IP、有效期、与局域网 IP 是否一致以及根证书指纹。首次签发时建立有效期 10 年的本机签发根。若剩余时间不足，选择短一些的期限或联系管理员。已经签发的证书不会自动延长。
3. 如果要给访问端电脑使用，点击“导出根证书”，只发送导出目录里的 root.crt。请管理员用独立渠道核实页面显示的 SHA-256 指纹，再按组织规定明确信任。程序不修改系统信任。使用同一签发根更换 IP 时通常无需重新信任。
4. 如果服务器在另一台电脑，点击“导出服务器证书包”。确认后得到 server.crt、root.crt 和包含服务器私钥的加密文件 server.p12。点击“复制导出口令”，通过另一条安全渠道将口令交给目标电脑管理员。程序在五分钟、切换 IP 或离开此页后清除口令；系统剪贴板需自行清空。口令遗失时可以重新导出。不要把整个证书目录或签发根的私钥发给其他人。
5. 在目标电脑打开“生成 IP 证书”，填写完全相同的 IP，点“打开证书目录”，将收到的 server.p12 放入该目录，在下面的口令框中输入口令并点击“导入服务器证书”。导入只安装该地址的服务器身份，不授予签发新证书的权限，不自动信任对方的根。检查无误后移除不再需要的传输文件。
6. 生成和导入不会自动打开局域网。返回连接设置并点击“应用设置”才会重新载入证书，此操作会断开现有连接。服务器必须实际拥有所填写的 IP。已有同地址证书会先要求确认，旧版保留，不会静默覆盖。

### 管理员配置

1. 仅在受信网络中使用。也可沿用管理员原先提供的 PEM 证书，将 server.crt（含证书链）和 server.key 放入操作系统用户配置目录下的 LevinConnector 文件夹。若已为该 IP 生成或导入证书，优先使用对应 IP 的版本，已有外部文件不被覆盖。保护好整个目录，尤其是 .issuer 和 identities。签发根文件不全或损坏时必须恢复原文件，不会自动换根。切勿从未知来源安装根证书。
2. 使用 HTTPS 时，局域网地址填写本机私网 IPv4，例如 https://192.168.1.20:17653。证书需要覆盖该 IP 并受访问电脑信任。证书过期、名称不匹配、地址不可用均不能启动该局域网监听。
3. IP 白名单建议填写访问设备的确切私网 IPv4，多个用逗号分隔。**开启局域网并确认留空白名单时，任何私网 IPv4 均可发起连接。** 网页仍需逐个进行人工配对，兼容客户端仍需独立访问码。应用连接设置会断开网页并取消在途任务。已保存的全部 Key 仍有效，适用于新范围，扩大范围前请停用不需要的 Key。仅修改使用限制不会清除已有授权。
4. 复制连接地址，在其他网页助手中点击网络图标，填入完整连接地址再连接。网页只允许固定回环地址或上述格式的私网 HTTP、HTTPS 地址。网页自身须处于安全上下文，HTTPS 网站可能因混合内容限制无法访问私网 HTTP，此时请选择 HTTPS 并信任签发根证书。浏览器可能需要本地网络权限，网站的 connect-src 也须允许实际地址。不要将服务映射到公网、反向代理或共享个人登录。

## 限制和独立 API Key

默认最多在线客户端 10，同时处理 2，排队上限 8。每个已授权网页和每把已启用的 Key 占一个名额，客户端断网不会自动停用 Key。窗口的“应用限制”可以调整三个值，允许范围分别为 1–1000、1–32、0–1000。调低不会中止现有任务，新请求按新限制处理。成功应用的限制在重启后继续有效。

使用其他兼容客户端时，输入该客户端的名称，选择“新增独立 API Key”。选择对应名称后点击“复制 Key”和“复制接口地址”，分别填入客户端的 API Key 和 Base URL。访问码仅用于本助手，不能登录 ChatGPT。不要把它放入网页链接、日志、源码或工单。复制操作会写入系统剪贴板。新增、重置和停用分别自动保存，无需再点“应用设置”。重置或停用只使该客户端的旧 Key 失效。退出和重新应用设置不会清除其他 Key。

### 自动保存与恢复

1. 从 1.0.2 起，点击“应用设置”会记住局域网开关、完整地址和 IP 白名单，1.0.4 起支持选择协议。要恢复为仅本机，请取消勾选并应用。点击“应用限制”保存人数、并发和队列上限。旧版本只在内存中的 Key 无法从磁盘恢复，升级前请安排客户端换用新 Key。
2. 退出并重新打开程序，核对窗口中实际监听的地址和客户端名称。用原 Key 请求 GET /v1/models 应返回 200，停用后再重启，旧 Key 应返回 401。网页需要再次配对。
3. IP 变更或 HTTPS 证书失效时，程序保留配置并仅在本机运行。请更新证书和地址后重新应用。读取安全存储失败时不加载保存的 Key，不开启局域网，不覆盖原文件。检查目录权限和原来的两份文件后再启动。若提示写入失败，本次变更未保存，重置或停用失败时旧 Key 仍有效。
4. 在窗口底部“保存位置”选中并复制路径，或点击“打开目录”。macOS 默认位于 `~/Library/Application Support/LevinConnector/settings`，Windows 位于 `%APPDATA%\LevinConnector\settings`。程序用随机生成的 `settings.key` 加密配置和全部独立 Key，密文保存在 `settings.bin`。两个文件仅供当前用户使用，无需额外密码。能同时读取两份文件的人可以还原所有 Key，请勿分享目录或密钥文件。请保护系统账户，不要复制或回滚旧配置。旧快照可能包含已撤销的 Key。移除程序前若希望撤销访问，请先逐个停用 Key 并关闭局域网。

在浏览器打开服务根地址、/v1 或 /v1/ 可查看接入步骤。显示“服务运行中”仅表示当前地址可达，页面不会查询账号和模型。其他设备使用连接助手显示的私网地址。选择 HTTPS 时，先核对、信任导出的公开根证书。127.0.0.1 只能用于运行连接助手的电脑。

窗口启动后自动读取模型，默认选中 Codex 推荐的型号。切换账号后点击“刷新”，选中型号并点击“复制模型 ID”，粘贴到客户端的 model 栏。若读取失败，先检查本机 Codex 登录再刷新。客户端会共用当前账号的额度。

本机 Base URL 为 http://127.0.0.1:17653/v1。支持以下 OpenAI 兼容接口子集，使用 Authorization 请求头中的 Bearer 访问码。服务不提供任意模型代理、网页业务技能或命令执行接口。第三方浏览器脚本不能使用兼容客户端接口。
- GET /v1/models 读取当前 Codex 可用型号，使用 data[].id 作为 model。
- GET /v1/models/{id} 读取对应模型对象，未知或隐藏型号返回 404 model_not_found。可在客户端携带有效 Key 先列出模型，再用同一 ID 读取详情，核对两者内容一致。浏览器地址栏不带 Key，直接访问模型接口会返回 401。
- POST /v1/chat/completions 支持 model、messages、stream 和可选 reasoning_effort。
- POST /v1/responses 支持 model、input、instructions、stream、reasoning.effort。input 可以为字符串或文本消息数组。
- stream=true 时返回 SSE。Chat Completions 以 [DONE] 结束，Responses 以 response.completed 结束。断开请求会取消对应任务。仅 Chat Completions 支持下述客户端函数协议。Responses 继续只接收文本。不支持上传文件、图片、音频、服务端历史或在桥接器内执行工具。
- 未授权返回 401，来源不符返回 403，参数不支持返回 400，等待队列已满返回 429。模型不可用时先检查本人登录和 CLI 版本。

### DeepSeek Harness 和函数调用（1.0.3 起）

1. 在“自定义模型 API”中选择 OpenAI Chat Completions。与连接助手同机运行时填写 `http://127.0.0.1:17653/v1`，使用连接助手为该客户端生成的独立 Key。点击“获取可用模型”，选择返回的 ID。使用私网 HTTPS 时，发出请求的运行环境须信任签发根证书。
2. 先在新会话中要求回答一个简单问题，再让客户端只读一个放有随机值的测试文件。检查工具轨迹、返回值和上下文。只让可信客户端在已授权目录执行操作。文件内容、历史和工具声明可能作为请求上下文发送给 Codex，请排除敏感信息。
3. 每轮提交完整 `messages`。使用 `tools` 声明至多 128 个 function，名称限 1–64 个字母、数字、下划线或短横线。支持 `tool_choice` 的 auto、none、required 和指定函数对象，以及 `parallel_tool_calls`。可传空工具列表。暂不支持 strict=true 或非函数工具。
4. 当 `finish_reason` 为 `tool_calls`，客户端先保留 assistant 原消息，再校验每个函数的权限、参数和业务前置条件，按客户端规则确认、执行。每个结果用 role=tool、对应的 `tool_call_id` 和文本 content 回传。所有调用都需有结果，拒绝或失败也应明确返回。连接助手只校验函数名和参数的 JSON 对象格式，完整 Schema 校验及执行由客户端承担。
5. 流式客户端按 index 合并 `delta.tool_calls`。普通无上限文本随模型增量返回。工具选择或输出上限需要完整校验，可能在生成结束后才收到内容。使用 `stream_options.include_usage=true` 时，若 Codex 报告用量，在结束标记前发送含 usage 和空 choices 的事件。用量来自 Codex 本轮统计，包含协议上下文，不是客户端计费承诺。
6. 仅支持 n=1。temperature（0–2）和 top_p（0–1）作为提示偏好传入，响应头 `X-Levin-Sampling: prompt-hint` 表示无法直接调整底层采样器。max_tokens 和 max_completion_tokens 二选一，使用 o200k_base 限制可见输出（`X-Levin-Output-Limit: visible-o200k`），不限制上游内部推理消耗。达到上限返回 length，不发送残缺的工具调用。reasoning_effort 必须是当前型号实际支持的值。
7. Chat Completions 请求限 8 MiB、4096 条消息，仍受上游模型上下文和桥接器运行限制约束。超出请求体限制返回 413。400 时请检查 error.param、error.code 和消息，修正未支持字段、错误数据类型或丢失的调用关联。不得在工单中粘贴 Key 或完整业务请求。

## 设计与实现

- certificates.go 使用 Go crypto/x509 和 ECDSA P-256 生成含单个 IP 的服务器证书。按地址保存完整版本后再切换当前版本。证书包通过 [go-pkcs12](https://pkg.go.dev/software.sslmate.com/src/go-pkcs12) 的 Modern2023 编码及随机导出口令保护，签发根私钥不参与导出。连接助手不会通过网络提供证书签发或私钥下载接口。
- landing.go 在地址和设备校验后渲染静态说明。model_picker.go 在后台通过共享队列读取模型，由桌面线程更新列表。模型详情和列表共用鉴权及目录来源，接口格式见 [OpenAI 模型详情](https://developers.openai.com/api/reference/resources/models/methods/retrieve)。
- main.go 处理网页协议、来源和配对，control.go 管理 HTTP、HTTPS、地址及 IP 范围。只使用连接对端 IP，不采信转发头。
- persistence.go 仅保存连接设置、限制及具名客户端 Key，先同步临时密文再替换文件。storage.go 使用 AES-256-GCM 随机 nonce，密钥丢失时拒绝覆盖已有密文。protect_darwin.go 和 protect_windows.go 分别限制目录权限及 Windows 用户访问控制列表。
- sessions.go 管理内存中的网页会话、按名称区分的 Key、独立取消和 FIFO 排队。api.go 编码普通和流式响应，options.go 处理参数、输出限制及用量，functions.go 关联客户端调用、校验模型结构化输出。每个请求单独创建只读临时线程。
- codex.go 使用官方 App Server 的 stdio 模式，检查 ChatGPT 登录、模型目录和线程限制，禁止网页传入可执行程序、文件、工具或 RPC。命令行版本变化时须复验。启动服务的操作系统用户和本机 Codex 安装必须受信。
- window.go 是共享界面，window_darwin.go 和 ui_darwin.m 使用 AppKit，window_windows.go 使用 Win32。程序自身无需 Node.js。
- 官方文档见 [Codex App Server](https://developers.openai.com/codex/app-server/)、[Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create)、[Responses](https://developers.openai.com/api/reference/typescript/resources/responses/methods/create)。

## 构建与验收

在 Mac 上准备 Go 1.26 或更高版本、Xcode Command Line Tools 和 Node.js。从管理前端根目录运行下列命令。同一套安装包可以部署到多个网站。

```sh
pnpm build:connector
```

也可在本目录执行 `bash build.sh 1.0.4`，省略版本时使用 Info.plist 的短版本。新版本号必须唯一，不能覆盖已有版本目录。安装程序与清单输出到 `tools/codex-connector/build/connection-assistant/`，不提交生成文件。脚本沿用 Mac 本地临时签名，正式发布前由发布方完成适用的签名与公证。若签名改变了文件字节，请在签名后重新生成清单。使用已有三份成品时可直接执行 `node assets.mjs <成品目录> build/connection-assistant <版本> [HTTPS下载目录]`。

在当前目录运行 go test -race ./... 和 go vet ./...。标准客户端检查另外使用 Node 与官方 openai npm 包，安装在独立测试目录并复制 testdata/openai-check.mjs 到该目录，设置 LEVIN_SDK_TEST 为复制后的脚本绝对路径。运行 go test -count=1 -run TestOfficialClient -v。默认使用测试数据；显式设置 LEVIN_LIVE_CODEX=yes 才会发起真实推理并使用个人账号额度。程序的 --check 参数只检查登录和模型目录，不运行窗口。

## 独立发布和下载

框架 npm 包和前端应用不携带清单、ZIP 或 EXE。使用方无需 Go 或 Xcode。静态服务单独挂载发布目录，不要放进应用 public、dist 或源码资源导入中。应用位于 /admin/ 时，同源目录为 /admin/connection-assistant/。部署根路径应用时去掉 /admin。示例如下。

```text
connection-assistant/
  manifest.json
  1.0.0/
    LevinConnector-macOS.zip
    LevinConnector-Windows-amd64.exe
    LevinConnector-Windows-arm64.exe
```

1. 先上传版本目录，再替换站点清单。保留旧目录供正在下载的用户使用。回滚时切回原清单，不覆盖旧文件。清单应禁用长缓存，版本文件可长期缓存。独立目录不要被 SPA 首页回退覆盖。
2. 默认同源。使用 CDN 时，在本站 manifest.json 顶层设置 `"cdnBase": "https://cdn.example.com/levin"`，或构建时设置 `CONNECTOR_CDN_URL`。版本文件放到该目录下的版本子目录。清单仍由站点同源提供。CDN 须允许站点跨域 GET，站点 CSP 的 connect-src 也须允许该来源。不传凭据，不跟随重定向，不支持带查询、片段或登录信息的目录地址。
3. 用户选择平台后才取清单和选中的一个文件。清单要求 pairing 为 per-origin，不能预设 origin。网页检查固定文件名、版本、字节数和 SHA-256，拒绝错误页面与篡改文件。摘要不能代替发布者签名。下载不授予配对权限，仍须用户确认数字。
4. 从管理前端根目录执行 `node scripts/check-connector-downloads.mjs tools/codex-connector/build/connection-assistant https://site.example/admin/connection-assistant/`，核对本站清单和三份实际下载。用浏览器分别检查首屏、打开对话框无请求，选择任意平台只取其安装包。检查失败时可用复制连接说明。
