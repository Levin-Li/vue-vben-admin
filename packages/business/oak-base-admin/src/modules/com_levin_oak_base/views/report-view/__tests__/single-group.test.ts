import { mount } from '@vue/test-utils';

import { describe, expect, it, vi } from 'vitest';

import { singlePalette } from '../visuals/options';
import Visual from '../visuals/visual.vue';

const render = vi.hoisted(() => vi.fn());
vi.mock('@vben/runtime/plugins/echarts', () => ({
  EchartsUI: { template: '<div/>' },
  useEcharts: () => ({ renderEcharts: render, clearEcharts: vi.fn() }),
}));
const global = {
  stubs: {
    ATooltip: { inheritAttrs: false, template: '<slot />' },
    IconifyIcon: true,
  },
};
describe('单值组合图', () => {
  it('按记录沿用返回顺序和列单位，按位置隐藏，不拼接空数据', async () => {
    const view = mount(Visual, {
      global,
      props: {
        visual: {
          kind: 'SINGLE',
          byRow: true,
          displays: ['PROGRESS', 'HIDDEN', 'RING'],
        },
        columns: ['地区', '订单'],
        rows: [
          ['华南', 75],
          ['华北', 38],
          ['华东', 0],
        ],
        formats: [{ kind: 'PLAIN' }, { kind: 'QUANTITY', unit: '笔' }],
        still: true,
      },
    });
    expect(view.findAll('section').map((x) => x.text())).toEqual([
      '华南75笔',
      '华东0笔',
    ]);
    await view.setProps({ sample: true });
    expect(view.get('header').text()).toBe('华东');
    await view.setProps({
      sample: false,
      columns: ['订单'],
      rows: [[11], [5], [27]],
      formats: [{ kind: 'QUANTITY', unit: '笔' }],
    });
    expect(view.get('[role="status"]').text()).toContain('需要两个字段');
    await view.setProps({ sample: true });
    expect(view.find('section').exists()).toBe(false);
    await view.setProps({
      sample: false,
      columns: ['地区', '订单'],
      rows: [[' ', 12]],
    });
    expect(view.get('[role="status"]').text()).toContain('标题不能为空');
    await view.setProps({
      visual: { kind: 'SINGLE', byRow: true, displays: ['HIDDEN'] },
      rows: [['华东', 12]],
    });
    expect(view.get('[role="status"]').text()).toContain('全部指标已隐藏');
    await view.setProps({ rows: [] });
    expect(view.find('section').exists()).toBe(false);
    view.unmount();
  });
  it('过滤隐藏项且所有格式和颜色保持原位置，调换字段后展示方式留在原位', async () => {
    const view = mount(Visual, {
      global,
      props: {
        visual: {
          kind: 'SINGLE',
          displays: ['NUMBER', 'HIDDEN', 'FLIP'],
          digits: 4,
        },
        columns: ['收入', '内部列', '订单'],
        rows: [
          ['12345678901234567.00', 321, 15],
          [25, 120, 42],
        ],
        formats: [
          { kind: 'MONEY' },
          { kind: 'PLAIN' },
          { kind: 'QUANTITY', unit: '笔' },
        ],
        still: true,
      },
    });
    expect(view.findAll('section').map((x) => x.text())).toEqual([
      '收入1,2345,6789,0123,4567.00元',
      '订单0015笔',
    ]);
    expect(view.findAll('section')[1]?.attributes('style')).toContain(
      singlePalette(2).color,
    );
    await view.setProps({
      columns: ['订单', '内部列', '收入'],
      rows: [[15, 321, 23]],
      formats: [
        { kind: 'QUANTITY', unit: '笔' },
        { kind: 'PLAIN' },
        { kind: 'MONEY' },
      ],
    });
    expect(view.get('[data-display="NUMBER"]').text()).toBe('订单15笔');
    expect(view.get('[data-display="FLIP"]').text()).toBe('收入0023元');
    expect(render).not.toHaveBeenCalled();
    view.unmount();
  });
  it('百分比仪表固定量程，指针按配置，数值不截断，不重复添加单位', () => {
    const view = mount(Visual, {
      global,
      props: {
        visual: {
          kind: 'SINGLE',
          displays: ['GAUGE', 'DIAL', 'GAUGE', 'PROGRESS'],
          max: 200,
        },
        rows: [[75, 75, 25, 350]],
        formats: [
          { kind: 'QUANTITY', unit: '%' },
          { kind: 'PLAIN' },
          { kind: 'QUANTITY', unit: '台' },
        ],
        still: true,
      },
    });
    expect(view.findAll('.reading').map((x) => x.text())).toEqual([
      '75%',
      '75',
      '25台',
      '350',
    ]);
    expect(
      view
        .findAll('[stroke-dasharray]')
        .map((x) => x.attributes('stroke-dasharray')),
    ).toEqual(['75 100', '37.5 100', '25 100']);
    expect(view.get('.track div').attributes('style')).toContain('100%');
    view.unmount();
  });
  it('缺省卡片、末行趋势、显式配色和数据不足时的保护', async () => {
    const view = mount(Visual, {
      global,
      props: {
        visual: { kind: 'SINGLE', trend: true, color: '#147DAF' },
        columns: ['甲', '乙'],
        rows: [
          [23, 0],
          [12, null],
        ],
        still: true,
      },
    });
    expect(view.findAll('[data-display="CARD"]').map((x) => x.text())).toEqual([
      '甲12',
      '乙—',
    ]);
    expect(view.findAll('.trend')).toHaveLength(1);
    expect(view.get('section').attributes('style')).toContain('#147DAF');
    await view.setProps({ partial: true });
    expect(view.find('section').exists()).toBe(false);
    view.unmount();
  });
  it('仅在示例模式使用演示值，支持全部展示方式', async () => {
    const view = mount(Visual, {
      global,
      props: {
        visual: {
          kind: 'SINGLE',
          displays: [
            'CARD',
            'NUMBER',
            'FLIP',
            'DIAL',
            'GAUGE',
            'LIQUID',
            'RING',
            'PROGRESS',
          ],
        },
        rows: [],
        sample: true,
        still: true,
      },
    });
    expect(view.findAll('.reading')).toHaveLength(8);
    expect(view.findAll('.instrument')).toHaveLength(4);
    expect(view.get('[data-display="GAUGE"]').text()).toContain('%');
    await view.setProps({ sample: false });
    expect(view.find('.reading').exists()).toBe(false);
    view.unmount();
  });
});
