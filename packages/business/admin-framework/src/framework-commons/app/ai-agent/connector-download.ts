export class ConnectorDownloadError extends Error {}

export const localAddress = 'http://127.0.0.1:17653';
export const downloads = [
  {
    file: 'LevinConnector-macOS.zip',
    label: 'macOS',
    note: '支持 Apple 芯片和 Intel',
  },
  {
    file: 'LevinConnector-Windows-amd64.exe',
    label: 'Windows x64',
    note: '大多数 Windows 电脑',
  },
  {
    file: 'LevinConnector-Windows-arm64.exe',
    label: 'Windows ARM64',
    note: '使用 ARM 芯片的电脑',
  },
] as const;

export function validConnectorAddress(raw: string) {
  if (raw === localAddress) return true;
  if (!/^https?:\/\/\d+\.\d+\.\d+\.\d+:17653$/.test(raw)) return false;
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

// 站点清单是受信任的校验依据，CDN 只提供所选二进制文件。
export function connectorDirectory(base: string) {
  const path = new URL(base || '/', window.location.origin).pathname;
  const root = new URL(window.location.origin);
  root.pathname = path.endsWith('/') ? path : path + '/';
  return new URL('connection-assistant/', root);
}
export function connectorFileURL(
  directory: URL,
  version: unknown,
  cdnBase: unknown,
  file: string,
) {
  if (
    typeof version !== 'string' ||
    !/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9_-]+)?$/.test(version) ||
    !downloads.some((d) => d.file === file)
  )
    throw new ConnectorDownloadError('安装包清单版本或文件名无效');
  let base = directory;
  if (cdnBase !== undefined) {
    try {
      if (typeof cdnBase !== 'string') throw Error();
      base = new URL(cdnBase);
      if (
        base.protocol !== 'https:' ||
        base.username ||
        base.password ||
        base.search ||
        base.hash
      )
        throw Error();
      if (!base.pathname.endsWith('/')) base.pathname += '/';
    } catch {
      throw new ConnectorDownloadError('请管理员检查 HTTPS CDN 下载目录。');
    }
  }
  return new URL(version + '/' + file, base);
}

export async function fetchConnector(file: string, signal: AbortSignal) {
  const entry = downloads.find((item) => item.file === file);
  if (!entry) throw new ConnectorDownloadError('无效版本');
  const directory = connectorDirectory(import.meta.env.BASE_URL);
  async function read(url: URL, label: string) {
    const result = await fetch(url, {
      signal,
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
    if (!result.ok)
      throw new ConnectorDownloadError(
        label +
          '请求失败（HTTP ' +
          result.status +
          '），请检查连接助手独立静态目录。',
      );
    if (result.headers.get('content-type')?.toLowerCase().includes('text/html'))
      throw new ConnectorDownloadError(
        label + '地址返回了网页，请管理员检查静态资源和站点路由。',
      );
    return result;
  }
  const manifest = await read(new URL('manifest.json', directory), '下载清单');
  const entries = await manifest.json().catch(() => {
    throw new ConnectorDownloadError(
      '下载清单格式错误，请检查连接助手独立静态目录。',
    );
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
  const response = await read(
    connectorFileURL(directory, entries.version, entries.cdnBase, file),
    entry.label + ' 安装包',
  );
  const length = response.headers.get('content-length');
  if (
    length &&
    !response.headers.get('content-encoding') &&
    Number(length) !== meta.size
  )
    throw new ConnectorDownloadError('安装包不完整');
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
