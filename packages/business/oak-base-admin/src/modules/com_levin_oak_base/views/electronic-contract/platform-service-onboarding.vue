<script lang="ts" setup>
import { computed, ref, watch } from 'vue';

import { notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import { Button, message, Modal } from 'ant-design-vue';

import { electronicContractService } from '../../api/electronic-contract-service';
import { useContractServiceScope } from './contract-service-scope';

const open = defineModel<boolean>('open', { default: false });
const { tenant, org, revision } = useContractServiceScope();
const boundTenant = ref('');
const boundOrg = ref('');
const boundRevision = ref(0);
const scopeValid = computed(
  () =>
    Boolean(boundTenant.value && boundOrg.value) &&
    boundTenant.value === tenant.value &&
    boundOrg.value === org.value &&
    boundRevision.value === revision.value,
);
let generation = 0;
const busy = ref(false);
const loaded = ref(false);
const authorizationId = ref('');
const status = ref('');
const authenticationUrl = ref('');

// 接口可能返回业务包装或已解包数据，只读取当前页面所需字段。
function payload<T>(value: any): T {
  return value && typeof value === 'object' && 'data' in value
    ? (value.data as T)
    : (value as T);
}

function boundScope() {
  if (!scopeValid.value) throw new Error('当前租户或组织已变化，请重新进入');
  return { tenantId: boundTenant.value, orgId: boundOrg.value };
}

// 打开窗口时读取当前组织的最近一次开通记录，页面刷新后也可继续核验。
async function loadStatus() {
  const requestGeneration = generation;
  busy.value = true;
  loaded.value = false;
  authorizationId.value = '';
  status.value = '';
  try {
    const result = payload<null | {
      authorizationId?: string;
      status?: string;
    }>(await electronicContractService.platformServiceStatus(boundScope()));
    if (requestGeneration !== generation || !scopeValid.value || !open.value)
      return;
    authorizationId.value = result?.authorizationId || '';
    status.value = result?.status || '';
    loaded.value = true;
  } catch (error) {
    if (requestGeneration === generation) notifyApiErrorOnce(error);
  } finally {
    if (requestGeneration === generation) busy.value = false;
  }
}

// 链接只保存在本次弹窗内，不写入浏览器存储或普通合同信息。
async function startAuthentication() {
  const requestGeneration = generation;
  busy.value = true;
  authenticationUrl.value = '';
  try {
    const result = payload<{
      authenticationUrl?: string;
      authorizationId?: string;
    }>(await electronicContractService.openPlatformService(boundScope()));
    if (requestGeneration !== generation || !scopeValid.value || !open.value)
      return;
    let target: URL;
    try {
      target = new URL(result.authenticationUrl || '');
    } catch {
      throw new Error('认证入口不可用，请联系平台管理员');
    }
    const loopbacks = new Set(['127.0.0.1', '[::1]', 'localhost']);
    const localSimulation =
      import.meta.env.DEV &&
      loopbacks.has(window.location.hostname) &&
      target.protocol === 'http:' &&
      loopbacks.has(target.hostname);
    if (
      (target.protocol !== 'https:' && !localSimulation) ||
      target.username ||
      target.password ||
      target.hash ||
      !result.authorizationId
    ) {
      throw new Error('认证入口不可用，请联系平台管理员');
    }
    authorizationId.value = result.authorizationId;
    authenticationUrl.value = target.href;
    status.value = 'PENDING';
  } catch (error) {
    if (requestGeneration === generation) notifyApiErrorOnce(error);
  } finally {
    if (requestGeneration === generation) busy.value = false;
  }
}

// 认证后由服务端向服务商重新核验，不能由页面设置授权成功。
async function checkAuthentication() {
  if (!authorizationId.value) return;
  const requestGeneration = generation;
  busy.value = true;
  try {
    const result = payload<string>(
      await electronicContractService.refreshPlatformService({
        ...boundScope(),
        authorizationId: authorizationId.value,
      }),
    );
    if (requestGeneration !== generation || !scopeValid.value || !open.value)
      return;
    status.value = result;
    authenticationUrl.value = '';
    message.success('认证授权已核验');
  } catch (error) {
    if (requestGeneration === generation) {
      status.value = 'UNCONFIRMED';
      authenticationUrl.value = '';
      notifyApiErrorOnce(error);
    }
  } finally {
    if (requestGeneration === generation) busy.value = false;
  }
}

watch(open, (visible) => {
  generation++;
  authenticationUrl.value = '';
  authorizationId.value = '';
  status.value = '';
  loaded.value = false;
  busy.value = false;
  if (visible) {
    boundTenant.value = tenant.value;
    boundOrg.value = org.value;
    boundRevision.value = revision.value;
    if (scopeValid.value) void loadStatus();
  }
});
watch([tenant, org, revision], () => {
  generation++;
  authenticationUrl.value = '';
  authorizationId.value = '';
  status.value = '';
  loaded.value = false;
  busy.value = false;
});
</script>

<template>
  <Modal
    width="32.5rem"
    v-model:open="open"
    :footer="null"
    title="开通电子合同服务"
    destroy-on-close
  >
    <p>使用平台提供的电子合同服务前，请先完成商户认证和签署授权。</p>
    <p>
      请准备商户主体资料，并确认本组织已维护企业名称、统一社会信用代码和经办人手机号。
    </p>
    <p v-if="!scopeValid">
      无法确定当前商户或所属组织已变化，请关闭窗口后重新进入。
    </p>
    <p v-else-if="!loaded">
      {{ busy ? '正在查询开通状态…' : '暂时无法获取开通状态，请重试。' }}
    </p>
    <p v-else-if="status === 'VERIFIED'">
      上次核验：已完成认证和授权。发起签署前系统会再次核验。
    </p>
    <p v-else-if="status === 'PENDING'">上次申请：等待完成认证和授权。</p>
    <p v-else-if="status === 'UNCONFIRMED'">
      暂时无法确认认证授权状态，请重新核验或联系平台管理员。
    </p>
    <p v-else>当前组织尚未完成开通。</p>
    <p>
      平台签署功能仍在建设中，完成认证后暂不能用于正式签约。套餐和费用请向平台确认。
    </p>
    <div class="onboarding-actions">
      <Button v-if="scopeValid && !loaded" :loading="busy" @click="loadStatus">
        重新查询
      </Button>
      <Button
        v-if="scopeValid && loaded"
        :loading="busy"
        type="primary"
        @click="startAuthentication"
      >
        {{ authorizationId ? '重新获取认证入口' : '开始认证' }}
      </Button>
      <Button
        v-if="scopeValid && authorizationId"
        :loading="busy"
        @click="checkAuthentication"
      >
        我已完成认证
      </Button>
      <a
        v-if="scopeValid && authenticationUrl"
        :href="authenticationUrl"
        target="_blank"
        rel="noopener noreferrer"
      >
        打开认证页面
      </a>
    </div>
  </Modal>
</template>

<style scoped>
.onboarding-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}
</style>
