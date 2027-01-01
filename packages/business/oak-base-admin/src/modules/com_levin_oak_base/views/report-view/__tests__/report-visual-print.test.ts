import type { Job } from '../printing/print-types';
import type { VisualKind, VisualStyle } from '../visuals/options';
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';

import { newRule } from '../../report-center/report-formats';
import { singlePalette } from '../visuals/options';
import { paginate } from '../printing/print-layout';
import { prepare } from '../printing/print-data';
import { paperColor } from '../printing/print-color';
import { graphSvg, renderPage } from '../printing/print-svg';
import { defaults, optionsFor } from '../printing/print-types';

function job(visual: VisualStyle, rows: unknown[][]): Job {
  const columns = rows[0]!.map((_, i) => '列' + i);
  const component = {
    type: 'TABLE',
    id: 'demo',
    title: '销售',
    visual,
    columns,
    outputFieldIds: columns,
    position: { x: 0, y: 0, width: 12, height: 4 },
  } as Job['parts'][number]['component'];
  return {
    template: defaults(),
    values: { title: '销售', org: '', user: '', filters: '', time: '' },
    parts: [
      {
        component,
        params: {},
        current: false,
        options: optionsFor(component),
        file: {
          title: '销售',
          columns,
          rows,
          formats: columns.map(() => ({ kind: 'PLAIN' })),
          hasMore: false,
        },
      },
    ],
  };
}
it('打印按查询字段角色绘图，数据表按打印顺序，隐藏或禁印的角色不能参与绘图', () => {
  const input = job({ kind: 'STEP' }, [['上海', '6']]);
  const item = input.parts[0]!;
  item.options.columns.reverse();
  item.options.mode = 'BOTH';
  const part = prepare(input)[0]!;
  expect(part.chart).toMatchObject({ rows: [['上海', '6']] });
  expect(part.rows[0]?.map((c) => c.text)).toEqual(['6', '上海']);
  item.options.columns[0]!.hidden = true;
  expect(() => prepare(input)).toThrow('打印列');
  item.options.columns[0]!.hidden = false;
  item.component.printOptions = {
    ...item.options,
    columns: [{ ...item.options.columns[0]!, blocked: true }],
  };
  expect(() => prepare(input)).toThrow('打印列');
  item.options.mode = 'DATA';
  expect(prepare(input)[0]!.chart).toBeUndefined();
  expect(prepare(input)[0]!.rows[0]?.map((c) => c.text)).toEqual(['上海']);
});
it('禁止使用部分结果打印图形', () => {
  const input = job({ kind: 'RANK' }, [['北京', 10]]);
  Object.assign(input.parts[0]!, { current: true, total: 30 });
  expect(() => prepare(input)).toThrow('完整分类');
});
it('数字翻牌取趋势最后一行，保留符号、小数精度、补位与同比，前缀只能是文本', () => {
  const input = job(
    {
      kind: 'FLIP',
      trend: true,
      yoy: true,
      prefix: '<g>',
      unit: '元',
      digits: 18,
    },
    [
      [1, 0],
      ['-9007199254740993.1200', 3],
    ],
  );
  const svg = graphSvg(prepare(input)[0]!.chart!, 500, 250, false);
  expect(svg.textContent).toContain('<g>-009007199254740993.1200元');
  expect(svg.textContent).toContain('同比 3');
  expect(svg.querySelector('g')).toBeNull();
});
const regions = [
  ['上海', 12],
  ['广东', 8],
];
const links = [
  ['上海', '北京', 12],
  ['广东', '北京', 8],
];
const single: VisualStyle = {
  kind: 'SINGLE',
  displays: [
    'NUMBER',
    'CARD',
    'FLIP',
    'DIAL',
    'GAUGE',
    'RING',
    'PROGRESS',
    'LIQUID',
    'HIDDEN',
  ],
};
const samples: Record<VisualKind, unknown[][]> = {
  SINGLE: [[12, 28, 34, 60, 75, 90, 98, 99, 111]],
  CARD: [[68]],
  DIAL: [[68]],
  LIQUID: [[68]],
  RING: [[68]],
  PROGRESS: [[68]],
  FLIP: [[68]],
  STEP: regions,
  RANK: regions,
  ROSE: regions,
  CHINA: regions,
  FLIGHT: regions,
  GEO_HEAT: regions,
  RIPPLE: regions,
  NETWORK: links,
  SANKEY: links,
  MATRIX: links,
  SUNBURST: links,
  CALENDAR: [['2026-06-01', 5]],
  BOX: [['上海', 1, 4, 5, 7, 9]],
};
it.each(Object.keys(samples) as VisualKind[])(
  '%s 以无动画的矢量图形输出',
  (kind) => {
    const input = job(
      {
        ...(kind === 'SINGLE' ? single : {}),
        kind,
        enabled: true,
        loop: true,
        delay: 5000,
      },
      samples[kind],
    );
    const svg = graphSvg(prepare(input)[0]!.chart!, 500, 250, true);
    expect(svg.querySelector('text,path,circle,rect')).toBeTruthy();
    expect(
      svg.querySelector(
        'animate,animateTransform,image,style,script,foreignObject',
      ),
    ).toBeNull();
    expect(svg.outerHTML).not.toContain('NaN');
  },
);
it.each(['BAR', 'LINE', 'PIE'] as const)(
  '%s 沿用原图形的样式并关闭动画',
  (type) => {
    const input = job(
      { enabled: true, loop: true, delay: 5000, color: '#123456' },
      regions,
    );
    input.parts[0]!.component.type = type;
    const svg = graphSvg(prepare(input)[0]!.chart!, 500, 250, false);
    expect(svg.querySelector('path')).toBeTruthy();
    expect(svg.querySelector('animate,style')).toBeNull();
  },
);

