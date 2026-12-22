<script setup lang="ts">
import { computed, h, ref } from 'vue';

import { useUserStore } from '@vben/runtime/stores';
import { notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import { usePermission } from '@levin/admin-framework/framework-commons/permission';
import { isPlatformUser } from '@levin/admin-framework/framework-commons/shared/user-identity';
import { Button, message, Modal } from 'ant-design-vue';

import { servicePluginSettingService as service } from '../api/service-plugin-setting-service';

const props = defineProps<{
  pluginName?: string;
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
  const label = [
    props.pluginName,
    servicePluginProviderCode,
    servicePluginProviderInstanceCode,
  ]
    .filter((value, index, all) => index === all.indexOf(value))
    .filter(Boolean)
    .join(' / ');
  Modal.confirm({
    title: '检查已保存配置 · ' + label,
    content:
      '检查已保存的配置。外部插件先连接受信主机，部分插件会使用已保存凭据执行只读查询。本地插件检查运行条件。不会发信、下单或修改供应商数据。',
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
        const business = result.business ?? 'Skipped';
        const local = business === 'Local';
        const problem = [
          'Rejected',
          'Limited',
          'Failed',
          'Unconfigured',
        ].includes(business);
        const hostStatus = {
          Connected: '可达',
          Failed: '连接失败',
          NotTested: '未连接',
        }[result.network];
        const apiStatus = {
          Passed: '查询成功',
          Failed: '查询失败',
          Limited: '受限',
          Rejected: '访问被拒绝',
          Unconfigured: '缺少配置',
          Skipped: '未执行',
          Local: '无需调用',
        }[business];
        const display =
          !result.valid || problem || result.network === 'Failed'
            ? Modal.warning
            : result.network === 'Connected'
              ? Modal.success
              : Modal.info;
        display({
          title: '连通性检查 · ' + label,
          content: h('div', { class: 'space-y-2' }, [
            ...(local
              ? [h('strong', '本地检查' + (result.valid ? '通过' : '未通过'))]
              : [
                  h('div', '1. 服务主机 · ' + hostStatus),
                  h('div', '2. 业务接口 · ' + apiStatus),
                ]),
            h('p', result.message),
          ]),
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
