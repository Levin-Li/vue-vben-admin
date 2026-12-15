import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import postcss from 'postcss';
import scss from 'postcss-scss';
import { parse } from 'vue/compiler-sfc';

import designRem from '../packages/business/admin-framework/scripts/postcss-design-rem.cjs';

const processor = postcss([designRem()]);

// Only transform emitted styles. Never run text replacements over script or template.
export async function convertStyleSource(source, file) {
  if (!source.includes('px')) return source;
  const transform = async (css, lang) =>
    (
      await processor.process(css, {
        from: file,
        map: false,
        syntax: lang === 'scss' ? scss : undefined,
      })
    ).css;
  return transformStyleBlocks(source, file, transform);
}

export async function transformStyleBlocks(source, file, transform) {
  if (!file.endsWith('.vue'))
    return transform(source, file.endsWith('.scss') ? 'scss' : 'css');
  const { descriptor, errors } = parse(source, {
    filename: file,
    sourceMap: false,
  });
  if (errors.length) throw new Error(`${file}: ${errors.join(', ')}`);
  let result = source;
  for (const { content, lang, loc } of [...descriptor.styles].reverse()) {
    if (!content.includes('px')) continue;
    if (lang && lang !== 'css' && lang !== 'scss')
      throw new Error(`${file}: unsupported style language ${lang}`);
    const css = await transform(content, lang);
    result =
      result.slice(0, loc.start.offset) + css + result.slice(loc.end.offset);
  }
  return result;
}

export async function convertPackageStyles({ options }) {
  const dir = join(options.rootDir, 'dist');
  for (const name of await readdir(dir, { recursive: true })) {
    if (!/\.(vue|css|scss)$/.test(name)) continue;
    const file = join(dir, name);
    const source = await readFile(file, 'utf8');
    const result = await convertStyleSource(source, file);
    if (result !== source) await writeFile(file, result);
  }
}
