import type { CrudFieldConfig, CrudPageDisplayConfig } from '../types';

import { readFileSync } from 'node:fs';

import { mount } from '@vue/test-utils';
import { Radio } from 'ant-design-vue';
import { describe, expect, it } from 'vitest';

import Cell from '../list-beautify-cell.vue';
import {
  getListBeautifyPreset,
  getListNameInitial,
  isCrudEmptyTableCellPlaceholder,
  LIST_BEAUTIFY_COLORS,
  LIST_BEAUTIFY_STYLES,
  resolveListBeautifyMode,
} from '../list-beautify';
import { resolveCrudPageDisplayDefaults } from '../crud-page-display';
import { readDisplayRem, saveDisplayRem } from '../page-display-rem';
import { parseSettingsPatch } from '../page-display-agent';
import ListSettings from '../page-display-settings-list-tab-v2.vue';
import ColumnSettings from '../page-display-settings-v2-property-panel.vue';

describe('列表自动标签化', () => {
  const status: CrudFieldConfig = {
    key: 'status',
    label: '合作状态',
    type: 'select',
    options: [
      { label: '合作中', value: 'active' },
      { label: '暂停', value: 'paused' },
    ],
  };
  const resolve = (field: CrudFieldConfig, extra = {}) =>
    resolveListBeautifyMode({ title: field.label, field, ...extra });

  it('默认仅标签化名称及有限选项，不按字段名猜测有限状态', () => {
    expect(resolve(status)).toBe('tag');
    expect(
      resolve({ key: 'active', label: '有效', valueType: 'boolean' }),
    ).toBe('tag');
    expect(resolve({ key: 'x', label: '姓名' })).toBe('name');
    expect(resolve({ key: 'x', label: '用户名' })).toBe('name');
    expect(resolve({ key: 'x', label: '名称' })).toBe('name');
    expect(resolve({ key: 'x', label: '客户名称' })).toBe('name');
    for (const label of ['所属组织', '联系人姓名', '用户名', '业务部门', '合作机构', '集团公司', '门店员工', '项目 成员']) {
      expect(resolve({ key: 'x', label }), label).toBe('name');
    }
    expect(resolve({ key: 'name', label: '普通字段' })).toBe('none');
    expect(resolve({ key: 'status', label: '状态说明' })).toBe('none');
    expect(resolve({ key: 'amount', label: '金额', type: 'number' })).toBe(
      'none',
    );
    expect(resolve({ ...status, label: '状态名称' })).toBe('tag');
    const loader = Object.assign(async () => [], {
      optionSource: 'dictionary' as const,
    });
    expect(resolve({ key: 'dict', label: '类型', loadOptions: loader })).toBe(
      'tag',
    );
    expect(
      resolve({
        key: 'remote',
        label: '关联对象',
        type: 'select',
        loadOptions: async () => [],
      }),
    ).toBe('none');
  });

  it('总关闭保留原展示，列显式开启优先，普通标量可单独开启', () => {
    expect(resolve(status, { listDisplay: 'off' })).toBe('none');
    expect(resolve(status, { listDisplay: 'off', columnDisplay: 'on' })).toBe(
      'tag',
    );
    expect(
      resolve({ key: 'memo', label: '备注' }, { columnDisplay: 'on' }),
    ).toBe('tag');
    expect(
      resolve(
        { key: 'name', label: '名称' },
        { listDisplay: 'off', columnDisplay: 'on' },
      ),
    ).toBe('name');
  });

  it('固定40套组合，输入类型和边界不混淆，同列同值跨重排稳定', () => {
    expect(LIST_BEAUTIFY_COLORS).toHaveLength(10);
    expect(LIST_BEAUTIFY_STYLES).toHaveLength(4);
    const values = ['active', 'paused', '0', 0, true, false] as const;
    const mapping = new Map(
      values.map((value) => [
        value,
        getListBeautifyPreset('合作状态', value, 'enum'),
      ]),
    );
    for (const value of [...values].reverse()) {
      expect(getListBeautifyPreset(' 合作状态 ', value, 'enum')).toEqual(
        mapping.get(value),
      );
    }
    expect(getListBeautifyPreset('合作状态', '0', 'enum').index).not.toBe(
      getListBeautifyPreset('合作状态', 0, 'enum').index,
    );
    const seen = new Set(
      Array.from({ length: 2000 }, (_, index) => [
        getListBeautifyPreset('名称', `值${index}`, 'other').index,
        getListBeautifyPreset(
          '处理状态',
          { value: index, label: '等待中' },
          'enum',
        ).index,
        getListBeautifyPreset(
          '处理状态',
          { value: index, label: '处理成功' },
          'enum',
        ).index,
        getListBeautifyPreset(
          '处理状态',
          { value: index, label: '处理失败' },
          'enum',
        ).index,
      ]).flat(),
    );
    expect(seen.size).toBe(40);
    expect(() => getListBeautifyPreset(' ', true, 'boolean')).toThrow(
      '非空列名',
    );
  });

  it('布尔真绿假中性使用固定语义描述，不随列名变化，布尔编码枚举仍走哈希', async () => {
    expect(getListBeautifyPreset('有效', true, 'boolean')).toEqual(
      getListBeautifyPreset('是否认证', true, 'boolean'),
    );
    expect(getListBeautifyPreset('有效', false, 'boolean')).toEqual(
      getListBeautifyPreset('是否认证', false, 'boolean'),
    );
    expect(getListBeautifyPreset('有效', true, 'boolean')).toMatchObject({
      booleanValue: true,
      filled: true,
      dotted: true,
    });
    expect(
      getListBeautifyPreset('有效', true, 'boolean').index,
    ).toBeUndefined();
    expect(getListBeautifyPreset('两态枚举', true, 'enum').index).toBeTypeOf(
      'number',
    );
    expect(
      getListBeautifyPreset('两态枚举', true, 'enum').booleanValue,
    ).toBeUndefined();
    expect(() => getListBeautifyPreset('有效', 'true', 'boolean')).toThrow(
      '真实布尔值',
    );
    const wrapper = mount(Cell, {
      props: { title: '有效', columnType: 'boolean', value: true },
    });
    expect(wrapper.text()).toBe('是');
    expect(
      wrapper
        .get('[data-beautify-boolean]')
        .attributes('data-beautify-boolean'),
    ).toBe('true');
    expect(wrapper.find('[data-beautify-preset]').exists()).toBe(false);
    await wrapper.setProps({ value: false, title: '是否认证' });
    expect(wrapper.text()).toBe('否');
    expect(
      wrapper
        .get('[data-beautify-boolean]')
        .attributes('data-beautify-boolean'),
    ).toBe('false');
    wrapper.unmount();
  });

  it('枚举字典状态标签必带点，普通other强制标签不带点', () => {
    for (let value = 0; value < 20; value += 1) {
      expect(getListBeautifyPreset('合作状态', value, 'enum').dotted).toBe(
        true,
      );
      expect(
        getListBeautifyPreset('审核状态', value, 'dictionary').dotted,
      ).toBe(true);
      expect(getListBeautifyPreset('备注', value, 'other').dotted).toBe(false);
      expect(getListBeautifyPreset('处理状态', value, 'other').dotted).toBe(
        false,
      );
    }
    expect(
      resolveListBeautifyMode({ title: '状态', columnType: 'other' }),
    ).toBe('none');
    expect(
      resolveListBeautifyMode({
        title: '状态',
        columnType: 'other',
        columnDisplay: 'on',
      }),
    ).toBe('tag');
  });

  it('状态包含成功、失败或错误时选择独立色系，失败错误优先，普通类型不靠文案变状态', async () => {
    for (const [label, tone] of [
      ['xx成功xx', 'success'],
      ['xx失败xx', 'failure'],
      ['xx错误xxx', 'failure'],
      ['成功回调发生错误', 'failure'],
      ['待处理', 'normal'],
      ['尚未成功', 'normal'],
    ] as const) {
      const preset = getListBeautifyPreset(
        '处理状态',
        { value: 1, label },
        'dictionary',
      );
      expect(preset.tone).toBe(tone);
      expect(preset.dotted).toBe(true);
      const pools = {
        normal: [0, 1, 2, 9],
        success: [3, 4],
        failure: [5, 6, 7, 8],
      };
      expect(pools[tone]).toContain(preset.colorIndex);
    }
    expect(getListBeautifyPreset('类型', '操作失败', 'enum').tone).toBe(
      'normal',
    );
    expect(getListBeautifyPreset('类型', '操作失败', 'enum').dotted).toBe(
      false,
    );
    expect(getListBeautifyPreset('类型', '操作成功', 'dictionary').dotted).toBe(
      false,
    );
    expect(
      getListBeautifyPreset(
        '处理状态',
        { value: 1, label: '支付成功' },
        'dictionary',
      ).index,
    ).toBe(
      getListBeautifyPreset(
        '处理状态',
        { value: 1, label: '审核成功' },
        'dictionary',
      ).index,
    );
    const wrapper = mount(Cell, {
      props: {
        title: '处理状态',
        columnType: 'dictionary',
        value: 1,
        options: [{ value: 1, label: '订单处理中发生错误' }],
      },
    });
    expect(
      wrapper.get('[data-beautify-tone]').attributes('data-beautify-tone'),
    ).toBe('failure');
    expect(wrapper.text()).toBe('订单处理中发生错误');
    wrapper.unmount();
  });

  it('按常见习惯识别状态，否定、待处理和无错误不误标色', () => {
    const cases = {
      审核通过: 'success',
      处理完成: 'success',
      系统正常: 'success',
      已生效: 'success',
      服务异常: 'failure',
      审核拒绝: 'failure',
      请求超时: 'failure',
      审核不通过: 'failure',
      待审核: 'normal',
      未完成: 'normal',
      尚未成功: 'normal',
      没有成功: 'normal',
      未生效: 'normal',
      无错误: 'normal',
      未过期: 'normal',
      已关闭: 'normal',
      已取消: 'normal',
      AuditApproved: 'success',
      AuditRejected: 'failure',
      PendingApproval: 'normal',
      NO_ERROR: 'normal',
    } as const;
    for (const [label, tone] of Object.entries(cases)) {
      expect(
        getListBeautifyPreset('流程状态', { value: label, label }, 'enum').tone,
        label,
      ).toBe(tone);
    }
  });

  it('标签文字沿用列表列的行数策略，未传时不改变换行', async () => {
    const wrapper = mount(Cell, {
      props: { title: '姓名', value: '一段很长的姓名' },
    });
    expect(wrapper.get('.list-beautify-label').classes()).not.toContain(
      'list-beautify-label-clamped',
    );
    await wrapper.setProps({ maxLines: 1 });
    expect(wrapper.get('.list-beautify-label').classes()).toContain(
      'list-beautify-label-clamped',
    );
    expect(
      wrapper.get('.list-beautify-label').element.style.getPropertyValue(
        '--list-beautify-lines',
      ),
    ).toBe('1');
    await wrapper.setProps({ maxLines: 3 });
    expect(
      wrapper.get('.list-beautify-label').element.style.getPropertyValue(
        '--list-beautify-lines',
      ),
    ).toBe('3');
    await wrapper.setProps({ maxLines: undefined });
    expect(wrapper.get('.list-beautify-label').classes()).not.toContain(
      'list-beautify-label-clamped',
    );
    wrapper.unmount();
  });

  it('名称标签的首字仅用于界面，导出保留不带首字的原展示文本', () => {
    const source = readFileSync(__dirname + '/../dynamic-crud-page.vue', 'utf8');
    const start = source.indexOf('function formatExportCellValue');
    const end = source.indexOf('function buildListQueryParams', start);
    const exportFn = source.slice(start, end);
    expect(exportFn).toContain('getCellDisplayText(field, value)');
    expect(exportFn).not.toContain('getListNameInitial');
    expect(exportFn).not.toContain('ListBeautifyCell');
  });

  it('列表把原有行列数传给标签，并给标签单元格补完整文本悬停提示', () => {
    const source = readFileSync(__dirname + '/../dynamic-crud-page.vue', 'utf8');
    expect(source).toContain('maxLines: cellTextLines(field),');
    expect(source).toContain('overlay-class-name="vben-crud-cell-tooltip"');
    expect(source).toContain('getCellTooltipText(');
  });

  it('多值沿用前三项和剩余数量的摘要，不裁剪原始数组', () => {
    const values = ['a', 'b', 'c', 'd', 'e'];
    const wrapper = mount(Cell, { props: { title: '类型', value: values, columnType: 'enum' } });
    expect(wrapper.findAll('.list-beautify-tag')).toHaveLength(3);
    expect(wrapper.get('.list-beautify-overflow').text()).toBe('+2');
    expect(values).toEqual(['a', 'b', 'c', 'd', 'e']);
    wrapper.unmount();
  });

  it('首字按可见字素取，名称仍完整且同名保持同色', async () => {
    expect(getListNameInitial(' 👨‍👩‍👧‍👦家庭 ')).toBe('👨‍👩‍👧‍👦');
    expect(getListNameInitial('e\u0301clair')).toBe('e\u0301');
    const wrapper = mount(Cell, {
      props: { title: '姓名', value: '柠檬放映室' },
    });
    expect(wrapper.get('.list-beautify-initial').text()).toBe('柠');
    expect(wrapper.get('.list-beautify-label').text()).toBe('柠檬放映室');
    const color = wrapper
      .get('[data-beautify-color]')
      .attributes('data-beautify-color');
    await wrapper.setProps({ value: '其他客户' });
    await wrapper.setProps({ value: '柠檬放映室' });
    expect(
      wrapper.get('[data-beautify-color]').attributes('data-beautify-color'),
    ).toBe(color);
    wrapper.unmount();
  });

  it('两态枚举、多值和布尔保留文案；空值和加载不伪造标签', async () => {
    const wrapper = mount(Cell, {
      props: {
        title: status.label,
        field: status,
        value: ['active', 'paused'],
      },
    });
    expect(
      wrapper.findAll('.list-beautify-tag').map((item) => item.text()),
    ).toEqual(['合作中', '暂停']);
    const firstPreset = wrapper
      .get('[data-beautify-preset]')
      .attributes('data-beautify-preset');
    await wrapper.setProps({
      options: [{ value: 'active', label: '正在合作' }],
      value: 'active',
    });
    expect(wrapper.text()).toBe('正在合作');
    expect(
      wrapper.get('[data-beautify-preset]').attributes('data-beautify-preset'),
    ).toBe(firstPreset);
    await wrapper.setProps({
      field: { key: 'valid', label: '有效', valueType: 'boolean' },
      value: false,
    });
    expect(wrapper.text()).toBe('否');
    expect(wrapper.find('.list-beautify-tag').exists()).toBe(true);
    await wrapper.setProps({ value: null });
    expect(wrapper.text()).toBe('-');
    expect(wrapper.find('.list-beautify-tag').exists()).toBe(false);
    await wrapper.setProps({ value: false, loading: true });
    expect(wrapper.find('.list-beautify-tag').exists()).toBe(false);
    wrapper.unmount();
  });

  it.each([null, undefined, '', '   ', '-'])('空值 %s 在格式化及插槽前显示普通短横线', async (value) => {
    for (const props of [
      { title: '生命周期', field: status },
      { title: '客户名称' },
      { title: '备注', columnDisplay: 'on' as const },
      { title: '是否有效', columnType: 'boolean' as const },
    ]) {
      const wrapper = mount(Cell, {
        props: { ...props, value, formatValue: () => '不应调用空值格式化' },
        slots: { default: '<b>不应渲染空值插槽</b>' },
      });
      expect(wrapper.text()).toBe('-');
      expect(wrapper.find('.list-beautify').exists()).toBe(false);
      expect(wrapper.find('b').exists()).toBe(false);
      wrapper.unmount();
    }
  });

  it('格式化后的短横线不装饰，数字零及布尔否继续正常标签化', async () => {
    const wrapper = mount(Cell, {
      props: { title: status.label, field: status, value: 'missing', formatValue: () => '-' },
    });
    expect(wrapper.text()).toBe('-');
    expect(wrapper.find('.list-beautify').exists()).toBe(false);
    await wrapper.setProps({ value: 0, formatValue: undefined });
    expect(wrapper.get('.list-beautify-label').text()).toBe('0');
    await wrapper.setProps({ value: false, columnType: 'boolean', field: { key: 'valid', label: '有效', valueType: 'boolean' } });
    expect(wrapper.get('.list-beautify-label').text()).toBe('否');
    wrapper.unmount();
  });

  it('只读装饰保留链接插槽，关闭不包装，复杂值不强制装饰', async () => {
    const wrapper = mount(Cell, {
      props: { title: '名称', value: '公司', listDisplay: 'off' },
      slots: { default: '<a href="/detail">公司</a>' },
    });
    expect(wrapper.find('.list-beautify').exists()).toBe(false);
    await wrapper.setProps({ columnDisplay: 'on' });
    expect(wrapper.get('.list-beautify-label a').attributes('href')).toBe(
      '/detail',
    );
    await wrapper.setProps({ value: { secret: '不应变标签' } });
    expect(wrapper.find('.list-beautify').exists()).toBe(false);
    wrapper.unmount();
  });

  it('未配置时缺省，新配置经保存序列化与尺寸回读保持优先级', () => {
    expect(resolveCrudPageDisplayDefaults().list?.taggingDisplay).toBe(
      'default',
    );
    const input: CrudPageDisplayConfig = {
      version: 1,
      list: {
        taggingDisplay: 'off',
        headers: [{ key: 'status', taggingDisplay: 'on', width: 12 }],
      },
    };
    const restored = readDisplayRem(
      JSON.parse(JSON.stringify(saveDisplayRem(input))),
      16,
    );
    expect(restored.list?.taggingDisplay).toBe('off');
    expect(restored.list?.headers[0]?.taggingDisplay).toBe('on');
    expect(
      resolve(status, {
        listDisplay: restored.list?.taggingDisplay,
        columnDisplay: restored.list?.headers[0]?.taggingDisplay,
      }),
    ).toBe('tag');
    expect(parseSettingsPatch('list', '{"taggingDisplay":"off"}')).toEqual({
      taggingDisplay: 'off',
    });
    expect(parseSettingsPatch('column', '{"taggingDisplay":"on"}')).toEqual({
      taggingDisplay: 'on',
    });
    expect(() =>
      parseSettingsPatch('list', '{"taggingDisplay":"on"}'),
    ).toThrow();
    expect(() =>
      parseSettingsPatch('column', '{"taggingDisplay":"off"}'),
    ).toThrow();
    expect(() =>
      parseSettingsPatch('field', '{"taggingDisplay":"on"}'),
    ).toThrow();
    expect(() =>
      parseSettingsPatch('list', '{"beautifyDisplay":"off"}'),
    ).toThrow();
    expect(() =>
      parseSettingsPatch('column', '{"beautifyDisplay":"on"}'),
    ).toThrow();
  });

  it('列表与每列面板展示正确选项并只发送补丁，不突变父配置', async () => {
    const config = { headers: [], taggingDisplay: 'default' as const };
    const list = mount(ListSettings, {
      props: { config, headers: [], previewLabel: (item) => item.key },
    });
    const group = list
      .findAllComponents(Radio.Group)
      .find((item) => item.attributes('aria-label') === '列表标签化显示')!;
    expect(group.props('optionType')).toBe('button');
    expect(group.props('buttonStyle')).toBe('solid');
    expect(group.props('options')).toEqual([
      { label: '默认', value: 'default' },
      { label: '关闭', value: 'off' },
    ]);
    group.vm.$emit('update:value', 'off');
    expect(list.emitted('update:config')?.at(-1)?.[0]).toMatchObject({
      taggingDisplay: 'off',
    });
    expect(config.taggingDisplay).toBe('default');
    const column = mount(ColumnSettings, {
      props: {
        fieldOptions: [],
        roleOptions: [],
        title: '合作状态',
        kind: 'field',
        view: 'list',
        item: { key: 'status' },
      },
    });
    const setting = column
      .findAllComponents(Radio.Group)
      .find((item) => item.attributes('aria-label') === '字段标签化显示')!;
    expect(setting.props('optionType')).toBe('button');
    expect(setting.props('buttonStyle')).toBe('solid');
    expect(setting.props('options')).toEqual([
      { label: '默认', value: 'default' },
      { label: '开启', value: 'on' },
    ]);
    setting.vm.$emit('update:value', 'on');
    expect(column.emitted('patch')?.at(-1)).toEqual([
      { taggingDisplay: 'on' },
    ]);
    await column.setProps({ view: 'edit' });
    expect(column.find('[aria-label="字段标签化显示"]').exists()).toBe(false);
    column.unmount();
    list.unmount();
  });
});

describe('表格通用空值占位符', () => {
  it('租户虚拟列不因没有同名字段值而提前显示短横线', () => {
    const field: CrudFieldConfig = {
      key: '__tenant',
      label: '归属租户',
      type: 'tenant',
    };
    expect(isCrudEmptyTableCellPlaceholder(field, undefined)).toBe(false);
    expect(isCrudEmptyTableCellPlaceholder(field, '')).toBe(false);
    expect(isCrudEmptyTableCellPlaceholder({ key: 'name', label: '名称' }, undefined)).toBe(true);
    expect(isCrudEmptyTableCellPlaceholder({ key: 'name', label: '名称' }, '-')).toBe(true);
    expect(isCrudEmptyTableCellPlaceholder({ key: 'name', label: '名称' }, '优鲸文化')).toBe(false);
  });
});
