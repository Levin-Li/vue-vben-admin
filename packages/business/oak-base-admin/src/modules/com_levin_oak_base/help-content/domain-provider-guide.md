# 域名与验证码插件设计使用指南

本文说明基础模块中域名服务插件、验证码插件和验证码发送插件的设计、配置来源、配置处理规则和接入方式。

## 1. 适用范围

本文覆盖三类插件：

- 域名服务插件：负责域名可用性检查、申请、续期、状态同步、DNS 解析记录维护和 ACME DNS-01 验证记录写入。
- 验证码插件：负责生成和校验图片验证码、短信验证码、邮箱验证码、人机交互验证码和 MFA 验证码。
- 发送通道插件：负责真正发送短信验证码或邮箱验证码。

核心代码入口：

| 类型 | 接口 | 默认实现示例 |
| --- | --- | --- |
| 统一验证码服务 | `BizVerifyCodeService` | `BizVerifyCodeServiceImpl` |
| 文本验证码插件 | `TextVerifyCodeServicePlugin` | 短信、邮箱、图片、MFA 的上层插件 |
| 短信验证码插件 | `SmsVerifyServicePlugin` | `DefaultSmsVerifyServicePlugin` |
| 邮箱验证码插件 | `EmailVerifyServicePlugin` | `DefaultEmailVerifyServicePlugin` |
| 图片验证码插件 | `CaptchaVerifyServicePlugin` | `DefaultCaptchaVerifyServicePlugin`, `HappyCaptchaVerifyServicePlugin` |
| 人机交互验证码插件 | `HmiVerifyServicePlugin` | `DefaultHmiVerifyServicePlugin`，当前为独立插件接口 |
| MFA 验证码插件 | `MfaVerifyServicePlugin` | `GoogleMfaVerifyServicePlugin` |
| 短信发送通道 | `SmsSendServicePlugin` | `Sms4JSmsSendServicePlugin`, `WlwxSmsSendServicePlugin` |
| 邮箱发送通道 | `EmailSendServicePlugin` | `DefaultEmailSendServicePlugin` |
| 域名服务插件 | `DomainApplyServicePlugin` | `CloudflareDomainApplyServicePlugin`, `DynadotDomainApplyServicePlugin`, `SpaceshipDomainApplyServicePlugin`, `DNSHeDomainApplyServicePlugin`, `DeSecDomainApplyServicePlugin`, `DynuDomainApplyServicePlugin`, `Dynv6DomainApplyServicePlugin`, `GnameDomainApplyServicePlugin`, `GoDaddyDomainApplyServicePlugin`, `NamecheapDomainApplyServicePlugin`, `NameComDomainApplyServicePlugin` |

## 2. 插件选择与启停

这些插件都交给 Spring Plugin 的 `PluginRegistry` 选择。选择逻辑分两层：

1. 先按插件的 `supports(...)` 判断是否支持当前请求。
2. 再按 `Ordered#getOrder()` 排序，排序靠前的插件优先。

插件排序和业务可用性来自 `ServicePlugin` 表。插件第一次被调用时，`BizServicePluginService#getPluginOrder(...)` 会自动创建一条服务插件记录，记录字段包括：

| 字段 | 用途 |
| --- | --- |
| `type` | 插件类型，一般是接口简单类名，例如 `SmsSendServicePlugin`、`DomainApplyServicePlugin`。 |
| `className` | 插件实现类完整类名。 |
| `name` | 管理端展示名称。 |
| `enable` | 是否启用。 |
| `orderCode` | 排序值。当前实现返回 `-orderCode` 作为 Spring 插件排序，`orderCode` 越大越优先。 |
| `expiredTime` | 到期后不应继续作为可用插件使用。 |

插件 Bean 还可以通过 Spring 配置启停，配置前缀为 `plugin.com.levin.oak.base.`。例如：

```yaml
plugin:
  com:
    levin:
      oak:
        base:
          DefaultSmsVerifyCodeServicePlugin: true
          SmsSendService: true
          CloudflareDomainApplyServicePlugin: true
```

多数默认插件 `matchIfMissing = true`，也就是不显式关闭时会自动注册 Bean。需要停用某个插件时，优先在“服务插件”中禁用，或通过 Spring property 关闭 Bean。

## 3. 配置来源

插件配置主要来自三处。

### 3.1 登录配置

验证码长度、有效期、是否允许模拟验证码、禁用验证码类型等来自 `LoginCfg`。默认配置会从 `OakFrameworkProperties` 拷贝，然后按租户从系统设置读取。设置 code 为：

```text
<当前用户类型> + LoginCfg
```

常用字段：

| 字段 | 说明 |
| --- | --- |
| `verifyCodeLen` | 验证码长度，最小按 4 处理。 |
| `verifyCodeDurationOfMinutes` | 验证码有效期，最小按 3 分钟处理。 |
| `enableLoginVerifyCode` | 是否启用登录验证码。 |
| `enableApiDynamicVerifyCode` | 是否启用非登录接口动态验证码。 |
| `enableMockVerifyCode` | 是否允许模拟验证码。只有 `dev`、`test`、`local` 环境真正生效。 |
| `disableVerifyCodeTypeList` | `VerifyCodeType` 枚举多选，JSON 仍以名称保存，例如 `["Sms", "Email"]`。 |

