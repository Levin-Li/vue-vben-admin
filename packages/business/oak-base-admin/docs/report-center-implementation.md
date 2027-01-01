# 报表中心前端实现说明

## 正式版本与独立上线

列表进入设计时，`report-list-return.ts` 通过 `captureListView()` 取得普通列表的一次性内存快照。仅在同一授权上下文直接返回原完整路径时，重建的列表才通过 `initialListView` 在首次查询前恢复筛选、排序和分页。已缓存的列表只刷新数据。查询值不进入路由或浏览器存储。

设计器的历史下拉按需取数，编辑器保持挂载，正式版本使用独立的只读运行视图。管理列表点击历史入口才加载 `report-center/report-version-dialogs.vue`，通过 `design-versions` 显示正式编号、精确到毫秒的审核时间、变更说明和审核描述，按当次权限提供预览及回滚。列表和详情分别读取 `onlineApprovedAt`、`latestApprovedAt` 和 `baseApprovedAt`。预览页面、图表查询与分页请求携带同一个 `historyRevision` 和并发条件，切换身份或关闭后丢弃旧响应。

设计器提供“保存”“保存+预览”“保存+提审”。“保存+预览”仅在有修改时写入，校验回读的报表、归属、乐观锁、修订号及设计内容后才查询。整页预览窗口可以提交当前有效的草稿审核，局部、过期及只读预览禁止提交。通过“分辨率与兼容检查”打开 `ReportViewport`，切换视口沿用筛选和实际结果。

设计器先读 `getDraft`，待审时不申请租约。没有草稿时用 `designVersions` 选版，确认后调用 `startDraft` 并回读。保存走 `saveDraft`，未保存的修改和变更说明经 `saveAndSubmit` 一次提交，已保存内容经 `submitReview` 提交。审核动作分别调用 `rejectReview`、`approveReview` 或 `approveAndOnline`。联合操作由服务端事务执行，前端不串行补做第二次写入。

