import {validChartTheme} from '../report-view/visuals/official-themes';
import { expressionParameters, expressionEnumParameters, queryExpressionInfo } from './report-query-expression';
import { allowsReference,barPlotModes } from './report-plot-modes';
import { ruleError } from './report-formats';
import { interactionError } from './report-interactions';
import type {
  ReportComponent,
  ReportDataset,
  ReportPageDesign,
  ReportParameter,
  ReportRelation,
  ReportSourceCatalog,
  ReportSourceField,
} from '../../api/report-definition-management-service';

import { dashboardError } from '../report-view/report-dashboard';
import { backgroundImage, isReportColor, isReportGradient } from '../report-view/report-background';
import { acceptsParameter, enumSignature } from './report-filter-bindings';
import { validHeight } from './report-size';
import { validFontScale } from './report-font';
import { validateLayoutRows } from './report-layout';
import { projectionError } from './report-projection';
import { isReportTextContext } from './report-context-options';
import { manyValues, noValue, operators, validFixed } from './report-operators';
import { resultErrors } from './report-result-rules';
import { formulaFields,joinErrors,modeOf } from './report-join-rules';
import { combinationErrors } from './report-combinations';
import {cascadeIssue} from './report-cascade';
import {metricError} from './report-metrics';
import { sheetError } from './report-sheet';
import { formulaInfo, specialOperand, crossesSources } from './report-formula';
import { validReportLiteral } from './report-literal';
import { hasInvalidLocalExternalRelations, isExternalReportDataSource } from './report-source-kind';

// 创建页面只记录布局和声明式数据，不包含身份、SQL 或脚本。
export function newReportDesign(title: string): ReportPageDesign {
  return {
    background: { color: '#ffffff', gradient: { from: '#ebf3ff', to: '#f4edff', direction: 'DIAGONAL' } },
    styleDefaults: { chartTheme: {preset:'default'} },
    components: [],
    datasets: [],
    layout: 'GRID',
    parameters: [],
    title,
    version: 1,
  };
}

function nextKey(prefix: string, used: Iterable<string>): string {
  const names = new Set(used);
  let index = 1;
  while (names.has(`${prefix}${index}`)) index += 1;
  return `${prefix}${index}`;
}

// 访问日志编译器要求独立于用户条件树的有界创建时间范围。
export function initialDatasetFilters(root: string): ReportDataset['filters'] {
  return root === 'accessLogs'
    ? [{ source: root, name: 'createTime', operator: 'EQ', period: 'RECENT', days: 7 }]
    : [];
}

// 每个数据集都有独立标识，页面可组合多个不同数据集。
export function addDataset(
  design: ReportPageDesign,
  root: string,
): ReportDataset {
  const dataset: ReportDataset = {
    permissionModel: 'DATASET',
    fields: [],
    filters: initialDatasetFilters(root),
    id: nextKey(
      'dataset',
      design.datasets.map((item) => item.id),
    ),
    relations: [],
    root,
  };
  design.datasets.push(dataset);
  return dataset;
}

/** 复制查询配置，副本和原数据集后续编辑互不影响。 */
export function duplicateDataset(design: ReportPageDesign, index: number): ReportDataset | undefined {
  const source = design.datasets[index];
  if (!source || design.datasets.length >= 32) return undefined;
  const copy = JSON.parse(JSON.stringify(source)) as ReportDataset;
  copy.id = nextKey('dataset', design.datasets.map((item) => item.id));
  if (copy.title) copy.title = `${copy.title.slice(0, 124)}（副本）`;
  design.datasets.splice(index + 1, 0, copy);
  return copy;
}

// 关联只从已授权目录中选择，不能形成循环或重复引用同一来源。
export function availableRelations(
  dataset: ReportDataset,
  catalog: ReportSourceCatalog,
): ReportRelation[] {
  const included = new Set([dataset.root]);
  for (const id of dataset.relations) {
    const relation = catalog.relations.find((item) => item.id === id);
    if (
      !relation ||
      !included.has(relation.leftSource) ||
      (included.has(relation.rightSource) && !dataset.joinRules?.[relation.id])
    ) {
      return [];
    }
    included.add(relation.rightSource);
  }
  return catalog.relations.filter(
    (relation) =>
      included.has(relation.leftSource) && !included.has(relation.rightSource),
  );
}

export function datasetFields(
  dataset: ReportDataset,
  catalog: ReportSourceCatalog,
): Array<ReportSourceField & { source: string; sourceTitle: string }> {
  const sources = new Set([dataset.root]);
  for (const id of dataset.relations) {
    const relation = catalog.relations.find((item) => item.id === id);
    if (relation) sources.add(relation.rightSource);
  }
  return catalog.sources.flatMap((source) =>
    sources.has(source.id)
      ? source.fields.map((field) => ({
          ...field,
          source: source.id,
          sourceTitle: source.title,
        }))
      : [],
  );
}

/** 筛选与关联使用完整受信条件目录；外部目录本身即为其条件目录。 */
export function datasetConditionFields(dataset: ReportDataset, catalog: ReportSourceCatalog) {
  return datasetFields(dataset, { ...catalog, sources: catalog.conditionSources ?? catalog.sources });
}

// 参数与组件的绑定保留在页面配置中，具体值由运行时用户选择。
export function addParameter(design: ReportPageDesign): ReportParameter {
  const parameter: ReportParameter = {
    key: nextKey(
      'parameter',
      design.parameters.map((item) => item.key),
    ),
    required: false,
    requiredForAll: false,
    title: '筛选条件',
    type: 'TEXT',
  };
  design.parameters.push(parameter);
  return parameter;
}

