import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// 仅接受受版本管理的单层角色目录和单行纯文本头。不上网、不执行 Markdown。
export function scanExperts(dir) {
  const names = new Set();
  return readdirSync(dir, { withFileTypes: true })
    .filter((f) => f.name.endsWith('.md'))
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .map((file) => {
      const id = file.name.slice(0, -3);
      const invalid = () =>
        new Error('专家文件格式、长度或名称不合法：' + file.name);
      if (!file.isFile() || !/^[a-z][a-z0-9-]{1,63}$/.test(id)) throw invalid();
      const text = readFileSync(join(dir, file.name), 'utf8').replaceAll(
        '\r\n',
        '\n',
      );
      const parts = /^---\n([\s\S]+?)\n---\n([\s\S]+)$/.exec(text);
      if (!parts || !parts[2].trim() || parts[2].length > 1200) throw invalid();
      const fields = new Map();
      for (const line of parts[1].split('\n')) {
        const m = /^(name|description|keywords|emoji|color): +(.+)$/.exec(line);
        if (!m || fields.has(m[1])) throw invalid();
        fields.set(m[1], m[2].trim());
      }
      const name = fields.get('name'),
        description = fields.get('description');
      const keywords =
        fields
          .get('keywords')
          ?.split(/[,，]/)
          .map((k) => k.trim()) ?? [];
      if (
        !name ||
        name.length > 36 ||
        names.has(name) ||
        !description ||
        description.length > 180 ||
        keywords.length > 20 ||
        keywords.some((k) => k.length < 2 || k.length > 32)
      )
        throw invalid();
      names.add(name);
      return { id, name, description, keywords };
    });
}
export function syncExperts(root) {
  const dir = join(root, 'src/framework-commons/app/ai-agent/experts');
  const index = join(dir, 'catalog.json');
  const text = JSON.stringify(scanExperts(dir), null, 2) + '\n';
  if (!existsSync(index) || readFileSync(index, 'utf8') !== text)
    writeFileSync(index, text);
}
