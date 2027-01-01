import type { VisualKind } from '../options';

import { init, use } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import { expect, it } from 'vitest';

import { visualOption } from '../build';
import { chartPalette } from '../theme';

use([SVGRenderer]);
const cases: [VisualKind, unknown[][]][] = [
  [
    'CALENDAR',
    [
      ['2024-02-29', -18],
      ['2024-05-04', 93],
    ],
  ],
  [
    'MATRIX',
    [
      ['甲', 'A', -1],
      ['甲', 'B', 20],
      ['乙', 'B', 15],
    ],
  ],
  [
    'NETWORK',
    [
      ['甲', '乙', 5],
      ['乙', '甲', 2],
    ],
  ],
  [
    'SANKEY',
    [
      ['甲', '乙', 5],
      ['乙', '甲', 2],
      ['甲', '甲', 7],
    ],
  ],
  [
    'SUNBURST',
    [
      ['甲', 'A', 5],
      ['乙', 'A', 2],
    ],
  ],
  [
    'RANK',
    [
      ['甲', 7],
      ['乙', -1],
    ],
  ],
  [
    'BOX',
    [
      ['甲', -6, -3, 0, 3, 8],
      ['乙', 2, 3, 4, 7, 9],
    ],
  ],
  [
    'STEP',
    [
      ['甲', 7],
      ['乙', -1],
    ],
  ],
  [
    'ROSE',
    [
      ['甲', 7],
      ['乙', 1],
    ],
  ],
];
it.each(cases)('%s 静态导出和刷新均使用真实 ECharts 绘制', (kind, rows) => {
  const chart = init(null, undefined, {
    renderer: 'svg',
    ssr: true,
    width: 520,
    height: 320,
  });
  try {
    const option = visualOption({ kind }, rows, true);
    expect(option.animation).toBe(false);
    chart.setOption(option);
    const svg = chart.renderToSVGString();
    if (kind === 'SANKEY') {
      expect(svg).toContain('>甲<');
      expect(svg).not.toMatch(/>[01]:[甲乙]/);
    }
    expect(svg).toContain('<path');
    expect(svg).not.toMatch(/NaN|Infinity|@keyframes/);
    const refresh = visualOption({ kind, onRefresh: false }, rows, false, true);
    expect(refresh.animation).toBe(false);
    chart.setOption(refresh);
    expect(chart.renderToSVGString()).toContain('<path');
    expect(
      visualOption({ kind, duration: 600, delay: 100, easing: 'linear' }, rows),
    ).toMatchObject({
      animation: true,
      animationDuration: 600,
      animationDelay: 100,
      animationDelayUpdate: 100,
      animationEasing: 'linear',
    });
  } finally {
    chart.dispose();
  }
});
it('按日取值并按所选年份确定色阶，重复日期与非法日期不覆盖', () => {
  const rows = [
    ['2024-01-01', -70],
    ['2025-02-03', 123],
    ['2025-05-03', 55],
  ];
  expect(visualOption({ kind: 'CALENDAR', year: 2025 }, rows)).toMatchObject({
    visualMap: { min: 55, max: 123, dimension: 1 },
    series: [{ data: rows.slice(1) }],
  });
  expect(() => visualOption({ kind: 'CALENDAR' }, rows)).toThrow('跨年');
  expect(() => visualOption({ kind: 'CALENDAR' }, [['2025-02-29', 1]])).toThrow(
    '有效日期',
  );
  expect(() =>
    visualOption({ kind: 'CALENDAR' }, [
      ['2025-05-03', 1],
      ['2025-05-03 12:00:00', 5],
    ]),
  ).toThrow('重复');
});
it('保留五数概括，不替用户排序、汇总或忽略缺失字段', () => {
  expect(visualOption({ kind: 'BOX' }, [['a', -3, 0, 1, 2, 4]])).toMatchObject({
    series: [{ data: [[-3, 0, 1, 2, 4]] }],
  });
  expect(() =>
    visualOption({ kind: 'BOX' }, [['a', -3, 2, 1, 2, 4]]),
  ).toThrow();
  expect(() =>
    visualOption({ kind: 'RANK' }, [
      ['a', 1],
      ['b', 2],
    ]),
  ).toThrow('降序');
  expect(() =>
    visualOption({ kind: 'RANK' }, [
      ['a', 3],
      ['a', 2],
    ]),
  ).toThrow('重复');
  expect(() =>
    visualOption({ kind: 'MATRIX' }, [
      ['a', 'b', 2],
      ['a', 'b', 3],
    ]),
  ).toThrow('重复');
  expect(() => visualOption({ kind: 'ROSE' }, [['a', -1]])).toThrow();
  expect(() => visualOption({ kind: 'NETWORK' }, [['a', 'b', null]])).toThrow();
  expect(() => visualOption({ kind: 'SANKEY' }, [])).toThrow('暂无数据');
});
it('排名显式限榜，刷新时分类稳定且负值正确显示', () => {
  const chart = init(null, undefined, {
    renderer: 'svg',
    ssr: true,
    width: 520,
    height: 320,
  });
  try {
    const kind = 'RANK';
    chart.setOption(
      visualOption(
        { kind, limit: 1 },
        [
          ['甲', 42],
          ['乙', 12],
        ],
        true,
      ),
    );
    expect(chart.renderToSVGString()).toContain('>甲<');
    expect(chart.renderToSVGString()).not.toContain('>乙<');
    chart.setOption(
      visualOption(
        { kind, limit: 1 },
        [
          ['乙', -2],
          ['甲', -5],
        ],
        true,
        true,
      ),
    );
    expect(chart.renderToSVGString()).toContain('>乙<');
    expect(chart.renderToSVGString()).toContain('>-2<');
  } finally {
    chart.dispose();
  }
});

