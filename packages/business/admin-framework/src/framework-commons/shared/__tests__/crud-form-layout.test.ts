import type { CrudFieldConfig } from '../types';

import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  estimateFormVisualRows,
  getContainerColumnCount,
  getFormFieldColumnSpan,
  getFormGridContentMaxWidth,
  getFormModalRecommendedMaxWidth,
  getSearchContentWidth,
  getWizardNavigationWidth,
  resolveFormColumnCount,
  resolveDetailDrawerLayout,
  resolveFormModalMaxWidth,
  resolveSearchCollapsedCount,
  resolveWizardFormColumns,
  sortFormLayoutFields,
} from '../crud-form-layout';

describe('crud form layout', () => {
  const textField = (key: string): CrudFieldConfig => ({
    key,
    label: key,
    type: 'text',
  });

  it('uses only static layout config for field spans', () => {
    const source = readFileSync(
      'packages/business/admin-framework/src/framework-commons/shared/dynamic-crud-page.vue',
      'utf8',
    );
    const spanClassBlock = source.slice(
      source.indexOf("'md:col-span-2'"),
      source.indexOf(':style=', source.indexOf("'md:col-span-2'")),
    );

    expect(source).toContain('style.gridColumn');
    expect(source).toMatch(
      /'vben-crud-form-item-new-row':\s*!compactFormActive\s*&&\s*field.layoutNewRow/,
    );
    expect(source).toContain('grid-column-start: 1 !important');
    expect(spanClassBlock).toContain('shouldFormItemSpanTwoColumns(field)');
    expect(spanClassBlock).not.toContain('field.type');

    expect(
      getFormFieldColumnSpan(
        { key: 'tags', label: '标签', span: 2, type: 'tags' },
        4,
      ),
    ).toBe(2);
    expect(
      getFormFieldColumnSpan({ key: 'tags', label: '标签', type: 'tags' }, 4),
    ).toBe(1);
    expect(
      getFormFieldColumnSpan(
        { key: 'tags', label: '标签', fullRow: true, type: 'tags' },
        4,
      ),
    ).toBe(4);
  });

  it('keeps fields one column by default while honoring explicit json layout config', () => {
    const source = readFileSync(
      'packages/business/admin-framework/src/framework-commons/shared/dynamic-crud-page.vue',
      'utf8',
    );

    expect(source).toContain(
      "'col-span-full': shouldFormItemSpanFullRow(field)",
    );
    expect(source).toContain(
      "'md:col-span-2': shouldFormItemSpanTwoColumns(field)",
    );
    expect(source).not.toContain('shouldConstrainFormItemWidth');
    expect(source).toContain(
      'maxWidth: toDesignRem(getFormGridContentMaxWidth(formColumnCount.value))',
    );
    expect(source).not.toContain('justify-self-center');
    expect(source).toContain('class="w-full"');
    expect(source).toContain(
      `return \`min(calc(var(--admin-interface-viewport-width, 100vw) * 0.8), \${resolvedModalMaxWidthPx.value}px)\``,
    );

    const defaultJsonField: CrudFieldConfig = {
      key: 'exInfo',
      label: '扩展信息',
      type: 'json',
    };
    const explicitWideJsonField: CrudFieldConfig = {
      fullRow: true,
      key: 'exInfo',
      label: '扩展信息',
      span: -1,
      type: 'json',
    };
    const fullRowJsonField: CrudFieldConfig = {
      fullRow: true,
      key: 'config',
      label: '配置',
      type: 'json',
    };
    const fullRowWithSpanJsonField: CrudFieldConfig = {
      fullRow: true,
      key: 'config',
      label: '配置',
      span: 2,
      type: 'json',
    };

    expect(getFormFieldColumnSpan(defaultJsonField, 4)).toBe(1);
    expect(getFormFieldColumnSpan(explicitWideJsonField, 4)).toBe(4);
    expect(getFormFieldColumnSpan(fullRowJsonField, 4)).toBe(4);
    expect(getFormFieldColumnSpan(fullRowWithSpanJsonField, 4)).toBe(4);
    expect(getFormFieldColumnSpan(textField('name'), 4)).toBe(1);
  });

  it('uses the current content-form modal width cap and full-width controls', () => {
    const source = readFileSync(
      'packages/business/admin-framework/src/framework-commons/shared/dynamic-crud-page.vue',
      'utf8',
    );

    expect(source).toContain(
      "const DEFAULT_CRUD_MODAL_WIDTH = 'min(80vw, 80rem)'",
    );
    expect(source).toContain('viewportWidth.value * 0.8');
    expect(source).toContain('DEFAULT_CONTENT_MODAL_MAX_HEIGHT');
    expect(source).toContain('DEFAULT_CONTENT_MODAL_BODY_STYLE');
    expect(source).toContain(':body-style="formModalBodyStyle"');
    expect(source).toContain(':body-style="detailModalBodyStyle"');
    expect(source).toContain(':mask-closable="false"');
    expect(source).not.toContain('min(70vw');
    expect(source).not.toContain('max-w-[480px]');
    expect(source).not.toContain('justify-self-center');
    expect(source).toContain('<Input.TextArea');
    expect(source).toContain('class="w-full"');
  });

  it('uses the shared organization selector and its bounded popup for query and form fields', () => {
    const crudSource = readFileSync(
      'packages/business/admin-framework/src/framework-commons/shared/dynamic-crud-page.vue',
      'utf8',
    );
    const selectorSource = readFileSync(
      'packages/business/admin-framework/src/framework-commons/shared/user-org-selector.vue',
      'utf8',
    );

    expect(crudSource.match(/<UserOrgSelector/g)).toHaveLength(2);
    expect(crudSource.match(/load-on-initial-value/g)).toHaveLength(2);
    expect(
      crudSource.match(
        /:selectable-types="\[\s*(?:item\.)?field\.type === 'user-tree-select' \? 'user' : 'org',?\s*\]"/g,
      ),
    ).toHaveLength(2);
    expect(selectorSource).toContain(
      ':popup-class-name="`user-org-selector__dropdown ${dropdownClass}`"',
    );
    expect(selectorSource).toContain(
      'max-width: min(40rem, calc(100vw - 2rem));',
    );
    expect(selectorSource).toContain('white-space: nowrap;');
  });

  it('caps the default detail modal while preserving an explicit page override', () => {
    const helpers = readFileSync(
      'packages/business/admin-framework/src/framework-commons/shared/config-helpers.ts',
      'utf8',
    );
    const source = readFileSync(
      'packages/business/admin-framework/src/framework-commons/shared/dynamic-crud-page.vue',
      'utf8',
    );

    expect(helpers).toContain(
      "DEFAULT_DETAIL_MODAL_WIDTH = 'min(80vw, 67.5rem)'",
    );
    expect(source).toContain(
      'getConfiguredModalMaxWidthPx(detailModalConfig.value?.modalMaxWidth',
    );
    expect(source).not.toContain("detailModalConfig?.modalMaxWidth || '80vw'");
  });

  it('keeps the detail empty-value switch in the title action area', () => {
    const source = readFileSync(
      'packages/business/admin-framework/src/framework-commons/shared/dynamic-crud-page.vue',
      'utf8',
    );
    const detailTitleStart = source.lastIndexOf('<template #title>');
    const detailTitle = source.slice(
      detailTitleStart,
      source.indexOf('</template>', detailTitleStart),
    );

    expect(detailTitle).toContain('class="vben-crud-modal-title"');
    expect(detailTitle).toMatch(/>\s*不展示空值\s*<\/Checkbox>/);
    expect(source).toContain('const actionResultHideEmptyValues = ref(true)');
  });

  it('shows concise group-toggle labels from the actual default expansion state', () => {
    const source = readFileSync(
      'packages/business/admin-framework/src/framework-commons/shared/dynamic-crud-page.vue',
      'utf8',
    );
    expect(source).toContain(
      "(pageDisplayGroupExpandedRows[groupKey] ?? 'all') === 'all'",
    );
    expect(source).toContain("? '收起' : '展开'");
    expect(source).not.toContain("'展开全部'");
  });

  it('uses one shared content grid boundary for compact and full-row fields', () => {
    expect(getFormGridContentMaxWidth(1)).toBe(480);
    expect(getFormGridContentMaxWidth(2)).toBe(976);
    expect(getFormGridContentMaxWidth(3)).toBe(1472);
  });

  it('keeps modal width recommendations monotonic by form column count', () => {
    expect(getFormModalRecommendedMaxWidth(1)).toBe(560);
    expect(getFormModalRecommendedMaxWidth(2)).toBe(960);
    expect(getFormModalRecommendedMaxWidth(3)).toBe(1120);
    expect(getFormModalRecommendedMaxWidth(4)).toBe(1280);
    expect(getFormModalRecommendedMaxWidth(5)).toBe(1480);
  });

  it('shrinks a non-strict modal with the effective form column count', () => {
    expect(
      resolveFormModalMaxWidth({
        configuredMaxWidth: 960,
        recommendedWidth: getFormModalRecommendedMaxWidth(1),
      }),
    ).toBe(560);
    expect(
      resolveFormModalMaxWidth({
        configuredMaxWidth: 960,
        recommendedWidth: getFormModalRecommendedMaxWidth(2),
      }),
    ).toBe(960);
    expect(
      resolveFormModalMaxWidth({
        configuredMaxWidth: 960,
        recommendedWidth: getFormModalRecommendedMaxWidth(1),
      }),
    ).toBe(560);
    expect(
      resolveFormModalMaxWidth({
        configuredMaxWidth: 960,
        recommendedWidth: getFormModalRecommendedMaxWidth(1),
        strict: true,
      }),
    ).toBe(960);
  });

  it('treats the saved modal maximum width as a content-width cap', () => {
    const source = readFileSync(
      'packages/business/admin-framework/src/framework-commons/shared/dynamic-crud-page.vue',
      'utf8',
    );

    expect(source).toContain('const configuredFormModalWidth = computed(');
    expect(source).toContain(
      'configuredMaxWidth: isDefaultCrudModalWidth(configuredWidth)',
    );
    expect(source).toContain('maxWidth: modalMaxWidth.value');
    expect(source).not.toContain(
      'activeFormModalConfig.value?.modalMaxWidth || modalMaxWidth.value',
    );
  });

  it('分步导航扩展弹窗时保留普通表单多列，并只在视口不足时回落', () => {
    const navigation = getWizardNavigationWidth(true, 1440);
    expect(navigation).toBe(168);
    expect(resolveWizardFormColumns(3, 1120, 1440, navigation)).toBe(3);
    expect(resolveWizardFormColumns(3, 1120, 1000, navigation)).toBe(3);
    expect(resolveWizardFormColumns(3, 1120, 950, navigation)).toBe(2);
    expect(resolveWizardFormColumns(1, 560, 1440, navigation)).toBe(1);
    expect(getWizardNavigationWidth(true, 760)).toBe(0);
    expect(resolveWizardFormColumns(1, 560, 760, 0)).toBe(1);
    expect(getWizardNavigationWidth(false, 1440)).toBe(0);
  });

  it('caps form columns at three on desktop-width modals', () => {
    expect(
      resolveFormColumnCount({
        fields: Array.from({ length: 24 }, (_, index) =>
          textField(`field${index}`),
        ),
        modalAvailableWidth: 1280,
        viewportHeight: 900,
        viewportWidth: 1440,
      }),
    ).toBe(3);
  });

  it('falls back through the recommended width tiers when the modal is too narrow', () => {
    expect(
      resolveFormColumnCount({
        fields: Array.from({ length: 24 }, (_, index) =>
          textField(`field${index}`),
        ),
        modalAvailableWidth: 1008,
        viewportHeight: 900,
        viewportWidth: 1440,
      }),
    ).toBe(2);
    expect(
      resolveFormColumnCount({
        fields: Array.from({ length: 24 }, (_, index) =>
          textField(`field${index}`),
        ),
        modalAvailableWidth: 1120,
        viewportHeight: 900,
        viewportWidth: 1440,
      }),
    ).toBe(3);
    expect(
      resolveFormColumnCount({
        fields: Array.from({ length: 24 }, (_, index) =>
          textField(`field${index}`),
        ),
        modalAvailableWidth: 1280,
        viewportHeight: 900,
        viewportWidth: 1440,
      }),
    ).toBe(3);
  });

  it('keeps a nine-field form single-column on a narrow viewport', () => {
    expect(
      resolveFormColumnCount({
        fields: Array.from({ length: 9 }, (_, index) =>
          textField(`field${index}`),
        ),
        modalAvailableWidth: 608,
        viewportHeight: 900,
        viewportWidth: 760,
      }),
    ).toBe(1);
  });

  it('allows pages to cap create and edit form columns explicitly', () => {
    expect(
      resolveFormColumnCount({
        configuredMaxColumns: 3,
        fields: Array.from({ length: 40 }, (_, index) =>
          textField(`field${index}`),
        ),
        modalAvailableWidth: 1280,
        viewportHeight: 900,
        viewportWidth: 2560,
      }),
    ).toBe(3);
  });

  it('keeps compact create and edit forms at three visual rows where possible', () => {
    expect(
      resolveFormColumnCount({
        fields: Array.from({ length: 8 }, (_, index) =>
          textField(`field${index}`),
        ),
        modalAvailableWidth: 960,
        viewportHeight: 900,
        viewportWidth: 1440,
      }),
    ).toBe(2);
    expect(
      estimateFormVisualRows(
        Array.from({ length: 8 }, (_, index) => textField(`field${index}`)),
        2,
      ),
    ).toBe(4);
  });

  it('calculates query columns from the search panel width', () => {
    expect(getContainerColumnCount(279)).toBe(1);
    expect(getContainerColumnCount(280)).toBe(1);
    expect(getContainerColumnCount(576)).toBe(2);
    expect(getContainerColumnCount(872)).toBe(3);
    expect(getContainerColumnCount(2400)).toBe(7);
    expect(getContainerColumnCount(getSearchContentWidth(1168, 16, 16))).toBe(3);
  });

  it('fills collapsed query fields before the action column', () => {
    expect(resolveSearchCollapsedCount(12, 4, 3)).toBe(3);
    expect(resolveSearchCollapsedCount(12, 4, 4)).toBe(7);
    expect(resolveSearchCollapsedCount(12, 4, 5)).toBe(7);
    expect(resolveSearchCollapsedCount(12, 7, 3)).toBe(6);
  });

  it('shows all query fields when there are not enough fields to fill the action row', () => {
    expect(resolveSearchCollapsedCount(5, 4, 4)).toBe(5);
    expect(resolveSearchCollapsedCount(2, 4, 4)).toBe(2);
    expect(resolveSearchCollapsedCount(8, 1, 4)).toBe(4);
  });

  it('keeps source order unless static layout group or order config says otherwise', () => {
    const fields: CrudFieldConfig[] = [
      { key: 'name', label: '名称', layoutGroup: 'basic', type: 'text' },
      {
        key: 'enabled',
        label: '是否启用',
        layoutGroup: 'basic',
        type: 'switch',
      },
      { key: 'code', label: '编码', layoutGroup: 'basic', type: 'text' },
      {
        key: 'editable',
        label: '是否可编辑',
        layoutGroup: 'basic',
        type: 'switch',
      },
    ];

    expect(sortFormLayoutFields(fields).map((field) => field.key)).toEqual([
      'name',
      'enabled',
      'code',
      'editable',
    ]);
  });

  it('uses declared group order and static field order when sorting fields', () => {
    const fields: CrudFieldConfig[] = [
      { key: 'name', label: '名称', layoutGroup: 'basic', type: 'text' },
      {
        key: 'enabled',
        label: '是否启用',
        layoutGroup: 'basic',
        layoutNewRow: true,
        type: 'switch',
      },
      { key: 'code', label: '编码', layoutGroup: 'basic', type: 'text' },
      {
        key: 'editable',
        label: '是否可编辑',
        layoutGroup: 'basic',
        layoutOrder: 0.5,
        type: 'switch',
      },
      {
        key: 'ownerId',
        label: '所有者',
        layoutGroup: 'ownership',
        type: 'select',
      },
    ];

    expect(sortFormLayoutFields(fields).map((field) => field.key)).toEqual([
      'name',
      'editable',
      'enabled',
      'code',
      'ownerId',
    ]);
  });

  it('按静态组顺序及未分组字段的显式顺序排列', () => {
    const fields: CrudFieldConfig[] = [
      {
        key: 'audit',
        label: '审计',
        layoutGroup: 'audit',
        layoutGroupOrder: 30,
      },
      {
        key: 'time',
        label: '业务时间',
        layoutGroup: 'basic',
        layoutOrder: 30,
        layoutGroupOrder: 10,
      },
      {
        key: 'tenant',
        label: '租户',
        layoutGroup: 'basic',
        layoutOrder: 10,
        layoutGroupOrder: 10,
      },
      { key: 'remark', label: '备注', layoutOrder: 20 },
      { key: 'name', label: '名称', layoutOrder: 10 },
    ];

    expect(sortFormLayoutFields(fields).map((field) => field.key)).toEqual([
      'tenant',
      'time',
      'audit',
      'name',
      'remark',
    ]);
  });

  it('组顺序相同时保持两个分组连续', () => {
    const fields: CrudFieldConfig[] = [
      {
        key: 'a2',
        label: 'A2',
        layoutGroup: 'a',
        layoutGroupOrder: 10,
        layoutOrder: 20,
      },
      {
        key: 'b1',
        label: 'B1',
        layoutGroup: 'b',
        layoutGroupOrder: 10,
        layoutOrder: 10,
      },
      {
        key: 'a1',
        label: 'A1',
        layoutGroup: 'a',
        layoutGroupOrder: 10,
        layoutOrder: 10,
      },
    ];
    expect(sortFormLayoutFields(fields).map((field) => field.key)).toEqual([
      'a1',
      'a2',
      'b1',
    ]);
  });
});