it('指标图标使用内嵌路径，颜色统一转为灰阶', () => {
  const input = job({ kind: 'CARD', icon: 'orders', color: '#1177aa' }, [
    [456],
  ]);
  const svg = graphSvg(prepare(input)[0]!.chart!, 400, 200, true);
  expect(svg.querySelector('path')).toBeTruthy();
  expect(svg.outerHTML).not.toContain('#1177aa');
  expect(svg.textContent).toContain('456');
});

it('指标、热力图和图表通过打印入口生成静态 PDF', async () => {
  // Vitest 默认加载 UMD 全局入口，这里直接加载浏览器构建使用的同包 ESM 实现。
  vi.doMock('svg2pdf.js', () => import('svg2pdf.js/dist/svg2pdf.es.min.js'));
  try {
    const { createPdf } = await import('../printing/print-pdf');
    const root =
      'packages/business/oak-base-admin/node_modules/@yudaocode/univer-pdf-fonts/fonts/NotoSansSC-';
    vi.stubGlobal(
      'fetch',
      async (url: string) =>
        new Response(
          readFileSync(
            root + (url.includes('Bold') ? 'Bold' : 'Regular') + '.ttf',
          ),
        ),
    );
    const pages = (Object.keys(samples) as VisualKind[]).flatMap((kind) => {
      const input = job(
        {
          ...(kind === 'SINGLE' ? single : {}),
          kind,
          icon: 'target',
          color: 'SYSTEM',
        },
        samples[kind],
      );
      input.systemColor = '#337766';
      return paginate(prepare(input), input.template, input.values);
    });
    const decoration = job({}, [[]]);
    decoration.systemColor = '#337766';
    const component = decoration.parts[0]!.component;
    component.type = 'DECORATION';
    component.decoration = {
      align: 'START',
      direction: 'VERTICAL',
      gap: 0,
      items: [{ type: 'ICON', value: 'star', color: 'SYSTEM' }],
    };
    const [page] = paginate(
      prepare(decoration),
      decoration.template,
      decoration.values,
    );
    pages.push({
      ...page!,
      color: paperColor({ color: 'SYSTEM:50' }, decoration.systemColor),
    });
    const file = await createPdf(
      pages,
      defaults(),
      () => {},
      () => true,
    );
    const content = new TextDecoder().decode(await file.arrayBuffer());
    expect(content.startsWith('%PDF-')).toBe(true);
    expect(content.match(/\/Type \/Page\b/g)).toHaveLength(
      Object.keys(samples).length + 1,
    );
  } finally {
    vi.unstubAllGlobals();
    vi.doUnmock('svg2pdf.js');
  }
}, 30000);

