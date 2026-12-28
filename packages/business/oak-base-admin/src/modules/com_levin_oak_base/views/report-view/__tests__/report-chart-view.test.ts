import { flushPromises, mount } from '@vue/test-utils';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import ReportChart from '../report-chart.vue';

const chart = vi.hoisted(() => ({
  renderEcharts: vi.fn(),
  clearEcharts: vi.fn(),
}));
vi.mock('@vben/runtime/plugins/echarts', () => ({
  EchartsUI: { name: 'EchartsUI', template: '<div data-chart></div>' },
  useEcharts: () => chart,
}));

describe('报表图表', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    chart.renderEcharts.mockResolvedValue(null);
  });

  it('密集分类仅限制初始显示区间，保留完整数据和原始索引', async () => {
    const rows = Array.from({length:100},(_,i)=>['分组'+i,i]);
    const wrapper=mount(ReportChart,{props:{type:'BAR',columns:['分组','数量'],rows}});
    await flushPromises();
    const option=chart.renderEcharts.mock.calls.at(-1)?.[0];
    expect(option.dataZoom[1].show).toBe(true);
    expect(option.dataZoom[0].endValue).toBeLessThan(99);
    expect(option.series[0].data).toHaveLength(100);
    expect(option.tooltip.formatter({dataIndex:83,seriesIndex:0,seriesName:option.series[0].name,name:'分组83'})).toContain('数量: 83');
    wrapper.unmount();
  });

  it('柱图保留空分类和普通分类的原始数量', async () => {
    const wrapper = mount(ReportChart, { props: { type: 'BAR', columns: ['分组', '数量'], rows: [['甲', 3], [null, 2]] } });
    await flushPromises();
    const option = chart.renderEcharts.mock.calls.at(-1)?.[0];
    expect(option.xAxis.data).toEqual(['甲', '（空）']);
    expect(option.series[0].data).toEqual([3, 2]);
    expect(wrapper.text()).not.toContain('分类数据不适合绘制图表');
    wrapper.unmount();
  });

  it('饼图可切换数值指标，悬停使用所选指标的原始数据', async () => {
    const wrapper = mount(ReportChart, { props: { type: 'PIE', columns: ['分类', '收入', '数量'], rows: [['甲', 12, 3], ['乙', 8, 5]] } });
    await flushPromises();
    expect(chart.renderEcharts.mock.calls.at(-1)?.[0].series[0].data).toEqual([{ name: '甲', value: 12 }, { name: '乙', value: 8 }]);
    await wrapper.get('button:nth-child(2)').trigger('click');
    await flushPromises();
    const option = chart.renderEcharts.mock.calls.at(-1)?.[0];
    expect(option.series[0].data).toEqual([{ name: '甲', value: 3 }, { name: '乙', value: 5 }]);
    expect(option.tooltip.formatter({ dataIndex: 0, seriesIndex: 0, name: '甲' })).toContain('数量: 3');
    expect(wrapper.get('button:nth-child(2)').attributes('aria-pressed')).toBe('true');
    wrapper.unmount();
  });

  it('折线图同时展示多个指标并提供图例选择', async () => {
    const wrapper = mount(ReportChart, { props: { type: 'LINE', columns: ['日期', '收入', '数量'], rows: [['今天', 12, 3]] } });
    await flushPromises();
    const option = chart.renderEcharts.mock.calls.at(-1)?.[0];
    expect(option.series.map((item: { name: string }) => item.name)).toEqual(['收入', '数量']);
    expect(option.legend.type).toBe('scroll');
    expect(wrapper.find('.report-chart-metrics').exists()).toBe(false);
    wrapper.unmount();
  });

  it('多维曲线按用户和指标分系列，悬停保留原始精度', async () => {
    const wrapper = mount(ReportChart, { props: { type: 'LINE', dimensionCount: 2,
      columns: ['日期', '用户', '收入', '数量'], rows: [['周一', '甲', '120000123.45', 2], ['周一', '乙', '8', 1], ['周二', '甲', '9', 3]],
      formats: [{ kind: 'PLAIN' }, { kind: 'PLAIN' }, { kind: 'MONEY' }, { kind: 'QUANTITY' }] } });
    await flushPromises();
    const option = chart.renderEcharts.mock.calls.at(-1)?.[0];
    expect(option.xAxis.data).toEqual(['周一', '周二']);
    expect(option.series.map((item: { name: string }) => item.name)).toEqual(['甲 · 收入', '甲 · 数量', '乙 · 收入', '乙 · 数量']);
    expect(option.series[2].data).toEqual([8, null]);
    expect(option.tooltip.formatter([{ dataIndex: 0, seriesIndex: 0, axisValueLabel: '周一', seriesName: '甲 · 收入' }])).toContain('1亿2000万0123.45元');
    wrapper.unmount();
  });

  it('多指标饼图拒绝列数不匹配的数据行', async () => {
    const wrapper = mount(ReportChart, { props: { type: 'PIE', columns: ['分类', '收入', '数量'], rows: [['甲', 12]] } });
    await flushPromises();
    expect(wrapper.text()).toContain('分类数据不适合绘制图表');
    expect(wrapper.find('[data-chart]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('使用项目图表控件并禁用 HTML 提示', async () => {
    const wrapper = mount(ReportChart, {
      props: { type: 'BAR', columns: ['分类', '数值'], rows: [['甲', 12]] },
    });
    await flushPromises();
    expect(wrapper.find('[data-chart]').exists()).toBe(true);
    expect(chart.renderEcharts).toHaveBeenCalledWith(
      expect.objectContaining({
        tooltip: expect.objectContaining({ renderMode: 'richText' }),
        xAxis: expect.objectContaining({ data: ['甲'] }),
        series: [expect.objectContaining({ type: 'bar', data: [12] })],
      }),
    );
    const option = chart.renderEcharts.mock.calls.at(-1)?.[0];
    expect(
      option?.tooltip?.formatter([
        {
          dataIndex: 0,
          seriesIndex: 0,
          axisValueLabel: '甲',
          seriesName: '数值',
        },
      ]),
    ).toContain('数值: 12');
    await wrapper.setProps({ type: 'PIE', rows: [['乙', 8]] });
    await flushPromises();
    expect(chart.renderEcharts).toHaveBeenLastCalledWith(
      expect.objectContaining({
        series: [
          expect.objectContaining({
            type: 'pie',
            data: [{ name: '乙', value: 8 }],
          }),
        ],
      }),
    );
    wrapper.unmount();
  });

  it('脱敏值不能绘图，且数据变化时清除旧图', async () => {
    const wrapper = mount(ReportChart, {
      props: { type: 'BAR', columns: ['分类', '数值'], rows: [['甲', 12]] },
    });
    await flushPromises();
    await wrapper.setProps({ rows: [['甲', '***']] });
    await flushPromises();
    expect(wrapper.text()).toContain('数值缺失或不适合绘制图表');
    expect(wrapper.find('[data-chart]').exists()).toBe(false);
    expect(chart.clearEcharts).toHaveBeenCalled();
    wrapper.unmount();
  });

  it('环形图显示安全的分类与占比标签', async () => {
    const wrapper = mount(ReportChart, {
      props: { type: 'PIE', columns: ['分类', '数量'], rows: [['甲', 12]], cells:[{percent1:'29.81'}] },
    });
    await flushPromises();
    const option = chart.renderEcharts.mock.calls.at(-1)?.[0];
    const label = option?.series?.[0]?.label;
    expect(label?.show).toBe(true);
    expect(label?.position).toBe('outside');
    expect(label?.formatter({ name: '甲{恶意|内容}', dataIndex:0, percent: 100 })).toBe('甲 恶意 内容 \n29.81%');
    expect(option?.series?.[0]?.labelLayout?.hideOverlap).toBe(true);
    wrapper.unmount();
  });

  it('悬停使用原始精确金额和中文数量级', async () => {
    const wrapper = mount(ReportChart, {
      props: {
        type: 'LINE',
        columns: ['分类', '收入'],
        formats: [{ kind: 'PLAIN' }, { kind: 'MONEY' }],
        rows: [['甲', '120000123.45']],
      },
    });
    await flushPromises();
    const option = chart.renderEcharts.mock.calls.at(-1)?.[0];
    expect(
      option?.tooltip?.formatter([
        {
          dataIndex: 0,
          seriesIndex: 0,
          axisValueLabel: '甲',
          seriesName: '收入',
        },
      ]),
    ).toContain('收入: 1亿2000万0123.45元');
    expect(option?.yAxis?.axisLabel?.formatter(120_000_123)).toBe(
      '1,2000,0123',
    );
    wrapper.unmount();
  });

  it('图表定位有浮点误差时悬停仍使用服务端原始大金额', async () => {
    const wrapper = mount(ReportChart, {
      props: { type: 'BAR', columns: ['分类', '金额'], formats: [{ kind: 'PLAIN' }, { kind: 'MONEY' }],
        rows: [['甲', '9007199254740993.25']] },
    });
    await flushPromises();
    const option = chart.renderEcharts.mock.calls.at(-1)?.[0];
    expect(option?.series?.[0]?.data[0]).toBe(Number('9007199254740993.25'));
    expect(option?.tooltip?.formatter([{ dataIndex: 0, seriesIndex: 0, axisValueLabel: '甲', seriesName: '金额' }]))
      .toContain('金额: 9007兆1992亿5474万0993.25元');
    wrapper.unmount();
  });

  it('饼图溢出缩放后悬停仍显示原始数据', async () => {
    const wrapper = mount(ReportChart, {
      props: { type: 'PIE', columns: ['分类', '数量'], formats: [{ kind: 'PLAIN' }, { kind: 'QUANTITY' }],
        rows: [['甲', '1e308'], ['乙', '1e308']] },
    });
    await flushPromises();
    const option = chart.renderEcharts.mock.calls.at(-1)?.[0];
    expect(option?.series?.[0]?.data).toEqual([{ name: '甲', value: 1 }, { name: '乙', value: 1 }]);
    expect(option?.tooltip?.formatter({ dataIndex: 0, seriesIndex: 0, name: '甲' })).toContain('数量: 1e308');
    wrapper.unmount();
  });
});

