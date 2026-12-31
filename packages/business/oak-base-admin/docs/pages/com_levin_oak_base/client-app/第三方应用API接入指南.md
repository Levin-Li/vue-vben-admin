# 第三方应用 API 接入指南

本指南面向使用自有系统调用平台 API 的第三方开发者，适用于 6.1.0。只需平台提供的接口约定和三项对接参数，无需安装平台 SDK 或访问平台源码。每次请求直接签名并访问获准的业务接口，无需先登录或交换 Token。首次接入建议先用第 3 节的固定数据核对签名，再用第 4 节的示例请求平台分配的只读接口。

> **先确认认证方式**　本文使用 `X-Client-*` 请求头和六行签名串。若平台给出的要求是 `X-UrlAcl-*`，请索取对应的 URL 访问控制签名说明。两套签名不能互换。

## 1. 向平台申请联调环境

请将应用名称、用途、所需业务操作、数据范围和出口公网 IP 发给平台联系人。双方确认下列内容后再联调。

| 平台提供 | 你需要确认 |
|---|---|
| 测试环境 HTTPS 域名、所属租户 | 使用该租户的域名。确认网关转发后服务端实际收到的路径和查询串 |
| 应用 ID（appId）和签名密钥（appSignSecret） | 分环境保管。密钥通过安全渠道交接，只放在服务端密钥管理系统中 |
| 已授权接口清单 | 逐个确认 HTTP 方法、完整路径、参数位置、分页规则、成功响应和业务错误码 |
| 测试数据 | 约定一个应当可见的测试记录和一个无权查看的记录，便于核对数据权限 |

### 拿到三行对接参数后怎么用

平台管理员可在「客户端应用」中选择「复制对接参数」，通过安全渠道交给你。下列三行均为演示值。

```text
appId: app-1
appSecure: demo-secret-only
domain: https://sandbox.example.com
```

| 收到的字段 | 示例使用的环境变量 | 用途 |
|---|---|---|
| appId | APP_ID | 原样放入 X-Client-App-Id |
| appSecure | APP_SECRET | 即 appSignSecret，只在你的服务端计算签名。不要把字段名、冒号和分隔空格当作密钥 |
| domain | BASE_URL | 测试 API 的访问地址，拼接实际业务路径。先向平台确认域名属于对应环境 |

浏览器、小程序和移动端请调用你自己的后端，由后端保存密钥并签名。不要将这三行粘贴到公开工单、前端代码或在线签名工具。本文第 4.3 节提供可直接运行的 JavaScript。

### 平台侧准备

平台管理员需在「客户端应用」中启用应用，确认有效期、签名类型 `HMAC_SHA256` 和允许访问的路径。路径清单不能为空。IP 清单为空时应用层不限制来源，建议明确配置服务端实际看到的出口地址。两类规则支持 `*` 和 `?`，优先使用具体值。用户、角色、租户、组织、菜单、应用及安全配置等管理路径默认禁止访问。

绑定的服务账号应为同租户、已启用且状态正常的普通账号，按需授予操作和数据权限。超级管理员、平台管理员及平台用户不能作为服务账号。应用通过认证后仍受该账号权限限制。

**调用流程**　准备请求字节 → 生成时间戳和随机串 → 计算摘要及签名 → 发送 HTTPS 请求 → 平台验签并以服务账号鉴权 → 检查 HTTP 状态和业务结果。

## 2. 请求格式与签名

所有认证字段均放在请求头。使用独立 HTTP 客户端，关闭自动重定向，不带浏览器 Cookie、Authorization、Token 或查询串、表单里的用户令牌。密钥永不随请求发送。

| 请求头 | 必填 | 值 |
|---|---|---|
| X-Client-App-Id | 是 | 平台提供的应用 ID |
| X-Client-Timestamp | 是 | Unix 时间戳，推荐十进制毫秒，亦支持秒。与服务器时间相差不得超过 5 分钟 |
| X-Client-Nonce | 是 | 每次新生成，例如 16 个随机字节转 32 位十六进制。同一应用 10 分钟内不可重复 |
| X-Client-Signature | 是 | HMAC-SHA256 结果，64 位小写十六进制 |
| X-Client-Body-Sha256 | 推荐 | 实际发送的请求体的 SHA-256 小写十六进制。即使省略此头，签名仍须包含摘要 |

