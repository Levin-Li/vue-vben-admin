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
  if (!downloads.some((d) => d.file === file)) throw new Error('无效版本');
  const env = (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env;
  const base = new URL(env?.BASE_URL || '/', window.location.origin);
  if (base.origin !== window.location.origin) throw new Error('请从本站下载');
  async function read(name: string) {
    const url = new URL(`connection-assistant/${name}`, base);
    const result = await fetch(url, {
      signal,
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
    if (!result.ok || result.headers.get('content-type')?.includes('text/html'))
      throw new Error('安装包暂不可用');
    return result;
  }
  const manifest = await read('manifest.json');
  const entries = await manifest.json();
  const files = entries?.files;
  const meta = files?.[file];
  if (
    !meta ||
    !Number.isSafeInteger(meta.size) ||
    meta.size <= 0 ||
    meta.size > 64_000_000 ||
    !/^[a-f\d]{64}$/.test(meta.sha256)
  )
    throw new Error('安装包清单无效');
  const response = await read(file);
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== meta.size) throw new Error('安装包不完整');
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  if (
    Array.from(new Uint8Array(hash), (v) =>
      v.toString(16).padStart(2, '0'),
    ).join('') !== meta.sha256
  )
    throw new Error('安装包校验失败');
  signal.throwIfAborted();
  return new Blob([bytes], {
    type: file.endsWith('.zip')
      ? 'application/zip'
      : 'application/octet-stream',
  });
}