### 3.2 系统设置

发送通道和域名供应商参数来自 `BizSettingService`。当调用方传入默认创建函数时，如果配置不存在，系统会自动创建一条可编辑的默认配置。

`BizSettingService#getValue(Type, tenantId, code, supplier)` 的规则：

- 配置不存在且传入 `supplier` 时，自动创建默认配置。
- 配置存在但 `enable = false` 时，返回 `null`。
- JSON 类型会按目标配置类反序列化。
- `updateValue(tenantId, code, valueContent)` 只更新已存在配置，不会自动创建。

注意：供应商 API 配置不要靠禁用系统设置来停用插件。部分插件会假定配置对象存在，停用供应商应使用“服务插件”禁用或 Spring property 关闭 Bean。

### 3.3 服务插件记录

插件启停、排序、到期和审计状态来自 `ServicePlugin`。域名插件的 `isAvailable()` 会先检查服务插件记录是否可用，再检查供应商密钥是否已经替换默认占位值。

## 4. 验证码插件设计

验证码统一入口为 `BizVerifyCodeService`：

```java
VerifyCode<?> genCode(VerifyCodeType type, String tenantId, String appId, String account, Map<String, ? extends Serializable> genParams);

boolean verify(VerifyCodeType type, String tenantId, String appId, String account, Object verifyData);
```

`VerifyCodeType` 当前包括：

| 类型 | 用途 |
| --- | --- |
| `Captcha` | 图片验证码。 |
| `Hmi` | 人机交互验证码，例如滑块、旋转、点选。 |
| `Bio` | 生物识别预留类型。 |
| `Sms` | 短信验证码。 |
| `Email` | 邮箱验证码。 |
| `Mfa` | 多因子验证码，默认 Google Authenticator。 |

调用流程：

1. `BizVerifyCodeServiceImpl` 根据 `VerifyCodeType` 从 `TextVerifyCodeServicePlugin` 注册表中选择插件，当前适用于 `Sms`、`Email`、`Captcha`、`Mfa` 等文本校验型插件。
2. 短信和邮箱账号如果传入的是登录名，会自动加载用户并替换为用户手机号或邮箱。
3. 插件生成验证码并按 `tenantId + appId + account + code` 写入 Redisson `RMapCache`。
4. 非模拟验证码返回前会清空明文 `code`。
5. 校验时按同样 key 删除缓存，验证码一次性使用。

## 5. 验证码发送通道

短信、邮箱验证码插件只负责生成和校验验证码，真正发送由发送通道插件完成。

### 5.1 短信发送

短信验证码由 `DefaultSmsVerifyServicePlugin` 生成，再通过 `PluginRegistry<SmsSendServicePlugin, String>` 按手机号选择发送通道。

服务插件设置中，“默认短信验证码插件”只有一个默认逻辑供应商，它负责验证码生成、缓存与核验，不是短信云厂商清单。阿里云、腾讯云等实际发送供应商应在“默认短信发送插件”（`Sms4JSmsSendServicePlugin`）中选择，其候选按当前安装的 Sms4J 供应商工厂动态列出；未来无线使用独立的 `WlwxSmsSendServicePlugin`。只更改验证码插件的默认供应商项不会切换短信发送通道。

现有短信发送插件：

| 插件 | 配置 code | 说明 |
| --- | --- | --- |
| `Sms4JSmsSendServicePlugin` | `SMS` 或 `SMS|<appId>` | 基于 sms4j，支持多个云厂商。 |
| `WlwxSmsSendServicePlugin` | `SMS` 或 `SMS|<appId>` | 未来无线短信通道。 |

短信配置查找规则：

1. 如果有 `appId`，配置 code 为 `SMS|<appId>`；否则为 `SMS`。
2. 先读取当前 `tenantId` 下的配置。
3. 租户配置不存在时读取全局配置。
4. 全局配置也不存在时自动创建全局默认配置。
5. 配置不存在、未启用、`channelType` 为空或供应商配置不完整时，发送失败并返回错误信息。

sms4j 配置形态：

```json
{
  "channelType": "Aliyun",
  "defaultChannel": "Aliyun_default",
  "Aliyun_default": {
    "configId": "Aliyun_default",
    "accessKeyId": "...",
    "accessKeySecret": "...",
    "signature": "...",
    "templateId": "..."
  }
}
```

`channelType` 必须匹配 sms4j 的供应商名称。具体字段以自动创建的默认配置模板和 sms4j 对应供应商配置类为准。

未来无线配置形态：

```json
{
  "channelType": "Wlwx",
  "defaultChannel": "Wlwx_default",
  "Wlwx_default": {
    "apiUrl": "https://sms.wlwxpro.com/sendVariantSms",
    "code": "客户编码",
    "password": "客户密码",
    "template": "【xx科技】您的验证码{$var1}，3分钟内有效，如非本人操作，请忽略！"
  }
}
```

