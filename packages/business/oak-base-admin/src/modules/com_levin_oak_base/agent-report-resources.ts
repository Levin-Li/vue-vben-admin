import type {
  ReportDataset,
  ReportSourceCatalog,
} from './api/report-definition-management-service';
import type { ReportExternalMetadata } from './api/report-data-source-service';
import { reportSharedDatasetService as shared } from './api/report-shared-dataset-service';
import { ReportDefinitionManagementService } from './api/report-definition-management-service';
import { agentPermission } from './agent-business-common';
import { reportTenantView } from './api/report-request-service';
import {
  copySharedDataset,
  referenceSharedDataset,
  canCopyScopeConditions,
} from './views/report-designer/shared-dataset-copy';
import {
  externalDesignType,
  isExternalReportDataSource,
} from './views/report-center/report-source-kind';
import { reportDirectory } from './agent-report-directory';

const service = new ReportDefinitionManagementService(true);
type Caps = Awaited<ReturnType<typeof service.capabilities>>;

// 通过设计器专用接口读取，不开放数据源管理接口或连接信息。
function check(caps: Caps, external: boolean) {
  if (!agentPermission(service, 'acquireEditLease'))
    throw new Error('没有报表编辑权限');
  if (external) {
    if (
      reportTenantView.value ||
      !caps.externalDatasetAvailable ||
      !caps.externalDatasetTypes?.length ||
      !agentPermission(service, 'designDataSources') ||
      !agentPermission(service, 'designDataSourceMetadata')
    )
      throw new Error('当前范围未开放外部来源');
  } else if (
    (reportTenantView.value && !caps.siteLocalSharedEnabled) ||
    !agentPermission(shared, 'list') ||
    !agentPermission(shared, 'published')
  )
    throw new Error('当前范围未开放共享数据集');
}

async function metadataFor(caps: Caps, id: string) {
  check(caps, true);
  const sources = await service.designDataSources();
  if (
    !sources.some(
      (s) =>
        s.id === id &&
        caps.externalDatasetTypes?.includes(externalDesignType(s.databaseType)),
    )
  )
    throw new Error('外部来源不可用');
  const metadata = await service.designDataSourceMetadata(id);
  check(caps, true);
  if (metadata.dataSourceId !== id) throw new Error('外部目录已变化');
  return metadata;
}

// 授权目录仅返回可用来源、表和字段。不向模型返回共享定义中的条件值。
export async function resourceDirectory(args: Record<string, unknown>) {
  const caps = await service.capabilities();
  const page = Number(args.page ?? 1);
  const size = Number(args.pageSize ?? 20);
  const keyword = String(args.keyword ?? '').trim();
  if (args.section === 'shared') {
    check(caps, false);
    const result = await shared.list(
      {
        pageIndex: page,
        pageSize: size,
        publishedOnly: true,
        ...(keyword ? { name: keyword } : {}),
      },
      true,
    );
    check(caps, false);
    return result.items.map(({ id, name, publishedVersion }) => ({
      id,
      name,
      publishedVersion,
    }));
  }
  check(caps, true);
  if (typeof args.connection !== 'string') {
    const sources = await service.designDataSources();
    check(caps, true);
    return sources
      .filter((s) =>
        caps.externalDatasetTypes?.includes(externalDesignType(s.databaseType)),
      )
      .filter(
        (s) =>
          !keyword ||
          [s.name, s.id, s.databaseType]
            .join(' ')
            .toLowerCase()
            .includes(keyword.toLowerCase()),
      )
      .slice((page - 1) * size, page * size)
      .map(({ id, name, databaseType }) => ({ id, name, databaseType }));
  }
  const data = await metadataFor(caps, args.connection);
  return reportDirectory(
    {
      relations: [],
      sources: data.tables.map((t) => ({
        id: t.id,
        title: t.name,
        fields: t.fields.map((f) => ({
          id: f.id,
          title: f.name,
          type: f.type,
        })),
      })),
    },
    args,
  );
}

export async function reportResources(
  args: Record<string, unknown>,
  caps: Caps,
  catalog: ReportSourceCatalog,
  existing: ReportDataset[],
) {
  const imports: ReportDataset[] = [];
  const metadata: Record<string, ReportExternalMetadata> = Object.create(null);
  // 引用和复制从服务端重新获取指定发布版本。禁止接受模型提供的共享快照。
  if (args.sharedId) {
    check(caps, false);
    const published = await shared.published(String(args.sharedId));
    check(caps, false);
    if (
      published.id !== args.sharedId ||
      published.publishedVersion !== args.sharedVersion
    )
      throw new Error('共享版本已变化，请重新选择');
    const item = published.definition;
    if (args.copyShared && !canCopyScopeConditions(item, catalog))
      throw new Error('不能复制此范围');
    imports.push(
      args.copyShared
        ? copySharedDataset(item, existing)
        : referenceSharedDataset(
            item,
            existing,
            published.id,
            published.publishedVersion,
          ),
    );
  } else if (args.connection && !args.recipe) {
    imports.push({
      id: '',
      root: String(args.table ?? ''),
      fields: [],
      filters: [],
      relations: [],
      dataSourceId: String(args.connection),
    });
  } else if (
    args.sharedVersion ||
    args.copyShared ||
    args.table ||
    args.asDataset
  )
    throw new Error('缺少来源');
  if (imports[0]) {
    if (
      !args.operations ||
      !/^[a-z]\w{0,63}$/i.test(String(args.asDataset ?? '')) ||
      existing.some((ds) => ds.id === args.asDataset) ||
      (args.sharedId && (args.connection || args.table))
    )
      throw new Error('请通过 asDataset 指定唯一的新数据集标识');
    imports[0].id = String(args.asDataset);
  }
  // 逐一核对每个已使用的连接。不同连接的同名表始终使用各自授权目录。
  const ids = new Set(
    [...existing, ...imports]
      .map((d) => d.dataSourceId)
      .filter((id): id is string => !!id && isExternalReportDataSource(id)),
  );
  if (args.recipe && args.connection) ids.add(String(args.connection));
  if (ids.size > 8) throw new Error('本次设计涉及超过八个连接，请分批核对');
  for (const id of ids) metadata[id] = await metadataFor(caps, id);
  return { imports, metadata };
}
