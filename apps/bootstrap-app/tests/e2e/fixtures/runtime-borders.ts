import { createApp, h, ref } from 'vue';
import { createPinia } from 'pinia';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import Panel from '../../../../../packages/business/admin-framework/src/framework-commons/shared/draggable-floating-panel.vue';
import Editor from '../../../../../packages/business/admin-framework/src/framework-commons/shared/javascript-code-editor.vue';
import Scale from '../../../../../packages/business/admin-framework/src/framework-commons/app/interface-scale-control.vue';
import source from '../../../../../packages/business/admin-framework/src/framework-commons/app/api/dynamic-verify-code.ts?raw';

// 仅渲染实际内联样式，不调用验证接口。
const styles = Array.from(
  source.matchAll(/'([^'\n]*border:[^'\n]*solid hsl[^'\n]*)'/g),
  (m) => m[1],
);
const text = ref('');
createApp({
  render: () =>
    h('main', { style: 'margin:3rem;width:30rem' }, [
      h(Scale, { userId: 'border-test' }),
      h('div', { style: 'height:10rem' }, [
        h(Editor, {
          modelValue: text.value,
          'onUpdate:modelValue': (s: string) => (text.value = s),
        }),
      ]),
      h('output', text.value),
      h(
        Panel,
        { persist: false, top: 120, left: 990, name: '移动' },
        { default: () => h('div', { style: 'padding:1rem' }, '拖拽测试') },
      ),
      ...styles.map((style, i) =>
        i < 2
          ? h('img', {
              class: 'sample',
              style,
              alt: '示例',
              src: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="110" height="40"><text y="25">ABC</text></svg>',
            })
          : h('div', { class: 'sample', style }, '示例提示'),
      ),
    ]),
})
  .use(createPinia())
  .mount('#app');
