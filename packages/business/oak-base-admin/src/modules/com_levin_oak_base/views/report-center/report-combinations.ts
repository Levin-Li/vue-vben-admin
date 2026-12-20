import type {
  ReportComponent,
  ReportPageDesign,
} from '../../api/report-definition-management-service';
import type {
  ReportRuntimeResult,
  ReportComponentState,
  ReportRuntimePage,
} from '../report-view/report-runtime';

export interface ColumnPair {
  left: number;
  right: number;
  aggregate?: 'SUM' | 'MIN' | 'MAX' | 'COUNT';
}
export interface ReportCombination {
  tree?: { parent: number; root: string };
  mode: 'DESCENDANTS' | 'LEFT' | 'INNER' | 'UNION' | 'UNION_ALL';
  source: string;
  keys: ColumnPair[];
  columns: ColumnPair[];
}
export const combinationModes = {
  DESCENDANTS: '选择组织及其全部下级',
  LEFT: '保留主表全部行',
  INNER: '只保留匹配行',
  UNION_ALL: '纵向追加全部行',
  UNION: '纵向追加并去重',
};
export function outputColumns(design: ReportPageDesign, c: ReportComponent) {
  const fields = design.datasets.find((d) => d.id === c.dataset)?.fields ?? [];
  return (
    c.selectedFields
      ? c.selectedFields.map((id) => fields.find((f) => f.fieldId === id))
      : fields
  ).map((field, i) => field?.title || field?.name || '第' + (i + 1) + '列');
}
export function eligibleTable(c: ReportComponent) {
  return c.type === 'TABLE' && !c.pivot && !c.chartSelection && !c.sheet;
}
export function combinationErrors(design: ReportPageDesign) {
  const errors: string[] = [];
  const byId = new Map(design.components.map((c) => [c.id, c]));
  for (const c of design.components) {
    const spec = c.combine;
    if (!spec) continue;
    const source = byId.get(spec.source);
    const path = new Set<string>();
    let item: ReportComponent | undefined = c;
    while (item?.combine) {
      if (path.has(item.id) || path.size >= 8) {
        errors.push(c.title + ' 的表格组合存在循环或超过八层');
        break;
      }
      path.add(item.id);
      item = byId.get(item.combine.source);
    }
    if (
      !source ||
      !eligibleTable(source) ||
      !eligibleTable(c) ||
      !Object.hasOwn(combinationModes, spec.mode) ||
      !Array.isArray(spec.keys) ||
      !Array.isArray(spec.columns)
    ) {
      errors.push(c.title + ' 请选择有效的普通表格作为组合来源');
      continue;
    }
    const left = outputColumns(design, c).length,
      right = outputColumns(design, source).length;
    const union = spec.mode.startsWith('UNION');
    const pairs = [...spec.keys, ...spec.columns];
    const recursive = spec.mode === 'DESCENDANTS';
    if (
      recursive &&
      (!spec.tree ||
        !/^[a-zA-Z0-9._:-]{1,128}$/.test(spec.tree.root) ||
        !Number.isInteger(spec.tree.parent) ||
        spec.tree.parent < 0 ||
        spec.tree.parent >= right ||
        spec.keys.length !== 1 ||
        spec.columns.length ||
        spec.keys[0]?.right === spec.tree.parent)
    )
      errors.push(c.title + ' 请检查组织标识、上级标识与根组织');
    if (
      (!recursive && !spec.columns.length) ||
      spec.keys.length > 8 ||
      union !== (spec.keys.length === 0) ||
      (union && spec.columns.length !== left) ||
      pairs.some(
        (p) =>
          !p ||
          !Number.isInteger(p.left) ||
          !Number.isInteger(p.right) ||
          p.left < 0 ||
          p.right < 0 ||
          p.left >= left ||
          p.right >= right ||
          (p.aggregate &&
            (union ||
              spec.keys.includes(p) ||
              !['SUM', 'MAX', 'MIN', 'COUNT'].includes(p.aggregate))),
      ) ||
      new Set(pairs.map((p) => p.left)).size !== pairs.length
    )
      errors.push(c.title + ' 请检查匹配条件和列对应，目标列不能重复');
  }
  return errors;
}

