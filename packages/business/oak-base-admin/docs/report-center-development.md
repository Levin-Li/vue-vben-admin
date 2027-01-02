# 报表中心前端开发指南

## Vite 接入

报表 SQL 模拟器按需启动模块线程。使用 Vite 的应用请从 `@levin/oak-base-admin/report-worker` 导入 `reportWorker`，在配置中设置 `worker: reportWorker()`，并在 `optimizeDeps.exclude` 中加入 `@electric-sql/pglite`。该配置只排除 PGlite 的 NodeFS 存储，误用时明确报错，浏览器使用内存数据库。默认 IIFE 格式不支持该线程的分块加载。先执行生产构建，再在数据集编辑页用“模拟执行 SQL”核对示例数据。若部署在子路径，需确保线程、WASM 和数据文件都可从应用的静态资源路径加载。

## 新版查询模型及公共组件

设计面向开发人员，使用主对象、关联对象、左连接、输出字段、筛选条件、汇总后过滤条件及排序等词。四个主要条件位置必须复用同一树和值编辑组件，禁止为 ON、HAVING 或 CASE 单独实现不同交互。旧业务用语仅适用于保留的兼容编辑器，不约束新版查询入口。

受控表达式采用 `{op,args}`，叶子 FIELD 使用稳定来源字段引用，重复来源使用 `via:relationId:field`；HAVING FIELD 仅引用输出 fieldId。PARAM 的 name 是报表页面变量标识，value 只允许可信类型提示（日期范围带 :START/:END）；ENV 从查看者上下文解析。CASE 的 args 为“条件、返回值”序列和最后默认值，可选 name 是短名称。LIST 表示集合，NULL 与 0 不混淆。禁止接受任意 SQL、脚本或未登记字段。保存前后必须核对类型、聚合上下文、节点规模及失效引用。

新增数据集使用 permissionModel=DATASET；不可通过改变 JSON 中 reportId 取得查询资格。ReportTrustedDesign 的不可序列化归属证明只在受信读取路径建立。为新读取路径提供有效 Scope 后打开 ReportDatasetPermissionSession 并执行查询/输出授权，预览与导出同样处理。服务端新增 ReportDatasetAccessDeniedException 表示权限撤销，HTTP 403 固定文案无权查看且不缓存。下游不要将其转换为成功空数据。

输出字段 fieldId 是授权和 HAVING 的稳定键。公共定义语义变化要更新对应字段身份并重映射依赖；仅短名变化不改变语义身份。属性组成员变化产生新的权限表达式，旧组授权不能扩大到新列。新系统按固定数据集粒度复用查询，图表仅投影；不要为了图表选字段而重复执行同一查询或在应用层重新分组。

后端基础 RBAC 扩展实现 VirtualPermissionModuleProvider 并作为受信 Spring Bean。domains 返回独立命名空间；modules 和 attributeGroups 按传入真实主体的租户、管理范围和现时权限返回候选。动作通过 VirtualPermissionActions 登记后并入严格目录，不能从客户端声明。转授仍须同有效角色覆盖查询和属性组，并检查机密等级。公共 SPI 的契约详见包内 docs/虚拟查询权限模块接入指南.md；源码索引可从 services 资源 README 进入。

测试至少覆盖：单子项组/嵌套取反/提升级删除；SUM(CASE)、CASE WHEN SUM、空值平均；连接右侧固定范围；日期端点、组织集合与必填页面变量；HAVING 失效 ID；公共引用/复制/转本地；同一查询复用及跨报表隔离；页面、查询、导出撤权与迟到响应清理。受信来源和权限能力不足时拒绝，不回退内存计算。

### 组件复用入口

组件位于 oak-base-admin 报表模块 report-center 目录，通过包发布的业务模块源码在内部复用，不宣称新的独立 npm 导出。ReportConditionTreeEditor 接收 rows/create/summary，发出 change 和 edit(row, rollback?)；新增编辑取消需调用 rollback。ReportQueryBoolean 接收 modelValue/fields/variables/scope，发出 update:modelValue；字段目录决定可读取值类型和显示名称。ReportQueryValue 使用同样字段和变量目录，ReportQueryCase 在已有弹窗中嵌入，不新建第二层根分支弹窗。只读引用传 disabled，不得保存变更。验证注册在 report-query-validation 的当前数据集作用域，弹窗销毁时卸载，避免未显示草稿阻止保存。最小用法是 ReportQueryBoolean v-model="dataset.whereExpression"，传入字段类型目录和页面变量目录；不要传可执行文本。


