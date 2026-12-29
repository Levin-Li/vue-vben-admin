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
  const receipts = new Map<string, Proof>();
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
      if (p.resource === resource) receipts.delete(id);
  }
  function verified(
    resource: string,
    object: string,
    version: number,
    kind: Proof['kind'],
  ) {
    if (!object || !version) return;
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
    if (prior) return prior.id;
    const id = 'receipt-' + crypto.randomUUID().slice(0, 12);
    receipts.set(id, { id, resource, object, version, kind });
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
    hasDraft: () => drafts.size > 0,
    clear() {
      goals.clear();
      receipts.clear();
      drafts.clear();
      recent.length = 0;
    },
  };
}