export function addComponent(
  design: ReportPageDesign,
  datasetId: string,
): ReportComponent {
  let bottom = 0;
  for (const item of design.components) {
    if(item.queryOnly)continue;
    bottom = Math.max(bottom, item.position.y + item.position.height);
  }
  const component: ReportComponent = {
    bindings: { ...design.datasets.find((item) => item.id === datasetId)?.parameterBindings },
    dataset: datasetId,
    id: nextKey(
      'component',
      design.components.map((item) => item.id),
    ),
    position:
      design.layout === 'CANVAS'
        ? { height: 160, width: 240, x: 0, y: Math.min(10_000, bottom) }
        : {
            height: 4,
            width: 6,
            x: 0,
            y: bottom,
          },
    title: '新报表',
    titleFontScale: 1,
    heightMode: 'AUTO',
    tone: 'INHERIT',
    type: 'TABLE',
  };
  design.components.push(component);
  return component;
}

/** 复制组件外观及条件绑定，数据集仍由原组件和副本共享。 */
export function duplicateComponent(design: ReportPageDesign, index: number): ReportComponent | undefined {
  const source = design.components[index];
  if (!source || source.queryOnly || design.components.length >= 100) return undefined;
  const bottom = Math.max(0, ...design.components.filter(c=>!c.queryOnly).map((item) => item.position.y + item.position.height));
  const position = { ...source.position, y: bottom };
  if (design.layout === 'GRID') {
    if (!validGridPosition(position) || design.components.some((item) => !item.queryOnly && (!validGridPosition(item.position) || overlaps(position, item.position)))) return undefined;
  } else if (![position.x, position.y, position.width, position.height].every(Number.isSafeInteger)
      || position.x < 0 || position.y < 0 || position.width < 1 || position.height < 1
      || position.x > 10_000 || position.y > 10_000 || position.width > 10_000 || position.height > 10_000) return undefined;
  const copy = JSON.parse(JSON.stringify(source)) as ReportComponent;
  copy.id = nextKey('component', design.components.map((item) => item.id));
  copy.title = `${copy.title.slice(0, 124)}（副本）`;
  if(copy.combine?.mode==='LOCAL')copy.combine.source=copy.id;
  copy.position = position;
  design.components.splice(index + 1, 0, copy);
  return copy;
}

// 网格和自由画布使用不同坐标单位，切换时保留大致位置和尺寸。
export function changeLayout(
  design: ReportPageDesign,
  layout: ReportPageDesign['layout'],
): boolean {
  if (design.layout === layout) return true;
  const factor = layout === 'CANVAS' ? 40 : 1 / 40;
  // 先在副本上完成转换，任何组件越界时保留整页原布局。
  const visible=design.components.filter(c=>!c.queryOnly);
  const positions = visible.map(({ position }) => ({
    x: Math.round(position.x * factor),
    y: Math.round(position.y * factor),
    width: Math.max(1, Math.round(position.width * factor)),
    height: Math.max(1, Math.round(position.height * factor)),
  }));
  for (const position of positions) {
    if (![position.x, position.y, position.width, position.height].every(Number.isSafeInteger)
        || position.x < 0 || position.y < 0 || position.width > 10_000 || position.height > 10_000
        || position.x > 10_000 || position.y > 10_000) return false;
    if (layout === 'GRID') {
      position.width = Math.min(12, position.width);
      position.x = Math.min(12 - position.width, position.x);
    }
  }
  if (layout === 'GRID') {
    // 按视觉顺序向下寻找空位，不修改数据集或参数绑定。
    const placed: GridPosition[] = [];
    const ordered = [...positions].sort((a, b) => a.y - b.y || a.x - b.x);
    for (const position of ordered) {
      let collisions = placed.filter((other) => overlaps(position, other));
      while (collisions.length) {
        position.y = Math.max(...collisions.map((other) => other.y + other.height));
        collisions = placed.filter((other) => overlaps(position, other));
      }
      if (!validGridPosition(position)) return false;
      placed.push(position);
    }
  }
  visible.forEach((component, index) => Object.assign(component.position, positions[index]));
  design.layout = layout;
  return true;
}

// 自由画布拖动更新像素坐标，边界与后端配置契约一致。
export function moveCanvasComponent(
  design: ReportPageDesign,
  index: number,
  x: number,
  y: number,
): void {
  const component = design.components[index];
  if (
    design.layout !== 'CANVAS' ||
    !component ||
    !Number.isFinite(x) ||
    !Number.isFinite(y)
  )
    return;
  component.position.x = Math.min(10_000, Math.max(0, Math.round(x)));
  component.position.y = Math.min(10_000, Math.max(0, Math.round(y)));
}

type GridPosition = ReportComponent['position'];

function overlaps(a: GridPosition, b: GridPosition): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width
    && a.y < b.y + b.height && b.y < a.y + a.height;
}

function validGridPosition(position: GridPosition): boolean {
  return [position.x, position.y, position.width, position.height].every(Number.isInteger)
    && position.x >= 0 && position.y >= 0 && position.width >= 1 && position.height >= 1
    && position.x + position.width <= 12 && position.y + position.height <= 10_000;
}

/** 设置每行一、二或三个组件，只移动当前组件并避让既有布局。 */
export function setGridComponentColumns(design: ReportPageDesign, index: number, columns: 1 | 2 | 3): boolean {
  const component = design.components[index];
  if (design.layout !== 'GRID' || !component || ![1, 2, 3].includes(columns)) return false;
  const width = 12 / columns;
  const slots = Array.from({ length: columns }, (_, slot) => slot * width)
    .sort((a, b) => Math.abs(a - component.position.x) - Math.abs(b - component.position.x));
  const others = design.components.filter((c, itemIndex) => !c.queryOnly && itemIndex !== index).map((item) => item.position);
  // 新增组件默认位于上一行下方，改成窄卡片时先尝试并入紧邻的上一行。
  const previousRows = [...new Set(others.filter((other) => other.y + other.height === component.position.y)
    .map((other) => other.y))].sort((a, b) => b - a);
  for (const previousY of previousRows) {
    for (const x of slots) {
      const next = { ...component.position, x, y: previousY, width };
      if (validGridPosition(next) && !others.some((other) => overlaps(next, other))) {
        Object.assign(component.position, next);
        return true;
      }
    }
  }
  let y = component.position.y;
  // 每次跳到碰撞组件的底边，最多处理现有组件数加一次。
  for (let attempt = 0; attempt <= others.length; attempt++) {
    for (const x of slots) {
      const next = { ...component.position, x, y, width };
      if (validGridPosition(next) && !others.some((other) => overlaps(next, other))) {
        Object.assign(component.position, next);
        return true;
      }
    }
    const bottoms = others.filter((other) => other.y + other.height > y).map((other) => other.y + other.height);
    if (!bottoms.length) return false;
    y = Math.min(...bottoms);
  }
  return false;
}

