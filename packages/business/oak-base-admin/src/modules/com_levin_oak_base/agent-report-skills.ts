import {queryInputs} from './views/report-view/report-query-inputs';
import { reportDatasetCatalog } from './views/report-center/report-dataset-catalog';
import { reportStatus } from './views/report-center/report-crud-adapter';
import { saveNewExternalDesign } from './agent-report-create';
import { isExternalReportDataSource } from './views/report-center/report-source-kind';
import { reportTemplateDirectory } from './agent-report-templates';
import { verifyReportDesign } from './agent-report-verify';
import { reportResources, resourceDirectory } from './agent-report-resources';
import { reportSharedDatasetService as shared } from './api/report-shared-dataset-service';
import type { AgentSkill } from '@levin/admin-framework';

import type {
  ReportManagementInfo,
  ReportVersion,
} from './api/report-definition-management-service';

import { useUserStore } from '@vben/runtime/stores';

import { agentId, AgentPlanError } from '@levin/admin-framework';

import {
  agentBusinessScope,
  agentPermission,
  agentServiceBindings,
} from './agent-business-common';
import { chartTypes, planReport } from './agent-report-design';
import { reportDirectory, reportSummary } from './agent-report-directory';
import { openReportSession } from './agent-report-session';
import { reportProposal } from './agent-report-preview';
import { ReportDefinitionManagementService } from './api/report-definition-management-service';
import { ReportPreviewService } from './api/report-preview-service';
import {
  reportTenantView,
  reportTenantViewRevision,
} from './api/report-request-service';

const service = new ReportDefinitionManagementService(true);
const viewer = new ReportPreviewService(true);
const can = (...methods: string[]) =>
  methods.every((m) => agentPermission(service, m));
