import { describe, expect, it } from 'vitest';
import { multidimensionalChartData } from '../report-multidimensional-chart';

describe('多维曲线和柱状图数据', () => {
  it('展示首维及系列的空分类，并拒绝显示名称冲突', () => {
    expect(multidimensionalChartData(['日期', '用户', '数量'], [[null, null, 2], ['周一', '甲', 3]], 2))
      .toMatchObject({ categories: ['（空）', '周一'], series: [
        { name: '（空） · 数量', values: [2, null] }, { name: '甲 · 数量', values: [null, 3] },
      ] });
    expect(multidimensionalChartData(['日期', '用户', '数量'], [[null, '甲', 1], ['（空）', '甲', 2]], 2)).toHaveProperty('error');
    expect(multidimensionalChartData(['日期', '用户', '数量'], [['周一', null, 1], ['周一', '（空）', 2]], 2)).toHaveProperty('error');
  });
  it('按首维横轴和其余维度生成多指标系列，缺失组合不伪造零', () => {
    const result = multidimensionalChartData(['日期', '用户', '销售额', '订单数'], [
      ['周一', '甲', '12', '2'], ['周一', '乙', '6', '1'], ['周二', '甲', '9', '3'],
    ], 2);
    expect(result).toMatchObject({ categories: ['周一', '周二'], series: [
      { name: '甲 · 销售额', values: [12, 9], rawValues: ['12', '9'] }, { name: '甲 · 订单数', values: [2, 3] },
      { name: '乙 · 销售额', values: [6, null] }, { name: '乙 · 订单数', values: [1, null] },
    ] });
  });
  it('拒绝不可用数值及重复的维度组合', () => {
    expect(multidimensionalChartData(['日期', '用户', '销售额'], [['周一', '甲', 'NaN']], 2)).toHaveProperty('error');
    expect(multidimensionalChartData(['日期', '用户', '销售额'], [['周一', '甲', 1], ['周一', '甲', 2]], 2)).toHaveProperty('error', '图表分组结果重复');
  });

  it('拒绝会使图例混淆的重复系列名称及无效维度', () => {
    expect(multidimensionalChartData(['日期', '用户', '销售', '销售'], [['周一', '甲', 1, 2]], 2))
      .toHaveProperty('error', '图表系列名称重复，请调整字段名称');
    expect(multidimensionalChartData(['日期', '用户', '销售'], [['周一', undefined, 1]], 2))
      .toHaveProperty('error');
  });
});