`template` 必须包含 `{$var1}`，插件会把验证码作为第一个变量发送。

### 5.2 邮箱发送

邮箱验证码由 `DefaultEmailVerifyServicePlugin` 生成，再通过 `PluginRegistry<EmailSendServicePlugin, String>` 按邮箱选择发送通道。

默认邮箱发送插件为 `DefaultEmailSendServicePlugin`，配置 code 为：

- `EMAIL`
- `EMAIL|<appId>`

邮箱配置读取当前 `tenantId` 下的配置；不存在时会按当前 `tenantId` 自动创建模板。常用字段来自 Spring `MailProperties`，并扩展 `sign`：

```json
{
  "sign": "系统名称",
  "host": "smtp.example.com",
  "port": 465,
  "username": "noreply@example.com",
  "password": "smtp-password",
  "protocol": "smtp",
  "defaultEncoding": "UTF-8",
  "properties": {
    "mail.smtp.auth": "true",
    "mail.smtp.ssl.enable": "true"
  }
}
```

必填项：`sign`、`host`、`username`、`password`。发送成功时插件返回原验证码；否则抛出异常或返回错误信息。

### 5.3 图片验证码

图片验证码由 `CaptchaVerifyServicePlugin` 生成。现有实现：

- `DefaultCaptchaVerifyServicePlugin`：基于 EasyCaptcha，默认在 `GifCaptcha` 和 `SpecCaptcha` 中选择。
- `HappyCaptchaVerifyServicePlugin`：基于 HappyCaptcha。

生成参数可传：

| 参数 | 说明 |
| --- | --- |
| `type` | `DefaultCaptchaVerifyServicePlugin` 可指定 `Gif`、`Spec` 等前缀。 |
| `width` 或 `w` | 图片宽度。 |
| `height` 或 `h` | 图片高度。 |

图片验证码返回 `interactionData`，通常为 Base64 图片内容，`interactionDataType` 为 `image/gif`。校验忽略大小写。

### 5.4 HMI 人机交互验证码

`DefaultHmiVerifyServicePlugin` 基于 Tianai Captcha，支持滑块、旋转、拼接、文字点选等交互类型。生成时返回第三方组件的交互数据，前端按 `interactionData` 渲染控件；校验时提交 Tianai 的 `ImageCaptchaTrack` 数据。

注意：HMI 插件当前是 `HmiVerifyServicePlugin` 独立接口，不属于 `TextVerifyCodeServicePlugin`。如果要把 HMI 暴露到 `/rbac/getVerifyCode` 这样的统一验证码入口，需要补充 HMI 的注册表选择逻辑或提供一个文本验证码适配插件。

### 5.5 MFA 验证码

`GoogleMfaVerifyServicePlugin` 基于 Google Authenticator：

- `genSecretKey()` 生成密钥。
- `genQrCode(issuer, label, secretKey)` 生成 `otpauth://` URI。
- `verify(...)` 使用用户绑定的 `mfaSecretKey` 校验 TOTP。

管理端用户相关接口会通过 `PluginRegistry<MfaVerifyServicePlugin, VerifyCodeType>` 获取 MFA 插件。

密码登录使用 MFA 时，不在账号输入阶段探测账号能力：只有账号密码已通过服务端审计后，密码登录挑战接口才会返回 `Mfa`。已绑定 MFA 的账号不能用图片验证码替代 MFA；短信和邮箱的非密码登录保持原有行为。两步挑战、上下文复核和前端接入请继续参见 `docs/15-密码登录挑战与MFA安全开发指南.md`。

## 6. 验证码使用方式

### 6.1 获取验证码

未登录和已登录场景都可以调用 RBAC 控制器：

```http
GET /rbac/getVerifyCode?account=13800000000&verifyCodeType=Sms
GET /rbac/getVerifyCode?account=user@example.com&verifyCodeType=Email
GET /rbac/getVerifyCode?account=admin&verifyCodeType=Captcha
```

图片验证码也可以直接请求图片链接：

```http
GET /rbac/captcha?account=admin
```

请求对象为 `VerifyCodeReq`，核心字段：

| 字段 | 说明 |
| --- | --- |
| `account` | 登录名、手机号或邮箱。已登录用户在部分场景可不传。 |
| `verifyCodeType` | 统一入口当前主要使用 `Sms`、`Email`、`Captcha`、`Mfa`。`Hmi` 需要单独接入或适配。 |
| `tenantId` | 租户 ID。登录页会优先使用当前域名绑定的租户。 |
| `appId` | 应用 ID，用于选择 `SMS|appId`、`EMAIL|appId` 等应用级配置。 |

如果未指定 `verifyCodeType`，系统会按账号格式猜测：邮箱走 `Email`，手机号走 `Sms`，其他默认走 `Captcha`。

### 6.2 登录和注册校验

登录、注册、找回密码等业务请求会带上验证码类型和验证码值。服务端按 `tenantId + appId + account + code` 查缓存并删除；验证码成功校验后不能重复使用。

