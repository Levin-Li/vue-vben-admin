<script setup lang="ts">
import {
  Alert,
  Badge,
  Calendar,
  Form,
  FormItem,
  Slider,
  Space,
  Transfer,
  message,
  notification,
  Button,
  Card,
  Cascader,
  Checkbox,
  Collapse,
  CollapsePanel,
  DatePicker,
  Drawer,
  Input,
  InputNumber,
  Menu,
  MenuItem,
  Modal,
  Pagination,
  Popconfirm,
  Radio,
  Select,
  Steps,
  Switch,
  Table,
  Tabs,
  TabPane,
  Tag,
  TimePicker,
  Tooltip,
  Tree,
} from 'ant-design-vue';
import { Plus } from '@vben/runtime/icons';
import { ref } from 'vue';
import RuntimeForm from '../../../../../packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/dev/RuntimeSchemaFormDemo.vue';
import ScaleControl from '../../../../../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';

const options = [{ label: '选项', value: 'item' }];
const extended = location.search.includes('extended');
const modal = ref(false);
const drawer = ref(false);
function showNotices() {
  message.info('操作完成', 0);
  notification.info({
    message: '更新提醒',
    description: '测试通知内容',
    duration: 0,
  });
}
</script>

<template>
  <main class="flex flex-wrap items-center gap-2 p-4">
    <ScaleControl user-id="ant-controls-fixture" />
    <Button type="primary" id="add"><Plus class="size-4" />新增</Button>
    <Button type="primary" id="apply"><Plus class="size-4" />申请域名</Button>
    <Button size="small" id="small">小按钮</Button>
    <Button size="large" id="large">大按钮</Button>
    <Button shape="circle" id="circle"
      ><template #icon><Plus class="size-4" /></template
    ></Button>
    <Input class="w-40" value="输入框" />
    <InputNumber :value="20" />
    <Select class="test-select w-36" value="item" :options="options" />
    <Cascader class="w-36" :options="options" />
    <DatePicker /><TimePicker /> <Checkbox checked>选择</Checkbox
    ><Radio checked>单选</Radio><Switch checked /> <Tag closable>标签</Tag
    ><Badge :count="12" />
    <Pagination :total="30" />
    <Button @click="modal = true">打开弹窗</Button>
    <Button @click="drawer = true">打开抽屉</Button>
    <Modal v-model:open="modal" title="编辑">弹窗正文</Modal>
    <Drawer v-model:open="drawer" title="设置">抽屉正文</Drawer>
    <Tooltip title="帮助信息"><Button id="help-tip">提示</Button></Tooltip>
    <Popconfirm title="确认操作？"><Button>确认框</Button></Popconfirm>
    <Tree :tree-data="[{ key: '1', title: '树节点' }]" />
    <Menu mode="vertical"><MenuItem key="1">菜单</MenuItem></Menu>
    <Card title="卡片">卡片内容</Card>
    <Collapse
      ><CollapsePanel key="1" header="折叠面板"
        >面板内容</CollapsePanel
      ></Collapse
    >
    <Tabs
      ><TabPane key="1" tab="页面一" /><TabPane key="2" tab="页面二"
    /></Tabs>
    <Table
      :data-source="[{ key: 1, name: '示例' }]"
      :columns="[{ title: '名称', dataIndex: 'name' }]"
      :pagination="false"
    />
    <Steps :items="[{ title: '填写' }, { title: '提交' }]" />
    <section class="w-full" v-if="extended">
      <Button id="notices" @click="showNotices">通知</Button>
      <Space id="tools"><Button>操作一</Button><Button>操作二</Button></Space>
      <RuntimeForm />
      <Alert message="提示" show-icon />
      <Slider class="w-48" :marks="{ 50: '一半' }" />
      <Form
        ><FormItem name="check"><Checkbox>表单勾选</Checkbox></FormItem></Form
      >
      <Select
        class="w-48"
        mode="multiple"
        :value="['item']"
        :options="options"
      />
      <Tree
        default-expand-all
        :tree-data="[
          { key: 'p', title: '父项', children: [{ key: 'c', title: '子项' }] },
        ]"
      />
      <Transfer
        :data-source="[{ key: 'one', title: '条目' }]"
        :render="(item) => item.title"
      />
      <Calendar class="w-80" :fullscreen="false" />
    </section>
  </main>
</template>