/** 放置到空白网格，不改变组件尺寸或其他组件。 */
export function moveGridComponent(design: ReportPageDesign, index: number, x: number, y: number): boolean {
  const component = design.components[index];
  if (design.layout !== 'GRID' || !component) return false;
  const next = { ...component.position, x, y };
  if (!validGridPosition(next) || design.components.some((other, i) => !other.queryOnly && i !== index && overlaps(next, other.position))) return false;
  component.position.x = x;
  component.position.y = y;
  return true;
}

/** 交换网格位置；尺寸不兼容或与其他组件重叠时保持原样。 */
export function swapGridComponents(
  design: ReportPageDesign,
  from: number,
  to: number,
): boolean {
  if (
    design.layout !== 'GRID' ||
    from < 0 ||
    to < 0 ||
    from >= design.components.length ||
    to >= design.components.length ||
    from === to
  ) return false;
  const first = design.components[from];
  const second = design.components[to];
  if (!first || !second) return false;
  const a = { ...first.position, x: second.position.x, y: second.position.y };
  const b = { ...second.position, x: first.position.x, y: first.position.y };
  if (!validGridPosition(a) || !validGridPosition(b) || overlaps(a, b)
      || design.components.some((other, index) => !other.queryOnly && index !== from && index !== to && (overlaps(a, other.position) || overlaps(b, other.position)))) return false;
  first.position.x = a.x; first.position.y = a.y;
  second.position.x = b.x; second.position.y = b.y;
  return true;
}

