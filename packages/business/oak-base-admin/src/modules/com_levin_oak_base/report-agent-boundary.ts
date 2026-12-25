import { withinAgentOperation } from '@levin/admin-framework/framework-commons/agent-operation-policy';

/** 仅检查报表契约中明确的来源标识，不把tenantId等身份上下文当作租户对象。 */
export function tenantReportSource(value: unknown, depth = 0): boolean {
  if (depth > 32) return true;
  if (Array.isArray(value))
    return value.some((item) => tenantReportSource(item, depth + 1));
  if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (['parameters', 'parameterBindings', 'defaultValue'].includes(key))
        continue;
      if ((key === 'root' || key === 'source') && item === 'tenants')
        return true;
      if (
        key === 'entityName' &&
        typeof item === 'string' &&
        /(?:^|\.)Tenant$/.test(item)
      )
        return true;
      if (tenantReportSource(item, depth + 1)) return true;
    }
  }
  return false;
}
export function assertAgentReport(value: unknown) {
  if (withinAgentOperation() && tenantReportSource(value))
    throw new Error('租户对象禁止 AI 操作，不能通过报表来源绕过');
}
export function assertAgentReportProjection(
  value: unknown,
  assistant = withinAgentOperation(),
) {
  if (!assistant || !value || typeof value !== 'object') return;
  const page = value as {
    components?: unknown;
    layout?: unknown;
    datasets?: unknown;
    agentRestricted?: boolean;
  };
  if (
    Array.isArray(page.components) &&
    page.layout &&
    !Array.isArray(page.datasets) &&
    page.agentRestricted !== false
  )
    throw new Error('无法证明报表不含租户对象，AI不得读取该运行页');
}
export function agentReportCatalog<T>(value: T): T {
  if (!value || typeof value !== 'object') return value;
  const catalog = value as {
    sources?: { id: string; entityName?: string }[];
    conditionSources?: { id: string; entityName?: string }[];
    relations?: { leftSource: string; rightSource: string }[];
  };
  if (!Array.isArray(catalog.sources)) return value;
  const denied = new Set(
    catalog.sources
      .filter((source) => source.id === 'tenants' || tenantReportSource(source))
      .map((source) => source.id),
  );
  return {
    ...catalog,
    sources: catalog.sources.filter((source) => !denied.has(source.id)),
    ...(catalog.conditionSources
      ? {
          conditionSources: catalog.conditionSources.filter(
            (source) => source.id !== 'tenants' && !tenantReportSource(source),
          ),
        }
      : {}),
    ...(catalog.relations
      ? {
          relations: catalog.relations.filter(
            (relation) =>
              !denied.has(relation.leftSource) &&
              !denied.has(relation.rightSource),
          ),
        }
      : {}),
  } as T;
}
