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
export function reportSkills(
  navigate: (path: string) => Promise<unknown>,
): AgentSkill[] {
  return [
    {
      id: `${prefix}catalog`,
      risk: 'read',
      permission: '报表查询',
      maxRecords: 80,
      description:
        '配置报表先查内置数据源，传 source 查其可用字段。fields 为逗号分隔的 字段ID:聚合:粒度:排序，如 date:NONE:DAY:ASC,id:COUNT。仅用真实字段。',
      inputSchema: { required: [], properties: { source: text } },
      available: () => can('catalog'),
      sourceBindings: agentServiceBindings(service, 'catalog'),
      async execute(args) {
        const { sources } = await service.catalog();
        const selected = sources.find((s) => s.id === args.source);
        if (args.source && !selected) throw new Error('报表数据源不存在');
        const data = selected
          ? selected.fields.map(({ id, title, type }) => ({ id, title, type }))
          : sources.map(({ id, title }) => ({ id, title }));
        return {
          data: data.slice(0, 80),
          count: Math.min(80, data.length),
          source: '报表字段目录',
        };
      },
    },
    {
      id: `${prefix}find`,
      risk: 'read',
      permission: '报表查询',
      maxRecords: 20,
      available: () => can('list', 'getDraft'),
      description:
        '按完整 name 精确搜索报表。传 reportId 查草稿组件和版本，修改前先读取，重名需用户选择。',
      inputSchema: { required: [], properties: { name: text, reportId: text } },
      sourceBindings: agentServiceBindings(service, 'list', 'getDraft'),
      async execute(args) {
        if (args.reportId) {
          const d = await service.getDraft(agentId(args.reportId, '报表'));
          checkScope(d);
          return {
            source,
            count: 1,
            data: {
              name: d.name,
              reportId: d.reportId,
              version: d.definitionVersion,
              components: d.draft?.components.map(({ id, title, type }) => ({
                id,
                title,
                type,
              })),
            },
          };
        }
        const { tenantId, orgId } = agentBusinessScope({});
        const page = await service.list({
          tenantId,
          orgIdList: orgId ? [orgId] : undefined,
          name: typeof args.name === 'string' ? args.name : undefined,
          pageIndex: 1,
          pageSize: 20,
        });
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
        id: prefix + operation,
        risk: 'confirm',
        permission: `报表草稿${edit ? '修改' : '创建'}`,
        maxRecords: 1,
        description: `${
          edit
            ? '修改报表草稿，传 reportId 和 version。name 改名，componentId 定位修改图表，传 source 新增图表。'
            : '创建报表草稿，name 名称，source 内置源。'
        }fields 用字段:聚合:粒度:排序，逗号分隔，例如 date:NONE:DAY:ASC,id:COUNT。聚合 NONE/COUNT/SUM/AVG/MAX/MIN，粒度 DAY/MONTH。dateField 日期范围，chart 类型，title 图表标题。确认后保存并预览。`,
        writeIntent: [
          '创建',
          '新建',
          '新增',
          '配置',
          '做一个',
          '生成',
          '修改',
          '调整',
          '更改',
          '改为',
          '改成',
          '添加',
          '保存',
        ],
        inputSchema: {
          required: edit
            ? ['reportId', 'version']
            : ['name', 'source', 'fields'],
          properties: {
            ...(edit
              ? {
                  reportId: text,
                  componentId: text,
                  version: { type: 'integer' as const, minimum: 0 },
                }
              : {}),
            name: text,
            title: text,
            source: text,
            dateField: text,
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
          ...agentServiceBindings(viewer, 'page', 'query'),
        ],
        async preview(args) {
          const identity = context();
          const scope = agentBusinessScope({});
          const assertContext = () => {
            if (
              context() !== identity ||
              !can('getDraft', 'catalog', 'capabilities', ...methods)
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
          let plan: ReturnType<typeof planReport>;
          try {
            plan = planReport(args, catalog, current);
          } catch (error) {
            if (current || !(error instanceof Error)) throw error;
            throw new AgentPlanError(error.message.slice(0, 180));
          }
          const { name, design, component } = plan;
          const target =
            component ?? design.components.find((c) => c.type !== 'DECORATION');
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
          const datasetSource = catalog.sources.find(
            (source) => source.id === dataset?.root,
          );
          const fields = dataset?.fields
            .map((field) => {
              const title =
                catalog.sources
                  .find((source) => source.id === field.source)
                  ?.fields.find((item) => item.id === field.name)?.title ??
                field.title ??
                field.name;
              return [
                title,
                labels[field.aggregation],
                labels[field.grain ?? ''],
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
          const dismiss = () => {
            if (reportProposal.value?.design === design)
              reportProposal.value = undefined;
          };
          return {
            source,
            description: [
              current
                ? `修改草稿 ${current.name}（${id}，版本 ${
                    current.definitionVersion
                  }）`
                : '创建草稿',
              name,
              reportTenantView.value ? '站点视角' : '当前登录范围',
              scope.orgId ? `组织 ${scope.orgId}` : '',
              target?.title,
              target && labels[target.type],
              datasetSource?.title,
              fields,
              args.dateField
                ? `支持按${
                    datasetSource?.fields.find((f) => f.id === args.dateField)
                      ?.title ?? '日期'
                  }筛选`
                : '',
              widthLabel,
              '仅保存草稿，不发布',
            ]
              .filter(Boolean)
              .join(' · '),
            dismiss,
            async present(signal: AbortSignal) {
              signal.throwIfAborted();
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
            resultAction: {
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
              if (current) {
                const latest = await service.getDraft(current.reportId);
                assertContext();
                checkScope(latest);
                if (
                  latest.optimisticLock !== current.optimisticLock ||
                  latest.definitionVersion !== current.definitionVersion
                )
                  throw new Error('报表已变化，请重新预览');
                const leaseId = await service.acquireEditLease(
                  current.reportId,
                );
                try {
                  assertContext();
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
                id = await service.create({ name, design, orgId: scope.orgId });
              }
              if (!(await recheck()) || !verified)
                throw new Error('尚未核验保存结果');
              dismiss();
              const saved = `草稿已保存并核验：${name}（ID ${id}，版本 ${
                verified.definitionVersion
              }）。`;
              if (
                !caps.savedPreviewEnabled ||
                !agentPermission(viewer, 'page') ||
                !agentPermission(viewer, 'query') ||
                !target
              )
                return `${saved}当前无法预览数据。`;
              try {
                const v = version(verified);
                await viewer.page(v);
                assertContext();
                const data = await viewer.query(v, target.id, {});
                assertContext();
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
