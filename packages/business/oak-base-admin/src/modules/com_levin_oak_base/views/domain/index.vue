<script lang="ts" setup>
import type {
  DomainEmailReceivingStatus,
  DomainOperationProfile,
  DomainRecord,
} from '../../api/domain-service';

import type { OperationReport } from '../operation-result';
import { showOperationResult } from '../operation-result';
import { computed, reactive, ref } from 'vue';

import { IconifyIcon } from '@vben/runtime/icons';
import { isPlatformUser as resolvePlatformUser } from '@levin/admin-framework/framework-commons/shared/user-identity';
import { useUserStore } from '@vben/runtime/stores';

import { matchesPinyinFuzzySearch } from '@levin/admin-framework';
import { useRbacAccess } from '@levin/admin-framework/framework-commons/rbac-access';
import { buildApiMethodPermissions } from '@levin/admin-framework/framework-commons/shared/crud-permissions';
import {
  Alert,
  Button,
  Form,
  Input,
  message,
  Modal,
  Select,
} from 'ant-design-vue';

import { domainService } from '../../api/domain-service';
import {
  getTenantSiteSuffixApplyApi,
  getTenantSiteVendorApplyApi,
  getTenantSiteVendorDomainRenewBeforeDays,
  getTenantSiteVendorOnboardingGuidance,
  getTenantSiteVendorSuffixOptions,
  tenantOptionsLoader,
  tenantSiteVendorOptionsLoader,
} from '../api-module';
import CrudPage from '../crud-page.vue';
import { domainPageCrudConfig } from './config';
import DnsRecordManager from './dns-record-manager.vue';
import { useSelectViewport } from '@levin/admin-framework/framework-commons/shared/select-viewport';

const selectViewport = useSelectViewport();

const dnsManagerOpen = ref(false);
const { hasPermission } = useRbacAccess();
const applyDomainPermission = buildApiMethodPermissions(
  domainService,
  'applyDomain',
);
const selectedDomain = ref<DomainRecord | null>(null);
const domainApplyOpen = ref(false);
const domainApplying = ref(false);
const providerOptions = ref<Array<{ label: string; value: any }>>([]);
const tenantOptions = ref<Array<{ label: string; value: any }>>([]);
const userStore = useUserStore();
const operationProfiles = reactive<Record<string, DomainOperationProfile>>({});
// 同一行的多个按钮和重复渲染共享正在加载的画像。
const operationProfileRequests = new Map<
  string,
  Promise<DomainOperationProfile>
>();
let applyDomainOptionsRequest: Promise<void> | undefined;
const selectedProviderGuidance = computed(() =>
  getTenantSiteVendorOnboardingGuidance(applyDomainForm.providerName),
);

const applyDomainForm = reactive({
  domain: '',
  domainApplyApi: undefined as string | undefined,
  domainPrefix: '',
  domainSuffix: undefined as string | undefined,
  providerName: undefined as string | undefined,
  tenantId: undefined as string | undefined,
});

const running = new Set<string>();
const diagnostics = { params: { diagnostics: true }, errorMessageMode: 'none' };

async function runOperation(
  record: DomainRecord,
  action: string,
  success: string,
  execute: () => Promise<unknown>,
) {
  const id = String(record.id || '');
  if (running.has(id)) return record;
  running.add(id);
  let report: OperationReport;
  try {
    report = (await execute()) as OperationReport;
  } catch {
    report = { message: '请求失败，未取得服务端检查结果。' };
  } finally {
    running.delete(id);
  }
  showOperationResult(action, record.name || '', success, report);
  return record;
}

