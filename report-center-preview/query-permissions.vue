<script setup lang="ts">
import {ref} from 'vue';
import {Button,ConfigProvider} from 'ant-design-vue';
import PermissionDialog from '@report-role-dialog';
import {setLocalPermissionTree} from './role-rbac';
const open=ref(false);
const query='com.levin.oak.report:报表:fictional-report:orders';
const other='com.levin.oak.report:报表:fictional-report:customers';
const group='com.levin.oak.report:DataAttrGroup:fictional-member-hash:access';
const permissions=ref<string[]>([query,group]);
setLocalPermissionTree([{id:'module',name:'报表',nodeType:'Module',children:[{id:'type',name:'报表',nodeType:'ResourceType',children:[{id:'fictional-report',name:'虚构经营报表',nodeType:'Resource',children:[{id:query,name:'订单统计',nodeType:'Action',permissionExpr:query,attrGroups:[{name:'经营指标',permissionExpr:group,entityName:'虚构经营报表 / 订单统计',attributes:['订单金额']}]},{id:other,name:'客户统计',nodeType:'Action',permissionExpr:other}]}]}]}]);
async function load(){return {id:'fictional-role',name:'虚构验收角色',permissions:[...permissions.value]};}
async function save(changes:{permissions:string[]}){permissions.value=[...changes.permissions];}
</script>
<template><ConfigProvider><main class="p-6 grid gap-4"><p>隔离控件验收 · 虚构权限目录与角色，仅保存在当前页面；不连接业务授权服务。</p><Button @click="open=true">打开统一权限分配</Button><p aria-label="当前虚构授权">{{permissions.join('、')||'未授予数据集权限'}}</p><PermissionDialog v-model:open="open" :load-target="load" :save-target="save"/></main></ConfigProvider></template>
