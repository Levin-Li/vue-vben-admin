import { createApp, h, defineComponent } from 'vue';
import '@vben/runtime/styles';
import '@vben/runtime/styles/antd';
import { useExpandable } from '../../../../../packages/@core/ui/src/vendor/form/form-render/expandable';
import Point from '../../../../../packages/effects/common-ui/src/components/captcha/point-selection-captcha/index.vue';
import Slider from '../../../../../packages/effects/common-ui/src/components/captcha/slider-captcha/index.vue';
import Behavior from '../../../../../packages/business/admin-framework/src/framework-commons/app/views/_core/authentication/behavior-captcha.vue';

const pixel =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
document.documentElement.style.zoom =
  new URLSearchParams(location.search).get('scale') || '1';
const Grid = defineComponent({
  setup() {
    const { keepFormItemIndex } = useExpandable({
      showCollapseButton: true,
      collapsedRows: 2,
    } as Parameters<typeof useExpandable>[0]);
    return () =>
      h(
        'div',
        {
          ref: 'wrapperRef',
          id: 'rows',
          'data-index': keepFormItemIndex.value,
          style:
            'display:grid;grid-template-columns: repeat(3,80px);grid-auto-rows:32px;row-gap:8px',
        },
        Array.from({ length: 12 }, (_, i) => h('div', '字段' + i)),
      );
  },
});
createApp({
  render: () =>
    h('main', { style: 'padding:20px;display:grid;gap:20px;width:500px' }, [
      h(Grid),
      h('div', { id: 'point' }, [h(Point, { captchaImage: pixel })]),
      h(Slider, { wrapperStyle: { width: '320px' }, isSlot: true }),
      h('div', { id: 'behavior', style: 'width:240px' }, [
        h(Behavior, {
          challenge: {
            mode: 'OBSTACLE_AVOIDANCE',
            challengeId: 'layout-fixture',
            prompt: '尺寸测试',
            payload: {
              kind: 'path',
              image: pixel,
              width: 320,
              height: 180,
              ballRadius: 14,
              start: { x: 24, y: 150 },
            },
          },
        }),
      ]),
    ]),
}).mount('#app');
