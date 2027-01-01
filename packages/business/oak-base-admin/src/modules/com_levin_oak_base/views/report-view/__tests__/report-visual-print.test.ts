import type { Job } from '../printing/print-types';
import type { VisualKind, VisualStyle } from '../visuals/options';
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';

import { prepare } from '../printing/print-data';
import { graphSvg } from '../printing/print-svg';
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
const samples: Record<VisualKind, unknown[][]> = {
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
      { kind, enabled: true, loop: true, delay: 5000 },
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
    const { paginate } = await import('../printing/print-layout');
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
      const input = job({ kind, icon: 'target' }, samples[kind]);
      return paginate(prepare(input), input.template, input.values);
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
      Object.keys(samples).length,
    );
  } finally {
    vi.unstubAllGlobals();
    vi.doUnmock('svg2pdf.js');
  }
}, 30000);
