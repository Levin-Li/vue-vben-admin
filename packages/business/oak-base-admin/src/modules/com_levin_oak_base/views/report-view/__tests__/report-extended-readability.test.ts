// @vitest-environment node
import type { ExtendedPlot } from '../../report-center/report-plot-modes';

import { GridComponent } from 'echarts/components';
import { init, use } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import { expect, it } from 'vitest';

import { extendedOption } from '../report-extended-chart';
import { formatReportAxis } from '../report-number-format';

use([GridComponent, SVGRenderer]);
function render(
  mode: ExtendedPlot,
  series: number[][],
  check: (chart: ReturnType<typeof init>, svg: string) => void,
  width = 318,
  height = 210,
) {
  const categories = ['华东', '华北', '华中'].slice(0, series[0]!.length);
  const option = extendedOption(
    mode,
    { categories, series },
    series.map((_, i) => '金额' + i),
    undefined,
    16,
    undefined,
    undefined,
    { width, height },
  );
  const chart = init(null, null, { renderer: 'svg', ssr: true, width, height });
  try {
    chart.setOption({ ...option, animation: false });
    const svg = chart.renderToSVGString();
    expect(svg).not.toMatch(/NaN|Infinity/);
    check(chart, svg);
  } finally {
    chart.dispose();
  }
}
it.each([318, 640])(
  '宽度 %i 热力图显示真实上下界和四位分组，等值数据不伪造范围',
  (width) => {
    render(
      'HEATMAP',
      [[12000, 45230]],
      (_, svg) => {
        expect(svg).toContain(formatReportAxis(12000));
        expect(svg).toContain(formatReportAxis(45230));
      },
      width,
    );
    render(
      'HEATMAP',
      [[9, 9]],
      (chart, svg) => {
        expect(chart.getOption().visualMap).toMatchObject([{ min: 9, max: 9 }]);
        expect(svg).toContain('>9<');
      },
      width,
    );
  },
);
it.each(['BUBBLE', 'SCATTER'] as const)(
  '%s 极值点四周保留完整半径，气泡面积比不变',
  (mode) => {
    for (const width of [318, 640]) {
      const series = [
        [860, 980],
        [1350, 1700],
      ];
      if (mode === 'BUBBLE') series.push([25, 100]);
      render(
        mode,
        series,
        (chart) => {
          for (const [x, y] of [
            [860, 1350],
            [980, 1700],
          ]) {
            const [cx, cy] = chart.convertToPixel({ seriesIndex: 0 }, [
              x,
              y,
            ]) as number[];
            const r = mode === 'BUBBLE' ? 20 : 5;
            for (const sign of [-1, 1]) {
              expect(
                chart.containPixel({ gridIndex: 0 }, [cx! + sign * r, cy!]),
              ).toBe(true);
              expect(
                chart.containPixel({ gridIndex: 0 }, [cx!, cy! + sign * r]),
              ).toBe(true);
            }
          }
          if (mode === 'BUBBLE') {
            const size = (
              chart.getOption().series as {
                symbolSize: (v: number[]) => number;
              }[]
            )[0]!.symbolSize;
            expect(size([0, 0, 25]) / size([0, 0, 100])).toBe(0.5);
          }
        },
        width,
      );
    }
  },
);
it('雷达图按分类显示图例，点击只隐藏选中分类', () => {
  render(
    'RADAR',
    [
      [23, 25],
      [10, 12],
      [35, 37],
    ],
    (chart, svg) => {
      expect(svg).toContain('华东');
      expect(svg).toContain('华北');
      chart.dispatchAction({ type: 'legendToggleSelect', name: '华北' });
      expect(chart.getOption().legend).toMatchObject([
        { selected: { 华北: false } },
      ]);
    },
  );
});
it('经纬度地图局部放大并保留原始坐标，单点仍有有效范围', () => {
  render(
    'MAP',
    [
      [110, 115],
      [20, 24],
    ],
    (chart) => {
      const [a, b] = [
        [110, 20],
        [115, 24],
      ].map((v) => chart.convertToPixel({ geoIndex: 0 }, v) as number[]);
      expect(Math.abs(b![0]! - a![0]!)).toBeGreaterThan(80);
      for (const [x, y] of [a!, b!]) {
        expect(x).toBeGreaterThan(4);
        expect(x).toBeLessThan(314);
        expect(y).toBeGreaterThan(4);
        expect(y).toBeLessThan(206);
      }
    },
  );
  render('MAP', [[120], [40]], (chart) => {
    const p = chart.convertToPixel({ geoIndex: 0 }, [120, 40]) as number[];
    expect(p.every(Number.isFinite)).toBe(true);
  });
});
it('瀑布图累计值不变，纵轴按项目四位分组', () => {
  render('WATERFALL', [[100000, -35000]], (chart, svg) => {
    expect(svg).toContain(formatReportAxis(100000));
    expect(chart.getOption().series).toMatchObject([
      { data: [{ value: [0, 0, 100000] }, { value: [1, 100000, 65000] }] },
    ]);
  });
});

it('国内经纬度自动使用离线省界作为参照，其他坐标使用世界轮廓', () => {
  render(
    'MAP',
    [
      [116.4, 121.47],
      [39.9, 31.23],
    ],
    (chart, svg) => {
      expect(chart.getOption().geo).toMatchObject([
        { map: 'oak-offline-regions' },
      ]);
      expect(svg).toContain('华东');
    },
  );
  render('MAP', [[-74], [40.7]], (chart) => {
    expect(chart.getOption().geo).toMatchObject([{ map: 'oak-offline-land' }]);
  });
});