it('单值组合图按原位保留标题、格式和配色，打印列重排只影响表格', () => {
  const input = job(
    {
      kind: 'SINGLE',
      displays: ['NUMBER', 'HIDDEN', 'GAUGE', 'FLIP'],
      digits: 4,
    },
    [
      ['5.000', '不能出现', 62, '-3.400'],
      [12, 13, 14, 15],
    ],
  );
  const item = input.parts[0]!;
  expect(item.options.columns.map((c) => c.id)).toEqual(['列0', '列2', '列3']);
  item.file.columns = ['成交量', '隐藏指标', '完成率', '增长'];
  item.component.columns = item.file.columns;
  item.file.formats[0] = { kind: 'QUANTITY', unit: '件' };
  item.file.formats[2] = { kind: 'QUANTITY', unit: '%' };
  item.options.columns.reverse();
  item.options.mode = 'BOTH';
  const part = prepare(input)[0]!;
  expect(part.headers[0]?.map((c) => c.text)).toEqual([
    '增长',
    '完成率',
    '成交量',
  ]);
  expect(JSON.stringify(part)).not.toMatch(/不能出现|隐藏指标/);
  const svg = graphSvg(part.chart!, 160, 468, false);
  expect(svg.textContent).toBe('成交量5.000件完成率62%增长-0003.400');
  expect(svg.outerHTML).toContain(singlePalette(2).color);
  expect(svg.children).toHaveLength(3);
  expect(svg.children[1]?.getAttribute('transform')).toContain(
    'translate(0 156)',
  );
});
it('单值组合图取趋势末行和自选色，打印禁用项不可泄漏或影响其余字段顺序', () => {
  const input = job(
    {
      kind: 'SINGLE',
      trend: true,
      color: '#194488',
      displays: ['CARD', 'FLIP', 'NUMBER'],
    },
    [
      [1, 2, 3],
      [4, 55, 6],
    ],
  );
  const item = input.parts[0]!;
  item.component.printOptions = {
    ...item.options,
    columns: [{ ...item.options.columns[1]!, blocked: true }],
  };
  const part = prepare(input)[0]!;
  const svg = graphSvg(part.chart!, 400, 156, false);
  expect(svg.textContent).toBe('列04列26');
  expect(svg.querySelectorAll('polyline')).toHaveLength(2);
  expect(svg.outerHTML).toContain('#194488');
  expect(svg.children[1]?.getAttribute('transform')).toContain(
    'translate(200 0)',
  );
});
it('单值组合图拒绝错位授权和全隐藏选项', () => {
  const input = job({ kind: 'SINGLE', displays: ['NUMBER', 'CARD'] }, [
    [10, 20],
  ]);
  const item = input.parts[0]!;
  item.file.outputFieldIds = ['列1', '列0'];
  expect(() => prepare(input)).toThrow('授权字段');
  item.file.outputFieldIds = ['列0', '列1'];
  item.file.rows = [[10]];
  expect(() => prepare(input)).toThrow('授权字段');
  item.file.rows = [[10, 20]];
  item.component.visual!.displays = ['HIDDEN', 'HIDDEN'];
  expect(() => prepare(input)).toThrow('没有可打印的列');
});
it('单值组合图窄页换行且数据表分栏只绘制一张图', () => {
  const input = job(single, samples.SINGLE);
  const item = input.parts[0]!;
  input.template.direction = 'PORTRAIT';
  input.template.paper = 'A5';
  item.options.mode = 'BOTH';
  item.options.columns.forEach((c) => (c.width = 240));
  const pages = paginate(prepare(input), input.template, input.values);
  expect(pages.length).toBeGreaterThan(1);
  const charts = pages.flatMap((p) => p.draw.filter((d) => d.chart));
  expect(charts).toHaveLength(1);
  expect(charts[0]!.h).toBeGreaterThan(300);
});
it('按记录打印使用名称和值，隐藏的原始位置不出现在图形或表格', () => {
  const input = job(
    { kind: 'SINGLE', byRow: true, displays: ['GAUGE', 'HIDDEN'] },
    [
      ['甲', 40],
      ['保密', 52],
      ['丙', 60],
    ],
  );
  const item = input.parts[0]!;
  item.options.mode = 'BOTH';
  const part = prepare(input)[0]!;
  expect(JSON.stringify(part)).not.toContain('保密');
  expect(part.rows).toHaveLength(2);
  const svg = graphSvg(part.chart!, 380, 156, false);
  expect(svg.textContent).toEqual('甲40%丙60');
  expect(svg.querySelector('circle')).toBeTruthy();
  expect(svg.outerHTML).toContain(singlePalette(2).color);
  item.options.columns[0]!.hidden = true;
  expect(() => prepare(input)).toThrow('打印列');
  item.options.mode = 'DATA';
  expect(prepare(input)[0]?.rows.map((r) => r[0]?.text)).toEqual(['40', '60']);
  item.current = true;
  item.total = 12;
  expect(() => prepare(input)).toThrow('完整数据');
});
it('按记录严格限定标题和数值两列，单列和多余列均拒绝', () => {
  for (const row of [[5], ['标题', 5, 10]]) {
    const input = job({ kind: 'SINGLE', byRow: true }, [row]);
    expect(() => prepare(input)).toThrow('第一列为标题，第二列为数值');
  }
});
it('按记录窄纸张跨页时每条记录只绘制一次并保持原始顺序', () => {
  const input = job(
    { kind: 'SINGLE', byRow: true, displays: ['CARD', 'HIDDEN', 'FLIP'] },
    Array.from({ length: 70 }, (_, i) => ['标题' + i, i + 1]),
  );
  input.template.paper = 'A5';
  const pages = paginate(prepare(input), input.template, input.values);
  expect(pages.length).toBeGreaterThan(1);
  const values = pages.flatMap((page) =>
    page.draw.flatMap(({ chart }) =>
      chart && 'indicators' in chart
        ? chart.indicators.map((x) => x.rows[0]![0])
        : [],
    ),
  );
  expect(values).toEqual(
    Array.from({ length: 70 }, (_, i) => i + 1).filter((i) => i !== 2),
  );
});

