import { createApp, defineComponent, h, ref } from 'vue';
import { Button, Modal, Table } from 'ant-design-vue';
import InterfaceScaleControl from '../../../../../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';
import 'ant-design-vue/dist/reset.css';

const Fixture = defineComponent({
  setup() {
    const userId = ref('scale-user-a');
    const open = ref(false);
    return () =>
      h('div', { style: 'padding:16px' }, [
        h(InterfaceScaleControl, { userId: userId.value }),
        h(
          Button,
          {
            onClick: () => {
              userId.value =
                userId.value === 'scale-user-a'
                  ? 'scale-user-b'
                  : 'scale-user-a';
            },
          },
          () => '切换用户',
        ),
        h(
          Button,
          {
            onClick: () => {
              open.value = true;
            },
          },
          () => '打开弹窗',
        ),
        h(Table, {
          columns: [{ title: '名称', dataIndex: 'name' }],
          dataSource: [{ key: '1', name: '测试数据' }],
          pagination: false,
        }),
        h(
          Modal,
          {
            open: open.value,
            width: 1040,
            bodyStyle: { height: '720px', maxHeight: 'calc(100vh - 220px)' },
            title: '测试弹窗',
            'onUpdate:open': (value: boolean) => {
              open.value = value;
            },
            onCancel: () => {
              open.value = false;
            },
          },
          () => '测试内容',
        ),
      ]);
  },
});
createApp(Fixture).mount('#app');
