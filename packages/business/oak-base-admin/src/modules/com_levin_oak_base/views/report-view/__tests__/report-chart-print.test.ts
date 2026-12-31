import { samples } from './report-chart-samples';
import { expect, it } from 'vitest';
import { graphSvg } from '../printing/print-svg';
import type { Chart } from '../printing/print-types';
import { chartOption } from '../report-chart-option';

const line: Chart = {
  props: {
    type: 'LINE',
    dimensionCount: 1,
    columns: ['时间', '响应'],
    rows: [
      ['甲', 1],
      ['乙', 5],
      ['丙', 3],
    ],
    referenceLine: 4,
  },
  value: { categories: ['甲', '乙', '丙'], series: [[1, 5, 3]] },
};
it('页面和纸张共用平滑线、参考标记、坐标轴和颜色，静态图不裁切缩放窗口', () => {
  const options = (interactive: boolean) =>
    chartOption(
      line.props,
      line.value,
      undefined,
      1,
      480,
      280,
      16,
      undefined,
      interactive ? () => '' : undefined,
    );
  const page = options(true),
    paper = options(false);
  expect(paper.series).toEqual(page.series);
  expect(paper.series).toMatchObject([
    { smooth: true, markLine: { data: [{ yAxis: 4 }] } },
  ]);
  expect(paper.xAxis).toEqual(page.xAxis);
  expect(paper.dataZoom).toEqual([]);
  const svg = graphSvg(line, 480, 280, false);
  expect(svg.outerHTML).toContain('#6d5df5');
  expect(svg.outerHTML).toContain('#d97706');
  expect(svg.textContent).toContain('响应');
  expect(graphSvg(line, 480, 280, true).outerHTML).not.toMatch(
    /#6d5df5|#d97706/,
  );
});
it('实心饼图沿用所选指标的数据库占比和条件色', () => {
  const pie: Chart = {
    ...line,
    props: {
      ...line.props,
      type: 'PIE',
      pieStyle: { type: 'PIE' },
      cells: [{ percent1: '11.1' }],
      paints: [[], [{}, { fill: '#bb2211' }]],
    },
  };
  const svg = graphSvg(pie, 480, 280, false);
  expect(svg.textContent).toContain('11.1%');
  expect(svg.outerHTML).toContain('#bb2211');
});

it.each(Object.entries(samples))(
  '%s 在打印 SVG 中保留扩展图形',
  (mode, series) => {
    const categories = ['甲', '乙'].slice(0, series[0]!.length);
    const svg = graphSvg(
      {
        props: {
          ...line.props,
          type: 'BAR',
          plotMode: mode as keyof typeof samples,
          columns: ['分类', ...series.map((_, i) => '指标' + i)],
          rows: categories.map((c, i) => [c, ...series.map((s) => s[i])]),
        },
        value: { categories, series },
      },
      480,
      280,
      false,
    );
    expect(svg.querySelector('path,polygon,polyline')).toBeTruthy();
  },
);