## 统计计算边界（强制）

设计器只提交结构化字段、条件、步骤及其依赖，禁止提交任意 SQL。数据库完成全部业务运算和最终排序后才分页。不得在浏览器执行集合运算、分组、业务比例、套打合计、二次排序或翻页拼接。图表只用完整统计结果，禁止局部重算分母。预览、运行、导出须使用同一后端计划；来源、能力或权限不足时显示拒绝原因，严禁展示未完成计算的原表。允许标题排版、坐标映射、颜色、精度显示及文件编码。

## 多步骤查询与兼容性

- 报表保存结构使用 combine 和 steps。queryOnly 为 true 的 TABLE 仅作数据依赖，保留数据集引用和共享参数绑定。计算布局、图表导航、打印和取数时必须排除隐藏节点。未指定 dataSourceId 和 __system__ 都指内置来源。禁止把跨库查询拆为多次取数再在客户端关联。
- 运行时 page.combinations 中每条依赖都必须明确提供 database 等于 true。该值由服务端生成，不能写入草稿代替能力声明。校验权限和依赖后，按节点收集共享、私有和整页必填参数，禁止把局部输入提交给无关组件。来源筛选变化必须使所有下游图表重新查询第一页。目标的排序、翻页、刷新和下载只请求目标结果。
- 保持预览与运行定义一致。预览到某一步只截取计划定义中的步骤，不截取输入行。隐藏组件不能直接查询。回归应证明百万条统计结果也只请求一个最终页，验证旧服务拒绝、受限列、缺失参数、条件传递、跨库与循环拒绝、有效限榜、隐藏节点清理和普通 Excel 无额外来源请求。
- 先配套升级服务端及前端，再保存带隐藏依赖的报表。若要回退，请先保留新定义，并切换到旧版本可识别的报表快照。禁止恢复浏览器计算作为降级路径。

## 查询生成与统计回归

以保存的结构化模型为依据，预览同样先校验模型。内置对象可使用 JPA Criteria 或参数化 JPQL，非实体模型可生成参数化 SQL。标识由有权映射解析，常量按出现顺序绑定。不得把用户文本作为可执行语句。统计留在数据库中执行。

测试应覆盖同表两条关联、指标独立筛选、逐条公式、首个非空值、无匹配值、统计后筛选和排名。尤其检查平均值拆分和重复引用指标时的参数数量与顺序。按用户操作分组核对设计、保存、重开、预览和导出。

## 简单易用与业务用语

按“看什么、怎么算、看哪些”组织操作。默认只展示最常用的选择，完整条件判断按需展开。高级编辑也要能用日常语言读懂。界面优先使用报表数据、主要业务对象、关联数据、分组字段、统计指标和统计方式。用“先汇总再关联”“条件判断”“取第一个非空值”“统计后筛选”“去重计数”“只显示前几条”描述操作。关联说明保留哪些记录，分析直接说明排名、累计、同比或环比。技术名称保留在开发文档中。不要要求用户输入数据库语句。验证默认关闭、开启、回显、取消、空结果及旧定义。

## 二次开发与验证

内置业务对象使用 JpaEntityDirectory 读取当前持久化单元结构，不将原始元模型或未授权字段发送至客户端。报表与工作流各自筛选可用对象。同步入口必须通过 Spring 代理调用，不允许在同类中直接调用加锁方法。只向任务提交服务端核验的来源和版本。不得缓存用户授权、连接凭据或查询结果到库表模型中。

验证时覆盖同一 ID 并发、不同 ID 并行、失败保留旧模型、撤销授权、切换连接和禁用后的旧任务回写。新增字段由 JPA 映射，沿用部署环境的结构管理策略，关闭自动更新的环境不会自动补列。

## 业务口径检查

分开验证状态、币种、时间归属以及统计单位。退款归属原订单期还是实际退款期须明确。关联后核对零记录、重复记录和机密等级。测试金额展示时同时验证长尾零、极小非零小数、负数及原始导出值。

## 性能与设计回归