### 6.3 API 动态验证码

API 动态访问控制由 `UrlAclInterceptor` 触发，用于对已经登录且有权限的高风险接口增加短信、邮箱、MFA 或图片验证码验证。

完整设计、前后端协议、`ChallengeId` 绑定规则、实现类和使用方式见 `docs/13-API动态验证码设计使用指南.md`。

## 7. 域名服务插件设计

域名服务统一接口为 `DomainApplyServicePlugin`。它既支持传统免费子域名，也支持注册商和 DNS 供应商。

核心能力通过 `Capability` 声明：

| 能力 | 说明 |
| --- | --- |
| `FreeSubdomain` | 免费子域名申请。 |
| `DomainApply` | 旧式域名申请接口。 |
| `DomainCheck` | 域名实时可注册性和价格查询。 |
| `DomainRegister` | 标准域名注册。 |
| `DomainRenew` | 域名续期。 |
| `DomainTransfer` | 域名转入。 |
| `DomainPrivacy` | 隐私保护。 |
| `DomainAutoRenew` | 自动续费。 |
| `DnsRecordCrud` | DNS 解析记录增删改查。 |
| `DnsZoneManagement` | DNS Zone 管理。 |
| `Dns01Challenge` | ACME DNS-01 证书验证记录写入。 |
| `DnsSec` | DNSSEC。 |

业务侧不要按具体供应商写逻辑，应先读取 `getProviderProfile()` 或 `supportsCapability(...)` 判断能力。

## 8. 域名供应商配置

域名供应商通过服务插件设置管理。Dynu 与 dynv6 读取当前租户和域名对应的运行配置，接入方法见使用指南（资料未收录在线帮助）。