const pageConfig = computed(() => ({
  ...domainPageCrudConfig,
  rowActions: [
    {
      handler: async (record: DomainRecord) => {
        return runOperation(record, '检查邮件接收', '邮件接收功能可用', () =>
          domainService.checkEmailReceiving(
            String(record.id || ''),
            diagnostics,
          ),
        );
      },
      label: '检查邮件接收',
      loading: 'domain-request',
      permission: buildApiMethodPermissions(
        domainService,
        'checkEmailReceiving',
      ),
      reloadAfterAction: false as const,
      successMessage: false as const,
      visible: (record: DomainRecord) => Boolean(record.id),
    },
    {
      handler: async (record: DomainRecord) => {
        const result = await domainService.enableEmailReceiving(
          String(record.id || ''),
        );
        showEmailReceivingResult(result);
        return record;
      },
      label: '开启邮件接收',
      loading: 'domain-request',
      permission: buildApiMethodPermissions(
        domainService,
        'enableEmailReceiving',
      ),
      visible: (record: DomainRecord) =>
        Boolean(record.id) && !record.emailReceivingEnabled,
    },
    {
      handler: async (record: DomainRecord) => {
        return runOperation(
          record,
          '同步修复邮件接收',
          '同步修复完成，邮件接收功能可用',
          () =>
            domainService.syncEmailReceiving(
              String(record.id || ''),
              diagnostics,
            ),
        );
      },
      label: '同步修复邮件接收',
      successMessage: false as const,
      loading: 'domain-request',
      permission: buildApiMethodPermissions(
        domainService,
        'syncEmailReceiving',
      ),
      visible: (record: DomainRecord) =>
        Boolean(record.id) && Boolean(record.emailReceivingEnabled),
    },
    {
      handler: async (record: DomainRecord) => {
        if (!(await ensureOperationEnabled(record, 'dnsRecords')))
          return record;
        selectedDomain.value = record;
        dnsManagerOpen.value = true;
        return record;
      },
      label: '域名解析',
      permission: buildApiMethodPermissions(domainService, 'listDnsRecords'),
      reloadAfterAction: false as const,
      successMessage: false as const,
      visible: (record: DomainRecord) => operationVisible(record, 'dnsRecords'),
    },
    {
      handler: async (record: DomainRecord) => {
        if (!(await ensureOperationEnabled(record, 'syncStatus')))
          return record;
        const id = String(record.id || '');
        if (running.has(id)) return record;
        running.add(id);
        try {
          const result = await domainService.syncDomainStatus(
            id,
            undefined,
            diagnostics,
          );
          showOperationResult(
            '同步状态',
            record.name || '',
            '域名状态同步成功',
            result as OperationReport,
          );
        } catch {
          showOperationResult('同步状态', record.name || '', '', {
            message: '请求失败，未取得服务端同步结果。',
          });
        } finally {
          running.delete(id);
        }
        return record;
      },
      label: '同步状态',
      successMessage: false as const,
      loading: 'domain-request',
      permission: buildApiMethodPermissions(domainService, 'syncDomainStatus'),
      visible: (record: DomainRecord) => operationVisible(record, 'syncStatus'),
    },
    {
      beforeRequest: async (record: DomainRecord) => {
        if (!(await ensureOperationEnabled(record, 'renew'))) return false;
        if (!isDomainRenewDue(record)) {
          message.warning(
            `域名[${record.name || '-'}]还没有进入提前续期窗口，暂时无需续期`,
          );
          return false;
        }
        return confirmRenewDomain(record);
      },
      handler: async (record: DomainRecord) => {
        const result = await domainService.renewDomain(String(record.id || ''));
        showDomainOrderResult(result, '续期');
      },
      label: '续期域名',
      loading: 'domain-request',
      permission: buildApiMethodPermissions(domainService, 'renewDomain'),
      successMessage: false as const,
      visible: (record: DomainRecord) => operationVisible(record, 'renew'),
    },
  ],
}));

function showDomainOrderResult(result: DomainRecord, action: '申请' | '续期') {
  const status = result?.domainApplyStatus;
  if (status === 'Applying' || status === 'Renewing') {
    message.info(`域名${action}已受理，请稍后同步状态，勿重复提交`);
  } else if (status === 'Approved') {
    message.success(`域名${action}成功`);
  } else {
    message.warning(`域名${action}结果待核实，请先同步状态`);
  }
}

function showEmailReceivingResult(result?: DomainEmailReceivingStatus) {
  const details = [
    ...(result?.conflicts || []).map((item) => `冲突：${item}`),
    ...(result?.missingRecords || []).map((item) => `缺失：${item}`),
    ...(result?.warnings || []).map((item) => `提示：${item}`),
  ];
  if (result?.ready)
    message.success(`域名[${result.domain || '-'}]邮件接收 DNS 已就绪`);
  else message.warning(details.join('；') || '邮件接收 DNS 尚未就绪');
}

function operationVisible(record: DomainRecord, operation: string) {
  const id = String(record?.id || '');
  if (!id) return false;
  const profile = operationProfiles[id];
  if (!profile) {
    void loadOperationProfile(id);
    return false;
  }
  return Boolean(profile.operations?.[operation]?.visible);
}