const incomplete = '请缩小两张表的筛选范围，组合仅支持完整的第一页结果';
function check(result: ReportRuntimeResult, width: number) {
  if (
    result.hasMore ||
    result.rows.length >= 2000 ||
    (result.stats &&
      (result.stats.pageIndex !== 1 ||
        result.stats.total !== result.rows.length))
  )
    throw new Error(incomplete);
  if (
    result.rows.some(
      (row) =>
        row.length !== width ||
        row.some(
          (v) =>
            v !== null &&
            typeof v !== 'string' &&
            typeof v !== 'boolean' &&
            !(typeof v === 'number' && Number.isFinite(v)),
        ),
    )
  )
    throw new Error('组合列发生变化或类型不受支持');
}

function key(row: unknown[], keys: ColumnPair[], side: 'left' | 'right') {
  const tuple = keys.map((pair) => row[pair[side]]);
  return tuple.some((value) => value == null)
    ? undefined
    : JSON.stringify(tuple);
}

// 以十进制整数对齐小数位，避免财务值出现二进制浮点累加误差。
function aggregate(group: unknown[][], pair: ColumnPair) {
  const values = group.map((row) => row[pair.right]).filter((v) => v != null);
  if (!pair.aggregate) {
    if (group.length > 1)
      throw new Error('匹配到多行，请在来源表上先汇总，或为填充列选择统计方式');
    return values[0] ?? null;
  }
  if (pair.aggregate === 'COUNT') return values.length;
  if (!values.length) return null;
  const decimals = values.map((v) => {
    const raw = String(v);
    if (!/^-?\d{1,38}(?:\.\d{1,20})?$/.test(raw))
      throw new Error('汇总列必须是未脱敏的有效数值');
    return {
      amount: BigInt(raw.replace('.', '')),
      scale: raw.split('.')[1]?.length ?? 0,
    };
  });
  const scale = Math.max(...decimals.map((d) => d.scale));
  const scaled = decimals.map((d) => d.amount * 10n ** BigInt(scale - d.scale));
  const value = scaled.reduce((a, b) =>
    pair.aggregate === 'SUM'
      ? a + b
      : pair.aggregate === 'MAX'
        ? a > b
          ? a
          : b
        : a < b
          ? a
          : b,
  );
  const digits = (value < 0n ? -value : value)
    .toString()
    .padStart(scale + 1, '0');
  return (
    (value < 0n ? '-' : '') +
    (scale ? digits.slice(0, -scale) + '.' + digits.slice(-scale) : digits)
  );
}

