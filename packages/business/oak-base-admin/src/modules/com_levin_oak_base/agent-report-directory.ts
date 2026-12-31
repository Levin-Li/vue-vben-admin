import {operations as businessOperations} from './views/report-center/report-business';
import reportSchema from './agent-report-schema.json';
import { agentReportCatalog } from './report-agent-boundary';
import { recipes, roleLabels } from './views/report-center/report-recipes';
import {
  barPlotModes,
  extendedPlots,
} from './views/report-center/report-plot-modes';
import { functions, periods } from './views/report-center/report-formula';
import type {
  ReportPageDesign,
  ReportSourceCatalog,
} from './api/report-definition-management-service';
import { reportProperties } from './agent-report-operations';
import { analysisNames } from './views/report-center/report-analysis';

// 仅检索本次接口返回的授权目录。先筛选再分页，允许定位第 80 条以后的来源和字段。
export function reportDirectory(
  catalog: ReportSourceCatalog,
  args: Record<string, unknown>,
) {
  catalog = agentReportCatalog(catalog);
  const selected = catalog.sources.find((s) => s.id === args.source);
  if (args.source && !selected) throw new Error('报表数据源不存在');
  const q = String(args.keyword ?? '')
    .trim()
    .toLowerCase();
  const size = Number(args.pageSize ?? 20);
  const start = (Number(args.page ?? 1) - 1) * size;
  // 结构分页独立限流，说明设计器结构，不据此授予任何管理权限。
  if (args.section === 'statistics') {
    const names = q
      .split(/[,，、]/)
      .map((v) => v.trim())
      .filter(Boolean);
    const matches = catalog.sources.filter(
      (s) =>
        (!selected || s.id === selected.id) &&
        (!names.length ||
          names.some(
            (n) => s.id.toLowerCase() === n || s.title.toLowerCase() === n,
          )),
    );
    // 多来源分摊输出预算。单来源用 source 和 page 继续翻页，不能静默省略列。
    const page = selected ? matches : matches.slice(start, start + size);
    const limit = selected
      ? Math.min(size, 20)
      : Math.max(1, Math.floor(20 / Math.max(1, page.length)));
    const offset = selected ? (Number(args.page ?? 1) - 1) * limit : 0;
    return page.map((s) => ({
      source: s.id,
      title: s.title,
      fieldCount: s.fields.length,
      fields: s.fields
        .slice(offset, offset + limit)
        .map(({ id, title, type }) => ({ id, title, type })),
      ...(offset + limit < s.fields.length
        ? {
            more: {
              section: 'statistics',
              source: s.id,
              pageSize: limit,
              page: offset / limit + 2,
            },
            remainingPages: Math.ceil(
              (s.fields.length - offset - limit) / limit,
            ),
          }
        : {}),
    }));
  }
  if (args.section === 'schema') {
    const limit = Math.min(size, 20);
    const offset = (Number(args.page ?? 1) - 1) * limit;
    return reportSchema
      .filter(
        (item) =>
          !q ||
          [item.object, item.key, item.type]
            .join(' ')
            .toLowerCase()
            .includes(q),
      )
      .slice(offset, offset + limit);
  }
  if (args.section === 'operations')
    return [
      {
        sheetExample: [
          [{ id: 'h', kind: 'TEXT', style: 'TITLE', span: 1, text: '金额' }],
          [{ id: 'v', kind: 'FIELD', style: 'VALUE', span: 1, field: 'total' }],
        ],
        cellKinds:
          'TEXT FIELD ADD SUB MUL DIV RATE，计算用 left 和 right 引用前格 ID',
        tree: '普通表格 treeFields 选择显示列 ID，按层级从外到内排列，最多 6 层。sheet 的 COLUMN_SUM 对完整结果求和，ROW_VALUE 使用从 1 开始的 row，二者使用 field 指定列。',
        structure:
          '对 component 或 dataset 可单独传 copyAs 新标识，或对 component、dataset、parameter 单独传 moveTo 零起序号或 remove:true。只改当前设计，先解除依赖。移动列表顺序不改变网格坐标。',
        nested:
          'at 是数组路径，例如 {component:"main",at:["sheet",0,0],set:{text:"收入"}}。只修改已有非标识属性，序号从0开始。新属性用父层set。',
        cascades:
          'page.filterLayout.cascades 为数组，每项 parent、child 为已绑定公共枚举参数键，when 为父值，allow 为允许的子值数组。每个子项限一个父项。',
        metrics:
          '设置 page.metricLinks 数组，元素为 dataset、target、left、right 和 op。后面三列用稳定字段 ID，先添加目标列再按依赖顺序声明，op 可选 ADD SUB MUL DIV RATE，原汇总列限同一主对象。RATE 以百分数表示。',
        recipes,
        roleLabels,
        recipe:
          'JSON字符串 {scenario:场景名称,year:起始年,startMonth:1至12,fields:{date:字段ID,...}}。只填该场景要求的字段。单独传 source 和可选 connection。',
        functions,
        periods,
        reportProperties,
        activation: "whereExpression、havingExpression、连接和 CASE 的布尔节点可附 enabledWhen，按 AND、OR、NOT 组装。叶子为 {op:NOT_NULL,args:[{op:PARAM,name:参数键,value:参数类型}]} 或比较操作加 TEXT 常量，ENV 只引用目录给出的用户环境，不提供脚本。",
        grouping: "chartSelection 配置 dimensionCandidates、defaultDimensions（至少一个）、multiDimension、metricCandidates、defaultMetrics；allowMetricSelection 默认传 false 固定指标。",
        analysisNames,
        plotModes: {
          LINE: ['AREA'],
          BAR: barPlotModes,
          extendedPlots,
          referenceLine: '普通柱线、水平、组合、堆叠、面积及瀑布可设数值参考线',
        },
        businessOperations,
        combine:
          '只在同一数据源内组合。combine.source 为来源图表 ID，mode 为 LEFT/INNER/UNION/UNION_ALL/INTERSECT/EXCLUDE。交集和排除使用 keys 且 columns 为空。LOCAL 仅处理当前图表，source 取自身 ID，keys、columns 都为空。steps 按顺序至多 16 步，每项含 name、op、a、b、n，可选 disabled，操作见 businessOperations。a、b 为零起列号，n 为正整数。分页只作用于最终结果。keys 和 columns 用 left、right 零起列号。关联的 columns 可带 aggregate SUM/MAX/MIN/COUNT；联合 keys 为空。组织及全部下级用 DESCENDANTS，keys 仅一项（目标组织、来源组织），columns 为空，tree 为 parent 上级列号、root 根组织标识，仅处理已授权完整结果。',
        dashboard:
          'page.dashboard 支持 theme DEFAULT/NIGHT/OCEAN、refreshSeconds、rotateSeconds、tabs [{title,componentIds}]、links 授权内链。刷新 0 或 30-3600 秒，轮播 0 或 5-3600 秒。',
        printing:
          'printTemplate 配置页面纸张及页眉页脚，组件 printOptions.groupBy 为已显示的可导出字段 ID，overlay 套打，splitSheets 分组工作表。',
        analysis:
          'TOP_N 的 span=1-100、PERCENTILE 的 span=0-100。分区用 partitionIds，CLOSING_BALANCE 和 FILL_ZERO 的 orderId 需日期维度。ABC 按累计贡献 80/95 分档。',
        instructions:
          'operations 是 JSON 数组字符串，目标 dataset、component、parameter、page 或 dataset+field，set 仅指定改动属性。数组整体替换，样式与位置按属性合并，null 清除可选值。局部接受需重传 operations，用 accept 如 1,3 选择本批序号并重新预览。编辑已有草稿可用 verifyComponent 指定一个组件进行保存前真实查询。',

        example: [
          {
            dataset: 'sales',
            set: {
              root: 'orders',
              fields: [
                {
                  fieldId: 'period',
                  source: 'orders',
                  name: 'date',
                  grain: 'MONTH',
                  aggregation: 'NONE',
                },
                {
                  fieldId: 'total',
                  source: 'orders',
                  name: 'amount',
                  aggregation: 'SUM',
                  analysis: { kind: 'MOVING_SUM', orderId: 'period', span: 3 },
                },
              ],
            },
          },
          {
            component: 'trend',
            set: { dataset: 'sales', type: 'LINE', title: '月度趋势' },
          },
        ],
        edit: {
          dataset: 'sales',
          field: 'total',
          set: { analysis: { kind: 'RUNNING_SHARE', orderId: 'period' } },
        },
      },
    ];
  const rows =
    args.section === 'relations'
      ? catalog.relations.filter(
          (r) =>
            !selected ||
            r.leftSource === selected.id ||
            r.rightSource === selected.id,
        )
      : selected
        ? selected.fields.map(({ id, title, type, choices, description }) => ({
            id,
            title,
            type,
            choices,
            description,
          }))
        : catalog.sources.map(({ id, title, description }) => ({
            id,
            title,
            description,
          }));
  return rows
    .filter((r) => !q || JSON.stringify(r).toLowerCase().includes(q))
    .slice(start, start + size);
}

