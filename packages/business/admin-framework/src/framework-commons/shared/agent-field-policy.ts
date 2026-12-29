// 只判断字段元数据。实际值、授权、脱敏和写入确认仍各自独立校验。
const normalize = (name: string) =>
  name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s_-]+/gu, '');

const protectedNames = new Set(
  `
密码 口令 密文 密钥 秘钥 私钥 令牌 令牌值 凭据 认证凭证 登录凭证 验证码 动态码 校验码
授权码 授权密钥 授权令牌 会话密钥 会话令牌 密码摘要 密码哈希 密码盐
登录密码 用户密码 用户登录密码 支付密码 交易密码 初始密码 当前密码 原密码 旧密码 新密码 确认密码
动态口令 临时密码 接口密钥 加密密钥 签名密钥 访问令牌 刷新令牌 访问凭据 登录凭据 认证凭据 第三方访问凭据 短信验证码
银行卡 银行卡号 银行账号 银行账户 银行账户号 收款银行卡号 绑定银行卡 开户银行账号 收款银行账户 对公银行账户号 商户银行账户号
证件 证件号 证件码 证件编号 证件号码 有效证件 身份证件号 个人证件码 有效证件编号 身份证 身份证号 身份证号码 居民身份证 本人身份证号 护照号 护照号码
手机 手机号 手机号码 电话 电话号码 联系电话 邮箱 邮箱地址 电子邮件 家庭住址 居住地址 身份证地址 详细住址 指纹特征 人脸特征 虹膜特征
password passwd pwd passphrase ciphertext secret secretKey apiKey privateKey accessKey token tokenValue
credential credentials captcha verifyCode verificationCode otp authorizationCode authCode clientSecret
sessionToken sessionKey cookie hash passwordSalt passwordDigest passwordHash accessToken refreshToken
loginPassword userPassword paymentPassword paymentSecretKey oldPassword currentPassword newPassword confirmPassword
sessionCookie passcode pinCode securityCode encryptKey mfaSecretKey accessKeySecret sessionId authorization
bankCard bankCardNo bankCardNumber bankAccount bankAccountNo bankAccountNumber certificateNo certificateNumber
documentNumber idCard idCardNo idCardNumber identityNumber passportNo passportNumber
mobilePhone phoneNumber telephone mobileNo email emailAddress homeAddress residentialAddress
fingerprintTemplate faceFeature irisTemplate mobile phone session salt contact ccNumber oneTimeCode
`
    .trim()
    .split(/\s+/)
    .map(normalize),
);

let exact = new Set<string>();
let prefixes: string[] = [];

// 平台规则仅增加保护。每次替换快照，切换登录身份或旧服务无配置时清空。
export function initializeAgentSensitiveFields(input?: unknown) {
  exact = new Set();
  const next = new Set<string>();
  if (Array.isArray(input)) {
    for (const raw of input.slice(0, 512)) {
      if (typeof raw !== 'string') continue;
      const rule = raw.trim();
      if (!/^[\p{L}\p{N}][\p{L}\p{N}_. -]{0,127}\*?$/u.test(rule)) continue;
      if (rule.endsWith('*')) next.add(normalize(rule.slice(0, -1)));
      else exact.add(normalize(rule));
    }
  }
  prefixes = [...next];
}

export function isSensitiveField(...names: (string | null | undefined)[]) {
  return names.some((name) => {
    if (!name) return false;
    const key = normalize(name);
    return (
      exact.has(key) ||
      prefixes.some((prefix) => key.startsWith(prefix)) ||
      protectedNames.has(key)
    );
  });
}

// 字段文本与浏览器提供的凭据语义分开判断。动态标签中的原始数据仍需遮挡。
export function protectedInput(
  el: HTMLElement,
  ...labels: (string | null | undefined)[]
) {
  const names = [
    el.id,
    el.getAttribute('name'),
    el.getAttribute('aria-label'),
    el.getAttribute('placeholder'),
    ...labels,
  ];
  return (
    el.matches(
      'input[type=password], [data-sensitive=true], [data-encrypted=true]',
    ) ||
    /password|one-time-code|cc-|webauthn|email|tel/i.test(
      el.getAttribute('autocomplete') || '',
    ) ||
    isSensitiveField(...names) ||
    names.some(
      (s) => s && /Bearer |sk-[a-z0-9]|[\w-]{32}|\d{11}|[<>@]|https?:/i.test(s),
    )
  );
}

export function protectedFieldMetadata(meta: object) {
  const m = meta as Record<string, unknown>;
  return (
    m.type === 'password' ||
    m.format === 'password' ||
    !!(
      m.sensitive ||
      m.encrypted ||
      m.masked ||
      m.writeOnly ||
      m.hidden ||
      m['x-sensitive'] ||
      m['x-encrypted'] ||
      m['x-hidden']
    )
  );
}

// 输出文本不能用字段规则放行。保留凭据、个人信息及链接等内容检测。
export const protectedReportValue =
  /密码|口令|密钥|令牌|验证码|手机|电话|邮箱|证件|身份证|银行卡|地址|账号|银行|凭据|私钥|token|passwd|password|secret|credential|hash|email|phone|Bearer |api.?key|private.?key|cookie|@|\d{9}|https?:|<|sk-/i;
