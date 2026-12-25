import { createApp, h } from 'vue';
import { installFormControlPresentation } from '../../../../../packages/business/admin-framework/src/framework-commons/shared/form-control-presentation';
import '../../../../../packages/business/admin-framework/src/framework-commons/app/styles/form-control-presentation.css';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { useAccessStore, useUserStore } from '@vben/runtime/stores';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import { setAdminFrameworkRuntime } from '../../../../../packages/business/admin-framework/src/framework-commons/runtime';
import CrudPage from '../../../../../packages/business/admin-framework/src/framework-commons/shared/dynamic-crud-page.vue';
import InterfaceScaleControl from '../../../../../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';
import LayoutContent from '../../../../../packages/@core/ui/src/vendor/layout/components/layout-content.vue';

const pinia = createPinia();
setActivePinia(pinia);
useUserStore().setUserInfo({ id: 'crud-height', superAdmin: true, roles: [] } as any);
useAccessStore().setAccessCodes([]);
const noSettings = async () => null as any;
setAdminFrameworkRuntime({requestClient:{get:noSettings,post:noSettings,put:noSettings,delete:noSettings,request:noSettings}});
const router = createRouter({history:createMemoryHistory(),routes:[{path:'/',component:{render:()=>null}}]});
await router.push('/'); await router.isReady();
// 对照测试默认 25 条。高度测试用 50 条滚动长表和 5 条末页。
const count = new URLSearchParams(location.search).has('longTable') ? 55 : 25;
const records = Array.from({length:count},(_,i)=>({id:String(i+1),name:`记录 ${i+1}`,detail:`详细内容 ${i+1}`,owner:`负责人 ${i+1}`}));
const config = {
  apiBase:'/Fixture',title:'高度测试',allowCreate:false,allowEdit:false,allowDelete:false,allowRetrieve:false,allowExport:false,
  apiService:{list:async ({pageIndex=1,pageSize=10}:any)=>({items:records.slice((pageIndex-1)*pageSize,pageIndex*pageSize),totals:records.length})},
  fields:[{key:'name',label:'名称',table:true,width:400,fixed:'left'},{key:'detail',label:'内容',table:true,width:1500},{key:'owner',label:'负责人',table:true,width:400,fixed:'right'}],
};
const app = createApp({render:()=>h('div',{class:'fixture'},[h('header',[h(InterfaceScaleControl,{userId:'crud-height'})]),h('div',{class:'fixture-main'},[h(LayoutContent as any,{contentCompact:'wide',contentCompactWidth:1200,padding:0,marginTop:0,marginBottom:0,marginLeft:0,marginRight:0},{default:()=>h(CrudPage as any,{config})})])])});
installFormControlPresentation(app);
app.use(pinia).use(router).mount('#app');
