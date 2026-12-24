<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onDeactivated,
  ref,
  shallowRef,
  watch,
} from 'vue';
import { Alert, Button, Empty, Input, Modal, message } from 'ant-design-vue';
import {
  currentGlobalOrgId,
  currentGlobalTenantId,
} from '@levin/admin-framework/framework-commons/app/global-org-context-state';
import { useUserStore } from '@vben/runtime/stores';
import { useRbacAccess } from '@levin/admin-framework/framework-commons/rbac-access';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import type {
  ReportDefinitionManagementService,
  ReportSourceCatalog,
} from '../../api/report-definition-management-service';
import { reportTemplateDirectory, type Template } from '../../report-templates';
import { planReport } from '../../report-plan';

const props = defineProps<{ service: ReportDefinitionManagementService }>();
const emit = defineEmits<{ created: [] }>();
const { hasPermission } = useRbacAccess();
const user = useUserStore();
const visible = ref(false),
  keyword = ref(''),
  name = ref(''),
  page = ref(1),
  error = ref(''),
  busy = ref(false),
  uncertain = ref(false);
const catalog = shallowRef<ReportSourceCatalog>();
const selected = shallowRef<Template>();
let generation = 0;
const allowed = computed(() =>
  ['catalog', 'create', 'getDraft'].every((method) =>
    hasPermission(buildApiMethodPermissions(props.service, method)),
  ),
);
const results = computed(() =>
  catalog.value
    ? reportTemplateDirectory(catalog.value, {
        keyword: keyword.value,
        page: page.value,
        pageSize: 6,
      })
    : [],
);
function close() {
  generation++;
  visible.value = false;
  catalog.value = undefined;
  selected.value = undefined;
  name.value = '';
  keyword.value = '';
  error.value = '';
  page.value = 1;
  busy.value = false;
}
onBeforeUnmount(close);
onDeactivated(close);
watch([allowed, currentGlobalTenantId, currentGlobalOrgId], close, {
  flush: 'sync',
});
watch(keyword, () => {
  page.value = 1;
  selected.value = undefined;
});
watch(visible, async (show) => {
  if (!show || !allowed.value) return;
  const ticket = ++generation;
  try {
    const value = await props.service.catalog();
    if (ticket === generation && allowed.value) catalog.value = value;
  } catch {
    if (ticket === generation) error.value = '无法读取可用模板，请核对数据权限';
  }
});
watch(selected, (item) => {
  if (item && !name.value) name.value = item.title;
});
async function save() {
  const item = selected.value;
  if (
    !allowed.value ||
    !item ||
    !results.value.includes(item) ||
    !catalog.value ||
    busy.value ||
    uncertain.value ||
    !name.value.trim()
  )
    return;
  const orgId = currentGlobalOrgId.value || undefined;
  if ((user.userInfo?.tenantId || currentGlobalTenantId.value) && !orgId) {
    error.value = '请先选择报表所属组织';
    return;
  }
  if (
    currentGlobalTenantId.value &&
    currentGlobalTenantId.value !== user.userInfo?.tenantId
  ) {
    error.value = '请切换至所属租户后创建';
    return;
  }
  const ticket = generation;
  busy.value = true;
  error.value = '';
  try {
    const plan = planReport(
      {
        name: name.value,
        ...(item.accessSummary
          ? { accessSummary: item.accessSummary }
          : {
              source: item.source,
              fields: item.fields,
              chart: item.chart,
              title: item.title,
            }),
      },
      catalog.value,
    );
    uncertain.value = true;
    const id = await props.service.create({
      name: plan.name,
      design: plan.design,
      orgId,
    });
    if (ticket !== generation || !allowed.value) return;
    const draft = await props.service.getDraft(id);
    if (ticket !== generation || !allowed.value) return;
    if (
      draft.reportId !== id ||
      draft.name !== plan.name ||
      !draft.draft ||
      draft.definitionVersion !== 1 ||
      draft.draft.components.length !== plan.design.components.length ||
      draft.draft.datasets.length !== plan.design.datasets.length
    )
      throw Error();
    uncertain.value = false;
    close();
    emit('created');
    message.success('已保存并读回草稿：' + draft.name);
  } catch {
    if (ticket === generation)
      error.value = uncertain.value
        ? '保存结果未核实，请关闭并刷新列表，不要重复创建。'
        : '模板不可用，请检查字段和名称。';
  } finally {
    if (ticket === generation) busy.value = false;
  }
}
</script>
<template>
  <Button v-if="allowed" @click="visible = true">从指标模板新建</Button>
  <Modal
    :open="visible"
    title="从指标模板新建报表"
    :footer="null"
    :mask-closable="false"
    :closable="!busy"
    @cancel="close"
  >
    <div class="flex flex-col gap-3">
      <Input
        v-model:value="keyword"
        aria-label="查找指标模板"
        placeholder="输入数据源或指标名称"
        :disabled="busy"
        :maxlength="100"
      />
      <div
        v-for="item in results"
        :key="item.source + ':' + item.fields"
        class="flex items-center justify-between gap-3 border-b py-2"
      >
        <div>
          <strong>{{ item.title }}</strong>
          <p class="text-muted-foreground text-xs">{{ item.metric }}</p>
        </div>
        <Button
          :aria-label="'选择 ' + item.title"
          :disabled="busy"
          :type="item === selected ? 'primary' : 'default'"
          @click="selected = item"
          >{{ item === selected ? '已选' : '选择' }}</Button
        >
      </div>
      <Empty
        v-if="catalog && !results.length"
        description="未找到有权使用的模板"
      />
      <div class="flex items-center gap-2">
        <Button :disabled="busy || page === 1" @click="page--">上一页</Button>第
        {{ page }} 页<Button
          :disabled="busy || results.length < 6"
          @click="page++"
          >下一页</Button
        >
      </div>
      <Input
        v-model:value="name"
        aria-label="报表名称"
        placeholder="报表名称"
        :disabled="busy"
        :maxlength="128"
      />
      <p v-if="selected">
        已选 {{ selected.title }} · {{ selected.fields }} ·
        {{ selected.metric }}
      </p>
      <Alert v-if="error" type="error" :message="error" />
      <div class="flex justify-end gap-2">
        <Button :disabled="busy" @click="close">取消</Button>
        <Button
          type="primary"
          :loading="busy"
          :disabled="
            !name.trim() ||
            !selected ||
            !results.includes(selected) ||
            !allowed ||
            uncertain
          "
          @click="save"
          >保存草稿</Button
        >
      </div>
    </div>
  </Modal>
</template>