it('打印主题只传入静态绘图，原设计、查询值和纸张背景互不影响', () => {
  const cases = [
    job({}, regions),
    job({ kind: 'STEP' }, regions),
    job({ kind: 'RIPPLE' }, regions),
    job({ kind: 'CARD' }, [[42]]),
  ];
  cases[0]!.parts[0]!.component.type = 'BAR';
  delete cases[0]!.parts[0]!.component.visual;
  for (const input of cases) {
    input.color = '#ffffff';
    input.themeColor = '#184268';
    const original = JSON.stringify(input.parts);
    const chart = prepare(input)[0]!.chart!;
    const visual =
      'props' in chart
        ? chart.props.visual
        : 'visual' in chart
          ? chart.visual
          : undefined;
    expect(visual?.themeColor).toBe('#184268');
    const svg = graphSvg(chart, 450, 240, false);
    expect(svg.outerHTML.toLowerCase()).toContain('#184268');
    expect(
      graphSvg(chart, 450, 240, true).outerHTML.toLowerCase(),
    ).not.toContain('#184268');
    expect(JSON.stringify(input.parts)).toBe(original);
  }
});
it('打印组合图单项手选色高于图表配色，未选颜色时继承主题', () => {
  const input = job(
    {
      kind: 'SINGLE',
      displays: ['CARD', 'NUMBER'],
      itemStyles: [{ color: '#243572' }],
    },
    [[1, 2]],
  );
  input.themeColor = '#a45923';
  const item = input.parts[0]!;
  const svg = () =>
    graphSvg(
      prepare(input)[0]!.chart!,
      450,
      160,
      false,
    ).outerHTML.toLowerCase();
  expect(svg()).toContain('#243572');
  item.component.visual!.color = '#3a5f71';
  expect(svg()).toContain('#243572');
  expect(svg()).toContain('#3a5f71');
  delete item.component.visual!.color;
  delete item.component.visual!.itemStyles;
  expect(svg()).toContain('#a45923');
  expect(item.component.visual).not.toHaveProperty('themeColor');
});
it('旧版指标文字优先使用手选色，未设置则跟随报表主题', () => {
  const input = job({}, [[12]]);
  input.themeColor = '#674521';
  const source = input.parts[0]!;
  source.component.type = 'METRIC';
  const color = () => prepare(input)[0]!.rows[0]![0]!.paint?.color;
  expect(color()).toBe('#674521');
  source.component.visual!.color = '#122442';
  expect(color()).toBe('#122442');
  const rule = newRule('列0', 'NUMBER');
  rule.tests = [{ op: 'EQ', values: ['12'] }];
  rule.color = '#c14241';
  source.component.formatRules = [rule];
  expect(color()).toBe('#c14241');
});

