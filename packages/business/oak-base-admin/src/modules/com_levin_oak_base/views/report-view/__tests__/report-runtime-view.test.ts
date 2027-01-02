import type { ReportRuntimePage, ReportRuntimeQuery } from '../report-runtime';

import { flushPromises, mount } from '@vue/test-utils';
import { message } from 'ant-design-vue';

import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';

import ReportRuntimeView from '../report-runtime-view.vue';
import { reportParameterMinimumWidthRem } from '../report-parameter-width';

const excel = vi.hoisted(() => ({ build: vi.fn((_options: unknown) => new Uint8Array([1])), download: vi.fn() }));
vi.mock('@levin/admin-framework/framework-commons/shared/crud-file-export', () => ({
  buildExcelXlsx: excel.build, downloadExcelXlsx: excel.download,
}));

const byTenant = vi.hoisted(() => vi.fn());
vi.mock('@levin/admin-framework/framework-commons/app/api/rbac-service', () => ({
  rbacService: { fetchAuthorizedOrgTreeByTenant: byTenant },
}));
vi.mock('@levin/admin-framework', () => ({
  UserOrgSelector: {
    name: 'UserOrgSelector', props: ['modelValue', 'orgLoadApi', 'loadOnInitialValue'],
    emits: ['update:modelValue'],
    template:
      "<button data-org @click=\"$emit('update:modelValue', 'org-1')\">选择组织</button>",
  },
}));

const page: ReportRuntimePage = {
  title: '组织报表',
  layout: 'GRID',
  background: { color: '#eeeeee' },
  parameters: [
    {
      key: 'org',
      title: '组织',
      type: 'ORGANIZATION',
      required: true,
      requiredForAll: true,
    },
    {
      key: 'start',
      title: '开始时间',
      type: 'DATE',
      required: false,
      requiredForAll: false,
    },
  ],
  components: ['one', 'two'].map((id) => ({
    id,
    title: id,
    type: 'TABLE',
    columns: ['名称'],
    position: { x: 0, y: 0, width: 6, height: 4 },
  })),
};
const stubs = {
  AModal: { props: ['open'], emits: ['ok', 'cancel'], template: '<div v-if="open"><slot /><button data-export-confirm @click="$emit(\'ok\')">确认</button><button data-export-cancel @click="$emit(\'cancel\')">取消</button></div>' },
  ACheckbox: { props: ['checked'], emits: ['update:checked'], template: '<label><input type="checkbox" :checked="checked" @change="$emit(\'update:checked\', $event.target.checked)"/><slot /></label>' },
  AButton: { emits: ['click'], template: '<button @click="$emit(\'click\')"><slot /></button>' },
  AnalysisChartCard: {
    props: ['title'],
    template: '<div><h2>{{ title }}</h2><slot /></div>',
  },
  AAlert: { props: ['message'], template: '<div>{{ message }}</div>' },
  ASelect: {
    props: ['value', 'options'], emits: ['change'],
    template: '<select :value="value" @change="$emit(\'change\', $event.target.value)"><option v-for="item in options" :key="item.value" :value="item.value">{{ item.label }}</option></select>',
  },
  ARadioGroup: {
    props: ['value', 'options'], emits: ['change'],
    template: '<select :value="value" @change="$emit(\'change\', { target: { value: $event.target.value } })"><option v-for="item in options" :key="item.value" :value="item.value">{{ item.label }}</option></select>',
  },
  ASpin: { template: '<div><slot /></div>' },
  ATooltip: {
    props: ['title'],
    template: '<span :data-hint="title"><slot /></span>',
  },
  ADatePicker: {
    props: ['value'],
    emits: ['change'],
    template:
      '<input type="date" :value="value" @change="$emit(\'change\', $event.target.value)" />',
  },
  ARangePicker: {
    props: ['value'], emits: ['change'],
    template: '<button data-range @click="$emit(\'change\', [\'2026-01-01\', \'2026-01-31\'])">选择范围</button>',
  },
  ATable: {
    props: ['dataSource'],
    template:
      '<div><div v-for="row in dataSource" :key="row.key">{{ row.c0 }}</div></div>',
  },
};

