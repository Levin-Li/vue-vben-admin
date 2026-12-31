import { vUiLocal } from './ui-semantics';
import { withDirectives } from 'vue';
import type { VNode } from 'vue';
import { Comment, Fragment, Text, defineComponent, h, ref } from 'vue';
import { Button, Popover } from 'ant-design-vue';

// 先由页面按授权、业务状态和顺序渲染，省略号只折叠已有节点，不重新构造业务动作。
function visible(nodes: VNode[]): VNode[] {
  return nodes.flatMap((node) => {
    if (
      node.type === Comment ||
      (node.type === Text && !String(node.children).trim())
    )
      return [];
    if (node.type === Fragment && Array.isArray(node.children))
      return visible(node.children as VNode[]);
    return [node];
  });
}
export default defineComponent({
  name: 'CrudActionStrip',
  props: { fixed: Boolean, count: { type: Number, default: 2 } },
  setup(props, { slots }) {
    const open = ref(false);
    return () => {
      const items = visible(slots.default?.() ?? []);
      const count =
        Number.isInteger(props.count) && props.count > 0 ? props.count : 2;
      if (props.fixed || items.length <= count) return items;
      return [
        ...items.slice(0, count),
        h(
          Popover,
          {
            placement: 'bottomRight',
            trigger: ['hover', 'click'],
            mouseEnterDelay: 0.1,
            mouseLeaveDelay: 0.18,
            open: open.value,
            'onUpdate:open': (v: boolean) => {
              open.value = v;
            },
            overlayClassName: 'crud-more-popover',
          },
          {
            default: () =>
              withDirectives(
                h(
                  Button,
                  {
                    type: 'link',
                    size: 'small',
                    'aria-label': '更多操作',
                    'aria-haspopup': 'menu',
                    'aria-expanded': open.value,
                    class: 'crud-action-more',
                    onKeydown: (e: KeyboardEvent) => {
                      if (e.key === 'Escape') open.value = false;
                    },
                  },
                  () => '•••',
                ),
                [[vUiLocal]],
              ),
            content: () =>
              h(
                'div',
                {
                  class:
                    'flex max-h-80 min-w-32 flex-col items-stretch gap-1 overflow-auto',
                  onKeydown: (e: KeyboardEvent) => {
                    if (e.key === 'Escape') open.value = false;
                  },
                  onClick: (event: MouseEvent) => {
                    const b = (event.target as Element).closest('button');
                    if (b && !b.disabled && !b.hasAttribute('data-confirm'))
                      open.value = false;
                  },
                },
                items.slice(count),
              ),
          },
        ),
      ];
    };
  },
});