// 仅返回定位与计算所需的摘要，避开图片、固定筛选值、默认参数及明细。
export function reportSummary(
  d: ReportPageDesign,
  id?: unknown,
  args: Record<string, unknown> = {},
) {
  const size = Number(args.pageSize ?? 20);
  const start = (Number(args.page ?? 1) - 1) * size;
  const slice = <T>(rows: T[]) => rows.slice(start, start + size);
  if (args.componentId) {
    if (id) throw new Error('一次仅检查一个组件或数据集');
    const c = d.components.find((v) => !v.queryOnly && v.id === args.componentId);
    if (!c) throw new Error('报表组件不存在');
    const {
      title,
      type,
      dataset,
      position,
      selectedFields,
      plotMode,
      referenceLine,
      tone,
      titleFontScale,
      spacing,
      showTable,
    } = c;
    return {
      component: {
        id: c.id,
        title,
        type,
        dataset,
        position,
        selectedFields,
        plotMode,
        referenceLine,
        tone,
        titleFontScale,
        spacing,
        showTable,
        treeFields: c.treeFields,
        sheet:
          c.sheet &&
          slice(c.sheet).map((line) =>
            line.map(({ id, kind, field, left, right, span, style, row }) => ({
              id,
              kind,
              field,
              left,
              right,
              span,
              style,
              row,
            })),
          ),
        combine: c.combine,
        pivot: c.pivot && {
          rowIds: c.pivot.rowIds,
          columnIds: c.pivot.columnIds,
          metricIds: c.pivot.metricIds,
        },
        interactions: c.interactions?.map(({ fieldId, mode, target }) => ({
          fieldId,
          mode,
          target,
        })),
        formatRules: c.formatRules?.length,
        printOptions: Object.keys(c.printOptions ?? {}),
      },
    };
  }
  const ds = d.datasets.find((item) => item.id === id);
  if (id && !ds) throw new Error('报表数据集不存在');
  if (ds)
    return {
      id: ds.id,
      root: ds.root,
      relations: ds.relations,
      metricLinks: slice(
        (d.metricLinks ?? []).filter((l) => l.dataset === ds.id),
      ),
      fieldCount: ds.fields.length,
      filterCount: ds.filters.length,
      fields: slice(ds.fields).map(
        ({
          fieldId,
          name,
          title,
          source,
          aggregation,
          analysis,
          grain,
          sort,
          formula,
        }) => ({
          fieldId,
          name,
          title,
          source,
          aggregation,
          analysis,
          grain,
          sort,
          formula: formula?.op,
        }),
      ),
      filters: slice(ds.filters).map(
        ({ source, name, parameter, operator }) => ({
          source,
          name,
          parameter,
          operator,
        }),
      ),
    };
  return {
    layout: d.layout,
    counts: {
      datasets: d.datasets.length,
      parameters: d.parameters.length,
      components: d.components.filter(c=>!c.queryOnly).length,
    },
    datasets: slice(d.datasets).map(({ id, title, root }) => ({
      id,
      title,
      root,
    })),
    parameters: slice(d.parameters).map(({ key, title, type }) => ({
      key,
      title,
      type,
    })),
    components: slice(d.components.filter(c=>!c.queryOnly)).map(({ id, title, type, dataset }) => ({
      id,
      title,
      type,
      dataset,
    })),
  };
}