按以下次序拼接 **6 行**，行间只有一个 LF（字节 0x0A），末尾无换行。空行也要保留。

1. 大写 HTTP 方法，例如 `POST`。
2. 服务端收到的 URI 路径，含开头的 `/` 和实际上下文前缀，不含域名、问号或片段。保留大小写、编码和末尾斜杠。
3. 原始查询串，不含 `?`。先按 UTF-8 编码参数，再按发送顺序拼接。**不排序、不解码、不重新编码**。重复参数保持原序，避免空分隔段。无参数时本行为空。不要使用五个认证头名或 `appId`、`timestamp`、`nonce`、`signature` 作为业务查询参数，服务端会从签名串中排除同名项。
4. 时间戳头的原文。
5. 随机串头的原文。
6. 请求体摘要。JSON 只序列化一次，用同一份 UTF-8 字节计算摘要并发送。空格、键顺序和末尾换行都会影响结果。默认请求体上限为 1 MiB，具体以部署为准。

使用密钥字符串的 UTF-8 字节作为 HMAC 密钥，对六行文本的 UTF-8 字节执行 HMAC-SHA256，结果转小写十六进制。不要把看似十六进制的密钥先解码。应用 ID 只用于标识应用，不拼入六行。

## 3. 逐步计算一笔请求的签名

下面的订单路径和字段仅演示协议，平台不会自动提供该接口。示例使用虚构凭据和已过期时间戳，仅用于离线核算。

### 第一步　确定最终要发送的内容

本次请求为 `POST /api/open/orders?pageIndex=1&pageSize=10`。应用 ID 为 `app-1`，密钥为 `demo-secret-only`。正文只有下面一行，不包含代码块结尾的换行。

```json
{"keyword":"上海"}
```

### 第二步　计算正文摘要

将正文编码为 UTF-8，得到 20 个字节。下面是这些字节的十六进制展示，供排查中文编码问题。

```text
7b226b6579776f7264223a22e4b88ae6b5b7227d
```

对原来的 **20 个字节** 计算 SHA-256，再把结果转成 64 个小写十六进制字符。若直接对上面的 40 个展示字符求摘要，结果会不同。

```text
8d63ad8dd086faa30f209e3231b376cc132e00a391d7050e407bbd8234bcce43
```

### 第三步　构造签名原文

固定时间戳为 `1700000000000`，随机串为 `00112233445566778899aabbccddeeff`。按方法、路径、查询串、时间戳、随机串、摘要的顺序拼接，正好 5 个换行字节。最后一个字节是摘要末尾的字符 `3`。

```text
POST
/api/open/orders
pageIndex=1&pageSize=10
1700000000000
00112233445566778899aabbccddeeff
8d63ad8dd086faa30f209e3231b376cc132e00a391d7050e407bbd8234bcce43
```

若没有查询参数，路径和时间戳之间必须有两个连续的 LF，例如 `POST\n/api/open/orders\n\n1700000000000`。这里的 `\n` 代表真实换行，不是反斜杠和字母 n 两个字符。

### 第四步　用密钥签名

把 `demo-secret-only` 的 UTF-8 字节作为 HMAC 的 key，上一步完整六行文本的 UTF-8 字节作为 message。指定散列函数 SHA-256，将 32 字节结果编码为小写十六进制。无需把密钥拼接到原文，也无需再做 Base64 编码。

```text
f2efb6061214b5ef7855cd1587602096246708edd425f4d36cee9b3b6fb56949
```

### 第五步　组装 HTTP 请求

对照检查第三、四步的输入与请求头完全一致。下面展示业务请求行、请求头及正文。在线调用必须使用新时间戳和新随机串并重算签名。请求体无论是否变化，都要按实际内容计算摘要。

