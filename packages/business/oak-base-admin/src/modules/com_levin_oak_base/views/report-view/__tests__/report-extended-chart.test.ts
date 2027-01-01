// @vitest-environment node
import type { ExtendedPlot } from '../../report-center/report-plot-modes';

import { GridComponent } from 'echarts/components';
import { init, use } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import { describe, expect, it } from 'vitest';

import { extendedPlots } from '../../report-center/report-plot-modes';
import {
  extendedError,
  extendedOption,
  referenceMark,
} from '../report-extended-chart';

use([GridComponent, SVGRenderer]);
import {samples} from './report-chart-samples';
describe('扩展图形实际绘图', () => {
  it.each(Object.keys(extendedPlots) as ExtendedPlot[])(
    '%s 使用 ECharts SVG 渲染并释放实例',
    (mode) => {
      const series = samples[mode];
      const data = {
        categories: ['甲', '乙'].slice(0, series[0]!.length),
        series,
      };
      expect(
        extendedError(mode, data, mode === 'HEATMAP' ? 2 : 1),
      ).toBeUndefined();
      const option = extendedOption(
        mode,
        data,
        series.map((_, i) => '指标' + i),
        mode === 'WATERFALL' ? 0 : undefined,
      );
      const instance = init(null, null, {
        renderer: 'svg',
        ssr: true,
        width: 620,
        height: 330,
      });
      try {
        instance.setOption({ ...option, animation: false });
        const svg = instance.renderToSVGString();
        expect(svg).toMatch(/<(path|polygon)/);
        expect(svg).not.toMatch(/NaN|Infinity/);
        expect(instance.getOption().series).toHaveLength(1);
      } finally {
        instance.dispose();
      }
    },
  );
  it('拒绝负面积、坐标越界和多行仪表，保留零参考线', () => {
    expect(
      extendedError(
        'BUBBLE',
        { categories: ['a'], series: [[1], [1], [-1]] },
        1,
      ),
    ).toContain('面积');
    expect(
      extendedError('MAP', { categories: ['a'], series: [[190], [2]] }, 1),
    ).toContain('经度');
    expect(
      extendedError('GAUGE', { categories: ['a', 'b'], series: [[1, 2]] }, 1),
    ).toContain('单行');
    expect(referenceMark(0, true)).toMatchObject({
      markLine: { data: [{ xAxis: 0 }] },
    });
  });
});

it('百分比仪表盘保留进度值和自定义色，不重复显示指针和刻度', () => {
  const option = extendedOption(
    'GAUGE',
    { categories: ['达成率'], series: [[76]] },
    ['比例'],
    undefined,
    16,
    [{ color: '#068480', endColor: '#A2DFE5' }],
  );
  expect(option.series).toMatchObject([
    {
      progress: { show: true, roundCap: true, itemStyle: { color: '#068480' } },
      pointer: { show: false },
      axisLabel: { show: false },
      data: [{ name: '达成率', value: 76, rowIndex: 0 }],
    },
  ]);
});
