import { servicePluginService } from './api/service-plugin-service';

// 助手和设置页按相同的分页协议加载，避免目录中后面的插件无法预填。
export async function loadPluginDirectory<T extends { id?: string }>(
  enabledOnly = false,
  verify?: () => void,
) {
  const rows: T[] = [];
  const seen = new Set<string>();
  const pageSize = 100;
  for (let pageIndex = 1; ; pageIndex++) {
    verify?.();
    const result = (await servicePluginService.list({
      ...(enabledOnly ? { enable: true } : {}),
      pageIndex,
      pageSize,
    })) as Record<string, unknown> | T[];
    verify?.();
    const page = Array.isArray(result) ? { items: result } : result;
    const items = page?.items ?? page?.records ?? page?.list ?? page?.data;
    if (!Array.isArray(items)) throw new Error('插件目录加载失败');
    if (!items.length) break;
    for (const item of items) {
      if (typeof item?.id !== 'string' || !item.id || seen.has(item.id))
        throw new Error('插件目录已变化，请刷新重试');
      seen.add(item.id);
      rows.push(item);
    }
    const total = Number(page.totals ?? page.total);
    if (total > 0 ? rows.length >= total : items.length < pageSize) break;
  }
  return rows;
}
