<script setup lang="ts">
import { designModalWidth } from '@levin/admin-framework/framework-commons/shared/design-scale';
import { isPlatformUser } from '@levin/admin-framework/framework-commons/shared/user-identity';
import { computed, onActivated, onBeforeUnmount, onDeactivated, ref } from 'vue';
import { Alert, message, Modal } from 'ant-design-vue';
import { useUserStore } from '@vben/runtime/stores';
import { notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import { watchReportAccessContext } from '../../report-access-context';
import { usePermission } from '@levin/admin-framework/framework-commons/permission';
import { providePageUserOrgSummaryCache } from '@levin/admin-framework/framework-commons/shared/page-user-org-summary';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import ReportDatabaseIcon from '../report-center/report-database-icon.vue';
import DatabaseTypeField from './database-type-field.vue';
import DynamicCrudPage from '@levin/admin-framework/framework-commons/shared/dynamic-crud-page.vue';
import { reportDataSourceService as service } from '../../api/report-data-source-service';
import { filterCatalogOption } from '../report-center/report-projection';
import type { ReportExternalMetadata, ReportDataSourceItem } from '../../api/report-data-source-service';
import { dataSourceCrudConfig } from './crud-config';
import { registerReportTenantViewBlocker, reportTenantView } from '../../api/report-request-service';

// 数据源表单可能含尚未保存的凭据；切换前要求先关闭该页面。
const unregisterViewBlocker = registerReportTenantViewBlocker(() => true);
onBeforeUnmount(unregisterViewBlocker);
const user = useUserStore();
const permission = usePermission();
// 租户账号只能读本租户组织，公共数据源没有组织。平台用户仍须显式传递所选租户。
providePageUserOrgSummaryCache({ tenantBoundOrganizations: true });
const crud = ref<{ reload: () => Promise<void> }>();
const crudRevision = ref(0);
const deleting = ref(false);
const connectionPermission = buildApiMethodPermissions(service, 'testConnection');
const deletePermission = buildApiMethodPermissions(service, 'delete');
// 未能解析删除动作时必须失败关闭，空权限列表不能代表有权。
const hasDeletePermission = () => permission.canCall(service, 'delete');
const currentRecords = new Map<string, ReportDataSourceItem>();
let generation = 0;
let listRevision = 0;
let deleteSequence = 0;
let active = true;
let deleteDialog: ReturnType<typeof Modal.confirm> | undefined;

let checking: { close: () => void } | undefined;
function forgetConnectionTest() {
  checking?.close();
  checking = undefined;
}

const model = ref<ReportExternalMetadata>();
const keyword = ref('');
const shownTables = computed(() => {
  const term=keyword.value.trim();
  return (model.value?.tables ?? []).filter(table=>!term || filterCatalogOption(term,{label:table.description,value:table.name})
    || table.fields.some(field=>filterCatalogOption(term,{label:field.description,value:field.name})));
});
const viewPermission=buildApiMethodPermissions(service,'tableModel');
const syncPermission=buildApiMethodPermissions(service,'syncMetadata');
let modelRequest: symbol | undefined;
function clearModel(){
  modelRequest=undefined;
  model.value=undefined;
  keyword.value='';
}
function canUseModel(row:ReportDataSourceItem,sync:boolean){
  return active && !reportTenantView.value && row.systemDefault===false && row.enable===true && !!row.id && !!row.databaseType
    && Number.isInteger(row.optimisticLock) && row.optimisticLock!>=0
    && permission.canCall(service, 'list')
    && permission.canCall(service, 'tableModel')
    && (!sync || permission.canCall(service, 'syncMetadata'))
    && (sync ? row.editable===true && row.lastSyncStatus!=='RUNNING' : !!row.lastSyncTime);
}
async function modelAction(row:ReportDataSourceItem,sync:boolean){
  const current=currentRecords.get(row.id);
  if(modelRequest || !current || !canUseModel(row,sync) || !canUseModel(current,sync)
    || current.optimisticLock!==row.optimisticLock || current.tenantId!==row.tenantId)return;
  const data={id:current.id,optimisticLock:current.optimisticLock!,...(current.tenantId?{tenantId:current.tenantId}:{})};
  const token=Symbol();
  modelRequest=token;
  const valid=()=>modelRequest===token && currentRecords.get(row.id)===current && canUseModel(current,sync);
  try {
    if(sync){
      if(!await service.syncMetadata(data))throw new Error();
      if(!valid())return;
      message.success('已提交库表同步，刷新列表可查看进度');
      await crud.value?.reload();
    } else {
      const result=await service.tableModel(data);
      if(result.dataSourceId!==current.id || !Array.isArray(result.tables))throw new Error();
      if(valid())model.value=result;
    }
  } catch {
    if(valid())message.error(sync?'同步未确认，请刷新列表检查状态':'无法查看库表，请刷新列表检查同步状态和权限');
  } finally { if(modelRequest===token)modelRequest=undefined; }
}

function canTest(record: ReportDataSourceItem) {
  return active && !reportTenantView.value && record.systemDefault === false && record.enable === true
    && record.databaseType === 'PostgreSQL' && !!record.id && Number.isInteger(record.optimisticLock)
    && record.optimisticLock! >= 0
    && permission.canCall(service, 'testConnection') && permission.canCall(service, 'list');
}

async function testConnection(record: ReportDataSourceItem) {
  const current = currentRecords.get(record.id);
  if (checking || !current || !canTest(current) || !canTest(record)
      || current.optimisticLock !== record.optimisticLock || current.tenantId !== record.tenantId) return;
  const operation = { close: message.loading('正在测试已保存的连接…', 0) };
  checking = operation;
  let connected = false;
  try {
    connected = await service.testConnection({ id: current.id, optimisticLock: current.optimisticLock!,
      ...(current.tenantId ? { tenantId: current.tenantId } : {}) });
  } catch {
    // 连接错误可能包含驱动、地址或账号信息，仅显示固定提示。
  } finally {
    if (checking === operation) {
      forgetConnectionTest();
      if (currentRecords.get(current.id) === current && canTest(current)) {
        if (connected === true) message.success(`“${current.name}”连接成功`);
        else message.error('连接测试未通过，请刷新列表，检查连接配置、启用状态和权限');
      }
    }
  }
}

function closeDeleteDialog() {
  const dialog = deleteDialog;
  deleteDialog = undefined;
  dialog?.destroy();
}

// 缓存页面离开时废弃旧确认，保留未保存的表单。已提交的请求完成后再刷新列表。
onDeactivated(() => {
  active = false;
  clearModel();
  forgetConnectionTest();
  generation += 1;
  closeDeleteDialog();
});
onActivated(() => { active = true; });

// 任何列表刷新都会使旧行及其确认失效，避免使用已更新的乐观版本。
function beginList() {
  clearModel();
  forgetConnectionTest();
  closeDeleteDialog();
  listRevision += 1;
  currentRecords.clear();
  return listRevision;
}

function acceptList(records: ReportDataSourceItem[], revision: number) {
  if (revision !== listRevision) return;
  for (const record of records) currentRecords.set(record.id, record);
}

type DeleteTarget = {
  id: string;
  tenantId?: null | string;
  optimisticLock: number;
  generation: number;
  listRevision: number;
};

function currentDeleteTarget(target: DeleteTarget) {
  const record = currentRecords.get(target.id);
  return active && target.generation === generation
    && target.listRevision === listRevision
    && !reportTenantView.value
    && record?.deleteCandidate === true
    && record.systemDefault === false
    && record.optimisticLock === target.optimisticLock
    && (record.tenantId || null) === (target.tenantId || null)
    && hasDeletePermission();
}

async function executeDelete(target: DeleteTarget) {
  if (deleting.value || !currentDeleteTarget(target)) return;
  const operation = ++deleteSequence;
  deleting.value = true;
  try {
    const applied = await service.delete({ id: target.id, optimisticLock: target.optimisticLock,
      ...(target.tenantId ? { tenantId: target.tenantId } : {}) });
    if (operation !== deleteSequence) return;
    if (target.generation !== generation) {
      // 公共 CRUD 在页面失活时将刷新延迟至重新激活。
      if (applied === true) await crud.value?.reload();
      return;
    }
    if (!currentDeleteTarget(target)) return;
    if (applied !== true) throw new Error('数据源删除未成功');
    message.success('数据源已删除');
    await crud.value?.reload();
  } catch (error) {
    if (operation === deleteSequence && currentDeleteTarget(target)) notifyApiErrorOnce(error);
  } finally {
    if (operation === deleteSequence) deleting.value = false;
  }
}

function confirmDelete(record: ReportDataSourceItem) {
  if (deleting.value || typeof record.id !== 'string' || !record.id
      || !Number.isInteger(record.optimisticLock) || record.optimisticLock! < 0) return;
  const target: DeleteTarget = {
    id: record.id,
    tenantId: record.tenantId,
    optimisticLock: record.optimisticLock!,
    generation,
    listRevision,
  };
  if (!currentDeleteTarget(target)) return;
  const current = currentRecords.get(target.id);
  if (!current) return;
  closeDeleteDialog();
  const dialog = Modal.confirm({
    width: '26rem',
    title: `删除数据源“${current.name}”？`,
    content: `${isPlatformUser(user.userInfo) ? `所属租户：${current.tenantId || '平台公共'}。` : ''}版本：${target.optimisticLock}。如果任何数据集或报表版本仍引用此数据源，将无法删除。`,
    cancelText: '取消',
    okText: '删除',
    okType: 'danger',
    onOk: () => executeDelete(target),
    afterClose: () => { if (deleteDialog === dialog) deleteDialog = undefined; },
  });
  deleteDialog = dialog;
}

// 会话、用户、组织或视角变化后，既有确认和迟到响应均不能影响新范围。
function invalidateDeleteContext() {
  clearModel();
  forgetConnectionTest();
  closeDeleteDialog();
  generation += 1;
  listRevision += 1;
  deleteSequence += 1;
  currentRecords.clear();
  deleting.value = false;
  crudRevision.value += 1;
}
onBeforeUnmount(invalidateDeleteContext);
watchReportAccessContext(invalidateDeleteContext);

const config = computed(() => {
  // 身份、授权或组织变化时重建配置，清除租户名称与记录归属缓存。
  void crudRevision.value;
  return dataSourceCrudConfig({
  onListStart: beginList,
  onListLoaded: acceptList,
  modelActions: [true,false].map(sync=>({
    displayKey: sync?'report-data-source:sync':'report-data-source:model',
    label: sync?'同步库表':'查看库表',
    visible: record=>canUseModel(record as ReportDataSourceItem,sync),
    permission: sync?syncPermission:viewPermission,
    successMessage:false, reloadAfterAction:false,
    handler: record=>modelAction(record as ReportDataSourceItem,sync),
  })),
  connectionAction: {
    displayKey: 'report-data-source:test-connection',
    label: '测试连接',
    permission: connectionPermission,
    visible: (record) => canTest(record as ReportDataSourceItem),
    successMessage: false,
    reloadAfterAction: false,
    handler: testConnection,
  },
  deleteAction: {
    displayKey: 'report-data-source:delete',
    label: '删除',
    danger: true,
    permission: deletePermission,
    visible: (record) => !deleting.value && hasDeletePermission()
      && record.deleteCandidate === true && record.systemDefault === false,
    successMessage: false,
    reloadAfterAction: false,
    handler: async (record) => {
      confirmDelete(record as ReportDataSourceItem);
    },
  },
  });
});
// 本地演示卡片不进入真实连接列表、导出或可查询的数据源目录。
const samples = import.meta.env.DEV && ['localhost','127.0.0.1','[::1]'].includes(location.hostname)
  ? [['MySQL','电商交易库'],['MariaDB','会员管理库'],['Oracle','财务核算库'],['SQL Server','仓储管理库'],['ClickHouse','日志分析库']] as const
  : [];
</script>

<template>
  <Alert v-if="reportTenantView" type="info" show-icon message="当前站点租户视角暂不支持数据源管理，请关闭本页面后切回平台公共视角。" />
  <section v-if="!reportTenantView && samples.length && permission.canCall(service,'list') && isPlatformUser(user.userInfo)" class="flex flex-wrap items-center gap-3 bg-card px-4 py-3" aria-label="本地数据源样例">
    <strong>本地样例 · 仅展示</strong>
    <span v-for="[type,name] in samples" :key="type" class="inline-flex items-center gap-2 rounded-md border px-3 py-1">
      <ReportDatabaseIcon :type="type"/>{{name}} <small class="text-muted-foreground">{{type}}</small>
    </span>
  </section>
  <DynamicCrudPage v-if="!reportTenantView" :key="crudRevision" ref="crud" :config="config">
    <template #table-cell-databaseType="cell">
      <span class="inline-flex items-center gap-2"><ReportDatabaseIcon :type="(cell as any).value"/>{{(cell as any).value||'—'}}</span>
    </template>
  <template #form-field-databaseType="{field,formState,disabled}">
      <DatabaseTypeField :field="field" :form-state="formState" :disabled="disabled"/>
    </template>
  </DynamicCrudPage>
  <Modal v-if="model" open title="查看库表" :footer="null" :width="designModalWidth('47.5rem')" @cancel="clearModel">
    <input v-model="keyword" type="search" class="bg-background mb-3 w-full rounded border px-3 py-2"
      aria-label="搜索表和字段" placeholder="搜索表名、字段名、说明或拼音" />
    <div class="max-h-[60vh] space-y-2 overflow-auto">
      <p v-if="!shownTables.length">{{ keyword ? '没有匹配的表或字段' : '已同步，当前没有可用表' }}</p>
      <details v-for="table in shownTables" :key="table.id" class="rounded border p-2">
        <summary class="cursor-pointer">{{ table.name }}　{{ table.description }}（{{ table.fields.length }} 个字段）</summary>
        <table class="mt-2 w-full text-left"><thead><tr><th>字段</th><th>类型</th><th>说明</th></tr></thead>
          <tbody><tr v-for="field in table.fields" :key="field.id">
            <td>{{ field.name }} {{ field.id===table.aggregateJoinFieldId?'（主键）':'' }}</td>
            <td>{{ field.type }}</td><td>{{ field.description }}</td>
          </tr></tbody>
        </table>
      </details>
    </div>
  </Modal>
</template>