it('多维图形按系列及分类找到原始行，不依赖拼接标签',async()=>{
 const on=vi.fn();
 chart.renderEcharts.mockResolvedValueOnce({on,off:vi.fn()});
 const rows=[['甲','东',2],['乙','西',4],['甲','西',9]];
 const wrapper=mount(ReportChart,{props:{type:'BAR',dimensionCount:2,columns:['区域','组别','人数'],rows}});
 await flushPromises();
 on.mock.calls[0]![1]({componentType:'series',seriesIndex:1,dataIndex:0});
 expect(wrapper.emitted('pick')).toEqual([[rows[2]]]);
 wrapper.unmount();
});

it('饼图将命中指标的颜色和图标应用到对应扇区',async()=>{
 chart.renderEcharts.mockResolvedValueOnce(null);
 const wrapper=mount(ReportChart,{props:{type:'PIE',columns:['区域','总额'],rows:[['甲',50],['乙',20]],paints:[[{},{color:'#cc0000',bold:true,icon:'★'}],[]]}});
 await flushPromises();
 const items=chart.renderEcharts.mock.calls.at(-1)?.[0].series[0].data;
 expect(items[0].itemStyle.color).toBe('#cc0000');
 expect(items[0].label.formatter(items[0])).toBe('★甲 50');
 expect(items[1].itemStyle).toBeUndefined();
 wrapper.unmount();
});

