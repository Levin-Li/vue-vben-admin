import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { buildTenantSiteCapabilityOptions } from '../tenant-site-capability';

const domainPageSource = readFileSync(
  'packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/domain/index.vue',
  'utf8',
);
const tenantPluginSettingSource = readFileSync(
  'packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/tenant-plugin-setting/index.vue',
  'utf8',
);
const sharedGuidanceSource = readFileSync(
  'packages/business/oak-base-admin/src/modules/com_levin_oak_base/views/provider-onboarding-guidance.vue',
  'utf8',
);

describe('供应商申请引导', () => {
  it('保留 Name.com 的名称、沙箱地址与付费后缀', () => {
    const api = 'https://api.dev.name.com/core/v1';
    const options = buildTenantSiteCapabilityOptions([
      {
        domainApplyApi: api,
        hasFreeDomain: false,
        name: 'Name.com',
        supportedDomainSuffixes: ['.com'],
      },
    ]);
    expect(options.vendorOptions).toEqual([{ label: 'Name.com', value: 'Name.com' }]);
    expect(options.vendorApplyApiMap['Name.com']).toBe(api);
    expect(options.vendorSuffixOptionsMap['Name.com']).toEqual([
      { label: '.com (Name.com)', value: '.com' },
    ]);
  });

  it('仅按免费能力追加显示文案，保留原始名称、顺序、后缀与申请地址', () => {
    const options = buildTenantSiteCapabilityOptions([
      { hasFreeDomain: false, name: '普通供应商' },
      {
        domainApplyApi: 'https://free.example/api',
        hasFreeDomain: true,
        name: '示例供应商',
        supportedDomainSuffixes: ['example.org'],
      },
      { name: 'DNSHe' },
    ]);

    expect(options.vendorOptions).toEqual([
      { label: '普通供应商', value: '普通供应商' },
      { label: '示例供应商（提供免费域名）', value: '示例供应商' },
      { label: 'DNSHe', value: 'DNSHe' },
    ]);
    const vendor = options.vendorOptions[1]!.value;
    expect(options.vendorApplyApiMap[vendor]).toBe('https://free.example/api');
    expect(options.vendorSuffixOptionsMap[vendor]).toEqual([
      { label: '.example.org (示例供应商)', value: '.example.org' },
    ]);
    expect(options.suffixVendorMap['.example.org']).toBe(vendor);
  });

  it('按供应商保存并返回接入引导', () => {
    const guidance = {
      applicationUrl: 'https://vendor.example/register',
      documentationUrl: 'https://docs.vendor.example/api',
      prerequisites: ['准备管理员邮箱'],
      steps: ['注册账户'],
    };

    const options = buildTenantSiteCapabilityOptions([
      {
        name: '示例供应商',
        onboardingGuidance: guidance,
        supportedDomainSuffixes: ['.example'],
      },
    ]);

    expect(options.vendorOnboardingGuidanceMap['示例供应商']).toEqual(guidance);
  });

  it('在域名申请页随供应商切换展示安全外链和简要步骤', () => {
    expect(domainPageSource).toContain('selectedProviderGuidance');
    expect(domainPageSource).toContain('getTenantSiteVendorOnboardingGuidance');
    expect(domainPageSource).toContain('简要步骤');
    expect(domainPageSource).toContain('前往申请/注册');
    expect(domainPageSource).toContain('target="_blank"');
    expect(domainPageSource).toContain('rel="noopener noreferrer"');
  });

  it('在租户插件配置弹窗提供右侧 Markdown 指南', () => {
    expect(tenantPluginSettingSource).toContain('currentProviderGuidance');
    expect(tenantPluginSettingSource).toContain('<ProviderGuidance');
    expect(sharedGuidanceSource).toContain('placement="right"');
    expect(sharedGuidanceSource).toContain('renderSafeMarkdown');
    expect(sharedGuidanceSource).toContain('配置指南');
  });
});
