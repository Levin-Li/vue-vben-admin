import type {Directive} from 'vue';

// 仅公共界面组件声明自身的纯可见性效果，业务页不为助手登记。
// DOM 文本和属性不能自行获得此能力；实际元素必须由受信任组件登记。
const localControls=new WeakSet<HTMLElement>();
export function registerLocalUiControl(element:HTMLElement){
 localControls.add(element);
 return ()=>localControls.delete(element);
}
export function isLocalUiControl(element:HTMLElement){if(localControls.has(element))return true;
 if(element.matches('input[type=checkbox],input[type=radio]')){
  const wrapper=element.closest<HTMLElement>('label,.ant-checkbox-wrapper,.ant-radio-wrapper');
  return !!wrapper&&localControls.has(wrapper);
 }
 return false;}
export const vUiLocal:Directive<HTMLElement,boolean|undefined>={
 mounted(element,binding){if(binding.value!==false)localControls.add(element);},
 updated(element,binding){if(binding.value===false)localControls.delete(element);else localControls.add(element);},
 unmounted(element){localControls.delete(element);}
};
