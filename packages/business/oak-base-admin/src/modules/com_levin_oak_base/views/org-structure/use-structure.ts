import type { RequestOptions } from '@levin/admin-framework';
import { OrgService } from '../../api/org-service';
import { onActivated, onBeforeUnmount, onDeactivated, ref } from 'vue';
import { rbacService } from '@levin/admin-framework/framework-commons/app/api/rbac-service';

import { createStructureCrudConfig } from './config';
import {
  flatRows,
  hierarchyDepths,
  memberScope,
  pathDepth,
  runLimited,
} from './structure';

type Row = Record<string, any>;

// 沿用 OrgService 的列表方法和授权元数据，保留服务端分页、排序、总数和导出行为。
class StructureService extends OrgService {
  private version = 0;
  constructor(private readonly onRows: (rows: Row[]) => void) {
    super();
  }
  protected override async request<T>(options: RequestOptions): Promise<T> {
    if (options.path !== 'list') return super.request<T>(options);
    const exporting = !!options.headers?.['X-Oak-Export-Page'];
    const version = exporting ? this.version : ++this.version;
    const result = await super.request<T>(options);
    const page = result as { items?: Row[] };
    if (!Array.isArray(page?.items)) return result;
    const items = flatRows(page.items);
    if (!exporting && version === this.version) this.onRows(items);
    return { ...result, items };
  }
}

export function useStructure() {
  const depths = ref(new Map<string, number>());
  let generation = 0;
  let visible = true;
  let current: Row[] = [];

  function stop() {
    generation++;
  }
  function load(rows: Row[]) {
    stop();
    current = rows;
    if (!visible) return;
    const version = generation;
    const active = () => version === generation;
    depths.value.clear();
    const tenants = new Set<string>();
    const jobs: Array<() => Promise<void>> = [];
    for (const row of rows) {
      const depth = pathDepth(row);
      if (depth) depths.value.set(row.id, depth);
      const scope = memberScope(row);
      if (!scope) continue;
      const { tenantId } = scope;
      if (!depth && !tenants.has(tenantId)) {
        tenants.add(tenantId);
        jobs.push(async () => {
          const tree =
            await rbacService.fetchAuthorizedOrgTreeByTenant(tenantId);
          if (active())
            for (const [id, depth] of hierarchyDepths(tree))
              if (!depths.value.has(id)) depths.value.set(id, depth);
        });
      }
    }
    void runLimited(
      jobs,
      async (job) => {
        try {
          await job();
        } catch {
          /* 未获授权或请求失败保留未知值，不能误报为零。 */
        }
      },
      active,
    );
  }
  function pause() {
    visible = false;
    stop();
  }
  onDeactivated(pause);
  onBeforeUnmount(pause);
  onActivated(() => {
    visible = true;
    if (current.length) load(current);
  });

  const config = createStructureCrudConfig({ depths });
  config.apiService = new StructureService(load);
  return { config };
}