压力测试仅在专用验收库通过服务创建虚构记录，按批清空测试会话缓存，在事务结束后回查。确认容量及授权后再提高样本数。记录样本写入、基准计数、报表读取、浏览器往返的独立耗时。只读通用计划无法看到另一个未提交事务的实际行数。

检查字段搜索后拖入统计、清空搜索保留选择、同名关联区分、分支类型提示。文件读取验证非整页尾批、跨页顺序、当前页单独读取及权限复核。

## 实时报表回归要求

保留旧定义缺省查询方式。测试自动连续输入、手动提交、清空、离页和未提交时的文件按钮。个人偏好沿用用户设置服务。错误提示只匹配已知业务消息，未知错误使用固定提示。

文件分批请求沿用同一 transferId，交付前用 verifyOnly 复核。切换身份、字段、参数或版本后旧批次不得继续。不要把传输页用作业务计算输入。验证交叉表时同时核对实际语句数、原始空值、去重及平均，禁止用子层级数值相加代替数据库汇总。

## 打印扩展

在 ReportPageDesign.printTemplate 中定义模板，组件 printOptions.columns 以稳定字段标识保存列宽、重复与禁印。设计端按模板版本保存，运行端按 outputFieldIds 解析，禁止从未经筛选的原始行生成打印数据。模板变量使用固定名称替换。新增变量、列类型或布局时需补齐校验、权限过滤、分页及文件回读测试。

前端依赖 jsPDF、svg2pdf.js、ECharts 和 @yudaocode/univer-pdf-fonts。中文采用 SIL OFL 1.1 授权的 Noto Sans SC 静态字体。部署须包含 Worker、字体与许可文件，允许同源字体加载，保持按需加载。预览中可查看字体许可。导出以字体可用字形为限，通用打印不保证所有生僻字及彩色表情。验收至少覆盖受限列、跨页表格、页码选择、取消和下线后拒绝下载。

## 条件格式和收藏扩展

组件 formatRules 最多 32 条，每条最多 12 个条件。fieldId 为稳定输出字段标识，type 取 TEXT、NUMBER、DATE、DATETIME、ENUM 或 BOOLEAN。tests 中 op 为操作符，values 为字符串数组，other 可指向同类比较列。match 使用 ALL 或 ANY，scopes 支持 DETAIL、SUBTOTAL、TOTAL。颜色使用六位十六进制，效果支持 NONE、BAR、GRADIENT。无需格式时省略该数组。不得从未授权字段构造提示、样式或工作簿。

个人方案使用 UserPersonalSetting 的个人作用域，分类为“报表筛选方案”。快照包含发布版本、可见字段和选项签名、参数和可选布局。修改时使用乐观版本，保存后重新读取核对。不要把方案值当成可信授权条件。涉及参数改名、字段撤权、旧版本和默认方案失效时，验证不会自动放宽查询。

## 分组映射协议

组件可选 interactions 数组，最多 32 项。每项包含 fieldId、target、key 和 mode，分别指分组字段、目标组件、目标私有参数、操作类型。DRILL 对应普通明细表，LINK 对应联动更新。两者都使用单一等值参数，支持文本、数字、日期、日期时间和布尔值。条件不得位于任意匹配或嵌套条件组。目标参数不可重复使用。示例为 `{"fieldId":"region","target":"list","key":"area","mode":"DRILL"}`。

设计使用稳定字段标识，运行时按 outputFieldIds 定位，不能用显示列标题或格式化数字反推条件。汇总值、日期分组标签及自定义公式不会自动转换为明细查询表达式。扩展时验证空值、权限变化、切换维度、旧请求覆盖、恢复原值和导出的一致性。export 和 slice 只返回数据，禁止服务端生成 Excel。

## 扩展表格透视

按 rowIds、columnIds、metricIds 依次拼接得到 selectedFields，使用稳定的 fieldId。明细字段按分组维度处理。rowTotal 控制总计行，columnTotal 控制总计列。position 可取 START 或 END，digits 可省略或取 0 到 12。interactive 默认关闭。未定义 pivot 的表格沿用原有协议。

处理响应时用 levels 中的 axes 定位维度，指标按可见投影顺序读取。轴索引从零开始，空数组表示全局总计。禁止按显示文字识别合计或从下级单元格相加推算。扩展时覆盖真实空值、部分指标不可见、临时换轴、跨页汇总、合并表头和动态列超限。