// 客户端提示只辅助编辑，最终结构、权限和范围仍由服务端验证。
export function validateReportDesign(
  design: ReportPageDesign,
  catalog: ReportSourceCatalog,
  catalogForDataset: (dataset: ReportDataset) => ReportSourceCatalog = () => catalog,
  mode: 'draft' | 'review' = 'review',
): string[] {
  const pending = (c:ReportComponent) => mode === 'draft' && c.type !== 'DECORATION' && c.dataset === '';
  const pendingCharts = design.components.some(pending);
  const errors: string[] = combinationErrors(design);
  const derivedIssue=metricError(design);
  if(derivedIssue)errors.push(derivedIssue);
  const keyPattern = /^[A-Z]\w{0,63}$/i;
  const reserved = new Set([
    'authorizedOrgIds',
    'confidentialLevel',
    'isSuperAdmin',
    'tenantId',
    'userId',
  ]);
  if (!design.title.trim() || design.title.length > 128)
    errors.push('请填写不超过 128 个字符的页面名称');
  if(design.styleDefaults?.chartTheme!==undefined&&!validChartTheme(design.styleDefaults.chartTheme))errors.push('请重新选择报表图表主题');
  if (design.styleDefaults?.chartColor !== undefined && design.styleDefaults.chartColor !== 'SYSTEM' && !/^#[0-9a-f]{6}$/i.test(design.styleDefaults.chartColor))
    errors.push('图表主题色必须为不透明颜色');
  for (const background of [design.styleDefaults?.layoutBackground, design.styleDefaults?.chartBackground]) {
    if ((background?.color && !isReportColor(background.color)) || (background?.gradient && !isReportGradient(background.gradient)))
      errors.push('默认背景格式不受支持');
  }
  if (design.background.image && !backgroundImage(design.background.image))
    errors.push('背景图片格式不受支持');
  if (design.background.imageFit && (!design.background.image || !['COVER', 'CONTAIN', 'STRETCH', 'TILE'].includes(design.background.imageFit)))
    errors.push('背景图片填充方式不受支持');
  if (design.background.padding != null && (!Number.isInteger(design.background.padding) || design.background.padding < 0 || design.background.padding > 999))
    errors.push('页面内边距须为 0 至 999 的整数');
  if (design.background.mode && !['GRADIENT', 'IMAGE'].includes(design.background.mode))
    errors.push('页面背景模式不受支持');
  if (design.background.color && !isReportColor(design.background.color)) errors.push('页面背景颜色格式不受支持');
  if (design.background.gradient && !isReportGradient(design.background.gradient)) errors.push('页面渐变配置不受支持');
  if (design.components.some((component) => (component.background?.color && !isReportColor(component.background.color))
    || (component.background?.gradient && !isReportGradient(component.background.gradient)))) errors.push('图表背景配置不受支持');
  const visible=design.components.filter(c=>!c.queryOnly);
  if (visible.length === 0 && !design.layoutRows?.length) errors.push('请至少添加一个报表组件或布局');
  if (design.layoutRows && (design.layout !== 'GRID' || !validateLayoutRows(design.layoutRows, new Set(visible.map((item) => item.id)))))
    errors.push('图表布局无效，请检查容器和图表');
  if (!design.layoutRows && design.layout === 'GRID' && visible.some((component, index) =>
    visible.slice(index + 1).some((other) => overlaps(component.position, other.position)))) {
    errors.push('网格组件位置重叠，请调整布局');
  }
  if (
    design.parameters.length > 32 ||
    design.datasets.length > 32 ||
    design.components.length > 100
  ) {
    errors.push('页面中的条件、数据集或组件数量超出限制');
  }
  const parameterKeys = new Set<string>();
  for (const parameter of design.parameters) {
    if (parameter.defaultValue != null && ((parameter.type !== 'DATE' && parameter.type !== 'DATETIME') ||
        !validReportLiteral(parameter.defaultValue, parameter.type))) errors.push('请检查筛选条件的默认时间');
    if (parameter.defaultContext && !((parameter.type === 'TEXT' && (isReportTextContext(parameter.defaultContext) || parameter.defaultContext === 'CURRENT_ORG_ID'))
      || (parameter.type === 'ORGANIZATION' && parameter.defaultContext === 'CURRENT_ORG_ID')))
      errors.push(`筛选条件 ${parameter.title || parameter.key} 的默认值类型不匹配`);
    if (parameter.type === 'TIME_GRAIN' && !parameter.required)
      errors.push(`时间粒度条件 ${parameter.title || parameter.key} 必须为必填`);
    if (
      parameter.title !== undefined &&
      (!parameter.title.trim() || parameter.title.length > 128)
    ) {
      errors.push('请填写有效的共享条件名称');
    }
    if (
      !keyPattern.test(parameter.key) ||
      reserved.has(parameter.key) ||
      parameterKeys.has(parameter.key)
    ) {
      errors.push('共享条件标识无效或重复');
    }
    parameterKeys.add(parameter.key);
  }
  const datasetKeys = new Set<string>();
  for (const dataset of design.datasets) {
    const datasetCatalog = catalogForDataset(dataset);
    if (hasInvalidLocalExternalRelations(dataset)) errors.push(`本地数据集 ${dataset.id} 不能包含外部关联`);
    if (dataset.title != null && (!dataset.title.trim() || dataset.title.length > 128))
      errors.push(`数据集 ${dataset.id} 的名称无效`);
    if (dataset.remark != null && (!dataset.remark.trim() || dataset.remark.length > 256 || /[\x00-\x1f\x7f]/.test(dataset.remark)))
      errors.push(`数据集 ${dataset.id} 的备注无效`);
    const fieldIds = dataset.fields.map((field) => field.fieldId).filter((id): id is string => Boolean(id));
    if (new Set(fieldIds).size !== fieldIds.length || fieldIds.some((id) => !keyPattern.test(id)))
      errors.push(`数据集 ${dataset.id} 的字段标识无效或重复`);
    if (!keyPattern.test(dataset.id) || datasetKeys.has(dataset.id))
      errors.push('数据集标识无效或重复');
    datasetKeys.add(dataset.id);
    if (!datasetCatalog.sources.some((source) => source.id === dataset.root)) {
      errors.push(`数据集 ${dataset.id} 的数据源不可用`);
    }
    const included = new Set([dataset.root]);
    if (dataset.leftRelations && (new Set(dataset.leftRelations).size !== dataset.leftRelations.length || dataset.leftRelations.some((id) => !dataset.relations.includes(id))))
      errors.push(`数据集 ${dataset.id} 的左连接配置无效`);
    const multiplying: ReportRelation[] = [];
    for (const relationId of dataset.relations) {
      const relation = datasetCatalog.relations.find((item) => item.id === relationId);
      if (
        !relation ||
        !included.has(relation.leftSource) ||
        (included.has(relation.rightSource) && !dataset.joinRules?.[relation.id])
      ) {
        errors.push(`数据集 ${dataset.id} 的关联不可用`);
        break;
      }
      included.add(relation.rightSource);
      // 私有关系的唯一性依赖实际主键及完整条件，由服务端核验。
      if (relation.multipliesLeft && modeOf(dataset,relation.id)==='JOIN'
          && !dataset.queryRelations?.some(edge=>edge.id===relation.id)) multiplying.push(relation);
    }
    if (dataset.fields.length === 0)
      errors.push(`数据集 ${dataset.id} 尚未选择字段`);
    if (dataset.limit !== undefined) {
      if (!Number.isInteger(dataset.limit) || dataset.limit < 1 || dataset.limit > 2147483646)
        errors.push(`数据集 ${dataset.id} 的记录数限制须为正整数`);
      if (dataset.permissionModel!=='DATASET' && !dataset.fields.some((field) => field.sort))
        errors.push(`数据集 ${dataset.id} 配置显示数量时须先设置排序`);
    }
    if (
      dataset.relations.length > 7 ||
      dataset.fields.length > 64 ||
      dataset.filters.length > 64
    ) {
      errors.push(`数据集 ${dataset.id} 的关联、字段或筛选数量超出限制`);
    }
    errors.push(...resultErrors(dataset, datasetCatalog), ...joinErrors(dataset,datasetCatalog));
    const fields = datasetFields(dataset, datasetCatalog);
    for (const field of dataset.fields) {
      if (field.title != null && (typeof field.title !== 'string' || !field.title.trim()
          || field.title.length > 128 || /[\u0000-\u001F\u007F-\u009F]/.test(field.title)))
        errors.push(`数据集 ${dataset.id} 的字段显示名称无效`);
      const metadata = fields.find(
        (item) => item.source === field.source && item.id === field.name,
      );
      if (!metadata) errors.push(`数据集 ${dataset.id} 包含不可用字段`);
      else if (!field.reduce && !field.formula && metadata.type === 'ENUM' && !['NONE', 'COUNT','UNIQUE'].includes(field.aggregation))
        errors.push(`字段 ${metadata.title} 仅支持直接展示或计数`);
      else if (
        ['AVG', 'SUM'].includes(field.aggregation) &&
        !field.reduce && !['DECIMAL', 'INTEGER'].includes(field.formulaType ?? metadata.type)
      ) {
        errors.push(`字段 ${metadata.title} 不能求和或计算平均值`);
      } else if (
        ['MAX', 'MIN'].includes(field.aggregation) &&
        !field.reduce && !field.formula && metadata.type === 'BOOLEAN'
      ) {
        errors.push(`字段 ${metadata.title} 不能计算最小或最大值`);
      }
      if ((field.grain || field.grainParameter) && (!metadata || !['DATE', 'DATETIME'].includes(metadata.type)
          || field.aggregation !== 'NONE' || (!!field.grain && !!field.grainParameter)
          || (!!field.grainParameter && !keyPattern.test(field.grainParameter))))
        errors.push(`数据集 ${dataset.id} 的时间分组字段无效`);
      if (metadata) {
        if (field.formula) {
          try {
            const info=dataset.permissionModel==='DATASET' ? queryExpressionInfo(field.formula,
              [...formulaFields(dataset,datasetCatalog,field.source).map(f=>({key:f.id,title:f.title,type:f.type})),...datasetConditionFields(dataset,datasetCatalog).flatMap(f=>[{key:f.source+':'+f.id,title:f.title,type:f.type},...datasetCatalog.relations.filter(edge=>dataset.relations.includes(edge.id)&&edge.rightSource===f.source).map(edge=>({key:'via:'+edge.id+':'+f.id,title:f.title,type:f.type}))])],
              design.parameters.map(p=>({id:p.key,title:p.title??p.key,type:p.type,page:true})),metadata.type)
              : formulaInfo(field.formula,formulaFields(dataset,datasetCatalog,field.source),metadata.type);
            if (multiplying.length && field.aggregation!=='NONE' && crossesSources(field.formula))
              errors.push('先按关联键汇总或移除多条明细，再使用跨表统计');
            if (info.type!==field.formulaType || info.aggregate!==(field.aggregation==='CALC') || field.grain || field.grainParameter || dataset.aggregationMode)
              errors.push('请重新确认公式类型与汇总方式');
          } catch (e) { errors.push((e as Error).message); }
        }
        if (field.branches || field.otherwise || field.coalesce) {
          const label = field.title || metadata.title;
          const sameSource = fields.filter(item => item.source === field.source);
          if (dataset.aggregationMode || field.grain || field.grainParameter
              || dataset.root === 'dailyAccess') errors.push(`字段 ${label} 的计算方式与来源或汇总方式不兼容`);
          if (field.coalesce) {
            if (field.branches || field.otherwise || field.coalesce.length < 2 || field.coalesce.length > 16 ||
                !field.coalesce.includes(field.name) || new Set(field.coalesce).size !== field.coalesce.length ||
                field.coalesce.some(key => !sameSource.some(item => item.id === key && item.type === metadata.type)))
              errors.push(`字段 ${label} 需要至少两个不同的同类型候选字段`);
          } else {
            if (!field.branches?.length || !field.otherwise) errors.push(`字段 ${label} 缺少条件分支或否则结果`);
            for (const [i, branch] of (field.branches ?? []).entries()) {
              if (!branch.conditions.length || branch.conditions.some(test => {
                const target = sameSource.find(item => item.id === test.name && item.source === test.source);
                return !target || !(specialOperand(test,sameSource) || validFixed(target, test, false, true));
              })) errors.push(`字段 ${label} 第 ${i+1} 个分支的条件无效`);
            }
            const results = [...(field.branches ?? []).map(b => b.result), field.otherwise];
            if (results.every(result => result?.mode === 'NULL') || results.some(result => result?.mode === 'VALUE' &&
                !validReportLiteral(result.value, metadata.type))) errors.push(`字段 ${label} 的分支结果为空或类型错误`);
          }
        }
        const numeric = !!field.reduce || ['COUNT','UNIQUE'].includes(field.aggregation) || ['INTEGER', 'DECIMAL'].includes(field.formulaType ?? metadata.type);
        if ((field.display && !numeric) || (['COUNT','UNIQUE'].includes(field.aggregation) && field.display === 'MONEY'))
          errors.push(`字段 ${metadata.title} 的数值语义不匹配`);
        if (field.unit !== undefined && (field.unit.length > 12 || /[\u0000-\u001F\u007F]/.test(field.unit)
            || !(['COUNT','UNIQUE'].includes(field.aggregation) || field.display === 'MONEY' || field.display === 'QUANTITY')))
          errors.push(`字段 ${metadata.title} 的单位无效`);
      }
    }
    if (dataset.fields.some((field) => field.grain || field.grainParameter) && !dataset.fields.some((field) => field.aggregation !== 'NONE'))
      errors.push(`数据集 ${dataset.id} 使用时间分组时需添加聚合指标`);
    if (dataset.fields.some((field) => field.grainParameter && dataset.filters.some((filter) => filter.parameter === field.grainParameter)))
      errors.push(`数据集 ${dataset.id} 的时间粒度与筛选项标识不能相同`);
    if (dataset.aggregationMode && dataset.aggregationMode !== 'FACT_DISTINCT')
      errors.push(`数据集 ${dataset.id} 的汇总方式无效`);
    if (isExternalReportDataSource(dataset.dataSourceId) && (dataset.aggregationMode || dataset.fields.some((field) => field.grainParameter)))
      errors.push(`外部数据集 ${dataset.id} 暂不支持时间粒度或按事实去重`);
    // 右表可以作为分组维度，汇总指标必须来自主表。
    if (isExternalReportDataSource(dataset.dataSourceId)
        && dataset.fields.some((field) => field.aggregation !== 'NONE' && !field.reduce && field.source !== dataset.root))
      errors.push(`外部数据集 ${dataset.id} 只能汇总主表字段`);
    if (dataset.aggregationMode === 'FACT_DISTINCT' && !dataset.fields.some((field) => field.aggregation !== 'NONE'))
      errors.push(`数据集 ${dataset.id} 按事实去重时需添加聚合指标`);
    if (dataset.aggregationMode !== 'FACT_DISTINCT' && multiplying.length > 0 && dataset.fields.some((field) => field.aggregation !== 'NONE')
        && (multiplying.length !== 1 || multiplying[0]?.leftSource !== dataset.root
          || !multiplying[0]?.leftPrimaryKey
          || dataset.fields.some((field) => field.aggregation !== 'NONE' && field.source !== multiplying[0]?.rightSource))) {
      errors.push(`数据集 ${dataset.id} 的关联可能导致重复统计`);
    }
    const conditionFields = datasetConditionFields(dataset, datasetCatalog);
    const localBoundaries = new Map<string, string | undefined>();
    for (const filter of dataset.filters) {
      const metadata = conditionFields.find(
        (item) => item.source === filter.source && item.id === filter.name,
      );
      const contexts: Record<string, string> = {
        CURRENT_USER_ID: 'STRING',
        CURRENT_USER_NAME: 'STRING',
        CURRENT_USER_LOGIN_NAME: 'STRING',
        CURRENT_USER_NICKNAME: 'STRING',
        CURRENT_USER_EMAIL: 'STRING',
        CURRENT_USER_TELEPHONE: 'STRING',
        CURRENT_ORG_NAME: 'STRING',
        CURRENT_TENANT_ID: 'STRING',
        CURRENT_ORG_ID: 'ORGANIZATION',
        AUTHORIZED_ORG_IDS: 'ORGANIZATION',
        AUTHORIZED_USER_IDS: 'STRING',
        CURRENT_CONFIDENTIAL_LEVEL: 'INTEGER',
      };
      const expectedContextType = isExternalReportDataSource(dataset.dataSourceId) && ['CURRENT_ORG_ID', 'AUTHORIZED_ORG_IDS'].includes(filter.context || '')
        ? 'STRING' : contexts[filter.context || ''];
      const variable=catalog.filterVariables?.find(v=>v.id===filter.context);
      const contextValid =
        filter.context &&
        metadata &&
        expectedContextType === metadata.type &&
        (!filter.groupPath || (variable?.groupable && !filter.groupPath.includes('N') && !isExternalReportDataSource(dataset.dataSourceId))) &&
        (!['AUTHORIZED_USER_IDS','CURRENT_CONFIDENTIAL_LEVEL'].includes(filter.context) || !!variable && !isExternalReportDataSource(dataset.dataSourceId)) &&
        filter.operator === (variable?.operator ?? (filter.context === 'AUTHORIZED_ORG_IDS' ? 'IN' : 'EQ'));
      const external = isExternalReportDataSource(dataset.dataSourceId);
      const parameterValid = filter.parameter && keyPattern.test(filter.parameter) && metadata &&
        !manyValues(filter.operator) && !noValue(filter.operator) && operators(metadata.type, external).some(o => o.value === filter.operator);
      const literalValid = metadata && (filter.period || filter.compareField!=null
        ? specialOperand(filter,conditionFields.filter(f=>f.source===filter.source)) : validFixed(metadata,filter,external));
      const boundaryValid = !filter.boundary || (!!filter.parameter && !!metadata
        && ['DATE', 'DATETIME'].includes(metadata.type)
        && ((filter.boundary === 'START' && filter.operator === 'GE') || (filter.boundary === 'END' && filter.operator === 'LE')));
      if (
        !metadata ||
        [contextValid, parameterValid, literalValid].filter(Boolean).length !== 1 ||
        (filter.context && !contextValid) ||
        (filter.operator === 'IN' && filter.context !== 'AUTHORIZED_ORG_IDS' && filter.context !== 'AUTHORIZED_USER_IDS') ||
        !boundaryValid || (filter.literals != null && !manyValues(filter.operator)) ||
        (filter.literal != null && !literalValid) || (filter.parameter != null && !parameterValid) || (filter.context != null && filter.parameter != null)
      )
      {
        const reason=!metadata ? '字段不在当前条件目录'
          : !operators(metadata.type,external).some(item=>item.value===filter.operator) ? '该类型不支持此运算'
          : filter.literal!=null && !literalValid ? '固定值格式不匹配'
          : '条件参数或上下文与字段不匹配';
        const hint=({DATE:'YYYY-MM-DD',DATETIME:'YYYY-MM-DDTHH:mm:ss',INTEGER:'整数字符串',DECIMAL:'十进制数字字符串，不附单位',BOOLEAN:'true 或 false',ENUM:'目录中的枚举值',STRING:'普通文字'} as Record<string,string>)[metadata?.type ?? ''];
        errors.push(`数据集 ${dataset.id} 包含不可用筛选字段：${filter.source}.${filter.name} ${filter.operator}，类型 ${metadata?.type ?? "未知"}；${reason}${hint ? '，固定值格式：'+hint : ''}`);
      }
      if (filter.parameter) {
        if (localBoundaries.has(filter.parameter) && localBoundaries.get(filter.parameter) !== filter.boundary)
          errors.push(`数据集 ${dataset.id} 的筛选项边界不一致`);
        localBoundaries.set(filter.parameter, filter.boundary);
      }
    }
  }
  const componentKeys = new Set<string>();
  const enumChoices = new Map<string, string>();
  const usedTimeGrains = new Set<string>();
  const usedRanges = new Set<string>();
  const parameterTypes: Record<string, string> = {
    BOOLEAN: 'BOOLEAN',
    DATE: 'DATE',
    DATETIME: 'DATETIME',
    DECIMAL: 'NUMBER',
    ENUM: 'ENUM',
    INTEGER: 'NUMBER',
    ORGANIZATION: 'ORGANIZATION',
    STRING: 'TEXT',
  };
  // 数据集可以先绑定页面条件再添加图表，两处采用相同的类型、范围及枚举校验。
  function validateBindings(dataset: ReportDataset, bindings: Record<string, string>, component?: ReportComponent) {
    const label = component ? `组件 ${component.title}` : `数据集 ${dataset.id}`;
    const localKeys = new Set(
      [...dataset.filters.flatMap((filter) => filter.parameter ? [filter.parameter] : []),
        ...dataset.fields.flatMap((field) => field.grainParameter ? [field.grainParameter] : [])],
    );
    const bindingKeys = Object.keys(bindings);
    // 新布局允许未启用的筛选项留空；旧布局继续保留历史完整绑定规则。
    const explicitBindings = Boolean(design.layoutRows || dataset.parameterBindings);
    const requiredKeys = !component ? [] : explicitBindings
      ? dataset.fields.flatMap((field) => field.grainParameter ? [field.grainParameter] : [])
      : [...localKeys];
    if (
      bindingKeys.some((key) => !localKeys.has(key)) ||
      Object.values(bindings).some((key) => {
        const parameter = design.parameters.find((item) => item.key === key);
        return !parameter || (parameter.owner != null && parameter.owner !== component?.id);
      }) ||
      (component && Object.entries(dataset.parameterBindings ?? {}).some(([key, value]) => bindings[key] !== value)) ||
      requiredKeys.some(
        (key) => !parameterKeys.has(bindings[key] || ''),
      )
    ) {
      errors.push(`${label} 的筛选条件尚未完整绑定`);
    }
    const fields = datasetConditionFields(dataset, catalogForDataset(dataset));
    const rangeBounds = new Map<string, Set<string>>();
    for (const field of dataset.fields) {
      if (!field.grainParameter) continue;
      const parameter = design.parameters.find((item) => item.key === bindings[field.grainParameter!]);
      if (parameter && parameter.type !== 'TIME_GRAIN') errors.push(`${label} 的时间粒度条件类型不匹配`);
      if (parameter?.type === 'TIME_GRAIN') usedTimeGrains.add(parameter.key);
    }
    for (const filter of dataset.filters) {
      const parameterKey = filter.parameter;
      if (!parameterKey) continue;
      const field = fields.find(
        (item) => item.source === filter.source && item.id === filter.name,
      );
      const parameter = design.parameters.find(
        (item) => item.key === bindings[parameterKey],
      );
      if (filter.boundary && parameter && ['DATE_RANGE', 'DATETIME_RANGE'].includes(parameter.type)) {
        const bounds = rangeBounds.get(parameter.key) || new Set<string>();
        bounds.add(filter.boundary); rangeBounds.set(parameter.key, bounds);
      }
      const expected = field && filter.boundary
        ? (field.type === 'DATE' ? 'DATE_RANGE' : field.type === 'DATETIME' ? 'DATETIME_RANGE' : undefined)
        : field && parameterTypes[field.type];
      if (field && parameter && !acceptsParameter(dataset.dataSourceId, expected, parameter.type)) {
        errors.push(`${label} 的共享条件类型不匹配`);
      }
      if (field?.type === 'ENUM' && parameter?.type === 'ENUM') {
        const signature = enumSignature(field.choices);
        const previous = enumChoices.get(parameter.key);
        if (previous && previous !== signature) errors.push(`共享条件 ${parameter.title || parameter.key} 的枚举选项不一致`);
        enumChoices.set(parameter.key, signature);
      }
    }
    if ([...rangeBounds.values()].some((bounds) => !bounds.has('START') || !bounds.has('END')))
      errors.push(`${label} 的时间范围需同时绑定开始和结束`);
    for (const key of rangeBounds.keys()) usedRanges.add(key);
  }
  for (const dataset of design.datasets) {
    if (dataset.parameterBindings) validateBindings(dataset, dataset.parameterBindings);
  }
  for (const component of design.components) {
    if (!keyPattern.test(component.id) || componentKeys.has(component.id))
      errors.push('组件标识无效或重复');
    componentKeys.add(component.id);
    if(component.visual?.chartTheme!==undefined&&!validChartTheme(component.visual.chartTheme))errors.push('请重新选择图表主题');
    if(component.queryOnly && (component.type!=='TABLE'||!design.components.some(c=>c!==component && c.combine?.source===component.id)))
      errors.push('查询来源必须是参与组合的报表数据');
    for (const rule of component.formatRules??[]) {
      const visible=component.selectedFields??design.datasets.find(ds=>ds.id===component.dataset)?.fields.map(f=>f.fieldId)??[];
      const error=ruleError(rule);
      if(error||!visible.includes(rule.fieldId)||rule.tests.some(t=>t.other&&!visible.includes(t.other)))
        errors.push(`图表 ${component.title}：${error||'请重新选择条件高亮字段'}`);
    }
    if (component.interactions?.length) {
      const source = design.datasets.find(item => item.id === component.dataset);
      if (!source || interactionError(design,component,catalogForDataset(source)))
        errors.push(`图表 ${component.title}：请重新选择联动分组、目标或图表私有等值条件`);
    }
    if (!component.title.trim() || component.title.length > 128)
      errors.push('请填写有效的报表组件名称');
    if (!pending(component) && component.type !== 'DECORATION' && (component.selectedFields || component.visual?.kind === 'SINGLE')) {
      const dataset = design.datasets.find((item) => item.id === component.dataset);
      const error = dataset ? projectionError(component, dataset, catalogForDataset(dataset)) : '请选择数据集';
      if (error) errors.push(`图表 ${component.title}：${error}`);
    }
    if (component.titleFontScale != null && !validFontScale(component.titleFontScale))
      errors.push(`组件 ${component.title} 的标题字号倍率无效`);
    if (component.aspectRatio!=null && (!['PIE','LINE','BAR'].includes(component.type) || !Number.isFinite(component.aspectRatio) || component.aspectRatio<0.25 || component.aspectRatio>8))
      errors.push(`组件 ${component.title} 的宽高比应在 0.25 到 8 之间`);
    // 自由格式表仅能绑定当前组件输出的列。
    if(component.treeFields){
      const available=component.selectedFields??design.datasets.find(ds=>ds.id===component.dataset)?.fields.map(f=>f.fieldId)??[];
      const levels=component.treeFields;
      if(component.type!=='TABLE'||component.combine||component.pivot||component.sheet||!Array.isArray(levels)||
        !levels.length||levels.length>6||new Set(levels).size!==levels.length||levels.some(id=>!available.includes(id)))
        errors.push('树表需要一至六个不重复的可见分组字段');
    }
    if(component.sheet){
      const fields=component.selectedFields??design.datasets.find(ds=>ds.id===component.dataset)?.fields.map(f=>f.fieldId??'')??[];
      const issue=sheetError(component.sheet,fields);
      if(issue||component.pivot||component.type!=='TABLE')errors.push(issue||'自由格式仅适用于普通表格');
    }
    // 与服务端的系列样式白名单同步。
    if(component.plotMode && !(component.type==='LINE'&&component.plotMode==='AREA' ||
      component.type==='BAR'&&barPlotModes.includes(component.plotMode)))
      errors.push(component.title+' 的系列样式与图表类型不匹配');
    if(component.referenceLine!=null&&(!['BAR','LINE'].includes(component.type)||!allowsReference(component.plotMode)||!Number.isFinite(component.referenceLine)||Math.abs(component.referenceLine)>1e15))
      errors.push(component.title+' 的参考线值或图表类型无效');
    const pie = component.pieStyle;
    if (pie && (component.type !== 'PIE' || !['PIE','DONUT','ROSE'].includes(pie.type) ||
        (pie.holePercent != null && (!Number.isFinite(pie.holePercent) || pie.holePercent < 0 || pie.holePercent > 90))))
      errors.push(`组件 ${component.title} 的饼图样式无效`);
    if (!validHeight(component))
      errors.push(`组件 ${component.title} 的高度模式无效`);
    const position = component.position;
    if (design.layout === 'GRID' && position.x + position.width > 12) {
      errors.push(`组件 ${component.title} 的横向位置超出 12 列`);
    }
    if (
      [position.x, position.y].some(
        (value) => !Number.isInteger(value) || value < 0 || value > 10_000,
      ) ||
      [position.width, position.height].some(
        (value) => !Number.isInteger(value) || value < 1 || value > 10_000,
      )
    ) {
      errors.push(`组件 ${component.title} 的位置或尺寸无效`);
    }
    if (component.type === 'DECORATION') {
      if (component.decoration?.items.some((item) => item.fontScale != null && (item.type === 'IMAGE' || !validFontScale(item.fontScale))))
        errors.push(`装饰 ${component.title} 的字号倍率无效`);
      if (!component.decoration?.items.length || component.decoration.items.some((item) => !item.value.trim() || (item.type === 'IMAGE' && !backgroundImage(item.value)))) errors.push(`装饰 ${component.title} 的内容无效`);
      continue;
    }
    const dataset = design.datasets.find(
      (item) => item.id === component.dataset,
    );
    if (pending(component)) {
      if (Object.keys(component.bindings).length || component.selectedFields?.length || component.queryOnly ||
          component.combine || component.chartSelection || component.printOptions || component.treeFields ||
          component.sheet || component.pivot || component.interactions?.length || component.formatRules?.length)
        errors.push(`图表「${component.title}」仍有字段设置，请重新关联数据集`);
      continue;
    }
    if (!dataset) {
      errors.push(`组件 ${component.title} 的数据集不可用`);
      continue;
    }
    validateBindings(dataset, component.bindings, component);
    const expressionKeys=expressionParameters(dataset);
    for(const key of expressionKeys){const type=design.parameters.find(parameter=>parameter.key===key)?.type;if(type==='TIME_GRAIN')usedTimeGrains.add(key);if(type==='DATE_RANGE'||type==='DATETIME_RANGE')usedRanges.add(key);}
    const values = new Set([...Object.values(component.bindings),...expressionKeys]);
    if (
      design.parameters.some(
        (parameter) => parameter.requiredForAll && !values.has(parameter.key),
      )
    ) {
      errors.push(`组件 ${component.title} 未绑定所有要求联动的条件`);
    }
  }
  for(const dataset of design.datasets)try{for(const [key,choices] of expressionEnumParameters(dataset,catalog,design.parameters)){const signature=enumSignature(choices);const previous=enumChoices.get(key);if(previous&&previous!==signature)errors.push(`页面变量 ${key} 的枚举选项不一致`);enumChoices.set(key,signature);}}catch(error){errors.push((error as Error).message);}
  for (const parameter of design.parameters)
    if (parameter.type === 'ENUM' && !enumChoices.has(parameter.key))
      errors.push(`枚举共享条件 ${parameter.title || parameter.key} 尚未绑定筛选字段`);
    else if (parameter.type === 'TIME_GRAIN' && !usedTimeGrains.has(parameter.key))
      errors.push(`时间粒度条件 ${parameter.title || parameter.key} 尚未绑定时间字段`);
    else if (!pendingCharts && ['DATE_RANGE', 'DATETIME_RANGE'].includes(parameter.type) && !usedRanges.has(parameter.key))
      errors.push(`时间范围条件 ${parameter.title || parameter.key} 尚未绑定筛选项`);
  if(design.dashboard){
    const problem=dashboardError(design.dashboard,new Set(visible.map(item=>item.id)));
    if(problem)errors.push(problem);
  }
  if(design.filterLayout?.cascades?.length){
    const allowed=new Map<string,string[]>();
    for(const p of design.parameters){
      const signature=enumChoices.get(p.key);
      if(!p.owner&&signature)allowed.set(p.key,(JSON.parse(signature) as string[]).map(v=>JSON.parse(v)[0]));
    }
    const issue=cascadeIssue(design,allowed);
    if(issue)errors.push(issue);
  }
  return [...new Set(errors)];
}
