import type {
  ReportDecoration,
  ReportSourceCatalog,
} from '../../../api/report-definition-management-service';
import { mount } from '@vue/test-utils';
import { reactive } from 'vue';
import { expect, it, vi } from 'vitest';
import { ColorPicker } from '@vben/common-ui/color-picker';
import Decoration from '../../report-view/report-decoration.vue';
import DecorationEditor from '../report-decoration-editor.vue';
import FormatEditor from '../report-format-editor.vue';
import VisualSettings from '../report-visual-settings.vue';
import { addComponent, addDataset, newReportDesign } from '../report-design';
import { newRule } from '../report-formats';

vi.mock('@vben/runtime/stores', () => ({
  useUserStore: () => ({ userInfo: null }),
}));
const catalog: ReportSourceCatalog = {
  sources: [
    {
      id: 'orders',
      title: '订单',
      fields: [{ id: 'amount', title: '金额', type: 'DECIMAL' }],
    },
  ],
  relations: [],
};

it('单值项和条件格式的取色器保存系统标识，禁用时拒绝更新', async () => {
  const design = reactive(newReportDesign('颜色'));
  const dataset = addDataset(design, 'orders');
  dataset.fields.push({
    fieldId: 'x',
    source: 'orders',
    name: 'amount',
    aggregation: 'SUM',
  });
  const component = addComponent(design, dataset.id);
  component.selectedFields = ['x'];
  component.visual = { kind: 'SINGLE', displays: ['CARD'] };
  const rule = newRule('x', 'NUMBER');
  rule.effect = 'GRADIENT';
  component.formatRules = [rule];
  const visual = mount(VisualSettings, {
    props: { component, dataset, catalog },
  });
  const format = mount(FormatEditor, { props: { component, design, catalog } });
  try {
    const visuals = visual.findAllComponents(ColorPicker);
    const formats = format.findAllComponents(ColorPicker);
    expect(visuals.map((c) => c.props('label'))).toEqual([
      '图表主色',
      '图表辅助色',
    ]);
    expect(formats.map((c) => c.props('label'))).toEqual([
      '文字颜色',
      '背景颜色',
      '下界颜色',
      '上界颜色',
    ]);
    for (const picker of [...visuals, ...formats]) {
      expect(picker.props()).toMatchObject({
        hideTransparency: true,
        zIndex: 12000,
      });
      expect(picker.props('systemColor')).toMatch(/^#[0-9a-f]{6}$/i);
      picker.vm.$emit('confirm', 'SYSTEM', 0);
    }
    expect(component.visual.itemStyles?.[0]).toEqual({
      color: 'SYSTEM',
      endColor: 'SYSTEM',
    });
    expect(rule).toMatchObject({
      color: 'SYSTEM',
      background: 'SYSTEM',
      from: 'SYSTEM',
      to: 'SYSTEM',
    });
    await visual.setProps({ disabled: true });
    await format.setProps({ disabled: true });
    for (const picker of [...visuals, ...formats]) {
      expect(picker.props('disabled')).toBe(true);
      picker.vm.$emit('confirm', '#123456', 0);
    }
    expect(component.visual.itemStyles?.[0]?.color).toBe('SYSTEM');
    expect(rule.to).toBe('SYSTEM');
  } finally {
    visual.unmount();
    format.unmount();
  }
});

it('装饰颜色跟随系统主色更新，固定色和原始配置均保留', async () => {
  const root = document.documentElement.style;
  const before = root.getPropertyValue('--primary');
  root.setProperty('--primary', '#113355');
  const decoration = reactive<ReportDecoration>({
    direction: 'HORIZONTAL',
    gap: 4,
    align: 'START',
    items: [
      { type: 'TEXT', value: '动态', color: '#000000' },
      { type: 'TEXT', value: '固定', color: '#448866' },
      { type: 'ICON', value: 'star', color: 'SYSTEM' },
    ],
  });
  const editor = mount(DecorationEditor, { props: { value: decoration } });
  const view = mount(Decoration, { props: { decoration } });
  try {
    const pickers = editor.findAllComponents(ColorPicker);
    expect(pickers).toHaveLength(3);
    expect(pickers[0]!.props()).toMatchObject({
      label: '装饰颜色',
      systemColor: '#113355',
      hideTransparency: true,
      zIndex: 12000,
    });
    pickers[0]!.vm.$emit('confirm', 'SYSTEM', 0);
    await vi.waitFor(() =>
      expect(view.get<HTMLSpanElement>('span').element.style.color).toBe(
        view.get<SVGElement>('svg').element.style.color,
      ),
    );
    const original = view.get<HTMLSpanElement>('span').element.style.color;
    const fixed = view.findAll<HTMLSpanElement>('span')[1]!.element.style.color;
    expect(original).toBeTruthy();
    root.setProperty('--primary', '#aa2244');
    await vi.waitFor(() =>
      expect(view.get<HTMLSpanElement>('span').element.style.color).not.toBe(
        original,
      ),
    );
    expect(view.get<SVGElement>('svg').element.style.color).toBe(
      view.get<HTMLSpanElement>('span').element.style.color,
    );
    expect(view.findAll<HTMLSpanElement>('span')[1]!.element.style.color).toBe(
      fixed,
    );
    expect(decoration.items[0]?.color).toBe('SYSTEM');
  } finally {
    editor.unmount();
    view.unmount();
    if (before) root.setProperty('--primary', before);
    else root.removeProperty('--primary');
  }
});