## 分页与窗口扩展

运行请求 slice 包含报表、组件、版本、请求标识、筛选、字段选择、页码和每页条数。普通分页上限 100，导出批次上限 1000。cancel 仅对当前主体在当前实例上的请求生效。读缓存仅在相同刷新标识、授权范围和查询条件下短时复用，单实例最多 64 项，存活 3 秒，导出和诊断跳过缓存。多实例部署应使用会话亲和保证取消和短时复用效果。

字段 analysis 的 kind 支持 YOY、PREVIOUS、RUNNING、SHARE、RANK、DENSE_RANK、ROW_NUMBER、MOVING_AVG、LAG、LEAD。orderId 指定时间或顺序维度，partitionIds 指定排名和占比分区，mode 决定对比期值、差额或增长率。扩展时验证跨年、断档、空日期、零值、并列、字段撤权和导出一致性。计划诊断仅对当前受信查询生效，不覆盖部署已有检查器。

## 扩展关联及预览

joinRules 以已登记的关系标识为键，mode 取 JOIN、SUMMARY、EXISTS 或 NOT_EXISTS。conditions 只接受有类型的匹配条件。via 指向字段角色，reduce 记录内层聚合，aggregation 记录外层操作。跨表公式节点只使用已授权且不歧义的来源及字段。调整时同时检查来源范围、字段输出和脱敏、引用保护、共享副本、聚合放大及最终裁列。当前设计预览仅用于同步只读调用，禁止在回调中异步继承工作快照或调用保存和引用触碰逻辑。

## 扩展表达式能力

字段 formula 保存操作树，formulaType 为 DECIMAL 或 STRING。BASE 引用当前列计算结果，FIELD 引用同一来源的目录字段，NUMBER 和 TEXT 接收字符串常量。UNIQUE 为去重计数，CALC 表示公式内已有汇总。分组路径 groupPath 只描述逻辑层次，filterMatch 控制明细条件组合，period 和 days 指定自然时间范围，compareField 引用同来源字段。

新增函数时同时验证内置与外部编译、投影和统计条件重复出现时的参数顺序、脱敏依赖、展示类型、精度和导出。避免无显式精度的数据库十进制强制转换造成提前舍入。检查空值、零分母、跨月边界、未知字段和超出嵌套限制的输入。

## 统计后条件及优先级

数据集 having 列表按 fieldId 引用已有汇总指标，havingMatch 为 ALL 或 ANY。比较符 EQ、NE、GT、GE、LT、LE 使用字符串 literal，IS_NULL、NOT_NULL 不传值。字段 sortPriority 范围为 1 至 64，同一数据集不得重复。nulls 使用 FIRST 或 LAST，两者都要求已设置 sort。保留原定义时允许省略优先级与空值位置。

扩展聚合函数时同时核对结果类型、参数绑定、隐藏指标、重复关联保护、排序顺序与导出。数据库不能直接汇总时必须拒绝执行统计后条件，不得抓取明细模拟。

## 扩展字段筛选与计算

操作符变更需同时核对快速编辑、高级编辑、保存校验、运行及导出。IS_NULL 和 NOT_NULL 不接收值。ONE_OF 和 NOT_IN 使用 literals 字符串数组，IN 保留给授权组织。单值比较使用 literal 或 parameter。禁止把用户文本作为表达式。新增操作符应测试类型错误、失权、边界值和条件切换后旧值清理。

计算列在字段上使用 branches 与 otherwise，或使用 coalesce 字段标识序列。每个分支以 ALL 或 ANY 组合当前对象的条件，按顺序返回 FIELD、VALUE 或 NULL。分支最多 12 个，每个最多 8 个条件。服务端按受信类型转换值，CASE 和 COALESCE 使用数据库投影。无法在当前数据库执行时应明确拒绝。

## 新建和复制

列表通过 createBasic 新建，复制使用 ReportCopyService.duplicate，版本和范围依据原记录。只传递版本选择和必要业务参数，禁止通过客户端提交源设计、菜单或操作者。按返回的新标识进入设计，切换登录身份时关闭旧复制弹窗。

## 快速配置扩展