`onlineVersions` 提供可选快照，`online` 与 `rollbackPublished` 按所选快照切换线上，`offline` 单独下线。升级需配套完成服务端正式版本存储及存量版本迁移。可运行 `pnpm run check:report-types` 与 `pnpm exec vitest run report-designer.test.ts report-review-page.test.ts report-management.test.ts`，再按[使用指南](report-center.md#从设计草稿到正式上线)核对授权、菜单和实际数据。

## 查询定义与权限实现

report-query-dataset.vue 组织四页签及独立连接/表达式弹窗。report-condition-tree-editor/node 是公共树控件，report-query-boolean 是 op/args 适配器，report-query-value 和 report-query-case 递归编辑取值、函数及分支。旧 groupPath/negated 路径由 report-logic-editor 适配同一树；未分组的历史身份条件仍独立相与。新增条件自动编辑，取消恢复添加前快照。图表、数据集、页面变量各有取消快照，数据集独立确认后同步图表会话，取消图表不丢数据集。

ReportQueryExpressions 收集/校验输出、WHERE、HAVING 和 ON 的受控表达式与变量。ReportFormula 统一 op/args 语义、参数化常量和类型校验；结构化表达式上限 32 层、512 节点。ReportQueryProjection/Joins 生成 JPQL，ReportExternalQueryCompiler 生成绑定 SQL，HAVING 展开输出表达式及其参数而非依赖数据库 SELECT 别名。日期范围变量选择开始/结束端点，集合变量在 IN 内绑定；空集合与授权“全部”有不同语义。无业务条数限制不取消传输页和执行超时保护。

ReportTrustedDesign 保存不能由客户端 JSON 构造的报表归属证明，ReportDatasetPermissionSession 将权限范围绑定当前请求作用域。ReportDatasetPermissions 以 reportId+datasetId 创建查询动作，属性组标识包含报表、数据集、组名和输出成员 ID，避免组成员变化沿用旧授权。ReportPermissionModuleProvider 经标准 ReportDefinitionService 分页加载受当前分配人租户/组织/领域范围约束的元数据，不逐报表补查业务数据。

基础 services 的 VirtualPermissionModuleProvider 是动态模块 SPI，VirtualPermissionActions 与严格权限目录共用版本锁。RbacResServiceImpl 并入统一资源模块和权限分组，BizRoleServiceImpl 在保存前重新加载并核验同角色查询+字段组、数据范围、机密等级和现时可分配目录。客户端不能注册动作或指定可信报表归属。完整目录刷新可替换，运行查询闭包只合并，避免部分数据集读取撤销其他数据集动作声明。

ReportDatasetRuntime、ReportExternalRuntimeTarget/Plan 和运行编排器在真正查询前检查查询动作及输出分组。缺查询授权抛 ReportDatasetAccessDeniedException，HTTP 层固定返回 403、no-store、无权查看，不泄露数据或内部资源标识。页面生成受限标志，前端使用整卡遮罩；已有页面收到撤权响应也清空状态。源预览独立保留原来源 ACL，不以伪造报表 ID 绕过。

ReportReadWindow 按同刷新、授权上下文、数据集版本、有效参数、业务条件及最终页窗复用数据库读取，最长 120 秒并受容量约束。新版查询固定数据集粒度并一次读取所需输出全集，再按图表授权/选择投影；不在浏览器二次计算。公共版本冻结和本地字段 ID 映射继续沿用原标准服务，复制重新校验关闭范围条件及参数类型。

验证入口、隔离替身及证据见源码 OpenSpec 的 verification.md；生产部署、构件发布和真实业务库授权不属于本次验收。使用、扩展入口见同包使用及开发指南。


## 条件统计实现

快捷入口与高级编辑共用 branches 和 otherwise。单分支命中返回原字段，否则为空。已有复杂判断按原定义回显。ReportCaseExpression 解析条件、候选字段和常量，ReportQueryProjection 在内置来源上先构建逐条表达式再放入关联子查询。ReportExternalPlanBuilder 从已保存字段模型构造执行计划，ReportExternalQueryCompiler 在 PostgreSQL 关联汇总内部生成相同计算。

按条件分类后，全组排名与占比不需要在分析表达式里重复引用分组表达式。需要分区、时间排序或稳定逐行编号时，继续要求普通分组字段。

## 数据源模型同步实现

ReportSourceModelJobs 每天北京时间 03:00 按 ID 每批选取 50 个启用来源，列表与任务摘要不加载完整模型。事务提交事件和管理页通过有界队列提交。ReportSourceModelWorker.syncMetadata 使用公共 @DistributedLock，键为首个参数数据源 ID，立即尝试获取并自动续期。锁服务不可用时不执行同步。配置变更触发的自动任务若与旧任务竞争同一把锁，在 31 分钟内有界重试，每次重新校验启用状态与版本。短事务按版本及归属更新状态，外部读取独立进行；成功时一起写入 tableMetadata 与 lastSyncTime，失败时仅更新状态和固定原因。

ReportExternalCatalogAccess 读取持久化模型，每次请求复核来源与权限。ReportExternalMetadataReader 在外部执行前后复核引用表，拒绝不匹配的结果。表、字段与主键等仍受元数据读取器的规模及超时限制。

## 经营报表显示

describeReport 解析枚举名称和多选值，关联条件按右侧对象解析。formatReportCell 只在普通表格使用，按十进制字符串保留全部有效位。工作簿和其他输出沿用 formatReportNumber。

## 搜索及传输实现

快捷设计用已有字段目录和拼音匹配函数过滤当前可达的字段。搜索结果临时展开，不改变用户原先展开的路径。分支编辑复用固定值和动态操作数校验。ReportReadWindow 在内置文件读取时暂存一个数据库批次，按原有位置拆出传输页。权限复核和读取后续页仍使用原有凭据。

## 查询复用与分批传输

ReportMetricBatch 合并符合条件的内置指标，按各自原列位置返回。ReportReadWindow 隔离刷新和授权上下文。ReportPivot 按数据库返回的分组标记拆分层级。复核时重新检查权限及查询定义，外部来源通过零行查询复核访问，不重新传回交叉表。

后台工作簿和打印通过 transferId 关联批次。首请求在同一读事务内准备单组件后续页，浏览器逐批接收。ReportTransfer 在当前进程保存最多五分钟，单次暂存估算上限 32 MiB，进程合计 64 MiB，每人最多 16 个带数据的任务。最后一页交付后释放数据，保留复核凭据至到期。多实例部署需让后续请求落回原实例，重启或切换实例后须重新生成。

## 浏览器打印和 PDF 实现

ReportPrint 负责模板校验和展示列投影。前端 print-read 按组件读取有权结果，每批最多 500 行，交叉表沿用已有受限汇总结果。print-layout.worker 计算行高、换页和分栏。ECharts SVG 与文字、单元格共用纸张坐标。纯表格的 PDF 编码和中文字体子集处理在前端 Worker 中执行，含图形或图片的文档在浏览器中使用 DOM 和分页面绘制。打印使用临时隔离页面及系统打印对话框。

默认保护上限为整份 10 万行、60 万单元格、1200 万序列化字符、600 页、24 万绘制指令、80 MiB PDF。绘图超过 2000 组时改选仅数据或缩小范围。交叉表保留原有独立上限。遇到超限应减少打印范围，不自动截取。个人设置分类“报表打印偏好”，编码前缀 report.print.v1.。

## 条件格式及个人设置实现

ReportDataCatalog 使用受信字段类型检查 formatRules，ReportFormats 在构建页面时将可见字段映射为输出列标识。前端统一按原始值计算样式。普通导出、交叉表和 Web Worker 都向 buildExcelXlsx 传入单元格样式，写入静态工作簿样式和文本图标。数据条用渐变填充模拟，下载后修改单元格不会自动重新计算。

发布菜单通过个人设置服务读取和保存 report.filters.v1. 加报表标识的记录。使用服务器确定的所有者、租户和乐观版本。先加载默认方案，校验后再查询。无方案时按设计加载。读取失败可重试或明确恢复默认值。删除最后一个方案同时删除对应个人设置。预览和代选租户视图不写入个人收藏。

## 分组点击执行

ReportInteractions 校验同页目标与私有等值条件，按当前授权列投影分组标识。联动按组件批量应用，明细复用目标表格状态、授权查询和分页。普通表格按原始行定位，图形使用分类和系列，交叉表使用当前轴路径。缺少任一必需的原始值时拒绝整次操作。清除时恢复原本的私有筛选。快速点击以最新请求为准。普通及交叉表导出由页面生成工作簿，分批导出由浏览器 Worker 生成，后端接口只响应 JSON。

## 交叉表实现

表格的 pivot 保存字段标识、合计、排序与显示设置。查询和导出中的 pivot.levels 使用可见列位置标识维度，values 依次保存该层级的维度和可见指标。普通 rows 在交叉表中为空。内置查询沿用 simple-dao，外部查询沿用受信数据源编译器。每层单独分组，按原有数据范围、关联、筛选和统计后条件执行。权限不足时裁剪指标，缺少行列维度时拒绝展示。

每层最多 5000 组，全部层级最多 10 万个值和 400 万字节的值数据，外部源另受原有读取限制。展开布局含小计和总计，最多 2000 行、160 个动态指标列、5 万个指标交点。页面翻页和折叠只影响显示。交叉表使用完整受限导出，不走普通表格的分批导出。限榜、窗口分析、特殊事实汇总和不支持交叉统计的来源不得强行叠加交叉表。

## 查询和分析执行

运行页 slice 与设计页 previewSlice 复用原有身份和事务入口。内置分页使用窗口总数，外部使用同一只读事务中的计数和分页。查询标识绑定用户及报表，取消时请求中止正在执行的查询，晚到结果丢弃。事务保留 10 秒超时。管理员显式请求诊断时隐藏语句、对象名称及绑定值。内置 PostgreSQL 16 及以上在检查器可用时使用通用计划，外部 PostgreSQL 使用参数化计划，均不运行 ANALYZE。

分批导出在页面存活期间运行。复用工作簿构建函数，浏览器内存暂存，取消、失效或过期时释放。工作簿下载前复核导出范围。分析列记录原指标与窗口设置，周期、分区和排序引用稳定字段标识，外部来源允许固定日期粒度。

## 未保存设计与关联

workingPreviewPage 和 workingPreviewQuery 传入当前设计快照和原报表版本，每次重新鉴权，审核及发布不接收这份设计。预览期间不能用另一份设计替换已发起的组件查询。编辑器按完成后的快照记录撤销历史，公式文本解析为已有节点。内置关联通过可信实体绑定和参数化关联条件、相关聚合子查询执行，外部预聚合按关联键分别分组后连接。已保存预览与运行继续使用原定义。

## 分组条件及公式执行

明细条件、统计后条件和 CASE 分支复用分组路径，选填参数为空时移除对应叶子。日期范围在执行时解析，最近 N 天含今天。公式按节点检查参数数量、字段类型、聚合层次和复杂度。数据库计算先执行明细条件，再按维度和指标汇总，最后筛选并排序。常量通过参数绑定，除法以 NULLIF 处理零分母。共享数据集替换字段标识时同步更新统计条件引用。原设计和旧报表无需迁移。

## 统计后筛选和排序执行

设计器在第四步配置指标条件与多列优先级。保存、预览和运行均按指标类型检查比较值，失效引用拒绝执行。内置使用 simple-dao 的 having，外部查询计划使用受信聚合表达式和绑定参数。先分组和过滤，再排序、截取排行、裁剪最终输出。旧报表未填写优先级时仍按字段顺序。无需修改数据库结构。

## 图表字段、操作符和列计算

报表设计目录附带实体简称。业务对象按导航分组，个人设置分类为“报表中心·常用业务对象”。时间起点生成独立的图表参数，使用 GE 绑定，支持默认日期和时间。普通比较由 DAO 处理，用户多值条件与授权组织集合分开校验。条件分支和首个非空值使用结构化定义，传入数据库计算，表格展示、统计与分组沿用原投影顺序。外部指标从已授权的库表模型生成参数化表达式。

## 复制和创建

管理页通过 POST ReportDefinition/copy/duplicate 发送原标识、乐观锁、定义版本、新名称、版本选择和可选的目标租户。服务端读取和写入时重新校验，使用独立定义初始化未发布草稿。创建和复制成功后按新标识打开设计器。内置来源默认装配，专用映射优先于 JPA 元模型发现，运行时仍使用受信目录和原有记录范围。

## 图表编辑与运行步骤

report-chart-data.vue 收集当前选择，report-quick-chart.ts 使用当前目录校验字段和统计，复用原有范围同步和字段标识分配。use-report-editor-session.ts 管理嵌套编辑快照，取消内层编辑返回图表，取消外层恢复整份原稿。use-report-dataset-fields.ts 和 use-report-dataset-filters.ts 分别处理统计字段与筛选，use-report-layout-editor.ts 管理拖放及间距。

ReportQueryCompiler 保留编译入口。ReportBindingValidator 与 ReportFieldMetadata 校验受信实体和字段，ReportSourceAccess 和 ReportCatalogProjection 构建当前主体的可见目录。ReportQueryScope、ReportRelationRules 和 ReportQueryJoins 处理逐表范围及关联，ReportQueryFilters 和 ReportQueryProjection 应用类型化条件、统计及稳定排序。ReportRuntimeProjection 统一展示与结果裁剪。ReportReviewLog、ReportDataSourceMapping 复用流程日志和连接视图处理。引用协调保留原事务边界，未引入额外数据库锁。

报表、数据源和共享数据集管理页的 orgIdList 查询使用 orgCheckStrictly，仅提交实际选中的组织。选租户查询仍使用该租户的授权组织树。共享数据集的已发布选择列表关闭通用组织优先排序，按标识升序跨页检查总数、连续性和重复。新增及另存共享数据集由服务端记录实际创建者，目标租户不改变操作者。历史空创建者不自动回填。

基本信息新增通过 createBasic 提交。普通租户非管理员的组织字段由表单排除，ReportDefinitionManager.createBasicWithScope 对未指定组织的租户账号使用服务端当前组织，保留创建动作、领域和组织范围检查。显式选择的组织不替换，平台公共和选租户请求不继承平台用户的组织。站点继续使用已校验的站点组织。本规则不用于复制报表或携带设计内容创建。

报表管理列表及草稿详情通过服务端核对记录所属租户，页面使用 providePageUserOrgSummaryCache 的 tenantBoundOrganizations 选项。普通租户账号的本人租户标识被裁剪时，同租户纯组织摘要由服务端确定归属。缓存仍按记录租户隔离，平台账号和明确跨租户请求保留目标租户。不得将此选项套用于允许跨租户读取组织的页面。

图表编辑器通过 changeChartType 处理类型变更，只有主动更换数据集才按目标数据集重新初始化绑定。装饰组件清理自己的参数，取消编辑使用原快照。report-projection.ts 按来源和字段标识匹配当前目录，匹配后才读取自定义标题。projectionError 为弹窗确认与整份设计保存提供相同的字段校验。固定图表的展示列不影响数据集排序，交互排行额外检查默认选择。

外部选择器用原来源标识和主表标识定位选项，每次打开先读取当前可见来源，再读取获准的表。编辑器对同源同表的选择仅更新目录缓存。跨来源或换表时，确认操作还要匹配原编辑对象、选择器打开次数和授权上下文。关闭选择器再打开会使上次确认失效。

管理列表仅对可见的启用 PostgreSQL 来源提供测试连接。请求只包含来源标识、版本及可选的租户，刷新列表、页面离开或会话变化时清除进度并丢弃旧响应。组织摘要保留原记录的租户缓存键，普通租户用户由服务端确定本租户组织范围。

设计保存与历史恢复共用 isReportWriteRejected 识别服务端固定的配置或权限拒绝。仅保存请求明确拒绝且仍持有原租约时，保留当前修改并允许手动再次保存。保存完成后的版本回读失败、租约失效或状态矛盾均要求重新核对。审核被明确拒绝时保留意见，结果不明时关闭旧预览并重新加载列表。旧会话的异步响应不影响当前审核。

设计和审核入口将预览版本的 tenantId 传给 ReportRuntimeView。页面和 ReportRuntimeCard 的组织控件共用 getCrudOrgLoadApi，目标租户模式调用 authorizedOrgListByTenant 并按归属过滤。无目标时沿用选择器默认的 authorizedOrgList。上下文或目标租户变化时重建选择器、重置运行状态并废弃旧导出。查询参数仅包含所选组织标识，授权范围仍由服务端计算。

预览打开时固定报表版本与独立数据集标识。草稿返回后先检查当前预览是否仍有效，避免切换租户后继续请求上次的页面。旧图表的查询回调在预览关闭或重新打开后失效，不会改用新版本。

ReportFilterManager 根据所选参数推导新条件类型，编辑时以原类型为准。绑定时与 validateReportDesign 共用 acceptsParameter 和 enumSignature。外部文本的组织绑定仅改变输入控件及对应参数类型，不改变字段类型、数据范围和现有查询条件。达到 32 个参数时禁止新增，保留已有条件的编辑入口。没有存储格式变化。

数据集和组件共用 validateReportDesign 中的绑定校验。未放入组件的数据集可先绑定范围、枚举和时间粒度。范围两端使用不同内部键，各自绑定同一页面参数。添加组件时复制数据集的参数映射，已有绑定不得在组件上单独改写。单值与范围互换后需要重新绑定。

图表私有日期范围由 ReportChartFilterEditor 同时绑定开始和结束，两个内部键指向同一个带 owner 的范围参数。复制图表时按参数键去重复制。移除任一边界时同步清除对应图表的私有范围，页面筛选另行管理。

数据集管理的流程操作、设计及发布历史通过 beginSelection 共用选择序号。开始下一次选择时，前一个请求及操作确认即失效。收到草稿后核对记录标识和列表提供的租户，再切换所选数据集，清除上一次编辑和历史内容。

ReportDesignEditor 的 queueMetadata 统一调度已有目录、刷新和来源选择器的元数据读取。选择器在发出请求前和返回后复核打开状态与选择批次，只有确认主表后才写入设计。external-loading 包含排队时间，独立设计页与数据集管理弹窗在此期间禁用保存。

createReportRuntime 让组件查询与导出共用四个并发位置。服务端标记 serialQuery 的请求同一时间只执行一个，等待时不占用并发位置。条件、版本或上下文变化后，在发送前复核请求是否仍有效。标记缺失的旧组件沿用普通并发行为。队列以运行页面实例为界，不跨标签页共享。

管理页面使用标准 CRUD 维护基本信息，设计页独立保存配置；审核预览与通过、拒绝、历史版本和上下线由受控业务接口承载，不使用工作流。运行页面根据菜单固定参数加载已发布报表，通过共享条件驱动各组件查询。设计器只保存受信目录中的来源、字段、关联和参数配置，服务端对每次查询和导出重新授权。

布局树只包含容器和图表引用；服务端验证引用唯一性及深度、数量上限。组件字段选择及授权按标识投影列名、查询行和导出行；字段权限变化时列标识不一致会阻止错位展示或导出；页面与组件独立参数分开投影到运行页面，变更时只重新查询关联组件，并丢弃过期响应。预览、运行和导出共用 componentParameters，按 parameterKeys、整页强制参数及组件私有输入生成快照。旧组件缺少依赖清单时保留整页输入。弹窗取消恢复打开前的草稿，字段失效后须重新选择。

页面使用请求序号、身份及全局组织上下文丢弃过期结果，缓存标签失活时清除旧数据。租约续期失败时保留未保存设计并禁止保存；创建或复制请求的结果不确定时，当前页面提示核对并阻止直接重复提交；这些状态仅在当前页面有效，不提供跨会话或服务端幂等。

图表复用共享控件，金额及数量显示保留字符串精度；导出重新请求授权数据。设计器通过 saved-canvas 复用报表运行时读取已保存草稿和分片，检查版本与可见字段。未保存时仅生成本地示例，切换上下文或编辑后释放旧查询。公共数据集按授权分页加载，引用保留版本，复制沿用范围校验。原快捷制图组件仅注册助手操作。接口默认装配，真实部署及生产安全验收尚未完成。操作步骤见[使用指南](report-center.md)，扩展要求见[开发指南](report-center-development.md)。

## 外部关联修正与操作登记

报表及共享数据集复用 ReportExternalRelationEditor。修改时只在弹窗内暂存左右字段，应用时由 replaceExternalKeys 按当前目录重新解析所有关联，保留表、连接方式及下级关联。目录更新、只读或切换数据集时关闭未应用的编辑。服务端仍按当前数据源及字段授权检查已保存定义。

报表、数据源和共享数据集的路由使用 buildAdminPageOperations 从实际 API 方法提取操作名称和权限。控制器与前端方法同步标记 CRUD.Op，目录、列表、预览和详情不作为写操作。菜单同步不授予权限，实际可用性仍受业务状态、服务端开关和权限控制。

## AI 代理操作

模块初始化时通过 reportSkills 注册 report.catalog、find、create 和 edit。agent-report-design 调用设计器构造与校验函数，普通网格可追加一个数据集与图表。虚拟光标由助手等待 present 阶段完成，业务页面提供输入、滑块和点击目标，取消或切换身份清除临时预览。新增设计的字段校验错误允许模型修正一次。编辑时检查目标、组织、租户视角、版本和租约，不接收模型传入的整份设计。创建沿用当前身份的 create 接口，不能指定其他租户。

确认后核验草稿结构和版本，释放编辑租约。使用 previewPage 和 previewQuery 读取目标图表，仅回传预览行数，不发送查询明细。快捷参数支持内置数据源，复杂操作按权限选择外部或已发布共享数据集。助手不自动发布。无需数据库迁移。验证方法见[助手操作指南](ai-agent-business.md#用虚拟光标创建和调整报表)。

## 响应式报表实现

ReportDesignValidator 校验设计 JSON，ReportRuntimeProjection 和 ReportDatasetRuntime 投影运行字段，无新增表。report-responsive.ts 生成 CSS Grid 或 Flex 布局，ReportSurface 与 ReportLayoutBranch 传递可用高度。report-chart-geometry.ts 按绘图区和标签计算图形几何。report-viewport.ts 将主题、根字号偏好及界面缩放选择同步给独立窗口或同源空白 iframe。模拟器不模拟设备像素比、触摸事件或系统字体。rem-layout.spec.ts 使用 Chrome 对照独立预览和模拟文档，覆盖七档桌面、平板及手机横竖屏。

## 容器断点与真实数据模拟

ReportDesignValidator 校验 aspectRatio 和 breakpoints，ReportDatasetRuntime 与 ReportRuntimeProjection 对预览、运行返回对应字段。report-container.ts 监听布局宽度及 1rem，report-card-size.css 提供共享的一屏尺寸规则。ReportRuntimeView 复用现有查询、取消和筛选，关闭模拟先移回节点再释放 iframe。页面级筛选控件在切换所属窗口时重建，避免弹层残留。通过 rem-layout.spec.ts 和 interface-scale.spec.ts 可核对断点布局、长表滚动及区间保持。

## 复杂统计和设计操作

ReportAnalysis 使用数据库窗口计算 MOVING_SUM 和 RUNNING_SHARE。ReportFormula 处理 MEDIAN、PERCENTILE、STDDEV_POP、VAR_POP、WEIGHTED_AVG。报表组件通过 plotMode 和 sheet 传递系列形式与区域，ReportSheet 在服务端验证并按授权重写绑定。ReportRuntimePage.Component 保留旧构造签名。没有新增数据库表。

助手操作由 agent-report-operations 按目标和属性白名单作用于副本。agent-report-session 对照打开时快照，agent-report-verify 调用已有工作预览。目录只给摘要，复杂字段值不全量回传。自由格式的业务单元格由服务端提供，report-sheet 组织展示结构。当前不提供通用跨源联算或自动对账。

## 复杂报表配置补充

report-recipes 生成分析字段、条件和组件，report-metrics 保存依赖并重算已有公式，report-tree 对已投影数据分层，report-sheet 读取服务端返回的跨行合计和区域值。agent-report-create 仅对外部创建执行基础草稿、取回、租约和保存操作，未确认时不写入。agent-report-reconcile 用十进制复核同一结果中的派生指标，不向模型传递行数据。新属性要求同步升级服务端。旧版本不识别新属性时，先保留设计副本，再按旧版能力移除相应配置。

## 自助查询实现

ReportLogic 与 ReportQueryFilters 处理排除组 N 和过去完整自然日 COMPLETE。ReportCombinations 校验组合图、同源、列位置和操作白名单。ReportRuntimePage 返回受控步骤，字段裁剪后不返回受限步骤内容。原有定义缺省不带 steps，无需数据库迁移。前后端配套升级后再保存新定义，旧版本不能识别新增操作。

report-event-template 生成可编辑条件统计。report-reuse 复制同对象指标及固定条件。report-business-editor 维护步骤。report-combinations 校验同源、组合方式、匹配列和依赖，report-business 只维护操作名称与参数约束。report-query-inputs 汇集各节点的参数依赖，report-runtime 仅为可见目标请求最终页。普通导出、后台导出、打印和 PDF 沿用相同参数与排序，不按来源追加请求来拼接行。queryOnly 节点仅用于授权计划，不创建图表、工作表或打印区域。调整列顺序后需重新核对列对应。

有组合定义的组件必须由运行页元数据明确声明 database 为 true。服务版本过旧、来源缺失、受限或依赖成环时，运行页拒绝该组件的查询和导出。访问日志核对用相同授权和时间区间重新申请数据库基准汇总，对比日期、IP、次数、平均耗时和错误率，不获取原始日志。

扩展时同时更新两端白名单、列校验、中文控件和报表回归。最小验证包括近期流失的两列独立计数、复购同刻排除、分母为零、来源重复及截断拒绝。共用状态补充 Schema 描述，状态名与默认 JSON 编码不变，使用字符串展示时包含中文。

## 快捷编辑与核对

report-center/quick-chart.ts 复用已授权目录，提供来源及类型、统计用途、枚举、关系和分页检索。quick-edit.ts 复用原设计函数并校验更新属性、复制权限、删除依赖和布局。批次全部通过才由 quick-chart-panel.vue 一次替换工作副本，原编辑历史可撤销。每次输入最多 12 项和 12,000 字符。不接受 SQL、脚本、任意属性或客户端自报权限。

面板以当前组件实例和修订号绑定引用。使用原 workingPage、page 和 previewSlice，按组件标识过滤并核对版本、列、分页与完整性。单次最多核对 12 张图，每张最多分享 12 行，超过边界须另行核验。历史快照仅保留当前选择最近一次完整的已保存汇总，切换目标或授权后失效。再次核对始终重新取数。删除单独确认，持久化沿用原保存入口、编辑租约、乐观锁及保存后回读。最小验证见[操作指南](report-center.md#快捷编辑与局部核验)。

后端读事务在业务取数前补齐动态动作，首次登记后重建权威权限快照。运行合并只补缺失动作，不用草稿名称覆盖完整目录元数据；业务查询期间目录变化仍失败关闭，不重放业务 SQL。

## 浏览器 SQL 模拟与已保存数据

在数据集里选择业务对象和输出列后点“模拟执行 SQL”。首次点击按需加载 PGlite 的独立线程脚本、WASM 和数据文件。使用当前已授权目录中被引用的列类型，按编号生成每个来源五行虚构数据，最多显示十行。未保存设计不发送到真实取数接口。连接、分组、分支、过滤和排序在临时 PostgreSQL 中执行，SQL 报错时显示原因及数据库返回的位置。单次超过三十秒即终止线程。

模拟使用替代参数，不复刻生产数据分布、固定权限范围、实体转换和实际数据约束。JPQL 只提供结构示意。旧版分支、特殊分析和相对时间等不支持的配置请用保存后预览。真实预览保存整份报表草稿，回读保存版本后按报表和数据集标识查询，仍须拥有数据集查询权限。最小验证可添加一列，模拟返回五个样本，切换为计数后应得到一行。

业务对象、关联对象优先显示中文标题或中文说明，实体同时显示所属模块，缺少中文信息时保留原名。领域模型使用已同步版本与模型自身授权，目前不进入代选租户和站点租户视角。

## 模拟缓存、保存和数据库标识

首次点击模拟执行 SQL，或首次保存修改过的数据集时，浏览器按需启动 PGlite。同页再次执行及切换数据集复用线程，关闭结果只清除当前显示。每条 SQL 独立生成临时输入。刷新后优先使用浏览器的版本化静态资源缓存。禁用或清理浏览器缓存后可能重新下载。超时或异常时释放实例，下次试算重新创建。

保存前试算修改的数据集。模拟失败会列出对应数据集和原因。选择“返回修改”保留编辑内容，选择“仍然保存”继续正常保存和服务端校验。真实预览只读取保存版本，预览行数不影响正式输出。没有查询权限时图表显示无权查看。

对象按“模块 / 业务名称”显示，不含菜单分组。动态模型带“（动态模型）”后缀。数据源管理、数据集卡片、公共数据集选择和编辑窗口显示品牌图标，无法识别时显示通用数据库图标。图标不代表新增连接协议。图表上的画笔、数据库和垃圾桶分别用于样式、关联和删除，鼠标移出后保留 0.7 秒。

## 单值组合图实现

ReportVisualStyle 校验 SINGLE 的 displays 白名单、项目数量和可见项，ReportDesignValidator 校验所选列与数据集顺序。后台使用现有 TABLE 取数路径，缺列仍由权限投影阻止。前端 singleItems 将授权数据按位置交给共享指标渲染及打印组件。byRow 默认 false，按字段的 displays 与选中指标数量一致。设为 true 后只接受标题和值两列，允许预设 1 至 100 个记录位置。无额外查询或客户端统计。部署时应同时使用支持该结构的前端与后端。

## 色彩配置

页面样式的 ReportThemeDefaults 使用独立草稿，点应用才更新报表。ReportThemeSettings 复用官方预设和公共取色器，作用域由所在入口决定。ReportChartGallery 按照本地白名单解析样式键，未映射项仅导向官方参考页。ReportVisualStyle 只接收预设标识、名称、颜色数组、文字、背景、图例和经过限制的系列参数。ReportDatasetRuntime 在授权的预览和运行结果中提供样式，不新增查询。

styleDefaults.chartTheme 记录报表级方案，visual.chartTheme 记录单图方案，chartColor 为旧版单色。layoutBackground 和 chartBackground 为可选字段。运行期按上下文解析默认值，不依次改写每个图表。显式透明以八位颜色存储，多色渐变携带颜色节点、角度和透明度，保留旧渐变端点及方向。singleItems 依据序号合并 itemStyles 与整组配置，彩色打印沿用同一色板。缺少授权列时拒绝错位绘制。

颜色设置的 SYSTEM 标识与固定六位色值分开保存。单色背景可用 SYSTEM:0 至 SYSTEM:100 记录透明度；渐变节点使用自己的透明度字段。渲染与打印按当前系统主题解析，禁止将未校验的配置拼接到 CSS。升级时应先确保报表服务端支持这些标识。

## 图形显示适配

ReportDatasetRuntime 通过 ReportDisplaySemantics.outputUnit 传递 GROWTH 对应的百分号，前端仅格式化显示。report-chart-geometry 负责横条标签和自动分轴判定，report-extended-chart 处理边界气泡、图例、坐标和经纬度范围。visuals 内按相同数值格式构建图例、节点与指标，打印共享显示代码。无需迁移旧设计或业务数据，更新时请配套部署服务端和前端。

## 比较与预览

ReportFormula 对日期时间字段的纯日期比较按日历边界绑定参数，实际数据库与本地模拟使用一致的日界规则。ReportActivation 在编译业务查询前核对端点及常量。ReportDraftCharts 只构造预览副本，不替换原草稿的样式或类型。ReportDefinitionManager 在提交时按原定义检查空关联。审核及已发布版本不使用普通草稿的宽松入口。
