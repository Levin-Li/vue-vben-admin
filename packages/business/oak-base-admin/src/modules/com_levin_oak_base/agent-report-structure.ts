import type { ReportPageDesign } from './api/report-definition-management-service';
import {
  addParameter,
  duplicateComponent,
  duplicateDataset,
} from './views/report-center/report-design';
import {
  appendLayoutItem,
  removeLayoutItem,
} from './views/report-center/report-layout';

// 只调整设计副本，不提供删除报表、发布版本或共享定义的操作。
export function changeStructure(
  design: ReportPageDesign,
  op: Record<string, unknown>,
) {
  const kind = Object.hasOwn(op, 'component')
    ? 'component'
    : Object.hasOwn(op, 'dataset')
      ? 'dataset'
      : 'parameter';
  const action = Object.hasOwn(op, 'copyAs')
    ? 'copyAs'
    : Object.hasOwn(op, 'moveTo')
      ? 'moveTo'
      : 'remove';
  const id = op[kind];
  if (
    typeof id !== 'string' ||
    Object.keys(op).length !== 2 ||
    !Object.hasOwn(op, action)
  )
    throw Error('请指定单个结构操作及目标');
  const items =
    kind === 'component'
      ? design.components
      : kind === 'dataset'
        ? design.datasets
        : design.parameters;
  const index = items.findIndex(
    (item) => ('key' in item ? item.key : item.id) === id,
  );
  if (index < 0) throw Error('目标已不存在，请重读设计');
  if(kind==='component' && design.components[index]?.queryOnly)
    throw Error('查询依赖由设计器管理，请操作展示图表');
  if (action === 'moveTo') {
    const position = op.moveTo;
    if (
      typeof position !== 'number' ||
      !Number.isInteger(position) ||
      position < 0 ||
      position >= items.length
    )
      throw Error('目标位置无效');
    // 同一个对象集合内部重排，保持图表布局及绑定标识。
    const move = <T>(list: T[]) =>
      list.splice(position, 0, list.splice(index, 1)[0]!);
    if (kind === 'component') move(design.components);
    else if (kind === 'dataset') move(design.datasets);
    else move(design.parameters);
    return '调整顺序 ' + id + ' 至第 ' + (position + 1) + ' 项';
  }
  if (action === 'remove') {
    if (op.remove !== true) throw Error('移除需要明确目标');
    if (kind === 'component') {
      if (
        design.components.some(
          (c) =>
            c.combine?.source === id ||
            c.interactions?.some((a) => a.target === id),
        ) ||
        design.dashboard?.tabs.some((t) => t.componentIds.includes(id))
      )
        throw Error('请先解除组合、联动及页签引用');
      if (design.layoutRows)
        removeLayoutItem(design, { type: 'CHART', componentId: id });
      design.parameters = design.parameters.filter((p) => p.owner !== id);
    } else if (kind === 'dataset') {
      if (design.components.some((c) => c.dataset === id))
        throw Error('请先解除图表的数据集引用');
      if (design.metricLinks)
        design.metricLinks = design.metricLinks.filter((l) => l.dataset !== id);
    } else if (
      design.components.some((c) => Object.values(c.bindings).includes(id)) ||
      design.datasets.some((d) =>
        Object.values(d.parameterBindings ?? {}).includes(id),
      )
    )
      throw Error('请先解除筛选项绑定');
    items.splice(index, 1);
    return (
      '移除' +
      {
        component: '组件及其私有条件',
        dataset: '页面数据集',
        parameter: '参数',
      }[kind] +
      ' ' +
      id
    );
  }
  const key = op.copyAs;
  if (
    typeof key !== 'string' ||
    !/^[a-z]\w{0,63}$/i.test(key) ||
    ['prototype', 'constructor'].includes(key) ||
    items.some((item) => ('key' in item ? item.key : item.id) === key)
  )
    throw Error('请提供未使用的副本标识');
  if (kind === 'dataset') {
    const copy = duplicateDataset(design, index);
    if (!copy) throw Error('数据集已达上限');
    copy.id = key;
    if (design.metricLinks)
      design.metricLinks.push(
        ...design.metricLinks
          .filter((l) => l.dataset === id)
          .map((l) => ({ ...l, dataset: key })),
      );
  } else if (kind === 'component') {
    const copy = duplicateComponent(design, index);
    if (!copy) throw Error('图表无可用位置');
    copy.id = key;
    // 沿用人工复制规则，私有参数必须生成新的归属与键。
    for (const param of design.parameters.filter(
      (p) => p.owner === id && Object.values(copy.bindings).includes(p.key),
    )) {
      if (design.parameters.length >= 32) throw Error('筛选项已达上限');
      const next = addParameter(design);
      Object.assign(next, structuredClone(param), {
        key: next.key,
        owner: key,
      });
      for (const [local, bound] of Object.entries(copy.bindings))
        if (bound === param.key) copy.bindings[local] = next.key;
    }
    if (design.layoutRows?.length) {
      design.components.splice(index + 1, 1);
      if (!appendLayoutItem(design, { type: 'CHART', componentId: key }))
        throw Error('布局没有可用位置');
      design.components.push(copy);
    }
  } else throw Error('请通过参数声明添加筛选条件');
  return '复制 ' + id + ' 为 ' + key;
}
