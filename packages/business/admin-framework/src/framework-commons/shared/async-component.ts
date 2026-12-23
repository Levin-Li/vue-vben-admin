import {
  defineAsyncComponent,
  type AsyncComponentLoader,
  type Component,
} from 'vue';

const resourceFailure =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading (?:CSS )?chunk .* failed|Unable to preload CSS for/i;
let notice: Promise<void> | undefined;

async function offerRefresh() {
  let message = '组件加载失败，请检查网络后刷新页面。';
  try {
    // 比较当前入口和最新页面的模块地址，不执行返回的页面脚本。
    const selector = 'script[type="module"][src]';
    const current = document.querySelector<HTMLScriptElement>(selector);
    if (current) {
      const response = await fetch(location.pathname, {
        cache: 'no-store',
        signal: AbortSignal.timeout(3000),
      });
      if (response.ok && !response.redirected) {
        const html = new DOMParser().parseFromString(
          await response.text(),
          'text/html',
        );
        const latest = html.querySelector(selector)?.getAttribute('src');
        if (latest && new URL(latest, location.href).href !== current.src)
          message = '检测到新版本，请刷新页面加载最新组件。';
      }
    }
  } catch {
    // 版本检查失败仍需提示，不能遮蔽原始导入错误。
  }
  if (window.confirm(message + '\n刷新会丢失未保存的内容，是否立即刷新？'))
    location.reload();
}

export async function loadComponent<T>(loader: () => Promise<T>): Promise<T> {
  try {
    return await loader();
  } catch (error) {
    if (!(error instanceof Error && resourceFailure.test(error.message)))
      throw error;
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
  try {
    return await loader();
  } catch (error) {
    if (error instanceof Error && resourceFailure.test(error.message)) {
      notice ??= offerRefresh().finally(() => {
        notice = undefined;
      });
      await notice;
    }
    throw error;
  }
}

export function defineAdminAsyncComponent<T extends Component>(
  loader: AsyncComponentLoader<T>,
) {
  return defineAsyncComponent<T>(() => loadComponent(loader));
}
