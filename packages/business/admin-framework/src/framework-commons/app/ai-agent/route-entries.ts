import type { Router, RouteRecordRaw, RouteRecordNormalized } from 'vue-router';
import { nextTick } from 'vue';
import { isAgentTenant } from '../../agent-operation-policy';
import { MenuFailure, type Navigation } from './page';
import { matchPages } from './business-discovery';

type LocalEntry = {
  kind: 'route' | 'tab' | 'link';
  title: string;
  path: string;
  fullPath?: string;
  parameters: string[];
  record: RouteRecordNormalized;
  anchor?: HTMLAnchorElement;
};
type Tab = { fullPath?: string; path?: string };
const internal = (p: string) => /^\/(?!\/)[^\\\s]*$/.test(p);
const label = (value: unknown) =>
  typeof value === 'string' &&
  value.trim().length <= 100 &&
  !/[<>@/\r\n]|\d{9}|[\w-]{32}|密码|密钥|令牌|credential|secret|token/i.test(
    value,
  )
    ? value.trim()
    : '';
const blocked = (record: RouteRecordRaw | RouteRecordNormalized) => {
  const m = record.meta;
  return !!(
    m?.link ||
    m?.openInNewWindow ||
    m?.iframeSrc ||
    m?.menuVisibleWithForbidden ||
    m?.disabled ||
    isAgentTenant(String(m?.crudResource || '')) ||
    isAgentTenant(record.path)
  );
};

// 注册表只证明路由存在。逐层与访问树相交，不读取持久化的旧权限。
function authorized(router: Router, routes: readonly RouteRecordRaw[]) {
  const allowed = new Map<string, RouteRecordRaw>();
  function visit(items: readonly RouteRecordRaw[], base = '') {
    for (const row of items) {
      if (blocked(row)) continue;
      const path = row.path.startsWith('/')
        ? row.path
        : base.replace(/\/$/, '') + '/' + row.path;
      if (!internal(path)) continue;
      if (!row.redirect && (!row.children?.length || row.meta?.navigateOnClick))
        allowed.set(path, row);
      if (row.children) visit(row.children, path);
    }
  }
  visit(routes);
  return new Set(
    router.getRoutes().filter((record) => {
      const row = allowed.get(record.path);
      if (
        !row ||
        record.aliasOf ||
        record.redirect ||
        blocked(record) ||
        !record.components?.default
      )
        return false;
      if (row.name != null) return row.name === record.name;
      return (
        row.component === record.components.default ||
        row.components?.default === record.components.default
      );
    }),
  );
}

function visibleLinks(router: Router) {
  if (typeof document === 'undefined') return [];
  const root = document.querySelector('#__vben_main_content,main');
  if (
    !root ||
    [
      ...document.querySelectorAll(
        '[role=dialog],.ant-modal,.ant-drawer-content,[role=alertdialog]',
      ),
    ].some((el) => el.getClientRects().length)
  )
    return [];
  return [...root.querySelectorAll<HTMLAnchorElement>('a[href]')].flatMap(
    (anchor) => {
      if (
        anchor.closest(
          '[hidden],[inert],[aria-disabled=true],[aria-hidden=true],[data-agent-exclude],[data-sensitive=true],.agent-panel',
        ) ||
        anchor.hasAttribute('download') ||
        (anchor.target && anchor.target !== '_self') ||
        !anchor.getClientRects().length
      )
        return [];
      const box = anchor.getBoundingClientRect();
      if (
        box.width < 3 ||
        box.height < 3 ||
        getComputedStyle(anchor).visibility !== 'visible' ||
        !anchor.contains(
          document.elementFromPoint(
            box.x + box.width / 2,
            box.y + box.height / 2,
          ),
        )
      )
        return [];
      let url: URL;
      try {
        url = new URL(anchor.href, location.href);
      } catch {
        return [];
      }
      if (url.origin !== location.origin || url.username || url.password)
        return [];
      const base = router.options.history.base;
      const href = url.pathname + url.search + url.hash;
      if (!href.startsWith(base)) return [];
      const path = href.slice(base.length);
      return internal(path) ? [{ anchor, path }] : [];
    },
  );
}

