import { describe, expect, it } from 'vitest';

import {
  isLocalSimulationEnabled,
  trustedSimulationSigningUrl,
} from '../local-simulation';

describe('本机模拟入口', () => {
  it('仅本地开发页面显式启用时显示', () => {
    expect(
      isLocalSimulationEnabled(true, '127.0.0.1', '?econtractSimulation=1'),
    ).toBe(true);
    expect(isLocalSimulationEnabled(true, 'localhost', '')).toBe(false);
    expect(
      isLocalSimulationEnabled(false, '127.0.0.1', '?econtractSimulation=1'),
    ).toBe(false);
    expect(
      isLocalSimulationEnabled(true, 'example.com', '?econtractSimulation=1'),
    ).toBe(false);
  });

  it('仅允许开发环境访问本机模拟器的签署入口', () => {
    const origin = 'http://127.0.0.1:15666';
    const url =
      'http://127.0.0.1:18081/com.levin.oak.base/V1/api/EContractSimulation/esign/mock-sign/test/0/token';
    expect(trustedSimulationSigningUrl(url, origin, true)).toBe(true);
    expect(trustedSimulationSigningUrl(url, origin, false)).toBe(false);
    expect(
      trustedSimulationSigningUrl('http://127.0.0.1:18081/admin', origin, true),
    ).toBe(false);
    expect(
      trustedSimulationSigningUrl(
        'http://example.com/com.levin.oak.base/V1/api/EContractSimulation/esign/mock-sign/x',
        origin,
        true,
      ),
    ).toBe(false);
  });
});
