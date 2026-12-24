/** 桌面顶栏和底部控制共用折叠状态。旧版隐藏偏好首次点击直接展开。 */
export function nextSidebarState(sidebar: { collapsed: boolean; hidden: boolean }) {
  return { hidden: false, collapsed: !sidebar.hidden && !sidebar.collapsed };
}
