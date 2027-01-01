import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { buildCharts } from '../../report-center/quick-chart';
import { newReportDesign } from '../../report-center/report-design';
import type { OperationSurface } from '@levin/admin-framework/framework-commons/shared/page-operations';
import QuickChartPanel from '../quick-chart-panel.vue';

let surface: () => OperationSurface | undefined;
vi.mock(
  '@levin/admin-framework/framework-commons/shared/page-operations',
  () => ({
    usePageOperations: (provider: typeof surface) => {
      surface = provider;
    },
  }),
);
vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/workspace', query: { reportId: 'test' } }),
}));
const catalog: any = {
  sources: [
    {
      id: 'samples',
      title: '样本',
      fields: [
        { id: 'group', type: 'STRING', title: '分区' },
        { id: 'n', type: 'DECIMAL', title: '读数' },
      ],
    },
  ],
  relations: [],
};
const input = ['第一组', '第二组'].map((title) => ({
  title,
  source: 'samples',
  group: 'group',
  metric: ['AVG', 'n'],
}));
const design = buildCharts(
  newReportDesign('测试'),
  catalog,
  JSON.stringify(input),
);
const runtime = {
  agentRestricted: false,
  snapshotId: '5',
  parameters: [],
  components: design.components.map((c) => ({
    ...c,
    columns: ['分区', '读数'],
    outputFieldIds: c.selectedFields,
  })),
};
const result = {
  pageIndex: 1,
  pageSize: 100,
  total: 1,
  result: {
    rows: [['东', 12]],
    snapshotId: '5',
    outputFieldIds: ['field1', 'field2'],
  },
};
function setup() {
  const viewer = {
    page: vi.fn(async () => runtime),
    workingPage: vi.fn(async () => runtime),
    previewSlice: vi.fn(async () => result),
  };
  const wrapper = mount(QuickChartPanel, {
    props: {
      draft: {
        reportId: 'test',
        definitionVersion: 5,
        optimisticLock: 2,
        draft: design,
      },
      catalog,
      design,
      viewer,
      enabled: true,
      canRead: true,
      dirty: false,
      context: 'current',
    } as any,
  });
  return { viewer, wrapper };
}
function action(key: string) {
  return surface()?.actions.find((a) => a.key === key);
}
afterEach(() => vi.restoreAllMocks());
it('摘要不重复完整设计，指定图只调用该图，缓存明确标记，实时复查重新查询', async () => {
  const { viewer, wrapper } = setup();
  try {
    expect(surface()?.summary).not.toContain('AVG');
    await action('chart')!.run('component2');
    expect(surface()?.feedback).toContain('AVG');
    await action('working')!.run();
    expect(viewer.workingPage).not.toHaveBeenCalled();
    expect(viewer.previewSlice).not.toHaveBeenCalled();
    expect(action('cached')).toBeUndefined();
    await action('results')!.run();
    expect(surface()?.feedback).toContain('第二组');
    expect(surface()?.feedback).not.toContain('第一组');
    expect(viewer.previewSlice).toHaveBeenCalledTimes(1);
    expect(viewer.previewSlice).toHaveBeenLastCalledWith(
      expect.anything(),
      undefined,
      expect.objectContaining({ componentId: 'component2' }),
      expect.anything(),
    );
    await action('cached')!.run();
    expect(surface()?.feedback).toContain('历史快照');
    await action('results')!.run();
    expect(viewer.previewSlice).toHaveBeenCalledTimes(2);
    await wrapper.setProps({ canRead: false });
    expect(action('cached')).toBeUndefined();
    expect(surface()?.feedback).not.toContain('东');
  } finally {
    wrapper.unmount();
  }
});
it('结构化删除不能进入免确认组合，应用前工作副本保持不变', async () => {
  const { wrapper } = setup();
  try {
    await action('spec')!.run(
      JSON.stringify({ operation: 'delete', source: 'component2' }),
    );
    expect(action('append')).toMatchObject({
      readOnly: false,
      composable: false,
      confirm: expect.stringContaining('component2'),
    });
    expect(wrapper.emitted('replace')).toBeUndefined();
  } finally {
    wrapper.unmount();
  }
});
it('不明确目标、过期版本及过晚返回的结果不得冒充已核实', async () => {
  const { wrapper, viewer } = setup();
  try {
    expect(await action('chart')!.run('未知')).toBe(false);
    await action('results')!.run();
    expect(viewer.previewSlice).not.toHaveBeenCalled();
    await action('chart')!.run('component1');
    viewer.previewSlice.mockResolvedValueOnce({
      ...result,
      result: { ...result.result, snapshotId: '4' },
    });
    await action('results')!.run();
    expect(surface()?.feedback).toContain('未验证');
    expect(surface()?.feedback).not.toContain('东');
    const pending = action('results')!.run();
    await wrapper.setProps({ context: 'other' });
    await pending;
    await nextTick();
    expect(surface()?.feedback).not.toContain('东');
    expect(action('cached')).toBeUndefined();
  } finally {
    wrapper.unmount();
  }
});

it('目录切换后丢弃待应用配置，撤销旧引用并拒绝重用旧结果', async () => {
  const { wrapper } = setup();
  try {
    const original = action('spec')!.structuredScope;
    await action('spec')!.run(
      JSON.stringify({
        operation: 'duplicate',
        source: 'component1',
        changes: { title: '新图' },
      }),
    );
    expect(action('append')).toBeDefined();
    await wrapper.setProps({ catalog: { sources: [], relations: [] } });
    expect(action('spec')!.structuredScope).not.toEqual(original);
    expect(action('append')).toBeUndefined();
    expect(action('cached')).toBeUndefined();
  } finally {
    wrapper.unmount();
  }
});

it('切换核对对象和待应用输入后，旧动作引用失效，配置引用仍可在同一设计内复用', async () => {
  const { wrapper } = setup();
  try {
    const first = action('results')!.referenceScope;
    const scope = action('spec')!.structuredScope;
    await action('chart')!.run('component2');
    expect(action('results')!.referenceScope).not.toBe(first);
    await action('spec')!.run(JSON.stringify(input[0]));
    const target = action('append')!.referenceScope;
    await action('spec')!.run(JSON.stringify(input[1]));
    expect(action('append')!.referenceScope).not.toBe(target);
    expect(action('spec')!.structuredScope).toBe(scope);
  } finally {
    wrapper.unmount();
  }
});

it('固定投影只接受与显示列顺序一致的位置键', async () => {
  const {viewer,wrapper} = setup();
  try {
    const answer = (outputFieldIds:string[]) => ({...result,result:{...result.result,outputFieldIds}});
    viewer.previewSlice.mockResolvedValue(answer(['field-0','field-1']));
    await action('results')!.run();
    expect(surface()?.feedback).toContain('完整查询结果');
    viewer.previewSlice.mockResolvedValue(answer(['field-1','field-0']));
    await action('results')!.run();
    expect(surface()?.feedback).toContain('未验证');
  } finally {
    wrapper.unmount();
  }
});

it('设计器不渲染快捷工具，助手仍可检索、配置和追加图表', async () => {
  const { wrapper } = setup();
  try {
    expect(wrapper.find('button, input, textarea, .quick-charts').exists()).toBe(false);
    await action('catalog')!.run('samples');
    expect(surface()?.feedback).toContain('分区');
    await action('spec')!.run(JSON.stringify({ ...input[0], title: '新图' }));
    await action('append')!.run();
    expect(wrapper.emitted('replace')).toHaveLength(1);
    expect(wrapper.text()).toBe('');
  } finally {
    wrapper.unmount();
  }
});
