import type { Component, PropType, VNode } from 'vue';
import type { RouteLocationNormalizedLoadedGeneric } from 'vue-router';

import { cloneVNode, defineComponent, h, isVNode, KeepAlive } from 'vue';

type RouteViewComponent = Component | string | VNode;

function transformRouteComponent(component: RouteViewComponent) {
  if (!component) {
    console.error(
      'Component view not found，please check the route configuration',
    );
    return undefined;
  }

  return component;
}

// 权限刷新可能重建组件。让 KeepAlive 的同一缓存键始终对应同一包装类型。
function withRouteCacheName(
  vnode: VNode,
  routeName: string,
  byName: Map<string, Component>,
) {
  const type = vnode.type;
  if (!routeName || (typeof type !== 'object' && typeof type !== 'function'))
    return vnode;

  let wrapper = byName.get(routeName);
  if (!wrapper) {
    wrapper = defineComponent({
      name: routeName,
      props: {
        content: { required: true, type: Object as PropType<VNode> },
      },
      setup(props) {
        return () => cloneVNode(props.content);
      },
    });
    byName.set(routeName, wrapper);
  }
  return h(wrapper, {
    content: vnode,
    key: JSON.stringify([routeName, vnode.key]),
  });
}

export const RouteContentRenderer = defineComponent({
  name: 'RouteContentRenderer',
  props: {
    component: {
      required: true,
      type: null as unknown as PropType<RouteViewComponent>,
    },
    exclude: {
      default: undefined,
      type: [Array, String, RegExp] as PropType<RegExp | string | string[]>,
    },
    include: {
      default: undefined,
      type: [Array, String, RegExp] as PropType<RegExp | string | string[]>,
    },
    keepAlive: {
      default: false,
      type: Boolean,
    },
    route: {
      required: true,
      type: Object as PropType<RouteLocationNormalizedLoadedGeneric>,
    },
    routeKey: {
      required: true,
      type: String,
    },
  },
  setup(props) {
    const wrappers = new Map<string, Component>();
    return () => {
      const component = transformRouteComponent(props.component);

      if (!component) {
        return null;
      }

      const content = isVNode(component)
        ? cloneVNode(component, { key: props.routeKey })
        : h(component as Component | string, { key: props.routeKey });
      const routeName = String(props.route.name || '');
      const routeView = props.keepAlive
        ? withRouteCacheName(content, routeName, wrappers)
        : content;

      if (!props.keepAlive) {
        return routeView;
      }

      return h(
        KeepAlive,
        {
          exclude: props.exclude,
          include: props.include,
        },
        {
          default: () => routeView,
        },
      );
    };
  },
});

export { transformRouteComponent };