async function loadOperationProfile(id: string) {
  if (operationProfiles[id]) return operationProfiles[id];
  const pending = operationProfileRequests.get(id);
  if (pending) return pending;

  const request = domainService
    .operationProfile(id, { timeout: 15_000 })
    .then(
      (profile) =>
        (operationProfiles[id] = profile || ({} as DomainOperationProfile)),
    )
    .catch(() => (operationProfiles[id] = {} as DomainOperationProfile))
    .finally(() => operationProfileRequests.delete(id));
  operationProfileRequests.set(id, request);
  return request;
}

async function ensureOperationEnabled(record: DomainRecord, operation: string) {
  const id = String(record?.id || '');
  const profile = await loadOperationProfile(id);
  const state = profile.operations?.[operation];
  if (!state?.enabled) {
    if (operation === 'syncStatus') {
      showOperationResult('同步状态', record.name || '', '', {
        steps: [
          {
            name: '供应商能力',
            state: 'UNSUPPORTED',
            detail: state?.reason || '当前供应商未启用状态查询',
          },
          ...[
            '供应商 API 连接与凭据',
            '远端域名状态',
            '到期时间',
            '本地状态写入',
          ].map((name) => ({
            name,
            state: 'SKIPPED' as const,
            detail: '前置条件未满足',
          })),
        ],
      });
    } else
      message.warning(state?.reason || '当前供应商不支持此操作或配置不可用');
    return false;
  }
  return true;
}

function filterSelectOption(input: string, option: any) {
  const keyword = input.trim().toLowerCase();
  if (!keyword) {
    return true;
  }

  const label = String(option?.label ?? '').toLowerCase();
  const value = String(option?.value ?? '').toLowerCase();

  return matchesPinyinFuzzySearch(input, label) || value.includes(keyword);
}

const isPlatformUser = computed(() => resolvePlatformUser(userStore.userInfo));

function normalizeDomainSuffix(suffix?: string) {
  const normalizedSuffix = String(suffix || '').trim();

  if (!normalizedSuffix) {
    return '';
  }

  return normalizedSuffix.startsWith('.')
    ? normalizedSuffix
    : `.${normalizedSuffix}`;
}

function normalizeDomainPrefix(prefix?: string) {
  return String(prefix || '')
    .trim()
    .replace(/^\.+/, '')
    .replace(/\.+$/, '');
}

function buildApplyDomain(prefix?: string, suffix?: string) {
  const normalizedPrefix = normalizeDomainPrefix(prefix);
  const normalizedSuffix = normalizeDomainSuffix(suffix);

  return normalizedPrefix && normalizedSuffix
    ? `${normalizedPrefix}${normalizedSuffix}`.toLowerCase()
    : '';
}

function parseDateTimeValue(value: unknown) {
  if (!value) {
    return Number.NaN;
  }

  if (value instanceof Date) {
    return value.getTime();
  }

  const normalized = String(value).trim().replace(' ', 'T');
  return new Date(normalized).getTime();
}

function getRenewBeforeMs(days?: number) {
  const normalizedDays = Number(days);
  return (
    (Number.isFinite(normalizedDays) && normalizedDays >= 0
      ? normalizedDays
      : 30) *
    24 *
    60 *
    60 *
    1000
  );
}

function isDomainRenewDue(record: Record<string, any>) {
  if (record?.neverExpires) {
    return false;
  }

  const expiredAt = parseDateTimeValue(record?.domainExpiredTime);

  if (Number.isNaN(expiredAt)) {
    return false;
  }

  return (
    expiredAt <=
    Date.now() +
      getRenewBeforeMs(
        getTenantSiteVendorDomainRenewBeforeDays(record?.providerName),
      )
  );
}

function confirmRenewDomain(record: Record<string, any>) {
  return new Promise<boolean>((resolve) => {
    Modal.confirm({
      width: '26rem',
      cancelText: '取消',
      content: `确认续期域名[${record.name || '-'}]吗？`,
      okText: '确定',
      title: '续期确认',
      onCancel: () => resolve(false),
      onOk: () => resolve(true),
    });
  });
}

function resetApplyDomainForm() {
  applyDomainForm.domain = '';
  applyDomainForm.domainApplyApi = undefined;
  applyDomainForm.domainPrefix = '';
  applyDomainForm.domainSuffix = undefined;
  applyDomainForm.providerName = undefined;
  applyDomainForm.tenantId = undefined;
}