保留后台数据集及组件协议。新选择器从当前目录生成选项，使用公共拼音搜索，不能把仅供条件使用的字段用作输出。新增统计方式需要同步核对原始字段类型、空值、分组、图表类型和导出。对照空报表、已有数据、嵌套取消和授权变化四种情况。普通字符串字段可能带空 choices 数组，只有枚举和布尔字段使用选项输入。

下游项目应通过本包声明的公开入口集成报表页面和接口，并遵循[模块使用与二次开发规范](MODULE-DEVELOPMENT-STANDARD.md)。不要依赖未公开的内部组件路径、通过前端条件代替服务端授权，或将示例预览结果当作业务数据。

通用 AI 业务技能不提供报表数据源及共享数据集服务；相关配置通过报表中心专用管理流程操作。该前端范围限制不替代服务端权限校验。

服务端目录负责提供受信来源、字段及关联；页面只能配置已登记项目，不能提交 SQL、脚本、主体或授权范围。扩展字段、关联或聚合时，应同时核对服务端数据类型、每来源数据范围、左连接空值和聚合粒度。本项目实体的设计输出字段与最终输出按服务端字段权限过滤，条件和计算不受输出过滤影响；外部数据库沿用数据源及报表授权。管理员仍须审查汇总结果的间接信息。

扩展运行页面时应保留布局树的有界验证、图表字段标识和投影顺序，以及页面条件和图表条件的明确归属。新增筛选类型须同时验证服务端可信类型、组件依赖、过期响应和导出参数；不得按同名参数自动联动，也不得以客户端校验替代服务端权限或数据范围检查。旧快照没有新字段时须保持原布局和默认投影语义。

图表维度与指标选择仅提交已发布配置中的字段标识；查询及导出由服务端重新校验。投影顺序可由查看者调整，但排行排序优先级及并列兜底顺序来自数据集字段定义；扩展执行器时须保持普通查询、事实去重和外部查询的一致性，并覆盖空值末尾与旧快照。

接入或升级后至少验证菜单授权及撤权、身份切换时的过期响应、草稿版本冲突、已保存数据预览、导出上限和多表数据隔离。接口默认装配；创建和复制对同一登录令牌共用七秒 Redis 限制，429 响应可稍后重试；连接中断等结果不确定时应先核对列表，不得将其视为跨客户端持久化去重。

布局样式配置随布局节点保存并由服务端验证、投影；宽高和对齐字段缺省时保留旧行为，子项间距缺省为 12 像素。布局标题仅在子树没有图表引用时显示。装饰性图表为静态声明式组件，运行时不得查询数据集；文字按文本渲染，图标使用固定允许列表，图片与背景共用受限 PNG/JPEG 验证。扩展时应同步设计校验、运行投影与预览，禁止引入任意 HTML、图标地址或外链。


## 卡片高度契约

网格组件的 `heightMode` 可设为 `AUTO`（缺省）、`REM` 或 `FILL`。仅 REM 同时提供正的有限数字 `heightRem`，例如 `{"heightMode":"REM","heightRem":42.5}`。其余模式省略该字段。服务端拒绝非法组合。旧版 FIXED 网格按原卡片行高和最小高度折算为 rem，查询和预览不会重写历史版本。position.height 继续用于网格占位及画布坐标，不能写入小数 rem。自由画布仍按原坐标显示。需要配套更新服务端报表契约、实现和管理前端，先升级服务端，再启用新增高度选项。原有身份、租约、可见字段、发布权限及版本检查不变。

## 布局 JSON 扩展

横向容器 layoutMode 支持 WEIGHT、AUTO、WRAP，minColumnWidthRem 默认 24，maxColumns 为 1 至 12，rowGapRem、columnGapRem 为 0 至 16。节点宽度使用 widthMode，容器或组件高度使用 heightMode。模式为 AUTO、REM、PERCENT、FILL，指定值仅携带对应的 widthRem、widthPercent、heightRem 或 heightPercent，百分比大于 0 且不超过 100。可选 minWidthRem、maxWidthRem、minHeightRem、maxHeightRem 必须为正数。新模式与同轴旧尺寸互斥。仅饼图支持 pieStyle.type 为 PIE 或 DONUT，空心比例用 holePercent。上线时先更新读写这些字段的服务端，再启用新版设计器。

## 新增的可选设计字段

