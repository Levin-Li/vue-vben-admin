import manifest from './help-content/manifest.json';

export const HELP_CENTER_PATH = '/clob/V1/HelpCenter';

export interface HelpDocument {
  audience: '开发者' | '用户' | '管理员';
  resource?: string;
  id: string;
  module: string;
  pages: Array<{ path: string; view: string }>;
  sha256: string;
  source: string;
  title: string;
  type: '使用手册' | '使用指南' | '实现说明' | '开发指南';
}

// Vite 在构建时解析文件 URL。即使文档很小也不允许转成 data URI 或 JS 字符串。
const assets = import.meta.glob<string>('./help-content/*.md', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});
export const helpDocuments: HelpDocument[] =
  manifest.documents as HelpDocument[];
const requests = new Map<string, Promise<string>>();
export function readHelpDocument(id: string): Promise<string> {
  const doc = findHelpDocument(id);
  const url = doc && assets['./help-content/' + doc.id + '.md'];
  if (!url || !doc) return Promise.reject(Error('文档未登记'));
  const cached = requests.get(id);
  if (cached) return cached;
  const request = fetch(url, { credentials: 'same-origin', redirect: 'error' })
    .then(async (response) => {
      if (
        !response.ok ||
        response.headers.get('content-type')?.includes('text/html')
      )
        throw Error('文档正文加载失败');
      const content = await response.text();
      if (!content.trim() || /^\s*<(?:!doctype html|html)/i.test(content))
        throw Error('文档正文无效');
      return content;
    })
    .catch((error) => {
      requests.delete(id);
      throw error;
    });
  requests.set(id, request);
  return request;
}
export const helpCenterVersion = manifest.version;

export function helpDocumentUrl(id: string, section?: string) {
  const query = new URLSearchParams({ doc: id });
  return `${HELP_CENTER_PATH}?${query}${section ? `#${encodeURIComponent(section)}` : ''}`;
}

export function findHelpDocument(id: string) {
  return helpDocuments.find((document) => document.id === id);
}