function syncApplyDomain() {
  applyDomainForm.domain = buildApplyDomain(
    applyDomainForm.domainPrefix,
    applyDomainForm.domainSuffix,
  );
}

function getApplyDomainSuffixOptions() {
  return applyDomainForm.providerName
    ? getTenantSiteVendorSuffixOptions(applyDomainForm.providerName)
    : [];
}

function isSafeExternalUrl(url?: string) {
  try {
    return new URL(String(url || '')).protocol === 'https:';
  } catch {
    return false;
  }
}

function openDomainApply() {
  resetApplyDomainForm();
  domainApplyOpen.value = true;
  void loadApplyDomainOptions().catch(console.error);
}

// 申请专用选项仅在首次打开弹窗时读取，列表不为关闭的弹窗加载目录。
function loadApplyDomainOptions() {
  applyDomainOptionsRequest ??= Promise.all([
    tenantSiteVendorOptionsLoader().then((options) => {
      providerOptions.value = options;
    }),
    isPlatformUser.value
      ? tenantOptionsLoader().then((options) => {
          tenantOptions.value = options;
        })
      : Promise.resolve(),
  ]).then(() => undefined);
  return applyDomainOptionsRequest;
}

function closeDomainApply() {
  domainApplyOpen.value = false;
  resetApplyDomainForm();
}

function handleApplyDomainVendorChange(vendor?: string) {
  applyDomainForm.providerName = vendor;
  applyDomainForm.domainApplyApi = vendor
    ? getTenantSiteVendorApplyApi(vendor) || undefined
    : undefined;

  const suffixOptions = getTenantSiteVendorSuffixOptions(vendor);
  const suffixStillMatches =
    applyDomainForm.domainSuffix &&
    suffixOptions.some(
      (option) => option.value === applyDomainForm.domainSuffix,
    );

  if (!suffixStillMatches) {
    applyDomainForm.domainSuffix = undefined;
  }

  syncApplyDomain();
}

function handleApplyDomainSuffixChange(suffix?: string) {
  applyDomainForm.domainSuffix = suffix;
  applyDomainForm.domainApplyApi =
    (applyDomainForm.providerName
      ? getTenantSiteVendorApplyApi(applyDomainForm.providerName)
      : undefined) ||
    getTenantSiteSuffixApplyApi(suffix) ||
    undefined;
  syncApplyDomain();
}

function handleApplyDomainPrefixChange(prefix?: string) {
  applyDomainForm.domainPrefix = prefix || '';
  syncApplyDomain();
}

async function submitDomainApply(loadList?: () => Promise<void> | void) {
  const domainSuffix = normalizeDomainSuffix(applyDomainForm.domainSuffix);
  const domainPrefix = normalizeDomainPrefix(applyDomainForm.domainPrefix);
  const domain = buildApplyDomain(domainPrefix, domainSuffix);
  const domainApplyApi =
    applyDomainForm.domainApplyApi ||
    (applyDomainForm.providerName
      ? getTenantSiteVendorApplyApi(applyDomainForm.providerName)
      : undefined) ||
    getTenantSiteSuffixApplyApi(domainSuffix);

  if (!applyDomainForm.providerName) {
    message.warning('请选择域名供应商');
    return;
  }

  if (!domainSuffix) {
    message.warning('请选择域名后缀');
    return;
  }

  if (!domainPrefix) {
    message.warning('请输入域名前缀');
    return;
  }

  if (!domainApplyApi) {
    message.warning('未找到域名申请 API');
    return;
  }

  domainApplying.value = true;

  try {
    const result = await domainService.applyDomain({
      domain,
      domainApplyApi,
      providerName: applyDomainForm.providerName,
      tenantId: isPlatformUser.value ? applyDomainForm.tenantId : undefined,
    });
    showDomainOrderResult(result, '申请');
    closeDomainApply();
    await loadList?.();
  } catch (error) {
    console.error(error);
  } finally {
    domainApplying.value = false;
  }
}
</script>

