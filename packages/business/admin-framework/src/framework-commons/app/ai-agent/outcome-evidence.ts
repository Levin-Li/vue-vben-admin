/** 模型提炼的交付要求独立于待办。只接受本轮执行器给出的回执，页面文字不能创建回执。 */
export type Outcome = {
  id: string;
  description: string;
  needs: 'persisted' | 'verified';
  receipt?: string;
};
type Proof = {
  id: string;
  resource: string;
  version: number;
  kind: Outcome['needs'];
  object: string;
};
export function outcomeEvidence() {
  const goals = new Map<string, Outcome>();
  let latest: { id: string; text: string; recheck: () => Promise<void> } | undefined;
  const receipts = new Map<string, Proof>();
  // 暂时移出可匹配集合。只有原对象原版本的完整回读才能重新提供历史保存依据。
  const suspended = new Map<string, Proof>();
  const drafts = new Map<
    string,
    { label: string; version?: number; object?: string }
  >();
  const recent: string[] = [];
  function requireGoals(items: Outcome[]) {
    for (const item of items) {
      const old = goals.get(item.id);
      if (
        old &&
        (old.description !== item.description || old.needs !== item.needs)
      )
        continue;
      if (!old && goals.size >= 24) continue;
      const proof = item.receipt && receipts.get(item.receipt);
      if (!old) goals.set(item.id, { ...item, receipt: undefined });
      if (proof && proof.kind === item.needs) goals.set(item.id, { ...item });
    }
  }
  function edit(
    resource: string,
    label: string,
    version?: number,
    object?: string,
  ) {
    drafts.set(resource, { label, version, object });
    for (const [id, p] of receipts)
      if (p.resource === resource) {
        if (
          p.kind === 'persisted' &&
          object &&
          p.object === object &&
          p.version === version
        )
          suspended.set(id, p);
        receipts.delete(id);
        for (const goal of goals.values())
          if (goal.receipt === id) goal.receipt = undefined;
      }
  }
  function verified(
    resource: string,
    object: string,
    version: number,
    kind: Proof['kind'],
    storedReadback = false,
    feedback?: string,
    recheck?: () => Promise<void>,
  ) {
    if (!object || !version) return;
    for (const [id, p] of suspended) {
      if (p.resource !== resource || p.object !== object) continue;
      if (p.version < version) suspended.delete(id);
      else if (storedReadback && kind === 'verified' && p.version === version) {
        receipts.set(id, p);
        suspended.delete(id);
      }
    }
    for (const [id, p] of receipts)
      if (
        p.object === object &&
        p.resource === resource &&
        p.version !== version
      )
        receipts.delete(id);
    const draft = drafts.get(resource);
    if (
      kind === 'persisted' &&
      draft &&
      draft.object === object &&
      version > (draft.version ?? 0)
    )
      drafts.delete(resource);
    const prior = [...receipts.values()].find(
      (p) =>
        p.resource === resource &&
        p.object === object &&
        p.version === version &&
        p.kind === kind,
    );
    const id = prior?.id ?? 'receipt-' + crypto.randomUUID().slice(0, 12);
    if (!prior) receipts.set(id, { id, resource, object, version, kind });
    if (storedReadback && kind === 'verified')
      latest = feedback && recheck ? { id, text: feedback, recheck } : undefined;
    return id;
  }
  function remember(label: string) {
    if (!label || recent.includes(label)) return;
    recent.push(label);
    if (recent.length > 6) recent.shift();
  }
  const missing = () =>
    [...goals.values()]
      .filter((g) => !g.receipt || !receipts.has(g.receipt))
      .map((g) => g.description);
  const summary = () => ({
    outcomes: [...goals.values()].map((g) => ({
      ...g,
      matched: !!g.receipt && receipts.has(g.receipt),
      missing:
        g.receipt && receipts.has(g.receipt)
          ? undefined
          : '未关联有效的 ' +
            g.needs +
            ' 回执。仅按下方 proofs 的实际对象和版本核对，不能混用类别。',
    })),
    workingCopies: [...drafts.values()].map((d) => ({
      label: d.label,
      version: d.version,
      persistence: 'unverified',
    })),
    proofs: [...receipts.values()]
      .slice(-12)
      .map(({ id, kind, version }) => ({ id, kind, version })),
    observations: recent.slice(),
  });
  return {
    requireGoals,
    edit,
    verified,
    missing,
    remember,
    summary,
    // 仅展示仍有效的同对象同版本保存与回读。页面文字不参与凭据匹配。
    async readback() {
      const current = latest;
      const proof = current && receipts.get(current.id);
      if (!current || !proof || ![...receipts.values()].some(p =>
        p.kind === 'persisted' && p.object === proof.object &&
        p.resource === proof.resource && p.version === proof.version)) return;
      try {
        await current.recheck();
        if (current === latest && receipts.has(current.id)) return current.text;
      } catch { latest = undefined; }
    },
    hasDraft: () => drafts.size > 0,
    clear() {
      latest = undefined;
      goals.clear();
      receipts.clear();
      suspended.clear();
      drafts.clear();
      recent.length = 0;
    },
  };
}
