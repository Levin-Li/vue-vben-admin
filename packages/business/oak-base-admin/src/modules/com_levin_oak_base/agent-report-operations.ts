import { changeStructure } from './agent-report-structure';
import type {
  ReportPageDesign,
  ReportSourceCatalog,
} from './api/report-definition-management-service';
import {
  addComponent,
  addDataset,
  changeLayout,
} from './views/report-center/report-design';
import { analysisNames } from './views/report-center/report-analysis';

// 白名单按编辑对象划分。身份、租约、数据范围和外部连接均不接受模型赋值。
export const reportProperties = {
  dataset:
    'title remark relations externalRelations leftRelations joinRules aggregationMode fields filters whereExpression havingExpression filterMatch having havingMatch limit parameterBindings',
  field:
    'source name aggregation via reduce analysis formula formulaType coalesce branches otherwise display grain grainParameter sort sortPriority nulls title unit',
  component:
    'title type dataset position heightMode heightRem heightPercent minHeightRem maxHeightRem selectedFields chartSelection bindings pivot treeFields sheet combine plotMode referenceLine pieStyle visual interactions formatRules background tone titleFontScale aspectRatio spacing showTable decoration printOptions',
  parameter:
    'title type required requiredForAll defaultContext defaultValue choices owner',
  page: 'metricLinks dashboard layout filterLayout styleDefaults layoutRows background printTemplate',
} as const;
type Item = Record<string, unknown>;
function object(value: unknown): value is Item {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

// 检查整棵输入，避免原型写入、嵌套脚本属性和过深结构进入预览。
function inspect(value: unknown, depth = 0) {
  if (depth > 32) throw new Error('配置嵌套过深');
  if (typeof value === 'number' && !Number.isFinite(value))
    throw new Error('数值超出范围');
  if (Array.isArray(value)) value.forEach((v) => inspect(v, depth + 1));
  else if (object(value))
    for (const [k, v] of Object.entries(value)) {
      if (
        /^(?:__proto__|prototype|constructor|script|sql|queryOnly|permissionModel|modelSources|queryRelations|attributeGroups|scopeConditions|tenantId|dataSourceId|sharedDatasetId|sharedDatasetVersion|authorizedOrgIds|unsafeContext|requestContext|isSuperAdmin)$/i.test(
          k,
        )
      )
        throw new Error('配置包含不允许修改的属性');
      inspect(v, depth + 1);
    }
}

// 对样式和布局递归合并，数组、公式和筛选条件由每项操作整体替换。
function mergeStyle(previous: unknown, value: unknown): unknown {
  if (!object(value) || !object(previous)) return value;
  const result = { ...previous };
  for (const [key, item] of Object.entries(value)) {
    if (item === null) delete result[key];
    else result[key] = mergeStyle(previous[key], item);
  }
  return result;
}
const mergeable = new Set([
  'position',
  'visual',
  'spacing',
  'styleDefaults',
  'background',
  'printTemplate',
  'printOptions',
  'dashboard',
  'filterLayout',
  'pivot',
  'bindings',
  'parameterBindings',
]);

// 同一批操作始终由调用方在设计副本上执行，最后统一验证跨组件引用。
export function applyReportOperations(
  design: ReportPageDesign,
  catalog: ReportSourceCatalog,
  raw: unknown,
  accept?: unknown,
) {
  if (typeof raw !== 'string' || raw.length > 32000)
    throw new Error('请分批配置报表');
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    throw new Error('operations 需要合法的 JSON 数组');
  }
  if (!Array.isArray(list) || !list.length || list.length > 128)
    throw new Error('每次请提交 1 至 128 项操作');
  inspect(list);
  const changes: string[] = [];
  const chosen =
    accept === undefined
      ? undefined
      : String(accept)
          .split(',')
          .map((i) => Number(i.trim()));
  if (
    chosen &&
    (chosen.some((i) => !Number.isInteger(i) || i < 1 || i > list.length) ||
      new Set(chosen).size !== chosen.length)
  )
    throw new Error('请指定本批操作中的有效序号，每个序号只能出现一次');
  for (const [index, op] of list.entries()) {
    if (chosen && !chosen.includes(index + 1)) continue;
    if (
      object(op) &&
      ['copyAs', 'remove', 'moveTo'].some((k) => Object.hasOwn(op, k))
    ) {
      changes.push(String(index + 1) + '. ' + changeStructure(design, op));
      continue;
    }
    if (!object(op) || !object(op.set))
      throw new Error('每项操作需要目标和 set');
    const kind = Object.hasOwn(op, 'field')
      ? 'field'
      : Object.hasOwn(op, 'component')
        ? 'component'
        : Object.hasOwn(op, 'dataset')
          ? 'dataset'
          : Object.hasOwn(op, 'parameter')
            ? 'parameter'
            : 'page';
    const id = op[kind];
    const set = { ...op.set };
    const keys =
      kind === 'field'
        ? ['dataset', 'field', 'set', 'at']
        : [kind, 'set', 'at'];
    if (
      Object.keys(op).some((k) => !keys.includes(k)) ||
      typeof id !== 'string' ||
      !/^[a-z]\w{0,63}$/i.test(id)
    )
      throw new Error('请提供唯一的有效目标标识');
    let target: object;
    // 新数据集只能选择真实目录；已有数据集禁止静默切换主对象。
    if (kind === 'dataset') {
      let ds = design.datasets.find((d) => d.id === id);
      if (!ds) {
        if (
          typeof set.root !== 'string' ||
          !catalog.sources.some((s) => s.id === set.root)
        )
          throw new Error('请从目录选择主对象 root');
        ds = addDataset(design, set.root);
        ds.id = id;
        delete set.root;
      }
      if (ds.sharedDatasetId) throw new Error('引用数据集不可修改，请先复制');
      target = ds;
    } else if (kind === 'field') {
      const ds = design.datasets.find((d) => d.id === op.dataset);
      if (!ds) throw new Error('请先指定已有数据集');
      if (ds.sharedDatasetId) throw new Error('引用数据集不可修改，请先复制');
      let field = ds.fields.find((f) => f.fieldId === id);
      if (!field) {
        if (typeof set.name !== 'string')
          throw new Error('找不到字段，请核对 fieldId');
        field = {
          fieldId: id,
          source: ds.root,
          name: set.name,
          aggregation: 'NONE',
        };
        ds.fields.push(field);
      }
      target = field;
    } else if (kind === 'component') {
      let component = design.components.find((c) => c.id === id);
      if(component?.queryOnly)throw new Error('查询依赖由设计器管理，请操作展示图表');
      if (!component) {
        if (set.type === 'DECORATION') set.dataset = '';
        if (
          typeof set.dataset !== 'string' ||
          (set.type !== 'DECORATION' &&
            !design.datasets.some((d) => d.id === set.dataset))
        )
          throw new Error('请先选择图表数据集');
        component = addComponent(design, set.dataset);
        component.id = id;
        delete component.titleFontScale;
      }
      target = component;
    } else if (kind === 'parameter') {
      let param = design.parameters.find((p) => p.key === id);
      if (!param) {
        param = {
          key: id,
          type: 'TEXT',
          required: false,
          requiredForAll: false,
        };
        design.parameters.push(param);
      }
      target = param;
    } else {
      if (id !== 'page') throw new Error('页面目标请使用 page');
      target = design;
    }
    // 只合并指定属性，保留未指定的样式和位置。明确置空用于撤销可选配置。
    const allowed = reportProperties[kind].split(' ');
    // at 仅定位既有节点，首层仍受配置白名单限制。拒绝原型链、越界、标识变更和受保护字段。
    if (op.at !== undefined) {
      if (
        !Array.isArray(op.at) ||
        !op.at.length ||
        op.at.length > 20 ||
        !allowed.includes(op.at[0]) ||
        !Object.keys(set).length
      )
        throw Error('嵌套属性路径无效');
      let cursor: unknown = target;
      for (const segment of op.at) {
        if (Array.isArray(cursor)) {
          if (
            !Number.isSafeInteger(segment) ||
            segment < 0 ||
            segment >= cursor.length
          )
            throw Error('数组序号已失效');
          cursor = cursor[segment];
        } else {
          if (
            !object(cursor) ||
            typeof segment !== 'string' ||
            !Object.hasOwn(cursor, segment)
          )
            throw Error('配置路径已变化');
          inspect({ [segment]: true });
          cursor = cursor[segment];
        }
      }
      if (!object(cursor)) throw Error('请定位到要调整的配置对象');
      for (const [key, value] of Object.entries(set)) {
        if (
          !Object.hasOwn(cursor, key) ||
          ['id', 'fieldId', 'componentId', 'key', 'dataset', 'target'].includes(
            key,
          )
        )
          throw Error('局部调整只允许修改已有的非标识属性');
        if (value === null) delete cursor[key];
        else cursor[key] = mergeStyle(cursor[key], value);
      }
      changes.push(
        String(index + 1) +
          '. ' +
          id +
          ' · ' +
          op.at.join('.') +
          ' · ' +
          Object.keys(set).join('、'),
      );
      continue;
    }
    if (!Object.keys(set).length) throw new Error('请指定变更属性');
    for (const [key, value] of Object.entries(set)) {
      if (!allowed.includes(key)) throw new Error('该目标不支持属性 ' + key);
      const item = target as Item;
      if (key === 'layout') {
        if (
          (value !== 'CANVAS' && value !== 'GRID') ||
          !changeLayout(design, value)
        )
          throw new Error('布局无法安全转换');
      } else if (value === null) delete item[key];
      else if (mergeable.has(key)) item[key] = mergeStyle(item[key], value);
      else item[key] = value;
    }
    changes.push(
      String(index + 1) +
        '. ' +
        {
          dataset: '数据集',
          field: '字段',
          component: '组件',
          parameter: '参数',
          page: '页面',
        }[kind] +
        ' ' +
        id +
        ' ' +
        Object.keys(set).join('、'),
    );
  }
  // 分析名称与人工选择器共用同一份清单。
  for (const ds of design.datasets)
    for (const f of ds.fields) {
      if (f.analysis && !Object.hasOwn(analysisNames, f.analysis.kind))
        throw new Error('未知统计分析方式');
    }
  for (const component of design.components) {
    if (
      !['BAR', 'LINE', 'TABLE', 'PIE', 'METRIC', 'DECORATION'].includes(
        component.type,
      )
    )
      throw new Error('图表类型无效');
    if (component.type === 'DECORATION' && component.dataset)
      throw new Error('装饰组件不能绑定数据集');
  }
  if (!design.components.length) throw new Error('请至少配置一个报表组件');
  return changes;
}