```http
POST /api/open/orders?pageIndex=1&pageSize=10 HTTP/1.1
Host: sandbox.example.com
Content-Type: application/json; charset=utf-8
Content-Length: 20
X-Client-App-Id: app-1
X-Client-Timestamp: 1700000000000
X-Client-Nonce: 00112233445566778899aabbccddeeff
X-Client-Body-Sha256: 8d63ad8dd086faa30f209e3231b376cc132e00a391d7050e407bbd8234bcce43
X-Client-Signature: f2efb6061214b5ef7855cd1587602096246708edd425f4d36cee9b3b6fb56949

{"keyword":"上海"}
```

改为 GET 时，例如 `GET /api/open/orders?keyword=%E4%B8%8A%E6%B5%B7&pageIndex=1&pageSize=10`，第三行从 `keyword=` 开始原样保留，正文为空字节串，摘要固定为 `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`。翻页时按实际接口的分页约定更新参数，并重新签名。

## 4. 可运行示例

四个示例默认离线，输出第 3 节的摘要和签名。在线使用时先替换示例路径、查询串及正文，再通过运行环境注入 `BASE_URL`（仅协议和域名，可含端口，无尾斜杠）、`APP_ID`、`APP_SECRET`。设定 BASE_URL 即会发出请求，请先确认是获准的测试地址。以下假设网关不改写路径。只在受控环境查看响应，不记录生产凭据或敏感业务数据。

用 Bash 联调时，可按下例在当前终端输入配置。先把域名替换为平台提供的测试域名。请勿把真实密钥写入脚本或命令历史。

```sh
export BASE_URL=https://sandbox.example.com
read -r -p "应用 ID " APP_ID
read -r -s -p "签名密钥 " APP_SECRET
echo
export APP_ID APP_SECRET
# 运行下方任选一个示例。结束后执行 unset BASE_URL APP_ID APP_SECRET
```

### 4.1 Python 3.9+（guide.py）

运行 `python3 guide.py`。传入参数 `GET` 可切换到上面的无正文查询，默认 POST。

```python
import os, time, secrets, hashlib, hmac, sys, http.client, ssl
from urllib.parse import urlsplit

base = os.getenv("BASE_URL")
method = "GET" if sys.argv[1:] == ["GET"] else "POST"
path = "/api/open/orders"
query = "pageIndex=1&pageSize=10"
body = '{"keyword":"上海"}'.encode()
if method == "GET":
    query = "keyword=%E4%B8%8A%E6%B5%B7&" + query
    body = b""
ts = str(time.time_ns() // 1000000) if base else "1700000000000"
nonce = secrets.token_hex(16) if base else "00112233445566778899aabbccddeeff"
key = os.environ["APP_SECRET"] if base else "demo-secret-only"
digest = hashlib.sha256(body).hexdigest()
message = "\n".join([method, path, query, ts, nonce, digest])
sig = hmac.digest(key.encode(), message.encode(), "sha256").hex()
if not base:
    print(digest, sig)
else:
    url = urlsplit(base)
    if url.scheme != "https" or not url.netloc:
        raise ValueError("HTTPS required")
    ctx = ssl.create_default_context(cafile=os.getenv("SSL_CERT_FILE"))
    conn = http.client.HTTPSConnection(url.netloc, timeout=15, context=ctx)
    headers = {"X-Client-App-Id": os.environ["APP_ID"], "X-Client-Timestamp": ts,
               "X-Client-Nonce": nonce, "X-Client-Body-Sha256": digest,
               "X-Client-Signature": sig}
    if body:
        headers["Content-Type"] = "application/json; charset=utf-8"
    conn.request(method, path + ("?" + query if query else ""), body, headers)
    res = conn.getresponse()
    print(res.status, res.read().decode())
    conn.close()
```

### 4.2 Java 17+（Guide.java）

运行 `java -Dfile.encoding=UTF-8 Guide.java`。

