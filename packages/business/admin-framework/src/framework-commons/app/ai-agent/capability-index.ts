import type { BusinessPage } from './business-discovery';

type Action = {
  id: string;
  label: string;
  kind: string;
  target?: string;
  confirmation?: boolean;
  [key: string]: unknown;
};
type Frame = { revision: number; actions: Action[]; [key: string]: unknown };

// 目录用于发现，不授予执行能力。调用者每次传入当前授权页面。
export function discoverCapabilities(pages: BusinessPage[], query: string) {
  const words = query
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return undefined;
  return pages
    .flatMap((page) => {
      const docs = page.help;
      const operations = page.operations ?? [];
      const searchable = [
        page.breadcrumb,
        ...page.names,
        ...docs,
        ...page.actions,
        ...operations.map((op) => op.description),
      ]
        .join(' ')
        .normalize('NFKC')
        .toLowerCase();
      const matchedTerms = [
        ...new Set(words.filter((word) => searchable.includes(word))),
      ];
      if (!matchedTerms.length) return [];
      const matchedBy = [
        ['页面', [page.breadcrumb, ...page.names]],
        ['操作', page.actions],
        ['帮助', docs],
        ['说明', operations.map((op) => op.description)],
      ] as const;
      const reasons = matchedBy
        .filter(([, values]) =>
          matchedTerms.some((word) =>
            values.join(' ').normalize('NFKC').toLowerCase().includes(word),
          ),
        )
        .map(([label]) => label);
      const exact = [page.breadcrumb, ...page.names].some(
        (name) => name.normalize('NFKC').toLowerCase() === words.join(' '),
      );
      return [
        {
          page: page.breadcrumb,
          matchedTerms,
          matchedBy: reasons,
          exact,
          actions: page.actions.slice(0, 8),
          help: docs.slice(0, 3),
          notes: operations
            .filter((op) =>
              words.some((word) =>
                (op.label + op.description).toLowerCase().includes(word),
              ),
            )
            .slice(0, 3),
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(b.exact) - Number(a.exact) ||
        b.matchedTerms.length - a.matchedTerms.length ||
        b.matchedBy.length - a.matchedBy.length,
    )
    .slice(0, 6);
}

export function describeAction(action: Action, page?: BusinessPage) {
  const notes = page?.operations?.filter((op) => op.label === action.label);
  return {
    ...action,
    description: notes?.length === 1 ? notes[0]?.description : undefined,
    verification: action.confirmation
      ? '须按实际回执核验，触发不代表完成'
      : action.resultRegion
        ? '复核结果区域及实际数据'
        : action.kind === '输入' || action.kind === '选择'
          ? '核对字段回显与校验信息'
          : '复核最新页面与反馈',
  };
}

// 只比较最后一次显式观察。页面、授权代际、分页、目标序列或基线变化时退回完整投影。
export function frameReader() {
  let prior: { scope: string; frame: Frame } | undefined;
  return (frame: Frame, scope: string, since?: number) => {
    const base = prior;
    prior = { frame, scope };
    if (!base || base.scope !== scope || since !== base.frame.revision)
      return frame;
    const before = base.frame.actions;
    const sameOrder =
      before.length === frame.actions.length &&
      frame.actions.every((item, index) => {
        const old = before[index]!;
        return (
          old.kind === item.kind &&
          old.target === item.target &&
          old.label === item.label
        );
      });
    if (!sameOrder) return frame;
    const changed = frame.actions.flatMap(({ id, ...item }, index) => {
      const { id: oldId, ...old } = before[index]!;
      return JSON.stringify(old) === JSON.stringify(item)
        ? []
        : [{ index, action: { ...item, id } }];
    });
    const delta: Record<string, unknown> = {
      revision: frame.revision,
      baseRevision: since,
      changed,
      ids: frame.actions.map((item) => item.id),
      pending: frame.pending,
    };
    for (const key of new Set([
      ...Object.keys(base.frame),
      ...Object.keys(frame),
    ])) {
      if (['actions', 'revision', 'pending'].includes(key)) continue;
      if (JSON.stringify(frame[key]) !== JSON.stringify(base.frame[key]))
        delta[key] = frame[key] ?? null;
    }
    if (JSON.stringify(delta).length >= JSON.stringify(frame).length)
      return frame;
    // 下次读取从完整观察重新建立基线，避免多段增量依赖失效的历史。
    prior = undefined;
    return delta;
  };
}