| 插件 | 配置 code | 必填/关键字段 | 说明 |
| --- | --- | --- | --- |
| `CloudflareDomainApplyServicePlugin` | `CloudflareApiSetting` | `accountId`, `apiToken`, `managedZones`, `zoneIdByName` | 支持注册商和 DNS。真实注册需设置 `registrationEnabled = true`。 |
| `DynadotDomainApplyServicePlugin` | `DynadotApiSetting` | `apiKey`, `apiSecret` | 支持注册、续期、转入、DNS。真实注册需设置 `registrationEnabled = true`。 |
| `SpaceshipDomainApplyServicePlugin` | `SpaceshipApiSetting` | `apiKey`, `apiSecret`, `defaultContactId` | 支持注册、续期、转入、DNS。真实注册需设置 `registrationEnabled = true`。 |
| `DynuDomainApplyServicePlugin` | `DynuApiSetting` | `apiKey` | 动态后缀、免费额度、域名申请与解析。 |
| `Dynv6DomainApplyServicePlugin` | `Dynv6ApiSetting` | `token` | 免费 Zone 申请与解析。 |
| `GnameDomainApplyServicePlugin` | `GnameApiSetting` | `appId`、`appKey` | 付费注册、续期、状态查单和解析。 |
| `GoDaddyDomainApplyServicePlugin` | `GoDaddyApiSetting` | PAT 或 API Key/Secret | v3 订单与状态、v1 查询和解析。 |
| `NameComDomainApplyServicePlugin` | `NameComApiSetting` | `username`、`apiToken` | [Name.com API 设置](https://www.name.com/api-resources)创建测试令牌，默认沙箱使用带 -test 后缀的用户名。生产需关闭 sandbox 并更换用户名与令牌引用。仅普通域名一年期 USD 非锁价订单，续期前关闭自动续费。托管 DNS 后可用两条同名 TXT 验证单值删除，TTL 最低 300 秒。 |
| `NamecheapDomainApplyServicePlugin` | `NamecheapApiSetting` | `apiUser`、`apiKey`、`clientIp` | XML API、IP 白名单，默认 Sandbox。 |
| `DNSHeDomainApplyServicePlugin` | `DNSHeApiSetting` | `apiKey`, `apiSecret`, `supportedDomainSuffixes` | 免费子域名和 DNS API；使用 DNSHe V2 domain_hub 接口，后缀按账户授权。 |
| `DeSecDomainApplyServicePlugin` | `DeSecApiSetting` | `token`, `supportedDomainSuffixes` | deSEC DNS 托管与记录管理，免费子域名开放情况见[官网](https://desec.io/)。 |

配置示例：

```json
{
  "apiEndpoint": "https://api.cloudflare.com/client/v4",
  "accountId": "your_cloudflare_account_id",
  "apiToken": "your_cloudflare_api_token",
  "registrationEnabled": false,
  "managedZones": ["example.com"],
  "zoneIdByName": {
    "example.com": "cloudflare-zone-id"
  },
  "supportedDomainSuffixes": [".com", ".net", ".org"],
  "domainRenewBeforeDays": 30
}
```

配置处理规则：

- API 密钥必须替换默认占位值，例如 `your_cloudflare_api_token`。占位值存在时插件不可用。
- `registrationEnabled` 默认关闭，避免误触发真实扣费。
- `supportedDomainSuffixes` 会被规范成小写、以 `.` 开头、不带结尾 `.` 的形式。
- 部分插件会尝试从供应商 API 获取支持后缀；获取成功后写回系统设置，失败则使用配置中的后缀列表。
- 支持后缀有 12 小时本地 LRU 缓存，修改后缀配置后如需立刻生效，可重启服务或清理相关缓存。
- DNS-01 证书申请需要供应商同时支持 `DnsRecordCrud` 和 `Dns01Challenge`。

## 9. 域名插件使用方式

### 9.1 查询可用供应商和后缀

业务服务入口：

```java
List<DomainVendor> vendors = bizDomainService.getAvailableDomainSuffixes();
DomainVendor vendor = bizDomainService.canApply(req);
```

租户站点管理端接口：

```http
GET /api/TenantSite/availableSuffixes
```

根域名和租户站点共用 `DomainVendor`。当插件声明 `FreeSubdomain` 能力时，`hasFreeDomain` 为 true，供应商选项和选中后的名称显示为“DNSHe（提供免费域名）”等。该提示不保证当前账号有剩余额度或某个后缀可用。旧接口缺少该字段时保持原名。申请时提交原始供应商名称及 `domainApplyApi`，不包含括号提示。

“申请域名”的供应商下拉框从后端当前插件注册表动态读取，只列具备免费子域名申请、域名申请或域名注册能力的插件；当前可看到 Cloudflare、DNSHe、Dynadot、Spaceship、Dynu、dynv6、Gname、GoDaddy、Namecheap、Name.com。Gname、GoDaddy、Namecheap 和 Name.com 为付费供应商，需要服务端单笔授权（资料未收录在线帮助）。仅配置密钥不能付费，订单受理后请同步状态，未知结果务必先查单。选择供应商后，后缀下拉框只展示该供应商声明的后缀；例如选择 DNSHe 时，不会显示其它供应商的后缀。候选目录保留尚待配置的供应商及其接入指引，实际提交仍要求该插件已启用、配置可用并支持选中的后缀。DNSHe 使用[官方 V2 指南](https://my.dnshe.com/knowledgebase/13/DNSHE-Free-Domain-API-User-Guide-V2.0.html?language=english)中的 domain_hub 接口。后缀候选仅代表插件配置。账户若被拒绝使用某后缀，请核对该账户的免费注册资格。

### 9.2 申请或登记域名

业务入口：

```java
DomainInfo domain = bizDomainService.applyDomain(req);
TenantSiteInfo site = bizTenantSiteService.applyDomain(req);
```

租户站点管理端接口：

```http
POST /api/TenantSite/applyDomain
POST /api/TenantSite/applyExistingDomain
```

插件匹配规则：

1. 根据域名后缀调用 `supports(domain)`。
2. 如果请求指定 `domainApplyApi`，优先匹配 `getApiUrl()` 相同的插件。
3. 再判断插件能力是否包含 `FreeSubdomain`、`DomainApply` 或 `DomainRegister`。
4. 插件返回结果后，业务层把供应商状态映射回 `Domain` 或 `TenantSite`。

deSEC [已暂停新注册](https://desec.io/)，申请列表中不再显示 deSEC。旧页面提交此供应商时请刷新后重新选择。已托管域名的状态同步、解析管理和 DNS-01 验证仍可使用，令牌需要具有相应的读取和写入权限。

若插件配置不可用、供应商明确拒绝或未返回结果，管理端会显示不包含原始供应商响应的业务提示。供应商注册调用发生异常时，外部操作结果可能未知；应先在供应商后台核对该域名的实际状态，再决定是否重试，系统不会自动重新发起注册。

### 9.3 DNS 解析记录

**deSEC 已有域名**。在“根域名管理”中找到已绑定 deSEC 的域名，先同步状态，再打开“域名解析”。主机名可填相对名、当前域内完整名称或根记录 `@`。MX 在优先级栏填数字，解析值填目标主机名。CNAME、MX、NS、PTR 和 SRV 目标会自动补末尾的点。根记录不支持 CNAME。SPF 策略用 TXT 提交。

同名同类型的多个值共享 TTL，插件按[官方 RRset 接口](https://desec.readthedocs.io/en/latest/dns/rrsets.html)读取后合并，用 PATCH 写入。修改或删除前请先刷新，选择要变更的具体值。若要更换主机或类型，需单独管理新旧记录。读取失败或定位不明确时停止操作。请避免多个系统同时修改同一组记录。可用专用主机名添加两条不同的 TXT，删除其中一条后刷新，核对另一条仍存在。

在根域名管理中选择已绑定 DNSHe 的域名，打开“域名解析”。仅对有管理权限的域名操作。主机记录填 `@` 或相对名称，读取到的完整域名会在写入时转为相对名称。DNSHe 文档列出 A、AAAA、CNAME、MX、TXT、NS、SRV、CAA。NS 需要服务端开放委派，子区还需有可用的权威服务器。

- MX 在优先级栏填数值。供应商列表可能不返回该字段，系统只能沿用同一条记录已知的值。用 `dig MX` 核实实际优先级。
- SRV 解析值按 `10 5 443 target.example.org` 填写。第一段决定优先级，其余依次为权重、端口、目标。
- SPF、DKIM、DMARC 使用 TXT。旧 SPF 类型提交时转为 TXT。邮件认证还需配合实际邮件系统验证。
- 最小验证可新增名为 `verify` 的 TXT，用 `dig TXT verify.<域名>` 检查内容，修改后再查询并删除测试记录。递归查询可能在 TTL 内返回旧值。

业务入口：

```java
bizDomainService.queryDnsRecord(req);
bizDomainService.addDnsRecord(req);
bizDomainService.updateDnsRecord(req);
bizDomainService.delDnsRecord(req);
```

租户站点管理端接口：

```http
POST /api/TenantSite/dnsRecords/list
POST /api/TenantSite/dnsRecords/create
POST /api/TenantSite/dnsRecords/update
POST /api/TenantSite/dnsRecords/delete
```

DNS 记录保存时，如果请求没有 `recordId`，会走新增；有 `recordId` 会走更新。TXT 记录值由插件按供应商格式处理，业务侧传原始值即可。

### 9.4 SSL 证书 DNS-01

SSL 证书申请按域名统计失败次数：一小时内记录的失败达到 12 次后，下一次申请会被暂缓，计数到期后恢复。调整上限不会清除已有计数；重试前应先确认 HTTP-01 路径或 DNS-01 记录已能正确响应验证。

#### 证书检查、续签和机器人配置

1. `TenantInitJob` 仍每 10 分钟检查租户站点。自动签发证书默认在到期前 7 天进入续签窗口。全局或租户显式保存的 `sslRenewBeforeDays` 优先，原来保存的 15 天不会自动改成 7 天。要统一为 7 天，请在 SSL 插件基础配置中核对现有值。
2. 手动证书只提醒，过期也不会转用 ACME。历史材料缺少签发来源时先由管理员核实。申请状态为失败或未提交也需要检查原有材料。有效且未临期不会下单。域名、租户、证书或磁盘材料有冲突时先核实，禁止用删除记录、清空计数或停用任务来处理。
3. 在全局机器人通知群启用精确业务类型 `系统维护-域名证书-<完整域名>`。将域名转成小写并去掉末尾的点，不加协议、端口和路径。例如 `系统维护-域名证书-wxvfx.v-ma.com` 和 `系统维护-域名证书-drama.v-ma.com` 需要分别配置。旧的通用类型不会自动匹配，升级前应先核对新配置。若要求同一轮接收到期、续签和加载消息，请将该业务类型的最小发送间隔留空或设为 0，并核对免打扰时段。
4. 同一域名共用一个业务类型，正文分别标注到期提醒、自动续签成功或失败。提醒窗口固定为 7 天，同一证书和有效期在成功、免打扰或最小间隔跳过后 24 小时内去重。实际续签结果单独发送，冷却期间不重复报失败。配置缺失、停用、免打扰或机器人故障可能导致没有收到消息，不会触发新的证书申请。
5. 原有一小时 12 次失败上限保留。申请前先持久化保护时间，普通失败冷却一小时，若上游 Retry-After 更晚则等到该时间。证书目录内的 `.acme-state` 存放按租户、域名和供应商隔离的账户材料及按租户和域名隔离的重试时间。必须保留在持久化卷中并限制访问，不得作为 Web 静态文件发布。多实例应使用共享持久卷与 Redis。首次缺少同供应商账户时建立新账户；不读取跨租户共用的旧 `acme.user.key`。

#### 手动配置

在“SSL证书管理”选择有权维护的记录，使用“配置SSL”，输入叶子证书在前的 PEM 证书链和未加密的私钥。后端核对 SAN 域名、单层通配符、有效期、HTTPS 服务端用途、签发关系、JVM 信任库及密钥匹配。自建 CA 需由部署方提前加入受信任库，上传根证书本身不能建立信任。验证不做在线吊销查询。错误时不覆盖旧材料。

普通新增只登记域名，通用编辑不可写入证书、账户密钥和状态。管理端应先升级后端再升级前端。域名证书接口 `configManualSslCert` 使用 `validateOnly=true` 获取只读预览。短于当前有效期时需再次确认，以 `replacementConfirmation` 回传本次新旧材料的核对标识。正式提交重新校验。站点手动配置接口遇到缩短时返回确认标识，核实后随原请求提交。标识不授予任何权限。取消或材料变化须重新预览。

#### 加载核验和归属冲突

服务从数据库生成证书文件，不使用磁盘文件作为其他租户的证书来源。证书文件变更时备份并逐文件原子替换。默认核对回环地址 443 端口的 SNI 叶子证书，可用 `levin.ssl.nginx.tls-port` 指定本机端口。只有应用进程以 root 身份运行，才会执行 `nginx -t`，通过后执行 `nginx -s reload`，再次通过本机 SNI 检查实际叶子证书。普通进程只生成 .pending 候选和回读，不执行 sudo，不自动激活。文件更新、无法加载或回读失败会按该域名业务类型通知机器人。操作系统应限制私钥、备份和状态目录的读取。签发成功与外网已生效分别核对，反向代理、负载均衡或 CDN 可能使用独立证书。

发现跨租户同名域名时，先只读核对租户站点、根域名、证书记录的租户、DNS 控制权、证书指纹与 Nginx 的实际 server_name 及证书路径。若为配置错误，修正错误的站点绑定。确需迁移时，先取得双方授权，备份并制定回滚清单，在维护窗口由管理员一致调整关联关系，目标租户单独管理其账户及证书材料。不得借用源租户私钥。完成后分别用对应身份核验数据隔离，并对比数据库、磁盘、本机及外部 TLS 终端指纹。未确认归属时不得迁移。

#### Nginx 动态证书模板

HTTPS 站点使用 Nginx 配置的单个 `server_name` 变量选择文件。模板不使用来自请求的 Host 或原始 SNI 作为文件路径。以下为应用父目录为 /srv/demo 时的输出示例。证书和私钥必须落在应用父目录的 nginx 子目录，默认配置为 ../nginx；如已配置其他路径，须核对是否实际指向该目录。

```nginx
server_name wxvfx.v-ma.com;
ssl_certificate /srv/demo/nginx/$server_name.pem;
ssl_certificate_key /srv/demo/nginx/$server_name.key;
ssl_certificate_cache max=1000 inactive=60m valid=1m;
```

动态模式为必选，不需要开关。最多缓存 1000 项，连续闲置 60 分钟的项被淘汰。缓存有效期过后，下一次需要证书的 TLS 握手才刷新或重新校验文件。现有连接不会因此重连。三个缓存参数固定在站点模板，应用没有缓存时长开关。首次修改模板需检查并加载一次配置。

**以实际候选配置检查和 TLS 回读为准。** 运行 worker 的系统账号必须能逐层进入证书目录并读取证书与私钥。由运维核对专用组权限，例如只允许文件所有者读写和专用组读取的 0640。不要给所有用户开放私钥。文件替换保留原有组读权限，新私钥不会主动授权给任意组。应用不探测版本，不按进程或权限位推断可读性。系统权限、容器边界、ACL 和安全模块可能影响结果，仍须检查真实 TLS 握手。

自动发布适用于主配置 /etc/nginx/nginx.conf 单独一行直接包含站点目录的绝对路径通配符（例如 include /etc/nginx/conf.d/*.conf;）。其他布局保留候选，交运维用包含候选的完整配置校验。已有 HTTPS 不因缺文件降级。动态换证配置不变时不重载，首次不匹配会在 65 秒后复核。检查失败时核对原配置、链接、证书和回退告警，不重复申请。

首次从旧模板迁移必须核对新配置并平滑加载一次。无法确认前置条件时不自动激活，也不生成固定证书路径来替代。已有配置予以保留，候选文件名追加 .pending。若站点配置曾被手动修改，先由管理员审阅差异并保留自定义内容。root 模式只管理当前站点链接，检查失败不执行重载。非 root 的应用不能重载，须由管理员处理首次变更。换证后机器人提示未生效时，等待超过一分钟后发起全新握手验证。若新指纹仍不一致，核对虚拟主机、缓存有效期、目录可读性、证书链、实际监听端口与前置代理。

#### 最小验证

仅使用测试 CA 和模拟机器人。对有效期尚余 8 天、7 天的自动证书及手动证书分别运行周期处理。确认只有临期的自动证书发起模拟续签。模拟限流后重新创建服务实例，核对未到重试时间不会再次申请。核对三类消息的业务类型和实际 TLS 回读结果。

SSL 证书申请服务在 DNS-01 模式下，会根据域名寻找支持 `DnsRecordCrud` 和 `Dns01Challenge` 的域名插件，并写入 `_acme-challenge` TXT 记录。供应商配置必须能解析目标域名所属 zone，否则证书申请会失败。

### 9.5 远端状态同步

`BizDomainService.syncDomainStatus(DomainIdReq)` 先按当前请求范围验证域名，再要求匹配插件明确声明 `DomainStatus`；无能力的供应商不能调用状态同步。deSEC 仅将目标域名的 `200` 且响应名称匹配视为已拥有、`404` 视为不存在；其它 HTTP 错误或异常响应直接报错，不会把认证失败、限流或临时故障写成域名失效。DNSHe 的列表筛选值与详情返回值可能不同。插件忽略大小写，将 `Registered` 和 `active` 映射到公共生命周期 `Active`，将 `suspended` 映射到 `Suspended`，将 `expired` 映射到 `Expired`。接口失败、未知状态或列表当前页未命中目标时也报错，不把可能存在于后续分页的域名判为不存在。参考[deSEC 域名接口](https://desec.readthedocs.io/en/latest/dns/domains.html)与[DNSHe 当前 API 说明](https://www.dnshe.com/#api)。

## 10. 接入新插件的约定

新增验证码或发送通道插件：

1. 实现对应接口，例如 `SmsSendServicePlugin`、`EmailSendServicePlugin`、`TextVerifyCodeServicePlugin`。
2. 使用 `@Service(PLUGIN_PREFIX + "...")` 注册 Bean。
3. 使用 `@ConditionalOnProperty(prefix = PLUGIN_PREFIX, name = "...", havingValue = "true", matchIfMissing = true)` 控制启停。
4. 如需排序，调用 `BizServicePluginService#getPluginOrder(...)` 自动创建服务插件记录。
5. 配置参数放入 `Setting`，提供默认 JSON 模板，不把密钥写入代码。
6. 发送成功必须返回原验证码；失败返回清晰错误信息或抛出异常。

新增域名供应商插件：

1. 优先继承 `AbstractDomainApplyServicePlugin`。
2. 声明准确的 `Capability`，不要让业务层猜供应商能力。
3. 提供 `getProviderProfile()`、`getSupportedDomainSuffixes()` 和供应商备注。
4. 使用独立的全局配置 code，例如 `<Vendor>ApiSetting`。
5. 对真实扣费动作增加显式开关，默认关闭。
6. 第三方响应要转换成 `DomainCheckResult`、`DomainRegistrationResult`、`DomainDnsRecordResult` 等标准结果。
7. 不要把第三方原始错误直接透传给前端，应保留关键原因并给出可读错误信息。

## 11. 常见排查

| 现象 | 优先检查 |
| --- | --- |
| 获取短信验证码失败 | `LoginCfg.disableVerifyCodeTypeList` 是否禁用 `Sms`；`SMS` 或 `SMS|appId` 是否存在且启用；`channelType` 是否正确；发送插件是否启用。 |
| 获取邮箱验证码失败 | `LoginCfg` 是否禁用 `Email`；`EMAIL` 或 `EMAIL|appId` 是否配置 `sign`、`host`、`username`、`password`；邮箱发送插件是否启用。 |
| 图片验证码不显示 | 图片验证码插件依赖是否存在；`Captcha` 是否被禁用；前端是否使用 `interactionData` 或 `/rbac/captcha`。 |
| 模拟验证码不返回明文 | 只有 `dev`、`test`、`local` 环境且 `enableMockVerifyCode = true` 才会返回明文。 |
| 域名供应商不可用 | 服务插件是否启用；API 密钥是否仍是占位值；配置是否被禁用；支持后缀是否包含目标域名。 |
| 域名真实注册失败 | 是否显式开启 `registrationEnabled`；联系人信息、余额、注册商接口权限是否完整。 |
| DNS-01 证书申请失败 | 域名所属 zone 是否能被供应商配置解析；插件是否支持 `DnsRecordCrud` 和 `Dns01Challenge`；TXT TTL 是否符合供应商限制。 |

## 12. 配置处理建议

- 密钥、Token、SMTP 密码只写入系统设置或环境专用配置，不写入源码、文档示例真实值或提交记录。
- 平台共用短信配置放全局 `SMS`，租户差异化配置放租户系统设置；应用差异化配置使用 `SMS|appId`。
- 邮箱配置按当前租户和 `EMAIL` / `EMAIL|appId` 管理；多租户共用邮箱时应明确由哪个租户或平台配置承载。
- 域名供应商配置是平台级能力，建议由平台管理员维护，不开放给普通租户直接编辑。
- 需要停用某个供应商或发送通道时，优先禁用服务插件记录，而不是删除配置。
- 修改配置后先调用“获取验证码”“查询可用后缀”“查询 DNS 记录”等读接口验证，再执行真实发送、注册、续期等有外部副作用的动作。

## 根域名管理的操作结果

1. 在“根域名管理”选择有操作权限的域名。“检查邮件接收”只读核对域名可用性、收件开关、服务器公网 IPv4、托管商的 A/MX 记录、公共解析及 SMTP 服务。全部通过后提示“邮件接收功能可用”。检测从当前服务器发起，NAT 回环或出口策略可能影响结果。实际投递仍需在统一收件箱确认。
2. “同步修复邮件接收”只补回缺失的 A 和 MX，不覆盖冲突记录。成功写入后重新查询托管商和公共解析。若显示“已完成修复，等待 DNS 生效”，请等待传播后重新检查。写入超时请先回读，避免重复提交。
3. “同步状态”按厂商支持的能力查询远端域名并回写本地。供应商未返回到期时间时显示“不适用”，保留原值。订单仍在处理时请稍后重试，无需重复申请或续费。
4. 未完成时弹窗逐项列出通过、失败、待确认、未执行或不适用。看清失败原因后点击“确认”关闭。每个独立外部步骤的时限为 15 秒。收件主机名解析、TCP 25 和 SMTP 协议会话共用 7 秒。各步骤单独计时，整次操作可以超过 15 秒。
5. SMTP 检查要求优先级 10 的 MX 指向域名本身，且 A 记录只解析到本服务器的公网 IPv4。只交换欢迎响应、EHLO 和 QUIT，不认证、不发信。失败时核对防火墙、安全组、监听服务和公网 25 端口转发。管理员不能输入其他探测地址或端口。