// 图形改变保持原始指标和点击行，百分比只影响绘图数据。
it('切换双轴、堆叠百分比、横向条形和面积',async()=>{
  const wrapper=mount(ReportChart,{props:{type:'BAR',plotMode:'DUAL',columns:['组','金额','比例'],rows:[['甲',30,70]]}});
  await flushPromises();
  const latest=()=>chart.renderEcharts.mock.calls.at(-1)?.[0];
  expect(latest().yAxis).toHaveLength(2);
  expect(latest().series[1]).toMatchObject({type:'line',yAxisIndex:1});
  await wrapper.setProps({plotMode:'PERCENT',rows:[['甲',2,6]],cells:[{percent1:'20',percent2:'80'}]});
  await flushPromises();
  expect(latest().series[1]).toMatchObject({type:'bar',stack:'total',data:[80]});
  await wrapper.setProps({plotMode:'HORIZONTAL'});
  await flushPromises();
  expect(latest().yAxis.type).toBe('category');
  await wrapper.setProps({type:'LINE',plotMode:'AREA'});
  await flushPromises();
  expect(latest().series[0].areaStyle).toBeTruthy();
  wrapper.unmount();
});

it('热力图按稀疏坐标找回原始行，零值不会被当成空白',async()=>{
 const on=vi.fn();
 chart.renderEcharts.mockResolvedValueOnce({on,off:vi.fn()});
 const rows=[['甲','东',2],['乙','西',0],['甲','西',9]];
 const wrapper=mount(ReportChart,{props:{type:'BAR',plotMode:'HEATMAP',dimensionCount:2,columns:['区域','组别','人数'],rows}});
 await flushPromises();
 const option=chart.renderEcharts.mock.calls.at(-1)?.[0];
 const cells=option.series[0].data;
 expect(cells).toHaveLength(3);
 expect(cells[2].value).toEqual([1,1,0]);
 const event={componentType:'series',seriesIndex:0,dataIndex:2,data:cells[2]};
 expect(option.tooltip.formatter(event)).toContain('西 · 人数: 0');
 on.mock.calls[0]![1](event);
 expect(wrapper.emitted('pick')).toEqual([[rows[1]]]);
 wrapper.unmount();
});