it('报表主题用于分类和渐变，单图主色优先并派生渐变', () => {
  const themeColor = '#a13267';
  const palette = chartPalette(themeColor);
  const first = palette[0]!;
  const rows = [
    ['东', 8],
    ['南', 5],
    ['西', 2],
  ];
  const option = visualOption({ kind: 'ROSE', themeColor }, rows);
  expect(option.color).toEqual(palette.map(({ color }) => color));
  expect(visualOption({ kind: 'ROSE' }, rows).color).toEqual(
    chartPalette().map(({ color }) => color),
  );
  expect(
    visualOption(
      { kind: 'RANK', gradient: true, themeColor, color: '#045578' },
      rows,
    ),
  ).toMatchObject({
    series: [
      {
        itemStyle: {
          color: {
            colorStops: [
              { color: '#045578' },
              { color: chartPalette('#045578')[0]!.endColor },
            ],
          },
        },
      },
    ],
  });
  expect(
    visualOption({ kind: 'MATRIX', themeColor, endColor: '#f4adc3' }, [
      ['东', '甲', 5],
    ]),
  ).toMatchObject({
    visualMap: { inRange: { color: ['#f4adc3', first.color] } },
  });
  expect(
    visualOption({ kind: 'NETWORK', themeColor }, [['东', '甲', 5]]),
  ).toMatchObject({
    series: [
      {
        data: [
          { itemStyle: { color: first.color } },
          { itemStyle: { color: palette[1]!.color } },
        ],
      },
    ],
  });
});

it('地图底图、热力、飞线和涟漪尊重主辅色，打印保留配色', () => {
  const rows = [
    ['上海', 4],
    ['广东', 8],
  ];
  const themeColor = '#047158';
  const { color, endColor } = chartPalette(themeColor)[0]!;
  const china = visualOption({ kind: 'CHINA', themeColor }, rows);
  const printed = visualOption({ kind: 'CHINA', themeColor }, rows, true);
  expect(printed.visualMap).toEqual(china.visualMap);
  expect(china.visualMap).toMatchObject({
    inRange: { color: [expect.any(String), endColor, color] },
  });
  const other = visualOption({ kind: 'CHINA', themeColor: '#7439bc' }, rows);
  expect(china.geo).not.toEqual(other.geo);
  expect(visualOption({ kind: 'GEO_HEAT', themeColor }, rows)).toMatchObject({
    visualMap: { inRange: { color: [endColor, color] } },
  });
  const override = { themeColor, color: '#2d4f7b', endColor: '#b24a3d' };
  const { series: flight } = visualOption(
    { kind: 'FLIGHT', ...override },
    rows,
  );
  expect(flight).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: 'lines',
        lineStyle: expect.objectContaining({ color: override.color }),
        effect: expect.objectContaining({ color: override.endColor }),
      }),
    ]),
  );
  expect(visualOption({ kind: 'RIPPLE', ...override }, rows)).toMatchObject({
    series: [
      {
        itemStyle: { color: override.color },
        rippleEffect: { color: override.endColor },
      },
    ],
  });
  const chart = init(null, undefined, {
    renderer: 'svg',
    ssr: true,
    width: 520,
    height: 320,
  });
  try {
    for (const kind of ['STEP', 'RIPPLE'] as const) {
      chart.setOption(visualOption({ kind, themeColor }, rows, true), true);
      expect(chart.renderToSVGString().toLowerCase(), kind).toContain(
        themeColor,
      );
    }
    for (const kind of [
      'ROSE',
      'RANK',
      'GEO_HEAT',
      'FLIGHT',
      'RIPPLE',
    ] as const) {
      chart.setOption(
        visualOption(
          { kind, ...override },
          [
            ['上海', 8],
            ['广东', 4],
          ],
          true,
        ),
        true,
      );
      const svg = chart.renderToSVGString();
      expect(svg.toLowerCase(), kind).toContain(override.color);
      expect(svg, kind).not.toMatch(/NaN|Infinity|@keyframes/);
    }
  } finally {
    chart.dispose();
  }
});
