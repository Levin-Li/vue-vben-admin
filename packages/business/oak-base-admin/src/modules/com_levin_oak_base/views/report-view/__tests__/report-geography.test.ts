// @vitest-environment node
import { init, use } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import { describe, expect, it } from 'vitest';

import { geography } from '../visuals/geography';

use([SVGRenderer]);
const areas = [
  ['华东', '239.00'],
  ['华中', 98],
  ['华北', 56],
  ['华南', 73],
  ['西南', 134],
];

describe('离线地图', () => {
  it.each(['CHINA', 'GEO_HEAT'] as const)(
    '%s 按实际值域显示格式化金额，相等时仅显示一个真实值',
    (kind) => {
      const rows = [
        ['华北', '99999.50'],
        ['华南', '99999.56'],
      ];
      const display = (n: unknown) => String(n) + '元';
      const scale = {
        show: true,
        min: 99999.5,
        max: 99999.56,
        text: ['99999.56元', '99999.50元'],
      };
      for (const still of [false, true]) {
        expect(geography(rows, { kind }, false, still, display)).toMatchObject({
          visualMap: scale,
        });
        expect(
          geography(rows.slice(0, 1), { kind }, false, still, display),
        ).toMatchObject({
          visualMap: {
            type: 'piecewise',
            pieces: [{ value: 99999.5, label: '99999.50元' }],
          },
        });
      }
    },
  );
  it('点位视野包含飞线中心，涟漪半径收敛，反向沿同一弧线', () => {
    const rows = [
      ['华中', 40],
      ['华东', 30],
    ];
    const ripple = geography(rows, { kind: 'RIPPLE' }, true);
    expect(ripple.geo).toMatchObject({
      boundingCoords: [
        [110, 30],
        [121, 34],
      ],
    });
    expect(ripple.series[0]).toMatchObject({
      rippleEffect: { scale: 1.85, number: 2 },
    });
    const opts = { kind: 'FLIGHT', center: '北京' } as const;
    const input = geography(rows, opts, true);
    const output = geography(rows, { ...opts, direction: 'OUT' }, true);
    const north = (input.geo as { boundingCoords: number[][] })
      .boundingCoords[1]![1]!;
    expect(north).toBeGreaterThan(39.904989);
    const curves = (option: typeof input) =>
      (option.series[0]!.data as { lineStyle: { curveness: number } }[]).map(
        (d) => d.lineStyle.curveness,
      );
    const incoming = curves(input);
    expect(incoming[0]).toBeGreaterThan(0);
    expect(incoming[1]).toBeLessThan(0);
    expect(curves(output)).toEqual(incoming.map((c) => -c));
  });
  it('大区按整条记录着色，标签和悬停使用原值', () => {
    const option = geography(
      areas,
      { kind: 'CHINA' },
      true,
      false,
      (x) => String(x) + '件',
    );
    expect(option.geo).toMatchObject({
      nameMap: {
        江苏省: '华东',
        山东省: '华东',
        北京市: '华北',
        四川省: '西南',
      },
    });
    const data = option.series[0]!.data;
    expect(data).toHaveLength(areas.length);
    expect(data[0]).toMatchObject({ name: '华东', value: 239, rowIndex: 0 });
    expect(option.tooltip.formatter({ data: data[0] })).toBe('华东  239.00件');
  });
  it('省份使用行政区代码和全称，拒绝省区重叠和未支持的城市', () => {
    expect(
      geography(
        [
          [110000, 1],
          ['广西壮族自治区', 2],
        ],
        { kind: 'CHINA' },
        true,
      ).geo,
    ).toMatchObject({
      nameMap: { 北京市: '110000', 广西壮族自治区: '广西壮族自治区' },
    });
    expect(() =>
      geography([...areas, ['江苏', 1]], { kind: 'CHINA' }, true),
    ).toThrow('重叠');
    expect(() => geography([['广州市', 1]], { kind: 'CHINA' }, true)).toThrow(
      '城市',
    );
    expect(() => geography([['江苏市', 1]], { kind: 'RIPPLE' }, true)).toThrow(
      '定位',
    );
    expect(() => geography([['未知', 1]], { kind: 'FLIGHT' }, true)).toThrow(
      '定位',
    );
    expect(() => geography([['深圳', -1]], { kind: 'GEO_HEAT' }, true)).toThrow(
      '非负',
    );
  });
  it('飞线方向、中心别名和循环参数生效，禁用动画移除动态效果', () => {
    const rows = [
      ['北京市', 1],
      ['深圳市', 2],
    ];
    const style = {
      kind: 'FLIGHT',
      center: '北京',
      duration: 4500,
      trail: 0.7,
      loop: false,
      pointSize: 9,
    } as const;
    const inbound = geography(rows, style, true).series[0]!;
    expect(inbound).toMatchObject({
      effect: {
        show: true,
        loop: false,
        period: 4.5,
        trailLength: 0.7,
        symbolSize: 9,
      },
      data: [
        {
          coords: [
            [114.05, 22.55],
            [116.405285, 39.904989],
          ],
        },
      ],
    });
    expect(
      geography(rows, { ...style, direction: 'OUT' }, true).series[0],
    ).toMatchObject({
      data: [
        {
          coords: [
            [116.405285, 39.904989],
            [114.05, 22.55],
          ],
        },
      ],
    });
    expect(
      geography(rows, { ...style, enabled: false }, false).series[0],
    ).toMatchObject({ effect: { show: false } });
    expect(
      geography(rows, { kind: 'RIPPLE', rippleSpeed: 5 }, true).series[0],
    ).toMatchObject({ type: 'effectScatter', rippleEffect: { period: 5 } });
    expect(geography(rows, { kind: 'RIPPLE' }, false).series[0]?.type).toBe(
      'scatter',
    );
  });
  it.each(['CHINA', 'FLIGHT', 'RIPPLE', 'GEO_HEAT'] as const)(
    '%s 输出无外链静态矢量地图',
    (kind) => {
      const chart = init(null, null, {
        renderer: 'svg',
        ssr: true,
        width: 580,
        height: 320,
      });
      try {
        const option = geography(areas, { kind }, false, true);
        chart.setOption({ ...option, animation: false });
        const svg = chart.renderToSVGString();
        expect(svg).not.toMatch(/<image|<animate|NaN|Infinity/);
        expect(svg.includes('华东 239.00')).toBe(true);
        if (kind === 'GEO_HEAT')
          expect(svg.includes('radialGradient')).toBe(true);
      } finally {
        chart.dispose();
      }
    },
  );
});
