import type {
  CrudFieldConfig,
  CrudPageConfig,
} from '@levin/admin-framework/framework-commons/shared/types';
import type { Ref } from 'vue';
import { ref } from 'vue';
import { orgPageCrudConfig } from '../org/config';

export const pageMeta = {
  name: 'OrgStructure',
  title: '组织机构',
  description: '按上级组织、层级及直属成员查看组织机构。',
} as const;

export function createStructureCrudConfig({
  counts = ref(new Map<string, number>()),
  depths = ref(new Map<string, number>()),
  canReadMembers = () => false,
}: {
  counts?: Ref<Map<string, number>>;
  depths?: Ref<Map<string, number>>;
  canReadMembers?: () => boolean;
} = {}): CrudPageConfig {
  const fields = orgPageCrudConfig.fields.map<CrudFieldConfig>((field) => ({
    ...field,

    search: ['tenantId', 'containsName', 'parentId', 'enable'].includes(
      field.key,
    ),
    table: false,
  }));
  // 由公共 CRUD 按实际接口能力开启名称或 ID 查询。
  fields.push({
    key: 'containsNameOrIdList',
    label: '名称或 ID',
    search: true,
    searchOrder: -210,
    form: false,
    table: false,
    detail: false,
    export: false,
  });
  const columns: CrudFieldConfig[] = [];
  function column(key: string, extra: Partial<CrudFieldConfig> = {}) {
    const i = fields.findIndex((f) => f.key === key);
    if (i < 0) throw new Error('组织配置缺少字段 ' + key);
    const [field] = fields.splice(i, 1);
    columns.push({ ...field!, table: true, ...extra });
  }
  column('__tenant');
  column('name', { label: '组织名称', width: 190, sortable: true });
  column('parent.name', { sortable: false });
  columns.push({
    key: 'structureDepth',
    export: false,
    label: '层级',
    width: 90,
    table: true,
    form: false,
    detail: false,
    sortable: false,
    tableValue: (row) => {
      const depth = depths.value.get(row.id);
      return depth
        ? new Intl.NumberFormat('zh-CN-u-nu-hanidec').format(depth) + '级'
        : '—';
    },
  });
  column('responsibleUserId', {
    label: '负责人',
    sortable: false,
    tableValue: (row) => row.responsibleUser?.name || '—',
  });
  columns.push({
    key: 'directMembers',
    export: false,
    label: '成员数',
    width: 100,
    table: true,
    form: false,
    detail: false,
    sortable: false,
    tableValue: (row) =>
      canReadMembers() ? (counts.value.get(row.id) ?? '—') : '—',
  });
  column('enable', { label: '状态', sortable: true });
  return {
    ...orgPageCrudConfig,
    autoQuickFill: false,
    defaultQueryAutoSearch: true,
    title: '组织机构',
    createFormTitle: '新建组织',
    description: '按上级组织查看各级组织和直属成员。',
    allowDelete: false,
    fields: [...columns, ...fields],
    defaultQuery: {
      ...orgPageCrudConfig.defaultQuery,
      loadResponsibleUser: true,
      loadChildren: false,
    },
  };
}