BAR、LINE、PIE 组件支持数值 aspectRatio，例如 1.5。横向布局节点支持 breakpoints 数组，例如 `[{"maxRem":48,"columns":1},{"maxRem":80,"columns":2}]`。maxRem 范围为 1 至 10000，columns 为 1 至 12 的整数。省略两个字段沿用原布局。先部署支持新字段的服务端再开放编辑。无需修改数据库表。

## 复杂报表扩展约定

新增配置必须同步人工编辑、助手操作白名单和参数说明、服务端校验、授权投影、预览及回归。必须从空白人工创建并核对助手修改，反向验证助手创建和人工修改。使用稳定标识，禁止传入整页替换、脚本、凭据及关闭范围的模型参数。未验证的导出和打印行为需显式说明。

助手先调用 report.catalog 的 section=operations 获取格式。operations 为 JSON 数组字符串，可指定 dataset、dataset 与 field、component、parameter 或 page。set 仅列变更属性。示例数组为 `[{"dataset":"d","field":"m","set":{"analysis":{"kind":"MOVING_SUM","orderId":"month","span":3}}}]`。对象属性整体替换，位置支持局部修改。保存前复核 ID 与依赖，禁止自动扩大权限。

## 业务分析与指标操作

1. 通过 report.catalog 查询 section=operations 获得场景和字段职责。新建时提供 name、source、recipe，外部表额外提供 connection。recipe 是 JSON 字符串，例如 `{"scenario":"财务利润","year":2026,"startMonth":4,"fields":{"date":"paidAt","amount":"amount","cost":"cost","area":"region"}}`。示例字段必须替换为真实目录标识。助手可继续调整生成的组件。
2. 已有嵌套配置可使用 operations 中的 at，例如 `{"component":"main","at":["sheet",0,0],"set":{"text":"本年收入"}}`。序号从零开始，只可修改现有非标识属性。省略 at 时沿用原有整项设置。程序拒绝受保护属性、越界和原型链。操作必须通过当前版本校验及用户确认。
3. 页面 metricLinks 按计算顺序设置 dataset、target、left、right 和 op。计算方式支持 ADD、SUB、MUL、DIV、RATE。普通表格 treeFields 按分组顺序保存展示字段 ID。自由格式 COLUMN_SUM 使用 field，ROW_VALUE 使用 field 和从 1 开始的 row。运行时按服务端实际返回的投影定位列。联调至少核对负利润、零分母、跨年月份、不完整分页和撤权场景。

### 公共枚举筛选依赖

filterLayout.cascades 每条规则包含 parent、child、when 和 allow，引用公共枚举参数键、一个父值和允许的子值列表。每个子项只允许一个父项，使用子条件的组件同时绑定父条件。服务端依据可信枚举声明检查映射，在查询时复核组合。开发时同时验证清空父值、失效子值、循环、重复和跨组件缺失依赖。

### 配置目录维护

通过 report.catalog 的 section=schema、keyword 和 page 查看嵌套配置结构。说明只包含静态属性，不赋予写入权限。开发时运行 node scripts/report-schema.mjs 检查变动，确认安全范围后才用 --write 更新助手说明。现有公共筛选仅在同连接同主对象的映射唯一时继承，无法判定则中止添加。

### 结构操作与校验失败

1. 复制图表可提交 `{"component":"trend","copyAs":"trendCopy"}`，复制数据集使用 dataset。按列表重排使用 moveTo 和从零开始的序号，删除使用 remove=true。这三个动作独立于 set，不能与其他动作写在同一项。复制后检查独立的私有参数。循环或失效依赖应在预览前拒绝，客户端声明不能赋予数据权限。
2. 只对未写入的参数错误或确定性派生计算不一致返回可纠正提示。管理助手最多重新规划一次，必须重新预览和确认；不得在写入结果不明时自动发起二次保存。空白草稿、版本冲突以及查询权限变化均要求按当前记录重读。

## 快捷统计与编辑边界
快捷制图与手工编辑共用报表设计和后端执行。quick-chart 解析授权目录中的字段和关系，生成可见维度、可见指标及可能仅供汇总筛选的附加字段。group1、metric1 等标识按输入顺序从 1 开始，排序先定位可见字段，再写入 sort 和 sortPriority。只有显式限榜才写入 limit。多维柱状图使用原图表选择模型，交叉表用原行、列与指标轴；不对浏览器样本再计算。