export function combineRows(
  left: ReportRuntimeResult,
  right: ReportRuntimeResult,
  spec: ReportCombination,
  leftWidth: number,
  rightWidth: number,
) {
  check(left, leftWidth);
  check(right, rightWidth);
  if (left.snapshotId !== right.snapshotId)
    throw new Error('报表版本已变化，请刷新');
  const rows: unknown[][] = [];
  function push(row: unknown[]) {
    if (rows.length >= 1999) throw new Error(incomplete);
    rows.push(row);
  }
  if (spec.mode === 'DESCENDANTS') {
    const keyPair = spec.keys[0];
    if (!spec.tree || !keyPair) throw new Error('请先配置组织和上级标识');
    const children = new Map<string, string[]>(),
      seen = new Set<string>();
    for (const row of right.rows) {
      const id = String(row[keyPair.right] ?? ''),
        parent = String(row[spec.tree.parent] ?? '');
      if (!id || seen.has(id)) throw new Error('组织标识为空或重复');
      seen.add(id);
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent)!.push(id);
    }
    if (!seen.has(spec.tree.root))
      throw new Error('当前授权结果中未找到根组织');
    const allowed = new Set([spec.tree.root]);
    for (const id of allowed)
      for (const child of children.get(id) ?? []) {
        if (allowed.has(child)) throw new Error('组织关系存在循环');
        allowed.add(child);
      }
    return left.rows.filter((row) =>
      allowed.has(String(row[keyPair.left] ?? '')),
    );
  }
  if (spec.mode.startsWith('UNION')) {
    const unique = new Set<string>();
    const append = (row: unknown[]) => {
      if (spec.mode === 'UNION') {
        const id = JSON.stringify(row);
        if (unique.has(id)) return;
        unique.add(id);
      }
      push(row);
    };
    left.rows.forEach(append);
    for (const row of right.rows) {
      const out = Array<unknown>(leftWidth).fill(null);
      for (const p of spec.columns) out[p.left] = row[p.right];
      append(out);
    }
    return rows;
  }
  const groups = new Map<string, unknown[][]>();
  for (const row of right.rows) {
    const id = key(row, spec.keys, 'right');
    if (!id) continue;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(row);
  }
  const summaries = new Map(
    [...groups].map(([id, group]) => [
      id,
      spec.columns.map((p) => aggregate(group, p)),
    ]),
  );
  for (const row of left.rows) {
    const id = key(row, spec.keys, 'left');
    const values = id ? summaries.get(id) : undefined;
    if (!values && spec.mode === 'INNER') continue;
    const out = [...row];
    spec.columns.forEach((p, i) => {
      out[p.left] = values?.[i] ?? null;
    });
    push(out);
  }
  return rows;
}

// 组合只消费同一页面已返回的授权结果。依赖变化时重新计算，绝不展示失败前的原表数据。
export function combinationView(
  page: ReportRuntimePage,
  raw: Record<string, ReportComponentState>,
) {
  if (!page.combinations) return raw;
  const output = { ...raw };
  const done = new Set<string>(),
    path = new Set<string>();
  const byId = new Map(page.components.map((c) => [c.id, c]));
  function visit(id: string): ReportComponentState | undefined {
    if (done.has(id)) return output[id];
    const spec = page.combinations?.[id];
    if (!spec) return raw[id];
    const left = raw[id];
    if (!left) return;
    if (path.has(id) || path.size >= 8) throw new Error('组合依赖无效');
    path.add(id);
    let view: ReportComponentState = { ...left, result: null };
    try {
      const right = visit(spec.source);
      const a = byId.get(id),
        b = byId.get(spec.source);
      if (
        !a ||
        !b ||
        spec.restricted ||
        a.outputRestricted ||
        b.outputRestricted
      )
        throw new Error('组合所需的表格或列不可用');
      if (left.loading || right?.loading) view.loading = true;
      else if (left.result && right?.result) {
        view.result = {
          ...left.result,
          rows: combineRows(
            left.result,
            right.result,
            spec,
            a.columns.length,
            b.columns.length,
          ),
          stats: undefined,
        };
      } else if (
        !left.missingRequired &&
        !left.versionMismatch &&
        !left.cancelled &&
        !left.error
      )
        throw new Error('组合来源不可用，请先检查来源表格');
    } catch (error) {
      view = {
        ...view,
        loading: false,
        error: true,
        hint: error instanceof Error ? error.message : '组合失败',
      };
    } finally {
      path.delete(id);
    }
    done.add(id);
    output[id] = view;
    return view;
  }
  for (const id of Object.keys(page.combinations)) visit(id);
  return output;
}

// 模拟、预览、运行和导出共用依赖顺序，不按数据行补查来源。
export function combinationInputs(
  page: ReportRuntimePage,
  targets: ReadonlySet<string>,
) {
  const ids = new Set(targets);
  for (const id of targets) {
    let key = id;
    for (let depth = 0; depth < 8; depth++) {
      const source = page.combinations?.[key]?.source;
      if (!source || ids.has(source)) break;
      ids.add(source);
      key = source;
    }
  }
  return ids;
}
