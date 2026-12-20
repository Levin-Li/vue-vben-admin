<script setup lang="ts">
import { computed, ref } from 'vue';

import { useUserStore } from '@vben/runtime/stores';
import { notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import { usePermission } from '@levin/admin-framework/framework-commons/permission';
import { isPlatformUser } from '@levin/admin-framework/framework-commons/shared/user-identity';
import { Button, message, Modal } from 'ant-design-vue';

import { servicePluginSettingService as service } from '../api/service-plugin-setting-service';

const props = defineProps<{
  record: {
    id?: string;
    optimisticLock?: number;
    servicePluginProviderCode?: string;
    servicePluginProviderInstanceCode?: string;
    tenantId?: null | string;
  };
}>();
const { canCall } = usePermission();
const user = useUserStore();
const busy = ref(false);
const canCheck = () => canCall(service, 'checkConnectivity');
const allowed = computed(canCheck);

function check() {
  const {
    id,
    tenantId,
    optimisticLock,
    servicePluginProviderCode,
    servicePluginProviderInstanceCode,
  } = props.record;
  if (!allowed.value || !id || optimisticLock == null || busy.value) return;
  const actor = user.userInfo?.id;
  const label = [servicePluginProviderCode, servicePluginProviderInstanceCode]
    .filter(Boolean)
    .join(' / ');
  Modal.confirm({
    title: '检查已保存配置 · ' + label,
    content:
      '校验配置结构。仅向受信服务发起 TLS 握手，不发送密钥或业务请求，不验证账号权限。',
    okText: '开始检查',
    cancelText: '取消',
    async onOk() {
      if (
        !canCheck() ||
        actor !== user.userInfo?.id ||
        tenantId !== props.record.tenantId ||
        busy.value ||
        id !== props.record.id ||
        optimisticLock !== props.record.optimisticLock
      ) {
        message.warning('配置或权限已变化，请刷新后重试');
        return;
      }
      busy.value = true;
      try {
        const result = await service.checkConnectivity(
          { id, ...(isPlatformUser(user.userInfo) ? { tenantId } : {}) },
          optimisticLock,
        );
        const display =
          !result.valid || result.network === 'Failed'
            ? Modal.warning
            : result.network === 'Connected'
              ? Modal.success
              : Modal.info;
        display({
          title: '连通性检查 · ' + label,
          content: result.message,
          okText: '知道了',
        });
      } catch (error) {
        notifyApiErrorOnce(error);
      } finally {
        busy.value = false;
      }
    },
  });
}
</script>

<template>
  <Button
    v-if="allowed"
    :disabled="!record.id || record.optimisticLock == null"
    :loading="busy"
    type="link"
    size="small"
    @click="check"
  >
    测试连通性
  </Button>
</template>
