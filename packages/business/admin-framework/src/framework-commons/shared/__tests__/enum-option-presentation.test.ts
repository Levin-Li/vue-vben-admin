import { mount } from '@vue/test-utils';
import { Select } from 'ant-design-vue';
import { expect, it, vi } from 'vitest';

import { getEnumValueDescription, normalizeEnumOption } from '../enum-option-presentation';
import { installChoiceDefaults, observeFormControlPresentation } from '../form-control-presentation';
import Cell from '../list-beautify-cell.vue';
import { filterCrudLocalSelectOption } from '../crud-local-search';
import DetailPanel from '../detail-display-panel.vue';
import { resolveDetailListBeautifyConfig } from '../detail-list-beautify';

vi.mock('@vben/common-ui', () => ({ JsonViewer: { render: () => null } }));

it('已知枚举拆分中英文末尾平衡括号，保留值及完整说明，显式说明优先', () => {
  for (const label of ['法人(企业法人、事业单位法人)', '法人（企业法人（含事业单位））']) {
    const option = normalizeEnumOption({ label, value: 'Legal' });
    expect(option.label).toBe('法人');
    expect(option.value).toBe('Legal');
    expect(option.enumFullLabel).toBe(label);
    expect(option.enumDescription).toBeTruthy();
    expect(normalizeEnumOption(option)).toEqual(option);
  }
  const explicit = normalizeEnumOption({ label: '法人', description: '独立说明', value: 'Legal' });
  expect(explicit.enumDescription).toBe('独立说明');
  expect(filterCrudLocalSelectOption('独立说明', explicit)).toBe(false);
  expect(filterCrudLocalSelectOption('企业法人', normalizeEnumOption({ label: '法人(企业法人等)', value: 'Legal' }))).toBe(true);
  expect(getEnumValueDescription([normalizeEnumOption({ label: '空字面量(说明)', value: 'null' })], null)).toBeUndefined();
  for (const label of ['普通名称', '(名称)', '名称(不完整', '名称)错误(']) {
    const option = { label, value: 'x' };
    expect(normalizeEnumOption(option)).toBe(option);
  }
  expect(normalizeEnumOption({ label: '名称(A版)(说明)', value: 'x' }).label).toBe('名称(A版)');
});

it('列表与详情仅显示枚举名称，说明独立、可聚焦，原值哈希不变', () => {
  const options = [normalizeEnumOption({ label: '法人(企业法人等组织)', value: 'Legal' })];
  const field = { key: 'type', label: '主体类型', type: 'select' as const, options };
  const cell = mount(Cell, { props: { title: field.label, field, value: 'Legal' } });
  expect(cell.text()).toBe('法人');
  expect(cell.get('[data-enum-description]').attributes('tabindex')).toBe('0');
  expect(cell.get('[data-enum-description]').attributes('data-enum-description')).toContain('企业法人等组织');
  const entry = { key: 'type', label: '主体类型', field, kind: 'scalar' as const, value: 'Legal' };
  const detail = mount(DetailPanel, { props: { entries: [entry], beautify: item => resolveDetailListBeautifyConfig(item, field) } });
  expect(detail.get('.list-beautify-label').text()).toBe('法人');
  expect(detail.get('[data-beautify-preset]').attributes('data-beautify-preset')).toBe(cell.get('[data-beautify-preset]').attributes('data-beautify-preset'));
  expect(getEnumValueDescription(options, 'Legal')).toBe('法人：企业法人等组织');
  expect(entry.value).toBe('Legal');
  cell.unmount(); detail.unmount();
});