export function routeProvider(
  router: Router,
  routes: () => readonly RouteRecordRaw[],
  tabs: () => readonly Tab[],
) {
  const permitted = () => authorized(router, routes());
  function resolve(path: string, allowed: Set<RouteRecordNormalized>) {
    if (!internal(path)) return;
    const to = router.resolve(path);
    const leaf = to.matched.at(-1);
    if (
      !leaf ||
      leaf.redirect ||
      to.matched.some(blocked) ||
      !allowed.has(leaf.aliasOf ?? leaf)
    )
      return;
    return to;
  }
  function entries() {
    const allowed = permitted();
    const result: LocalEntry[] = [];
    for (const record of allowed) {
      const title = label(record.meta.title);
      if (!title) continue;
      const parameters = [...record.path.matchAll(/:([\w]+)/g)].map(
        (m) => m[1]!,
      );
      if (parameters.length) {
        result.push({
          kind: 'route',
          record,
          path: record.path,
          title,
          parameters,
        });
        continue;
      }
      const to = resolve(record.path, allowed);
      if (!to || to.matched.at(-1) !== record) continue;
      const fullPath = router.resolve({
        path: record.path,
        query: to.meta.query,
      }).fullPath;
      result.push({
        kind: 'route',
        record,
        path: record.path,
        title,
        parameters,
        fullPath,
      });
    }
    function add(
      kind: 'tab' | 'link',
      path: string,
      anchor?: HTMLAnchorElement,
    ) {
      const to = resolve(path, allowed);
      if (!to) return;
      const record = to.matched.at(-1)!;
      const title = label(record.meta.title);
      if (!title) return;
      if (
        Object.entries(to.meta.query ?? {}).some(
          ([k, v]) => String(to.query[k]) !== String(v),
        )
      )
        return;
      result.push({
        kind,
        record,
        path: record.aliasOf?.path ?? record.path,
        title,
        parameters: [],
        fullPath: to.fullPath,
        anchor,
      });
    }
    for (const tab of tabs())
      if (tab.fullPath || tab.path) add('tab', tab.fullPath || tab.path!);
    for (const { anchor, path } of visibleLinks(router))
      add('link', path, anchor);
    return result;
  }
  return {
    entries,
    routeTitle: () =>
      label(
        resolve(router.currentRoute.value.fullPath, permitted())?.meta.title,
      ) || undefined,
    currentAuthorized: () =>
      !!resolve(router.currentRoute.value.fullPath, permitted()),
    async enter(entry: LocalEntry) {
      if (!entry.fullPath) throw new MenuFailure('context_required');
      const to = resolve(entry.fullPath, permitted());
      if (!to || to.matched.at(-1) !== entry.record)
        throw new MenuFailure('menu_changed');
      if (router.currentRoute.value.fullPath !== to.fullPath) {
        const failed = await router.push(to.fullPath);
        if (failed) throw new MenuFailure('navigation_failed');
      }
      await nextTick();
      if (
        router.currentRoute.value.fullPath !== to.fullPath ||
        !resolve(to.fullPath, permitted())
      )
        throw new MenuFailure('navigation_unverified');
    },
  };
}

export function entrySession(navigate: () => Navigation | undefined) {
  const refs = new Map<string, LocalEntry>();
  const scope = navigate()?.scope?.();
  const same = (a: LocalEntry, b: LocalEntry) =>
    a.kind === b.kind &&
    a.title === b.title &&
    a.record === b.record &&
    a.fullPath === b.fullPath &&
    a.anchor === b.anchor;
  function list(query: string, offset: number) {
    const nav = navigate();
    const rows = nav?.scope?.() === scope ? (nav?.entries?.() ?? []) : [];
    const info = new Map(nav?.directory?.().map((p) => [p.path, p]));
    const pages = rows.map((row) => {
      const metadata = info.get(row.path);
      return {
        title: row.title,
        breadcrumb: metadata?.breadcrumb || row.title,
        names: [row.title, ...(metadata?.names ?? [])],
        actions: metadata?.actions ?? [],
        help: metadata?.help ?? [],
        row,
      };
    });
    const direct = pages.filter((p) =>
      [p.breadcrumb, ...p.names].some((n) =>
        n.toLowerCase().includes(query.trim().toLowerCase()),
      ),
    );
    const selected = direct.length ? direct : matchPages(query, pages);
    const entries = selected.slice(offset, offset + 12).map((p) => {
      const row = pages.find((item) => item === p)!.row;
      let entry: string | undefined;
      if (row.fullPath) {
        entry =
          [...refs].find(([, prior]) => same(prior, row))?.[0] ??
          'entry-' + crypto.randomUUID();
        refs.set(entry, row);
        if (refs.size > 128) refs.delete(refs.keys().next().value!);
      }
      const group =
        p.breadcrumb === row.title ? undefined : label(p.breadcrumb);
      return {
        kind: row.kind,
        title: row.title,
        group,
        entry,
        parameters: row.parameters.length ? row.parameters : undefined,
        needsContext: !entry || undefined,
        current: entry ? row.fullPath === nav?.viewKey : undefined,
      };
    });
    return { entries, entryCount: selected.length };
  }
  async function open(
    ref: string,
    signal?: AbortSignal,
    checkpoint?: () => Promise<void>,
  ) {
    const nav = navigate(),
      entry = refs.get(ref),
      guard = nav?.captureSessionGuard?.();
    if (!nav || !guard || !entry || scope !== nav.scope?.())
      throw new MenuFailure('menu_changed');
    const start = nav.viewKey ?? nav.path;
    await guard();
    await checkpoint?.();
    signal?.throwIfAborted();
    const active = navigate();
    if (
      !active?.enter ||
      active.scope?.() !== scope ||
      (active.viewKey ?? active.path) !== start
    )
      throw new MenuFailure('menu_changed');
    const live = active.entries?.().find((row) => same(row, entry));
    if (!live) throw new MenuFailure('menu_changed');
    try {
      await active.enter(live);
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof MenuFailure) throw error;
      throw new MenuFailure('navigation_failed');
    }
    await guard();
    await checkpoint?.();
    signal?.throwIfAborted();
    const arrived = navigate();
    if (
      !arrived ||
      arrived.scope?.() !== scope ||
      !arrived.currentAuthorized?.() ||
      arrived.viewKey !== live.fullPath
    )
      throw new MenuFailure('navigation_unverified');
    return {
      title: live.title,
      result: '已通过授权入口进入' + live.title + '，请核对页面实际内容',
    };
  }
  return { list, open, clear: () => refs.clear() };
}
