import { webcrypto } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import { requestClient } from '../request';

vi.mock('ant-design-vue', () => ({ message: { error: vi.fn() } }));
vi.mock('@vben/runtime/hooks', () => ({ useAppConfig: () => ({ apiURL: '/api' }) }));
vi.mock('@vben-core/foundation/preferences', () => ({ preferences: { app: { locale: 'zh-CN', enableRefreshToken: false } } }));
vi.mock('@vben/runtime/stores', () => ({ useAccessStore: () => ({ accessToken: 'test-token' }), useUserStore: () => ({ userInfo: {} }) }));
vi.mock('@levin/admin-framework/framework-commons/app/store', () => ({ useAuthStore: vi.fn() }));
vi.mock('../../../data-attr-policy', () => ({ assertDataAttrSessionReady: vi.fn(), dataAttrRequestPath: (path: string) => path, isDataAttrPolicyReady: () => true }));
vi.mock('../dynamic-verify-code', () => ({ createDynamicVerifyCodeInterceptor: () => ({ fulfilled: (response: unknown) => response }) }));

describe('主动加密请求客户端', () => {
  it('客户端应用、资金、交易、合同与发票真实请求拦截器附带加密声明并加密写入正文', async () => {
    vi.stubGlobal('crypto', webcrypto);
    const seen: any[] = [];
    const originalAdapter = requestClient.instance.defaults.adapter;
    requestClient.instance.defaults.adapter = async (config) => {
      seen.push(config);
      return { config, data: { code: 0, data: {} }, headers: {}, status: 200, statusText: 'OK' };
    };
    const paths: Record<string, { delete?: string[]; get?: string[]; post?: string[]; put?: string[] }> = {
      ClientApp: {
        get: ['list', 'retrieve', 'clearCache'],
        post: ['create', 'batchCreate'],
        put: ['update', 'batchUpdate'],
        delete: ['delete', 'batchDelete'],
      },
      FundAccount: { get: ['list', 'retrieve', 'exList', 'getMatchedFundExchangeRuleList', 'getMatchedPayChannelList'], post: ['create', 'gift', 'qrCodeRecharge', 'qrCodeRechargeExchange'] },
      FundAccountLog: { get: ['list', 'retrieve'] },
      PayOrder: { get: ['list', 'retrieve', 'payQuery', 'refundQuery'], post: ['create', 'pay', 'applyRefund', 'refund'] },
      EContract: { get: ['list', 'retrieve', 'signingEntry', 'signingLog', 'ownServiceSettings', 'platformServiceStatus', 'use/document-page', 'use/document-reference'], post: ['saveDraft', 'createFromTemplate', 'prepareManualApplication', 'prepareResignApplication', 'prepareTemplateApplication', 'regenerateFromTemplate', 'copyForResign', 'submitSigning', 'cancelSigning', 'archive', 'syncSigningStatus', 'resumePlatformSigning', 'verifyUncertainSigning', 'ownServiceSettings', 'setOwnServiceEnabled', 'openPlatformService', 'refreshPlatformService'], put: ['updateDraft', 'ownServiceSettings'] },
      EContractTemplate: { get: ['list', 'retrieve'], post: ['create', 'publish', 'archive'], put: ['update'] },
      EInvoice: { get: ['list', 'retrieve'], post: ['issue', 'redIssue', 'reconcile'] },
      EInvoiceProviderConnection: { get: ['availableLegalSubjects', 'list'], post: ['completeAuthorization', 'activate'] },
    };
    try {
      for (const [resource, methods] of Object.entries(paths)) {
        for (const [method, actions] of Object.entries(methods)) {
          for (const action of actions) {
            const url = `/com.levin.oak.base/V1/api/${resource}/${action}`;
            if (method === 'get') await requestClient.get(url);
            else if (method === 'delete') await requestClient.delete(url);
            else if (method === 'put') await requestClient.put(url, { marker: 'sensitive-test-value' });
            else await requestClient.post(url, { marker: 'sensitive-test-value' });
          }
        }
      }
      expect(seen.length).toBeGreaterThan(50);
      for (const config of seen) {
        expect(config.headers.get('X-UrlAcl-Crypto-Algorithm'), config.url).toBe('AES_GCM');
        expect(config.headers.get('X-UrlAcl-Crypto-Iv'), config.url).toBeTruthy();
        expect(config.headers.get('X-UrlAcl-Crypto-Nonce'), config.url).toBeTruthy();
        if (['put', 'post'].includes(String(config.method).toLowerCase()))
          expect(String(config.data), config.url).not.toContain('sensitive-test-value');
      }
    } finally {
      requestClient.instance.defaults.adapter = originalAdapter;
      vi.unstubAllGlobals();
    }
  });

  it('指定的列表、详情及编辑路径发送加密声明，编辑正文不是明文', async () => {
    vi.stubGlobal('crypto', webcrypto);
    const seen: any[] = [];
    const originalAdapter = requestClient.instance.defaults.adapter;
    requestClient.instance.defaults.adapter = async (config) => {
      seen.push(config);
      return { config, data: { code: 0, data: {} }, headers: {}, status: 200, statusText: 'OK' };
    };
    try {
      const prefix = '/com.levin.oak.base/V1/api';
      const common = ['Role', 'User', 'LegalSubject', 'MemberUser', 'TrafficControlRule', 'UrlExAcl', 'DataMaskingSetting', 'Dict', 'PayChannel'];
      for (const name of common) {
        await requestClient.get(`${prefix}/${name}/list`);
        await requestClient.get(`${prefix}/${name}/retrieve`);
        await requestClient.put(`${prefix}/${name}/update`, { marker: 'private-test-value' });
      }
      for (const name of ['Customer', 'ChannelPartner', 'SupplierPartner']) {
        await requestClient.get(`${prefix}/${name}/list`);
        await requestClient.get(`${prefix}/${name}/retrieve`);
        await requestClient.put(`${prefix}/${name}/update${name}`, { marker: 'private-test-value' });
      }
      expect(seen).toHaveLength(36);
      for (const config of seen) {
        expect(config.headers.get('X-UrlAcl-Crypto-Algorithm')).toBe('AES_GCM');
        expect(config.headers.get('X-UrlAcl-Crypto-Iv')).toBeTruthy();
        expect(config.headers.get('X-UrlAcl-Crypto-Nonce')).toBeTruthy();
        if (String(config.method).toLowerCase() === 'put') {
          expect(String(config.data)).not.toContain('private-test-value');
        }
      }
    } finally {
      requestClient.instance.defaults.adapter = originalAdapter;
      vi.unstubAllGlobals();
    }
  });
});