```java
import java.net.URI;
import java.net.http.*;
import java.security.MessageDigest;
import java.util.*;
import java.time.Duration;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import static java.nio.charset.StandardCharsets.UTF_8;

class Guide {
    public static void main(String[] args) throws Exception {
        String base = System.getenv("BASE_URL");
        boolean live = base != null && !base.isBlank();
        String path = "/api/open/orders", query = "pageIndex=1&pageSize=10";
        byte[] body = "{\"keyword\":\"上海\"}".getBytes(UTF_8);
        String ts = live ? Long.toString(System.currentTimeMillis()) : "1700000000000";
        String nonce = live ? UUID.randomUUID().toString().replace("-", "")
                            : "00112233445566778899aabbccddeeff";
        String key = live ? Objects.requireNonNull(System.getenv("APP_SECRET")) : "demo-secret-only";
        HexFormat hex = HexFormat.of();
        String digest = hex.formatHex(MessageDigest.getInstance("SHA-256").digest(body));
        String message = String.join("\n", "POST", path, query, ts, nonce, digest);
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key.getBytes(UTF_8), "HmacSHA256"));
        String sig = hex.formatHex(mac.doFinal(message.getBytes(UTF_8)));
        if (!live) {
            System.out.println(digest + " " + sig);
            return;
        }
        if (!base.startsWith("https://")) throw new IllegalArgumentException("HTTPS required");
        var req = HttpRequest.newBuilder(URI.create(base + path + (query.isEmpty() ? "" : "?" + query)))
            .timeout(Duration.ofSeconds(15))
            .header("Content-Type", "application/json; charset=utf-8")
            .header("X-Client-App-Id", System.getenv("APP_ID"))
            .header("X-Client-Timestamp", ts).header("X-Client-Nonce", nonce)
            .header("X-Client-Body-Sha256", digest).header("X-Client-Signature", sig)
            .POST(HttpRequest.BodyPublishers.ofByteArray(body)).build();
        var res = HttpClient.newHttpClient().send(req, HttpResponse.BodyHandlers.ofString(UTF_8));
        System.out.println(res.statusCode() + " " + res.body());
    }
}
```

### 4.3 JavaScript（Node.js 20+ 服务端，guide.mjs）

保存为 UTF-8 文件 `guide.mjs`。首次运行 `node guide.mjs` 时请确保未设置 `BASE_URL`，程序会逐项核对第 3 节并打印换行符位置。成功后再替换接口和参数并注入三项环境变量。

```js
import assert from "node:assert/strict";
import {createHash, createHmac, randomBytes} from "node:crypto";
const {BASE_URL: base, APP_ID, APP_SECRET} = process.env;
const path = "/api/open/orders", query = "pageIndex=1&pageSize=10";
// 1. 只序列化一次，发给 fetch 的也是这份字节。
const body = Buffer.from(JSON.stringify({keyword: "上海"}), "utf8");
const ts = base ? String(Date.now()) : "1700000000000";
const nonce = base ? randomBytes(16).toString("hex") : "00112233445566778899aabbccddeeff";
// 2. 摘要只覆盖请求体。
const digest = createHash("sha256").update(body).digest("hex");
// 3. 没有查询串时仍保留第三个元素，值设为 ""。
const message = ["POST", path, query, ts, nonce, digest].join("\n");
// 4. 使用密钥原文，按 UTF-8 编码。
if (base && (!APP_ID || !APP_SECRET)) throw Error("Check APP_ID / APP_SECRET");
const key = Buffer.from(base ? APP_SECRET : "demo-secret-only", "utf8");
const sig = createHmac("sha256", key)
    .update(message).digest("hex");
if (!base) {
    assert.equal(body.toString("hex"), "7b226b6579776f7264223a22e4b88ae6b5b7227d");
    assert.equal(digest, "8d63ad8dd086faa30f209e3231b376cc132e00a391d7050e407bbd8234bcce43");
    assert.equal(message.split("\n").length, 6);
    assert.equal(sig, "f2efb6061214b5ef7855cd1587602096246708edd425f4d36cee9b3b6fb56949");
    console.log("签名原文", JSON.stringify(message));
    console.log("签名校验通过", sig);
} else {
    // 5. 请求头复用签名时的值。不要重新生成时间戳或随机串。
    if (!base.startsWith("https://")) throw Error("Check BASE_URL");
    const res = await fetch(base + path + (query ? "?" + query : ""), {
        method: "POST", body, redirect: "error", signal: AbortSignal.timeout(15000),
        headers: {"Content-Type": "application/json; charset=utf-8",
            "X-Client-App-Id": APP_ID, "X-Client-Timestamp": ts, "X-Client-Nonce": nonce,
            "X-Client-Body-Sha256": digest, "X-Client-Signature": sig}
    });
    console.log(res.status, await res.text());
}
```

