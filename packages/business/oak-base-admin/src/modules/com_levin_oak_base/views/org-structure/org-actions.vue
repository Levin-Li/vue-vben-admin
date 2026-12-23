<script setup lang="ts">
import { useRouter } from 'vue-router';
import { Button } from 'ant-design-vue';
import { usePermission } from '@levin/admin-framework/framework-commons/permission';
import { userService } from '../../api/user-service';
import { viewMembers } from './member-navigation';
import { memberScope } from './structure';

defineProps<{ record: Record<string, any>; canCreate: boolean }>();
const emit = defineEmits<{
  add: [record: Record<string, any>];
  child: [record: Record<string, any>];
}>();
const router = useRouter();
const { canCall } = usePermission();
</script>
<template>
  <template v-if="memberScope(record)">
    <Button
      v-if="canCall(userService, 'create')"
      size="small"
      type="link"
      @click="emit('add', record)"
      >添加成员</Button
    >
    <Button
      v-if="canCall(userService, 'list')"
      size="small"
      type="link"
      @click="viewMembers(router, record)"
      >查看成员</Button
    >
    <Button
      v-if="canCreate"
      size="small"
      type="link"
      @click="emit('child', record)"
      >新建下级</Button
    >
  </template>
</template>