it('SYSTEM 是打印时的系统主色，独立于报表主题，并保留原始声明和固定色', () => {
  const input = job(
    {
      kind: 'SINGLE',
      color: 'SYSTEM',
      endColor: 'SYSTEM',
      displays: ['CARD', 'FLIP', 'PROGRESS'],
      itemStyles: [
        { color: '#004422' },
        { color: 'SYSTEM', endColor: 'SYSTEM' },
      ],
    },
    [[12, 24, 48]],
  );
  input.themeColor = '#ff9988';
  input.systemColor = '#123456';
  const original = JSON.stringify(input.parts);
  const part = prepare(input)[0]!;
  const svg = graphSvg(part.chart!, 520, 200, false);
  expect(svg.outerHTML).toContain('#123456');
  expect(svg.outerHTML).toContain('#004422');
  expect(JSON.stringify(part)).not.toContain('SYSTEM');
  expect(JSON.stringify(input.parts)).toBe(original);
  input.systemColor = '#734abc';
  expect(
    graphSvg(prepare(input)[0]!.chart!, 520, 200, false).outerHTML,
  ).toContain('#734abc');
});
it('普通图、条件数据条与装饰使用排版前的系统色快照', () => {
  const input = job({ color: 'SYSTEM', endColor: 'SYSTEM' }, [['甲', 12]]);
  input.systemColor = '#128841';
  const item = input.parts[0]!;
  item.component.type = 'BAR';
  item.options.mode = 'BOTH';
  const rule = newRule('列1', 'NUMBER');
  Object.assign(rule, {
    tests: [{ op: 'GT', values: ['0'] }],
    color: 'SYSTEM',
    effect: 'BAR',
    from: '#ffffff',
    to: 'SYSTEM',
    min: '0',
    max: '100',
  });
  item.component.formatRules = [rule];
  const part = prepare(input)[0]!;
  expect(part.rows[0]?.[1]?.paint).toMatchObject({
    color: '#128841',
    fill: '#128841',
    bar: 12,
  });
  expect(part.chart).toMatchObject({
    props: { visual: { color: '#128841', endColor: '#128841' } },
  });
  expect(rule.to).toBe('SYSTEM');
  item.component.type = 'DECORATION';
  item.component.decoration = {
    align: 'START',
    direction: 'VERTICAL',
    gap: 0,
    items: [
      { type: 'TEXT', value: '测试', color: 'SYSTEM' },
      { type: 'ICON', value: 'star', color: 'SYSTEM' },
    ],
  };
  const pages = paginate(prepare(input), input.template, input.values);
  const svg = renderPage(pages[0]!, input.template);
  expect(svg.querySelector('text[fill="#128841"]')?.textContent).toBe('测试');
  expect(svg.querySelector('path[stroke="#128841"]')).toBeTruthy();
});
it('纸张以白底合成单色和渐变首色透明度，拒绝越界标识', () => {
  const paper = (color: string) => paperColor({ color }, '#123456');
  expect(paper('SYSTEM')).toBe('#123456');
  expect(paper('SYSTEM:0')).toBe('#123456');
  expect(paper('SYSTEM:50')).toBe('#899aab');
  expect(paper('SYSTEM:100')).toBe('#ffffff');
  expect(paper('SYSTEM:105')).toBeUndefined();
  expect(paper('#aabbcc')).toBe('#aabbcc');
  expect(
    paperColor(
      {
        gradient: {
          direction: 'VERTICAL',
          angle: 0,
          from: 'SYSTEM',
          to: '#112233',
          transparency: 50,
          colors: [
            { color: 'SYSTEM', weight: 1 },
            { color: '#112233', weight: 1 },
          ],
        },
      },
      '#123456',
    ),
  ).toBe('#899aab');
});