it('参考线切换坐标方向且零值有效',async()=>{
 const wrapper=mount(ReportChart,{props:{type:'BAR',columns:['区域','金额'],rows:[['甲',-30]],referenceLine:0}});
 await flushPromises();
 expect(chart.renderEcharts.mock.calls.at(-1)?.[0].series[0].markLine.data).toEqual([{yAxis:0}]);
 await wrapper.setProps({plotMode:'HORIZONTAL',referenceLine:-10});
 expect(chart.renderEcharts.mock.calls.at(-1)?.[0].series[0].markLine.data).toEqual([{xAxis:-10}]);
 wrapper.unmount();
});

it('百分比拒绝局部结果或缺失的服务器计算值',async()=>{
 const wrapper=mount(ReportChart,{props:{type:'BAR',plotMode:'PERCENT',columns:['类别','指标'],rows:[['甲',1]]}});
 await flushPromises();
 expect(wrapper.text()).toContain('数据库');
 await wrapper.setProps({partial:true,cells:[{percent1:'1'}]});
 expect(wrapper.text()).toContain('完整');
 wrapper.unmount();
});

it('多维堆叠按服务器返回位置映射比率，缺项及零分母留空',async()=>{
 const wrapper=mount(ReportChart,{props:{type:'BAR',plotMode:'PERCENT',dimensionCount:2,columns:['日期','渠道','销量'],
 rows:[['周一','甲',12],['周二','甲',0],['周一','乙',16]],cells:[{percent2:'42.86'},{percent2:''},{percent2:'57.14'}]}});
 await flushPromises();
 const option=chart.renderEcharts.mock.calls.at(-1)?.[0];
 expect(option.series[0].data).toEqual([42.86,null]);
 expect(option.series[1].data).toEqual([57.14,null]);
 wrapper.unmount();
});