it('字典项备注作为说明，标签仍只显示名称', () => {
  const options = [
    { label: '民营企业', value: 'Private', remark: '需补充经营资质说明' },
    { label: '国有企业', value: 'StateOwned', remark: '' },
  ];
  expect(getEnumValueDescription(options, 'Private')).toBe('民营企业：需补充经营资质说明');
  expect(getEnumValueDescription(options, 'StateOwned')).toBeUndefined();
  const cell = mount(Cell, {
    props: {
      title: '企业性质',
      field: { key: 'nature', label: '企业性质', type: 'select' as const },
      options,
      value: 'Private',
    },
  });
  expect(cell.text()).toBe('民营企业');
  expect(cell.get('[data-enum-description]').attributes('data-enum-description')).toContain('需补充经营资质说明');
  cell.unmount();
  installChoiceDefaults();
  const select = mount(Select, { props: { options, value: 'Private' }, attachTo: document.body });
  expect(select.get('.ant-select').attributes('data-levin-enum-selected')).toContain('需补充经营资质说明');
  select.unmount();
});

it('全局单选和多选保存说明元数据，清空或异步选项更新不残留旧说明', async () => {
  installChoiceDefaults();
  const options = [normalizeEnumOption({ label: '法人(说明甲)', value: 'Legal' }), normalizeEnumOption({ label: '自然人（说明乙）', value: 'Individual' })];
  const view = mount(Select, { props: { options, value: 'Legal' }, attachTo: document.body });
  expect(view.get('.ant-select').attributes('data-levin-enum-selected')).toContain('说明甲');
  expect(view.get('.ant-select-selection-item').text()).toBe('法人');
  await view.setProps({ value: undefined });
  expect(view.get('.ant-select').attributes('data-levin-enum-selected')).toBeUndefined();
  view.unmount();
  const multiple = mount(Select, { props: { options, mode: 'multiple', value: ['Legal', 'Individual'] }, attachTo: document.body });
  expect(multiple.get('.ant-select').attributes('data-levin-enum-selected')).toContain('说明乙');
  expect(multiple.findAll('.ant-select-selection-item-content').map(node => node.text())).toEqual(['法人', '自然人']);
  await multiple.setProps({ options: [] });
  expect(multiple.get('.ant-select').attributes('data-levin-enum-selected')).toBeUndefined();
  multiple.unmount();
});

it('枚举说明提示只在文本被截断时显示，下拉展开时不重复提示已选值', async () => {
  document.body.innerHTML = '<div class="ant-select" data-levin-enum-selected=\'[{"label":"法人","description":"完整说明"}]\'><span class="ant-select-selection-item">法人</span><input></div><div data-enum-description="候选说明"><span class="ant-select-item-option-content">法人</span></div>';
  const stop = observeFormControlPresentation();
  try {
    const tooltip = document.querySelector<HTMLElement>('.levin-choice-tooltip')!;
    const selected = document.querySelector<HTMLElement>('.ant-select-selection-item')!;
    const option = document.querySelector<HTMLElement>('.ant-select-item-option-content')!;
    const root = document.querySelector<HTMLElement>('.ant-select')!;
    const setBox = (element: HTMLElement, scrollWidth: number) => {
      Object.defineProperty(element, 'scrollWidth', { configurable: true, value: scrollWidth });
      Object.defineProperty(element, 'clientWidth', { configurable: true, value: 80 });
    };

    setBox(selected, 80);
    selected.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(tooltip.hidden).toBe(true);

    setBox(selected, 200);
    selected.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(tooltip.hidden).toBe(false);
    expect(tooltip.textContent).toBe('法人：完整说明');

    root.classList.add('ant-select-open');
    document.querySelector('input')!.setAttribute('aria-expanded', 'true');
    await vi.waitFor(() => expect(tooltip.hidden).toBe(true));
    selected.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(tooltip.hidden).toBe(true);
    document.querySelector('input')!.dispatchEvent(new Event('focusin', { bubbles: true }));
    expect(tooltip.hidden).toBe(true);
    root.classList.remove('ant-select-open');

    setBox(option, 80);
    option.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(tooltip.hidden).toBe(true);
    setBox(option, 200);
    option.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(tooltip.textContent).toBe('候选说明');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(tooltip.hidden).toBe(true);
  } finally { stop(); document.body.innerHTML = ''; }
});
