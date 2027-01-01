import type { VisualKind } from '../options';

import { init, use } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import { expect, it } from 'vitest';

import { visualOption } from '../build';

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