quick-edit 在副本上验证批次。新增条件以 AND 连接原条件整体，原 OR 分支不摊平。按下标修改保留分组路径。维度和指标数量变化后，以来源、字段、粒度和聚合方式重新定位原排序；找不到时拒绝并要求明确处理。共享或含高级配置的查询仍受原编辑器限制，修改被多图使用的数据集仍要检查复制权限。quick-chart-panel 使用实际输出列、版本、权限及完整性核对结果。使用示例见[多维统计与排行](report-center.md#多维统计与排行)。

条件组使用“全部满足／任一满足”按钮切换，语义仍是 AND/OR。添加及删除菜单复用 Ant Dropdown，queryMenuPopupContainer 将菜单挂到当前 ant-modal-content，普通内嵌树回退当前文档 body，保留标准边界翻转与界面缩放衔接；禁止把绝对定位菜单留在树的 overflow 容器中。


`report-query-value-picker.vue`提供展开的字段、固定值、变量及分支/函数分区，复用`filterCatalogOption`公共拼音匹配。条件对比使用`report-query-boolean.vue`，所有调用方共享字段类型、中文操作符、取反与嵌套树语义。新增调用方不得复制一套条件编辑器。

`save-preview-dataset`事件携带数据集ID和5/10条数，由报表设计页保存、回读并绑定版本查询。禁止在编辑器内直接调用未保存定义的取数接口。新版默认隐藏旧编辑器代码；`legacyDatasetEditor`仅供兼容入口验证，不用于正常新版页面。

## 条件生效规则与交互投影

结构化 SQL 布尔节点可附加 enabledWhen。条件组使用 AND、OR 和单子项 NOT。比较节点首项只能是 PARAM 或 ENV，name 必须为声明的参数键或受信环境变量标识。其余参数是 TEXT 常量，由变量类型解释。NOT_NULL、IS_NULL 不带常量；EQ、NE、GT、GE、LT、LE、CONTAINS、PREFIX、SUFFIX 使用一个常量；BETWEEN、NOT_BETWEEN 使用两个；ONE_OF、NOT_IN 支持多值。日期范围整体支持有值和无值，选择开始或结束端点后按对应日期精度比较。字段、脚本、任意函数及递归 enabledWhen 禁用。旧定义缺省始终生效。

```json
{"op":"GE","args":[{"op":"FIELD","name":"orders:amount"},{"op":"PARAM","name":"minimum","value":"NUMBER"}],"enabledWhen":{"op":"NOT_NULL","args":[{"op":"PARAM","name":"minimum","value":"NUMBER"}]}}
```

前端只发送结构。后端 ReportActivation 按规则及实现版本缓存不可变谓词和展示文本，常量按声明类型复用。缓存上限 512 项，每条规则限制 8192 个序列化字符、12 层嵌套、128 个判断或逻辑节点，每组最多 64 项。请求变量仅在本次上下文缓存。ReportManagementInfo.activationExpressions 为只读调试文本，rule 表示受控比较操作，前端不执行文本。模拟按结构求值。保存校验覆盖未生效节点，业务 SQL 绑定前按请求裁剪。无有效关联时拒绝查询。

chartSelection.allowMetricSelection=false 固定 defaultMetrics 的顺序和成员。交互查询必须在选定维度和指标内投影，不能复用不同粒度的数据。固定组件仍保留原投影。配置变更应覆盖内置编译、外部查询、共享引用、导出、权限撤销和异常分支。使用 ReportActivationTest 及独立回环 PostgreSQL 的 ReportQueryDesignerPostgresTest 回归。不要将业务 SQL 或运行参数日志写进产品接口。

## 动态模型直接读取

ReportModelSources 从同步快照的模型字段与记录系统字段建立目录，保留字段标识和类型。ReportScopedSqlDataset 只向 DataModelService.reportReadPlan 传入主体、模型键和空参数集。保留原方法签名，非空参数被拒绝。调用方不得自行读取模型物理表，也不得把报表同名参数转交给模型记录接口。

DefaultDataModelService 复核启用、可见性、QUERY 动作、记录范围和字段组。目录和执行采用同一列授权逻辑，角色不会自动获得同组但未被原授权覆盖的字段。按行限制的列通过数据库条件投影，后端独立追加隐藏条件。报表负责在受权输入上编译业务条件与聚合，结果在数据库中排序和分页。记录管理仍按原有接口契约接收 queryValues。升级时核查同名参数和原组合过滤的依赖，按使用指南补齐报表条件。

隔离回归使用 DataModelReportReadPlanPostgresTest、DataModelConditionTreePostgresTest、DataModelOperationDefinitionPostgresTest 和 ReportQueryDesignerPostgresTest，覆盖显示列、同名参数、撤权、隐藏条件和授权计划。模型表只能在仓库批准的独立测试库内通过正常模型服务创建和清理。

## 离线地图数据与再分发

中国分区、地理热力、涟漪和飞线共用 [Supeset/China-GeoData 的省级边界](https://github.com/Supeset/China-GeoData/blob/main/geojson/china_province_full.geojson)。底图随包提供，浏览器在本地匹配地区，不调用在线定位服务。可在断网状态向图表传入一行“华东”和数值，核对江苏、山东边界悬停均显示同一条华东记录。大区点位仅为示意中心，不能解读为城市坐标或省级统计。地理热力打印采用矢量渐变，重叠点的颜色与屏幕位图可能略有差异。

分发包含底图的包及其副本时保留下列版权声明和许可全文。对外发布地图前另行核实底图版本、展示范围和适用的地图审核要求。此处仅记录上游许可，不提供审图证明。

```text
MIT License

Copyright (c) 2025 圈集

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 图表主题继承

新增图表时省略 `visual.chartTheme` 和组件 `background`，使它们分别继承 `styleDefaults.chartTheme` 和 `styleDefaults.chartBackground`。单独覆盖时只写对应字段，恢复继承时删除该字段。明确指定透明属于覆盖。未指定图表背景时使用有效主题的背景。不要将解析后的默认值写回组件。保留已有单图颜色及条件高亮。

使用报表设计权限在页面样式调整方案。高级自定义仅导入不超过 64 KB 的主题 JSON，按白名单提取受支持属性，不执行示例脚本。前后端配套升级后，给两张图设置共同主题，仅覆盖其一的背景，保存并重新打开预览，检查另一张随公共背景改变。无效的主题参数应被拒绝，原配置保持不变。

## 日期边界和草稿校验

比较操作沿用 BETWEEN、NOT_BETWEEN 等既有操作码。参数端点使用 DATE_RANGE:START、DATE_RANGE:END 或日期时间对应标记，实际类型由服务端声明决定。纯日期上界以次日零点排除式比较，精确时刻保留原有精度。禁止通过比较兼容改变函数、分支或授权条件的值类型。

未关联图表用空字符串表示 dataset，bindings 为空对象。不能伪造不存在的数据集或携带已失效的字段引用。仅草稿允许延后关联。已保存草稿的预览使用无查询文字组件，提审仍检查原始定义。联调时混排已绑定和未绑定图表，验证未绑定图表不发查询，关联后可返回正常结果。

## 固定展示的字段适配与点击筛选

前后端须使用配套版本。图表的 chartSelection.displayMode 为 AUTO 时跟随数据集，为 MANUAL 时保存设计者的选择。两种模式的候选与默认字段相同。多维图表允许按原顺序选取 defaultDimensions 的非空子集，保留排行必选项和完整的 defaultMetrics。旧的可切换配置不带此属性，继续使用原有授权校验和查询语义。运行页根据 fixedDisplay 区分固定展示，从 filterableDimensions 读取可直接筛选的分类标识。

查询、预览、分页和导出共用 selection。点击筛选时同时传 filterField 和 filterValue，清除时省略两项。字段必须是已授权的默认分类标识，值为非空字符串，最长 256 个字符。服务端从当前设计解析来源、字段与类型，使用参数化等值条件，仅修改本次执行副本。不可筛选、字段无权限或无效值会被拒绝。不允许传属性路径、运算符或查询表达式。标题标签默认全选，恢复有效收藏时使用已存组合。筛选字段可暂时退出分组，原筛选仍生效。明细按原查询逐行投影。统计查询仅移除本次取消的可切换分组，保留其余分组和计算依赖，由数据库按新的分组计算。旧服务端会拒绝维度子集，升级时先更新服务端。验证时分别用同一分类的两条数值记录和求和查询，对比点击、清除、导出的行数及数值。