describe('报表运行页面', () => {
  it('自动轮播按授权图表分屏，收到拒绝后移除对应页签和画布位置', async () => {
    const auto: ReportRuntimePage = {
      ...page, parameters: [],
      dashboard: { theme:'DEFAULT', tabsEnabled:true, tabs:[], rotateSeconds:10, refreshSeconds:30 },
      components: [...page.components, { ...page.components[0]!, id:'private', title:'受限图表' }],
    };
    const query = vi.fn(async (id:string) => {
      if (id === 'private') throw {status:403};
      return { rows: [['结果-' + id]], hasMore:false };
    });
    const wrapper = mount(ReportRuntimeView, {props:{page:auto,query,contextKey:'automatic'},global:{stubs}});
    try {
      await flushPromises();
      const tabs = wrapper.findAll('nav[aria-label="报表页签与关联页面"] button[aria-pressed]');
      expect(tabs.map(tab => tab.text())).toEqual(['one','two']);
      expect(wrapper.text()).toContain('结果-one');
      expect(wrapper.text()).not.toContain('结果-two');
      expect(wrapper.find('.report-access-mask').exists()).toBe(false);
      await tabs[1]!.trigger('click');
      expect(wrapper.text()).toContain('结果-two');
      expect(wrapper.text()).not.toContain('结果-one');
    } finally { wrapper.unmount(); }
  });

  it('查询收到权限拒绝后显示整图门板并移除图表操作入口',async()=>{
    const restricted:ReportRuntimePage={...page,parameters:[],components:[{...page.components[0]!,parameterKeys:[]}]};
    const query=vi.fn(async()=>{throw {status:403};});
    const wrapper=mount(ReportRuntimeView,{props:{page:restricted,query,contextKey:'revoked'},global:{stubs}});await flushPromises();
    expect(wrapper.get('.report-access-mask').text()).toBe('无权查看');
    expect(wrapper.find('.report-card-header').exists()).toBe(false);expect(query).toHaveBeenCalledTimes(1);wrapper.unmount();
  });
  it('只在缺少必要字段的图表中展示权限提示', async () => {
    const restricted: ReportRuntimePage = { ...page, parameters: [], components: [
      { ...page.components[0]!, type: 'LINE', outputRestricted: true, parameterKeys: [] },
      { ...page.components[1]!, parameterKeys: [] },
    ] };
    const query = vi.fn(async () => ({ rows: [['正常数据']], hasMore: false }));
    const wrapper = mount(ReportRuntimeView, { props: { page: restricted, query, contextKey: 'user' }, global: { stubs } });
    await flushPromises();
    expect(wrapper.text()).toContain('无权查看');
    expect(wrapper.findAll('.report-access-mask')).toHaveLength(1);
    expect(wrapper.text()).toContain('正常数据');
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith('two', {});
    wrapper.unmount();
  });
  it('时间粒度以选项表达当前值并保留无障碍名称', () => {
    const configured: ReportRuntimePage = { ...page, parameters: [{ key: 'grain', title: '统计周期', type: 'TIME_GRAIN',
      required: true, requiredForAll: true, choices: [{ value: 'DAY', label: '按日' }] }],
    filterLayout: { label: 'PLACEHOLDER', direction: 'HORIZONTAL' } };
    const wrapper = mount(ReportRuntimeView, { props: { page: configured, query: async () => ({ rows: [], hasMore: false }), contextKey: 'user' }, global: { stubs } });
    expect(wrapper.get('.report-parameters label').text()).not.toContain('统计周期 *');
    expect(wrapper.find('[aria-label="统计周期"]').exists()).toBe(true);
    wrapper.unmount();
  });
  it('饼图切换指标仅刷新当前图表并按选择展示列', async () => {
    const format = { kind: 'PLAIN' as const };
    const interactive: ReportRuntimePage = { ...page, parameters: [], components: [
      { ...page.components[0]!, type: 'PIE', parameterKeys: [], columns: ['分类', '收入'], chartSelection: {
        multiDimension: false, dimensions: [{ id: 'group', title: '分类', format }],
        metrics: [{ id: 'income', title: '收入', format }, { id: 'cost', title: '成本', format }],
        defaultDimensions: ['group'], defaultMetrics: ['income'],
      } }, { ...page.components[1]!, parameterKeys: [] },
    ] };
    const query = vi.fn(async () => ({ rows: [['甲', 12]], hasMore: false }));
    const wrapper = mount(ReportRuntimeView, { props: { page: interactive, query, contextKey: 'interactive' }, global: { stubs } });
    await flushPromises(); query.mockClear();
    await wrapper.get('select[aria-label="选择指标"]').setValue('cost');
    await flushPromises();
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith('one', {}, { dimensions: ['group'], metrics: ['cost'] });
    wrapper.unmount();
  });
  it('排行排序指标不能移除并立即提示', async () => {
    const format = { kind: 'PLAIN' as const };
    const interactive: ReportRuntimePage = { ...page, parameters: [], components: [
      { ...page.components[0]!, type: 'PIE', parameterKeys: [], columns: ['分类', '收入'], chartSelection: {
        multiDimension: false, dimensions: [{ id: 'group', title: '分类', format }],
        metrics: [{ id: 'income', title: '收入', format }, { id: 'cost', title: '成本', format }],
        defaultDimensions: ['group'], defaultMetrics: ['income'], requiredFields: ['income'],
      } },
    ] };
    const query = vi.fn(async () => ({ rows: [['甲', 12]], hasMore: false }));
    const warning = vi.spyOn(message, 'warning').mockImplementation(() => undefined as never);
    const wrapper = mount(ReportRuntimeView, { props: { page: interactive, query, contextKey: 'ranking' }, global: { stubs } });
    await flushPromises(); query.mockClear();
    await wrapper.get('select[aria-label="选择指标"]').setValue('cost');
    await flushPromises();
    expect(query).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalledWith('排行排序字段必须保留');
    expect(wrapper.text()).toContain('排行排序字段必须保留');
    expect((wrapper.get('select[aria-label="选择指标"]').element as HTMLSelectElement).value).toBe('income');
    wrapper.unmount(); warning.mockRestore();
  });
  it('旧版滚动和换行配置均展示全部公共筛选', async () => {
    const wrapper = mount(ReportRuntimeView, { props: { page, query: async () => ({ rows: [], hasMore: false }), contextKey: 'user' }, global: { stubs } });
    expect(wrapper.get('.report-parameters').classes()).not.toContain('is-scroll');
    await wrapper.setProps({ page: { ...page, filterLayout: { label: 'TITLE', direction: 'VERTICAL', flow: 'SCROLL' } } });
    expect(wrapper.get('.report-parameters').classes()).not.toContain('is-scroll');
    await wrapper.setProps({ page: { ...page, filterLayout: { label: 'TITLE', direction: 'VERTICAL', flow: 'WRAP' } } });
    expect(wrapper.get('.report-parameters').classes()).not.toContain('is-scroll');
    wrapper.unmount();
  });
  it('页面筛选条件使用服务端默认值并允许修改和清除', async () => {
    const defaults: ReportRuntimePage = { ...page, parameters: [{ key: 'user', title: '用户', type: 'TEXT',
      required: false, requiredForAll: false, defaultValue: 'actor-1' }] };
    const query = vi.fn(async () => ({ rows: [], hasMore: false }));
    const wrapper = mount(ReportRuntimeView, { props: { page: defaults, query, contextKey: 'user' }, global: { stubs } });
    await flushPromises();
    expect(query).toHaveBeenCalledWith('one', { user: 'actor-1' });
    const input = wrapper.get('input[aria-label="用户"]');
    vi.useFakeTimers();
    query.mockClear();
    await input.setValue('actor');
    await input.setValue('actor-2');
    await vi.advanceTimersByTimeAsync(499);
    expect(query).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await flushPromises();
    expect(query).toHaveBeenLastCalledWith('two', { user: 'actor-2' });
    await input.setValue('');
    await vi.advanceTimersByTimeAsync(500);
    vi.useRealTimers();
    await flushPromises();
    expect(query).toHaveBeenLastCalledWith('two', {});
    wrapper.unmount();
  });
  it('图表与布局使用全局间距并允许单独覆盖', async () => {
    const styled: ReportRuntimePage = { ...page, parameters: [],
      styleDefaults: { layout: { padding: { top: 2, right: 3, bottom: 4, left: 5 }, radius: 6 }, chart: { radius: 10 } },
      layoutRows: [{ id: 'row1', type: 'HORIZONTAL', children: [{ type: 'CHART', componentId: 'one' }, { type: 'CHART', componentId: 'two' }] }],
      components: page.components.map((item, index) => index ? { ...item, spacing: { radius: 2 } } : item),
    };
    const wrapper = mount(ReportRuntimeView, { props: { page: styled, query: async () => ({ rows: [], hasMore: false }), contextKey: 'user' }, global: { stubs } });
    await flushPromises();
    expect(wrapper.get('.report-layout-group').attributes('style')).toContain('padding: 0.125rem 0.1875rem 0.25rem 0.3125rem');
    const cards = wrapper.findAll('.report-card');
    expect(cards[0]?.attributes('style')).toContain('border-radius: 0.625rem');
    expect(cards[1]?.attributes('style')).toContain('border-radius: 0.125rem');
    wrapper.unmount();
  });
  it('嵌套布局的指定高度只约束对应图表，自适应图表不设置固定高度', async () => {
    const nested: ReportRuntimePage = { ...page, parameters: [],
      components: [{ ...page.components[0]!, heightMode: 'REM', heightRem: 12.25, position: { x: 0, y: 0, width: 6, height: 4 } },
        { ...page.components[1]!, heightMode: 'AUTO' }],
      layoutRows: [{ id: 'row1', type: 'HORIZONTAL', children: [
        { type: 'CHART', componentId: 'one' }, { type: 'CHART', componentId: 'two' },
      ] }] };
    const wrapper = mount(ReportRuntimeView, { props: { page: nested, contextKey: 'user',
      query: async () => ({ rows: [], hasMore: false }) }, global: { stubs } });
    await flushPromises();
    const cards = wrapper.findAll('.report-card');
    expect(cards[0]!.attributes('style')).toContain('height: 12.25rem');
    expect(cards[1]!.attributes('style')).not.toContain('height: 12.25rem');
    expect(cards[1]!.classes()).toContain('report-card-auto');
    wrapper.unmount();
  });
  it('旧网格按行收缩，复杂坐标和固定高度保留原定位', async () => {
    const rows: ReportRuntimePage = { ...page, parameters: [], components: [
      { ...page.components[1]!, position: { x: 6, y: 0, width: 6, height: 4 } },
      { ...page.components[0]!, position: { x: 0, y: 0, width: 6, height: 4 } },
      { ...page.components[0]!, id: 'three', position: { x: 0, y: 8, width: 12, height: 4 } },
    ] };
    const wrapper = mount(ReportRuntimeView, { props: { page: rows, contextKey: 'user',
      query: async () => ({ rows: [], hasMore: false }) }, global: { stubs } });
    await flushPromises();
    expect(wrapper.findAll('.report-legacy-row')).toHaveLength(2);
    expect(wrapper.findAll('.report-legacy-row')[0]!.text()).toMatch(/one[\s\S]*two/);
    await wrapper.setProps({ page: { ...rows, components: rows.components.map((item) => item.id === 'three'
      ? { ...item, position: { ...item.position, y: 2 } } : item) } });
    expect(wrapper.find('.report-legacy-rows').exists()).toBe(false);
    expect(wrapper.findAll('.report-card')[0]!.classes()).toContain('report-card-auto');
    await wrapper.setProps({ page: { ...rows, components: rows.components.map((item) => item.id === 'three'
      ? { ...item, heightMode: 'REM' as const, heightRem: 12.25 } : item) } });
    expect(wrapper.find('.report-legacy-rows').exists()).toBe(false);
    expect(wrapper.findAll('.report-card')[2]!.attributes('style')).toContain('height: 12.25rem');
    wrapper.unmount();
  });
  it('图表必填的私有筛选缺失时仅禁用该图表导出', async () => {
    const localPage: ReportRuntimePage = { ...page, parameters: [], components: [
      { ...page.components[0]!, parameterKeys: [], localParameters: [{ key: 'local', type: 'TEXT', required: true, requiredForAll: false }] },
      { ...page.components[1]!, parameterKeys: [], localParameters: [] },
    ] };
    const wrapper = mount(ReportRuntimeView, { props: { page: localPage, contextKey: 'user',
      query: async () => ({ rows: [], hasMore: false }), exportComponent: vi.fn() }, global: { stubs } });
    await flushPromises();
    expect(wrapper.get('button[aria-label="导出one"]').attributes('disabled')).toBeDefined();
    expect(wrapper.get('button[aria-label="导出two"]').attributes('disabled')).toBeUndefined();
    wrapper.unmount();
  });
  it('按已发布的横向与纵向容器展示图表，仍使用各自的数据', async () => {
    const nested: ReportRuntimePage = { ...page, parameters: [], layoutRows: [{ id: 'row1', type: 'HORIZONTAL', children: [
      { type: 'CHART', componentId: 'one', weight: 2 },
      { id: 'group1', type: 'VERTICAL', children: [{ type: 'CHART', componentId: 'two' }] },
    ] }] };
    const wrapper = mount(ReportRuntimeView, { props: { page: nested, query: async (id: string) => ({ rows: [[id]], hasMore: false }), contextKey: 'test' }, global: { stubs } });
    await flushPromises();
    expect(wrapper.find('.report-layout-tree .is-horizontal .is-vertical').exists()).toBe(true);
    expect(wrapper.findAll('.report-layout-leaf')).toHaveLength(2);
    expect(wrapper.text()).toContain('one');
    expect(wrapper.text()).toContain('two');
    wrapper.unmount();
  });
  it('图表数据默认隐藏，可通过标题图标展开和收起；直接显示数据表配置仍生效', async () => {
    const chartPage: ReportRuntimePage = { ...page, parameters: [], components: [
      { ...page.components[0]!, type: 'BAR', showTable: false },
      { ...page.components[1]!, type: 'BAR', showTable: true },
    ] };
    const wrapper = mount(ReportRuntimeView, { props: { page: chartPage, query: async () => ({ rows: [['测试数据']], hasMore: false }), contextKey: 'test' }, global: { stubs: { ...stubs, ReportChart: true } } });
    await flushPromises();
    expect(wrapper.findAll('.report-data-details')).toHaveLength(1);
    expect(wrapper.text().match(/测试数据/g)).toHaveLength(1);
    expect(wrapper.get('[aria-label="收起two数据"]').attributes('aria-expanded')).toBe('true');
    const button = wrapper.get('[aria-label="查看one数据"]');
    expect(button.attributes('aria-expanded')).toBe('false');
    await button.trigger('click');
    expect(wrapper.text().match(/测试数据/g)).toHaveLength(2);
    expect(wrapper.get('[aria-label="收起one数据"]').attributes('aria-expanded')).toBe('true');
    await wrapper.get('[aria-label="收起one数据"]').trigger('click');
    expect(wrapper.findAll('.report-data-details')).toHaveLength(1);
    await wrapper.get('[aria-label="收起two数据"]').trigger('click');
    expect(wrapper.find('.report-data-details').exists()).toBe(false);
    wrapper.unmount();
  });
  it('标题后维度标签全选，切换独立刷新并按原顺序恢复，最后一项不能取消', async () => {
    const format = {kind:'PLAIN' as const};
    const config = {fixedDisplay:true,multiDimension:true,allowMetricSelection:false,
      dimensions:[{id:'day',title:'创建时间',format},{id:'region',title:'访问地区',format}],
      metrics:[{id:'count',title:'访问量',format}],defaultDimensions:['day','region'],defaultMetrics:['count']};
    const model:ReportRuntimePage={...page,parameters:[],components:[{
      ...page.components[0]!,type:'LINE',parameterKeys:[],chartSelection:config,
    },{...page.components[1]!,parameterKeys:[]}]};
    const original=JSON.stringify(model);
    const query=vi.fn(async()=>({rows:[],hasMore:false}));
    const wrapper=mount(ReportRuntimeView,{props:{page:model,query,contextKey:'pills'},global:{stubs}});
    try {
      await flushPromises();query.mockClear();
      const pills=()=>wrapper.findAll('.report-card-header [role="group"][aria-label="统计维度"] [role="checkbox"]');
      expect(pills().map(p=>p.text())).toEqual(['创建时间','访问地区']);
      expect(pills().map(p=>p.attributes('aria-checked'))).toEqual(['true','true']);
      expect(wrapper.find('.report-card-header [aria-label="统计维度"] input').exists()).toBe(false);
      const toggle=async(i:number)=>{await pills()[i]!.trigger('click');await flushPromises();};
      await toggle(1);
      expect(query).toHaveBeenLastCalledWith(model.components[0]!.id,{}, {dimensions:['day'],metrics:['count']});
      expect(pills()[0]!.attributes('aria-disabled')).toBe('true');
      await toggle(0);expect(query).toHaveBeenCalledTimes(1);
      await toggle(1);await toggle(0);
      expect(query).toHaveBeenLastCalledWith(model.components[0]!.id,{}, {dimensions:['region'],metrics:['count']});
      await toggle(0);
      expect(query).toHaveBeenLastCalledWith(model.components[0]!.id,{}, {dimensions:['day','region'],metrics:['count']});
      expect(query).toHaveBeenCalledTimes(4);
      expect(JSON.stringify(model)).toBe(original);
    } finally {wrapper.unmount();}
  });
  it('多分类数据点只筛选用户点击的一项，清除后不改变字段顺序', async () => {
    const format = {kind:'PLAIN' as const};
    const fields = ['day','region','count'];
    const chartPage: ReportRuntimePage = {...page,parameters:[],components:[{
      ...page.components[0]!,type:'LINE',columns:['日期','地区','数量'],showTable:false,outputFieldIds:fields,
      chartSelection:{multiDimension:true,fixedDisplay:true,allowMetricSelection:false,filterableDimensions:['day','region'],
        dimensions:[{id:'day',title:'日期',format},{id:'region',title:'地区',format}],
        metrics:[{id:'count',title:'数量',format}],defaultDimensions:['day','region'],defaultMetrics:['count']},
    }]};
    const query=vi.fn(async()=>({rows:[['周一','广东','12']],hasMore:false,outputFieldIds:fields}));
    const wrapper=mount(ReportRuntimeView,{props:{page:chartPage,contextKey:'click',query},
      global:{stubs:{...stubs,ReportChart:{props:['rows'],emits:['pick'],template:`<button data-point @click="$emit('pick',rows[0])">测试数据点</button>`}}}});
    try {
      await flushPromises();
      await wrapper.get('[data-point]').trigger('click');
      expect(query).toHaveBeenCalledTimes(1);
      await wrapper.findAll('button').find(item=>item.text().includes('地区 · 广东'))!.trigger('click');
      await flushPromises();
      const base={dimensions:['day','region'],metrics:['count']};
      expect(query).toHaveBeenLastCalledWith(chartPage.components[0]!.id,{}, {...base,filterField:'region',filterValue:'广东'});
      await wrapper.findAll('button').find(item=>item.text()==='清除筛选')!.trigger('click');
      await flushPromises();
      expect(query).toHaveBeenLastCalledWith(chartPage.components[0]!.id,{},base);
    } finally { wrapper.unmount(); }
  });
  it('可见的多维组合重复时自动展示各组数据，切换到唯一组合后恢复图表', async () => {
    const format = { kind: 'PLAIN' as const };
    const chartPage: ReportRuntimePage = { ...page, parameters: [], components: [{
      ...page.components[0]!, type: 'BAR', columns: ['组织类型', '状态', '数量'], showTable: false,
      chartSelection: { multiDimension: true,
        dimensions: [{ id: 'type', title: '组织类型', format }, { id: 'state', title: '状态', format }],
        metrics: [{ id: 'count', title: '数量', format }], defaultDimensions: ['type', 'state'], defaultMetrics: ['count'] },
    }] };
    const wrapper = mount(ReportRuntimeView, { props: { page: chartPage, contextKey: 'first',
      query: async () => ({ rows: [['公司', '正常', '2'], ['公司', '正常', '1']], hasMore: false }) },
      global: { stubs: { ...stubs, ReportChart: { template: '<div data-plotted />' } } } });
    await flushPromises();
    expect(wrapper.text()).toContain('当前维度组合有重复');
    expect(wrapper.find('[data-plotted]').exists()).toBe(false);
    expect(wrapper.get('.report-data-details').text().match(/公司/g)).toHaveLength(2);
    await wrapper.setProps({ contextKey: 'second',
      query: async () => ({ rows: [['公司', '正常', '2'], ['公司', '冻结', '1']], hasMore: false }) });
    await flushPromises();
    expect(wrapper.find('[data-plotted]').exists()).toBe(true);
    expect(wrapper.find('.report-data-details').exists()).toBe(false);
    wrapper.unmount();
  });

  it('无筛选条件时隐藏空筛选栏，仍保留其他操作', async () => {
    const wrapper = mount(ReportRuntimeView, { props: { page: { ...page, parameters: [] }, query: async () => ({ rows: [], hasMore: false }), contextKey: 'test' }, slots: { actions: '<button>复制报表</button>' }, global: { stubs } });
    await flushPromises();
    expect(wrapper.find('.report-parameters').exists()).toBe(false);
    expect(wrapper.text()).toContain('复制报表');
    expect(wrapper.text()).not.toContain('刷新');
    wrapper.unmount();
  });
  it('页面和图表分别显示配置的渐变背景', async () => {
    const gradientPage: ReportRuntimePage = { ...page, parameters: [],
      background: { gradient: { from: '#112233', to: '#ddeeff', direction: 'VERTICAL' } },
      components: [{ ...page.components[0]!, background: { gradient: { from: '#223344', to: '#aabbcc', direction: 'HORIZONTAL' } } }] };
    const wrapper = mount(ReportRuntimeView, { props: { page: gradientPage, query: async () => ({ rows: [], hasMore: false }), contextKey: 'test' }, global: { stubs } });
    await flushPromises();
    expect(wrapper.get('.report-runtime').attributes('style')).toContain('linear-gradient(180deg');
    expect(wrapper.get('.report-card').attributes('style')).toContain('linear-gradient(90deg');
    wrapper.unmount();
  });
  it('首次恢复声明的共享条件，身份变化时不复用旧条件', async () => {
    const query = vi.fn<ReportRuntimeQuery>(async () => ({ rows: [], hasMore: false }));
    const wrapper = mount(ReportRuntimeView, { props: { page, query, contextKey: 'old',
      initialContextKey: 'old', initialParameters: { org: 'north', start: '2026-01-01', tenantId: 'forged' } }, global: { stubs } });
    await flushPromises();
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0]?.[1]).toEqual({ org: 'north', start: '2026-01-01' });
    expect(wrapper.vm.getParameters()).toEqual({ org: 'north', start: '2026-01-01' });
    await wrapper.setProps({ contextKey: 'new' });
    await flushPromises();
    expect(wrapper.vm.getParameters()).toEqual({});
    expect(query).toHaveBeenCalledTimes(2);
    wrapper.unmount();
    const remounted = mount(ReportRuntimeView, { props: { page, query, contextKey: 'new', initialContextKey: 'old',
      initialParameters: { org: 'north' } }, global: { stubs } });
    await flushPromises();
    expect(remounted.vm.getParameters()).toEqual({});
    expect(query).toHaveBeenCalledTimes(2);
    remounted.unmount();
  });
  it('共享组织下日期表格查询和导出均不提交另一张表的无效金额', async () => {
    excel.build.mockClear(); excel.download.mockClear();
    const mixed: ReportRuntimePage = { ...page,
      parameters: [...page.parameters, { key: 'amount', type: 'NUMBER', required: false, requiredForAll: false }],
      components: [
        { ...page.components[0]!, parameterKeys: ['start'], localParameters: [
          { key: 'mode', type: 'TEXT', required: false, requiredForAll: false, defaultValue: 'active' }] },
        { ...page.components[1]!, parameterKeys: ['amount'] },
      ],
    };
    const query = vi.fn(async (_id: string, values: Readonly<Record<string, string>>) => {
      if (values.amount === '1e9999') throw new Error('金额超出范围');
      return { rows: [['日期结果']], hasMore: false };
    });
    const exportComponent = vi.fn(async () => ({ title: '报表', columns: ['名称'],
      formats: [{ kind: 'PLAIN' as const }], rows: [['日期结果']] }));
    const wrapper = mount(ReportRuntimeView, { props: { page: mixed, query, exportComponent,
      contextKey: 'user', initialContextKey: 'user', initialParameters: { org: 'org1', start: '2026-12-01', amount: '1e9999' } },
      global: { stubs } });
    await flushPromises();
    const expected = { org: 'org1', start: '2026-12-01', mode: 'active' };
    expect(query).toHaveBeenCalledWith('one', expected);
    expect(query).toHaveBeenCalledWith('two', { org: 'org1', amount: '1e9999' });
    expect(wrapper.text()).toContain('日期结果');
    await wrapper.findAll('button').find((button) => button.attributes('aria-label')?.startsWith('导出') && button.classes().includes('report-icon-button'))!.trigger('click');
    await wrapper.get('[data-export-confirm]').trigger('click');
    await flushPromises();
    expect(exportComponent).toHaveBeenCalledWith('one', expected);
    expect(excel.download).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
  it('图表私有日期范围只发送给所属表格，导出沿用同一对边界', async () => {
    const scoped: ReportRuntimePage = { ...page, parameters: [], components: [
      { ...page.components[0]!, parameterKeys: [], localParameters: [
        { key: 'dates', type: 'DATE_RANGE', required: true, requiredForAll: false }] },
      { ...page.components[1]!, parameterKeys: [] },
    ] };
    const query = vi.fn(async () => ({ rows: [['数据']], hasMore: false }));
    const exportComponent = vi.fn(async () => ({ title: '报表', columns: ['名称'],
      formats: [{ kind: 'PLAIN' as const }], rows: [['数据']] }));
    const wrapper = mount(ReportRuntimeView, { props: { page: scoped, query, exportComponent, contextKey: 'user' }, global: { stubs } });
    await flushPromises();
    expect(query.mock.calls).toEqual([['two', {}]]);
    await wrapper.get('[data-range]').trigger('click');
    await flushPromises();
    const expected = { dates: '2026-01-01/2026-01-31' };
    expect(query.mock.calls).toEqual([['two', {}], ['one', expected]]);
    await wrapper.findAll('button').find((button) => button.attributes('aria-label')?.startsWith('导出') && button.classes().includes('report-icon-button'))!.trigger('click');
    await wrapper.get('[data-export-confirm]').trigger('click');
    await flushPromises();
    expect(exportComponent).toHaveBeenCalledWith('one', expected);
    wrapper.unmount();
  });
  it('导出时重新查询并支持选择及调整字段顺序', async () => {
    excel.build.mockClear(); excel.download.mockClear();
    const exportPage: ReportRuntimePage = { ...page, parameters: [], components: [{ ...page.components[0]!, columns: ['名称', '金额'] }] };
    const exportComponent = vi.fn(async () => ({ title: '报表', columns: ['名称', '金额'],
      formats: [{ kind: 'PLAIN' as const }, { kind: 'MONEY' as const }], rows: [['=1+1', '120000123']] }));
    const wrapper = mount(ReportRuntimeView, { props: { page: exportPage, query: async () => ({ rows: [['x', '1']], hasMore: false }),
      exportComponent, contextKey: 'user' }, global: { stubs } });
    await flushPromises();
    await wrapper.findAll('button').find((button) => button.attributes('aria-label')?.startsWith('导出') && button.classes().includes('report-icon-button'))!.trigger('click');
    await wrapper.get('[aria-label="上移金额"]').trigger('click');
    await wrapper.get('[data-export-confirm]').trigger('click');
    await flushPromises();
    expect(exportComponent).toHaveBeenCalledWith('one', {});
    const options = excel.build.mock.calls[0]![0] as any;
    expect(options.fields.map((field: any) => field.label)).toEqual(['金额', '名称']);
    expect(options.formatCellValue(options.fields[0], options.records[0])).toBe('1,2000,0123元');
    expect(options.formatCellValue(options.fields[1], options.records[0])).toBe('=1+1');
    expect(excel.download).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
  it('导出期间字段授权变化时不生成错位文件', async () => {
    excel.build.mockClear();
    const exportPage: ReportRuntimePage = { ...page, parameters: [], components: [
      { ...page.components[0]!, columns: ['名称'], outputFieldIds: ['field-0'] },
    ] };
    const error = vi.spyOn(message, 'error').mockImplementation(() => undefined as any);
    const wrapper = mount(ReportRuntimeView, { props: { page: exportPage, contextKey: 'user',
      query: async () => ({ rows: [['旧值']], hasMore: false, outputFieldIds: ['field-0'] }),
      exportComponent: async () => ({ title: '报表', columns: ['名称'], formats: [], rows: [['新值']], outputFieldIds: ['field-1'] }),
    }, global: { stubs } });
    await flushPromises();
    await wrapper.findAll('button').find((button) => button.attributes('aria-label')?.startsWith('导出') && button.classes().includes('report-icon-button'))!.trigger('click');
    await wrapper.get('[data-export-confirm]').trigger('click');
    await flushPromises();
    expect(excel.build).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith('报表已更新，请重新打开报表后再导出');
    error.mockRestore();
    wrapper.unmount();
  });
  it('隐藏数值显示为缺失值且导出不会变成零', async () => {
    excel.build.mockClear(); excel.download.mockClear();
    const exportPage: ReportRuntimePage = { ...page, parameters: [], components: [{
      ...page.components[0]!, columns: ['金额'], formats: [{ kind: 'MONEY' }],
    }] };
    const exportComponent = vi.fn(async () => ({ title: '报表', columns: ['金额'],
      formats: [{ kind: 'MONEY' as const }], rows: [[null]] }));
    const wrapper = mount(ReportRuntimeView, { props: { page: exportPage,
      query: async () => ({ rows: [[null]], hasMore: false }), exportComponent, contextKey: 'user' }, global: { stubs } });
    await flushPromises();
    expect(wrapper.text()).toContain('—');
    await wrapper.findAll('button').find((button) => button.attributes('aria-label')?.startsWith('导出') && button.classes().includes('report-icon-button'))!.trigger('click');
    await wrapper.get('[data-export-confirm]').trigger('click');
    await flushPromises();
    const options = excel.build.mock.calls[0]![0] as any;
    expect(options.formatCellValue(options.fields[0], options.records[0])).toBe('—');
    expect(excel.download).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
  it('当前导出失败显示安全提示，不暴露内部异常文本', async () => {
    const errorMessage = vi.spyOn(message, 'error').mockImplementation(() => undefined as never);
    const exportPage: ReportRuntimePage = { ...page, parameters: [], components: [page.components[0]!] };
    const wrapper = mount(ReportRuntimeView, { props: { page: exportPage, contextKey: 'user',
      query: async () => ({ rows: [['数据']], hasMore: false }),
      exportComponent: async () => { throw new Error('内部堆栈和敏感路径'); } }, global: { stubs } });
    await flushPromises();
    await wrapper.findAll('button').find((button) => button.attributes('aria-label')?.startsWith('导出') && button.classes().includes('report-icon-button'))!.trigger('click');
    await wrapper.get('[data-export-confirm]').trigger('click'); await flushPromises();
    expect(errorMessage).toHaveBeenCalledWith('发生服务器异常');
    wrapper.unmount(); errorMessage.mockRestore();
  });
  it('导出结果来自另一设计快照时不下载', async () => {
    excel.download.mockClear();
    const exportPage: ReportRuntimePage = { ...page, snapshotId: 'old', parameters: [], components: [page.components[0]!] };
    const wrapper = mount(ReportRuntimeView, { props: { page: exportPage, contextKey: 'user',
      query: async () => ({ rows: [['数据']], hasMore: false, snapshotId: 'old' }),
      exportComponent: async () => ({ title: '报表', columns: ['名称'], formats: [{ kind: 'PLAIN' as const }], rows: [['新数据']], snapshotId: 'new' }) }, global: { stubs } });
    await flushPromises();
    await wrapper.findAll('button').find((button) => button.attributes('aria-label')?.startsWith('导出') && button.classes().includes('report-icon-button'))!.trigger('click');
    await wrapper.get('[data-export-confirm]').trigger('click');
    await flushPromises();
    expect(excel.download).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('组件版本变化时提示重新打开报表', async () => {
    const versioned: ReportRuntimePage = { ...page, snapshotId: '7', parameters: [], components: [page.components[0]!] };
    const wrapper = mount(ReportRuntimeView, { props: { page: versioned, contextKey: 'user',
      query: async () => ({ rows: [['新版本数据']], hasMore: false, snapshotId: '8' }) }, global: { stubs } });
    await flushPromises();
    expect(wrapper.text()).toContain('报表已更新，请重新打开报表');
    expect(wrapper.text()).not.toContain('新版本数据');
    wrapper.unmount();
  });
  it.each([true, false])('外部查询未结束时导出排队，取消后不发请求，取消=%s', async (cancel) => {
    excel.download.mockClear();
    const exportPage: ReportRuntimePage = { ...page, parameters: [], components: [
      { ...page.components[0]!, serialQuery: true }, { ...page.components[1]!, serialQuery: true },
    ] };
    let release!: () => void;
    const hold = new Promise<void>((resolve) => { release = resolve; });
    const order: string[] = [];
    const query = async (id: string) => {
      order.push(id);
      if (id === 'two') await hold;
      return { rows: [['数据']], hasMore: false };
    };
    const exportComponent = vi.fn(async () => {
      order.push('export');
      return { title: '报表', columns: ['名称'], formats: [{ kind: 'PLAIN' as const }], rows: [['数据']] };
    });
    const wrapper = mount(ReportRuntimeView, { props: { page: exportPage, contextKey: 'user', query, exportComponent }, global: { stubs } });
    await flushPromises();
    await wrapper.findAll('button').find((button) => button.attributes('aria-label')?.startsWith('导出') && button.classes().includes('report-icon-button'))!.trigger('click');
    await wrapper.get('[data-export-confirm]').trigger('click');
    await flushPromises();
    expect(order).toEqual(['one', 'two']);
    if (cancel) await wrapper.get('[data-export-cancel]').trigger('click');
    release(); await flushPromises();
    expect(exportComponent).toHaveBeenCalledTimes(cancel ? 0 : 1);
    expect(excel.download).toHaveBeenCalledTimes(cancel ? 0 : 1);
    wrapper.unmount();
  });
  it.each(['用户', '预览目标租户'])('切换%s后不下载旧导出请求的结果', async (scope) => {
    excel.download.mockClear();
    let finish!: (value: { title: string; columns: string[]; formats: Array<{ kind: 'PLAIN' }>; rows: unknown[][] }) => void;
    const pending = new Promise<Parameters<typeof finish>[0]>((resolve) => { finish = resolve; });
    const exportPage: ReportRuntimePage = { ...page, parameters: [], components: [page.components[0]!] };
    const wrapper = mount(ReportRuntimeView, { props: { page: exportPage, query: async () => ({ rows: [['x']], hasMore: false }),
      exportComponent: () => pending, contextKey: 'old-user', targetTenantId: 'A' }, global: { stubs } });
    await flushPromises();
    await wrapper.findAll('button').find((button) => button.attributes('aria-label')?.startsWith('导出') && button.classes().includes('report-icon-button'))!.trigger('click');
    await wrapper.get('[data-export-confirm]').trigger('click');
    await wrapper.setProps(scope === '用户' ? { contextKey: 'new-user' } : { targetTenantId: 'B' });
    finish({ title: '报表', columns: ['名称'], formats: [{ kind: 'PLAIN' }], rows: [['旧数据']] });
    await flushPromises();
    expect(excel.download).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('条件变化后可重新导出，旧请求结束不会解除新请求的忙碌状态', async () => {
    excel.download.mockClear();
    type Result = { title: string; columns: string[]; formats: Array<{ kind: 'PLAIN' }>; rows: unknown[][] };
    const pending: Array<(value: Result) => void> = [];
    const exportComponent = vi.fn(() => new Promise<Result>((resolve) => pending.push(resolve)));
    const exportPage: ReportRuntimePage = { ...page, components: [page.components[0]!] };
    const wrapper = mount(ReportRuntimeView, { props: { page: exportPage, contextKey: 'user', exportComponent,
      query: async () => ({ rows: [['数据']], hasMore: false }) }, global: { stubs } });
    await wrapper.get('[data-org]').trigger('click'); await flushPromises();
    await wrapper.findAll('button').find((button) => button.attributes('aria-label')?.startsWith('导出') && button.classes().includes('report-icon-button'))!.trigger('click');
    await wrapper.get('[data-export-confirm]').trigger('click');
    await wrapper.get('[data-org]').trigger('click'); await flushPromises();
    await wrapper.findAll('button').find((button) => button.attributes('aria-label')?.startsWith('导出') && button.classes().includes('report-icon-button'))!.trigger('click');
    await wrapper.get('[data-export-confirm]').trigger('click');
    expect(exportComponent).toHaveBeenCalledTimes(2);
    pending[0]!({ title: '旧', columns: ['名称'], formats: [{ kind: 'PLAIN' }], rows: [['旧数据']] });
    await flushPromises();
    await wrapper.get('[data-export-confirm]').trigger('click');
    expect(exportComponent).toHaveBeenCalledTimes(2);
    expect(excel.download).not.toHaveBeenCalled();
    pending[1]!({ title: '新', columns: ['名称'], formats: [{ kind: 'PLAIN' }], rows: [['新数据']] });
    await flushPromises();
    expect(excel.download).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
  it('取消进行中的导出后不下载旧结果且可以重新导出', async () => {
    excel.download.mockClear();
    type Result = { title: string; columns: string[]; formats: Array<{ kind: 'PLAIN' }>; rows: unknown[][] };
    const pending: Array<(value: Result) => void> = [];
    const exportComponent = vi.fn(() => new Promise<Result>((resolve) => pending.push(resolve)));
    const exportPage: ReportRuntimePage = { ...page, parameters: [], components: [page.components[0]!] };
    const wrapper = mount(ReportRuntimeView, { props: { page: exportPage, contextKey: 'user', exportComponent,
      query: async () => ({ rows: [['数据']], hasMore: false }) }, global: { stubs } });
    await flushPromises();
    await wrapper.findAll('button').find((button) => button.attributes('aria-label')?.startsWith('导出') && button.classes().includes('report-icon-button'))!.trigger('click');
    await wrapper.get('[data-export-confirm]').trigger('click');
    await wrapper.get('[data-export-cancel]').trigger('click');
    expect(wrapper.find('[data-export-confirm]').exists()).toBe(false);
    await wrapper.findAll('button').find((button) => button.attributes('aria-label')?.startsWith('导出') && button.classes().includes('report-icon-button'))!.trigger('click');
    await wrapper.get('[data-export-confirm]').trigger('click');
    expect(exportComponent).toHaveBeenCalledTimes(2);
    pending[0]!({ title: '旧', columns: ['名称'], formats: [{ kind: 'PLAIN' }], rows: [['旧数据']] });
    await flushPromises();
    await wrapper.get('[data-export-confirm]').trigger('click');
    expect(exportComponent).toHaveBeenCalledTimes(2);
    expect(excel.download).not.toHaveBeenCalled();
    pending[1]!({ title: '新', columns: ['名称'], formats: [{ kind: 'PLAIN' }], rows: [['新数据']] });
    await flushPromises();
    expect(excel.download).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
  it('筛选条件改变后即使恢复原值也不下载旧导出结果', async () => {
    excel.download.mockClear();
    let finish!: (value: { title: string; columns: string[]; formats: Array<{ kind: 'PLAIN' }>; rows: unknown[][] }) => void;
    const pending = new Promise<Parameters<typeof finish>[0]>((resolve) => { finish = resolve; });
    const exportPage: ReportRuntimePage = { ...page, parameters: [{ key: 'state', title: '状态', type: 'ENUM',
      required: false, requiredForAll: false, choices: [{ value: 'A', label: '甲' }, { value: 'B', label: '乙' }] }],
      components: [page.components[0]!] };
    const wrapper = mount(ReportRuntimeView, { props: { page: exportPage, query: async () => ({ rows: [['x']], hasMore: false }),
      exportComponent: () => pending, contextKey: 'user' }, global: { stubs } });
    await flushPromises();
    await wrapper.get('select[aria-label="状态"]').setValue('A');
    await flushPromises();
    await wrapper.findAll('button').find((button) => button.attributes('aria-label')?.startsWith('导出') && button.classes().includes('report-icon-button'))!.trigger('click');
    await wrapper.get('[data-export-confirm]').trigger('click');
    await wrapper.get('select[aria-label="状态"]').setValue('B');
    await wrapper.get('select[aria-label="状态"]').setValue('A');
    finish({ title: '报表', columns: ['名称'], formats: [{ kind: 'PLAIN' }], rows: [['旧数据']] });
    await flushPromises();
    expect(excel.download).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('同一用户重新打开时丢弃旧查询和导出，筛选重置且新页面可继续下载', async () => {
    excel.download.mockClear();
    let finishQuery!: (result: Awaited<ReturnType<ReportRuntimeQuery>>) => void;
    const pendingQuery = new Promise<Awaited<ReturnType<ReportRuntimeQuery>>>((resolve) => { finishQuery = resolve; });
    const previous = { title: '报表', columns: ['名称'], formats: [{ kind: 'PLAIN' as const }], rows: [['旧数据']] };
    let finishExport!: (result: typeof previous) => void;
    const pendingExport = new Promise<typeof previous>((resolve) => { finishExport = resolve; });
    const report: ReportRuntimePage = { ...page, components: [page.components[0]!] };
    const oldQuery = vi.fn(() => pendingQuery);
    const oldExport = vi.fn(() => pendingExport);
    const old = mount(ReportRuntimeView, { props: { page: report, contextKey: 'same-user',
      query: oldQuery, exportComponent: oldExport }, global: { stubs } });
    await old.get('[data-org]').trigger('click');
    await flushPromises();
    await old.get('button.report-icon-button[aria-label^="导出"]').trigger('click');
    await old.get('[data-export-confirm]').trigger('click');
    expect(oldQuery).toHaveBeenCalledTimes(1);
    expect(oldExport).toHaveBeenCalledTimes(1);
    old.unmount();

    const query = vi.fn(async () => ({ rows: [['新数据']], hasMore: false }));
    const current = mount(ReportRuntimeView, { props: { page: report, contextKey: 'same-user', query,
      exportComponent: async () => ({ ...previous, rows: [['新数据']] }) }, global: { stubs } });
    await flushPromises();
    expect(query).not.toHaveBeenCalled();
    await current.get('[data-org]').trigger('click');
    await flushPromises();
    finishQuery({ rows: [['旧数据']], hasMore: false });
    finishExport(previous);
    await flushPromises();
    expect(current.text()).toContain('新数据');
    expect(current.text()).not.toContain('旧数据');
    expect(excel.download).not.toHaveBeenCalled();
    await current.get('button.report-icon-button[aria-label^="导出"]').trigger('click');
    await current.get('[data-export-confirm]').trigger('click');
    await flushPromises();
    expect(excel.download).toHaveBeenCalledTimes(1);
    current.unmount();
  });

  it('手动刷新后不下载之前的导出结果', async () => {
    excel.download.mockClear();
    let finish!: (value: { title: string; columns: string[]; formats: Array<{ kind: 'PLAIN' }>; rows: unknown[][] }) => void;
    const pending = new Promise<Parameters<typeof finish>[0]>((resolve) => { finish = resolve; });
    const exportPage: ReportRuntimePage = { ...page, parameters: [page.parameters[1]!], components: [page.components[0]!] };
    const wrapper = mount(ReportRuntimeView, { props: { page: exportPage, query: async () => ({ rows: [['x']], hasMore: false }),
      exportComponent: () => pending, contextKey: 'user' }, global: { stubs } });
    await flushPromises();
    await wrapper.findAll('button').find((button) => button.attributes('aria-label')?.startsWith('导出') && button.classes().includes('report-icon-button'))!.trigger('click');
    await wrapper.get('[data-export-confirm]').trigger('click');
    await wrapper.get('button.report-icon-button[aria-label^="刷新"]').trigger('click');
    finish({ title: '报表', columns: ['名称'], formats: [{ kind: 'PLAIN' }], rows: [['旧数据']] });
    await flushPromises();
    expect(excel.download).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('窄屏纵向顺序依据网格位置而不是组件创建顺序', async () => {
    const arranged: ReportRuntimePage = { ...page, parameters: [], components: page.components.map((item, index) => ({
      ...item, position: { x: index === 0 ? 6 : 0, y: 0, width: 6, height: 4 },
    })) };
    const wrapper = mount(ReportRuntimeView, { props: { page: arranged, query: async () => ({ rows: [], hasMore: false }), contextKey: 'user' }, global: { stubs } });
    await flushPromises();
    const cards = wrapper.findAll('.report-card');
    expect(cards[0]?.text()).toContain('two');
    expect(cards[1]?.text()).toContain('one');
    wrapper.unmount();
  });
  it('选择时间范围后以同一条件刷新多个报表', async () => {
    const rangePage: ReportRuntimePage = { ...page, parameters: [{ key: 'window', title: '时间范围', type: 'DATE_RANGE',
      required: true, requiredForAll: true }] };
    const query = vi.fn(async (id: string, params: Readonly<Record<string, string>>) => ({ rows: [[`${id}:${params.window}`]], hasMore: false }));
    const wrapper = mount(ReportRuntimeView, { props: { page: rangePage, query, contextKey: 'user' }, global: { stubs } });
    expect(query).not.toHaveBeenCalled();
    await wrapper.get('[data-range]').trigger('click');
    await flushPromises();
    expect(query).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain('one:2026-01-01/2026-01-31');
    expect(wrapper.text()).toContain('two:2026-01-01/2026-01-31');
    wrapper.unmount();
  });
  it('日期时间范围保留时分秒并联动两个报表', async () => {
    const rangePage: ReportRuntimePage = { ...page, parameters: [{ key: 'window', title: '时间范围', type: 'DATETIME_RANGE',
      required: true, requiredForAll: true }] };
    const query = vi.fn(async (id: string, params: Readonly<Record<string, string>>) => ({ rows: [[`${id}:${params.window}`]], hasMore: false }));
    const rangeStub = { props: ['value', 'showTime', 'valueFormat'], emits: ['change'],
      template: '<button data-datetime-range :data-format="valueFormat" :data-show-time="showTime" @click="$emit(\'change\', [\'2026-01-01T08:30:00\', \'2026-01-02T18:45:00\'])">选择时间范围</button>' };
    const wrapper = mount(ReportRuntimeView, { props: { page: rangePage, query, contextKey: 'user' },
      global: { stubs: { ...stubs, ARangePicker: rangeStub } } });
    const picker = wrapper.get('[data-datetime-range]');
    expect(picker.attributes('data-format')).toBe('YYYY-MM-DDTHH:mm:ss');
    expect(picker.attributes('data-show-time')).toBe('true');
    await picker.trigger('click');
    await flushPromises();
    const window = '2026-01-01T08:30:00/2026-01-02T18:45:00';
    expect(query).toHaveBeenCalledWith('one', expect.objectContaining({ window }));
    expect(query).toHaveBeenCalledWith('two', expect.objectContaining({ window }));
    expect(wrapper.text()).toContain(`one:${window}`);
    expect(wrapper.text()).toContain(`two:${window}`);
    wrapper.unmount();
  });
  it('日期时间范围最小宽度为单值两倍并按类型预留栅格列', async () => {
    expect(reportParameterMinimumWidthRem('DATE')).toBe(8.125);
    expect(reportParameterMinimumWidthRem('DATETIME')).toBe(12.125);
    expect(reportParameterMinimumWidthRem('DATE_RANGE')).toBe(
      reportParameterMinimumWidthRem('DATE') * 2,
    );
    expect(reportParameterMinimumWidthRem('DATETIME_RANGE')).toBe(
      reportParameterMinimumWidthRem('DATETIME') * 2,
    );
    const rangePage = (type: 'DATE_RANGE' | 'DATETIME_RANGE'): ReportRuntimePage => ({
      ...page,
      parameters: [{ key: 'window', title: '时间范围', type, required: true, requiredForAll: true }],
    });
    const wrapper = mount(ReportRuntimeView, {
      props: {
        page: rangePage('DATE_RANGE'),
        query: async () => ({ rows: [], hasMore: false }),
        contextKey: 'user',
      },
      global: { stubs },
    });
    expect(wrapper.get('.report-parameters').attributes('style')).toContain(
      '--report-parameter-min-width: 16.25rem',
    );
    expect(wrapper.get('.report-parameters label').classes()).toContain('is-range');
    await wrapper.setProps({ page: rangePage('DATETIME_RANGE') });
    expect(wrapper.get('.report-parameters').attributes('style')).toContain(
      '--report-parameter-min-width: 24.25rem',
    );
    wrapper.unmount();
  });
  it('时间粒度默认按日并可切换按月联动组件', async () => {
    const grainPage: ReportRuntimePage = { ...page, parameters: [{ key: 'period', title: '粒度', type: 'TIME_GRAIN', required: true,
      requiredForAll: true, choices: [{ value: 'DAY', label: '按日' }, { value: 'MONTH', label: '按月' }] }] };
    const query = vi.fn(async (id: string, params: Readonly<Record<string, string>>) => ({ rows: [[`${id}:${params.period}`]], hasMore: false }));
    const wrapper = mount(ReportRuntimeView, { props: { page: grainPage, query, contextKey: 'user' }, global: { stubs } });
    await flushPromises();
    expect(wrapper.text()).toContain('one:DAY');
    await wrapper.get('select[aria-label="粒度"]').setValue('MONTH');
    await flushPromises();
    expect(wrapper.text()).toContain('one:MONTH');
    expect(wrapper.text()).toContain('two:MONTH');
    expect(query).toHaveBeenCalledTimes(4);
    expect(query).toHaveBeenCalledWith('one', expect.objectContaining({ period: 'MONTH' }));
    expect(query).toHaveBeenCalledWith('two', expect.objectContaining({ period: 'MONTH' }));
    await wrapper.get('select[aria-label="粒度"]').setValue('DAY');
    await flushPromises();
    expect(wrapper.text()).toContain('one:DAY');
    expect(wrapper.text()).toContain('two:DAY');
    expect(query).toHaveBeenCalledTimes(6);
    wrapper.unmount();
  });
  it('共享枚举选择会刷新全部组件', async () => {
    const enumPage: ReportRuntimePage = { ...page, parameters: [{ key: 'state', title: '状态', type: 'ENUM', required: true,
      requiredForAll: true, choices: [{ value: 'Issued', label: '已开具' }, { value: 'Draft', label: '草稿' }] }] };
    const query = vi.fn(async (id: string, params: Readonly<Record<string, string>>) => ({ rows: [[`${id}:${params.state}`]], hasMore: false }));
    const wrapper = mount(ReportRuntimeView, { props: { page: enumPage, query, contextKey: 'user' }, global: { stubs } });
    expect(query).not.toHaveBeenCalled();
    await wrapper.get('select[aria-label="状态"]').setValue('Issued');
    await flushPromises();
    expect(query).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain('one:Issued');
    expect(wrapper.text()).toContain('two:Issued');
    wrapper.unmount();
  });
  it('金额指标使用四位分组及中文数量级提示', async () => {
    const metricPage: ReportRuntimePage = {
      title: '金额',
      layout: 'GRID',
      background: {},
      parameters: [],
      components: [
        {
          id: 'metric',
          title: '收入',
          type: 'METRIC',
          columns: ['收入'],
          formats: [{ kind: 'MONEY' }],
          position: { x: 0, y: 0, width: 6, height: 4 },
        },
      ],
    };
    const wrapper = mount(ReportRuntimeView, {
      props: {
        page: metricPage,
        query: async () => ({ rows: [['120000123.45']], hasMore: false }),
        contextKey: 'user-1',
      },
      global: { stubs },
    });
    await flushPromises();
    expect(wrapper.text()).toContain('1,2000,0123.45元');
    expect(wrapper.get('.report-metric [data-hint]').attributes('data-hint')).toBe(
      '1亿2000万0123.45元',
    );
    wrapper.unmount();
  });
  it('表格金额与数量保留精度并显示中文数量级', async () => {
    const tablePage: ReportRuntimePage = { ...page, parameters: [], components: [{
      ...page.components[0]!, columns: ['金额', '数量'], formats: [{ kind: 'MONEY' }, { kind: 'QUANTITY', unit: '笔' }],
    }] };
    const tableStub = defineComponent({
      props: ['columns', 'dataSource'],
      setup(props) {
        return () => h('div', props.dataSource.flatMap((row: Record<string, unknown>) =>
          props.columns.map((column: { dataIndex: string; customRender: (value: { text: unknown }) => unknown }) =>
            column.customRender({ text: row[column.dataIndex] }))));
      },
    });
    const wrapper = mount(ReportRuntimeView, { props: { page: tablePage, contextKey: 'user',
      query: async () => ({ rows: [['9007199254740993.25', '100020003']], hasMore: false }) },
      global: { stubs: { ...stubs, ATable: tableStub } } });
    await flushPromises();
    expect(wrapper.text()).toContain('9007,1992,5474,0993.25元');
    expect(wrapper.text()).toContain('1,0002,0003笔');
    expect(wrapper.findAll('[data-hint]').map((item) => item.attributes('data-hint')))
      .toEqual(expect.arrayContaining(['9007兆1992亿5474万0993.25元', '1亿0002万0003笔']));
    wrapper.unmount();
  });
  it('换租户使用新版本的默认组织，迟到的旧租户结果不再展示', async () => {
    let resolve!: (result: { rows: string[][]; hasMore: boolean }) => void;
    const first = new Promise<Parameters<typeof resolve>[0]>(done => { resolve = done; });
    const report = (id: string) => ({ ...page, parameters: [{ ...page.parameters[0]!, defaultValue: id }],
      components: [page.components[0]!] });
    const query = vi.fn(async (_: string, params: Readonly<Record<string, string>>) =>
      params.org === 'org-A' ? first : { rows: [[params.org]], hasMore: false });
    const wrapper = mount(ReportRuntimeView, {
      props: { page: report('org-A'), contextKey: 'preview', targetTenantId: 'A', query }, global: { stubs },
    });
    try {
      await flushPromises();
      expect(query).toHaveBeenCalledWith('one', { org: 'org-A' });
      await wrapper.setProps({ page: report('org-B'), targetTenantId: 'B' });
      await flushPromises();
      expect(query).toHaveBeenLastCalledWith('one', { org: 'org-B' });
      resolve({ rows: [['旧组织']], hasMore: false }); await flushPromises();
      expect(wrapper.text()).toContain('org-B');
      expect(wrapper.text()).not.toContain('旧组织');
    } finally { wrapper.unmount(); }
  });

  it('整页与图表组织候选使用预览目标租户，换租户后重建选择器并清除旧值', async () => {
    const query = vi.fn(async () => ({ rows: [['已选择']], hasMore: false }));
    const local = { ...page.parameters[0]!, key: 'own', required: false, requiredForAll: false };
    const report = { ...page, components: [{ ...page.components[0]!, localParameters: [local] }] };
    const wrapper = mount(ReportRuntimeView, {
      props: { page: report, query, contextKey: 'review', targetTenantId: 'A' }, global: { stubs },
    });
    const selectors = () => wrapper.findAllComponents({ name: 'UserOrgSelector' });
    const load = (index: number) => selectors()[index]!.props('orgLoadApi') as () => Promise<unknown[]>;
    try {
      byTenant.mockResolvedValue([{ id: 'other', tenantId: 'B', children: [{ id: 'own', tenantId: 'A' }] }, { id: 'missing' }]);
      expect(selectors()).toHaveLength(2);
      for (const index of [0, 1]) {
        expect(selectors()[index]!.props('loadOnInitialValue')).toBe(true);
        expect(await load(index)()).toEqual([{ id: 'own', tenantId: 'A', children: [] }]);
        expect(byTenant).toHaveBeenLastCalledWith('A');
      }
      const old = selectors()[0]!.element;
      await selectors()[0]!.trigger('click'); await flushPromises();
      expect(wrapper.text()).toContain('已选择');
      await wrapper.setProps({ targetTenantId: 'B' });
      expect(selectors()[0]!.element === old).toBe(false);
      expect(wrapper.text()).not.toContain('已选择');
      expect(await load(0)()).toEqual([{ id: 'other', tenantId: 'B', children: [] }]);
      expect(byTenant).toHaveBeenLastCalledWith('B');
      await wrapper.setProps({ targetTenantId: undefined });
      expect(load(0)).toBeUndefined(); expect(load(1)).toBeUndefined();
    } finally { wrapper.unmount(); }
  });

  it('选择组织和时间时刷新多个组件，并在上下文切换时清除结果', async () => {
    const query = vi.fn(
      async (id: string, params: Readonly<Record<string, string>>) => ({
        rows: [[`${id}:${params.org}:${params.start || ''}`]],
        hasMore: false,
      }),
    );
    const wrapper = mount(ReportRuntimeView, {
      props: { page, query, contextKey: 'user-1' },
      global: { stubs },
    });
    expect(wrapper.text()).not.toContain('报表中心');
    expect(wrapper.text()).not.toContain('按条件查看报表');
    expect(wrapper.text()).not.toContain('组织报表');
    expect(query).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('请选择必填条件');
    await wrapper.get('[data-org]').trigger('click');
    await flushPromises();
    expect(query).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain('one:org-1:');
    await wrapper.get('input[type="date"]').setValue('2026-01-01');
    await flushPromises();
    expect(query).toHaveBeenCalledTimes(4);
    expect(wrapper.text()).toContain('two:org-1:2026-01-01');
    await wrapper.setProps({ contextKey: 'user-2' });
    expect(wrapper.text()).not.toContain('org-1');
    expect(wrapper.text()).toContain('请选择必填条件');
  });
});

it('指标卡使用原始数值判断并显示图标、文字和背景',async()=>{
 const {newRule}=await import('../../report-center/report-formats');
 const rule=newRule('field-0','NUMBER');
 rule.icon='⚠';rule.tests=[{op:'LT',values:['0']}];
 const report:ReportRuntimePage={...page,parameters:[],components:[{...page.components[0]!,type:'METRIC',outputFieldIds:['field-0'],formatRules:[rule]}]};
 const wrapper=mount(ReportRuntimeView,{props:{page:report,contextKey:'format',query:async()=>({rows:[['-10']],hasMore:false,outputFieldIds:['field-0']})},global:{stubs}});
 await flushPromises();
 const metric=wrapper.get('.report-metric');
 expect(metric.text()).toContain('⚠-10');
 expect(metric.attributes('style')).toContain('background');
 wrapper.unmount();
});

it('旧版手动查询设置自动按依赖刷新，不显示手动开关',async()=>{
  const config:ReportRuntimePage={...page,filterLayout:{direction:'VERTICAL',label:'TITLE',queryMode:'MANUAL'},
    parameters:[{key:'key',title:'关键字',type:'TEXT',required:false,requiredForAll:false}]};
  const query=vi.fn(async()=>({rows:[],hasMore:false}));
  const wrapper=mount(ReportRuntimeView,{props:{page:config,query,contextKey:'manual'},global:{stubs}});
  await flushPromises();query.mockClear();
  await wrapper.get('input[aria-label="关键字"]').setValue('华东');
  expect(query).not.toHaveBeenCalled();
  expect(wrapper.find('[data-apply-filters]').exists()).toBe(false);
  await vi.waitFor(()=>expect(query).toHaveBeenCalledTimes(2));
  expect(query).toHaveBeenCalledTimes(2);
  expect(query).toHaveBeenLastCalledWith('two',{key:'华东'});
  wrapper.unmount();
});

// 从正式查看入口进入 Excel 导出，工作簿构造器收到授权后的合并区域。
it('自由格式普通导出保留表头及文本精度',async()=>{
  excel.build.mockClear();excel.download.mockClear();
  const item:ReportRuntimePage={...page,parameters:[],components:[{...page.components[0]!,outputFieldIds:['field-0'],
    sheet:[[{id:'h',kind:'TEXT',text:'收入',style:'TITLE',span:2}],[{id:'a',kind:'FIELD',field:'field-0',style:'VALUE',span:2}]]}]};
  const file={title:'报表',columns:['名称'],formats:[{kind:'PLAIN' as const}],rows:[['1000000000000000.33']],outputFieldIds:['field-0'],hasMore:false};
  const wrapper=mount(ReportRuntimeView,{props:{page:item,query:async()=>file,exportComponent:async()=>file,contextKey:'test'},global:{stubs}});
  await flushPromises();
  await wrapper.findAll('button').find(b=>b.attributes('aria-label')?.startsWith('导出') && b.classes().includes('report-icon-button'))!.trigger('click');
  await wrapper.get('[data-export-confirm]').trigger('click');
  await flushPromises();
  expect(excel.build.mock.calls.at(-1)?.[0]).toMatchObject({headerRows:[['收入',''],['1000000000000000.33','']],headerMerges:[{r:0,c:0,cols:2,rows:1},{r:1,c:0,cols:2,rows:1}]});
  wrapper.unmount();
});


it('统计表头排序与导出使用相同的有权输出字段标识', async () => {
  const sortedPage: ReportRuntimePage = { ...page, parameters: [], components: [{ ...page.components[0]!, outputFieldIds: ['field-0'], sortableFields: ['field-0'] }] };
  const query = vi.fn(async () => ({ rows: [['结果']], hasMore: false, outputFieldIds: ['field-0'] }));
  const exportComponent = vi.fn(async () => ({ title: '统计表', columns: ['名称'], formats: [{ kind: 'PLAIN' as const }],
    rows: [['结果']], outputFieldIds: ['field-0'] }));
  const wrapper = mount(ReportRuntimeView, { props: { page: sortedPage, query, exportComponent, contextKey: 'sort' }, global: { stubs } });
  await flushPromises();
  wrapper.findComponent({ name: 'ReportRuntimeCard' }).vm.$emit('sortChange', 'one', { sortBy: 'field-0', sortDirection: 'DESC' });
  await flushPromises();
  expect(query).toHaveBeenLastCalledWith('one', {}, { dimensions: [], metrics: [], sortBy: 'field-0', sortDirection: 'DESC' });
  await wrapper.findAll('button').find(button => button.attributes('aria-label')?.startsWith('导出') && button.classes().includes('report-icon-button'))!.trigger('click');
  await wrapper.get('[data-export-confirm]').trigger('click');
  await flushPromises();
  expect(exportComponent).toHaveBeenCalledWith('one', {}, { dimensions: [], metrics: [], sortBy: 'field-0', sortDirection: 'DESC' });
  wrapper.unmount();
});

it('隐藏的查询来源不绘制、不读取，不参与前端导出拼接',async()=>{
  const plan:ReportRuntimePage={...page,parameters:[{key:'period',defaultValue:'2026',type:'TEXT',required:false,requiredForAll:false}],
    components:[{...page.components[0]!,parameterKeys:[]},{...page.components[1]!,queryOnly:true,parameterKeys:['period']}],
    combinations:{one:{mode:'INTERSECT',source:'two',keys:[{left:0,right:0}],columns:[],database:true}}};
  const query=vi.fn(async()=>({rows:[['结果']],hasMore:false}));
  const exportComponent=vi.fn(async()=>({title:'结果',columns:['名称'],formats:[{kind:'PLAIN' as const}],rows:[['结果']]}));
  const wrapper=mount(ReportRuntimeView,{props:{page:plan,query,exportComponent,contextKey:'server-result'},global:{stubs}});
  await flushPromises();
  expect(query).toHaveBeenCalledExactlyOnceWith('one',{period:'2026'});
  expect(wrapper.find('[aria-label="导出two"]').exists()).toBe(false);
  await wrapper.get('[aria-label="导出one"]').trigger('click');
  await wrapper.get('[data-export-confirm]').trigger('click');
  await flushPromises();
  expect(exportComponent).toHaveBeenCalledExactlyOnceWith('one',{period:'2026'});
  wrapper.unmount();
});

it('查看页仅保留适屏图标，分辨率模拟仅在设计预览中可用', async () => {
  const wrapper = mount(ReportRuntimeView, { props: { page, query: async () => ({ rows: [], hasMore: false }), contextKey: 'viewer' }, global: { stubs } });
  try {
    await flushPromises();
    expect(wrapper.text()).not.toContain('分辨率与兼容检查');
    await wrapper.get('button[aria-label="一屏展示"]').trigger('click');
    expect(wrapper.get('button[aria-label="退出一屏"]').attributes('aria-pressed')).toBe('true');
    await wrapper.setProps({ allowSimulation: true });
    expect(wrapper.text()).toContain('分辨率与兼容检查');
    await wrapper.findAll('button').find(item => item.text() === '分辨率与兼容检查')!.trigger('click');
    await flushPromises();
    const tools = document.querySelector('[aria-label="分辨率模拟预览"]')!;
    expect(tools.querySelector('[aria-label="模拟分辨率"]')).toBeTruthy();
    expect(tools.querySelector('[aria-label="手动预览比例"]')).toBeTruthy();
    expect(tools.textContent).toContain('切换横竖屏');
    expect(tools.textContent).toContain('检查溢出');
  } finally { wrapper.unmount(); }
});

it('图表筛选只显示占位符并在有值时提供悬停和聚焦提示', async () => {
  const scoped: ReportRuntimePage = { ...page, parameters: [], components: [{
    ...page.components[0]!, parameterKeys: [],
    localParameters: [{ key:'channel', title:'销售渠道', type:'TEXT', required:false, requiredForAll:false }],
  }] };
  const wrapper = mount(ReportRuntimeView, {
    props:{page:scoped, query:async()=>({rows:[],hasMore:false}), contextKey:'viewer'},
    global:{stubs:{...stubs, ATooltip:{props:['title','open'],template:'<span :data-open="open"><slot/></span>'}}},
  });
  try {
    await flushPromises();
    const group=wrapper.get('[aria-label="图表筛选条件"]');
    const input=group.get('input[aria-label="销售渠道"]');
    expect(input.attributes('placeholder')).toBe('销售渠道');
    expect(group.text()).not.toContain('销售渠道');
    await input.setValue('线上');
    await input.trigger('change');
    await flushPromises();
    await group.get('label').trigger('mouseenter');
    expect(group.find('[data-open="true"]').exists()).toBe(true);
    await group.get('label').trigger('mouseleave');
    await group.get('label').trigger('focusin');
    expect(group.find('[data-open="true"]').exists()).toBe(true);
    await input.setValue('');
    await input.trigger('change');
    await flushPromises();
    expect(group.find('[data-open="true"]').exists()).toBe(false);
  } finally { wrapper.unmount(); }
});

it('隐藏无权图表不发送请求，授权图表仍可见，无筛选不展示收藏',async()=>{
  const definition:ReportRuntimePage={...page,parameters:[],styleDefaults:{hideRestrictedCharts:true},
    components:[{...page.components[0]!,outputRestricted:true},{...page.components[1]!}]};
  const query=vi.fn(async()=>({rows:[['允许查看']],hasMore:false}));
  const wrapper=mount(ReportRuntimeView,{props:{page:definition,query,contextKey:'scope',favoriteKey:'empty'},global:{stubs}});
  await flushPromises();
  expect(query.mock.calls).toEqual([['two',{}]]);
  expect(wrapper.find('.report-access-mask').exists()).toBe(false);
  expect(wrapper.find('[aria-label="收藏查询条件"]').exists()).toBe(false);
  expect(wrapper.text()).toContain('允许查看');
  wrapper.unmount();
});
it('单图失败隔离内部异常，重试只重查当前图表',async()=>{
  const query=vi.fn(async(id:string)=>({rows:[[id]],hasMore:false})).mockRejectedValueOnce(Error('internal sql'));
  const wrapper=mount(ReportRuntimeView,{props:{page:{...page,parameters:[]},query,contextKey:'error'},global:{stubs}});
  await flushPromises();
  expect(wrapper.get('.report-query-mask').text()).toContain('请检查数据集是否正确');
  expect(wrapper.text()).not.toContain('internal sql');
  query.mockClear();
  await wrapper.get('.report-query-mask button').trigger('click');
  await flushPromises();
  expect(query.mock.calls).toEqual([['one',{}]]);
  expect(wrapper.find('.report-query-mask').exists()).toBe(false);
  wrapper.unmount();
});

it('工具栏进入标题区域，所有公共条件使用占位符，筛选行没有查询和重置',async()=>{
  const heading=document.createElement('div');
  document.body.appendChild(heading);
  const params=Array.from({length:7},(_,i)=>({key:'field'+i,title:'字段'+i,type:'TEXT' as const,required:false,requiredForAll:false}));
  const wrapper=mount(ReportRuntimeView,{props:{page:{...page,parameters:params},headingTarget:heading,query:async()=>({rows:[],hasMore:false}),contextKey:'test'},global:{stubs}});
  try {
    await flushPromises();
    expect(heading.querySelector('[aria-label="一屏展示"]')).not.toBeNull();
    expect(wrapper.findAll('.report-parameters input[placeholder]')).toHaveLength(7);
    expect(wrapper.findAll('.report-parameters label').every(e=>e.isVisible())).toBe(true);
    expect(wrapper.get('.report-filter-strip').text()).not.toMatch(/展开筛选|收起筛选|查询|重置/);
  } finally {wrapper.unmount();heading.remove()}
});

it('个人列设置决定导出预选，弹窗修改不改表格，不再提供后台导出',async()=>{
  excel.build.mockClear();excel.download.mockClear();
  const def:ReportRuntimePage={...page,parameters:[],components:[{...page.components[0]!,columns:['名称','金额','数量']}]};
  const exportComponent=vi.fn(async()=>({title:'报表',columns:['名称','金额','数量'],formats:[],rows:[['A','300','5']]}));
  const wrapper=mount(ReportRuntimeView,{props:{page:def,contextKey:'columns',exportComponent,query:async()=>({rows:[['A','300','5']],hasMore:false})},global:{stubs}});
  try {
    await flushPromises();
    const card=wrapper.getComponent({name:'ReportRuntimeCard'});
    card.vm.$emit('export',def.components[0],undefined,[{index:2,checked:true},{index:0,checked:true},{index:1,checked:false}]);
    await flushPromises();
    expect(wrapper.text()).not.toMatch(/后台导出|重要列|5000 条/);
    await wrapper.get('[aria-label="上移名称"]').trigger('click');
    await wrapper.get('[data-export-confirm]').trigger('click'); await flushPromises();
    expect((excel.build.mock.calls[0]![0] as any).fields.map((f:any)=>f.label)).toEqual(['名称','数量']);
  } finally { wrapper.unmount(); }
});

it('超限响应不下载截断文件',async()=>{
  excel.download.mockClear();
  const error=vi.spyOn(message,'error').mockImplementation(()=>undefined as any);
  const def:ReportRuntimePage={...page,parameters:[],components:[{...page.components[0]!,columns:['名称']}]};
  const wrapper=mount(ReportRuntimeView,{props:{page:def,contextKey:'max-rows',query:async()=>({rows:[['A']],hasMore:false}),
    exportComponent:async()=>({title:'报表',columns:['名称'],formats:[],rows:[['A']],hasMore:true})},global:{stubs}});
  try {
    await flushPromises();
    await wrapper.get('button.report-icon-button[aria-label^="导出"]').trigger('click');
    await wrapper.get('[data-export-confirm]').trigger('click'); await flushPromises();
    expect(error).toHaveBeenCalledWith('导出结果超过 5000 条，请缩小筛选范围');
    expect(excel.download).not.toHaveBeenCalled();
  } finally {wrapper.unmount();error.mockRestore();}
});