const text = { type: 'string', minLength: 1, maxLength: 128 } as const;
const prefix = 'com.levin.oak.base.report.';
const source = '报表管理 · 草稿';
const version = (d: ReportManagementInfo): ReportVersion => ({
  reportId: d.reportId,
  expectedLock: d.optimisticLock,
  expectedDefinitionVersion: d.definitionVersion,
});
function context() {
  return JSON.stringify([
    useUserStore().userInfo?.id,
    agentBusinessScope({}),
    reportTenantViewRevision.value,
  ]);
}
function checkScope(d: ReportManagementInfo) {
  const { orgId, tenantId } = agentBusinessScope({});
  if ((orgId && d.orgId !== orgId) || (tenantId && d.tenantId !== tenantId))
    throw new Error('报表与当前选择范围不一致');
}
function canonical(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([, item]) => item !== null && item !== undefined)
            .toSorted(([a], [b]) => a.localeCompare(b)),
        )
      : v,
  );
}
// 只允许按日计数或单列计数，不回传原始响应、详情字段或任意维度值。
export function projectCounts(raw: unknown[][], daily: boolean) {
  return raw.slice(0, 20).map((row) => {
    const value = row.at(-1);
    if (
      row.length !== (daily ? 2 : 1) ||
      !['string', 'number'].includes(typeof value) ||
      !/^\d+$/.test(String(value)) ||
      (daily &&
        (typeof row[0] !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row[0])))
    )
      throw Error('预览数据不是计数');
    return { count: String(value), ...(daily ? { day: row[0] } : {}) };
  });
}
export function reportSkills(
  navigate: (path: string) => Promise<unknown>,
): AgentSkill[] {
  return [
    {
      designPreview: true,
      id: `${prefix}catalog`,
      nextSkill: prefix + 'create',
      risk: 'read',
      permission: '报表查询',
      maxRecords: 80,
      description:
        '多来源计数和趋势优先一次查 section=statistics，keyword 用逗号分隔多个业务对象名称，不加数量等后缀，返回各自source、授权字段和fieldCount，若有more请按其参数续查字段，不得把分页当成全部。复杂报表先查 section=operations 获取操作格式，section=schema 按 keyword 查嵌套属性，每页最多20条。section=templates 搜索模板与指标，keyword 可用样表业务字段标题，勿传原始数据。按 keyword 搜索内置源，source 指定字段目录，内置源默认每页20条，page 从1开始。section=relations 查关联，shared 查已发布共享版本，external 查连接，加 connection 查表，再加 source 查字段。仅用目录真实字段。',
      inputSchema: {
        required: [],
        properties: {
          source: text,
          keyword: text,
          connection: text,
          pageSize: { type: 'integer', minimum: 1, maximum: 80 },
          page: { type: 'integer', minimum: 1, maximum: 10000 },
          section: {
            type: 'string',
            enum: [
              'sources',
              'statistics',
              'relations',
              'operations',
              'schema',
              'templates',
              'shared',
              'external',
            ],
          },
        },
      },
      available: () => can('catalog'),
      sourceBindings: [
        ...agentServiceBindings(
          service,
          'catalog',
          'capabilities',
          'designDataSources',
          'designDataSourceMetadata',
        ),
        ...agentServiceBindings(shared, 'list'),
      ],
      async execute(args) {
        const before = context();
        const data =
          args.section === 'shared' || args.section === 'external'
            ? await resourceDirectory(args)
            : args.section === 'templates'
              ? reportTemplateDirectory(await service.catalog(), args)
              : reportDirectory(await service.catalog(), args);
        if (!can('catalog') || before !== context())
          throw new Error('操作范围已变化');
        return {
          data: data.slice(0, 80),
          count: Math.min(80, data.length),
          source: '报表字段目录',
        };
      },
    },
    {
      designPreview: true,
      id: `${prefix}find`,
      risk: 'read',
      permission: '报表查询',
      maxRecords: 20,
      available: () => can('list', 'getDraft'),
      description:
        '按完整 name 精确搜索报表。核对保存的计数图表实际值请传 reportId、componentId 和 previewCounts=true，每次一个组件，最多20行，不支持明细。传 reportId 查草稿组件和版本，加 datasetId 查字段和指标，componentId 查组件，page 和 pageSize 分页，selectedComponentId 为最近编辑的组件，修改前先读取，重名需用户选择。',
      inputSchema: {
        required: [],
        properties: {
          name: text,
          reportId: text,
          datasetId: text,
          componentId: text,
          previewCounts: { type: 'boolean' },
          page: { type: 'integer', minimum: 1, maximum: 10000 },
          pageSize: { type: 'integer', minimum: 1, maximum: 20 },
        },
      },
      sourceBindings: agentServiceBindings(service, 'list', 'getDraft'),
      async execute(args) {
        if (
          !args.reportId &&
          (args.datasetId || args.componentId || args.previewCounts)
        )
          throw new Error('查看配置需先指定报表');
        if (args.reportId) {
          const before = context();
          const d = await service.getDraft(agentId(args.reportId, '报表'));
          if (!can('list', 'getDraft') || before !== context())
            throw new Error('操作范围已变化');
          checkScope(d);
          if (args.previewCounts) {
            const verifyScope = () => {
              if (
                before !== context() ||
                !can('list', 'getDraft') ||
                !agentPermission(viewer, 'page') ||
                !agentPermission(viewer, 'query')
              )
                throw Error('预览权限或范围变化');
              checkScope(d);
            };
            verifyScope();
            const component = d.draft?.components.find(
              (c) => c.id === args.componentId,
            );
            const dataset = d.draft?.datasets.find(
              (ds) => ds.id === component?.dataset,
            );
            if (
              !component || component.queryOnly || component.combine ||
              !dataset ||
              dataset.sharedDatasetId ||
              dataset.dataSourceId
            )
              throw Error('仅支持内置源计数');
            const columns = dataset.fields;
            const daily =
              columns.length === 2 &&
              columns[0]?.grain === 'DAY' &&
              columns[0].aggregation === 'NONE';
            if (
              (columns.length !== 1 && !daily) ||
              columns.at(-1)?.aggregation !== 'COUNT'
            )
              throw Error('只允许计数或日期与计数');
            const v = version(d);
            const page = await viewer.page(v);
            verifyScope();
            const target = page.components.find((c) => c.id === component.id);
            if (
              !target || target.queryOnly ||
              target.outputRestricted ||
              [...page.parameters, ...(target.localParameters ?? [])].some(
                (p) => p.required || p.requiredForAll,
              )
            )
              throw Error('组件不可用或需要填入筛选条件');
            const result = await viewer.query(v, component.id, {});
            verifyScope();
            if (
              result.pivot ||
              !target.outputFieldIds?.length ||
              target.outputFieldIds.length !== columns.length ||
              JSON.stringify(target.outputFieldIds) !==
                JSON.stringify(result.outputFieldIds)
            )
              throw Error('预览列不一致');
            const rows = projectCounts(result.rows, daily);
            return {
              source: '已保存草稿 · 实际预览',
              count: rows.length,
              data: {
                reportId: d.reportId,
                version: d.definitionVersion,
                componentId: component.id,
                rows,
                hasMore: result.rows.length > 20,
              },
            };
          }
          const session = openReportSession(
            d.reportId,
            d.definitionVersion,
            d.optimisticLock,
          );
          const design = session?.design ?? d.draft;
          return {
            source,
            count: 1,
            data: {
              name: d.name,
              reportId: d.reportId,
              version: d.definitionVersion,
              editing: !!session,
              selectedComponentId: session?.selectedComponentId,
              ...(design ? reportSummary(design, args.datasetId, args) : {}),
            },
          };
        }
        const before = context();
        const { tenantId, orgId } = agentBusinessScope({});
        const page = await service.list({
          tenantId,
          orgIdList: orgId ? [orgId] : undefined,
          name: typeof args.name === 'string' ? args.name : undefined,
          pageIndex: Number(args.page ?? 1),
          pageSize: Number(args.pageSize ?? 20),
        });
        if (!can('list', 'getDraft') || before !== context())
          throw new Error('操作范围或权限已变化');
        const data = page.items.map(
          ({ name, reportId, definitionVersion }) => ({
            name,
            reportId,
            version: definitionVersion,
          }),
        );
        return { source, count: data.length, data };
      },
    },
    ...(['create', 'edit'] as const).map((operation): AgentSkill => {
      const edit = operation === 'edit';
      const methods = edit
        ? ['acquireEditLease', 'saveDraft', 'releaseEditLease']
        : ['create'];
      return {
        designPreview: true,
        id: prefix + operation,
        risk: 'confirm',
        writeKey: (args) => (edit ? undefined : String(args.name ?? '').trim()),
        taskWrite: (args) =>
          !args.operations && !args.remove && !args.delete && !args.accept,
        permission: `报表草稿${edit ? '修改' : '创建'}`,
        maxRecords: 1,
        description: `${edit ? '' : '访问日志按日和IP统计访问次数、平均耗时、错误率时只传 name、accessSummary="DAY_IP"、可选 recentDays（默认7）。多图统计先查catalog section=statistics，创建只传name和charts。charts为JSON数组字符串，每项{source,title,fields,chart,width,dateField?,recentDays?}。字段用目录ID，指标卡chart为METRIC，fields为id:COUNT；每日曲线chart为LINE，fields为createTime:NONE:DAY:ASC,id:COUNT，并传dateField和最近天数recentDays整数1到90。每行宽12，顺序排列，指标均分，曲线占12。'}业务分析用 recipe + source，外部表另传 connection，先查 catalog 的 operations。复杂配置用 operations（JSON数组字符串，先查 catalog 的 operations）。${
          edit
            ? '修改报表草稿，传 reportId 和 version。name 改名，componentId 定位修改图表，传 source 新增图表。'
            : '创建报表草稿，name 名称，source 内置源。'
        }fields 用字段:聚合:粒度:排序，逗号分隔，例如 date:NONE:DAY:ASC,id:COUNT。聚合 NONE/COUNT/UNIQUE/SUM/AVG/MAX/MIN，粒度 YEAR/QUARTER/MONTH/WEEK/DAY。dateField 日期范围，chart 类型，title 图表标题。复杂报表用 operations 传 JSON 数组字符串，按 ID 局部设置，勿混用快捷参数，先查 catalog 的 operations。可用 sharedId+sharedVersion 或 connection+table 导入，asDataset 指定新 ID，copyShared 可复制。确认后应用。`,
        writeIntent: [
          '创建',
          '制作',
          '新建',
          '新增',
          '配置',
          '做一个',
          '做一张',
          '做个',
          '做张',
          '生成',
          '修改',
          '调整',
          '更改',
          '改为',
          '改成',
          '添加',
          '保存',
          ...(edit
            ? [
                '复制图表',
                '复制组件',
                '复制数据集',
                '移除图表',
                '移除组件',
                '移除数据集',
                '重排',
                '移动图表',
              ]
            : []),
        ],
        inputSchema: {
          required: edit ? ['reportId', 'version'] : ['name'],
          properties: {
            ...(edit
              ? {
                  reportId: text,
                  componentId: text,
                  version: { type: 'integer' as const, minimum: 0 },
                }
              : {}),
            ...(!edit
              ? {
                  accessSummary: { type: 'string' as const, enum: ['DAY_IP'] },
                  recentDays: {
                    type: 'integer' as const,
                    minimum: 1,
                    maximum: 90,
                  },
                  charts: { ...text, maxLength: 12000 },
                }
              : {}),
            name: text,
            title: text,
            source: text,
            dateField: text,
            sharedId: text,
            sharedVersion: { type: 'integer', minimum: 1 },
            copyShared: { type: 'boolean' },
            connection: text,
            table: text,
            asDataset: text,
            verifyComponent: text,
            recipe: { ...text, maxLength: 4000 },
            operations: { ...text, maxLength: 32000 },
            accept: { ...text, maxLength: 512 },
            fields: { ...text, maxLength: 1200 },
            chart: { type: 'string', enum: chartTypes },
            width: { type: 'integer', minimum: 1, maximum: 12 },
          },
        },
        available: () => can('catalog', 'getDraft', 'capabilities', ...methods),
        sourceBindings: [
          ...agentServiceBindings(
            service,
            'catalog',
            'getDraft',
            'capabilities',
            ...methods,
          ),
          ...agentServiceBindings(shared, 'published'),
          ...agentServiceBindings(
            service,
            'createBasic',
            'acquireEditLease',
            'saveDraft',
            'releaseEditLease',
          ),
          ...agentServiceBindings(
            service,
            'designDataSources',
            'designDataSourceMetadata',
          ),
          ...agentServiceBindings(
            viewer,
            'page',
            'query',
            'workingPage',
            'workingQuery',
          ),
        ],
        async preview(args) {
          const identity = context();
          const scope = agentBusinessScope({});
          // 组织必须来自用户当前选择，不能让模型从目录样本推断写入范围。
          if (
            !edit &&
            !scope.orgId &&
            (scope.tenantId ||
              useUserStore().userInfo?.tenantId ||
              reportTenantView.value)
          )
            throw new Error('请先选择报表所属组织');
          const extra = [
            'createBasic',
            'acquireEditLease',
            'saveDraft',
            'releaseEditLease',
          ];
          let createWithLease = false;
          const assertContext = () => {
            if (
              context() !== identity ||
              !can('getDraft', 'catalog', 'capabilities', ...methods) ||
              (createWithLease && !can(...extra))
            )
              throw new Error('操作范围或权限已变化，请重新预览');
          };
          if (
            scope.tenantId &&
            !reportTenantView.value &&
            !edit &&
            scope.tenantId !== useUserStore().userInfo?.tenantId
          )
            throw new Error('创建接口不支持指定其他租户，请切换到目标租户');
          const [catalog, caps, current] = await Promise.all([
            service.catalog(),
            service.capabilities(),
            edit ? service.getDraft(agentId(args.reportId, '报表')) : undefined,
          ]);
          assertContext();
          if (!caps.writeEnabled) throw new Error('未启用报表写入');
          if (current) {
            checkScope(current);
            if (args.version !== current.definitionVersion)
              throw new Error('设计版本已变化，请重新读取');
          }
          const session =
            current &&
            openReportSession(
              current.reportId,
              current.definitionVersion,
              current.optimisticLock,
            );
          if (session && args.name && args.name !== current?.name)
            throw new Error('请先在设计器保存后再改报表名称');
          // 外部和共享目录目前只通过当前身份接口加载，禁止混用平台代选租户。
          if (
            (args.connection ||
              args.sharedId ||
              (session?.design ?? current?.draft)?.datasets.some(
                (d) =>
                  d.sharedDatasetId ||
                  (d.dataSourceId && d.dataSourceId !== '__system__'),
              )) &&
            scope.tenantId &&
            scope.tenantId !== useUserStore().userInfo?.tenantId
          )
            throw new Error('请切换到目标租户再配置共享或外部数据');
          const resources = await reportResources(
            args,
            caps,
            catalog,
            session?.design.datasets ?? current?.draft?.datasets ?? [],
          );
          assertContext();
          let plan: ReturnType<typeof planReport>;
          try {
            plan = planReport(
              args,
              catalog,
              current && session
                ? { ...current, draft: session.design }
                : current,
              resources,
            );
          } catch (error) {
            if (!(error instanceof Error)) throw error;
            throw new AgentPlanError(error.message.slice(0, 180));
          }
          const { name, design, component, changes } = plan;
          const target =
            component ?? design.components.find((c) => !c.queryOnly && c.type !== 'DECORATION');
          // 现有草稿先预览，新建必须等用户确认基础草稿后才有真实版本可用。
          let verification = '';
          const canVerify = () =>
            caps.savedPreviewEnabled &&
            agentPermission(viewer, 'workingPage') &&
            agentPermission(viewer, 'workingQuery');
          const verify = async (draft: ReportManagementInfo) => {
            const check = () => {
              assertContext();
              if (!canVerify()) throw new Error('预览权限已变化');
              session?.check();
            };
            return verifyReportDesign(
              viewer,
              version(draft),
              design,
              check,
              String(args.verifyComponent),
              !current,
            );
          };
          if (args.verifyComponent) {
            if (
              !canVerify() ||
              !design.components.some(
                (c) => c.id === args.verifyComponent && c.type !== 'DECORATION',
              )
            )
              throw new Error('当前报表或指定组件不可进行真实预览');
            if (current) {
              try {
                verification = await verify(current);
              } catch (error) {
                // 只允许模型修复尚未写入的确定性口径问题。权限、取消、版本或服务错误不可重试。
                assertContext();
                session?.check();
                if (
                  error instanceof Error &&
                  error.message ===
                    '派生指标与基础列不符，请检查汇总方式、精度和字段绑定'
                )
                  throw new AgentPlanError(
                    '派生指标核对失败，请保留目标和筛选范围，核对运算、精度及基础列后重新预览。',
                  );
                throw error;
              }
            } else
              verification =
                '确认后建立基础草稿，核对指定组件后保存设计。核对失败保留空白草稿。';
          }
          createWithLease =
            !current &&
            (!!args.verifyComponent ||
              design.datasets.some((ds) =>
                isExternalReportDataSource(ds.dataSourceId),
              ));
          assertContext();
          let id = current?.reportId;
          let attempted = false;
          let verified: ReportManagementInfo | undefined;
          async function recheck() {
            assertContext();
            if (!id || !attempted) return false;
            const d = await service.getDraft(id);
            assertContext();
            checkScope(d);
            if (
              !d.draft ||
              d.name !== name ||
              d.reportId !== id ||
              (current &&
                (d.definitionVersion !== current.definitionVersion + 1 ||
                  d.optimisticLock !== current.optimisticLock + 1))
            )
              return false;
            const actual = structuredClone(d.draft);
            for (const ds of actual.datasets) {
              if (
                !design.datasets.find((v) => v.id === ds.id)?.scopeConditions &&
                ds.scopeConditions?.every((c) => c.enabled)
              )
                delete ds.scopeConditions;
            }
            if (canonical(actual) !== canonical(design)) return false;
            verified = d;
            return true;
          }
          const dataset = design.datasets.find((d) => d.id === target?.dataset);
          const labels: Record<string, string> = {
            LINE: '折线图',
            PIE: '饼图',
            METRIC: '指标卡',
            BAR: '柱状图',
            TABLE: '表格',
            UNIQUE: '去重计数',
            YEAR: '按年',
            WEEK: '按周',
            QUARTER: '按季度',
            CALC: '汇总公式',
            DECORATION: '装饰',
            COUNT: '计数',
            SUM: '合计',
            AVG: '平均值',
            MAX: '最大值',
            MIN: '最小值',
            NONE: '',
            DAY: '按天',
            MONTH: '按月',
            ASC: '升序',
            DESC: '降序',
          };
          // 外部目录逐数据集解析，不能将同名内部字段带入预览。
          const catalogFor = (id: string) => {
            const ds = design.datasets.find((d) => d.id === id);
            return ds
              ? reportDatasetCatalog(ds, catalog, resources.metadata)
              : catalog;
          };
          const displayCatalog = dataset ? catalogFor(dataset.id) : catalog;
          const datasetSource = displayCatalog.sources.find(
            (source) => source.id === dataset?.root,
          );
          const fields = dataset?.fields
            .map((field) => {
              const title =
                field.title ??
                displayCatalog.sources
                  .find((source) => source.id === field.source)
                  ?.fields.find((item) => item.id === field.name)?.title ??
                field.name;
              return [
                title,
                labels[field.aggregation] ?? field.aggregation,
                field.analysis?.kind,
                labels[field.grain ?? ''] ?? field.grain,
                labels[field.sort ?? ''],
              ]
                .filter(Boolean)
                .join(' ');
            })
            .join('、');
          let widthLabel = '';
          if (args.width)
            widthLabel =
              args.width === 12 ? '整行显示' : `占一行的 ${args.width}/12`;
          let cancelled = false;
          let presentation: AbortSignal | undefined;
          const dismiss = () => {
            cancelled = true;
            if (reportProposal.value?.design === design)
              reportProposal.value = undefined;
          };
          return {
            source,
            description: args.charts
              ? [
                  '即将创建《' + name + '》草稿，不发布。',
                  (reportTenantView.value ? '站点视角' : '当前登录范围') +
                    (scope.orgId ? ' · 组织 ' + scope.orgId : ''),
                  ...changes.map((line, i) => {
                    const ds = design.datasets[i]!;
                    const source = catalog.sources.find(
                      (s) => s.id === ds.root,
                    );
                    const measures = ds.fields
                      .map((f) =>
                        [
                          source?.fields.find((field) => field.id === f.name)
                            ?.title,
                          labels[f.aggregation],
                          labels[f.grain ?? ''],
                        ]
                          .filter(Boolean)
                          .join(''),
                      )
                      .join('、');
                    return (
                      i +
                      1 +
                      '. ' +
                      line +
                      '\n' +
                      source?.title +
                      ' · ' +
                      measures
                    );
                  }),
                ].join('\n')
              : [
                  current
                    ? `修改草稿 ${current.name}（${id}，版本 ${
                        current.definitionVersion
                      }）`
                    : '创建草稿',
                  name,
                  reportTenantView.value ? '站点视角' : '当前登录范围',
                  scope.orgId ? `组织 ${scope.orgId}` : '',
                  args.accessSummary === 'DAY_IP'
                    ? '最近' +
                      String(args.recentDays ?? 7) +
                      '天，错误率按发生异常或 HTTP 状态码 ≥ 400 的访问占比去重统计'
                    : '',
                  target?.title,
                  target && labels[target.type],
                  datasetSource?.title,
                  fields,
                  args.dateField
                    ? `支持按${
                        datasetSource?.fields.find(
                          (f) => f.id === args.dateField,
                        )?.title ?? '日期'
                      }筛选`
                    : '',
                  createWithLease
                    ? '将先创建基础草稿，再取得编辑租约保存设计。中断时请按 ID 核对'
                    : '',
                  widthLabel,
                  verification,
                  ...resources.imports.map(
                    (ds) => '导入 ' + ds.id + ' ' + (ds.title ?? ds.root),
                  ),
                  ...changes,
                  session
                    ? '只应用到正在编辑的画布，可撤销，需手动保存'
                    : '仅保存草稿，不发布',
                ]
                  .filter(Boolean)
                  .join(' · '),
            dismiss,
            async present(signal: AbortSignal) {
              presentation = signal;
              if (cancelled) throw new Error('预览已取消');
              signal.throwIfAborted();
              // 已打开时保持原页面和租约，确认卡显示所有修改目标。
              if (session) {
                assertContext();
                session.check();
                return;
              }
              await navigate('/clob/V1/ReportDefinition');
              signal.throwIfAborted();
              assertContext();
              await new Promise<void>((resolve, reject) => {
                const timeout = setTimeout(() => {
                  cleanup();
                  reject(new Error('无法打开报表设计预览'));
                }, 15_000);
                const stop = () => {
                  cleanup();
                  reject(new Error('已停止'));
                };
                signal.addEventListener('abort', stop, { once: true });
                const cleanup = () => {
                  clearTimeout(timeout);
                  signal.removeEventListener('abort', stop);
                };
                reportProposal.value = {
                  name,
                  design,
                  catalog,
                  catalogFor,
                  changes,
                  signal,
                  done: () => {
                    cleanup();
                    resolve();
                  },
                  fail: (error) => {
                    cleanup();
                    reject(error);
                  },
                };
              });
            },
            resultAction: session
              ? undefined
              : {
                  label: '打开报表设计器',
                  open() {
                    assertContext();
                    if (id && verified)
                      void navigate(
                        `/clob/V1/ReportDesigner?reportId=${encodeURIComponent(
                          id,
                        )}`,
                      );
                  },
                },
            recheck,
            async execute() {
              assertContext();
              if (cancelled || presentation?.aborted)
                throw new Error('预览已取消');
              if (attempted) throw new Error('已经尝试写入，请先复查');
              if (current) {
                const latest = await service.getDraft(current.reportId);
                assertContext();
                checkScope(latest);
                if (
                  latest.editable === false ||
                  !latest.draft ||
                  (latest.draftReviewStatus &&
                    reportStatus(latest.draftReviewStatus) !== 'Draft') ||
                  latest.optimisticLock !== current.optimisticLock ||
                  latest.definitionVersion !== current.definitionVersion
                )
                  throw new Error('报表已变化，请重新预览');
                // 只更新正在使用的设计器，持久化仍由其保存动作重新校验。
                if (session) {
                  if (cancelled || presentation?.aborted)
                    throw new Error('预览已取消');
                  attempted = true;
                  session.apply(design);
                  return '已应用到当前设计器，可撤销。请预览当前设计并保存，尚未写入草稿。';
                }
                const leaseId = await service.acquireEditLease(
                  current.reportId,
                );
                try {
                  assertContext();
                  if (cancelled || presentation?.aborted)
                    throw new Error('预览已取消');
                  attempted = true;
                  await service.saveDraft({
                    ...version(current),
                    name,
                    menuId: current.menuId ?? null,
                    design,
                    leaseId,
                  });
                } finally {
                  await service
                    .releaseEditLease(current.reportId, leaseId)
                    .catch(() => false);
                }
              } else {
                attempted = true;
                id = createWithLease
                  ? await saveNewExternalDesign(
                      service,
                      name,
                      design,
                      scope.orgId,
                      () => {
                        assertContext();
                        if (cancelled || presentation?.aborted)
                          throw new Error('预览已取消');
                      },
                      checkScope,
                      args.verifyComponent
                        ? async (draft) => {
                            id = draft.reportId;
                            verification = await verify(draft);
                          }
                        : undefined,
                    )
                  : await service.create({ name, design, orgId: scope.orgId });
              }
              if (!(await recheck()) || !verified)
                throw new Error(
                  '尚未核验保存结果' +
                    (id ? '（ID ' + id + '）' : '') +
                    '，请先复查',
                );
              dismiss();
              const saved = `草稿已保存并核验：${name}（ID ${id}，版本 ${
                verified.definitionVersion
              }）。`;
              if (args.verifyComponent) return saved + verification;
              if (
                !caps.savedPreviewEnabled ||
                !agentPermission(viewer, 'page') ||
                !agentPermission(viewer, 'query') ||
                !target
              )
                return `${saved}当前无法预览数据。`;
              try {
                const v = version(verified);
                const page = await viewer.page(v);
                assertContext();
                const actual = page.components.find((c) => c.id === target.id);
                if (
                  !actual || actual.queryOnly ||
                  actual.outputRestricted ||
                  !agentPermission(viewer, 'query')
                )
                  return saved + '预览组件不可用。';
                const plan=queryInputs(page,actual);
                if(plan.error)return saved+plan.error;
                if (
                  [...page.parameters,...plan.inputs.flatMap(c=>c.localParameters??[])].some(
                    (p) => p.required || p.requiredForAll,
                  )
                )
                  return saved + '请在设计器填写必填条件后复核。';
                const data = await viewer.query(v, target.id, {});
                assertContext();
                if (!agentPermission(viewer, 'query'))
                  return saved + '预览权限已变化。';
                return `${saved}已预览「${target.title}」，返回 ${
                  data.rows.length
                } 行。`;
              } catch {
                return `${saved}数据预览失败，请在设计器检查筛选条件或权限。`;
              }
            },
          };
        },
      };
    }),
  ];
}
