<script lang="ts" setup>
import { computed, ref, watch } from 'vue';

import { notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import { Button, Input, message, Modal, Select } from 'ant-design-vue';

import { electronicContractService } from '../../api/electronic-contract-service';
import { useContractServiceScope } from './contract-service-scope';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

const open = defineModel<boolean>('open', { default: false });
const { tenant, org, revision } = useContractServiceScope();
const capturedTenant = ref('');
const capturedOrg = ref('');
const capturedRevision = ref(0);
let generation = 0;
const busy = ref(false);
const loaded = ref(false);
const configured = ref(false);
const enabled = ref(false);
const version = ref<number>();
const appId = ref('');
const appSecret = ref('');
const hasSecret = ref(false);
const environment = ref('sandbox');
const originalAppId = ref('');
const originalEnvironment = ref('sandbox');
const sandbox = 'https://smlopenapi.esign.cn';
const production = 'https://openapi.esign.cn';
const environmentOptions = computed(() => [
  { label: '测试应用', value: 'sandbox' },
  { label: '正式应用', value: 'production' },
  ...(environment.value === 'existing'
    ? [{ label: '保留当前连接设置', value: 'existing' }]
    : []),
]);
const scopeValid = computed(
  () =>
    Boolean(capturedTenant.value && capturedOrg.value) &&
    capturedTenant.value === tenant.value &&
    capturedOrg.value === org.value &&
    capturedRevision.value === revision.value,
);

function scope() {
  if (!scopeValid.value)
    throw new Error('当前租户或组织已变化，请关闭窗口后重新操作');
  return {
    provider: 'esign',
    tenantId: capturedTenant.value,
    orgId: capturedOrg.value || undefined,
  };
}
function unwrap(value: any): any {
  return value && typeof value === 'object' && 'data' in value
    ? value.data
    : value;
}
async function load() {
  const requestGeneration = generation;
  busy.value = true;
  loaded.value = false;
  appSecret.value = '';
  try {
    const result = unwrap(
      await electronicContractService.ownServiceSettings(scope()),
    );
    if (requestGeneration !== generation || !scopeValid.value || !open.value)
      return;
    configured.value = !!result?.configured;
    enabled.value = !!result?.enabled;
    version.value = result?.version;
    const fields = result?.fields || {};
    appId.value = String(fields.appId || '');
    hasSecret.value = !!fields.configuredSecrets?.appSecret;
    environment.value = 'existing';
    if (!configured.value || fields.apiBaseUrl === sandbox)
      environment.value = 'sandbox';
    else if (fields.apiBaseUrl === production) environment.value = 'production';
    originalAppId.value = appId.value;
    originalEnvironment.value = environment.value;
    loaded.value = true;
  } catch (error) {
    if (requestGeneration === generation) notifyApiErrorOnce(error);
  } finally {
    if (requestGeneration === generation) busy.value = false;
  }
}
async function save() {
  if (
    !loaded.value ||
    !scopeValid.value ||
    !appId.value.trim() ||
    (!hasSecret.value && !appSecret.value.trim())
  ) {
    message.error('请填写应用 ID 和应用密钥');
    return;
  }
  const fields: Record<string, unknown> = { appId: appId.value.trim() };
  if (appSecret.value.trim()) fields.appSecret = appSecret.value;
  const requestGeneration = generation;
  if (environment.value !== 'existing') {
    fields.apiBaseUrl =
      environment.value === 'production' ? production : sandbox;
    fields.productionEnabled = true;
  }
  busy.value = true;
  try {
    const target = scope();
    if (configured.value) {
      if (typeof version.value !== 'number')
        throw new Error('服务资料已变化，请重新打开');
      await electronicContractService.updateOwnServiceSettings({
        ...target,
        version: version.value,
        fields,
      });
    } else
      await electronicContractService.createOwnServiceSettings({
        ...target,
        fields,
      });
    if (requestGeneration !== generation || !scopeValid.value || !open.value)
      return;
    appSecret.value = '';
    message.success('服务资料已保存');
    await load();
  } catch (error) {
    if (requestGeneration === generation) notifyApiErrorOnce(error);
  } finally {
    if (requestGeneration === generation) busy.value = false;
  }
}
function toggle() {
  if (!loaded.value || typeof version.value !== 'number' || !scopeValid.value)
    return;
  if (
    appId.value !== originalAppId.value ||
    environment.value !== originalEnvironment.value ||
    appSecret.value
  ) {
    message.error('请先保存修改后的服务资料');
    return;
  }
  if (!enabled.value && (!appId.value.trim() || !hasSecret.value)) {
    message.error('请先填写并保存应用 ID 和应用密钥');
    return;
  }
  const next = !enabled.value;
  const requestGeneration = generation;
  Modal.confirm({
    width: '26rem',
    title: next ? '启用自有服务？' : '停用自有服务？',
    content: next
      ? '启用后，本租户发起的电子合同会优先使用自有服务。'
      : '停用后，符合平台服务开通条件的合同可能改用平台服务。已有合同仍按原账户处理。',
    async onOk() {
      if (requestGeneration !== generation || !open.value || !scopeValid.value)
        throw new Error('当前租户或组织已变化，请重新进入');
      if (typeof version.value !== 'number')
        throw new Error('服务资料已变化，请重新打开');
      await electronicContractService.setOwnServiceEnabled({
        ...scope(),
        version: version.value,
        enabled: next,
      });
      if (requestGeneration !== generation || !scopeValid.value || !open.value)
        return;
      message.success(next ? '自有服务已启用' : '自有服务已停用');
      await load();
    },
  });
}
watch(open, (visible) => {
  generation++;
  appSecret.value = '';
  loaded.value = false;
  busy.value = false;
  if (visible) {
    capturedTenant.value = tenant.value;
    capturedOrg.value = org.value;
    capturedRevision.value = revision.value;
    if (scopeValid.value) void load();
  }
});
watch([tenant, org, revision], () => {
  generation++;
  appSecret.value = '';
  loaded.value = false;
  busy.value = false;
});
</script>

<!-- eslint-disable vue/html-closing-bracket-newline -->
<template>
  <Modal
    width="32.5rem"
    v-model:open="open"
    :footer="null"
    title="自有电子合同服务"
    destroy-on-close
  >
    <p>
      如果您已向
      e签宝单独开通服务，可在此填写自己的应用资料。本设置对当前租户内所有组织生效。
    </p>
    <p>
      请先登录
      <a href="https://open.esign.cn/" target="_blank" rel="noopener noreferrer"
        >e签宝开放平台</a
      >，完成企业认证并创建应用，在应用详情获取应用 ID
      和应用密钥。测试和正式应用的资料请勿混用。
    </p>
    <p>
      平台统一服务无需填写这里的资料。当前真实签署和回调仍在建设中，暂不能用于正式签约；套餐和费用请向
      e签宝确认。
    </p>
    <p v-if="!scopeValid">
      无法确定当前租户或组织已变化，请关闭窗口后重新进入。
    </p>
    <p v-else-if="!loaded">
      {{ busy ? '正在读取服务资料…' : '无法读取服务资料，请重试。' }}
    </p>
    <template v-else>
      <p>
        当前状态：{{
          configured ? (enabled ? '已启用' : '已停用') : '尚未填写'
        }}
      </p>
      <label
        >应用环境
        <Select
          v-bind="selectViewport.select"
          v-model:value="environment"
          :disabled="busy"
          :options="environmentOptions"
          aria-label="应用环境"
          class="environment-select"
        />
      </label>
      <p v-if="environment === 'existing'">
        当前连接设置需要管理员核对；如需通过此页面保存，请选择测试应用或正式应用。
      </p>
      <label
        >应用 ID
        <Input v-model:value="appId" :disabled="busy" autocomplete="off"
      /></label>
      <label>
        应用密钥
        <Input.Password
          v-model:value="appSecret"
          :disabled="busy"
          autocomplete="new-password"
          :placeholder="hasSecret ? '已设置，留空保持不变' : '请输入应用密钥'"
        />
      </label>
      <p>密钥保存后不会显示；如需更换，请输入新密钥并保存。</p>
      <div class="actions">
        <Button type="primary" :loading="busy" @click="save">保存资料</Button>
        <Button v-if="configured" :disabled="busy" @click="toggle">
          {{ enabled ? '停用自有服务' : '启用自有服务' }}
        </Button>
      </div>
    </template>
    <Button v-if="scopeValid && !loaded && !busy" @click="load">
      重新读取
    </Button>
  </Modal>
</template>

<style scoped>
label {
  display: block;
  margin: 0.75rem 0;
}
.environment-select {
  display: block;
  margin-top: 0.25rem;
  width: 100%;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 1rem;
}
</style>