<template>
  <CrudPage :config="pageConfig">
    <template #toolbar-extra="{ isListOperationVisible }">
      <Button
        v-if="
          isListOperationVisible('domain:apply', true) &&
          hasPermission(applyDomainPermission)
        "
        type="primary"
        @click="openDomainApply"
      >
        <IconifyIcon class="size-4" icon="lucide:globe-2" />
        申请域名
      </Button>
    </template>
    <template #modals="slotProps">
      <DnsRecordManager
        v-if="selectedDomain"
        v-model:open="dnsManagerOpen"
        :domain="selectedDomain"
        @saved="() => (slotProps as Record<string, any>).loadList?.()"
      />
      <Modal
        width="32.5rem"
        v-model:open="domainApplyOpen"
        :confirm-loading="domainApplying"
        destroy-on-close
        :mask-closable="false"
        title="申请域名"
        @cancel="closeDomainApply"
        @ok="
          () => submitDomainApply((slotProps as Record<string, any>).loadList)
        "
      >
        <Form
          id="domain-application"
          name="domainApplication"
          data-form-id="domain-application"
          data-form-name="申请域名"
          layout="vertical"
        >
          <Form.Item v-if="isPlatformUser" label="所属租户">
            <Select
              v-bind="selectViewport.select"
              v-model:value="applyDomainForm.tenantId"
              allow-clear
              class="w-full"
              :filter-option="filterSelectOption"
              :options="tenantOptions"
              placeholder="请选择所属租户"
              show-search
            />
          </Form.Item>
          <Form.Item label="域名供应商" required>
            <Select
              v-bind="selectViewport.select"
              v-model:value="applyDomainForm.providerName"
              allow-clear
              class="w-full"
              :filter-option="filterSelectOption"
              :options="providerOptions"
              placeholder="请选择域名供应商"
              show-search
              @change="
                (value) =>
                  handleApplyDomainVendorChange(value as string | undefined)
              "
            />
          </Form.Item>
          <Alert
            v-if="selectedProviderGuidance"
            class="mb-4"
            message="供应商申请与配置准备"
            show-icon
            type="info"
          >
            <template #description>
              <div class="space-y-3 pt-2">
                <div v-if="selectedProviderGuidance.prerequisites?.length">
                  <div class="text-foreground font-medium">前置条件</div>
                  <ul class="mb-0 mt-1 list-disc pl-5">
                    <li
                      v-for="item in selectedProviderGuidance.prerequisites"
                      :key="item"
                    >
                      {{ item }}
                    </li>
                  </ul>
                </div>
                <div v-if="selectedProviderGuidance.steps?.length">
                  <div class="text-foreground font-medium">简要步骤</div>
                  <ol class="mb-0 mt-1 list-decimal pl-5">
                    <li
                      v-for="item in selectedProviderGuidance.steps"
                      :key="item"
                    >
                      {{ item }}
                    </li>
                  </ol>
                </div>
                <div class="flex flex-wrap gap-3">
                  <a
                    v-if="
                      isSafeExternalUrl(selectedProviderGuidance.applicationUrl)
                    "
                    :href="selectedProviderGuidance.applicationUrl"
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    前往申请/注册
                  </a>
                  <a
                    v-if="
                      isSafeExternalUrl(
                        selectedProviderGuidance.documentationUrl,
                      )
                    "
                    :href="selectedProviderGuidance.documentationUrl"
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    查看官方配置文档
                  </a>
                </div>
              </div>
            </template>
          </Alert>
          <Form.Item label="域名后缀" required>
            <Select
              v-bind="selectViewport.select"
              v-model:value="applyDomainForm.domainSuffix"
              allow-clear
              class="w-full"
              :disabled="!applyDomainForm.providerName"
              :filter-option="filterSelectOption"
              :options="getApplyDomainSuffixOptions()"
              placeholder="请先选择域名供应商"
              show-search
              @change="
                (value) =>
                  handleApplyDomainSuffixChange(value as string | undefined)
              "
            />
          </Form.Item>
          <Form.Item label="域名前缀" required>
            <Input
              :value="applyDomainForm.domainPrefix"
              class="w-full"
              placeholder="请输入域名前缀"
              @update:value="
                (value) =>
                  handleApplyDomainPrefixChange(value as string | undefined)
              "
            />
          </Form.Item>
          <Form.Item label="完整域名">
            <Input
              :value="applyDomainForm.domain"
              class="w-full"
              disabled
              placeholder="由前缀和后缀自动生成"
            />
          </Form.Item>
        </Form>
      </Modal>
    </template>
  </CrudPage>
</template>
