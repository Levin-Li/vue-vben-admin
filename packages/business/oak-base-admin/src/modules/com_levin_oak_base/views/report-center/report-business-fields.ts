import type { ReportRelation, ReportSourceCatalog } from '../../api/report-definition-management-service';

export function businessBranch(catalog: ReportSourceCatalog, root: string, path = '') {
  const visited = new Set([root]);
  const edges: ReportRelation[] = [];
  const labels: string[] = [];
  let source = catalog.sources.find(item => item.id === root);
  if (!source?.fields.length) return;
  for (const id of path ? path.split('/') : []) {
    const edge = catalog.relations.find(item => item.id === id && item.leftSource === source?.id);
    if (!edge || edges.length >= 7 || visited.has(edge.rightSource)) return;
    const target = catalog.sources.find(item => item.id === edge.rightSource);
    if (!target?.fields.length) return;
    const role = (edge.multipliesLeft ? target : source).fields.find(f => f.id ===
      (edge.multipliesLeft ? edge.rightField : edge.leftField))?.title;
    labels.push(role && role !== target.title ? target.title + '（' + role + '）' : target.title);
    visited.add(target.id);
    edges.push(edge);
    source = target;
  }
  const prefix = path ? path + '/' : '';
  const fields = source.fields.map(field => ({ ...field, source: source!.id, key: prefix + field.id,
    label: [...labels, field.title].join(' › '), edges }));
  const children = edges.length >= 7 ? [] : catalog.relations.filter(item => item.leftSource === source?.id
    && !visited.has(item.rightSource) && catalog.sources.some(s => s.id === item.rightSource && s.fields.length))
    .map(edge => prefix + edge.id);
  return { path, source, fields, edges, children, title: labels.at(-1) ?? source.title };
}

export function businessField(catalog: ReportSourceCatalog, root: string, key: string) {
  return businessBranch(catalog, root, key.substring(0, key.lastIndexOf('/')))?.fields.find(f => f.key === key);
}
