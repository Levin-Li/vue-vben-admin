import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import { createPinia } from 'pinia';
import { Button, DatePicker, Dropdown, Menu, Modal, Popover, Select, Table, Tooltip } from 'ant-design-vue';
import InterfaceScaleControl from '../../../../../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';
import UserOrgSelector from '../../../../../packages/business/admin-framework/src/framework-commons/shared/user-org-selector.vue';
import UserDropdown from '../../../../../packages/effects/layouts/src/widgets/user-dropdown/user-dropdown.vue';
import { menuIndicatorStyle } from '../../../../../packages/@core/ui/src/vendor/menu/components/menu-indicator';
import 'ant-design-vue/dist/reset.css';
import '@vben/runtime/styles';
import Panel from '../../../../../packages/business/admin-framework/src/framework-commons/shared/draggable-floating-panel.vue';

const Fixture = defineComponent({
  setup() {
    const userId = ref('scale-user-a');
    const open = ref(false);
    const menu = ref<HTMLElement>();
    const current = ref(0);
    const indicator = ref<Record<string, string>>({ opacity: '0' });
    const profileClicked = ref(false);
    const updateMenu = () => nextTick(() => {
      const root = menu.value;
      const selected = root?.querySelector<HTMLElement>('.fixture-active');
      if (root && selected) indicator.value = menuIndicatorStyle(root, selected);
    });
    return () =>
      h('div', { style: 'padding:16px' }, [
        h(Panel,{name:'浮动检查',persist:false,left:680,top:430},{default:()=>h('span',{style:'padding:1rem'},'可移动')}),
        h(InterfaceScaleControl, { userId: userId.value }),
        h(UserOrgSelector, { placeholder: '请选择用户或组织', selectableTypes: ['org'], orgLoadApi: async () => [{ id: 'org1', name: '示例组织' }] }),
        h('div', { style: 'position:fixed;top:8px;right:8px;z-index:50', 'data-testid': 'edge-user-menu' }, [
          h(UserDropdown, { text: '测试管理员', enableShortcutKey: false, profileMenu: { text: '个人中心测试', handler: () => { profileClicked.value = true; } } }),
        ]),
        h('span', { 'data-testid': 'profile-click-result' }, profileClicked.value ? '已选择' : '未选择'),
        h('div', { ref: menu, style: 'position:relative;width:200px;padding:4px', 'data-testid': 'test-menu' }, [
          h('div', { style: { position: 'absolute', top: '0', left: '0', background: 'blue', ...indicator.value }, 'data-testid': 'indicator' }),
          ...['菜单一', '菜单二'].map((name, i) => h('button', { class: current.value === i ? 'fixture-active' : '', style: 'display:block;position:relative;width:100%;height:36px', onClick: () => { current.value = i; updateMenu(); } }, name)),
        ]),
        h(Select, {
          'aria-label': '边缘选择',
          style: 'position:fixed;right:12px;bottom:12px;width:160px',
          options: [{ label: '边缘选项', value: 'edge' }],
        }),
        h(DatePicker, { placeholder: '选择日期' }),
        h(DatePicker.RangePicker, { 'aria-label': '选择日期范围' }),
        h(Dropdown, { trigger: ['click'] }, {
          default: () => h(Button, { 'aria-label': '操作菜单' }, () => '操作菜单'),
          overlay: () => h(Menu, { items: [{ key: 'action', label: '菜单操作' }] }),
        }),
        h(Popover, { trigger: 'click', placement: 'bottomLeft' }, {
          default: () => h(Button, { 'aria-label': '浮层操作' }, () => '浮层操作'),
          content: () => h('button', '浮层按钮'),
        }),
        h(Tooltip, { title: '提示内容', placement: 'topLeft' }, () => h(Button, '提示按钮')),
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
createApp(Fixture).use(createPinia()).mount('#app');
