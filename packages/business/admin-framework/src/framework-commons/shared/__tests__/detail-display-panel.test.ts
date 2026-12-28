import { mount } from '@vue/test-utils';
import { defineComponent, h, nextTick } from 'vue';

import { Tag, Tooltip } from 'ant-design-vue';
import { describe, expect, it, vi } from 'vitest';

import type { CrudFieldConfig } from '../types';

import {
  getCrudGroupTitleClass,
  normalizeCrudGroupDisplayStyle,
} from '../crud-group-display';
import { buildDetailDisplayEntries } from '../detail-display';
import DetailDisplayPanel from '../detail-display-panel.vue';
import ListBeautifyCell from '../list-beautify-cell.vue';
import { resolveDetailListBeautifyConfig } from '../detail-list-beautify';

vi.mock('@vben/common-ui', () => ({
  JsonViewer: defineComponent({
    name: 'JsonViewer',
    props: {
      value: {
        default: undefined,
        required: false,
        type: null,
      },
    },
    setup(props) {
      return () =>
        h('div', { 'data-test': 'json-viewer' }, JSON.stringify(props.value));
    },
  }),
}));

describe('公共详情展示', () => {
  it('详情继承列表标签化和标题哈希，列表关闭及列显式开启即时生效', async () => {
    const field = { key: 'status', label: '合作状态', type: 'select' as const, options: [{ value: 'ok', label: '操作成功' }] };
    const entries = buildDetailDisplayEntries({ status: 'ok' }, [{ ...field, label: '详情别名' }]);
    const header = { title: '申请状态' };
    const beautify = (entry: any) => resolveDetailListBeautifyConfig(entry, field, header);
    const wrapper = mount(DetailDisplayPanel, { props: { entries, beautify } });
    const list = mount(ListBeautifyCell, { props: { title: header.title, field, value: 'ok' } });
    expect(wrapper.text()).toContain('详情别名');
    expect(wrapper.get('.list-beautify-label').text()).toBe('操作成功');
    expect(wrapper.get('[data-beautify-preset]').attributes('data-beautify-preset')).toBe(list.get('[data-beautify-preset]').attributes('data-beautify-preset'));
    await wrapper.setProps({ beautify: entry => resolveDetailListBeautifyConfig(entry, field, header, 'off') });
    expect(wrapper.find('.list-beautify').exists()).toBe(false);
    await wrapper.setProps({ beautify: entry => resolveDetailListBeautifyConfig(entry, field, { ...header, taggingDisplay: 'on' }, 'off') });
    expect(wrapper.find('.list-beautify').exists()).toBe(true);
    list.unmount(); wrapper.unmount();
  });

  it('详情名称首字与列表一致、多值完整显示且不裁剪为前三项', () => {
    const name = { key: 'name', label: '姓名' };
    const choices = { key: 'types', label: '类别', multiple: true, type: 'select' as const, options: ['a','b','c','d'].map(value => ({ value, label: value })) };
    const listFields = [name, choices];
    const wrapper = mount(DetailDisplayPanel, { props: {
      entries: buildDetailDisplayEntries({ name: '柠檬', types: ['a','b','c','d'] }, [name, choices]),
      beautify: entry => resolveDetailListBeautifyConfig(entry, listFields.find(field => field.key === entry.key)),
    } });
    expect(wrapper.get('.list-beautify-initial').text()).toBe('柠');
    expect(wrapper.findAll('.list-beautify-tag')).toHaveLength(4);
    expect(wrapper.find('.list-beautify-overflow').exists()).toBe(false);
    wrapper.unmount();
  });

  it('详情空值不装饰，专用摘要和自定义格式化优先，零和否不被隐藏', () => {
    const listFields: CrudFieldConfig[] = [
      { key: 'empty', label: '名称' }, { key: 'blank', label: '空名称' },
      { key: 'zero', label: '零', taggingDisplay: 'on' }, { key: 'valid', label: '是否有效', valueType: 'boolean' },
    ];
    const entries = buildDetailDisplayEntries({ empty: null, blank: '', zero: 0, valid: false }, listFields);
    const beautify = (entry: any) => resolveDetailListBeautifyConfig(entry, listFields.find(field => field.key === entry.key));
    const wrapper = mount(DetailDisplayPanel, { props: { entries, beautify } });
    expect(wrapper.findAll('.list-beautify')).toHaveLength(2);
    expect(wrapper.findAll('[data-test="detail-display-value"]').map(node => node.text())).toEqual(['-', '-', '0', '否']);
    const custom = { key: 'custom', label: '名称', kind: 'scalar' as const, value: '自定义', field: { key: 'custom', label: '名称', detailFormatter: () => '自定义' } };
    expect(resolveDetailListBeautifyConfig(custom, custom.field)).toBeUndefined();
    expect(resolveDetailListBeautifyConfig({ ...entries[0]!, summaryId: '123' }, listFields[0])).toBeUndefined();
    wrapper.unmount();
  });

  it('详情只标签化列表有资格的字段，详情附加的空 options 不算有限选项', () => {
    const listFields: CrudFieldConfig[] = [
      { key: 'name', label: '名称' },
      { key: 'enable', label: '是否启用', valueType: 'boolean' as const },
      { key: 'createBy', label: '创建者' },
      { key: 'createTime', label: '创建时间' },
      { key: 'menuText', label: '菜单列表' },
    ];
    const entries = buildDetailDisplayEntries(
      {
        name: '内部员工端-菜单',
        enable: true,
        createBy: '727835759594334208',
        createTime: '2026-09-07 03:37:49.230874',
        menuText: '首页',
      },
      listFields,
    ).map((entry) => ({ ...entry, field: { ...entry.field!, options: [] } }));
    const beautify = (entry: any) =>
      resolveDetailListBeautifyConfig(entry, listFields.find((field) => field.key === entry.key));

    expect(beautify(entries.find((entry) => entry.key === 'name'))).toBeTruthy();
    expect(beautify(entries.find((entry) => entry.key === 'enable'))).toBeTruthy();
    expect(beautify(entries.find((entry) => entry.key === 'createBy'))).toBeUndefined();
    expect(beautify(entries.find((entry) => entry.key === 'createTime'))).toBeUndefined();
    expect(beautify(entries.find((entry) => entry.key === 'menuText'))).toBeUndefined();
    expect(
      beautify({
        key: 'detailName',
        label: '名称',
        kind: 'scalar',
        value: '只出现在详情',
        field: { key: 'detailName', label: '名称' },
      }),
    ).toBeUndefined();

    const wrapper = mount(DetailDisplayPanel, { props: { entries, beautify } });
    expect(wrapper.findAll('.list-beautify')).toHaveLength(2);
    expect(wrapper.text()).toContain('727835759594334208');
    expect(wrapper.text()).toContain('2026-09-07 03:37:49.230874');
    wrapper.unmount();
  });

  it('多个摘要只对明确禁用的名称添加删除线', () => {
    const wrapper = mount(DetailDisplayPanel, { props: { entries: [{ key: 'users', label: '用户', kind: 'scalar', value: '甲, 乙, 未知', summaryId: '1, 2, 3', summaryParts: [{ id: '1', label: '甲', disabled: false }, { id: '2', label: '乙', disabled: true }, { id: '3', label: '未知', disabled: false }] }] } });
    const value = wrapper.get('[data-test="detail-display-value"]');
    expect(value.text()).toBe('甲, 乙, 未知');
    expect(value.findAll('.line-through')).toHaveLength(1);
    expect(value.get('.line-through').text()).toBe('乙');
    wrapper.unmount();
  });
  it('组织用户详情只显示名称并在聚焦提示 ID', () => {
    const wrapper = mount(DetailDisplayPanel, { props: { entries: [{ key: 'orgId', label: '组织', kind: 'scalar', value: '测试组织', summaryId: 'org-123', summaryParts: [{ id: 'org-123', label: '测试组织', disabled: true }] }] } });
    const value = wrapper.get('[data-test="detail-display-value"]');
    expect(value.text()).toBe('测试组织');
    expect(value.get('.line-through').text()).toBe('测试组织');
    expect(value.attributes('tabindex')).toBe('0');
    expect(wrapper.getComponent(Tooltip).props('title')).toBe('org-123');
    wrapper.unmount();
  });

  it('金额详情显示四位分组和默认元单位，并提供中文数量级提示', () => {
    const wrapper = mount(DetailDisplayPanel, {
      props: {
        entries: buildDetailDisplayEntries({ amount: '1234567890.12' }, [
          { key: 'amount', label: '金额', type: 'number' },
        ]),
      },
    });

    expect(wrapper.get('[data-test="detail-display-value"]').text()).toBe(
      '12,3456,7890.12元',
    );
    expect(wrapper.getComponent(Tooltip).props('title')).toBe(
      '12亿3456万7890.12元',
    );
    wrapper.unmount();
  });

  it('由标题栏开关隐藏空值时保留零和false', async () => {
    const entries = Array.from({ length: 11 }, (_, index) => ({
      key: `k${index}`,
      label: `字段${index}`,
      kind: 'scalar' as const,
      value:
        index === 0 ? null : index === 1 ? false : index === 2 ? 0 : '内容',
    }));
    const wrapper = mount(DetailDisplayPanel, {
      props: { entries, hideEmptyValues: true },
    });
    expect(wrapper.text()).not.toContain('字段0');
    expect(wrapper.find('[data-detail-key="k1"]').exists()).toBe(true);
    expect(wrapper.find('[data-detail-key="k2"]').exists()).toBe(true);
    await wrapper.setProps({ hideEmptyValues: false });
    expect(wrapper.text()).toContain('字段0');
    wrapper.unmount();
  });
  it('保留标签与二维码，并通过独立查看器阅读 JSON', async () => {
    const entries = buildDetailDisplayEntries(
      {
        complexObject: { hidden: true },
        mfaQrCode: 'otpauth://totp/example?secret=ABC',
        mode: 'A',
        setting: { enabled: true, limits: [1, 2] },
        statuses: ['A', 'B'],
      },
      [
        {
          key: 'mode',
          label: '模式',
          options: [
            { label: '模式 A', value: 'A' },
            { label: '模式 B', value: 'B' },
          ],
          type: 'select',
        },
        {
          fullRow: true,
          key: 'mfaQrCode',
          label: 'MFA二维码',
          type: 'qrcode',
        },
        {
          fullRow: true,
          key: 'setting',
          label: '设置',
          type: 'json',
        },
        {
          key: 'statuses',
          label: '状态列表',
          multiple: true,
          options: [
            { label: '启用', value: 'A' },
            { label: '停用', value: 'B' },
          ],
          type: 'select',
        },
      ],
    );

    const wrapper = mount(DetailDisplayPanel, {
      attachTo: document.body,
      props: {
        entries,
      },
    });

    expect(wrapper.text()).toContain('模式 A');
    expect(wrapper.text()).toContain('启用');
    expect(wrapper.text()).toContain('停用');
    expect(wrapper.text()).toContain('查看 JSON');
    expect(wrapper.text()).toContain('MFA二维码');
    expect(wrapper.text()).not.toContain('otpauth://totp/example?secret=ABC');
    expect(wrapper.text()).not.toContain('complexObject');
    expect(wrapper.find('textarea[readonly]').exists()).toBe(false);
    expect(wrapper.find('[data-test="detail-display-qrcode"]').exists()).toBe(
      true,
    );

    const valueBlocks = wrapper.findAll('[data-test="detail-display-value"]');
    expect(valueBlocks).toHaveLength(2);
    expect(valueBlocks[0].classes()).not.toContain('line-clamp-2');
    expect(valueBlocks[1].classes()).toContain('line-clamp-2');
    expect(valueBlocks[1].text()).toBe('{"enabled":true,"limits":[1,2]}');

    const tooltips = wrapper.findAllComponents(Tooltip);
    expect(tooltips).toHaveLength(1);
    expect(
      tooltips.every(
        (tooltip) =>
          tooltip.props('overlayClassName') === 'crud-detail-display-tooltip',
      ),
    ).toBe(true);
    expect(
      tooltips.every((tooltip) => tooltip.props('mouseEnterDelay') === 1),
    ).toBe(true);

    expect(wrapper.findAll('dt')).toHaveLength(4);
    expect(wrapper.findAll('dd')).toHaveLength(4);
    expect(wrapper.find('[data-test="detail-display-array"]').exists()).toBe(
      true,
    );
    expect(
      wrapper
        .findAllComponents(Tag)
        .map((tag) => tag.text())
        .filter((text) => text === '启用' || text === '停用'),
    ).toEqual(['启用', '停用']);

    await wrapper.get('button').trigger('click');

    expect(
      document.body.querySelector('[data-test="json-viewer"]')?.textContent,
    ).toContain('{"enabled":true,"limits":[1,2]}');

    wrapper.unmount();
  });
  it('正文跨越三行边界时重算折叠，支持展开、收起和记录切换重置', async () => {
    let resize!: () => void;
    vi.stubGlobal('ResizeObserver', class {
      constructor(private callback: () => void) {}
      observe(element: HTMLElement) {
        if (element.querySelector('[data-detail-key]')) resize = this.callback;
      }
      disconnect() {}
      unobserve() {}
    });
    const height = vi
      .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockReturnValue(48);
    const scrollHeight = vi
      .spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
      .mockReturnValue(72);
    const entries = buildDetailDisplayEntries({ note: '长内容'.repeat(100) }, [
      { key: 'note', label: '备注', type: 'textarea' },
    ]);
    const wrapper = mount(DetailDisplayPanel, { attachTo: document.body, props: { entries } });
    try {
      await nextTick();
      const value = wrapper.get<HTMLElement>('[data-detail-key]');
      value.element.style.lineHeight = '24px';
      const selector = '[data-test="detail-display-toggle"]';
      resize();
      await nextTick();
      expect(wrapper.find(selector).exists()).toBe(false);
      expect(value.classes()).not.toContain('line-clamp-2');

      scrollHeight.mockReturnValue(96);
      resize();
      await nextTick();
      const toggle = wrapper.get(selector);
      expect(value.classes()).toContain('line-clamp-2');
      expect(toggle.text()).toBe('展开全文');
      await toggle.trigger('click');
      expect(toggle.attributes('aria-expanded')).toBe('true');
      expect(
        wrapper.get('[data-test="detail-display-value"]').classes(),
      ).not.toContain('line-clamp-2');
      await toggle.trigger('click');
      expect(toggle.attributes('aria-expanded')).toBe('false');
      expect(
        wrapper.get('[data-test="detail-display-value"]').classes(),
      ).toContain('line-clamp-2');
      await toggle.trigger('click');
      scrollHeight.mockReturnValue(72);
      resize();
      await nextTick();
      expect(wrapper.find(selector).exists()).toBe(false);
      expect(value.classes()).not.toContain('line-clamp-2');
      scrollHeight.mockReturnValue(96);
      resize();
      await nextTick();
      expect(wrapper.get(selector).text()).toBe('展开全文');
      await wrapper.get(selector).trigger('click');
      scrollHeight.mockReturnValue(24);
      await wrapper.setProps({
        entries: buildDetailDisplayEntries({ note: '短内容' }, [
          { key: 'note', label: '备注' },
        ]),
      });
      await nextTick();
      expect(wrapper.find('[data-test="detail-display-toggle"]').exists()).toBe(
        false,
      );
      expect(wrapper.text()).toContain('短内容');
    } finally {
      wrapper.unmount();
      vi.unstubAllGlobals();
      height.mockRestore();
      scrollHeight.mockRestore();
    }
  });

  it('保留分组初始折叠并在数据更新时重置', async () => {
    const makeEntries = () =>
      buildDetailDisplayEntries({ name: '示例用户' }, [
        {
          key: 'name',
          label: '名称',
          displayGroup: {
            key: 'basic',
            title: '基本信息',
            defaultExpanded: false,
          },
        },
      ]);
    const wrapper = mount(DetailDisplayPanel, {
      props: { entries: makeEntries() },
    });
    const toggle = wrapper.get('[data-test="detail-group-toggle"]');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(wrapper.get('dl').attributes('style')).toContain('display: none');
    await toggle.trigger('click');
    expect(wrapper.get('dl').attributes('style') || '').not.toContain(
      'display: none',
    );
    await wrapper.setProps({ entries: makeEntries() });
    expect(toggle.attributes('aria-expanded')).toBe('false');
    wrapper.unmount();
  });
  it.each([
    ['card', 'border-border'],
    ['border', 'border-primary'],
    ['divider', 'vben-crud-group-divider'],
  ] as const)('详情执行分组样式 %s', async (displayStyle, expectedClass) => {
    const makeEntries = (style: 'divider' | typeof displayStyle) =>
      buildDetailDisplayEntries({ name: '示例' }, [
        {
          key: 'name',
          label: '名称',
          displayGroup: {
            key: 'basic',
            title: '基本信息',
            displayStyle: style,
          },
        },
      ]);
    const wrapper = mount(DetailDisplayPanel, {
      props: { entries: makeEntries(displayStyle) },
    });
    expect(wrapper.get('.detail-section-heading').classes()).toContain(
      expectedClass,
    );
    if (displayStyle !== 'divider')
      expect(wrapper.get('.detail-section-heading').classes()).not.toContain(
        'vben-crud-group-divider',
      );
    await wrapper.setProps({ entries: makeEntries('divider') });
    expect(wrapper.get('.detail-section-heading').classes()).toContain(
      'vben-crud-group-divider',
    );
    wrapper.unmount();
  });
  it('未配置分组样式时默认使用分隔线', () => {
    expect(getCrudGroupTitleClass()).toBe('vben-crud-group-divider');
    expect(normalizeCrudGroupDisplayStyle()).toBe('divider');
    expect(normalizeCrudGroupDisplayStyle('default')).toBe('divider');
  });
  it('空分组随可见字段消失与恢复，收起非空组仍保留展开入口', async () => {
    const known = [
      {
        key: 'name',
        label: '名称',
        displayGroup: { key: 'basic', title: '基本信息' },
      },
      {
        key: 'note',
        label: '备注',
        displayGroup: { key: 'extra', title: '补充信息' },
      },
    ];
    const data = { name: '示例', note: '补充内容' };
    const wrapper = mount(DetailDisplayPanel, {
      props: { entries: buildDetailDisplayEntries(data, known, known) },
    });
    expect(wrapper.findAll('section')).toHaveLength(2);
    await wrapper.setProps({
      entries: buildDetailDisplayEntries(data, known.slice(0, 1), known),
    });
    expect(wrapper.findAll('section')).toHaveLength(1);
    expect(wrapper.text()).not.toContain('补充信息');
    expect(wrapper.text()).not.toContain('补充内容');
    await wrapper.get('[data-test="detail-group-toggle"]').trigger('click');
    expect(
      wrapper
        .get('[data-test="detail-group-toggle"]')
        .attributes('aria-expanded'),
    ).toBe('false');
    expect(wrapper.findAll('section')).toHaveLength(1);
    await wrapper.setProps({
      entries: buildDetailDisplayEntries(data, known, known),
    });
    expect(wrapper.findAll('section')).toHaveLength(2);
    await wrapper.setProps({
      entries: buildDetailDisplayEntries(data, [], known),
    });
    expect(wrapper.findAll('section')).toHaveLength(0);
    expect(wrapper.find('[data-test="detail-group-toggle"]').exists()).toBe(
      false,
    );
    expect(wrapper.text()).toContain('暂无可展示内容');
    wrapper.unmount();
  });
  it('空媒体不创建预览请求，关闭空值展示后整组隐藏', async () => {
    const fields = [
      { key: 'image', label: '图片', type: 'image' as const },
      { key: 'file', label: '附件', type: 'file' as const },
      { key: 'qr', label: '二维码', type: 'qrcode' as const },
      { key: 'json', label: 'JSON', type: 'json' as const },
    ].map((field) => ({
      ...field,
      displayGroup: { key: 'empty', title: '空值分组' },
    }));
    const data = { image: null, file: '', qr: undefined, json: {} };
    const wrapper = mount(DetailDisplayPanel, {
      props: { entries: buildDetailDisplayEntries(data, fields) },
    });
    expect(wrapper.findAll('[data-test="detail-display-entry"]')).toHaveLength(
      4,
    );
    expect(wrapper.text()).toContain('{}');
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.find('[data-test="detail-display-qrcode"]').exists()).toBe(
      false,
    );
    expect(wrapper.find('[data-test="detail-files"]').exists()).toBe(false);
    await wrapper.setProps({
      entries: buildDetailDisplayEntries(data, fields, fields, false),
    });
    expect(wrapper.find('section').exists()).toBe(false);
    wrapper.unmount();
  });
  it('全部过滤后只显示空状态，不回退原始内容', () => {
    const fields = [{ key: 'privateText', label: '隐藏内容' }];
    const wrapper = mount(DetailDisplayPanel, {
      props: {
        entries: buildDetailDisplayEntries(
          { privateText: '不应展示的原始值' },
          [],
          fields,
        ),
      },
    });
    expect(wrapper.get('[role="status"]').text()).toBe('暂无可展示内容');
    expect(wrapper.text()).not.toContain('不应展示的原始值');
    expect(wrapper.find('section').exists()).toBe(false);
    wrapper.unmount();
  });
});

it('抽屉只用展开且可见的字段排版，长文本独占一行', async () => {
  const entries = buildDetailDisplayEntries({ a: '', b: '长文本', c: '姓名' }, [
    { key: 'a', label: '空项' },
    { key: 'b', label: '说明', type: 'textarea' },
    { key: 'c', label: '姓名', displayGroup: { key: 'basic', title: '基本', defaultExpanded: false } },
  ]);
  const wrapper = mount(DetailDisplayPanel, { props: { entries, hideEmptyValues: true, drawerColumns: 2 } });
  expect(wrapper.vm.layoutFields.map((field) => field.key)).toEqual(['b']);
  expect(wrapper.vm.layoutFields[0]?.fullRow).toBe(true);
  expect(wrapper.get('.detail-grid').attributes('style')).toContain('repeat(2');
  await wrapper.get('[data-test="detail-group-toggle"]').trigger('click');
  expect(wrapper.vm.layoutFields).toHaveLength(2);
  await wrapper.setProps({ hideEmptyValues: false });
  expect(wrapper.vm.layoutFields).toHaveLength(3);
  wrapper.unmount();
});