### 4.4 cURL + Python 3（guide.sh）

运行 `bash guide.sh`。Python 生成请求头并经管道传给 curl，密钥无需出现在命令行。不要开启 shell 跟踪或 curl 详细日志。

```bash
set -euo pipefail
export API_PATH='/api/open/orders' QUERY='pageIndex=1&pageSize=10'
export BODY='{"keyword":"上海"}'
sign_headers() {
python3 - <<'PY'
import os, hashlib, hmac, secrets, time
e = os.environ
live = bool(e.get("BASE_URL"))
ts = str(int(time.time())) if live else "1700000000000"
nonce = secrets.token_hex(16) if live else "00112233445566778899aabbccddeeff"
digest = hashlib.sha256(e["BODY"].encode()).hexdigest()
msg = "\n".join(["POST", e["API_PATH"], e["QUERY"], ts, nonce, digest])
key = e["APP_SECRET"] if live else "demo-secret-only"
sig = hmac.digest(key.encode(), msg.encode(), "sha256").hex()
if live:
    print("X-Client-App-Id:", e["APP_ID"])
    print("X-Client-Timestamp:", ts)
    print("X-Client-Nonce:", nonce)
    print("X-Client-Body-Sha256:", digest)
    print("X-Client-Signature:", sig)
else:
    print(digest, sig)
PY
}
if [[ -z "${BASE_URL:-}" ]]; then
    sign_headers
else
    : "${APP_ID:?}" "${APP_SECRET:?}"
    sign_headers | curl -q --proto '=https' --max-time 15 -sS -H @- \
        -H 'Content-Type: application/json; charset=utf-8' --data-binary "$BODY" \
        -w '\nHTTP %{http_code}\n' "$BASE_URL$API_PATH${QUERY:+?$QUERY}"
fi
```

## 5. 判断结果与排障

先看 HTTP 状态，再按接口约定判断业务结果。例如采用统一响应的查询可返回 `{"successful":true,"data":[]}`，空列表表示本次没有可见记录。分页总数、列表字段和业务错误码以分配的接口说明为准。认证成功不返回供下次使用的用户令牌。

认证失败示例（节选）：

```json
{"code":403,"status":403,"successful":false,"msg":"客户端应用认证失败"}
```

| 现象 | 建议处理 |
|---|---|
| 403，客户端应用认证失败 | 先离线核对摘要，再核对六行原文、时间和新随机串。排除用户凭据、代理改写和正文二次序列化。请平台核实域名租户、应用状态、账号和白名单。此错误不会披露具体失败项 |
| 403，业务无权访问，或数据缺失 | 核实服务账号的操作权限、组织和数据范围。路径放行不等于业务授权 |
| 413 | 减小正文，或向平台确认请求体限制 |
| 500 / 503 | 认证服务异常或安全依赖暂不可用，保留追踪号联系平台。只对可安全重试的请求有限退避重试 |
| 超时、连接中断 | 先核对业务结果。写入类操作按接口的幂等约定处理，避免重复提交 |

每次重试都生成新的时间戳、随机串和签名。即使验签失败，随机串也可能已被占用。随机串防重放不能代替业务幂等键。

## 6. 联调验收清单

1. 离线核算第 3 节，摘要和签名均逐字符一致。
2. 用测试应用调用获准的只读接口，核对成功标识、可见记录和不可见记录。
3. 若接口支持分页，翻页后核对页码、条数和记录。若支持 JSON，使用含中文的已知数据验证。
4. 在测试环境对只读请求复用一次原签名和随机串，确认被拒绝。另用全新随机串核对错误签名被拒绝。
5. 切换正式环境前重新确认域名、凭据、出口地址和授权范围。排障时仅提供环境、时间及时区、脱敏应用 ID、方法、路径、HTTP 状态、业务码和 traceId。不要发送密钥、完整签名、用户令牌或原始敏感数据。
