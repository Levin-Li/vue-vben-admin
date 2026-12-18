<script lang="ts" setup>
import { h, ref } from 'vue';

import { notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import { useRbacAccess } from '@levin/admin-framework/framework-commons/rbac-access';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import { Button, Input, message, Modal } from 'ant-design-vue';

import { contractSimulationService } from '../../api/contract-simulation-service';
import { electronicContractService } from '../../api/electronic-contract-service';
import CrudPage from '../crud-page.vue';
import { electronicContractPageCrudConfig } from './config';
import ContractCounterpartyPicker from './contract-counterparty-picker.vue';
import ContractPreviewPanel from './contract-preview-panel.vue';
import ContractTemplateValues from './contract-template-values.vue';
import {
  isLocalSimulationEnabled,
  trustedSimulationSigningUrl,
} from './local-simulation';
import OwnServiceSettings from './own-service-settings.vue';
import PlatformServiceOnboarding from './platform-service-onboarding.vue';

const { hasPermission } = useRbacAccess();
const localSimulationEnabled = isLocalSimulationEnabled(
  import.meta.env.DEV,
  window.location.hostname,
  window.location.search,
);
const simulationPermission = buildApiMethodPermissions(
  contractSimulationService,
  'complete',
);
const signingEntryPermission = buildApiMethodPermissions(
  electronicContractService,
  'signingEntry',
);
const syncSigningPermission = buildApiMethodPermissions(
  electronicContractService,
  'syncSigningStatus',
);
const resumeSigningPermission = buildApiMethodPermissions(
  electronicContractService,
  'resumePlatformSigning',
);
const verifySigningPermission = buildApiMethodPermissions(
  electronicContractService,
  'verifyUncertainSigning',
);
const detailPermission = buildApiMethodPermissions(
  electronicContractService,
  'retrieve',
);
const downloadPermission = buildApiMethodPermissions(
  electronicContractService,
  'downloadSignedFile',
);
const onboardingPermission = buildApiMethodPermissions(
  electronicContractService,
  'openPlatformService',
);
const ownSettingsPermission = buildApiMethodPermissions(
  electronicContractService,
  'ownServiceSettings',
);
const onboardingOpen = ref(false);
const ownSettingsOpen = ref(false);
const previewOpen = ref(false);
const previewContract = ref<Record<string, any>>();
const verifyOpen = ref(false);
const verifyBusy = ref(false);
const candidateFlowId = ref('');
const verifyContract = ref<Record<string, any>>();
let verifyReload: (() => Promise<void>) | undefined;

function completeLocalSimulation(
  record: Record<string, any>,
  reload: () => Promise<void>,
) {
  Modal.confirm({
    width: '26rem',
    title: '仅本机测试：模拟签署完成',
    content: '该操作只用于本机模拟，不产生真实签署或法律效力。',
    async onOk() {
      try {
        await contractSimulationService.complete({
          id: String(record.id),
          tenantId: record.tenantId,
          orgId: record.orgId,
          ownerId: record.ownerId,
        });
        message.success('本机模拟签署已完成');
        await reload();
      } catch (error) {
        notifyApiErrorOnce(error);
      }
    },
  });
}

// 预览只读取当前合同的受控正文，示例 Word 不再占据管理页。
async function openPreview(record: Record<string, any>) {
  try {
    const response = await electronicContractService.retrieve({
      id: record.id,
      tenantId: record.tenantId,
      orgId: record.orgId,
      ownerId: record.ownerId,
    });
    const payload =
      response && typeof response === 'object' && 'data' in response
        ? response.data
        : response;
    previewContract.value = payload as Record<string, any>;
    previewOpen.value = true;
  } catch (error_) {
    notifyApiErrorOnce(error_);
  }
}

async function downloadSignedContract(record: Record<string, any>) {
  try {
    const blob = await electronicContractService.downloadSignedFile({
      id: String(record.id),
      tenantId: record.tenantId,
      orgId: record.orgId,
      ownerId: record.ownerId,
    });
    const url = URL.createObjectURL(blob);
    try {
      const link = document.createElement('a');
      const name = String(record.contractNo || '电子合同')
        .replaceAll(/[^\p{L}\p{N}_.-]/gu, '_')
        .slice(0, 100);
      link.href = url;
      link.download = `${name || '电子合同'}-已签署.pdf`;
      link.click();
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch (error) {
    notifyApiErrorOnce(error);
  }
}

// 签署入口按甲乙方分别领取；仅展示本次响应中的短时安全链接。
async function openSigningEntry(
  record: Record<string, any>,
  signerIndex: 0 | 1,
) {
  let response: any;
  try {
    response = await electronicContractService.signingEntry({
      id: String(record.id),
      signerIndex,
      tenantId: record.tenantId,
      orgId: record.orgId,
      ownerId: record.ownerId,
    });
  } catch (error_) {
    notifyApiErrorOnce(error_);
    return;
  }
  try {
    const payload =
      response && typeof response === 'object' && 'data' in response
        ? response.data
        : response;
    const url = (payload as { url?: string })?.url;
    if (!url) throw new Error('签署入口无效');

    // 仅允许 HTTPS、本站地址或受控本机模拟器地址进入可点击链接。
    const target = new URL(url, window.location.origin);
    const localSimulation = trustedSimulationSigningUrl(
      url,
      window.location.origin,
      import.meta.env.DEV,
    );
    if (
      target.protocol !== 'https:' &&
      target.origin !== window.location.origin &&
      !localSimulation
    ) {
      throw new Error('签署入口无效');
    }
    Modal.info({
      width: '26rem',
      title: signerIndex === 0 ? '甲方签署入口' : '乙方签署入口',
      content: h(
        'a',
        { href: target.href, target: '_blank', rel: 'noopener noreferrer' },
        '打开签署页面',
      ),
    });
  } catch (error_) {
    message.error(
      error_ instanceof Error ? error_.message : '领取签署入口失败',
    );
  }
}

// 通过原签署账户查询状态，成功后刷新当前列表。
async function syncSigningStatus(
  record: Record<string, any>,
  reload: () => Promise<void>,
) {
  try {
    await electronicContractService.syncSigningStatus({
      id: String(record.id),
      tenantId: record.tenantId,
      orgId: record.orgId,
      ownerId: record.ownerId,
    });
    message.success('已查询最新签署状态');
    await reload();
  } catch (error) {
    notifyApiErrorOnce(error);
  }
}

// 只有服务端确认尚未发送的申请允许继续。
async function resumePlatformSigning(
  record: Record<string, any>,
  reload: () => Promise<void>,
) {
  try {
    await electronicContractService.resumePlatformSigning({
      id: String(record.id),
      tenantId: record.tenantId,
      orgId: record.orgId,
      ownerId: record.ownerId,
    });
    message.success('已继续签署申请');
    await reload();
  } catch (error) {
    notifyApiErrorOnce(error);
  }
}

// 由有权限的人员输入服务商流程编号，系统再次核对，不重新发起。
function openSigningVerification(
  record: Record<string, any>,
  reload: () => Promise<void>,
) {
  verifyContract.value = record;
  verifyReload = reload;
  candidateFlowId.value = '';
  verifyOpen.value = true;
}

async function verifyUncertainSigning() {
  const flow = candidateFlowId.value.trim();
  if (!/^[\w-]{1,192}$/.test(flow) || !verifyContract.value) {
    message.error('请填写有效的服务商流程编号');
    return;
  }
  verifyBusy.value = true;
  try {
    await electronicContractService.verifyUncertainSigning({
      id: String(verifyContract.value.id),
      candidateFlowId: flow,
      tenantId: verifyContract.value.tenantId,
      orgId: verifyContract.value.orgId,
      ownerId: verifyContract.value.ownerId,
    });
    verifyOpen.value = false;
    message.success('已核对签署申请');
    await verifyReload?.();
  } catch (error) {
    notifyApiErrorOnce(error);
  } finally {
    verifyBusy.value = false;
  }
}
</script>

<template>
  <div class="electronic-contract-page">
    <!-- 电子合同沿用标准 CRUD；仅在新增表单补充两方选择和模板变量。 -->
    <CrudPage :config="electronicContractPageCrudConfig">
      <template #toolbar-extra="{ isListOperationVisible }">
        <Button
          v-if="hasPermission(ownSettingsPermission)"
          @click="ownSettingsOpen = true"
        >
          自有电子合同服务
        </Button>
        <Button
          v-if="
            isListOperationVisible('openPlatformService', true) &&
            hasPermission(onboardingPermission)
          "
          @click="onboardingOpen = true"
        >
          开通电子合同服务
        </Button>
      </template>
      <template #form-field-counterpartyId="{ disabled, formState }">
        <ContractCounterpartyPicker
          v-model="formState.counterpartyId"
          :disabled="disabled"
          :kind="formState.counterpartyKind"
        />
      </template>
      <template #form-field-templateValues="{ disabled, formState }">
        <ContractTemplateValues
          v-model="formState.templateValues"
          :disabled="disabled"
          :template-id="formState.templateId"
          :tenant-id="formState.tenantId"
        />
      </template>
      <template #row-actions="{ record, reload }">
        <Button
          v-if="
            (record.status === 'Signed' ||
              (record.status === 'Archived' && record.completedTime)) &&
            hasPermission(downloadPermission)
          "
          size="small"
          type="link"
          @click="downloadSignedContract(record)"
        >
          下载已签合同
        </Button>
        <Button
          v-if="
            localSimulationEnabled &&
            record.status === 'Signing' &&
            hasPermission(simulationPermission)
          "
          size="small"
          type="link"
          @click="completeLocalSimulation(record, reload)"
        >
          本机模拟完成
        </Button>
        <Button
          v-if="
            record.status === 'Draft' &&
            record.serviceMode === 'PLATFORM' &&
            record.signingSubmissionPhase === 'SUBMITTING' &&
            hasPermission(verifySigningPermission)
          "
          size="small"
          type="link"
          @click="openSigningVerification(record, reload)"
        >
          核对签署申请
        </Button>
        <Button
          v-if="
            record.status === 'Draft' &&
            record.signingSubmissionPhase === 'FILE_READY' &&
            hasPermission(resumeSigningPermission)
          "
          size="small"
          type="link"
          @click="resumePlatformSigning(record, reload)"
        >
          继续签署申请
        </Button>
        <Button
          v-if="hasPermission(detailPermission)"
          size="small"
          type="link"
          @click="openPreview(record)"
        >
          预览合同
        </Button>
        <Button
          v-if="
            record.status === 'Signing' && hasPermission(syncSigningPermission)
          "
          size="small"
          type="link"
          @click="syncSigningStatus(record, reload)"
        >
          查询签署状态
        </Button>
        <template
          v-if="
            record.status === 'Signing' && hasPermission(signingEntryPermission)
          "
        >
          <Button size="small" type="link" @click="openSigningEntry(record, 0)">
            甲方签署入口
          </Button>
          <Button size="small" type="link" @click="openSigningEntry(record, 1)">
            乙方签署入口
          </Button>
        </template>
      </template>
    </CrudPage>
    <PlatformServiceOnboarding v-model:open="onboardingOpen" />
    <OwnServiceSettings v-model:open="ownSettingsOpen" />
    <Modal
      width="32.5rem"
      v-model:open="verifyOpen"
      :confirm-loading="verifyBusy"
      title="核对签署申请"
      @ok="verifyUncertainSigning"
    >
      <p>
        请先在
        e签宝核对该合同，填写服务商提供的流程编号。系统会再次核对合同及双方，不会重新发起。
      </p>
      <p>如果无法确认流程编号，请联系平台管理员，不要重复创建合同。</p>
      <label for="contract-recovery-flow">服务商流程编号</label>
      <Input
        id="contract-recovery-flow"
        v-model:value="candidateFlowId"
        :maxlength="192"
      />
    </Modal>
    <Modal
      v-model:open="previewOpen"
      :footer="null"
      title="合同预览"
      width="56.25rem"
    >
      <ContractPreviewPanel
        v-if="previewContract"
        :contract="previewContract"
      />
    </Modal>
  </div>
</template>
