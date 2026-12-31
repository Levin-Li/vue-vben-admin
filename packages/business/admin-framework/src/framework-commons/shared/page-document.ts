import { downloadFileFromBlob } from '@vben/runtime/utils';
import { message } from 'ant-design-vue';

/** 每个页面只传入自己的静态资源表。按钮选文件，运行时不接受 URL 或目录。 */
export function createPageDocumentDownloader(assets: Record<string, string>) {
  const documents = new Map<string, string>();
  for (const [path, url] of Object.entries(assets)) {
    const name = path.slice(path.lastIndexOf('/') + 1);
    if (documents.has(name)) throw new Error(`页面文档重名：${name}`);
    documents.set(name, url);
  }

  return async (fileName: string) => {
    const url = documents.get(fileName);
    if (!url) {
      message.error('未找到指定的页面文档');
      return;
    }
    try {
      const response = await fetch(url, {
        credentials: 'same-origin',
        redirect: 'error',
      });
      // 部署缺少静态文件时，代理可能以 200 返回应用入口 HTML。
      if (
        !response.ok ||
        response.headers.get('content-type')?.includes('text/html')
      ) {
        throw new Error('无法读取文档');
      }
      const source = await response.blob();
      if (!source.size) throw new Error('文档为空');
      downloadFileFromBlob({ fileName, source });
    } catch {
      message.error('文档下载失败，请刷新页面后重试');
    }
  };
}
