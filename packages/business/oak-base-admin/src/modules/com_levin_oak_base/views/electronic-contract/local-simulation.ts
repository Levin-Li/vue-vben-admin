/** 本机模拟入口只允许显式开启的本地开发页面。 */
export function isLocalSimulationEnabled(
  development: boolean,
  hostname: string,
  search: string,
): boolean {
  return (
    development &&
    ['127.0.0.1', '::1', '[::1]', 'localhost'].includes(hostname) &&
    new URLSearchParams(search).get('econtractSimulation') === '1'
  );
}

/** 只允许开发模式打开本机模拟签署路径，不放宽真实服务地址规则。 */
export function trustedSimulationSigningUrl(
  value: string,
  origin: string,
  development: boolean,
): boolean {
  if (!development) return false;
  try {
    const url = new URL(value, origin);
    return (
      url.protocol === 'http:' &&
      !url.username &&
      !url.password &&
      !url.hash &&
      ['127.0.0.1', '::1', '[::1]', 'localhost'].includes(url.hostname) &&
      url.pathname.startsWith(
        '/com.levin.oak.base/V1/api/EContractSimulation/esign/mock-sign/',
      )
    );
  } catch {
    return false;
  }
}
