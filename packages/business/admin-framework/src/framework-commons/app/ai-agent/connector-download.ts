import macURL from '../../../../connection-assistant/LevinConnector-macOS.zip?url&no-inline';
import x64URL from '../../../../connection-assistant/LevinConnector-Windows-amd64.exe?url&no-inline';
import armURL from '../../../../connection-assistant/LevinConnector-Windows-arm64.exe?url&no-inline';
import manifestURL from '../../../../connection-assistant/manifest.json?url&no-inline';

export class ConnectorDownloadError extends Error {}

export const localAddress = 'http://127.0.0.1:17653';
export const downloads = [
  {
    file: 'LevinConnector-macOS.zip',
    label: 'macOS',
    url: macURL,
    note: '支持 Apple 芯片和 Intel',
  },
  {
    file: 'LevinConnector-Windows-amd64.exe',
    label: 'Windows x64',
    url: x64URL,
    note: '大多数 Windows 电脑',
  },
  {
    file: 'LevinConnector-Windows-arm64.exe',
    label: 'Windows ARM64',
    url: armURL,
    note: '使用 ARM 芯片的电脑',
  },
] as const;

export function validConnectorAddress(raw: string) {
  if (raw === localAddress) return true;
  if (!/^https:\/\/\d+\.\d+\.\d+\.\d+:17653$/.test(raw)) return false;
  try {
    const url = new URL(raw);
    const [a, b] = url.hostname.split('.').map(Number);
    return (
      url.origin === raw &&
      (a === 10 ||
        (a === 172 && Number(b) >= 16 && Number(b) <= 31) ||
        (a === 192 && b === 168))
    );
  } catch {
    return false;
  }
}

export async function fetchConnector(file: string, signal: AbortSignal) {
  const entry = downloads.find((item) => item.file === file);
  if (!entry) throw new ConnectorDownloadError('无效版本');
  async function read(path: string, label: string) {
    const url = new URL(path, document.baseURI);
    if (url.origin !== window.location.origin)
      throw new ConnectorDownloadError('请从本站下载');
    const result = await fetch(url, {
      signal,
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
    if (!result.ok)
      throw new ConnectorDownloadError(
        label + '请求失败（HTTP ' + result.status + '），请检查站点部署。',
      );
    if (result.headers.get('content-type')?.toLowerCase().includes('text/html'))
      throw new ConnectorDownloadError(
        label + '地址返回了网页，请管理员检查静态资源和站点路由。',
      );
    return result;
  }
  const manifest = await read(manifestURL, '下载清单');
  const entries = await manifest.json().catch(() => {
    throw new ConnectorDownloadError('下载清单格式错误，请检查站点部署。');
  });
  if (entries?.pairing !== 'per-origin' || 'origin' in entries)
    throw new ConnectorDownloadError('安装包清单版本不兼容');
  const files = entries?.files;
  const meta = files?.[file];
  if (
    !meta ||
    !Number.isSafeInteger(meta.size) ||
    meta.size <= 0 ||
    meta.size > 64_000_000 ||
    !/^[a-f\d]{64}$/.test(meta.sha256)
  )
    throw new ConnectorDownloadError('安装包清单无效');
  const response = await read(entry.url, entry.label + ' 安装包');
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== meta.size)
    throw new ConnectorDownloadError('安装包不完整');
  if (!globalThis.crypto?.subtle)
    throw new ConnectorDownloadError(
      '当前浏览器无法校验文件，请通过 HTTPS 使用新版浏览器。',
    );
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  if (
    Array.from(new Uint8Array(hash), (v) =>
      v.toString(16).padStart(2, '0'),
    ).join('') !== meta.sha256
  )
    throw new ConnectorDownloadError('安装包校验失败');
  if (signal.aborted) throw new ConnectorDownloadError('下载已取消');
  return new Blob([bytes], {
    type: file.endsWith('.zip')
      ? 'application/zip'
      : 'application/octet-stream',
  });
}