describe('detail drawer width and height planning',()=>{
  function layout(count:number, overrides:Record<string,unknown>={}){
    return resolveDetailDrawerLayout({
      fields:Array.from({length:count},(_,i)=>({key:String(i),label:'Name'})),
      actionCount:0,viewportWidth:1800,viewportHeight:1080,rootSize:16,
      ...overrides,
    });
  }
  it('prefers one column, increases only for height pressure, never exceeds three',()=>{
    expect(layout(14)).toEqual({columns:1,width:'35rem'});
    expect(layout(18)).toEqual({columns:2,width:'60rem'});
    expect(layout(40)).toEqual({columns:3,width:'67.5rem'});
    expect(layout(100)).toEqual({columns:3,width:'67.5rem'});
    expect(layout(20,{viewportHeight:1440}).columns).toBe(1);
  });
  it('keeps width between 25% and 60% of the viewport',()=>{
    expect(layout(5,{viewportWidth:400})).toEqual({columns:1,width:'15rem'});
    expect(layout(5,{viewportWidth:3000})).toEqual({columns:1,width:'46.875rem'});
    expect(layout(100,{configuredMaxWidth:480})).toEqual({columns:2,width:'30rem'});
    expect(layout(100,{configuredMaxColumns:5}).columns).toBe(3);
  });
  it('accounts for real text, images and action footer without changing edit layout',()=>{
    const fields=Array.from({length:10},(_,i)=>({key:String(i),label:'Image',type:'image' as const}));
    const content=Object.fromEntries(fields.map(field=>[field.key,{text:'',imageCount:1}]));
    expect(layout(10).columns).toBe(1);
    expect(layout(10,{fields,content}).columns).toBe(2);
    const textFields=Array.from({length:4},(_,i)=>({key:String(i),label:'Description',fullRow:true}));
    const long=Object.fromEntries(textFields.map(field=>[field.key,{text:'x'.repeat(800),expanded:true}]));
    expect(layout(4,{fields:textFields,content:long}).columns).toBe(2);
    expect(layout(100,{configuredMaxColumns:1}).columns).toBe(1);
  });
});
