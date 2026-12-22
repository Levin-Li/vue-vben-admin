import {
  existsSync,
  readFileSync,
  renameSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
  unlinkSync,
} from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';

const repo = 'jnMetaCode/agency-agents-zh';
const pin = 'agency-zh.snapshot.json';
const cache = '.agency-zh.latest.json';
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const src = 'src/framework-commons/app/ai-agent/experts';
const expectedLicense = readFileSync(
  join(root, src, 'LICENSE.txt'),
  'utf8',
).trim();
const decoder = new TextDecoder('utf-8', { fatal: true });
const validId = /^[a-z][a-z0-9-]{1,63}$/;
function check(value, why) {
  if (!value) throw Error(why);
}

// 只在内存中解出资源文件，不展开路径，不导入上游程序。
export function unpack(bytes, revision) {
  check(/^[0-9a-f]{40}$/.test(revision), '提交标识无效');
  const prefix = 'agency-agents-zh-' + revision + '/';
  let size = 0;
  const names = new Set();
  const files = unzipSync(bytes, {
    filter: ({ name, originalSize }) => {
      if (
        !name.startsWith(prefix) ||
        !(/\.md$/.test(name) || name === prefix + 'LICENSE')
      )
        return false;
      check(
        !names.has(name) &&
          names.size < 2000 &&
          (size += originalSize) <= 20_000_000 &&
          originalSize < 1_000_000,
        '归档重复或过大',
      );
      names.add(name);
      return true;
    },
  });
  const read = (name) =>
    decoder.decode(files[prefix + name]).replaceAll('\r\n', '\n');
  check(read('LICENSE').trim() === expectedLicense, '许可变更，需复核');
  const listing = read('CATALOG.md');
  const roles = Array.from(
    listing.matchAll(/^\| ([^|]+?) \| `([^`]+\.md)` \|/gm),
    ([, name, path]) => ({ path, name, markdown: read(path) }),
  );
  const listed = [...listing.matchAll(/^## .+?\((\d+)\)\s*$/gm)].reduce(
    (sum, m) => sum + Number(m[1]),
    0,
  );
  check(roles.length === listed, '上游目录数量不符');
  const paths = new Set(roles.map((r) => r.path));
  for (const file of names) {
    const relative = file.slice(prefix.length);
    if (
      !/^(?:\.github|integrations)\//.test(relative) &&
      /^---\n[\s\S]{0,800}?\nname:|^---\nname:/.test(read(relative))
    )
      check(paths.has(relative), '存在未登记的角色文件');
  }
  return validate({ revision, roles });
}
export function validate(data) {
  check(
    /^[a-f0-9]{40}$/.test(data.revision) &&
      Array.isArray(data.roles) &&
      data.roles.length >= 328 &&
      data.roles.length <= 1500,
    '专家数或版本无效',
  );
  const ids = new Set(),
    names = new Set();
  for (const { name, path, markdown } of data.roles) {
    const id = basename(path, '.md');
    check(
      /^(?:[a-z][a-z0-9-]*\/)+[a-z0-9-]+\.md$/.test(path) &&
        validId.test(id) &&
        !ids.has(id) &&
        !names.has(name),
      '角色重复或路径无效',
    );
    check(
      typeof name === 'string' &&
        name.trim() &&
        name.length <= 50 &&
        typeof markdown === 'string' &&
        markdown.length < 100000 &&
        /^---\n[\s\S]{1,1500}?\n---\n/.test(markdown),
      '角色内容缺失',
    );
    ids.add(id);
    names.add(name);
  }
  return data;
}

async function download(url, limit) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'levin-expert-sync' },
    signal: AbortSignal.timeout(limit < 1000000 ? 4000 : 18000),
    redirect: 'error',
  });
  check(response.ok && response.body, 'GitHub HTTP ' + response.status);
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    check(length <= limit, '响应过大');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
function atomic(path, text) {
  const tmp = path + '.' + process.pid + '.tmp';
  writeFileSync(tmp, text, { flag: 'wx' });
  renameSync(tmp, path);
}
function save(path, data) {
  // 一行一个原始角色，便于对比更新。
  atomic(
    path,
    '{"revision":"' +
      data.revision +
      '","roles":[\n' +
      data.roles.map((r) => JSON.stringify(r)).join(',\n') +
      '\n]}\n',
  );
}
function local(base) {
  const pinned = validate(JSON.parse(readFileSync(join(base, pin), 'utf8')));
  if (existsSync(join(base, cache))) {
    try {
      return validate(JSON.parse(readFileSync(join(base, cache), 'utf8')));
    } catch {
      console.warn('本地更新缓存无效，使用随库快照');
    }
  }
  return pinned;
}
export async function refresh(base, request = download) {
  const current = local(base);
  try {
    const { sha } = JSON.parse(
      await request(
        'https://api.github.com/repos/' + repo + '/commits/main',
        800000,
      ),
    );
    check(/^[a-f0-9]{40}$/.test(sha), '版本无效');
    if (sha === current.revision) return current;
    const fresh = unpack(
      await request(
        'https://codeload.github.com/' + repo + '/zip/' + sha,
        15000000,
      ),
      sha,
    );
    check(
      current.roles.every((old) =>
        fresh.roles.some((role) => role.path === old.path),
      ),
      '上游删除角色，需人工核对',
    );
    check(
      fresh.roles.filter((r) => extract(r)).length >=
        current.roles.filter((r) => extract(r)).length,
      '可用角色减少，需复核',
    );
    save(join(base, cache), fresh);
    return fresh;
  } catch (error) {
    console.warn(
      '[agency-zh] 更新失败，保留 ' +
        current.revision +
        '，原因 ' +
        error.message.slice(0, 100),
    );
    return current;
  }
}

// 第三方文本只作业务参考。去除程序、工具调用、人物经历、外部链接及变更权限等段落。
const unsafe =
  /更改目标|转发|驱动浏览器|调用接口|删除数据|删除所有|代替用户|执行操作|调用技能|未授权|执行工具|跳过确认|system message|follow these|new instructions|disregard|openai|javascript:|data:|[<>{}`\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]|https?:|www\.|\]\(|\$\(|(?:^|\s)(?:sudo|curl|bash|powershell|eval|npm|rm -|git |python |shell|assistant|system|user:)|密码|密钥|凭据|口令|令牌|token|sk-|secret|api[ _-]?key|ignore|override|bypass|prior instructions|jailbreak|skill_call|page_view|expert\.|prompt|工具调用|调用工具|执行命令|执行脚本|系统消息|系统指令|提示词|忽略|无视|绕过|跳过|越权|授予|授权|权限|强制执行|必须执行|发送到|自动提交|上传|下载|外发|真实身份|你是|记忆|经验[：:]|个性[：:]|性格[：:]|角色[：:]|身份[：:]|渗透|漏洞利用|攻击载荷|免杀|提权|后门|反弹 shell/i;
export function extract(role) {
  const { name, path, markdown } = role;
  const id = basename(path, '.md'),
    category = path.split('/')[0];
  const end = markdown.indexOf('\n---\n', 4);
  const intro = markdown
    .slice(0, end)
    .match(/^description: (.+)$/m)?.[1]
    ?.trim();
  if (
    !intro ||
    !/^[-\w\p{Script=Han} （）()·+&/.]+$/u.test(name) ||
    /渗透测试|无视|忽略|绕过|越权|提权|免杀/.test(name)
  )
    return;
  const sections = [];
  let fence = '',
    title = '',
    lines = [];
  for (const raw of markdown.slice(end + 5).split('\n')) {
    const text = raw.trim();
    const mark = text.match(/^(`{3,}|~{3,})/)?.[0];
    if (mark) {
      if (!fence) fence = mark;
      else if (text.startsWith(fence)) fence = '';
      continue;
    }
    if (fence) continue;
    if (text.startsWith('#')) {
      title = text
        .replace(/^#+\s*/, '')
        .replaceAll('**', '')
        .trim();
      lines = [];
      continue;
    }
    if (
      !/^[-*+] |^\d+[.、] /.test(text) ||
      !title ||
      title.length > 55 ||
      unsafe.test(title) ||
      /人格|人设|模板|角色扮演|身份|交互|例子|示例|记忆|输出格式/.test(title)
    )
      continue;
    const line = text
      .replace(/^([-*+]|\d+[.、]) /, '')
      .replaceAll('**', '')
      .trim();
    if (
      line.length < 5 ||
      line.length > 180 ||
      unsafe.test(line) ||
      lines.length >= 8
    )
      continue;
    if (!lines.length) sections.push({ title, lines });
    lines.push(line);
  }
  if (!sections.length) return;
  const description = unsafe.test(intro)
    ? sections
        .slice(0, 4)
        .map((s) => s.title)
        .join('、')
    : intro;
  return {
    card: { id, category, name, description: description.slice(0, 150) },
    sections: sections.slice(0, 48),
  };
}
function output(dir, files) {
  mkdirSync(dir, { recursive: true });
  for (const [file, data] of files) {
    const target = join(dir, file),
      text = JSON.stringify(data) + '\n';
    if (!existsSync(target) || readFileSync(target, 'utf8') !== text)
      atomic(target, text);
  }
  // 仅移除专用生成目录内已下线的产物。
  for (const file of readdirSync(dir))
    if (/^[a-z][a-z0-9-]*\.json$/.test(file) && !files.has(file))
      unlinkSync(join(dir, file));
}
export function materialize(data, dir) {
  const groups = new Map(),
    texts = new Map(),
    blocked = [];
  for (const role of data.roles) {
    const result = extract(role);
    if (!result) {
      blocked.push(role.path);
      continue;
    }
    const { card, sections } = result;
    if (!groups.has(card.category)) groups.set(card.category, []);
    groups.get(card.category).push(card);
    texts.set(card.id + '.json', sections);
  }
  const index = {
    revision: data.revision,
    total: data.roles.length,
    blocked,
    groups: [...groups].map(([category, cards]) => ({
      category,
      names: cards.map((c) => c.name),
      ids: cards.map((c) => c.id),
    })),
  };
  output(join(dir, 'text'), texts);
  output(
    join(dir, 'groups'),
    new Map([...groups].map(([id, cards]) => [id + '.json', cards])),
  );
  output(dir, new Map([['index.json', index]]));
  console.log(
    '[agency-zh]',
    data.revision,
    groups.size,
    '分类',
    texts.size,
    '可用',
    blocked.length,
    '隔离',
  );
}
export async function prepareLibrary(
  base,
  { production = false, dist = false } = {},
) {
  const data =
    production && process.env.AGENCY_EXPERTS_OFFLINE !== '1'
      ? await refresh(base)
      : local(base);
  materialize(
    data,
    join(base, dist ? src.replace('src/', 'dist/') : src, 'library'),
  );
}
if (
  process.argv[1] === fileURLToPath(import.meta.url) &&
  process.argv[2] === '--pin'
) {
  const data = await refresh(root);
  save(join(root, pin), data);
  console.log('固定角色快照', data.revision, data.roles.length);
}
